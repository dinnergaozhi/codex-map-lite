'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {incompatible}=require('./compatibility')
const digest = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex')
const valid = v => typeof v==='string' && v.trim().length>0
const locked = '无法确认当前账号和工作区。请在本机 Codex 登录 ChatGPT 并更新客户端，然后重试。'

function accountKey(userId,workspace,email,name){
  const key=digest(['v4',userId,workspace])
  const label=valid(email) ? email[0]+'•••' : 'ChatGPT'
  return {key,label:label+' · '+(name||'当前工作区')+' · '+key.slice(0,8)}
}
function activeLogin(list){
  if(!Array.isArray(list?.sessions)) throw incompatible('accountSession/list')
  const active=list.sessions.filter(s=>s?.isActive===true)
  const login=active[0]
  if(active.length!==1 || !valid(list.activeSessionId) || login.sessionId!==list.activeSessionId ||
    !valid(login.userId) || !valid(login.selectedWorkspaceAccountId)) throw Error(locked)
  const matches=Array.isArray(login.workspaces)?
    login.workspaces.filter(w=>w?.accountId===login.selectedWorkspaceAccountId):[]
  if(matches.length>1 || (matches.length && (matches[0].isDeactivated!==false ||
    matches[0].canAccessWithSession===false))) throw Error(locked)
  return {login,workspace:matches[0]}
}
async function identity(call) {
  const response=await call('account/read',{refreshToken:false})
  if(!response || !Object.hasOwn(response,'account')) throw incompatible('account/read')
  const {account,userId,workspaceRouting}=response
  if(account?.type!=='chatgpt') throw Error('请在本机 Codex 使用 ChatGPT 账号登录，再点击「重新检查」。')
  if(!valid(userId)) throw incompatible('account/read · 用户标识')
  let workspace=workspaceRouting?.chatgptAccountId
  if(!valid(workspace)){
    const {login}=activeLogin(await call('accountSession/list',{refreshWorkspaceMetadata:false}))
    if(login.userId!==userId) throw Error(locked)
    workspace=login.selectedWorkspaceAccountId
  }
  return accountKey(userId,workspace,account.email,account.workspaceName)
}

// Ask this server for the current login on every check. A cold account/read
// can block for seconds even when the active local workspace is available.
async function sessionIdentity(call){
  let status,list
  try{
    status=await call('getAuthStatus',{includeToken:false,refreshToken:false})
    if(!status || !Object.hasOwn(status,'authMethod')) throw incompatible('getAuthStatus')
    if(status.authMethod!=='chatgpt'){
      if(status.authMethod==='chatgptAuthTokens') return identity(call)
      throw Error('请在本机 Codex 使用 ChatGPT 账号登录，再点击「重新检查」。')
    }
    list=await call('accountSession/list',{refreshWorkspaceMetadata:false})
    if(!Array.isArray(list?.sessions)) throw incompatible('accountSession/list')
  }catch(error){
    if(error.code==='INCOMPATIBLE') return identity(call)
    throw error
  }
  const {login,workspace}=activeLogin(list)
  const {userId,selectedWorkspaceAccountId:id,email}=login
  if(!workspace) {
    // Older builds can omit workspace metadata. Require the full read to agree.
    const full=await identity(call)
    if(full.key!==accountKey(userId,id).key) throw Error(locked)
    return full
  }
  return accountKey(userId,id,email,workspace.name)
}

