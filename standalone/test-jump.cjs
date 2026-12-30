'use strict'
// Live, explicit opt-in only. Send an authorized turn to the UIA verification
// harness over stdin. Do not print the title, UUID, or question.
const {join}=require('node:path')
const {spawn}=require('node:child_process')
const {dest}=require('./build.cjs')
async function test(){
  if(!process.argv.includes('--real'))throw Error('Pass --real to test native navigation')
  const api=require(join(dest,'workspace/page.cjs')).live()
  try{
    await api.start()
    const {sessions}=await api.read()
    const many=process.argv.includes('--long')
    const candidates=sessions.filter(s=>s.turns.length>=(many?4:1)&&!s.error&&s.title.length<90&&
      !s.title.includes('v0.9.5')&&s.turns[0].question.length<250)
    const s=process.argv.includes('--alternate')?candidates.at(-1):candidates.find(s=>s.turns.length===(many?4:1))||candidates[0]
    if(!s)throw Error('No eligible session')
    const {readRows,withServer}=require(join(dest,'workspace/history.js'))
    const rows=await withServer(call=>readRows(call,s.id))
    console.log({rows:rows.length,userMessages:rows.flatMap(t=>t.items).filter(t=>t.type==='userMessage').length})
    const input=await api.jump(s.id+':'+s.turns[process.argv.includes('--middle')?1:0].id)
    console.log({number:input.number,count:input.count,chars:input.prefix.length,titleLength:input.title.length,unique:input.unique})
    const proc=spawn(join(__dirname,'../.test-output/ui-jump/Probe.exe'),[],{windowsHide:true,stdio:['pipe','inherit','inherit']})
    proc.stdin.end(Buffer.from(JSON.stringify(input)).toString('base64')+'\n')
    const [code]=await require('node:events').once(proc,'close')
    console.log('native verification',code,'turn count',s.turns.length)
    process.exitCode=code??1
  }finally{api.close()}
}
test().catch(e=>{console.error(e.name,e.code);process.exitCode=1})
