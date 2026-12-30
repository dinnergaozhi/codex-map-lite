'use strict'
const {chromium}=require('playwright-core')
const path=require('node:path'),assert=require('node:assert/strict')
const dest=process.env.LITE_PACKAGE||require('./build.cjs').dest
if(!process.env.LITE_PACKAGE)require('./build.cjs').build()
const {reader,bind,denied,query}=require(path.join(dest,'data.cjs'))
const {host}=require(path.join(dest,'view.cjs'))
const {valid}=require(path.join(dest,'server.cjs'))
const {execFileSync}=require('node:child_process')
const live=process.argv.includes('--real')
function noDesktop(){
  if(live&&process.platform==='win32'){
    const result=execFileSync(path.join(process.env.SystemRoot,'System32/tasklist.exe'),['/FI','IMAGENAME eq Codex Map.exe','/NH'],{windowsHide:true})
    assert(!result.toString().includes('Codex Map.exe'),'Desktop instance detected')
  }
}
function sample(){
 const titles=['优化地图打开速度','整理插件使用说明','核对测试范围','完善项目选择','修复图片显示','验证账号切换','检查搜索排序','整理版本记录']
 const qs=['怎么缩短首次打开地图的时间？','如何验证调整后的加载效果？','对比前后两次测试结果']
 return {sessions:titles.map((title,j)=>({title,group:'codex-map',id:'s'+j,turns:qs.map((q,i)=>({
  key:'s'+j+':t'+i,id:'t'+i,question:j?title+' · '+q:q,
  answer:i===0?'建议优先显示最近的会话，再在后台读取其他项目。这样可以先打开上次选中的轮次。\n\n### 验证方法\n\n1. 重启地图，记录首次出现正文的时间。\n2. 搜索旧会话，确认轮次顺序。\n\n**检查范围**\n\n| 场景 | 结果 |\n|---|---|\n| 首次加载 | 已验证 |\n| 切换项目 | 已验证 |':'测试覆盖搜索、定位和阅读。<script>bad()</script> ![x](https://invalid.example/img)',
  status:'completed',time:1798400000-j*3600+i*60,stats:{commands:3,files:2,tools:1}
 }))}))}
}
async function test(){
  noDesktop()
  const owner={key:'a',project:'p',revision:'r'}
  for(const k of Object.keys(owner))assert.throws(()=>bind(owner,{...owner,[k]:'other'}),new RegExp(denied))
  assert(!valid('atlas_open',{id:'x'}))
  assert(!valid('atlas_search',{query:'  '}))
  assert(!valid('atlas_turn',{session:'a',id:'b',path:'private'}))
  assert(!valid('atlas_search',{query:'abc',limit:31}))
  assert(!valid('atlas_grant',{}))
  assert(valid('atlas_setup',{}))
  assert(!valid('atlas_setup',{projects:['x'],mcp:'navigate'}))
  let revoked=false,ready
  const data=live?reader():{read:async()=>sample(),verify:async()=>{}}
  const {sessions}=await data.read()
  assert(sessions.length&&!sessions.some(s=>s.error))
  assert(sessions.every(s=>s.group==='codex-map'))
  assert(!sessions.some(s=>s.turns.some(t=>/Image attachment: true|# Files mentioned by the user:/.test(t.question))))
  const word=live?'目前这个版本还有bug':'如何验证调整'
  const result=query(sessions,'atlas_search',{query:word})
  assert(result.total>=2)
  const {session,id}=result.items[0]
  assert(query(sessions,'atlas_turn',{session,id}).text.includes(word))
  const view=await host({read:data.read,verify:async()=>{if(revoked)throw Error(denied);await data.verify()}},{session,id},r=>{ready=r})
  const {origin,hash}=new URL(view.url)
  const headers={Authorization:'Bearer '+hash.slice(1)}
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    for(const h of [{},{Authorization:'Bearer bad'},{...headers,Origin:'https://invalid.example'}]){
      assert.equal((await fetch(origin+'/data',{method:'POST',headers:h})).status,403)
    }
    const p=await browser.newPage({viewport:{width:1460,height:900}})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.name))
    p.on('request',req=>{if(!req.url().startsWith(origin+'/')) errors.push('external')})
    p.setDefaultTimeout(20000)
    const confirmed=p.waitForResponse(r=>r.url()===origin+'/ready')
    await p.goto(view.url)
    assert.equal((await confirmed).status(),200)
    await p.waitForSelector('#cover',{state:'hidden'})
    assert(ready?.rendered&&ready.located)
    assert.equal(p.url(),origin+'/')
    assert.equal(await p.locator('.card').count(),ready.turns)
    assert((await p.locator('.question').textContent()).includes(word))
    assert(await p.locator('.picked').isVisible())
    await p.locator('input').fill(word)
    assert.equal(await p.locator('.row').count(),result.total)
    await p.locator('.row').first().click()
    assert((await p.locator('#reader mark').first().textContent()).includes(word))
    await p.locator('input').fill('')
    await p.locator('#next:not(:disabled),#prev:not(:disabled)').first().click()
    await p.locator('#plus').click()
    assert.equal(await p.locator('#zoom').innerText(),'110%')
    await p.locator('#locate').click()
    await p.locator('#close').click()
    await p.locator('.picked').click()
    await p.locator('#refresh').click()
    await p.waitForSelector('#refresh:enabled')
    if(!live){
      await p.locator('.row').first().click()
      await p.locator('#zoom').click()
      await p.screenshot({path:'.test-output/lite-sample.png'})
    }
    for(const width of [1050,830,460]){
      await p.setViewportSize({width,height:700})
      assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
    }
    revoked=true
    await p.evaluate(()=>verify())
    assert(await p.locator('#cover').isVisible())
    assert.equal(await p.locator('.card').count(),0)
    assert.equal(await p.locator('#reader').textContent(),'')
    assert.deepEqual(errors,[])
    noDesktop()
    console.log({live,...ready,hits:result.total,desktop:live?'absent':'mock',network:'loopback only',access:'invalid requests blocked, revoke cleared content'})
  }finally{await browser.close();view.close()}
}
test().catch(e=>{console.error(e.name,e.code,e.stack?.split('\n').filter(s=>s.includes('test-ui.cjs')).slice(0,2));process.exitCode=1})
