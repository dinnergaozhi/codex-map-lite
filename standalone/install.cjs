'use strict'
// CLI and Windows launchers use the same installation and validation routines.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {join}=path
const source=fs.existsSync(join(__dirname,'build.cjs'))
const out=source?require('./build.cjs').out:__dirname
const name='codex-map-lite',market='codex-map-lab',id=name+'@'+market
const base=join(process.env.LOCALAPPDATA||require('node:os').homedir(),'CodexMapLite')
const root=join(base,'marketplace'), own=join(root,'plugins',name)
const plugin=join(out,'plugins',name)
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const exists=fs.existsSync, hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const fail=message=>{throw Object.assign(Error(message),{safe:true})}
const options={encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:4194304,stdio:['ignore','pipe','pipe']}
const runtime=()=>require(join(plugin,'core/history')).executable()
function cli(...args){
  try{return JSON.parse(execFileSync(runtime(),['plugin',...args,'--json'],options))}
  catch{fail('Codex 插件命令失败。请更新 Codex，并关闭占用插件文件的程序后重试。')}
}
function safePath(parent,relative){
  if(!relative||relative.split(/[\\/]/).some(p=>!p||p==='.'||p==='..'||p.includes(':')))fail('安装路径异常，已停止操作。')
  let current=parent
  for(const part of relative.split(/[\\/]/)){
    current=join(current,part)
    if(fs.lstatSync(current,{throwIfNoEntry:false})?.isSymbolicLink())fail('目标是链接目录，已停止操作。')
  }
  return current
}
function validateRoot(){
  safePath(path.dirname(base),'CodexMapLite/marketplace')
  if(exists(root)&&fs.readdirSync(root).length){
    const meta=safePath(root,'plugins/'+name+'/.codex-plugin/plugin.json')
    const catalog=safePath(root,'.agents/plugins/marketplace.json')
    if(!exists(meta)||read(meta).name!==name||!exists(catalog))fail('目标目录不属于 Lite，已停止操作。')
    const m=read(catalog)
    if(m.name!==market||m.plugins?.length!==1||m.plugins[0].name!==name)fail('本地市场包含其他插件，已停止操作。')
  }
}
function status(){
  validateRoot()
  const existing=cli('marketplace','list').marketplaces.find(m=>m.name===market)
  if(!existing)return {registered:false}
  if(path.resolve(existing.root).toLowerCase()!==root.toLowerCase())fail('同名市场来自其他目录，未做更改。')
  const items=cli('list','-m',market).installed
  if(items.some(p=>p.pluginId!==id))fail('市场中还有其他插件，未做更改。')
  return {registered:true,item:items.find(p=>p.pluginId===id)}
}
const config=command=>Buffer.from(JSON.stringify({mcpServers:{
  [name]:{command,args:[join(own,'server.cjs'),'serve']}
}},null,2))
function files(){
  const sums=read(join(out,'files.json'))
  const data=new Map()
  for(const [rel,expected] of Object.entries(sums)){
    if(!(rel==='.agents/plugins/marketplace.json'||rel.startsWith('plugins/'+name+'/')))fail('文件清单不匹配。')
    const src=safePath(out,rel)
    if(!exists(src)||hash(fs.readFileSync(src))!==expected)fail('插件包缺失或文件已改变，请重新解压完整 ZIP。')
    data.set(rel,fs.readFileSync(src))
  }
  for(const f of ['.agents/plugins/marketplace.json',...['package.json','server.cjs','permissions.cjs','workspace/ui/settings.js','.codex-plugin/plugin.json','.mcp.json','workspace/ui/index.html','switch.cjs','core/history.js'].map(n=>'plugins/'+name+'/'+n)]){
    if(!data.has(f))fail('插件清单不完整，请重新解压 ZIP。')
  }
  data.set('plugins/'+name+'/.mcp.json',config(process.execPath))
  return data
}
function checkNode(){
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(process.platform!=='win32'||process.arch!=='x64'||major<22||major===22&&minor<13)
    fail('需要 Windows x64 和 Node.js 22.13+，建议使用 Node.js 24 x64。')
  if(Number(require('node:os').release().split('.')[0])<10)fail('需要 Windows 10 或 11。')
  if(!process.getBuiltinModule('node:sqlite')?.DatabaseSync)fail('此 Node.js 缺少 SQLite 支持，请安装 Node.js 24 LTS x64。')
}
function preflight(){
  checkNode()
  const data=files()
  const version=read(join(plugin,'package.json')).version
  let web,codex
  try{
    web=execFileSync(join(plugin,'windows',version,'MapSwitch.exe'),['--runtime'],options).trim()
    if(!/^\d+\./.test(web))throw Error()
  }catch{fail('缺少 WebView2 Runtime 或启动组件。请安装 Microsoft Edge WebView2 Runtime 并重新解压插件。')}
  try{codex=execFileSync(runtime(),['--version'],options).trim().replace('codex-cli ','')}
  catch{fail('找不到 codex.exe，请安装或更新 Codex，随后重新打开此窗口。')}
  const previous=status()
  if(previous.item?.version&&previous.item.version.localeCompare(version,'en',{numeric:true})>0)
    fail('已安装更高版本，请使用对应版本的插件包。')
  return {data,version,web,codex,previous}
}
async function doctor(){
  const {data,web,codex,previous,version}=preflight()
  let account='offline'
  process.env.CODEX_MAP_CHILD='1'
  const {reader,denied}=require(join(plugin,'data.cjs'))
  try{await reader(undefined,undefined,undefined,'local').verify();account='ready'}catch(e){if(e.message===denied)account='select'}
  const item=previous.item
  let issue=!item?'missing':!item.enabled?'disabled':item.version!==version?'version':null
  if(!issue)for(const [rel,expected] of data){
    const file=safePath(root,rel)
    const actual=exists(file)?fs.readFileSync(file):null
    if(actual?.equals(expected))continue
    // Diagnose a changed Node path without trusting or running it. Any other
    // difference still counts as damaged, even with a runtime mismatch.
    if(actual&&rel==='plugins/'+name+'/.mcp.json'){
      try{
        const command=JSON.parse(actual).mcpServers[name].command
        if(typeof command==='string'&&path.isAbsolute(command)&&path.basename(command).toLowerCase()==='node.exe'&&actual.equals(config(command))){
          issue='runtime'
          continue
        }
      }catch{}
    }
    issue='files'
    break
  }
  return {node:process.versions.node,codex,web,account,version,installed:item?.version||'',intact:!issue,issue}
}
function prune(folder){
  while(folder===root||folder.startsWith(root+path.sep)){
    try{fs.rmdirSync(folder)}catch{break}
    folder=path.dirname(folder)
  }
}
function install(){
  const {data,version,previous}=preflight()
  const undo=[]
  let added=false
  try{
    // Replace only declared files. Keep prior bytes until Codex verifies the new version.
    for(const [rel,bytes] of data){
      const file=safePath(root,rel)
      const old=exists(file)?fs.readFileSync(file):null
      if(old?.equals(bytes))continue
      fs.mkdirSync(path.dirname(file),{recursive:true})
      undo.push(()=>{if(old)fs.writeFileSync(file,old);else{fs.rmSync(file,{force:true});prune(path.dirname(file))}})
      fs.writeFileSync(file,bytes)
      if(!fs.readFileSync(file).equals(bytes))fail('文件校验失败，请检查可用空间。')
    }
    if(!previous.registered){cli('marketplace','add',root);added=true}
    cli('add',id)
    const state=status()
    if(!state.item?.enabled||state.item.version!==version)fail('Codex 未启用目标版本，请检查插件设置。')
    return {installed:version}
  }catch(error){
    let failed=false
    const attempt=fn=>{try{fn()}catch{failed=true}}
    if(added){
      attempt(()=>{if(status().item)cli('remove',id)})
      attempt(()=>cli('marketplace','remove',market))
    }
    for(const restore of undo.reverse())attempt(restore)
    if(previous.item?.enabled)attempt(()=>cli('add',id))
    if(failed)fail('安装未完成，部分文件未能恢复。关闭 Codex 后重新安装。')
    throw error
  }
}
function uninstall(){
  const previous=status()
  if(previous.item?.version&&previous.item.version!==read(join(plugin,'package.json')).version)
    fail('版本不一致，请使用已安装版本的卸载入口。')
  const paths=[...files().keys()]
  // Legacy copies of the same bundled runtime can remain after a 0.9.1 upgrade.
  for(const v of [...Array.from({length:9},(_,i)=>'0.9.'+(i+1)),'1.0.0'])if(exists(join(own,'windows',v))){
    for(const f of ['MapSwitch.exe','WebView2Loader.dll','Microsoft.Web.WebView2.WinForms.dll','Microsoft.Web.WebView2.Core.dll','LICENSE.txt','NOTICE.txt'])
      if(!paths.includes('plugins/'+name+'/windows/'+v+'/'+f))paths.push('plugins/'+name+'/windows/'+v+'/'+f)
  }
  const targets=paths.map(rel=>safePath(root,rel))
  const grants=safePath(base,'grants')
  const permissions=exists(grants)?fs.readdirSync(grants).filter(f=>/^[0-9a-f]{64}\.json$/.test(f)).map(f=>safePath(grants,f)).filter(f=>{
    try{const record=read(f);return require(join(plugin,'permissions.cjs')).validGrant(record)}catch{return false}
  }):[]
  if(previous.item)cli('remove',id)
  if(previous.registered)cli('marketplace','remove',market)
  if(status().registered)fail('Codex 仍保留插件市场，请重新卸载。')
  for(const file of permissions)fs.rmSync(file,{force:true})
  if(exists(grants)&&!fs.readdirSync(grants).length)fs.rmdirSync(grants)
  fs.rmSync(safePath(base,'switch.disabled'),{force:true})
  for(const file of targets.sort((a,b)=>b.length-a.length)){
    if(!exists(file))continue
    fs.unlinkSync(file)
    prune(path.dirname(file))
  }
  return {removed:true}
}
async function main(){
  if(source)require('./build.cjs').build()
  const [op='install',arg]=process.argv.slice(2)
  if(op==='check-update'||op==='upgrade'){
    const version=read(join(plugin,'package.json')).version
    const installed=status().item?.version
    const current=installed&&require('./update.cjs').newer(installed,version)?installed:version
    try{return await require('./update.cjs').update(current,op==='upgrade',arg)}
    catch(e){if(e.safe)throw e;fail('更新失败，请检查更新源、安装权限和本机环境。')}
  }
  if(op==='diagnose'){
    const result={time:new Date().toISOString(),platform:process.platform,arch:process.arch,os:require('node:os').release(),node:process.versions.node}
    try{
      const data=await doctor()
      for(const key of ['version','installed','codex','web','account','intact','issue'])result[key]=data[key]
    }catch(e){result.error=e.safe?e.message:'无法完成检测，请检查安装目录和系统依赖。'}
    return result
  }
  if(op==='doctor')return doctor()
  if(op==='install')return install()
  if(op==='uninstall'&&arg==='--yes')return uninstall()
  if(op==='grant'){
    if(!arg||!path.isAbsolute(arg)||!fs.statSync(arg).isDirectory())fail('请选择一个本机项目目录。')
    if(!status().item?.enabled)fail('请先完成安装。')
    process.env.CODEX_MAP_CHILD='1'
    try{await require(join(own,'data.cjs')).configure(arg)}
    catch{fail('授权失败，请确认已通过 ChatGPT 登录 Codex，并选择有效的项目目录。')}
    return {granted:true}
  }
  fail('未知操作，卸载请使用卸载插件入口。')
}
if(require.main===module)main().then(data=>console.log(JSON.stringify(data))).catch(e=>{
  console.log(JSON.stringify({error:e.safe?e.message:'文件或配置不可用。请完整解压 ZIP，检查目录权限后重试。'}))
  process.exitCode=1
})
module.exports={install,uninstall,doctor,safePath}
