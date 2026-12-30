'use strict'
const {loadHistory,listProjects,withServer,listParams}=require('./history')
const {sessionIdentity,subset,scope}=require('../core/privacy')
const {checkPage}=require('../core/compatibility')
const {checkIdentity,preconnect,connectOnce}=require('../core/startup')
const {createIndex}=require('./activity')
const {current,bind,change,personal,annotations,save,denied}=require('../permissions.cjs')
const {version}=require('../package.json')

// Called once after a native panel opens. Overlap WebView2 startup with a
// bounded read on the same short-lived RPC that will serve the first page.
// Authorization and final publication checks still run on the normal path.
function prepareHistory(server,signal,owner){
  let used=false
  return preconnect(use=>{
    if(used)return server(use)
    used=true
    return server((call,events,info)=>attach(use,call,events,info))
  })
  async function attach(use,call,events,info){
    const pages=new Map()
    // Only a byte-for-byte equivalent RPC can consume a staged page.
    // A cursor, changed query shape, or additional field takes the normal path.
    const key=(method,p)=>JSON.stringify([method,p])
    const expires=performance.now()+2000
    let pin,done=false,requested=false
    function preload(method,p){
      const value=call(method,p)
      pages.set(key(method,p),value)
      value.catch(()=>pages.delete(key(method,p)))
      return value
    }
    const valid=()=>!done&&!signal.aborted&&performance.now()<expires
    async function stage(){
      const user=await sessionIdentity(call)
      pin=current(user.key)
      if(!valid()||requested||!pin.projects.length)return
      personal(pin.key).read()
      const page=await preload('thread/list',{...listParams,cursor:null})
      checkPage('thread/list',page)
      if(!valid())return
      const next=await sessionIdentity(call)
      bind(pin,current(next.key))
      if(!valid()||requested)return
      const allowed=page.data.filter(t=>!t.parentThreadId&&!t.ephemeral&&pin.projects.includes(scope(t)?.id))
      for(const t of allowed.slice(0,2)){
        preload('thread/turns/list',{threadId:t.id,limit:20,sortDirection:'asc',itemsView:'full',deferImages:true,cursor:null})
      }
    }
    stage().catch(()=>{pages.clear()})
    async function take(method,p){
      if(method!=='thread/list'&&method!=='thread/turns/list')return call(method,p)
      requested=true
      const id=key(method,p)
      if(!valid()||!pages.has(id)||!pin||!owner())return call(method,p)
      bind(pin,owner())
      const page=pages.get(id)
      pages.delete(id)
      const response=await page
      const user=await sessionIdentity(call)
      bind(pin,current(user.key))
      bind(pin,owner())
      signal.throwIfAborted()
      return response
    }
    try{return await use(take,events,info)}
    finally{done=true;pages.clear()}
  }
}

