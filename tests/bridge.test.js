'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {query}=require('../desktop/bridge')
const {valid}=require('../plugin/server.cjs')
const t=(id,time)=>({id,lastTurnId:id,question:'测试 '+id,time,answer:'example@demo.test 匹配正文'})
const state={latest:[
  {id:'parent',group:'项目',title:'题',turns:[t('first',20),t('second',40)]},
  {id:'child',group:'项目',title:'分支',fork:'parent',turns:[t('first',20),t('fork',30)]}
],data:{anchors:{}}}
test('map tools use visible fork numbers, bounds and redacted text',()=>{
  const result=query(state,'map_search',{query:'正文',project:'项目',since:20,until:40,limit:1})
  assert.equal(result.total,2)
  assert.equal(result.next,1)
  assert(!JSON.stringify(result).includes('demo.test'))
  const args={session:'child',turn:1}
  assert.equal(query(state,'map_locate',args).key,'child:fork')
  assert(query(state,'map_locate',{...args,expectedId:'first'}).error)
  assert.match(query(state,'map_turn',args).text,/测试 fork/)
  assert.equal(state.latest[1].turns.length,2)
  assert(!state.latest[1].turns[0].key)
})
test('MCP rejects unknown tools and out of bounds inputs',()=>{
  for(const args of [{limit:31},{offset:-1},{query:''},{since:22,until:10},{path:'.'},{constructor:'x'}])
    assert(!valid('map_search',args))
  assert(!valid('map_locate',{session:'abc',turn:0}))
  assert(!valid('map_send',{}))
})
