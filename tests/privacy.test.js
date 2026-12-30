'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {identity,sessionIdentity,storage,scope,catalog,preferences,subset,merge,redact}=require('../desktop/privacy')
const {listProjects,loadHistory}=require('../desktop/history')
const {excerpt}=require('../desktop/knowledge')
const account=(userId,workspace)=>({account:{type:'chatgpt',email:'tester@example.test'},userId,workspaceRouting:{chatgptAccountId:workspace}})
const id=(u='A',w='one')=>identity(async()=>account(u,w))

const workspace={accountId:'one',isDeactivated:false,canAccessWithSession:null}
const login={isActive:true,sessionId:'s',userId:'A',selectedWorkspaceAccountId:'one',workspaces:[workspace]}
test('local checks reread the active ChatGPT session without requesting a token or refreshing metadata',async()=>{
  let userId='A'
  const calls=[]
  const read=()=>sessionIdentity(async(method,params)=>{
    calls.push(method)
    if(method==='getAuthStatus'){
      assert.deepEqual(params,{includeToken:false,refreshToken:false})
      return {authMethod:'chatgpt'}
    }
    assert.equal(method,'accountSession/list')
    assert.deepEqual(params,{refreshWorkspaceMetadata:false})
    return {activeSessionId:'s',sessions:[{...login,isActive:false,sessionId:'old'},{...login,userId}]}
  })
  assert.equal((await read()).key,(await id()).key)
  userId='B'
  assert.equal((await read()).key,(await id('B')).key)
  assert.equal(calls.length,4)
})
test('ambiguous, signed out, disabled or mismatched local sessions cannot unlock the map',async()=>{
  for(const authMethod of [null,'apikey','headers']){
    await assert.rejects(sessionIdentity(async()=>({authMethod})),/登录/)
  }
  const read=sessions=>sessionIdentity(async method=>{
    if(method==='getAuthStatus') return {authMethod:'chatgpt'}
    if(method==='accountSession/list') return {activeSessionId:'s',sessions}
    if(method==='account/read') return account('A','two')
    throw Error('unexpected')
  })
  for(const rows of [[],[login,login],[{...login,sessionId:'other'}],[{...login,userId:null}],
    [{...login,selectedWorkspaceAccountId:''}],[{...login,workspaces:[]}],
    [{...login,workspaces:[{...workspace,isDeactivated:true}]}],
    [{...login,workspaces:[{...workspace,canAccessWithSession:false}]}]])
    await assert.rejects(read(rows),/无法确认/)
  await assert.rejects(sessionIdentity(async()=>{throw Error('offline')}),/offline/)
})
test('a workspace change selects a different partition and missing metadata needs full agreement',async()=>{
  const read=workspaces=>sessionIdentity(async method=>{
    if(method==='getAuthStatus') return {authMethod:'chatgpt'}
    if(method==='accountSession/list') return {activeSessionId:'s',sessions:[
      {...login,selectedWorkspaceAccountId:'two',workspaces}
    ]}
    assert.equal(method,'account/read')
    assert.equal(workspaces,undefined)
    return account('A','two')
  })
  const expected=await id('A','two')
  const selected=await read([workspace,{...workspace,accountId:'two'}])
  assert.equal(selected.key,expected.key)
  assert.notEqual(selected.key,(await id()).key)
  assert.equal((await read()).key,expected.key)
})

test('identity follows both user and workspace, never email, display name or login order',async()=>{
  const a=await id()
  assert.equal(a.key,(await id()).key)
  assert(!JSON.stringify(a).includes('tester'))
  assert.notEqual(a.key,(await id('B')).key)
  assert.notEqual(a.key,(await id('A','two')).key)
  for(const data of [{account:null},{account:{type:'apiKey'}},account('', 'one')])
    await assert.rejects(identity(async()=>data))
  const fallback=sessions=>identity(async method=>method==='account/read'?account('A',null):{activeSessionId:'s',sessions})
  const s={isActive:true,userId:'A',sessionId:'s',selectedWorkspaceAccountId:'one'}
  assert.equal((await fallback([s])).key,a.key)
  for(const rows of [[],[s,s],[{...s,userId:'B'}],[{...s,isActive:false}],[{...s,sessionId:'other'}]])
    await assert.rejects(fallback(rows))
})

test('legacy data ignored, damaged or misplaced data fails closed, reset isolated',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-v4-'))
  const legacy=path.join(dir,'map-v2.json')
  fs.writeFileSync(legacy,'legacy')
  const key=(await id()).key
  const a=storage(dir,key),b=storage(dir,(await id('B')).key)
  const example={view:{notes:{a:'personal'}},anchors:{},settings:{projects:[scope({cwd:'D:/demo'}).id],ai:false,interval:0}}
  assert.equal(a.read(),null)
  a.write(example)
  a.write({...example,settings:null})
  assert.equal(a.read().settings,null)
  assert.deepEqual(a.read().view,example.view)
  assert.equal(b.read(),null)
  b.write({...example,view:{}})
  const file=path.join(dir,'accounts',key,'map-v4.json')
  fs.writeFileSync(file,JSON.stringify(b.read()))
  assert.throws(a.read)
  fs.writeFileSync(file,'{')
  assert.throws(a.read)
  a.clear()
  assert.equal(a.read(),null)
  assert.deepEqual(b.read().view,{})
  assert.equal(fs.readFileSync(legacy,'utf8'),'legacy')
})

