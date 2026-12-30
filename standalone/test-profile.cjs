'use strict'
// Exercise the packaged renderer + real disk storage against a private account and a fake Codex RPC.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const dest=process.env.LITE_PACKAGE||require('./build.cjs').dest
const qa=path.resolve(__dirname,'../.test-output')
fs.mkdirSync(qa,{recursive:true})
const app=fs.mkdtempSync(path.join(qa,'profile-094-'))
const original=process.env.LOCALAPPDATA
process.env.LOCALAPPDATA=app
const {host,live}=require(path.join(dest,'workspace/page.cjs'))
const {reader,denied,query}=require(path.join(dest,'data.cjs'))
const {grant,current,personal,change}=require(path.join(dest,'permissions.cjs'))
const {scope,sessionIdentity}=require(path.join(dest,'core/privacy'))
process.env.LOCALAPPDATA=original
const threads=[
  {cwd:'D:\\Projects\\codex-map',name:'项目切换与历史记录'},
  {cwd:'D:\\Projects\\阅读笔记',name:'整理本周阅读清单',projectId:'books'},
  {cwd:'D:\\Projects\\codex-map',name:'独立工作区',projectId:'separate'},
  {cwd:'D:\\Projects\\演示文稿',name:'准备项目展示',projectId:'slides'}
].map((s,i)=>({...s,id:'s'+i,createdAt:1798452000-i*600,updatedAt:1798452100-i*600}))
let workspace='演示工作区'
const reads=[]
async function rpc(method,params){
  if(method==='getAuthStatus')return {authMethod:'chatgpt'}
  if(method==='accountSession/list')return {activeSessionId:'demo',sessions:[{
    sessionId:'demo',userId:'example',selectedWorkspaceAccountId:workspace,isActive:true,
    workspaces:[{accountId:workspace,name:workspace,isDeactivated:false}]
  }]}
  if(method==='thread/list')return {data:threads}
  if(method==='thread/turns/list'){
    const i=Number(params.threadId.slice(1))
    reads.push(i)
    return {data:[{id:'same',status:'completed',startedAt:1798452000,items:[
      {type:'userMessage',content:[{type:'text',text:['切换项目后，如何找回上次收藏的内容？','这周想读的书有哪些？','仅限独立项目','未授权内容'][i]}]},
      {type:'agentMessage',phase:'final_answer',text:'在左侧打开「我的收藏」，可以按项目或备注关键词搜索。'}
    ]}]}
  }
  throw Error(method)
}
const run=fn=>fn(rpc)
async function test(){
  const {key}=await sessionIdentity(rpc)
  const dir=path.join(app,'CodexMapLite/grants')
  fs.mkdirSync(dir,{recursive:true})
  const ids=threads.map(t=>scope(t).id)
  assert(await reader(null,run).needsSetup())
  assert.equal(reads.length,0)
  fs.writeFileSync(path.join(dir,key+'.json'),JSON.stringify({project:ids[0],revision:'legacy'}))
  const legacy=reader(null,run)
  assert(!await legacy.needsSetup())
  assert.equal((await legacy.read()).sessions.length,1)
  assert.deepEqual(reads,[0])
  const browser=await chromium.launch({channel:'chrome'})
  let service,page
  const errors=[]
  async function open(){
    await page?.close()
    service?.close()
    service=await host(live(run),console.log)
    page=await browser.newPage({viewport:{width:1440,height:950}})
    page.setDefaultTimeout(6000)
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
    await page.goto(service.url)
    await ready()
  }
  const ready=()=>page.waitForSelector('html[data-ready=true] .picked[data-rendered]')
  const click=sel=>page.click(sel)
  const modal=()=>page.waitForSelector('#catalog input')
  const apply=async()=>{
    await Promise.all([page.waitForEvent('domcontentloaded'),click('#proceed')])
    await ready()
  }
  const shot=async name=>{
    await page.waitForFunction(()=>document.getAnimations().length===0)
    await page.screenshot({path:path.join(qa,'lite-094-'+name+'.png')})
  }
  const note='下次从这里继续，先核对项目范围，再查看收藏。'
  try{
    await open()
    await click('#settings')
    await modal()
    assert.equal(await page.locator('#catalog input:checked').count(),1)
    await page.fill('#filterProjects','阅读')
    await click('#selectAll')
    await page.fill('#filterProjects','')
    assert.equal(await page.locator('#chosen').innerText(),'已选 2 项')
    assert.deepEqual([...new Set(reads)],[0])
    const invalid=await page.evaluate(async()=>{try{
      await api.update('configure',{projects:['0'.repeat(64)],interval:0,mcp:'navigate'})
    }catch(e){return e.message}})
    assert.match(invalid,/无效/)
    await page.selectOption('#interval','60')
    await apply()
    assert.equal(await page.locator('#projects option').count(),2)
    assert.equal(grant(key).interval,60)
    await assert.rejects(legacy.verify(),new RegExp(denied))
    const two=reader(null,run)
    assert.equal(query((await two.read()).sessions,'atlas_search',{query:'这周'}).total,1)
    await page.selectOption('#projects',ids[1])
    assert.equal(await page.evaluate(()=>current.id),'s1')
    assert.equal(await page.locator('.nativeJump').count(),0)
    await page.evaluate(()=>{window.chrome.webview={postMessage:payload=>{window.lastJump=payload}}})
    await page.selectOption('#projects',ids[0])
    const jumps=[]
    page.on('request',r=>{if(r.url().endsWith('/jump'))jumps.push(r.url())})
    const card=page.locator('.picked[data-rendered]')
    await card.click()
    await card.getByRole('button',{name:'详情',exact:true}).click()
    assert.equal(jumps.length,0)
    assert(await card.locator('footer').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await card.getByRole('button',{name:'前往 Codex'}).click()
    await page.waitForFunction(()=>window.lastJump?.session==='s0')
    assert.equal(await page.evaluate(()=>lastJump.number),1)
    assert.equal(jumps.length,1)
    await page.evaluate(()=>{zoom(1.2);saveNow()})
    await click('#antActions .action-star')
    await click('#antActions .action-note')
    await page.fill('#memo',note)
    await page.waitForFunction(t=>document.documentElement.dataset.saved==='true'&&view.notes['s0:same']===t,note)
    await page.evaluate(()=>window.flushMap())
    assert.equal(personal(key).read().view.camera.key,'s0:same')
    const beforeZoom=await page.evaluate(()=>z)
    assert.equal(personal(key).read().view.notes['s0:same'],note)
    assert(!JSON.stringify((await two.read()).sessions).includes(note))
    await open()
    assert.equal(await page.evaluate(()=>z),beforeZoom)
    assert.equal(await page.locator('#starCount').innerText(),'1')
    await click('#antActions .action-note')
    assert.equal(await page.inputValue('#memo'),note)
    await shot('restored')
    await click('#bookmarks')
    assert((await page.innerText('#entries')).includes(note))
    await page.keyboard.press('Escape')
    await click('#settings')
    await modal()
    await shot('settings')
    await page.uncheck('#catalog input[value="'+ids[0]+'"]')
    await page.selectOption('#mcp','read')
    await apply()
    assert.equal(await page.locator('#projects option').count(),1)
    assert.equal(await page.locator('#starCount').innerText(),'0')
    assert(!await page.evaluate(()=>JSON.stringify(view).includes('s0:same')))
    await assert.rejects(two.read(),new RegExp(denied))
    assert.equal(query((await reader(null,run).read()).sessions,'atlas_search',{query:'切换项目后'}).total,0)
    await click('#antActions .action-star')
    await click('#antActions .action-note')
    await page.fill('#memo','第二个项目的备注')
    await click('#settings')
    await modal()
    await page.check('#catalog input[value="'+ids[0]+'"]')
    await page.selectOption('#mcp','off')
    await apply()
    assert.equal(await page.locator('#starCount').innerText(),'2')
    assert.equal(await page.evaluate(()=>view.notes['s0:same']),note)
    await assert.rejects(reader(null,run).verify(),new RegExp(denied))
    await click('#settings')
    await modal()
    await click('#revoke')
    await click('#dismiss')
    await modal()
    assert.equal(grant(key).projects.length,2)
    await click('#revoke')
    await click('#proceed')
    await page.waitForSelector('#welcome:visible')
    assert(!current(key).revision)
    assert(await page.evaluate(()=>window.confirmMap()),'setup window not acknowledged')
    assert.equal(await page.locator('.card').count(),0)
    assert.equal(Object.keys(personal(key).read().view.stars).length,2)
    await click('#proceed')
    await modal()
    assert(await page.isDisabled('#proceed'))
    await page.check('#catalog input[value="'+ids[2]+'"]')
    await apply()
    assert.equal(await page.evaluate(()=>current.id),'s2')
    assert.equal(await page.locator('#starCount').innerText(),'0')
    await click('#settings')
    await modal()
    await click('#erase')
    await page.fill('#eraseText','删除')
    assert(await page.isDisabled('#proceed'))
    await page.fill('#eraseText','清除')
    await click('#proceed')
    await page.waitForSelector('#welcome:visible')
    assert.equal(personal(key).read(),null)
    assert(!current(key).revision)
    assert(await page.evaluate(()=>window.confirmMap()),'setup window not acknowledged')
    assert(!reads.includes(3))
    assert.deepEqual(errors,[])
    change(current(key),{projects:[ids[0]],interval:0,mcp:'navigate'},new Set(ids))
    await open()
    workspace='另一个工作区'
    assert.equal(await page.evaluate(()=>window.confirmMap()),false)
    assert.equal(await page.locator('#paper').count(),0)
    assert.equal(current((await sessionIdentity(rpc)).key).revision,null)
    console.log('PASS legacy, scoped reads, project IDs, restart, hidden edits, tool access, revoke, clear, identity switch')
  }finally{await browser.close();service?.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
