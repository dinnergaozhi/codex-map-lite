'use strict'
// Use the actual installed plugin through Codex RPC, without starting a model turn.
// Disable ONLY the desktop companion in this one test client (no config writes).
const assert=require('node:assert/strict'),path=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const {createInterface}=require('node:readline')
const {dest,name,version}=require('./build.cjs')
const {executable}=require(path.join(process.env.LITE_MARKET_TEST_ROOT||dest,'core/history'))
const direct=process.argv.includes('--direct')
function absent(){
  if(process.argv.includes('--discovery'))return
  if(process.platform==='win32'){
    const list=execFileSync(path.join(process.env.SystemRoot,'System32/tasklist.exe'),['/FI','IMAGENAME eq Codex Map.exe','/NH'],{windowsHide:true})
    if(list.toString().includes('Codex Map.exe')&&process.argv.includes('--coexist')){
      // Other open Codex chats can keep the legacy stdio bridge alive.
      const desktop=execFileSync('pwsh.exe',['-NoProfile','-Command',
        `(Get-CimInstance Win32_Process -Filter "Name='Codex Map.exe'" | Where-Object { $_.CommandLine -notmatch 'server\\.cjs' } | Measure-Object).Count`],{windowsHide:true})
      assert.equal(desktop.toString().trim(),'0','Unexpected desktop process')
      return
    }
    if(list.toString().includes('Codex Map.exe')){
      console.log(execFileSync('powershell.exe',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "Name='Codex Map.exe'" | Select-Object ProcessId,ParentProcessId,@{Name='plugin';Expression={$_.CommandLine -match 'server\\.cjs'}}`],{windowsHide:true}).toString())
      throw Error('Desktop process active')
    }
  }
}
async function run(){
  absent()
  const kit=process.env.LITE_PACKAGE
  if(kit&&(!direct||process.argv.some(a=>['--target-stdin','--open','--switch','--background'].includes(a)))){
    throw Error('Package smoke test supports read-only direct calls only')
  }
  const entry=kit?path.join(kit,'server.cjs'):path.join(process.env.LOCALAPPDATA,'CodexMapLite','marketplace','plugins',name,'server.cjs')
  const child=spawn(direct?process.execPath:executable(),direct?[entry]:['app-server','-c','plugins."codex-map@codex-map-local".enabled=false',
    '-c','mcp_servers.codex-map.command="node"','-c','mcp_servers.codex-map.enabled=false'],{
    stdio:['pipe','pipe','ignore'],windowsHide:true})
  let id=0
  const pending=new Map()
  const send=m=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...m})+'\n')
  const input=createInterface({input:child.stdout,crlfDelay:Infinity})
  input.on('close',()=>{for(const fn of pending.values()) fn({error:{code:'disconnected'}})})
  input.on('line',l=>{
    const m=JSON.parse(l)
    if(m.method){
      if(m.id!=null)send({id:m.id,error:{code:-32601,message:'Unsupported'}})
    }else pending.get(m.id)?.(m)
  })
  const call=(method,params)=>new Promise((resolve,reject)=>{
    const n=++id
    const timer=setTimeout(()=>reject(Error('timeout '+method)),55000)
    pending.set(n,m=>{
      clearTimeout(timer);pending.delete(n)
      if(m.error)return reject(Error(method+' failed '+m.error.code))
      resolve(m.result)
    })
    send({id:n,method,params})
  })
  try{
    const hello=await call('initialize',{clientInfo:{name:'map_lite_qa',version},protocolVersion:'2025-06-18',capabilities:{experimentalApi:true}})
    if(direct){
      assert.equal(hello.serverInfo.version,version)
      assert.equal((await call('tools/list',{})).tools.length,5)
    }
    let thread
    if(!direct){
      send({method:'initialized'})
      const skills=(await call('skills/list',{forceReload:true})).data[0].skills
      assert(skills.some(s=>s.enabled&&s.name===name+':lite-map'))
      const servers=(await call('mcpServerStatus/list',{})).data
      const status=servers.find(s=>s.name===name)
      assert.equal(status?.serverInfo?.version,version)
      assert.equal(Object.keys(status.tools).length,5)
      console.log('Codex discovered',name,version,'Skill and five tools')
      absent()
      thread=(await call('thread/start',{ephemeral:true,cwd:process.cwd(),sandbox:'read-only',approvalPolicy:'never'})).thread
    }
    if(process.argv.includes('--discovery')){
      assert(!direct)
      const response=await call('mcpServer/tool/call',{threadId:thread.id,server:name,tool:'atlas_sessions',arguments:{}})
      assert(response.isError)
      assert.match(JSON.parse(response.content[0].text).error,/未授权|暂时无法/)
      console.log('PASS no data before authorization')
      return
    }
    const invoke=async(tool,args={})=>{
      const start=Date.now()
      const r=direct?await call('tools/call',{name:tool,arguments:args}):
        await call('mcpServer/tool/call',{threadId:thread.id,server:name,tool,arguments:args})
      console.log(tool,Date.now()-start,'ms',r.isError?'failed':'ok')
      if(r.isError){
        const err=JSON.parse(r.content[0].text).error
        if(/^(浏览器|暂时无法|未授权|目标轮次|无法启动)/.test(err))console.error(err)
        throw Error('tool error')
      }
      absent()
      return JSON.parse(r.content[0].text)
    }
    // The parent owns an isolated WebView2 instance and checks the eventual
    // render itself, including when the desktop is in the background.
    if(process.argv.includes('--target-stdin')){
      const target=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
      const result=await invoke('atlas_open',target)
      assert.equal(result.mode,'switch')
      assert(result.queued ? !result.rendered&&!result.located : result.rendered&&result.located)
      console.log('target-response',JSON.stringify(result))
      return
    }
    if(process.argv.includes('--background')){
      const start=Date.now()
      const result=await invoke('atlas_open')
      console.log(result)
      assert(result.mode==='switch'&&result.queued===true&&result.rendered===false)
      assert(Date.now()-start<5000,'Background acceptance took too long')
      return
    }
    const list=await invoke('atlas_sessions',{limit:30})
    assert(list.total>0&&!list.unavailable)
    const word='目前这个版本还有bug'
    const hits=await invoke('atlas_search',{query:word})
    const hit=hits.items.find(h=>h.turn===1&&h.field==='question'&&h.snippet.includes('对话没完成'))
    assert(hit)
    const target={session:hit.session,id:hit.id}
    const row=await invoke('atlas_turn',target)
    assert(row.text.includes(word)&&!row.text.includes('codex-clipboard-'))
    console.log({sessions:list.total,hits:hits.total,turn:row.turn,turns:row.turns,clean:true})
    if(process.argv.includes('--switch')){
      const result=await invoke('atlas_open')
      assert(result.rendered&&result.mode==='switch')
      console.log(result)
    }
    if(process.argv.includes('--open')){
      const result=await invoke('atlas_open',target)
      assert(result.rendered&&result.mode==='switch'&&result.located)
      console.log(result)
    }
    absent()
    console.log(process.argv.includes('--coexist')?'No desktop window needed':'Desktop absent before and after all calls')
  }finally{child.stdin.end();setTimeout(()=>child.kill(),3000).unref()}
}
run().catch(e=>{console.error(e.name,e.code,e.stack?.split('\n').filter(l=>l.includes('test-installed.cjs')).slice(0,3));process.exitCode=1})
