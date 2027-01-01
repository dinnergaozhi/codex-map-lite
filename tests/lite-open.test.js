const test=require('node:test')
const assert=require('node:assert/strict')
const {openMap}=require('../standalone/plugin/switch.cjs')

const source={verify:async()=>({mcp:'navigate'})}
const unexpected=()=>assert.fail('unexpected launch')
test('surviving MCP takes over after two transient native owners disappear',()=>{
  const {watchOwner}=require('../standalone/plugin/switch.cjs')
  const queue=[],live=new Set([11,22])
  let owner={pid:11},calls=0
  watchOwner(()=>calls++,()=>owner,pid=>live.has(pid),fn=>queue.push(fn))
  queue.shift()()
  live.delete(11)
  owner={pid:22}
  queue.shift()()
  assert.equal(calls,0)
  live.clear()
  queue.shift()()
  assert.equal(calls,1)
  assert.equal(queue.length,0)
})
test('a stopped owner suppresses takeover, absent owner permits recovery',()=>{
  const {watchOwner}=require('../standalone/plugin/switch.cjs')
  let calls=0
  for(const owner of [{pid:11,stopped:true},null]){
    watchOwner(()=>calls++,()=>owner,()=>false,fn=>fn())
    assert.equal(calls,owner?0:1)
  }
})
test('switch retries slow workspace startup and loss of an attached window',()=>{
  const {retryDelay}=require('../standalone/plugin/switch.cjs')
  const auto={mode:'--auto',code:3}
  assert.equal(retryDelay(auto),500)
  assert.equal(retryDelay({...auto,code:1}),500)
  assert.equal(retryDelay({...auto,code:0,ready:true}),500)
  assert.equal(retryDelay({...auto,code:7,ready:true}),500)
  assert.equal(retryDelay({...auto,misses:5}),16000)
  assert.equal(retryDelay({...auto,misses:6}),null)
  assert.equal(retryDelay({...auto,misses:5,ready:true,code:7}),500)
  for(const change of [{code:0},{mode:'--check'},{mode:'--show'},
    {ready:true,stopped:true},{code:2},{code:1,failures:2}]){
    assert.equal(retryDelay({...auto,...change}),null)
  }
})
test('first use opens only the native chooser and cannot grant or query',async()=>{
  const {setup}=require('../standalone/plugin/switch.cjs')
  const first={needsSetup:async()=>true,read:unexpected,verify:unexpected}
  const ack={queued:true,rendered:false}
  assert.equal(await setup(first,async(...args)=>{assert.deepEqual(args,[true]);return ack}),ack)
  assert((await setup(first,async()=>null)).error)
  assert((await setup({needsSetup:async()=>false},unexpected)).error)
  await assert.rejects(setup({needsSetup:async()=>{throw Error('offline')}},unexpected),/offline/)
})
test('Lite background acknowledgement is distinct from actual rendering',async()=>{
  for(const result of [{mode:'switch',rendered:false,queued:true},{mode:'switch',rendered:true}]){
    const data=await openMap(source,{},async show=>{assert.equal(show,true);return result},unexpected)
    assert.deepEqual(data,result)
  }
})
test('Lite missing or failed switch never opens a browser',async()=>{
  for(const launch of [async()=>null,async()=>{throw Error('failed')}]){
    const data=await openMap(source,{},launch,unexpected)
    assert.match(data.error,/Codex/)
  }
})
test('Lite preserves browser opt-in, targeted navigation and access checks',async()=>{
  for(const args of [{browser:true},{browser:true,session:'s',id:'i'}]){
    const data=await openMap(source,args,unexpected,async(pin,input)=>{
      assert.equal(pin.mcp,'navigate')
      assert.equal(input,args)
      return {rendered:true}
    })
    assert.deepEqual(data,{rendered:true,mode:'browser'})
  }
  const target={session:'s',id:'i'}
  const native=await openMap(source,target,async(show,input)=>{
    assert.equal(show,true)
    assert.equal(input.session,'s')
    assert.equal(input.id,'i')
    return {rendered:true,located:true,mode:'switch'}
  },unexpected)
  assert.equal(native.located,true)
  await assert.rejects(openMap({verify:async()=>({mcp:'read'})},{},unexpected,unexpected),/只允许查询/)
})
