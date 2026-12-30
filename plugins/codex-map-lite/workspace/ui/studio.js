'use strict'
const api=window.codexMap
const explain=e=>e.message.replace(/^.*?Error: /,'')
const nodeTitle=t=>view?.titles?.[t.key]||summary(t.question)
const btn=(label,fn,cls='')=>{
  const b=el('button',cls,label)
  b.type='button'
  b.onclick=fn
  return b
}
const noteText=text=>el('p','muted',text)
const duration=ms=>ms==null?'':ms<1000?ms+' ms':ms<60000?Math.round(ms/100)/10+' 秒':Math.floor(ms/60000)+' 分 '+Math.floor(ms%60000/1000)+' 秒'
const stateName=s=>({completed:'完成',declined:'已拒绝',failed:'失败',inProgress:'进行中',interrupted:'未完结',running:'执行中'})[s]||s||'状态未知'
const deltaText=s=>'+'+s.plus+'  −'+s.minus
const clock=stamp=>stamp?new Date(stamp*1000).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'—'
const details=(title,open=false)=>{
  const d=el('details')
  d.append(el('summary','',title))
  d.open=open
  return d
}
for(const id of ['comparison','viewer','assistant','notebook','aiPreview']) $(id).querySelector('header button').onclick=()=>$(id).close()
function modal(id,title){
  const target=$(id)
  target.querySelector('strong').textContent=title
  const body=target.querySelector('.dialogBody')
  body.replaceChildren()
  if(!target.open) target.showModal()
  return body
}
function metrics(t) {
  const s=t.stats, box=el('div','metrics')
  if (t.status==='usageLimitExceeded') box.append(el('span','quota','额度用尽'))
  else box.append(el('span',t.status==='completed'?'ok':'warn',stateName(t.status)))
  if(s.files) {
    box.append(el('span','',s.files+' 文件'),el('span','ok','+'+s.plus),el('span','warn','−'+s.minus))
  }
  if(s.commands) box.append(el('span',s.failed?'warn':'',s.commands+' 命令'))
  if(s.tools) box.append(el('span','',s.tools+' 工具'))
  if(t.ms!=null) box.append(el('time','',duration(t.ms)))
  box.title=box.innerText||box.textContent
  return box
}
let activeTab='问答', tabVersion=0
function renderTabs(t) {
  const s=t.stats
  $('detailTabs').replaceChildren(...[['问答'],['文件',s.files],['命令',s.commands],['工具',s.tools],['备注']].map(([name,n])=>{
    const b=btn(name,()=>showTab(name))
    b.dataset.tab=name
    if(n!=null) b.append(el('small','',n))
    return b
  }))
  showTab('问答')
}
function codeBlock(text,filename='') {
  const pre=el('pre','codeBlock')
  const lang=filename.split('.').at(-1).toLowerCase()
  if(lang && hljs.getLanguage(lang) && text.length<80000) pre.innerHTML=hljs.highlight(text,{language:lang,ignoreIllegals:true}).value
  else pre.textContent=text
  return pre
}
function patchBlock(text) {
  const pre=el('pre','codeBlock patch')
  const lines=text.split('\n')
  let last='',buf=''
  const flush=()=>{if(buf) pre.append(el('span',last,buf))}
  for(const line of lines){
    const cls=line.startsWith('+')?'added':line.startsWith('-')?'removed':line.startsWith('@@')?'hunk':'plain'
    if(cls!==last){ flush();buf='';last=cls }
    buf+=line+'\n'
  }
  flush()
  return pre
}
function lazy(d,render) {
  d.ontoggle=()=>{
    if(!d.open) return
    d.ontoggle=null
    render()
  }
  return d
}
function filePanel(t,a,box){
  box.append(noteText('成功记录 '+t.stats.files+' 个文件  ·  '+deltaText(t.stats)+'。按补丁累计，命令直接写入的文件可能未记录。'))
  if(!a.files.length) box.append(noteText('此轮未记录文件补丁。'))
  a.files.forEach((f,i)=>{
    const file=f.path.split(/[\\/]/).at(-1)
    const d=details('',i===0)
    const label=f.from?'移动':({add:'新增',update:'修改',delete:'删除'})[f.type]||'变更'
    const head=d.firstChild
    head.append(el('small','kind '+f.type,label),el('b','',file),el('span','ok','+'+f.plus),el('span','warn','−'+f.minus))
    if(f.status!=='completed') head.append(el('span','warn',stateName(f.status)))
    const tools=el('div','buttons')
    tools.append(btn('复制补丁',()=>copyText(f.diff)),btn('打开本地文件',async()=>{
      try {
        const data=await api.file(t.key,i)
        const body=modal('viewer',data.name)
        body.append(noteText('磁盘当前内容 · 只读'),btn('复制内容',()=>copyText(data.text)),codeBlock(data.text,data.name))
      } catch(e) {toast(explain(e))}
    }))
    tools.firstChild.disabled=!f.diff
    d.append(el('p','path',(f.from?f.from+' → ':'')+f.path),tools)
    box.append(lazy(d,()=>d.append(f.diff?patchBlock(f.diff):noteText('未记录补丁正文。'))))
  })
}
function commandPanel(a,box) {
  if(!a.commands.length) box.append(noteText('此轮未记录终端命令。'))
  const tests=a.commands.filter(c=>c.test)
  if(tests.length) box.append(noteText('按命令名识别到 '+tests.length+' 条测试命令，其中 '+tests.filter(c=>c.code===0).length+' 条退出码为 0。详情请核对输出。'))
  a.commands.forEach((c,i)=>{
    const d=details('',i===0)
    const head=d.firstChild
    if(c.test) head.append(el('small','kind','测试'))
    head.append(el('span',c.code===0||c.status==='completed'?'ok':'warn',stateName(c.status)),el('b','',summary(c.command).slice(0,90)),el('small','',duration(c.ms)))
    box.append(lazy(d,()=>{
      const buttons=el('div','buttons')
      buttons.append(btn('复制命令',()=>copyText(c.command)),btn('复制输出',()=>copyText(c.output)))
      buttons.lastChild.disabled=!c.output
      d.append(el('p','path',(c.cwd||'')+' · 退出码 '+(c.code??'未知')),buttons,codeBlock(c.command,'ps1'),
        c.output?codeBlock(c.output):noteText('未记录输出。'))
    }))
  })
}
function toolPanel(a,box) {
  if(a.skills.length) {
    box.append(el('h4','','技能引用'),noteText('根据技能输入和 SKILL.md 读取命令识别，可能不完整。'))
    for(const name of a.skills) box.append(el('code','skill',name))
  }
  box.append(el('h4','','工具调用 · '+a.tools.length))
  if(!a.tools.length) box.append(noteText('此轮未记录独立工具调用。终端与补丁分别列在命令和文件中。'))
  for(const tool of a.tools) {
    const row=el('div','toolRow')
    row.append(el('small','',tool.type+'  ·  '+[tool.at&&clock(tool.at/1000),stateName(tool.status),duration(tool.ms)].filter(Boolean).join('   ')),el('b','',tool.name))
    if(tool.plugin) row.append(el('small','',tool.plugin))
    box.append(row)
  }
}
async function showTab(name) {
  const t=current?.turns[index]
  if(!t) return
  activeTab=name
  const version=++tabVersion
  for(const b of $('detailTabs').children) b.classList.toggle('current',b.dataset.tab===name)
  $('reader').scrollTop=0
  $('paper').hidden=name!=='问答'
  const host=$('activity')
  host.hidden=name==='问答'
  host.querySelector('.panel')?.remove()
  $('memo').hidden=name!=='备注'
  if(name==='问答') return
  const box=el('div','panel')
  host.append(box)
  if(name==='备注'){
    box.append(noteText('备注保存在本机，编辑后自动保存。'),btn('查看关联笔记',()=>notebook(t)))
    return
  }
  try {
    const a=await api.activity(t.key)
    if(version!==tabVersion) return
    if(name==='文件') filePanel(t,a,box)
    if(name==='命令') commandPanel(a,box)
    if(name==='工具') toolPanel(a,box)
  }catch(e){box.append(noteText(explain(e)))}
}
let ascending=false,timeRows=[]
function showTime(on){
  if(on && !current) return
  if(on) setReading(false)
  $('timeline').hidden=!on
  document.body.classList.toggle('chronology',on)
  $('timeMode').classList.toggle('current',on)
  $('mapMode').classList.toggle('current',!on&&!reading)
  if(on) renderTime()
}
function renderTime(){
  const scope=$('timeScope').selectedIndex
  const word=$('timeFilter').value.trim().toLowerCase()
  timeRows=group.flatMap(s=>s.turns.map((t,i)=>({s,t,i}))).filter(({s,t})=>
    [true,s===current,t.stats.files>0,t.stats.failed>0][scope] &&
    (!word||[s.title,nodeTitle(t),t.question,localReply(t)].some(v=>v.toLowerCase().includes(word))))
    .sort((a,b)=>(ascending?1:-1)*((a.t.time||0)-(b.t.time||0)))
  $('rangeInfo').textContent=current.group+'   /   '+timeRows.length+' 轮'
  $('stage').disabled=!timeRows.length
  const frag=document.createDocumentFragment()
  let day
  for(const {s,t,i} of timeRows) {
    const label=t.time?new Date(t.time*1000).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'}):'日期未知'
    if(label!==day) {day=label;frag.append(el('h3','',label))}
    const row=btn('',()=>goTo(t.key),'event')
    const cell=el('div','eventBody')
    cell.append(el('small','',(s.parent?'⑂ 分支  ·  ':'')+s.title+'  /  第 '+(i+1)+' 轮'),el('b','',nodeTitle(t)),metrics(t))
    row.append(el('time','',clock(t.time)),el('i'),cell)
    row.oncontextmenu=e=>contextMenu(e,t)
    frag.append(row)
  }
  if(!timeRows.length) frag.append(noteText('没有符合条件的轮次。'))
  $('events').replaceChildren(frag)
}
$('timeMode').onclick=()=>showTime(true)
$('timeFilter').oninput=$('timeScope').onchange=renderTime
$('reverse').onclick=()=>{ascending=!ascending;$('reverse').textContent=ascending?'最早在前':'最新在前';renderTime()}
$('stage').onclick=()=>stageSummary(timeRows)
function editingField(){
  // Segmented navigation uses radio inputs, which do not hold unsaved text.
  return document.activeElement?.matches('textarea,input:not([type=radio]),[contenteditable=true]')
}
function deferSync(){
  return !!(draft||gesture||document.querySelector('dialog[open]')||!$('context').hidden||
    editingField()||!window.getSelection().isCollapsed)
}
function syncStatus(error=false){
  const paused=view?.paused||!prefs.interval
  $('source').textContent=paused?'同步已暂停':error?'同步失败 · 将重试':'已同步  '+new Date().toLocaleTimeString('zh-CN')
  $('sync').classList.toggle('off',!!(paused||error))
  $('sync').title=(!prefs.interval?'在设置中开启自动同步':paused?'点击恢复':'每 '+prefs.interval+' 秒增量读取，点击暂停')+' · Ctrl+Alt+M 唤起地图'
}
$('sync').onclick=()=>{if(!prefs.interval) return $('settings').click();if(view){view.paused=!view.paused;syncStatus();scheduleSave();tick()}}
function tick(){if(hydrated&&prefs.interval&&!view.paused&&!document.hidden&&!deferSync()) return refresh(true)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden) tick()})
let pendingTurn
api.onMapRequest?.((key,text)=>{
  if(!hydrated||busy||draft||document.querySelector('dialog[open]')||
    editingField()||!lookup(key)) return false
  goTo(key)
  if(text){
    openDraft(current.turns[index])
    if(draft?.key!==key) return false
    draft.input.value=text
    draft.input.oninput()
    return true
  }
  return current?.turns[index]?.key===key&&!$('detail').hidden
})
api.onGoTo(key=>{
  if(hydrated) goTo(key)
  else pendingTurn=key
})
