const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {parseTurns}=require('../desktop/history')
const {createIndex,localFile,compare}=require('../desktop/activity')
const {knowledge,linkFor,parseLink,excerpt}=require('../desktop/knowledge')
const row={id:'a',items:[
  {type:'userMessage',content:[{type:'text',text:'example'}]},
  {type:'fileChange',status:'completed',changes:[
    {path:'one',kind:{type:'add'},diff:'hello\nworld\n'},
    {path:'two',kind:{type:'update',move_path:'elsewhere'},diff:'@@ -1 +1 @@\n-foo\n+bar\n'},
    {path:'three',kind:{type:'delete'},diff:'old\n'}]},
  {type:'fileChange',status:'declined',changes:[{path:'other',kind:{type:'add'},diff:'skipped'}]},
  {type:'commandExecution',status:'failed',command:'Get-Content D:/skills/memory/SKILL.md',exitCode:1,aggregatedOutput:'private output'},
  {type:'mcpToolCall',server:'local',tool:'read',arguments:{secret:1},status:'completed'}]}
test('counts successful changes, labels failures, distinguishes tool calls and skills',()=>{
  const t=parseTurns([row,{id:'b',rootTurnId:'a',items:[{type:'dynamicToolCall',tool:'x'}]}])[0]
  assert.deepEqual(t.stats,{files:3,attempts:4,plus:3,minus:2,commands:1,failed:1,tools:2,skills:1,testRuns:0,testSuccess:0})
  const command={type:'commandExecution',status:'completed',command:'npm.cmd test',exitCode:0}
  const run=parseTurns([{...row,items:[...row.items,command]}])[0]
  assert.equal(run.stats.testSuccess,1)
  assert.equal(t.activity.files[1].from,'two')
  assert.equal(t.activity.files[1].path,'elsewhere')
  assert(!JSON.stringify(t.activity).includes('secret'))
  assert.equal(t.activity.skills[0],'memory')
  assert(!JSON.stringify(excerpt([t])).includes('private output'))
})
test('sqlite detail replacement, pruning and disk privacy',()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'codex-index-'))
  const file=path.join(folder,'index.db')
  const db=createIndex(file)
  const s={id:'test',turns:parseTurns([row])}
  db.replace(s)
  assert(!s.turns[0].activity)
  assert.equal(db.read('test:a').commands[0].code,1)
  assert(!fs.readFileSync(file).includes('private output'))
  db.replace({id:'test',turns:parseTurns([{...row,id:'b'}])})
  assert.equal(db.read('test:a'),null)
  db.prune(new Set())
  assert.equal(db.read('test:b'),null)
  db.close()
})
test('side by side diff compares actual patch records and ignores declined edits',()=>{
  const left=parseTurns([row])[0].activity,right=structuredClone(left)
  right.files[0].diff='+new'
  const result=compare([left],[right])
  assert.equal(result.length,3)
  assert(result[0].parts.some(p=>p[0]===-1))
  assert(result[0].parts.some(p=>p[0]===1))
  assert(result[1].identical)
})
test('only opens project text files', {skip:process.platform!=='win32'},()=>{
  assert.match(localFile(__dirname,'activity.test.js').text,/node:test/)
  assert.equal(localFile(__dirname,'../desktop/history.js'),undefined)
  assert.equal(localFile(__dirname,'\\\\example\\share\\program.exe'),undefined)
})
test('note categories, duplicate handling, link validation and exact node lookup',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-notes-'))
  for(const kind of ['03 知识','04 经验','05 决策']) fs.mkdirSync(path.join(dir,kind))
  const store=knowledge(dir)
  const key='00000000-1111-2222-3333-444444444444:11111111-2222-3333-4444-555555555555'
  const n={title:'测试',body:'内容',kind:'qa'}
  const file=store.save(key,n)
  assert.equal(store.save(key,n),file)
  assert.equal(store.list(key).length,1)
  assert.equal(parseLink(linkFor(key)),key)
  assert.equal(parseLink(linkFor(key)+'/bad'),null)
  assert.throws(()=>store.save(key,{...n,kind:'../outside'}))
  assert.throws(()=>store.save('../bad:key',n))
})