test('workspace fallback rejects ambiguous, disabled and inaccessible logins',async()=>{
  const check=sessions=>identity(async method=>method==='account/read'?account('A',null):{activeSessionId:'s',sessions})
  for(const rows of [[login,{...login,sessionId:'other',userId:'B'}],
    [{...login,workspaces:[{...workspace,isDeactivated:true}]}],
    [{...login,workspaces:[{...workspace,canAccessWithSession:false}]}]]){
    await assert.rejects(check(rows),/无法确认/)
  }
})

test('valid JSON with broken map metadata is detected before loading and not overwritten',async t=>{
  const dir={path:fs.mkdtempSync(path.join(os.tmpdir(),'map-damaged-'))}
  t.after(()=>fs.rmSync(dir.path,{recursive:true,force:true}))
  const key=(await id()).key,store=storage(dir.path,key)
  const file=path.join(dir.path,'accounts',key,'map-v4.json')
  for(const view of [{links:[null]},{positions:[['a',null]]},{titles:{a:5}},
    {notes:{a:{}}},{stages:[{keys:'bad'}]},{folded:{}},{camera:'bad'}]){
    store.write({settings:null,view,anchors:{}})
    const before=fs.readFileSync(file)
    assert.throws(store.read,JSON.stringify(view))
    assert.deepEqual(fs.readFileSync(file),before)
  }
})
test('project catalog never reads turns, grant is explicit and enforced before loading',async()=>{
  const data=[{cwd:'C:\\one',id:'a',preview:'private'}, {cwd:'C:\\two',id:'b',name:'private'},
    {id:'c',parentThreadId:'a',cwd:'C:\\one'}, {id:'d',ephemeral:true,cwd:'C:\\one'}]
  const loaded=[]
  const server=async fn=>fn(async(method,p)=>{
    if(method==='thread/list'){assert.equal(p.currentAccountOnly,true);return {data}}
    assert.equal(method,'thread/turns/list')
    loaded.push(p.threadId)
    return {data:[]}
  })
  const check=async()=>{}
  const projects=await listProjects(check,server)
  assert.equal(projects.length,2)
  assert(!JSON.stringify(projects).includes('private'))
  assert.deepEqual(loaded,[])
  const selected=new Set([projects[0].id])
  for(const keys of [[],['unknown'],[projects[1].id]]) assert.throws(()=>preferences({projects:keys,ai:false,interval:0},selected))
  const load=(allowed,verify=check)=>loadHistory(()=>{},[],null,allowed,verify,null,server)
  assert.deepEqual(await load(new Set()),[])
  await assert.rejects(load(selected,()=>{throw Error('expired')}))
  assert.deepEqual(loaded,[])
  assert.deepEqual((await load(selected)).map(s=>s.id),['a'])
  assert.deepEqual(loaded,['a'])
  let count=0
  await assert.rejects(load(selected,()=>{if(++count>1) throw Error('expired')}))
  assert.equal(catalog([{cwd:'D:\\demo'},{cwd:'d:\\DEMO\\'},{cwd:'D:\\demo',projectId:'new'}]).length,2)
})
test('revoking access during pagination prevents further requests and indexing',async()=>{
  const controller=new AbortController()
  const thread={id:'a',cwd:'D:/project'}
  let requests=0, writes=0
  const server=async run=>run(async method=>{
    if(method==='thread/list') return {data:[thread]}
    requests++
    controller.abort()
    return {data:[],nextCursor:'next'}
  })
  const index={prune(){},replace(){writes++}}
  await assert.rejects(loadHistory(()=>{},[],index,new Set([scope(thread).id]),async()=>{},controller.signal,server),{name:'AbortError'})
  assert.equal(requests,1)
  assert.equal(writes,0)
})
test('narrowing project selection hides mixed summaries and links without destroying them',()=>{
  const keys=new Set(['a:1'])
  const view={notes:{'a:1':'one','b:2':'two'},stars:{'b:2':true},camera:{key:'b:2'},positions:[['b:2',{}]],
    stages:[{keys:['b:2','a:1'],end:'a:1',text:'two'}],links:[['a:1','b:2']]}
  const v=subset(view,keys)
  assert(!JSON.stringify(v).includes('two'))
  assert(!JSON.stringify(v).includes('b:2'))
  delete v.notes['a:1']
  const saved=merge(view,v,keys)
  assert.deepEqual(saved.notes,{'b:2':'two'})
  assert.deepEqual(saved.links,view.links)
  assert.deepEqual(saved.stages,view.stages)
})
test('AI excerpts hide common secrets before truncation and omit activity',()=>{
  const sample='demo@example.test password="example value" sk-abcdefghijklm Bearer fictitious'
  const a=excerpt([{question:sample,answer:'-----BEGIN PRIVATE KEY-----\nfake',activity:{log:'secret command'}}])
  for(const s of ['example','abcdef','fictitious','fake','secret command']) assert(!JSON.stringify(a).includes(s))
  assert.equal(redact('normal text'),'normal text')
})
