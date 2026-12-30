'use strict'
// Deterministic paged Codex RPC fixture. All writes stay in a synthetic account.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const dest=process.env.LITE_PACKAGE||require('./build.cjs').dest
const qa=path.resolve(__dirname,'../.test-output')
fs.mkdirSync(qa,{recursive:true})
const temp=fs.mkdtempSync(path.join(qa,'scale-'))
const old=process.env.LOCALAPPDATA
process.env.LOCALAPPDATA=temp
const {live,host}=require(path.join(dest,'workspace/page.cjs'))
const {scope,sessionIdentity}=require(path.join(dest,'core/privacy'))
const {current,change}=require(path.join(dest,'permissions.cjs'))
process.env.LOCALAPPDATA=old
async function measure(n){
  const entry=i=>({id:'s'+i,name:'项目进度 '+i,cwd:'D:\\sample',createdAt:1700000000,updatedAt:1700000000+i})
  const list=Array.from({length:n},(_,i)=>entry(i))
  let reads=0
  async function rpc(op,p){
    if(op==='getAuthStatus')return {authMethod:'chatgpt'}
    if(op==='accountSession/list')return {activeSessionId:'demo',sessions:[{sessionId:'demo',userId:'fixture',isActive:true,selectedWorkspaceAccountId:'w',workspaces:[{accountId:'w',name:'fixture',isDeactivated:false}]}]}
    if(op==='thread/list'){
      const i=Number(p.cursor),end=i+p.limit
      return {data:list.slice(i,end),nextCursor:end<list.length?String(end):null}
    }
    assert.equal(op,'thread/turns/list')
    if(++reads%40===0)await new Promise(resolve=>setImmediate(resolve))
    return {data:Array.from({length:3},(_,i)=>({id:'t'+i,startedAt:1700000000,status:'completed',items:[
      {type:'userMessage',content:[{type:'text',text:p.threadId+' 本次问题 '+i}]},
      {type:'agentMessage',phase:'final_answer',text:'这是压力测试。'.repeat(50)}
    ]}))}
  }
  const {key}=await sessionIdentity(rpc)
  const projects=[scope(list[0]).id]
  change(current(key),{projects,interval:0,mcp:'navigate'},new Set(projects))
  const source=live(fn=>fn(rpc))
  const service=await host(source,()=>{},'s'+(n-1))
  if(process.argv.includes('--ui')){
    const browser=await require('playwright-core').chromium.launch({channel:'chrome',headless:true})
    try{
      const page=await browser.newPage({viewport:{width:1440,height:860}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      const start=performance.now(),ms=()=>Math.round(performance.now()-start)
      await page.goto(service.url)
      await page.waitForFunction(()=>{
        const button=document.querySelector('.picked footer button:nth-child(2)')
        if(!button?.offsetWidth)return false
        button.click()
        return !$('detail').hidden && !!document.querySelector('#paper .question')
      })
      const first=ms()
      await page.waitForFunction(size=>hydrated&&sessions.length===size&&!$('refresh').disabled,n)
      const full=ms()
      const hits=await page.evaluate(async size=>{
        $('query').value='s'+(size-1)+' 本次问题 2'
        await search()
        return matches.length
      },n)
      assert.equal(hits,1)
      const search=ms()-full
      await page.evaluate(()=>refresh(true))
      const sync=ms()-full-search
      assert.equal(reads,n)
      if(n>=160&&require(path.join(dest,'package.json')).version.localeCompare('0.9.9','en',{numeric:true})>=0){
        assert(await page.evaluate(()=>$('threads').childElementCount<80))
        await page.evaluate(()=>$('threads').scrollTop=$('threads').scrollHeight)
        await page.waitForFunction(size=>document.querySelector('[data-row="'+(size-1)+'"]'),n,{timeout:5000})
        await page.click('[data-row="'+(n-1)+'"]')
        assert.equal(await page.evaluate(()=>current.id),'s'+(n-1))
      }
      assert.deepEqual(errors,[])
      console.log(JSON.stringify({version:require(path.join(dest,'package.json')).version,n,first,full,search,sync,hits}))
    }finally{await browser.close();service.close()}
    return
  }
  const url=new URL(service.url)
  let generation
  async function post(name){
    const r=await fetch(url.origin+'/'+name,{method:'POST',headers:{Authorization:'Bearer '+url.hash.slice(1),'X-Generation':String(generation)}})
    assert.equal(r.status,200,name)
    return r.json()
  }
  const start=performance.now(),ms=()=>Math.round(performance.now()-start)
  try{
    generation=(await post('start')).generation
    const initial=await post('initial'),first=ms()
    assert.equal(initial.total,n)
    assert(initial.sessions.some(s=>s.id==='s'+(n-1)))
    const rest=await post('rest'),full=ms()
    assert.equal(initial.sessions.length+rest.delta.length,n)
    assert.equal(reads,n)
    await post('loaded')
    const idle=await post('sync'),sync=ms()-full
    assert.equal(reads,n)
    assert.deepEqual(idle,{delta:[],order:null,extra:null})
    list.shift()
    list[2].updatedAt++
    list.unshift(entry(n))
    const update=await post('sync')
    assert.equal(reads,n+2)
    assert.equal(update.delta.length,2)
    assert.deepEqual(update.order,list.map(s=>s.id))
    const baseline=await post('data')
    const byId=new Map([...initial.sessions,...rest.delta,...update.delta].map(s=>[s.id,s]))
    assert.deepEqual(update.order.map(id=>byId.get(id)),baseline.sessions)
    change(current(key),null)
    await assert.rejects(source.verify())
    console.log(JSON.stringify({n,turns:n*3,first,full,sync,reads,delta:update.delta.length,unchangedBytes:JSON.stringify(idle).length,rssMiB:Math.round(process.memoryUsage().rss/1048576)}))
  }finally{service.close()}
}
;(async()=>{for(const n of [100,1000,10000])await measure(n)})().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1})
