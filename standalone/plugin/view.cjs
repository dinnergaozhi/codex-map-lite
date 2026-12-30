'use strict'
const http=require('node:http'),path=require('node:path'),fs=require('node:fs')
const {randomBytes}=require('node:crypto')
const {fork,execFile}=require('node:child_process')
const {reader,target,denied,offline}=require('./data.cjs')
const assets={
  '/':['index.html','text/html'],'/map.js':['map.js','text/javascript'],
  '/graph.js':['../core/graph.js','text/javascript'],'/markdown.js':['markdown.js','text/javascript'],
  '/map.css':['map.css','text/css'],'/icon.svg':['icon.svg','image/svg+xml']
}
async function host(source,args={},ready=()=>{},ttl=900000){
  const token=randomBytes(32).toString('hex')
  let origin,timer,pending,expected,reported=false
  const close=()=>{clearTimeout(timer);server.close();server.closeIdleConnections()}
  const touch=()=>{clearTimeout(timer);timer=setTimeout(close,ttl)}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const send=(code,body='',type='application/json')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8'})
      res.end(body)
    }
    const url=req.url
    if('http://'+req.headers.host!==origin || (req.headers.origin&&req.headers.origin!==origin) ||
       req.headers['sec-fetch-site']==='cross-site') return send(403)
    if(req.method==='GET'&&Object.hasOwn(assets,url)){
      const [file,type]=assets[url]
      return fs.readFile(path.join(__dirname,'web',file),(err,buf)=>err?send(404):send(200,buf,type))
    }
    if(req.method!=='POST'||req.headers.authorization!=='Bearer '+token) return send(403)
    if(!['/data','/check','/ready'].includes(url)) return send(404)
    touch()
    try{
      if(url==='/check'){
        await source.verify()
        return send(200,'{}')
      }
      if(url==='/ready'){
        if(!expected||req.headers['x-selected']!==expected.key) return send(409)
        if(!reported){reported=true;ready(expected.report)}
        return send(200,'{}')
      }
      pending??=source.read().finally(()=>{pending=null})
      const {sessions}=await pending
      const first=sessions.find(s=>s.turns.length)
      let selected=first?.turns[0]
      if(args.session&&!reported) selected=target(sessions,args).t
      expected={key:selected?.key||'empty',report:{rendered:true,sessions:sessions.length,
        turns:sessions.reduce((n,s)=>n+s.turns.length,0),unavailable:sessions.filter(s=>s.error).length,
        located:!!args.session}}
      send(200,JSON.stringify({sessions,selected:selected?.key}))
    }catch(e){
      const message=e.message===denied||e.message.startsWith('目标轮次')?e.message:offline
      if(!reported){reported=true;ready({error:message})}
      send(403,JSON.stringify({error:message}))
    }
  })
  server.maxConnections=16
  await new Promise((yes,no)=>server.once('error',no).listen(0,'127.0.0.1',yes))
  origin='http://127.0.0.1:'+server.address().port
  touch()
  return {url:origin+'/#'+token,close}
}
// A browser view outlives the triggering stdio client, but exits once its
// authenticated page stops sending heartbeats. No access URL goes to the model.
function open(pin,args){
  return new Promise(resolve=>{
    const child=fork(__filename,[],{detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
    const failed={error:'浏览器未确认打开地图，请检查本机浏览器和项目授权。'}
    const timer=setTimeout(()=>done(failed),45000)
    function done(result){
      clearTimeout(timer)
      if(child.connected) child.disconnect()
      child.unref()
      resolve(result)
    }
    child.once('message',done).once('error',()=>done(failed)).once('exit',()=>done(failed))
    child.send({pin,args})
  })
}
if(require.main===module&&process.send) process.once('message',async({pin,args})=>{
  const report=data=>{if(process.connected) process.send(data)}
  try{
    const view=await host(reader(pin),args,report)
    const win=process.platform==='win32'
    const cmd=win?path.join(process.env.SystemRoot,'System32/rundll32.exe'):process.platform==='darwin'?'open':'xdg-open'
    execFile(cmd,win?['url.dll,FileProtocolHandler',view.url]:[view.url],{windowsHide:true},err=>{
      if(err){report({error:'无法启动本机浏览器。'});view.close()}
    })
  }catch{report({error:offline})}
})
module.exports={host,open}