function live(run=withServer,warm=false){
  const index=createIndex(':memory:')
  const controller=new AbortController()
  let connection=warm?preconnect(run):run,first,partial,visible=[]
  const formatted=new WeakMap()
  let owner,allowed,cache=[],keys=new Set(),damaged=false,prepared=false
  const fresh=fn=>checkIdentity(()=>run(fn))
  async function check(call){
    const user=await sessionIdentity(call)
    owner=bind(owner,current(user.key))
    return user
  }
  function requireAccess(){
    if(damaged||!owner?.projects.length)throw Error(denied)
    bind(owner,current(owner.key))
  }
  const verify=()=>fresh(check)
  function present(rows){
    const projects=new Map(rows.map(s=>[s.id,s.project]))
    const names=new Map()
    for(const s of rows){
      if(!names.has(s.group))names.set(s.group,new Set())
      names.get(s.group).add(s.project)
    }
    return rows.map(s=>{
      const group=s.group+(names.get(s.group).size>1?' · '+s.project.slice(0,6):'')
      const fork=projects.get(s.fork)===s.project?s.fork:null
      const prev=formatted.get(s)
      if(prev&&prev.group===group&&prev.fork===fork)return prev
      const item={id:s.id,group,project:s.project,dir:s.dir,title:s.title,created:s.created,
        updated:s.updated,fork,error:!!s.error,
        turns:s.turns.map(({id,time,status,stats,question,answer,progress,ms,lastTurnId})=>({
          id,time,status,stats,question,answer,progress,ms,lastTurnId
        }))}
      formatted.set(s,item)
      return item
    })
  }
  function publish(rows){
    visible=rows
    keys=new Set(rows.flatMap(s=>s.turns.map(t=>s.id+':'+t.id)))
    return {sessions:present(rows),view:annotations(owner,keys)}
  }
  return {
    verify,
    prepare(){
      if(prepared)return
      prepared=true
      connection=prepareHistory(connection,controller.signal,()=>owner)
    },
    async jump(key){
      await verify()
      requireAccess()
      if(!keys.has(key))return null
      const session=visible.find(s=>key.startsWith(s.id+':'))
      if(!session)return null
      const questions=session.turns.filter(t=>t.messageNumber)
      const i=questions.findIndex(t=>session.id+':'+t.id===key)
      if(i<0)return null
      const prefix=questions[i].question.trim().slice(0,320)
      return {session:session.id,title:session.title,number:questions[i].messageNumber,count:session.messageCount,prefix,
        repeated:questions.filter(q=>q.question.trim().startsWith(prefix)).length>1,
        unique:visible.filter(s=>s.title===session.title).length===1}
    },
    async canLocate(revision){
      await verify()
      return owner.mcp==='navigate'&&owner.revision===revision
    },
    async start(){
      prepared=true
      let info
      first?.release()
      first=await checkIdentity(()=>{
        const server=connection
        connection=run
        return connectOnce(server,value=>{info=value},controller.signal)
      })
      const {label,key:userKey}=first.user
      owner=bind(owner,current(userKey))
      const {projects,interval,mcp,key}=owner
      let retained=false
      try{retained=!!personal(key).read();damaged=false}catch{damaged=true}
      return {info:{map:version,codex:info?.codex},label,retained,damaged,
        settings:projects.length?{projects,interval,mcp,ai:false}:null}
    },
    catalog:()=>fresh(async call=>{
      const entries=await listProjects(check,fn=>fn(call))
      await check(call)
      allowed=new Set(entries.map(p=>p.id))
      // Never silently drop an existing grant just because its project has no live threads.
      for(const id of owner.projects)if(!allowed.has(id)){
        allowed.add(id)
        entries.push({id,name:'暂无会话的授权项目',dir:'原授权',count:0})
      }
      const selected=new Set(owner.projects)
      return entries.sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id)))
    }),
    async update(op,body){
      await verify()
      if(op==='configure'){
        if(!allowed||damaged||!body?.projects?.length||!Array.isArray(body.projects)||
           body.projects.some(p=>!allowed.has(p))||![0,15,30,60].includes(body.interval)||
           !['off','read','navigate'].includes(body.mcp))return {error:'项目列表或设置无效，请重新选择。'}
        owner=change(owner,body,allowed)
      }else{
        if(op==='clear'?body!=='清除':op!=='revoke'||body!=='撤销')return {error:'请确认操作。'}
        owner=change(owner,null)
        if(op==='clear')personal(owner.key).clear()
      }
      cache=[]
      visible=[]
      partial=null
      keys.clear()
      index.prune(new Set())
      allowed=null
      return {reload:true}
    },
    async read(early,preferred){
      const server=first?.run||run
      first=null
      return checkIdentity(()=>server(async call=>{
        await check(call)
        requireAccess()
        const initial=!cache.length&&early?{
          preferred:preferred||personal(owner.key).read()?.view?.camera?.session,
          publish(batch,total){
            const data=publish(batch)
            partial=keys
            early({...data,total})
          }
        }:null
        const next=await loadHistory(()=>{},cache,index,new Set(owner.projects),check,controller.signal,fn=>fn(call),initial,
          {streamIndex:true,firstCount:2,checkEvery:32})
        const unchanged=cache.length===next.length&&cache.every((s,i)=>next[i]===s)
        cache=next
        if(unchanged&&cache.length)return {sessions:cache.map(s=>formatted.get(s)),unchanged:true,view:annotations(owner,keys)}
        const data=publish(cache)
        if(partial)data.extra=subset(data.view,partial,false)
        return data
      }))
    },
    loaded(){partial=null},
    async save(value){
      await verify()
      requireAccess()
      try{save(owner,partial||keys,value);return {saved:true}}catch(e){
        if(e.message===denied)throw e
        return {error:'未能保存更改，请检查本地数据和磁盘空间。'}
      }
    },
    activity:key=>index.read(key),
    close(){controller.abort();first?.release();index.close()}
  }
}
module.exports={live}
