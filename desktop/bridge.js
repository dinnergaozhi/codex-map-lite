'use strict'
const net=require('node:net')
const fs=require('node:fs')
const path=require('node:path')
const {randomBytes,createHash}=require('node:crypto')
const {valid,pipe}=require('../plugin/server.cjs')
const graph=require('./graph')
const {redact}=require('./privacy')
const random=()=>randomBytes(32).toString('hex')
const safe=s=>redact(s||'').replace(/\s+/g,' ').trim()
const clip=(s,n)=>s.length>n?s.slice(0,n)+'…':s
function query(c,name,args){
  // Use exactly the canvas's fork trimming; don't mutate the history cache.
  const rows=graph.build(c.latest.map(s=>({...s,turns:s.turns.map(t=>({...t}))})),c.data.anchors)
  const info=s=>({session:s.id,project:clip(safe(s.group),200),title:clip(safe(s.title),140)})
  const {offset=0,limit=10,session,turn,expectedId,since,until,project}=args
  const needle=args.query?.trim().replace(/\s+/g,' ').toLowerCase()||''
  const unavailable=rows.filter(s=>s.error).length
  if(name==='map_current'){
    const s=rows.find(s=>s.turns.some(t=>t.key===c.selected))
    const i=s?.turns.findIndex(t=>t.key===c.selected)
    const clock={now:Math.floor(Date.now()/1000),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}
    return s?{...clock,...info(s),turn:i+1,id:s.turns[i].id,turns:s.turns.length}:{...clock,session:null}
  }
  if(turn){
    const s=rows.find(s=>s.id===session)
    const t=s?.turns[turn-1]
    if(!t || (expectedId && t.id!==expectedId)) return {error:'目标不存在或已变更，请重新搜索。'}
    if(name==='map_draft'&&(t.status!=='completed'||!t.answer||redact(args.text)!==args.text))
      return {error:'请选择已完成的回答，并从草稿中移除敏感信息。'}
    if(name!=='map_turn') return {key:t.key,turn,id:t.id}
    const text=redact('提问\n'+t.question+'\n\n回答\n'+t.answer)
    return {...info(s),turn,id:t.id,time:t.time,text:text.slice(offset,offset+4000),
      next:offset+4000<text.length?offset+4000:null}
  }
  const items=[]
  let count=0
  const add=value=>{if(count++>=offset&&items.length<limit) items.push(value())}
  for(const s of rows){
    if(name==='map_sessions'){
      if(!needle||safe(s.group+' '+s.title).toLowerCase().includes(needle))
        add(()=>({...info(s),turns:s.turns.length,updated:s.updated,unavailable:!!s.error}))
      continue
    }
    if((session&&s.id!==session)||(project&&safe(s.group).toLowerCase()!==project.trim().toLowerCase())) continue
    for(const [i,t] of s.turns.entries()){
      if((since!=null||until!=null)&&(!Number.isFinite(t.time)||t.time<since||t.time>=until)) continue
      for(const field of ['question','answer']){
        // Avoid a full redaction pass for every non-match. Verify on the
        // redacted string as well to avoid matching hidden credentials.
        let text='',at=0
        if(needle){
          if(!(t[field]||'').replace(/\s+/g,' ').toLowerCase().includes(needle)) continue
          text=safe(t[field])
          at=text.toLowerCase().indexOf(needle)
          if(at<0) continue
        }
        add(()=>({...info(s),turn:i+1,id:t.id,time:t.time,field,
          snippet:clip((text||safe(t[field])).slice(Math.max(0,at-60)),260)}))
        break
      }
    }
  }
  return {items,total:count,next:offset+items.length<count?offset+items.length:null,unavailable}
}

// One new authenticated connection per request. No HTTP listener or history on disk.
function listen(profile,account,dispatch){
  const id=random(),secret=random()
  const file=path.join(profile,'map-bridge.json')
  const binding=createHash('sha256').update('map-plugin:'+account).digest('hex')
  let closed=false
  const sockets=new Set()
  function close(){
    if(closed) return
    closed=true
    for(const socket of sockets) socket.destroy()
    server.close()
    try{if(JSON.parse(fs.readFileSync(file,'utf8')).id===id) fs.unlinkSync(file)}catch{}
  }
  const server=net.createServer(socket=>{
    sockets.add(socket)
    const drop=()=>socket.destroy()
    socket.on('close',()=>sockets.delete(socket)).on('error',drop)
    socket.setTimeout(13000,drop).setEncoding('utf8')
    let data=''
    socket.on('data',async chunk=>{
      data+=chunk
      if(data.length>32768) return drop()
      if(!data.includes('\n')) return
      socket.pause()
      try{
        const msg=JSON.parse(data)
        if(closed||msg.secret!==secret||!valid(msg.name,msg.args)) return drop()
        const result=await dispatch(msg.name,msg.args)
        if(!closed&&!socket.destroyed) socket.end(JSON.stringify(result)+'\n')
      }catch{drop()}
    })
  })
  server.maxConnections=8
  server.on('error',close)
  server.listen(pipe(id),()=>{
    if(closed) return server.close()
    try{
      const tmp=file+'.'+id
      fs.writeFileSync(tmp,JSON.stringify({id,secret,account:binding}),{flag:'wx',mode:0o600})
      fs.renameSync(tmp,file)
    }catch{close()}
  })
  return close
}
module.exports={listen,query}
