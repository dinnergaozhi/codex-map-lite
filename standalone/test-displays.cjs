'use strict'
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {chromium}=require('playwright-core')
const dest=process.env.LITE_PACKAGE||require('./build.cjs').dest
const {host}=require(join(dest,'workspace/page.cjs'))
const {stats,blank}=require(join(dest,'workspace/activity.js'))
async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    for(const [width,height,scale] of [[1280,720,1],[1366,768,1.25],[1536,864,1.5],[1920,1080,1.5],[2560,1440,1.5],[3840,2160,2],[1600,900,2]]){
      const source={verify:async()=>{},catalog:async()=>[],read:async()=>{
        const data=require('./preview/sample.cjs')()
        for(const s of data.sessions){
          s.dir=s.project=s.group
          for(const t of s.turns)t.stats=stats(blank())
        }
        return data
      }}
      const service=await host(source)
      const page=await browser.newPage({viewport:{width:Math.floor(width/scale),height:Math.floor(height/scale)},deviceScaleFactor:scale})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.name))
      try{
        await page.goto(service.url)
        await page.waitForSelector('html[data-ready=true] .picked[data-rendered]',{timeout:6500})
        await page.waitForFunction(()=>!document.getAnimations().length)
        const state=await page.evaluate(()=>{
          const b=$('viewport').getBoundingClientRect()
          const c=$('cards').querySelector('.picked').getBoundingClientRect()
          return [devicePixelRatio,innerWidth,innerHeight,b.width,b.height,$('detail').clientWidth,
            document.documentElement.scrollWidth<=innerWidth, c.bottom>b.top&&c.top<b.bottom&&c.left<b.right&&c.right>b.left,
            $('tools').getBoundingClientRect().bottom<=innerHeight+1]
        })
        console.log(width,height,state.join(' '))
        assert.equal(state[0],scale)
        assert(state[3]>220&&state[4]>180&&state[5]>=278&&state.slice(6).every(Boolean))
        await page.click('#settings')
        await page.waitForSelector('#privacy[open]',{timeout:3000})
        assert.deepEqual(errors,[])
      }finally{await page.close();service.close()}
    }
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

