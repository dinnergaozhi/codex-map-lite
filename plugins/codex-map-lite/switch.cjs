'use strict'
const {fork,spawn}=require('node:child_process')
const path=require('node:path'),fs=require('node:fs')
const {version}=require('./package.json')
const home=path.join(process.env.LOCALAPPDATA||require('node:os').homedir(),'CodexMapLite')
const disabled=path.join(home,'switch.disabled')
const ownerFile=path.join(home,'switch-owner.json')
const duplicate=10
const executable=path.join(__dirname,'windows',version,'MapSwitch.exe')

// A short-lived discovery server can win the native mutex. Windows then
// tears down its whole job, even when the Node worker was forked detached.
// Watch only after a collision, in the surviving MCP (no extra process).
function publishOwner(stopped=false){
  try{
    fs.writeFileSync(ownerFile,JSON.stringify({pid:process.pid,stopped}))
  }catch{}
}
function readOwner(){
  try{return JSON.parse(fs.readFileSync(ownerFile,'utf8'))}catch{return null}
}
function alive(pid){
  try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}
}
function watchOwner(takeOver,read=readOwner,running=alive,
                    later=fn=>setTimeout(fn,2000).unref()){
  let pid
  function check(){
    if(pid&&running(pid))return later(check)
    const owner=read()
    if(owner?.stopped)return
    pid=owner?.pid
    if(Number.isSafeInteger(pid)&&pid>0&&running(pid))return later(check)
    takeOver()
  }
  later(check)
}

async function openMap(source,args,show=launch,browse){
  const pin=await source.verify()
  if(pin.mcp!=='navigate')throw Error('当前只允许查询，打开地图请在设置与隐私中允许定位。')
  if(args.browser){
    const open=browse||require('./view.cjs').open
    return {...await open(pin,args),mode:'browser'}
  }
  const target=args.session?{session:args.session,id:args.id,revision:pin.revision}:null
  const result=await show(true,target).catch(()=>null)
  return result||{error:'未收到整页地图的确认，请检查 Codex 工作区和切换框后重试。'}
}

// A separate process owns the WebView and the in-memory index. Never put a
// view URL, a thread title or an account identifier on a process command line.
function launch(show=false,target=null,collisions=0){
  if(process.platform!=='win32'||!fs.existsSync(executable)||process.env.CODEX_MAP_CHILD==='1')return Promise.resolve(null)
  if(!show&&(fs.existsSync(disabled)||!fs.existsSync(path.join(home,'grants'))))return Promise.resolve(null)
  return new Promise(resolve=>{
    const child=fork(__filename,[show?'--show':'--auto'],{
      cwd:__dirname,detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],
      env:{...process.env,CODEX_MAP_CHILD:'1'}
    })
    if(show)child.send({target},()=>{})
    const timer=setTimeout(()=>finish(null),10000)
    function finish(result){
      clearTimeout(timer)
      if(child.connected)child.disconnect()
      child.unref()
      resolve(result)
    }
    child.once('message',finish).once('error',()=>finish(null)).once('exit',()=>finish(null))
    if(!show){
      const started=performance.now()
      child.once('exit',code=>{
        if(code!==duplicate||collisions>=6)return
        watchOwner(()=>launch(false,null,performance.now()-started>60000?0:collisions+1).catch(()=>{}))
      })
      finish(null)
    }
  })
}

