'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {scope}=require('../desktop/privacy')
const {loadHistory}=require('../desktop/history')
const threads=Array.from({length:14},(_,i)=>({id:String(i),cwd:i===13?'D:/denied':'D:/allowed',updatedAt:1}))
threads[12].forkedFromId='10'
const allowed=new Set([scope(threads[0]).id])
const reads=[]
const server=fn=>fn(async(method,p)=>{
  if(method==='thread/list') return {data:threads}
  reads.push(p.threadId)
  return {data:[{id:'q',items:[{type:'agentMessage',text:'reply'}]}]}
})
test('cold slice includes saved session and ancestors, deltas reuse stable sessions',async()=>{
  let checks=0,first
  const full=await loadHistory(()=>{},[],null,allowed,async()=>checks++,null,server,{
    preferred:'12',publish(batch,total){
      assert.equal(total,13)
      assert.equal(checks,2)
      first=batch.map(s=>s.id)
      assert.deepEqual(reads,first)
    }
  })
  assert.deepEqual(first,['0','1','2','3','10','12'])
  assert.equal(reads.length,13)
  assert(!reads.includes('13'))
  threads[2].updatedAt++
  const next=await loadHistory(()=>{},full,null,allowed,async()=>{},null,server)
  assert.deepEqual(reads.slice(13),['2'])
  assert.equal(next[0],full[0])
  assert.notEqual(next[2],full[2])
})
test('a failed identity recheck never releases partial history',async()=>{
  let attempts=0,published=false
  await assert.rejects(loadHistory(()=>{},[],null,allowed,async()=>{
    if(++attempts===2) throw Error('expired')
  },null,server,{publish(){published=true}}),/expired/)
  assert(!published)
})
