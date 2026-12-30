'use strict'
let prefs={},account,turnsChecked=false
;(()=>{
const privacy=$('privacy'),proceed=$('proceed')
let step,working=false
const selectedProjects=()=>[...$('catalog').querySelectorAll('input:checked')].map(n=>n.value)
function countSelected(){
  const count=selectedProjects().length
  $('chosen').textContent='已选 '+count+' 项'
  proceed.disabled=working||!count
}
function displayStep(name,title,action){
  step=name
  if(!privacy.open)privacy.showModal()
  $('privacyTitle').textContent=title
  $('welcome').hidden=name!=='welcome'
  $('options').hidden=name!=='options'
  $('erasePanel').hidden=!['clear','revoke'].includes(name)
  $('erase').hidden=!$('erasePanel').hidden||!(account?.retained||account?.damaged||account?.settings)
  $('dismiss').textContent=(account?.settings&&!account.damaged)||!$('erasePanel').hidden?'取消':'返回对话'
  proceed.hidden=!action
  proceed.textContent=action||''
  proceed.classList.toggle('danger',!$('erasePanel').hidden)
  proceed.disabled=name==='clear'||working
  $('privacyMessage').textContent=''
  $('privacyBody').scrollTop=0
}
async function perform(task){
  if(working)return
  working=proceed.disabled=$('dismiss').disabled=$('erase').disabled=$('privacyBody').inert=true
  $('privacyMessage').textContent=''
  try{await task()}catch(e){
    if(!$('privacyMessage'))return
    $('privacyMessage').textContent=explain(e)
    $('privacyMessage').scrollIntoView({block:'nearest'})
  }finally{
    if($('privacyBody')){
      working=$('dismiss').disabled=$('erase').disabled=$('privacyBody').inert=false
      proceed.disabled=step==='clear'&&$('eraseText').value!=='清除'
      if(step==='options')countSelected()
    }
  }
}
function accessInfo(){
  $('accessInfo').textContent=$('mcp').value==='off'
    ?'工具无法查询或打开地图。仍可通过右上角切换框进入。'
    :'本机 MCP 客户端可查询已授权项目的完整问答，结果可能进入模型上下文。收藏和备注不会返回给工具。'
}
$('mcp').onchange=accessInfo
async function loadCatalog(){
  displayStep('catalog','正在获取项目列表…')
  let entries
  try{entries=await api.catalog()}catch(e){
    if($('privacyBody'))displayStep('catalog','暂时无法获取项目','重试')
    throw e
  }
  const list=$('catalog')
  list.replaceChildren()
  $('filterProjects').value=''
  for(const p of entries){
    const row=el('label'),box=el('input'),label=el('div')
    box.type='checkbox'
    box.value=p.id
    box.checked=!!prefs.projects?.includes(p.id)
    box.onchange=countSelected
    label.append(el('b','',p.name),el('small','',p.dir+'  ·  '+p.id.slice(0,6)))
    row.append(box,label,el('small','',p.count+' 个会话'))
    list.append(row)
  }
  if(!entries.length)return displayStep('catalog','暂无本地项目，请先在 Codex 创建会话','重试')
  $('interval').value=String(prefs.interval??30)
  $('mcp').value=prefs.mcp||'off'
  accessInfo()
  $('revoke').hidden=!account.settings
  displayStep('options',account.settings?'设置与隐私':'选择你的项目',account.settings?'保存并重新加载':'授权并打开地图')
  $('checks').textContent=turnsChecked?'账号、项目及轮次接口已通过':'账号及项目接口已通过'
  list.scrollTop=0
}
$('filterProjects').oninput=e=>{
  for(const row of $('catalog').children)row.hidden=!row.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())
}
for(const id of ['selectAll','selectNone'])$(id).onclick=()=>{
  for(const node of $('catalog').querySelectorAll('label:not([hidden]) input'))node.checked=id==='selectAll'
  countSelected()
}
$('settings').onclick=()=>{saveNow();perform(loadCatalog)}
$('revoke').onclick=()=>{
  displayStep('revoke','撤销全部项目授权？','确认撤销')
  $('confirmText').textContent='将停止读取当前账号与工作区的所有项目，关闭工具访问。收藏、备注和布局仍保存在本机。'
  $('eraseLabel').hidden=true
}
$('erase').onclick=()=>{
  displayStep('clear','清除当前工作区的 Lite 数据？','永久清除')
  $('confirmText').textContent='将撤销当前账号在此工作区的全部授权，删除设置、收藏、备注、关联和布局，包括已隐藏项目。原始会话、项目文件和桌面版不受影响。'
  $('eraseLabel').hidden=false
  $('eraseText').value=''
  $('eraseText').focus()
}
$('eraseText').oninput=e=>{proceed.disabled=e.target.value!=='清除'}
function welcome(){
  if(account.damaged){
    displayStep('damaged','本地整理数据无法读取')
    $('privacyMessage').textContent='已停止读取会话。请先备份 CodexMapLite 下的 accounts 目录，再清除损坏的数据。'
  }else displayStep('welcome',account.retained?'项目授权已撤销':'选择要查看的项目','查看项目列表')
  // The native host also waits for a display acknowledgement on first use.
  document.documentElement.dataset.ready='true'
}
$('dismiss').onclick=()=>{
  if(working)return
  if(step==='clear'||step==='revoke'){
    if(account.settings&&!account.damaged)return perform(loadCatalog)
    return welcome()
  }
  if(!account?.settings||account.damaged)return api.hide()
  privacy.close()
}
privacy.oncancel=e=>{e.preventDefault();$('dismiss').click()}
$('shield').oncancel=e=>e.preventDefault()
proceed.onclick=()=>perform(async()=>{
  if(step==='clear')return api.update('clear',$('eraseText').value)
  if(step==='revoke')return api.update('revoke','撤销')
  if(step==='options')return api.update('configure',{projects:selectedProjects(),interval:Number($('interval').value),mcp:$('mcp').value})
  await loadCatalog()
})
window.addEventListener('DOMContentLoaded',()=>perform(async()=>{
  displayStep('checking','正在确认本机账号…')
  account=await api.start()
  const {map,codex}=account.info
  $('mapVersion').textContent='v'+map
  $('versions').textContent='Lite v'+map+(codex?'  ·  Codex '+codex:'')
  $('accountLabel').textContent=account.label
  $('compatibility').hidden=false
  if(!account.settings||account.damaged)return welcome()
  prefs=account.settings
  privacy.close()
  if(prefs.interval)setInterval(tick,prefs.interval*1000)
  await refresh()
}))
})()
