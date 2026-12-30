'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const {preferences,storage,subset,merge}=require('./core/privacy')
const home=path.join(process.env.LOCALAPPDATA||os.homedir(),'CodexMapLite')
const root=path.join(home,'grants')
const denied='未授权、授权已变更或账号已切换。请在本机核对项目授权，再重新打开地图。'
const id=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
function validGrant(v){
  if(typeof v?.revision!=='string'||!v.revision)return false
  if(v.format===undefined)return id(v.project)&&v.projects===undefined
  return v.format===2&&v.project===undefined&&Array.isArray(v.projects)&&v.projects.length>0&&
    v.projects.every(id)&&[0,15,30,60].includes(v.interval)&&['off','read','navigate'].includes(v.mcp)
}
function file(key){
  if(!id(key))throw Error(denied)
  return path.join(root,key+'.json')
}
// Legacy directory grants keep their exact scope. Project IDs must be opted into separately.
function current(key){
  let raw
  try{raw=fs.readFileSync(file(key),'utf8')}catch(e){
    if(e.code==='ENOENT')return {key,revision:null,projects:[],interval:30,mcp:'off'}
    throw e
  }
  const v=JSON.parse(raw)
  if(!validGrant(v))throw Error(denied)
  const {revision,projects,interval,mcp}=v
  return v.format===2?{key,revision,projects,interval,mcp}:{key,revision,projects:[v.project],interval:30,mcp:'navigate'}
}
function grant(key){
  const owner=current(key)
  if(!owner.projects.length)throw Error(denied)
  return owner
}
function bind(previous,next){
  if(!next||previous&&(['key','revision','project','mcp','interval'].some(k=>previous[k]!==next[k])||
    JSON.stringify(previous.projects)!==JSON.stringify(next.projects)))throw Error(denied)
  return next
}
function change(owner,input,allowed){
  const target=file(owner.key)
  const settings=input&&preferences({...input,ai:false},allowed)
  bind(owner,current(owner.key))
  if(!settings){fs.rmSync(target,{force:true});return current(owner.key)}
  const {projects,interval,mcp}=settings
  const record={format:2,projects,interval,mcp,revision:randomUUID()}
  if(!validGrant(record))throw Error(denied)
  fs.mkdirSync(root,{recursive:true})
  const tmp=target+'.'+randomUUID()
  try{
    fs.writeFileSync(tmp,JSON.stringify(record),{flag:'wx',mode:0o600,flush:true})
    fs.renameSync(tmp,target)
  }finally{fs.rmSync(tmp,{force:true})}
  return {key:owner.key,projects,interval,mcp,revision:record.revision}
}
// Keep annotations separate from grants. Never pass this store to a tool or browser view.
const personal=key=>storage(home,key)
function annotations(owner,keys){
  return subset(personal(owner.key).read()?.view||{},keys)
}
function save(owner,keys,value){
  const store=personal(owner.key)
  const before=store.read()?.view||{}
  const next=subset(value,keys)
  const visible={stars:{},notes:{},links:[],positions:[],folded:next.folded,paused:next.paused}
  const c=next.camera
  if(c&&typeof c.session==='string'&&c.key.startsWith(c.session+':')&&
    [c.x,c.y,c.z].every(Number.isFinite)&&c.z>0&&c.z<=4){
    const focus=typeof c.focus==='string'&&Array.from(keys).some(k=>k.startsWith(c.focus+':'))?c.focus:null
    visible.camera={session:c.session,key:c.key,x:c.x,y:c.y,z:c.z,focus,detail:!!c.detail}
    if(Number.isFinite(c.anchor?.left)&&Number.isFinite(c.anchor.top))
      visible.camera.anchor={left:c.anchor.left,top:c.anchor.top}
  }
  for(const [k,v] of Object.entries(next.notes)){
    if(typeof v!=='string'||v.length>5000)throw Error('invalid note')
    if(v.trim())visible.notes[k]=v
  }
  for(const [k,v] of Object.entries(next.stars))if(v===true)visible.stars[k]=true
  for(const [k,p] of next.positions){
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('invalid position')
    visible.positions.push([k,{x:p.x,y:p.y}])
  }
  for(const [a,b] of next.links)if(a!==b)visible.links.push([a,b])
  const view=merge(before,visible,keys)
  bind(owner,grant(owner.key))
  if(JSON.stringify(subset(visible,keys))!==JSON.stringify(subset(before,keys))){
    store.write({settings:null,anchors:{},view})
  }
}
module.exports={denied,validGrant,current,grant,bind,change,personal,annotations,save}
