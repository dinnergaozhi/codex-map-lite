'use strict'
// Serve the desktop renderer, never the Electron main process, profile, or project files.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const {randomBytes} = require('node:crypto')
const {live}=require('./profile.cjs')
const {version}=require('../package.json')
const {redact} = require('../core/privacy')
const {compare} = require('./activity')
const desktop = path.join(__dirname,'ui')
const type = {'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'}
const assets = new Map()
for(const name of fs.readdirSync(desktop)){
  if(Object.hasOwn(type,path.extname(name)))assets.set('/'+name,path.join(desktop,name))
}
const html = fs.readFileSync(path.join(desktop,'index.html'),'utf8')

async function body(req,limit){
  req.setEncoding('utf8')
  let buf=''
  for await(const chunk of req){
    if((buf+=chunk).length>limit)return null
  }
  try{return JSON.parse(buf)}catch{return null}
}

async function host(source,log=()=>{},preferred) {
  const token=randomBytes(32).toString('hex')
  let generation=0,updating=false,writing
  let origin,pending,keys=new Set(),locked=false
  let published=[],continuation
  const server=http.createServer(async(req,res)=>{
    const send=(status,body='',mime='application/json')=>{
      res.writeHead(status,{'Content-Type':mime+'; charset=utf-8'})
      res.end(body)
    }
    const json=value=>send(200,JSON.stringify(value,(_k,v)=>typeof v==='string'?redact(v):v))
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const url=req.url
    if('http://'+req.headers.host!==origin || (req.headers.origin&&req.headers.origin!==origin) ||
       req.headers['sec-fetch-site']==='cross-site') return send(403)
    if(req.method==='GET'){
      if(url==='/')return send(200,html,'text/html')
      const file=assets.get(url)
      if(!file)return send(404)
      return fs.readFile(file,(err,buf)=>err?send(404):send(200,buf,type[path.extname(file)]))
    }
    if(req.method!=='POST'||locked||req.headers.authorization!=='Bearer '+token)return send(403)
    try {
      if(url==='/start'){
        const account=source.start?await source.start():{info:{map:version},label:'本机已授权项目',settings:{interval:30,ai:false}}
        return locked?send(403):json({...account,generation})
      }
      const epoch=generation
      if(updating||req.headers['x-generation']!==String(epoch))return send(409)
      if(url==='/catalog')return json(await source.catalog())
      if(url==='/save'){
        const value=await body(req,8*1024*1024)
        if(!value||typeof value!=='object'||Array.isArray(value))return json({error:'整理数据无效或超过 8 MB。'})
        if(locked||updating||writing||epoch!==generation)return send(409)
        writing=Promise.resolve(source.save?.(value)??{saved:true}).finally(()=>{writing=null})
        return json(await writing)
      }
      if(['/configure','/clear','/revoke'].includes(url)){
        const value=await body(req,256000)
        if(updating||epoch!==generation)return send(409)
        updating=true
        try{
          await Promise.all([pending,writing])
          if(locked)return send(403)
          const result=await source.update(url.slice(1),value)
          if(result.reload){keys.clear();generation++;published=[];continuation=null}
          return json(result)
        }finally{updating=false}
      }
      if(url==='/loaded'){source.loaded?.();return json({})}
      if(['/data','/initial','/rest','/sync'].includes(url)){
        const delta=url==='/sync'||url==='/rest'
        let data
        if(url==='/rest'){
          if(!continuation||continuation===true)return send(409)
          const result=continuation
          continuation=true
          const delayed=!pending
          data=await result
          // A suspended renderer can request this batch long after it was read.
          if(delayed)await source.verify()
          continuation=null
        }else{
          if(pending||continuation)return send(409)
          const early=Promise.withResolvers()
          pending=source.read(url==='/initial'?early.resolve:null,preferred).finally(()=>{pending=null})
          const complete=pending
          data=await Promise.race([early.promise,complete])
          if(data.total)continuation=complete
        }
        if(locked||epoch!==generation||updating)return send(403)
        const {sessions,view,extra,total,unchanged}=data
        if(!unchanged)keys=new Set(sessions.flatMap(s=>s.turns.map(t=>s.id+':'+t.id)))
        if(delta&&unchanged)return json({delta:[],order:null,extra:null})
        const old=delta?new Set(published):null
        const rows=delta?sessions.filter(s=>!old.has(s)):sessions
        published=sessions
        log(JSON.stringify({sessions:sessions.length,turns:keys.size,unavailable:sessions.filter(s=>s.error).length,sent:rows.length,total}))
        // Only redact changed history. Local annotations must round-trip unchanged.
        const safe=JSON.stringify(rows,(_k,v)=>typeof v==='string'?redact(v):v)
        if(delta){
          const order=unchanged?'null':JSON.stringify(sessions.map(s=>s.id))
          return send(200,'{"delta":'+safe+',"order":'+order+',"extra":'+JSON.stringify(extra||null)+'}')
        }
        return send(200,'{"sessions":'+safe+',"total":'+JSON.stringify(total||0)+',"view":'+JSON.stringify(view||{})+'}')
      }
      if(url==='/jump'){
        const key=await body(req,2048)
        const value=keys.has(key)&&await source.jump?.(key)
        if(locked||updating||epoch!==generation)return send(403)
        return json({target:value||null})
      }
      if(url==='/locate'){
        const input=await body(req,4096)
        return json({allowed:!!input&&await source.canLocate?.(input.revision)===true&&!locked&&epoch===generation})
      }
      if(url==='/check') {
        await source.verify()
        return locked?send(403):json({})
      }
      if(locked)return send(403)
      if(url==='/activity'||url==='/compare'){
        const groups=await body(req,100000)
        if(!Array.isArray(groups)||groups.length!==(url==='/activity'?1:2)||
          groups.some(a=>!Array.isArray(a)||a.length>500||a.some(k=>!keys.has(k))))return send(400)
        await source.verify()
        if(res.destroyed)return
        if(locked||updating||epoch!==generation)return send(403)
        const rows=groups.map(a=>a.map(key=>source.activity(key)))
        return json(url==='/activity'?rows[0][0]:compare(...rows))
      }
      send(404)
    } catch (error) {
      if(req.aborted&&error.code==='ECONNRESET')return
      locked=true
      keys.clear()
      log('workspace access stopped '+error.name+' '+(error.code||''))
      send(403)
    }
  })
  server.maxConnections=16
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  origin='http://127.0.0.1:'+server.address().port
  return {url:origin+'/#'+token,close(){server.close(()=>source.close?.());server.closeIdleConnections()}}
}

module.exports={host,live}
