'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {load}=require('../standalone/update.cjs')
const base='https://github.com/demo/lite/releases/latest/download'
const redirect=location=>new Response(null,{status:302,headers:{location}})
test('GitHub latest -> version -> asset with one timeout and no credentials',async t=>{
  const urls=[]
  const mock=t.mock.method(global,'fetch',async(url,opts)=>{
    assert.equal(opts.redirect,'manual')
    assert.equal(opts.credentials,'omit')
    urls.push(url.href)
    return [redirect('/demo/lite/releases/download/v1/latest.json'),
      redirect('https://release-assets.githubusercontent.com/file?token=sample'),
      new Response('ok')][urls.length-1]
  })
  assert.equal((await load(base,'latest.json',10)).toString(),'ok')
  assert.equal(urls.length,3)
  assert.equal(urls[0],base+'/latest.json')
  assert.equal(mock.mock.calls[0].arguments[1].signal,mock.mock.calls[2].arguments[1].signal)
})
test('reject downgrade, credentials, unrelated hosts, lookalikes and ports before second request',async t=>{
  let destination
  const mock=t.mock.method(global,'fetch',async()=>redirect(destination))
  for(destination of ['http://github.com','https://a:b@github.com','https://untrusted.invalid',
    'https://release-assets.githubusercontent.com.invalid','https://objects.githubusercontent.com:8080']){
    mock.mock.resetCalls()
    await assert.rejects(load(base,'latest.json',30),/更新地址/)
    assert.equal(mock.mock.callCount(),1)
  }
})
test('limit redirects and streamed size',async t=>{
  const mock=t.mock.method(global,'fetch',async()=>redirect('/loop'))
  await assert.rejects(load(base,'latest.json',30),/更新地址/)
  assert.equal(mock.mock.callCount(),5)
  mock.mock.mockImplementation(async()=>new Response('abcd'))
  await assert.rejects(load(base,'latest.json',3),/大小/)
})
