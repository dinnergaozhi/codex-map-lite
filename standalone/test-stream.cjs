'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {setImmediate:tick}=require('node:timers/promises')
const root=process.env.LITE_PACKAGE||require('./build.cjs').dest
const old=process.env.LOCALAPPDATA
process.env.LOCALAPPDATA=fs.mkdtempSync(path.resolve(__dirname,'../.test-output/stream-'))
const {live,host}=require(path.join(root,'workspace/page.cjs'))
const {scope,sessionIdentity}=require(path.join(root,'core/privacy'))
const {current,change}=require(path.join(root,'permissions.cjs'))
process.env.LOCALAPPDATA=old
let user='A',slow,reads,items
const threads=Array.from({length:100},(_,i)=>({
  id:'s'+i,cwd:i===0?'D:/private':'D:/sample',name:'thread '+i,createdAt:1,updatedAt:1
}))
const project=scope(threads[1]).id
async function rpc(op,p){
  if(op==='getAuthStatus')return {authMethod:'chatgpt'}
  if(op==='accountSession/list')return {activeSessionId:'x',sessions:[{sessionId:'x',userId:user,
    selectedWorkspaceAccountId:'w',isActive:true,workspaces:[{accountId:'w',isDeactivated:false}]}]}
  if(op==='thread/list'){
    if(p.cursor){await slow.promise;return {data:items.slice(79)}}
    return {data:items.slice(0,80),nextCursor:'80'}
  }
  assert.equal(op,'thread/turns/list')
  reads.push(p.threadId)
  return {data:[{id:'t',status:'completed',startedAt:1,items:[
    {type:'userMessage',content:[{type:'text',text:'hello'}]},
    {type:'agentMessage',phase:'final_answer',text:'answer'}]}]}
}
async function trial(preferred,action){
  user='A'
  items=threads.map(t=>({...t}))
  slow=Promise.withResolvers()
  reads=[]
  const {key}=await sessionIdentity(rpc)
  change(current(key),{projects:[project],interval:0,mcp:'navigate'},new Set([project]))
  const source=live(fn=>fn(rpc))
  try{await source.start();await action(source,key,preferred)}
  finally{slow.resolve();source.close()}
}
async function run(){
  await trial('s10',async(api,key,preferred)=>{
    let first
    const pending=api.read(data=>{first=data},preferred)
    await tick()
    const early=first
    if(early)assert.equal((await api.save({notes:{'s10:t':'editing during pagination'}})).saved,true)
    slow.resolve()
    const full=await pending
    assert(early,'first slice blocked by the last index page')
    assert(early.sessions.some(s=>s.id===preferred))
    assert.equal(full.view.notes['s10:t'],'editing during pagination')
    assert(!Object.hasOwn(full.extra.notes,'s10:t'))
    assert.equal(full.sessions.length,99)
    assert.equal(new Set(reads).size,99)
    assert.equal(reads.length,99)
    assert(!reads.includes('s0'))
    api.loaded()
    assert.equal((await api.read()).unchanged,true)
  })
  await trial('s98',async(api,key,preferred)=>{
    let first
    const pending=api.read(d=>{first=d},preferred)
    await tick()
    assert(!first)
    slow.resolve()
    await pending
    assert(first.sessions.some(s=>s.id===preferred))
  })
  await trial('s1',async(api,key,preferred)=>{
    items[1].forkedFromId='s96'
    let first
    const pending=api.read(d=>{first=d},preferred)
    await tick()
    assert(!first)
    slow.resolve()
    await pending
    assert(first.sessions.some(s=>s.id==='s96'))
    assert.equal(first.sessions.find(s=>s.id===preferred).fork,'s96')
  })
  await trial(null,async(api,key)=>{
    const pending=api.read(()=>{})
    await tick()
    change(current(key),null)
    const before=reads.length
    slow.resolve()
    await assert.rejects(pending)
    assert.equal(reads.length,before,'no new turn reads after revocation during pagination')
  })
  for(const revoke of [true,false])await trial(null,async(api,key)=>{
    const complete=Promise.withResolvers()
    const service=await host({verify:api.verify,read:async(...args)=>{
      const data=await api.read(...args)
      complete.resolve()
      return data
    }})
    const url=new URL(service.url)
    const post=name=>fetch(url.origin+'/'+name,{method:'POST',headers:{
      Authorization:'Bearer '+url.hash.slice(1),'X-Generation':'0'}})
    try{
      slow.resolve()
      assert.equal((await post('initial')).status,200)
      await complete.promise
      if(revoke)change(current(key),null)
      else user='B'
      assert.equal((await post('rest')).status,403)
      assert.equal((await post('check')).status,403)
    }finally{service.close()}
  })
  console.log('PASS first page, preferred sessions, deduplication, revoke and delayed account switch')
}
run().catch(e=>{console.error(e);process.exitCode=1})