// Native exit 3 means the shell header was not yet discoverable. Losing the
// bound window for 15s returns 0, as does a duplicate that never became ready.
function retryDelay({mode,code,ready,stopped,misses=0,failures=0}){
  if(stopped||mode==='--check'||(!ready&&mode!=='--auto'))return null
  if(!ready&&code!==1&&code!==3)return null
  if(!ready&&code===3)return misses<6?500*2**misses:null
  return failures<2?500*2**failures:null
}
function diagnostic(state){
  // Keep only the last failure. Never persist raw native output or URLs.
  try{
    if(fs.existsSync(home))fs.writeFileSync(path.join(home,'switch-last-exit.json'),
      JSON.stringify({time:new Date().toISOString(),...state}))
  }catch{}
}
async function run(mode,capture,target,misses=0,failures=0){
  process.env.CODEX_MAP_CHILD='1'
  const debug=!process.send
  const log=line=>{if(debug)console.log(line)}
  let child,service,delay=null,ready=false,stopped=false,readyAt,busy=false
  try{
    const args=[mode]
    if(mode==='--check'&&capture)args.push(path.resolve(capture))
    child=spawn(executable,args,{cwd:path.dirname(executable),windowsHide:true,stdio:['pipe','pipe','ignore']})
    const exit=new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('close',code=>resolve(code??1))
    })
    exit.catch(()=>{})
    child.stdin.on('error',()=>{})
    // Start loading the CLR while Node initializes the loopback service.
    // The native child blocks on stdin until both are ready.
    const {host,live}=require('./workspace/page.cjs')
    const source=live(undefined,mode!=='--auto')
    service=await host(source,log,target?.session)
    child.stdin.write(service.url+'\n'+(target?Buffer.from(JSON.stringify(target)).toString('base64'):'')+'\n')
    const lines=require('node:readline').createInterface({input:child.stdout})
    lines.on('line',line=>{
      log(line)
      if(line==='map')source.prepare()
      if(line==='already running')busy=true
      if(line.startsWith('ready ')){ready=true;readyAt=performance.now();if(mode!=='--check')publishOwner()}
      if(line==='locked'||line==='disabled'){
        stopped=true
        if(ready&&mode!=='--check')publishOwner(true)
      }
      if(line==='missing'&&process.connected)process.send({error:'目标轮次不可用，请核对授权并刷新。'})
      if(line==='disabled'){
        fs.mkdirSync(home,{recursive:true})
        fs.writeFileSync(disabled,'')
      }
      if(line==='no workspace'&&process.connected)process.send({error:'未识别到 Codex 工作区，请打开对话窗口后重试。'})
      if(line==='queued'||line==='rendered'){
        fs.rmSync(disabled,{force:true})
        if(process.connected)process.send(line==='queued'
          ?{rendered:false,queued:true,mode:'switch',located:false,message:'切回 Codex 工作区后会自动展开会话地图。'}
          :{rendered:true,mode:'switch',located:!!target})
      }
    })
    process.exitCode=await exit
    if(busy&&mode==='--auto'&&!debug){process.exitCode=duplicate;return}
    if(ready&&performance.now()-readyAt>60000)misses=failures=0
    const state={mode,code:process.exitCode,ready,stopped,misses,failures}
    delay=retryDelay(state)
    if(mode!=='--check'&&!stopped&&(ready||state.code!==0))diagnostic({...state,delay})
  }finally{child?.stdin?.end();service?.close()}
  if(delay!==null){
    await new Promise(resolve=>setTimeout(resolve,delay))
    if(fs.existsSync(disabled)||!fs.existsSync(executable))return
    if(!debug&&!process.connected&&!fs.existsSync(path.join(home,'grants')))return
    if(!ready&&process.exitCode===3)misses++
    else failures++
    return run(process.connected?mode:'--auto',null,process.connected?target:null,misses,failures)
  }
}
if(require.main===module){
  const [mode='--show',capture]=process.argv.slice(2)
  if(!['--show','--auto','--check'].includes(mode))process.exitCode=2
  else {
    const start=target=>run(mode,capture,target).catch(e=>{console.error('Map switch failed',e.code||e.name);process.exitCode=1})
    if(mode==='--show'&&process.send)process.once('message',msg=>start(msg.target))
    else start(null)
  }
}
async function setup(source,show=launch){
  if(!await source.needsSetup())return {error:'已有项目授权，请从右上角切换框进入地图的「设置与隐私」。'}
  return await show(true)||{error:'请确认使用 Windows x64、已安装 WebView2 并已打开 Codex 对话窗口。'}
}
module.exports={launch,openMap,setup,retryDelay,watchOwner}