// Project authorization is independent of the graph's grouping and ancestry.
function scope(t){
  const dir=(t.cwd||'').replace(/^\\\\\?\\/,'').replace(/[\\/]+$/,'')
  const id=t.projectId
  if(!valid(id) && !dir) return null
  return {id:digest(valid(id)?['project',id]:['cwd',dir.toLowerCase()]),dir,
    name:path.basename(dir)||'无目录项目'}
}
function catalog(threads){
  const entries=new Map()
  for(const t of threads){
    const p=scope(t)
    if(!p) continue
    if(!entries.has(p.id)) entries.set(p.id,{...p,count:0})
    entries.get(p.id).count++
  }
  return [...entries.values()]
}
function preferences(input,allowed,folder){
  const {projects,ai,interval}=input
  if(!Array.isArray(projects)||!projects.length||projects.some(id=>!allowed.has(id))) throw Error('请选择可用的项目。')
  if(typeof ai!=='boolean'||![0,15,30,60].includes(interval)) throw Error('无效的设置。')
  const mcp=input.mcp??'off'
  if(!['off','read','navigate'].includes(mcp)) throw Error('无效的插件权限。')
  return {projects:[...new Set(projects)],ai,interval,folder:folder||'',mcp}
}
// Validate before granting access. Older maps may omit any optional section.
const record=v=>v!==null && typeof v==='object' && !Array.isArray(v)
function validView(v){
  const list=(rows,check)=>rows===undefined || (Array.isArray(rows)&&rows.every(check))
  const pair=row=>Array.isArray(row)&&row.length===2&&valid(row[0])
  return record(v) && (v.camera==null||record(v.camera)) &&
    (v.stars===undefined||record(v.stars)) &&
    [v.notes,v.titles].every(dict=>dict===undefined||
      (record(dict)&&Object.values(dict).every(value=>typeof value==='string'))) &&
    list(v.folded,valid) && list(v.links,row=>pair(row)&&valid(row[1])) &&
    list(v.positions,row=>pair(row)&&Number.isFinite(row[1]?.x)&&Number.isFinite(row[1]?.y)) &&
    list(v.stages,row=>record(row)&&list(row.keys,valid))
}
function storage(root,key){
  if(!/^[a-f0-9]{64}$/.test(key)) throw Error('账号不可用。')
  const dir=path.join(root,'accounts',key)
  const file=path.join(dir,'map-v4.json')
  const read=()=>{
    if(!fs.existsSync(file)) return null
    const data=JSON.parse(fs.readFileSync(file,'utf8'))
    if(data.owner!==key || !validView(data.view) || !record(data.anchors) ||
      !Object.values(data.anchors).every(record)) throw Error('无效的数据文件。')
    const p=data.settings
    if(p===null) return data
    preferences(p,new Set(p.projects.filter(x=>/^[a-f0-9]{64}$/.test(x))),p.folder)
    return data
  }
  function write(data){
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(file+'.tmp',JSON.stringify({...data,owner:key}),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
  }
  function clear(){
    for(const f of [file+'.tmp',file]) if(fs.existsSync(f)) fs.unlinkSync(f)
  }
  return {read,write,clear}
}

// Only release metadata for currently loaded turns. Preserve hidden entries on save.
function subset(view,keys,inside=true){
  const keep=k=>keys.has(k)===inside
  const part={}
  for(const name of ['notes','stars','titles'])
    part[name]=Object.fromEntries(Object.entries(view[name]||{}).filter(([k])=>keep(k)))
  part.folded=(view.folded||[]).filter(keep)
  part.positions=(view.positions||[]).filter(([k])=>keep(k))
  part.links=(view.links||[]).filter(pair=>pair.every(k=>keys.has(k))===inside)
  part.stages=(view.stages||[]).filter(s=>(s.keys||[s.end]).every(k=>keys.has(k))===inside)
  if(view.camera && keep(view.camera.key)) part.camera=view.camera
  part.paused=!!view.paused
  return part
}
function merge(old,view,keys){
  const hidden=subset(old,keys,false), visible=subset(view,keys)
  for(const name of ['notes','stars','titles']) Object.assign(visible[name],hidden[name])
  for(const name of ['folded','positions','links','stages']) visible[name].push(...hidden[name])
  return visible
}
function redact(text){
  return text.replace(/-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*?(?:-----END [\w ]*PRIVATE KEY-----|$)/gi,'[密钥已隐藏]')
    .replace(/\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}/g,'[密钥已隐藏]')
    .replace(/(\bbearer\s+)[\w.+/=-]{6,}/gi,'$1[已隐藏]')
    .replace(/(\b(?:api[_-]?key|password|passwd|secret|access[_-]?token|token)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,'$1[已隐藏]')
    .replace(/[\w.+-]{1,128}@[\w.-]{1,255}\.[a-z]{2,}/gi,'[邮箱已隐藏]')
}
module.exports={identity,sessionIdentity,scope,catalog,preferences,storage,subset,merge,redact}
