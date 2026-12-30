'use strict'
const fs=require('node:fs')
const {denied,current,grant,bind,change}=require('./permissions.cjs')
const {sessionIdentity,scope,redact}=require('./core/privacy')
const {withServer,loadHistory}=require('./core/history')
const {checkIdentity}=require('./core/startup')
const graph=require('./core/graph')
const offline='暂时无法核验本机 Codex 或读取历史。请确认已登录并重试。'
const identify=call=>sessionIdentity(call).then(v=>v.key)
const fresh=fn=>checkIdentity(()=>withServer(fn))

// This command is deliberately absent from the MCP tool list.
async function configure(dir){
  const key=await fresh(identify)
  const owner=current(key)
  if(!dir)return change(owner,null)
  const cwd=fs.realpathSync(dir)
  if(!fs.statSync(cwd).isDirectory())throw Error('Invalid directory')
  const projects=[...owner.projects,scope({cwd}).id]
  return change(owner,{projects,interval:owner.interval,mcp:owner.revision?owner.mcp:'navigate'},new Set(projects))
}
function reader(pin,run=fresh,permission=grant,mode='mcp'){
  let owner=pin
  async function check(call){
    const next=permission(await identify(call))
    if(mode==='mcp'&&next.mcp==='off')throw Error(denied)
    owner=bind(owner,next)
    return owner
  }
  const verify=()=>run(check)
  const read=()=>run(async call=>{
    const {projects}=await check(call)
    const sessions=await loadHistory(()=>{},[],null,new Set(projects),check,null,fn=>fn(call))
    const projectsBySession=new Map(sessions.map(s=>[s.id,s.project]))
    const data=sessions.map(s=>({
      id:s.id,project:s.project,title:redact(s.title),group:redact(s.group),fork:projectsBySession.get(s.fork)===s.project?s.fork:null,created:s.created,
      updated:s.updated,error:!!s.error,turns:s.turns.map(t=>({
        id:t.id,time:t.time,status:t.status,stats:t.stats,question:redact(t.question),
        answer:redact(t.answer),progress:t.progress?redact(t.progress.join('\n\n')):undefined
      }))
    }))
    return {owner,sessions:graph.build(data)}
  })
  const needsSetup=()=>run(async call=>!current(await identify(call)).projects.length)
  return {verify,read,needsSetup}
}
function target(sessions,{session,id}){
  const s=sessions.find(s=>s.id===session)
  const index=s?.turns.findIndex(t=>t.id===id)??-1
  if(index<0) throw Error('目标轮次不存在或已变更，请重新搜索。')
  return {s,t:s.turns[index],index}
}
const norm=s=>s.replace(/\s+/g,' ').trim().toLowerCase()
function query(sessions,name,args){
  const {session,offset=0,limit=10}=args
  const unavailable=sessions.filter(s=>s.error).length
  const meta=s=>({session:s.id,project:s.group,scope:s.project?.slice(0,8),title:s.title.slice(0,140),turns:s.turns.length})
  if(name==='atlas_turn'){
    const {s,t,index}=target(sessions,args)
    const text='提问\n'+t.question+'\n\n'+(t.progress?'执行进度\n'+t.progress:'回答\n'+t.answer)
    return {...meta(s),turn:index+1,id:t.id,status:t.status,text:text.slice(offset,offset+4000),
      next:text.length>offset+4000?offset+4000:null}
  }
  const items=[]
  let total=0
  const add=fn=>{if(total++>=offset && items.length<limit) items.push(fn())}
  const word=norm(args.query||'')
  for(const s of sessions){
    if(name==='atlas_sessions'){
      if(!word||norm(s.title).includes(word)) add(()=>({...meta(s),unavailable:s.error,updated:s.updated}))
      continue
    }
    if(session&&session!==s.id) continue
    s.turns.forEach((t,i)=>{
      for(const field of ['question','answer','progress']){
        if(!t[field]) continue
        const text=t[field].replace(/\s+/g,' ').trim(),at=text.toLowerCase().indexOf(word)
        if(at<0) continue
        add(()=>({...meta(s),id:t.id,turn:i+1,field,snippet:text.slice(Math.max(0,at-48),at+word.length+110)}))
        break
      }
    })
  }
  return {items,total,unavailable,next:total>offset+limit?offset+limit:null}
}
module.exports={reader,configure,query,target,bind,denied,offline}
