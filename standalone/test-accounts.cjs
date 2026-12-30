'use strict'
// Same project, same workspace, same thread IDs, two different synthetic user IDs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=process.env.LITE_PACKAGE||require('./build.cjs').dest
const qa=path.resolve(__dirname,'../.test-output')
fs.mkdirSync(qa,{recursive:true})
const old=process.env.LOCALAPPDATA
process.env.LOCALAPPDATA=fs.mkdtempSync(path.join(qa,'accounts-'))
const {live}=require(path.join(root,'workspace/profile.cjs'))
const {change,current,personal}=require(path.join(root,'permissions.cjs'))
const {sessionIdentity,scope}=require(path.join(root,'core/privacy'))
process.env.LOCALAPPDATA=old
let user='A',workspace='w'
const thread={id:'shared',cwd:'C:\\test',name:'Demo',createdAt:1,updatedAt:1}
const project=scope(thread).id
async function rpc(method){
  if(method==='getAuthStatus')return {authMethod:'chatgpt'}
  if(method==='accountSession/list')return {activeSessionId:'session',sessions:[{
    sessionId:'session',userId:user,selectedWorkspaceAccountId:workspace,isActive:true,
    workspaces:[{accountId:workspace,name:'sample',isDeactivated:false}]
  }]}
  if(method==='thread/list')return {data:[thread]}
  if(method==='thread/turns/list')return {data:[{
    id:'same',status:'completed',startedAt:2,items:[
      {type:'userMessage',content:[{type:'text',text:'question-'+user}]},
      {type:'agentMessage',phase:'final_answer',text:'answer-'+user}
    ]
  }]}
  throw Error(method)
}
const run=fn=>fn(rpc)
const key='shared:same'
async function test(){
  const users=[]
  for(user of ['A','B']){
    const {key:owner}=await sessionIdentity(rpc)
    assert.equal(current(owner).revision,null)
    const grant=change(current(owner),{projects:[project],interval:0,mcp:'navigate'},new Set([project]))
    const api=live(run)
    await api.start()
    const {sessions,view}=await api.read()
    assert.equal(sessions[0].turns[0].answer,'answer-'+user)
    assert.equal(view.notes[key],undefined)
    assert.equal((await api.save({notes:{[key]:'note-'+user},camera:{session:'shared',key,x:0,y:0,z:user==='A'?1:2}})).saved,true)
    users.push({api,owner,grant})
  }
  const [a,b]=users
  try{
    assert.notEqual(a.owner,b.owner)
    await assert.rejects(a.api.verify())
    await assert.rejects(a.api.jump(key))
    await assert.rejects(a.api.save({notes:{[key]:'overwrite'}}))
    assert.equal(await b.api.canLocate(a.grant.revision),false)
    assert.equal(await b.api.canLocate(b.grant.revision),true)
    user='A'
    await assert.rejects(b.api.read())
    workspace='second'
    const other=(await sessionIdentity(rpc)).key
    assert.notEqual(other,a.owner)
    assert.equal(current(other).revision,null)
    await assert.rejects(a.api.read())
    await assert.rejects(a.api.save({notes:{[key]:'other'}}))
    await assert.rejects(a.api.canLocate(a.grant.revision),/未授权/)
    workspace='w'
    const before=personal(a.owner).read().view
    assert.equal(before.notes[key],'note-A')
    assert.equal(before.camera.z,1)
    assert.equal(personal(b.owner).read().view.camera.z,2)
    assert.equal(personal(b.owner).read().view.notes[key],'note-B')
    console.log('PASS separate users in shared workspace: no grant, data, target, camera or note crossover')
  }finally{a.api.close();b.api.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
