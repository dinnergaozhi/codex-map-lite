'use strict'
const {chromium} = require('playwright-core')
const {join} = require('node:path')
const assert = require('node:assert/strict')
const plugin=process.env.LITE_PACKAGE||require('./build.cjs').dest
const {host,live}=require(join(plugin,'workspace/page.cjs'))
const {blank,stats}=require(join(plugin,'workspace/activity.js'))

function sample(){
  return {verify:async()=>{},canLocate:async()=>true,activity:()=>blank(),read:async()=>{
    const data=require('./preview/sample.cjs')()
    for(const s of data.sessions){
      s.dir=s.project=s.group
      s.updated=s.turns.at(-1).time
      for(const t of s.turns)t.stats=stats(blank())
    }
    return data
  }}
}

const real = process.argv.includes('--real')
async function test(){
  const source = real ? live() : sample()
  const server = await host(source,console.log)
  let browser
  try {
    assert.equal((await fetch(new URL('/data',server.url),{method:'POST'})).status,403)
    assert.equal((await fetch(new URL('/access.js',server.url))).status,404)
    browser = await chromium.launch({channel:'chrome',headless:true})
    const page = await browser.newPage({viewport:{width:1707,height:876}})
    page.setDefaultTimeout(real?45000:5000)
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(real?e.name:e.stack)})
    page.on('response',r=>{if(r.status()>399) console.error(r.status(),new URL(r.url()).pathname)})
    await page.goto(server.url)
    const capture=async name=>{
      if(real||!process.argv.includes('--demo'))return
      await page.waitForFunction(()=>!document.getAnimations().length)
      await page.waitForSelector('#status',{state:'hidden',timeout:9000})
      await page.screenshot({path:join(__dirname,'../docs/screenshots',name+'.png')})
    }
    const follow = title => page.evaluate(encoded=>window.mapThread(encoded),Buffer.from(title).toString('base64'))
    if(!real)await follow('地图交互方案')
    await page.waitForSelector('html[data-ready=true] .picked[data-rendered]')
    if(!real)assert(await page.evaluate(()=>current.title==='地图交互方案' && index===3))
    await page.waitForFunction(()=>$('antTabs').offsetWidth>0)
    assert(await page.evaluate(()=>window.confirmMap()))
    assert.equal(await page.locator('#mapVersion').innerText(),'v'+require(join(plugin,'package.json')).version)
    assert.equal(await page.locator('#antActions .action-branch:visible,#antActions .action-detail:visible').count(),0)
    for(const width of [1707,1447,1050,793]){
      await page.setViewportSize({width,height:width>1050?876:680})
      await page.waitForFunction(()=>document.getAnimations().length===0)
      await page.evaluate(()=>locate(true))
      const info=await page.evaluate(()=>({
        side:$('side').offsetWidth,canvas:$('viewport').offsetWidth,detail:$('detail').offsetWidth,
        tabs:document.querySelectorAll('#top .tabs button').length,tools:$('tools').offsetWidth,
        selected:!!document.querySelector('.picked'),threads:$('threads').childElementCount,
        topOverflow:$('top').scrollWidth-$('top').clientWidth
      }))
      console.log(width,info)
      assert(info.side>0&&info.canvas>220&&info.detail>=280&&info.tabs===4&&info.tools>0&&info.threads>0&&info.selected)
      if(width===1707&&!real)await capture('map')
      if(width===1707&&!real) await page.screenshot({path:join(__dirname,'../.test-output/workspace-094.png')})
    }
    await page.setViewportSize({width:1707,height:876})
    if(!real){
      const target=await page.evaluate(()=>({session:current.id,id:current.turns[0].id}))
      const locateTarget=value=>page.evaluate(encoded=>window.confirmMap(encoded),Buffer.from(JSON.stringify(value)).toString('base64'))
      assert(await locateTarget(target))
      assert(await page.evaluate(()=>index===0))
      assert.equal(await locateTarget({...target,id:'missing'}),false)
    }
    const activity=page.waitForResponse(r=>new URL(r.url()).pathname==='/activity')
    await page.click('#antTabs .ant-segmented-item:nth-child(2)')
    assert.equal((await activity).status(),200)
    await page.waitForSelector('#activity .panel')
    await page.waitForFunction(()=>$('activity').textContent.trim().length>0)
    await page.click('#antTabs .ant-segmented-item:first-child')
    const grip=page.locator('#detailGrip')
    const w=await page.locator('#detail').evaluate(n=>n.offsetWidth)
    await grip.press('ArrowRight')
    await page.waitForFunction(prev=>$('detail').offsetWidth<prev,w)
    await grip.press('Enter')
    await page.click('#timeMode')
    await page.waitForSelector('#timeline:visible')
    await capture('timeline')
    await page.click('#mapMode')
    await page.click('#readMode')
    await page.waitForSelector('body.reading')
    await page.click('#mapMode')
    await page.click('#compareMode')
    await page.waitForSelector('dialog[open]')
    await capture('compare')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+k')
    await page.waitForSelector('#finder[open]')
    if(!real&&process.argv.includes('--demo')){
      await page.fill('#query','提问')
      await page.waitForSelector('#results > *')
      await capture('search')
      await page.click('#openHit')
      await page.waitForSelector('#finder[open]',{state:'hidden'})
      await capture('result')
    }else await page.keyboard.press('Escape')
    await page.evaluate(()=>refresh(true))
    assert(await page.locator('#side').isVisible())
    assert(await page.locator('#detail').isVisible())
    if(!real){
      source.verify=async()=>{throw Error('revoked')}
      assert.equal(await page.evaluate(()=>window.confirmMap()),false)
      assert.equal(await page.locator('#paper,.card').count(),0)
    }
    assert.deepEqual(errors,[])
    console.log('full page passed')
  }finally{await browser?.close();server.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
