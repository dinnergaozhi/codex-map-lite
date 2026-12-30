'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {setTimeout:delay}=require('node:timers/promises')
const {temporary,rpcError}=require('../desktop/compatibility')
const {connectOnce,checkIdentity,preconnect}=require('../desktop/startup')
const {identity}=require('../desktop/privacy')

const valid={account:{type:'chatgpt'},userId:'one',workspaceRouting:{chatgptAccountId:'work'}}
function fixture(){
  const state={opened:0,closed:0,reads:0,events:new EventEmitter()}
  state.server=async fn=>{
    state.opened++
    try{
      return await fn(async method=>{
        if(method==='getAuthStatus') throw rpcError(method,{code:-32601})
        assert.equal(method,'account/read')
        state.reads++
        return valid
      },state.events,{codex:'1.0.0'})
    }finally{state.closed++}
  }
  return state
}
test('preconnect only warms the handshake, never an account or its history',async()=>{
  const s=fixture()
  const first=preconnect(s.server)
  await delay(5)
  assert.deepEqual([s.opened,s.reads],[1,0])
  const lease=await connectOnce(first,()=>{},new AbortController().signal)
  await lease.run(identity)
  assert.deepEqual([s.opened,s.reads,s.closed],[1,2,1])
  await first(identity)
  assert.deepEqual([s.opened,s.reads,s.closed],[2,3,2])
})
test('an idle or disconnected preconnection expires without reading data',async()=>{
  for(const disconnect of [false,true]){
    const s=fixture()
    const first=preconnect(s.server,disconnect?2000:5)
    if(disconnect) s.events.emit('disconnect')
    await delay(20)
    assert.deepEqual([s.opened,s.reads,s.closed],[1,0,1])
    await first(identity)
    assert.deepEqual([s.opened,s.reads,s.closed],[2,1,2])
  }
})
test('first history uses the just-verified connection once and still rereads identity',async()=>{
  const s=fixture()
  const lease=await connectOnce(s.server,info=>assert.equal(info.codex,'1.0.0'),new AbortController().signal)
  assert.equal(s.opened,1)
  assert.equal((await lease.run(identity)).key,lease.user.key)
  assert.deepEqual([s.opened,s.reads,s.closed],[1,2,1])
  await lease.run(identity)
  assert.deepEqual([s.opened,s.closed],[2,2])
})
test('expired, disconnected, released and revoked startup connections cannot be reused',async()=>{
  for(const reason of ['timeout','disconnect','release','abort']){
    const s=fixture(),controller=new AbortController()
    const lease=await connectOnce(s.server,()=>{},controller.signal,10)
    if(reason==='abort') controller.abort()
    if(reason==='disconnect') s.events.emit('disconnect')
    if(reason==='release') lease.release()
    await delay(25)
    assert.equal(s.closed,1)
    if(reason==='abort') assert.throws(()=>lease.run(identity),{name:'AbortError'})
    else {await lease.run(identity);assert.equal(s.opened,2)}
  }
})
test('a cold transport failure gets one fresh attempt, never a cached identity',async()=>{
  const s=fixture()
  let attempts=0,retries=0
  const controller=new AbortController()
  const server=async fn=>{
    if(++attempts===1) throw temporary('timeout')
    return s.server(fn)
  }
  const lease=await checkIdentity(()=>connectOnce(server,()=>{},controller.signal),()=>retries++,controller.signal)
  lease.release()
  assert.deepEqual([attempts,retries,s.reads],[2,1,1])
})
test('bounded retries, abort during backoff, and no retry of login or compatibility failures',async()=>{
  let calls=0
  await assert.rejects(checkIdentity(async()=>{calls++;throw rpcError('account/read',{code:503})}),{code:'CODEX_TRANSIENT'})
  assert.equal(calls,2)
  const controller=new AbortController()
  await assert.rejects(checkIdentity(async()=>{calls++;throw temporary('offline')},()=>controller.abort(),controller.signal),{name:'AbortError'})
  assert.equal(calls,3)
  for(const result of [{account:null},{account:{type:'chatgpt'}},null]){
    let reads=0
    await assert.rejects(checkIdentity(()=>identity(async()=>{reads++;return result})))
    assert.equal(reads,1)
  }
})
