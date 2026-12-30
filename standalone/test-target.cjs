'use strict'
// Verify the actual secondary-launch IPC. The disposable host has no write access
// to the profile. Only the chosen IDs go through the launcher, never stdout.
const {join}=require('node:path')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {dest:built,version,name}=require('./build.cjs')
const installed=process.argv.includes('--installed')
const dest=installed?join(process.env.LOCALAPPDATA,'CodexMapLite','marketplace','plugins',name):process.env.LITE_PACKAGE||built
assert.equal(require(join(dest,'package.json')).version,version)
const {host,live}=require(join(dest,'workspace/page.cjs'))
const {reader}=require(join(dest,'data.cjs'))
const {openMap}=require(join(dest,'switch.cjs'))
async function installedOpen(target){
  const rpc=spawn(process.execPath,[join(__dirname,'test-installed.cjs'),'--coexist','--target-stdin'],{
    windowsHide:true,stdio:['pipe','pipe','inherit'],timeout:75000
  })
  let response
  require('node:readline').createInterface({input:rpc.stdout}).on('line',line=>{
    if(line.startsWith('target-response '))response=JSON.parse(line.slice(16))
    else console.log(line)
  })
  rpc.stdin.end(JSON.stringify(target))
  const [code]=await once(rpc,'close')
  assert.equal(code,0)
  assert(response)
  return response
}
async function run(){
  const source=reader()
  const {sessions}=await source.read()
  const chosen=sessions.find(s=>s.turns.length>=2&&!s.error)
  assert(chosen)
  const api=live()
  api.save=async()=>({saved:true})
  // Permissions are bound to the original read-only source above. Keep the
  // secondary launcher's switch.disabled flag in the temporary lab.
  if(!installed&&process.env.LITE_PACKAGE)process.env.LOCALAPPDATA=join(dest,'..','secondary')
  const server=await host(api)
  const child=spawn(join(dest,'windows',version,'MapSwitch.exe'),['--auto'],{stdio:['pipe','pipe','inherit'],windowsHide:true})
  const ready=Promise.withResolvers()
  const status=[]
  const lines=require('node:readline').createInterface({input:child.stdout})
  lines.on('line',line=>{
    if(line==='map')api.prepare()
    if(line.startsWith('ready '))ready.resolve()
    else if(line==='rendered'||line==='queued'||line==='missing'||line==='workspace changed')status.push(line)
  })
  child.once('exit',()=>ready.reject(Error('Host not running')))
  child.stdin.write(server.url+'\n\n')
  const timer=setTimeout(()=>ready.reject(Error('host timeout')),12000)
  try{
    await ready.promise
    const target={session:chosen.id,id:chosen.turns[1].id}
    const t=Date.now()
    const reply=installed?await installedOpen(target):await openMap(source,target)
    const elapsed=Date.now()-t
    console.log('secondary launch',elapsed,'ms',reply.mode,reply.rendered,reply.queued)
    if(process.argv.includes('--expect-queued')){
      assert(reply.queued&&!status.includes('rendered'))
      assert(elapsed<5000)
    }
    assert.equal(reply.mode,'switch')
    if(reply.queued){
      assert(!reply.rendered&&!reply.located)
      const focus=spawn('pwsh.exe',['-NoProfile','-File',join(__dirname,'focus-test.ps1')],{stdio:'inherit',windowsHide:true})
      await once(focus,'close')
      for(let i=0;i<120&&!status.includes('rendered')&&!status.includes('missing');i++)await new Promise(r=>setTimeout(r,100))
    }else assert(reply.located&&reply.rendered)
    assert(status.includes('rendered'))
    const invalid=await openMap(source,{...target,id:'not-present'})
    console.log('invalid response',{queued:invalid.queued,rendered:invalid.rendered,error:!!invalid.error},status)
    if(invalid.queued){
      assert(!invalid.rendered&&!invalid.located)
      const focus=spawn('pwsh.exe',['-NoProfile','-File',join(__dirname,'focus-test.ps1')],{stdio:'inherit',windowsHide:true})
      await once(focus,'close')
    }else assert(invalid.error)
    for(let i=0;i<120&&!status.includes('missing');i++)await new Promise(r=>setTimeout(r,100))
    assert(status.includes('missing'))
    console.log('PASS target visible, missing turn rejected, native IPC',status)
  }finally{
    clearTimeout(timer)
    child.stdin.end()
    if(child.exitCode===null)await once(child,'close')
    server.close()
  }
}
run().catch(e=>{console.error(e.name,e.message.slice(0,240));process.exitCode=1})
