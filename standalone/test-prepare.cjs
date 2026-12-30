'use strict'
// Exercise the map signal before WebView2 asks for the authenticated page.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {setTimeout:delay,setImmediate:tick}=require('node:timers/promises')
const dir=process.env.LITE_PACKAGE||require('./build.cjs').dest
const qa=path.resolve(__dirname,'../.test-output')
fs.mkdirSync(qa,{recursive:true})
const original=process.env.LOCALAPPDATA
process.env.LOCALAPPDATA=fs.mkdtempSync(path.join(qa,'prepare-'))
const {live}=require(path.join(dir,'workspace/profile.cjs'))
const {change,current}=require(path.join(dir,'permissions.cjs'))
const {scope,sessionIdentity}=require(path.join(dir,'core/privacy'))
process.env.LOCALAPPDATA=original
const list=['other','child','temp','a','b','c'].map(id=>({id,name:id,cwd:id==='other'?'C:\\outside':'C:\\test',
  createdAt:1,updatedAt:1,parentThreadId:id==='child'?'a':undefined,ephemeral:id==='temp'}))
const project=scope(list.at(-1)).id
let user='user1',delayList,failNext=false,lists=0
const reads=[]
async function rpc(method,args){
  if(method==='getAuthStatus')return {authMethod:'chatgpt'}
  if(method==='accountSession/list')return {activeSessionId:'s',sessions:[{
    sessionId:'s',userId:user,isActive:true,selectedWorkspaceAccountId:'w',workspaces:[{accountId:'w',name:'w',isDeactivated:false}]
  }]}
  if(method==='thread/list'){
    lists++
    if(delayList)await delayList.promise
    if(failNext){failNext=false;throw Error('offline')}
    return {data:list}
  }
  assert.equal(method,'thread/turns/list')
  reads.push(args.threadId)
  return {data:[{id:'same',status:'completed',startedAt:1,items:[
    {type:'userMessage',content:[{type:'text',text:user}]},
    {type:'agentMessage',phase:'final_answer',text:'reply'}
  ]}]}
}
const run=fn=>fn(rpc)
function grant(key){change(current(key),{projects:[project],interval:0,mcp:'navigate'},new Set([project]))}
async function trial(warm,fn){
  lists=0;reads.length=0
  const api=live(run,warm)
  try{
    await tick()
    assert.equal(lists,0,'standby must not read any history')
    api.prepare();api.prepare()
    await tick()
    await fn(api)
  }finally{api.close()}
}
async function test(){
  const key=(await sessionIdentity(rpc)).key
  await trial(false,async api=>{
    assert.equal(lists,0)
    assert.equal((await api.start()).settings,null)
    await assert.rejects(api.read())
    assert.deepEqual(reads,[])
  })
  grant(key)
  for(const warm of [true,false]){
    await trial(warm,async api=>{
      assert.deepEqual(reads,['a','b'])
      await api.start()
      const result=await api.read()
      assert.deepEqual(result.sessions.map(s=>s.id),['a','b','c'])
      assert.equal(lists,1)
      assert.deepEqual(reads,['a','b','c'])
      api.prepare()
      await api.read()
      assert.equal(lists,2)
      assert.deepEqual(reads,['a','b','c'])
    })
  }
  await trial(true,async api=>{
    user='user2'
    grant((await sessionIdentity(rpc)).key)
    await api.start()
    await assert.rejects(api.read())
    user='user1'
  })
  await trial(false,async api=>{
    await api.start()
    change(current(key),null)
    await assert.rejects(api.read())
    grant(key)
  })
  delayList=Promise.withResolvers()
  await trial(false,async api=>{
    assert.equal(lists,1)
    change(current(key),null)
    delayList.resolve()
    await tick()
    assert.deepEqual(reads,[])
    assert.equal((await api.start()).settings,null)
    grant(key)
  })
  delayList=null
  failNext=true
  await trial(true,async api=>{
    await api.start()
    assert.equal((await api.read()).sessions.length,3)
    assert.equal(lists,2)
  })
  await trial(true,async api=>{
    assert.equal(lists,1)
    await delay(2100)
    await api.start()
    await api.read()
    assert.equal(lists,2)
    assert.deepEqual(reads,['a','b','a','b','c'])
  })
  console.log('PASS native-only preparation, bounded reads, scoped results, fresh sync, identity, revoke, offline and expiry')
}
test().catch(e=>{console.error(e);process.exitCode=1})
