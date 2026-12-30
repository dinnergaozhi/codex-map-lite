'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {serverInfo,rpcError,checkPage}=require('../desktop/compatibility')
const {loadHistory}=require('../desktop/history')
const {identity,scope}=require('../desktop/privacy')

test('handshake exposes only build numbers, unknown builds use capability checks',()=>{
  const hello={userAgent:'codex_map/0.180.0-alpha.5.1 (Windows) extra',codexHome:'private'}
  assert.deepEqual(serverInfo(hello),{map:require('../package.json').version,codex:'0.180.0-alpha.5.1'})
  assert.equal(serverInfo({userAgent:'codex_map/9.10.11'}).codex,'9.10.11')
  assert.equal(serverInfo({userAgent:'unknown'}).codex,null)
  assert.throws(()=>serverInfo(null),/initialize/)
})
test('login, missing identity and unsupported RPCs are distinct',async()=>{
  await assert.rejects(identity(async()=>({account:null})),/登录/)
  await assert.rejects(identity(async()=>({account:{type:'chatgpt'}})),/用户标识/)
  await assert.rejects(identity(async()=>({account:{type:'chatgpt'},userId:'A'})),/accountSession/)
  for(const code of [-32601,-32602]){
    const err=rpcError('thread/list',{code,message:'private error'})
    assert.match(err.message,/thread\/list.*不兼容/)
    assert.doesNotMatch(err.message,/private/)
  }
  assert.equal(rpcError('thread/list',{code:500,message:'busy'}).message,'busy')
})
test('malformed pages stop reads without converting incompatibility into empty history',async()=>{
  for(const page of [null,{}, {data:[{}]}, {data:[],nextCursor:3}, {data:[{id:'1',cwd:2}]}])
    assert.throws(()=>checkPage('thread/list',page),/thread\/list/)
  checkPage('thread/turns/list',{data:[{id:'a'}]},'summary')
  const thread={id:'one',cwd:'D:/example'}
  const server=run=>run(async method=>method==='thread/list'?{data:[thread]}:{data:[{id:'a',items:null}]})
  await assert.rejects(loadHistory(()=>{},[],null,new Set([scope(thread).id]),async()=>{},null,server),/thread\/turns\/list/)
})
test('Windows icon contains independent PNG layers for small and large targets',()=>{
  const ico=require('node:fs').readFileSync('desktop/icon.ico')
  assert.equal(ico.readUInt16LE(2),1)
  const sizes=Array.from({length:ico.readUInt16LE(4)},(_,i)=>{
    const entry=6+i*16, offset=ico.readUInt32LE(entry+12)
    assert.equal(ico.toString('ascii',offset+1,offset+4),'PNG')
    assert.equal(ico.readUInt32BE(offset+16),ico[entry]||256)
    return ico[entry]||256
  })
  assert.deepEqual(sizes,[16,20,24,32,40,48,64,128,256])
})
