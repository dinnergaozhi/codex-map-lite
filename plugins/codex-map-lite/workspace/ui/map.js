'use strict'
const $ = id => document.getElementById(id)
const icons = {
  mini:'M3 5h18v14H3zM7 9h8v6H7z',
  settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
  read:'M4 4h16v16H4zM8 9h8M8 13h5',
  star:'M12 2l3 6.5 7 .9-5.1 5 .9 7L12 18l-6 3.4 1-7-5-5 7-.9z',
  branch:'M5 8v3a6 6 0 0 0 6 6h5M5 2a3 3 0 1 0 .01 6A3 3 0 0 0 5 2M19 14a3 3 0 1 0 .01 6A3 3 0 0 0 19 14',
  link:'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  note:'M4 3h16v12l-5 6H4zM14 21v-7h6M8 8h8M8 12h3',
  send:'M12 21V3M4 11l8-8 8 8',
  panel:'M3 4h18v16H3zM9 4v16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  folder:'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
  refresh:'M20 5v6h-6M20 11a8 8 0 1 0-2 7', keyboard:'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  arrange:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6',
  fit:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',minus:'M5 12h14',plus:'M5 12h14M12 5v14',
  hide:'M4 4h16v16H4zM8 12l4 4 4-4',x:'M6 6l12 12M6 18L18 6',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  cursor:'M4 3l6 17 3-7 7-3z',hand:'M6 13V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v6-3a2 2 0 0 1 4 0v6a7 7 0 0 1-7 7h-3a7 7 0 0 1-5-2l-5-6a2 2 0 0 1 3-2l1 1',
  dots:'M6 12h.1M12 12h.1M18 12h.1', detail:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',
  outbound:'M6 18L18 6M7 6h11v11',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3'
}
function icon(name) {
  return '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(el=>{
  el.innerHTML=icon(el.dataset.icon)
  if(el.title && !el.hasAttribute('aria-label')) el.setAttribute('aria-label',el.title)
})
function el(tag,cls,txt) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (txt != null) node.textContent = txt
  return node
}
const md = window.markdownit({html:false,linkify:false})
md.renderer.rules.image = (tokens,i) => md.utils.escapeHtml('［图片 '+tokens[i].content+'］')
md.renderer.rules.link_open = () => '<span class="link">'
md.renderer.rules.link_close = () => '</span>'
function quotaNote(t) {
  if (t.status!=='usageLimitExceeded') return ''
  const s=t.stats, parts=['额度用尽']
  if (s.files) parts.push('已修改 '+s.files+' 个文件')
  if (s.testRuns) parts.push(s.testSuccess+'/'+s.testRuns+' 条测试命令成功')
  if (!t.answer && !t.progress) parts.push('未收到最终回答')
  return parts.join(' · ')
}
function localReply(t) {
  if (t.status!=='usageLimitExceeded') return t.answer
  return [quotaNote(t),t.answer||t.progress?.join('\n\n')].filter(Boolean).join('\n\n')
}
function content(target,t,preview=false) {
  const note=quotaNote(t)
  const text=t.answer || (preview?t.progress?.at(-1):t.progress?.join('\n\n'))
  if (text) target.innerHTML=md.render(preview && text.length>4000?text.slice(0,4000)+'\n\n… 打开详情查看全文':text)
  else if (!note) target.append(el('p','muted',t.status==='failed'?'此轮未成功完成':'暂未记录最终回答'))
  if (note && (!preview || !text)) {
    target.prepend(el('p','quotaNote',note+(t.progress?'。以下为执行进度，未收到最终回答。':'')))
  }
}
const summary = text => text.replace(/^# Files mentioned by the user:[\s\S]*?# My request:\s*/,'').replace(/\s+/g,' ').trim()
const date = stamp => stamp ? new Date(stamp*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : ''
const vp = $('viewport'), W = 310, H = 276, DX = 364, DY = 320
let sessions = [], group = [], current, index = 0, focused = false, reading = false
let nodes = [], byTurn = new Map(), folded = new Set(), positions = new Map()
let graph = new Map(), focusId, view, draft, saving, busy = false, hydrated = false
let z = 1, x = 44, y = 48, pan = false, space = false, gesture, toastTimer, keyword = ''
function toast(msg,delay=2400) {
  clearTimeout(toastTimer)
  $('status').hidden = !msg
  $('status').textContent = msg
  if (delay) toastTimer = setTimeout(() => $('status').hidden = true,delay)
}
window.codexMap.onProgress((n,total) => {
  if($('refresh').disabled && !draft) toast('正在读取本机会话 '+n+' / '+total,0)
})
let rawSessions=[],syncPending=false
async function refresh(auto=false) {
  if ($('refresh').disabled) return
  $('refresh').disabled = true
  if (!auto) toast('正在连接本机 Codex…',0)
  try {
    const data = await window.codexMap.load(auto)
    if(auto && data.unchanged)return
    // Electron can resolve invoke() before delivering an earlier webContents.send().
    if(data.hasInitial) await initialReady
    await applyHistory(data,auto)
  } catch (error) {
    turnsChecked=false
    if(auto) { syncStatus(true);return }
    toast('读取失败 · '+error.message.replace(/^.*?Error: /,'')+'  (Ctrl+R 重试)',0)
  } finally {
    loadingTotal=0
    if($('finder').open) search()
    $('refresh').disabled = !!draft
  }
}
let loadingTotal=0
const {promise:initialReady,resolve:initialApplied}=Promise.withResolvers()
window.codexMap.onInitial?.(data=>{
  loadingTotal=data.total
  applyHistory(data,false,true).catch(error=>toast(error.message)).finally(initialApplied)
})
async function applyHistory(data,auto,partial=false) {
  if(data.extra){
    // Retain edits made while the rest of the account was loading.
    const extra=data.extra
    for(const name of ['notes','stars','titles']) Object.assign(view[name]??={},extra[name])
    for(const name of ['links','stages']) (view[name]??=[]).push(...extra[name])
    for(const k of extra.folded) folded.add(k)
    for(const [key,pos] of extra.positions) positions.set(key,pos)
    if(extra.camera && !hydrated && !current) view.camera=extra.camera
    await window.codexMap.loaded()
  }
  if(data.order){
    const cached=new Map(rawSessions.map(s=>[s.id,s]))
    for(const s of data.delta) cached.set(s.id,s)
    if(data.delta.length || rawSessions.length!==data.order.length || rawSessions.some((s,i)=>data.order[i]!==s.id)) syncPending=true
    rawSessions=data.order.map(id=>cached.get(id))
    syncStatus()
    if(auto && !data.extra && (!syncPending || deferSync())) return
  } else rawSessions=data.sessions
  turnsChecked=rawSessions.some(s=>!s.error)
  syncPending=false
  const scroll=$('reader').scrollTop
  const previousPosition=byTurn.get(current?.turns[index])?.pos
  const expanded=[...document.querySelectorAll('#activity details')].map(d=>d.open)
  const timelineOpen=!$('timeline').hidden
  sessions = rawSessions.map(s=>({...s}))
  const recentProject = sessions[0]?.project
  const hasAnswer = s => s.turns.some(t=>t.answer || t.progress)
  sessions.sort((a,b)=>Number(hasAnswer(b))-Number(hasAnswer(a)))
  sessions = MapGraph.build(sessions,data.anchors)
  if (!view) {
    view = {stars:{},notes:{},links:[],...data.view}
    positions = new Map(view.positions||[])
    folded = new Set(view.folded||[])
  }
  syncStatus()
  if(!auto) $('hide').title = data.hotkey ? '隐藏会话地图 (Ctrl+Alt+M)' : '最小化'
  const groups = new Map()
  for (const s of sessions) {
    if (!groups.has(s.project)) groups.set(s.project,[])
    groups.get(s.project).push(s)
  }
  $('projects').replaceChildren()
  for (const [id,list] of groups) {
    const opt = new Option(list[0].group+'  ('+list.length+')',id)
    opt.title = id === 'personal' ? 'Codex 临时工作目录' : list[0].dir
    $('projects').add(opt)
  }
  const selected = sessions.find(s => s.id===current?.id)
  const restored = !hydrated && sessions.find(s=>s.id===view.camera?.session)
  const start = selected || restored || sessions.find(s => s.project===recentProject && s.turns.length)
    || sessions.find(s=>s.turns.length) || sessions[0]
  if (!start) {
    current = null
    group = []
    hydrated = !partial
    showTime(false)
    timeRows=[]
    $('events').replaceChildren()
    $('rangeInfo').textContent=''
    $('stage').disabled=true
    $('paper').replaceChildren()
    $('activity').replaceChildren()
    updateStars()
    sidebar()
    closeDetail()
    draw()
    toast('当前账号没有可读取的本地会话。点击刷新重试。',0)
    return
  }
  if(auto && !current) toast('')
  if (selected) {
    const previous = current.turns[index]
    current = selected
    group = groups.get(selected.project)
    index = Math.max(0,selected.turns.findIndex(t=>t.id===previous?.id))
    $('projects').value = selected.project
    if(focused && !group.some(s=>s.id===focusId)) focusId=current.id
    sidebar()
    draw()
    const moved=byTurn.get(current.turns[index])?.pos
    if((auto || data.extra) && previousPosition && moved){
      x+=(previousPosition.x-moved.x)*z
      y+=(previousPosition.y-moved.y)*z
      paint()
    }
    if (!$('detail').hidden && !(data.extra && previous===current.turns[index])) {
      const tab=activeTab
      inspect()
      if(auto || data.extra) {
        await showTab(tab)
        document.querySelectorAll('#activity details').forEach((d,i)=>{if(i<expanded.length)d.open=expanded[i]})
        $('reader').scrollTop=scroll
      }
    }
  } else if (restored) {
    const camera = view.camera
    current = restored
    index = Math.max(0,current.turns.findIndex(t=>t.key===camera.key))
    group = groups.get(current.project)
    $('projects').value = current.project
    focusId = group.find(s=>s.id===camera.focus)?.id
    focused = !!focusId
    reveal(current.turns[index])
    sidebar()
    draw()
    if (camera.detail) inspect()
    restoreCamera(camera)
  } else {
    openProject(start)
    if (start.turns.length && innerWidth>=1200) inspect()
  }
  hydrated = !partial
  updateStars()
  if(timelineOpen) showTime(true)
  if(!partial && (pendingTurn || data.target)){
    const key=pendingTurn || data.target
    pendingTurn=null
    goTo(key)
  }
  if(partial && $('finder').open) search()
  if(partial || auto) return
  const failures = sessions.filter(s=>s.error).length
  toast(failures ? failures+' 条会话读取失败，请刷新重试' : '')
}
function sidebar() {
  if(window.mapSidebar(group,current))return
  $('threads').replaceChildren()
  $('total').textContent = '会话 · '+group.length
  for (const s of group) {
    const button = el('button',current===s?'current':'')
    button.title = s.title+'\n'+s.dir+' · '+date(s.updated)
    button.append(el('i'),el('span','',s.title),el('small','',s.error?'!':s.turns.length))
    if (s.parent) {
      button.classList.add('child')
      button.style.paddingLeft = (8+Math.min(s.depth,5)*13)+'px'
      button.firstChild.replaceWith(actionIcon('branch'))
    }
    button.onclick = () => choose(s)
    $('threads').append(button)
  }
  $('threads').querySelector('.current')?.scrollIntoView({block:'nearest'})
}
function openProject(session) {
  if (!session) return
  $('projects').value = session.project
  group = sessions.filter(s => s.project===session.project)
  choose(session)
}
function choose(s,at=0,detail=false,word='') {
  remember(s,at)
  if(!$('timeline').hidden) showTime(false)
  current = s
  index = at
  keyword = word
  closeDetail()
  sidebar()
  focusId = focused ? s.id : null
  reveal(s.turns[at])
  draw()
  if (detail) inspect()
  locate(true)
  if (!s.turns.length) toast(s.error?'无法加载此会话，请刷新重试':'此会话还没有可显示的问答')
}
$('projects').onchange = e => openProject(sessions.find(s=>s.project===e.target.value))
$('refresh').onclick = () => refresh()
$('hide').onclick = () => window.codexMap.hide()
$('collapse').onclick = $('expand').onclick = () => {
  document.body.classList.toggle('collapsed')
  locate()
}

// Render only visible Markdown. Offscreen nodes keep their geometry for fit and search.
const visible = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const node = entry.target
    if (!entry.isIntersecting || node.dataset.rendered) continue
    if(!node.isConnected) continue
    const t=node.turn
    content(node.querySelector('.md'),t,true)
    node.dataset.rendered = '1'
    visible.unobserve(node)
  }
},{root:vp,rootMargin:'350px'})
function mount(node) {
  const {session,t,i}=node
  const item = el('section','card')
  item.turn = t
  item.tabIndex = 0
  item.dataset.turn = i
  item.style.width = W+'px'
  item.style.height = H+'px'
  const head = el('div','title')
  const title = nodeTitle(t)
  head.append(el('i'),el('strong','',title))
  head.title = title
  const grip = el('span','grip')
  grip.innerHTML = icon('dots')
  const meta = el('div','meta','第 '+(i+1)+' 轮')
  if (!i && session.parent) {
    meta.textContent = '分支 · 第 1 轮'
    item.classList.add('child')
  }
  meta.append(el('span','threadLabel',session.title),el('time','',date(t.time)))
  node.item=item
  item.mapNode=node
  if(vp.dataset.level==='summary'){
    item.append(meta,head,metrics(t))
    item.title=title
    item.dataset.rendered='summary'
    item.setAttribute('aria-label','第 '+(i+1)+' 轮 · '+title)
  }else{
    mountBody(node,item,grip,head,meta)
  }
  item.oncontextmenu=e=>contextMenu(e,t)
  item.onkeydown = e => { if (e.target===item && e.key==='Enter') selectNode(node) }
  item.ondblclick = e => { if (e.target.closest('.title') && !pan) { selectNode(node); setReading(true) } }
  item.onfocus = () => { if (item.matches(':focus-visible')) moveTo(node,false) }
  $('cards').append(item)
  place(node)
  item.classList.toggle('picked',session===current && i===index)
}
function mountBody(node,item,grip,head,meta){
  const {session,t,i,children}=node
  const body = el('div','preview')
  body.append(el('div','md'))
  const foot = el('footer')
  const copy = el('button')
  copy.innerHTML = icon('copy')+'复制'
  copy.title = t.progress?'复制问题和执行进度':'复制完整问答'
  copy.onclick = () => copyText(t.question+'\n\n'+localReply(t))
  const more = el('button')
  more.innerHTML = icon('detail')+'详情'
  more.onclick = () => selectNode(node)
  foot.append(copy,more)
  if (window.mapJump && window.chrome?.webview) {
    const jump = el('button','nativeJump')
    jump.innerHTML = '前往 Codex'+icon('outbound')
    jump.title = '在 Codex 原生对话中定位到这一轮'
    jump.onclick = () => {
      selectNode(node)
      window.mapJump(t.key)
    }
    foot.append(jump)
  }
  item.append(grip,meta,head,body,metrics(t),foot)
  cardActions(node,foot)
  if (children.length) {
    const fold = el('button','fold')
    const closed = folded.has(t.key)
    fold.title = closed?'展开后续轮次':'折叠后续轮次'
    fold.innerHTML = icon(closed?'plus':'minus')
    fold.onclick = () => {
      if (closed) folded.delete(t.key)
      else folded.add(t.key)
      draw()
      if (!byTurn.has(current.turns[index])) {
        current = session
        index = i
        highlight()
        sidebar()
        if (!$('detail').hidden) inspect()
      }
    }
    item.append(fold)
  }
  visible.observe(item)
}

const mounted=new Set(), drawnEdges=new Set()
let frame
function renderWindow() {
  cancelAnimationFrame(frame)
  frame=null
  if(!vp.clientWidth || !vp.clientHeight) return
  const level=z<.32?'overview':z<.7?'summary':'full'
  if(level!==vp.dataset.level){
    for(const n of mounted){
      visible.unobserve(n.item)
      n.item.remove()
      n.item=null
    }
    mounted.clear()
    vp.dataset.level=level
  }
  drawNavigator(level)
  if(level==='overview'){
    for(const n of drawnEdges){ n.edge.remove();n.edge=null }
    drawnEdges.clear()
    return
  }
  const left=(-x-180)/z, top=(-y-180)/z
  const right=(vp.clientWidth-x+180)/z, bottom=(vp.clientHeight-y+180)/z
  for(const n of nodes){
    const {x:a,y:b}=n.pos
    const on=a+W>=left && a<=right && b+H>=top && b<=bottom
    if(on && !n.item){
      mount(n)
      mounted.add(n)
    }else if(!on && n.item && gesture?.node!==n){
      visible.unobserve(n.item)
      n.item.remove()
      n.item=null
      mounted.delete(n)
    }
    if(!n.prev) continue
    const p=n.prev.pos
    const bend=Math.max(32,Math.abs(a-p.x-W)/2)
    const crosses=Math.min(p.x+W,a-bend)<=right && Math.max(p.x+W+bend,a)>=left &&
      Math.min(p.y,b)+H/2<=bottom && Math.max(p.y,b)+H/2>=top
    if(crosses && !n.edge){
      n.edge=edge(n.prev.session!==n.session?'branch-edge':'')
      n.edge.classList.toggle('active',n.session===current)
      drawnEdges.add(n)
      place(n)
    }else if(!crosses && n.edge){
      n.edge.remove()
      n.edge=null
      drawnEdges.delete(n)
    }
  }
}
function queueWindow(){
  if(!frame) frame=requestAnimationFrame(renderWindow)
}
let viewportWidth
new ResizeObserver(()=>{
  if(!vp.clientWidth) return
  if(viewportWidth && vp.clientWidth<viewportWidth && !reading && !gesture){
    const n=byTurn.get(current?.turns[index])
    if(n && z>=.7 && x+n.pos.x*z>=0 && x+(n.pos.x+W)*z<=viewportWidth+1 &&
      x+(n.pos.x+W)*z>vp.clientWidth-8) locate(true)
  }
  viewportWidth=vp.clientWidth
  queueWindow()
}).observe(vp)
function draw() {
  visible.disconnect()
  mounted.clear()
  drawnEdges.clear()
  nodes = []
  byTurn.clear()
  graph = MapGraph.layout(group,positions,DX,DY)
  for (const {s,t,i,pos,prev:parent,children} of MapGraph.scope(graph,focused?focusId:null,folded)) {
    const prev=byTurn.get(parent?.t)
    const n={session:s,t,i,pos,prev,children,out:[]}
    nodes.push(n)
    byTurn.set(t,n)
    prev?.out.push(n)
  }
  $('cards').replaceChildren()
  $('edges').replaceChildren()
  measureMap()
  drawExtras()
  $('all').classList.toggle('current',!focused)
  $('one').classList.toggle('current',focused)
  $('one').setAttribute('aria-pressed',focused)
  $('all').setAttribute('aria-pressed',!focused)
  highlight()
  paint()
}
function place(n) {
  if(n.item) n.item.style.transform = 'translate('+n.pos.x+'px,'+n.pos.y+'px)'
  for (const target of [n,...n.out]) {
    if (!target?.edge) continue
    const a = target.prev.pos, b = target.pos
    const start = a.x+W, end = b.x, top = a.y+H/2, bottom = b.y+H/2
    const bend = Math.max(32,Math.abs(end-start)/2)
    target.edge.setAttribute('d','M'+start+' '+top+' C'+(start+bend)+' '+top+' '+(end-bend)+' '+bottom+' '+end+' '+bottom)
  }
  for (const link of n.links||[]) link()
}
function highlight() {
  window.codexMap.selected?.(current?.turns[index]?.key)
  queueWindow()
  for (const n of mounted) {
    n.item.classList.toggle('picked',n.session===current && n.i===index)
  }
  for(const n of drawnEdges) n.edge.classList.toggle('active',n.session===current)
  $('jump').hidden = !current?.turns.length
  $('number').value = index+1
  $('number').max = current?.turns.length || 1
  $('note').textContent = ' / '+$('number').max+' 轮'
}
function paint() {
  queueWindow()
  $('world').style.transform = 'translate('+x+'px,'+y+'px) scale('+z+')'
  $('zoom').textContent = (z<.01?'<1':Math.round(z*100))+'%'
  scheduleSave()
}
function zoom(value,cx=vp.clientWidth/2,cy=vp.clientHeight/2) {
  const next = Math.min(4,Math.max(Math.min(z,.002),value))
  x = cx-(cx-x)*next/z
  y = cy-(cy-y)*next/z
  z = next
  paint()
}
function fit() {
  if (!nodes.length) return
  const {left,top,width,height}=extent
  z = Math.min(1.3,(vp.clientWidth-75)/width,(vp.clientHeight-100)/height)
  x = (vp.clientWidth-width*z)/2-left*z
  y = (vp.clientHeight-height*z)/2-top*z
  paint()
}
function moveTo(n,reset) {
  if (!n || reading) return
  if (reset || z<.4) z = Math.min(1,(vp.clientWidth-44)/W)
  const margin = Math.min(42,(vp.clientWidth-W*z)/2)
  x = (n.i ? (vp.clientWidth-W*z)/2 : margin) - n.pos.x*z
  y = Math.min(48,(vp.clientHeight-H*z)/2)-n.pos.y*z
  if (!focused && n.pos.y>0 && n.pos.y*z+H*z+100<=vp.clientHeight) y = 48
  paint()
}
function restoreCamera(camera){
  const t=current.turns[index]
  if(!t) return
  if(!byTurn.has(t)){
    focusId=current.id
    focused=true
    draw()
  }
  const {pos}=byTurn.get(t)
  z=Number.isFinite(camera.z) && camera.z>0 && camera.z<=4?camera.z:1
  const anchor=camera.anchor
  const left=anchor?.left ?? camera.x+pos.x*z
  const top=anchor?.top ?? camera.y+pos.y*z
  // v0.6.4 stored absolute camera coordinates. Do not leave the selected
  // card outside a smaller startup slice or a newly resized viewport.
  if(!Number.isFinite(left) || !Number.isFinite(top) || left+W*z<=0 || top+H*z<=0 ||
      left>=vp.clientWidth || top>=vp.clientHeight ||
      (z>=.7 && (left<0 || top<0 || left+W*z>vp.clientWidth || top+H*z>vp.clientHeight))){
    moveTo(byTurn.get(t),false)
    return
  }
  x=left-pos.x*z
  y=top-pos.y*z
  paint()
}
function locate(reset=false) { moveTo(byTurn.get(current?.turns[index]),reset) }
function ensureVisible(n) {
  if (!n || reading) return
  const left = x+n.pos.x*z, top = y+n.pos.y*z
  if (z<.7 || left<8 || left+W*z>vp.clientWidth-8 || top<8 || top+H*z>vp.clientHeight-8) locate(true)
}
$('one').onclick = $('all').onclick = e => {
  const next=e.currentTarget.id==='one'
  if(next===focused && (!next || focusId===current?.id)) return
  remember(current,index,true)
  focused = next
  focusId = focused ? current?.id : null
  draw()
  locate(true)
}
$('arrange').onclick = () => {
  for (const s of group) for (const t of s.turns) positions.delete(t.key)
  draw()
  locate(true)
}
$('locate').onclick = () => locate(true)
$('fit').onclick = fit
$('minus').onclick = () => zoom(z-.1)
$('plus').onclick = () => zoom(z+.1)
$('zoom').onclick = () => zoom(1)

function setTool(hand) {
  pan = hand
  vp.classList.toggle('pan',pan||space)
  $('hand').classList.toggle('current',pan)
  $('select').classList.toggle('current',!pan)
}
$('hand').onclick = () => setTool(true)
$('select').onclick = () => setTool(false)
vp.addEventListener('wheel',e => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault()
    const box = vp.getBoundingClientRect()
    zoom(z*Math.exp(-e.deltaY*.0016),e.clientX-box.left,e.clientY-box.top)
  } else if (!e.target.closest('.preview,textarea') || pan || space) {
    e.preventDefault()
    x -= e.deltaX || (e.shiftKey ? e.deltaY : 0)
    if (!e.shiftKey) y -= e.deltaY
    paint()
  }
},{passive:false})
vp.onpointerdown = e => {
  if (e.target.closest('button,form,#navigator') || e.button>1 || gesture) return
  e.preventDefault()
  const node = e.target.closest('.card')?.mapNode
  const hit=!pan && !space && !e.button && overviewHit(e)
  const drag = !pan && !space && !e.button && node
  gesture = { hit,id:e.pointerId, node:drag, startX:e.clientX,startY:e.clientY,
    x:drag?node.pos.x:x, y:drag?node.pos.y:y, moved:false }
  vp.focus({preventScroll:true})
  // Keep clicks on their original target for title double-click.
  ;(drag?e.target:vp).setPointerCapture(e.pointerId)
}
vp.onpointermove = e => {
  const g = gesture
  if (g?.id !== e.pointerId) return
  const dx = e.clientX-g.startX, dy = e.clientY-g.startY
  if (!g.moved && Math.hypot(dx,dy)<4) return
  g.moved = true
  vp.classList.add('moving')
  if (g.node) {
    g.node.pos.x = g.x+dx/z
    g.node.pos.y = g.y+dy/z
    positions.set(g.node.t.key,g.node.pos)
    place(g.node)
    queueWindow()
  } else {
    x = g.x+dx
    y = g.y+dy
    paint()
  }
}
function release() {
  if (gesture?.moved) {if(gesture.node) measureMap();scheduleSave();queueWindow()}
  gesture = null
  vp.classList.remove('moving')
}
vp.onpointerup = e => {
  if (gesture?.id!==e.pointerId) return
  const g = gesture
  release()
  if (!g.moved && (g.hit || g.node)) selectNode(g.hit || g.node)
}
vp.onpointercancel = release
window.addEventListener('blur',() => { release(); space=false; setTool(pan) })
function selectNode(n) {
  remember(n.session,n.i)
  const changed = current!==n.session
  current = n.session
  index = n.i
  keyword = ''
  if (changed) sidebar()
  highlight()
  inspect()
  ensureVisible(n)
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    toast('已复制',1200)
  } catch { toast('复制失败，请选中文本后按 Ctrl+C') }
}
function markMatches(parent,word) {
  if (!word) return
  const walk = document.createTreeWalker(parent,NodeFilter.SHOW_TEXT)
  const parts = []
  let marks=0
  while (walk.nextNode()) parts.push(walk.currentNode)
  for (const part of parts) {
    if(marks>=250) break
    const txt = part.data, lower = txt.toLowerCase()
    let start = 0, at = lower.indexOf(word)
    if (at<0) continue
    const fragment = document.createDocumentFragment()
    while (at>=0 && marks<250) {
      marks++
      fragment.append(txt.slice(start,at),el('mark','',txt.slice(at,at+word.length)))
      start = at+word.length
      at = lower.indexOf(word,start)
    }
    fragment.append(txt.slice(start))
    part.replaceWith(fragment)
  }
}
function inspect() {
  const t = current?.turns[index]
  if (!t) { closeDetail(); return }
  $('detail').hidden = false
  $('threadName').textContent=current.title
  $('threadName').title=current.title
  $('counter').textContent = '第 '+(index+1)+' 轮  /  共 '+current.turns.length+' 轮'
  $('prev').disabled = !index
  $('next').disabled = index+1===current.turns.length
  const question = el('div','question',t.question)
  const row = el('div','row','Codex  ·  '+date(t.time))
  const copy = el('button')
  copy.innerHTML = icon('copy')+(t.progress?'复制进度':'复制回答')
  copy.disabled = !t.answer && !t.progress
  copy.onclick = () => copyText(localReply(t))
  row.append(copy)
  const answer = el('div','md')
  content(answer,t)
  $('paper').replaceChildren(question,row,answer)
  detailActions(t)
  renderTabs(t)
  $('reader').scrollTop = 0
  if (keyword) showMatch(t,question,answer)
}
function setReading(on) {
  if(on && !$('timeline').hidden) showTime(false)
  if (on && !current?.turns[index]) return
  reading = on
  document.body.classList.toggle('reading',on)
  $('mapMode').classList.toggle('current',!on)
  $('readMode').classList.toggle('current',on)
  if (on && $('detail').hidden) inspect()
  if (!on) ensureVisible(byTurn.get(current?.turns[index]))
}
function closeDetail() {
  $('detail').hidden = true
  setReading(false)
  scheduleSave()
}
function step(delta) {
  if (!current?.turns[index+delta]) return
  remember(current,index+delta)
  if (delta>0 && folded.delete(current.turns[index].key)) draw()
  index += delta
  keyword = ''
  highlight()
  if (!$('detail').hidden) inspect()
  ensureVisible(byTurn.get(current.turns[index]))
}
$('jump').onsubmit = e => {
  e.preventDefault()
  const at = $('number').valueAsNumber-1
  if (!current?.turns[at]) return
  if (!byTurn.has(current.turns[at])) {
    reveal(current.turns[at])
    draw()
  }
  selectNode(byTurn.get(current.turns[at]))
  locate(true)
  vp.focus()
}
$('number').onfocus = () => $('number').select()
$('number').onblur = () => { $('number').value = index+1 }
$('prev').onclick = () => step(-1)
$('next').onclick = () => step(1)
$('wide').onclick = () => setReading(!reading)
$('mapMode').onclick = () => {showTime(false);setReading(false)}
$('readMode').onclick = () => setReading(true)
$('close').onclick = closeDetail
const shortcuts = [
  ['显示 / 隐藏地图','Ctrl + Alt + M'],['搜索所有问答','Ctrl + K'],['重新读取会话','Ctrl + R'],
  ['选择 / 平移','V / H'],['临时平移','按住空格'],['平移画布 / 横移','滚轮 / Shift + 滚轮'],
  ['缩放','Ctrl + 滚轮 或 + / −'],['原始比例 / 适应全部','0 / Shift + 1'],['定位当前轮次','F'],
  ['导航后退 / 前进','Alt + ← / →'],['聚焦会话 / 小地图','Z / M'],
  ['跳到指定轮次','Ctrl + G'],['上一轮 / 下一轮','← / →'],['返回 / 隐藏','Esc'],['退出应用','Ctrl + Q']
]
for (const [name,key] of shortcuts) {
  const row = el('div','',name)
  row.append(el('kbd','',key))
  $('keys').append(row)
}
$('help').onclick = () => $('shortcuts').showModal()
$('shortcuts').querySelector('button').onclick = () => $('shortcuts').close()
document.querySelectorAll('dialog:not(#privacy):not(#shield)').forEach(d => d.onclick = e => { if (e.target===d) d.close() })
document.addEventListener('keydown',e => {
  if (e.isComposing || document.querySelector('dialog[open]')) return
  if (e.target.tagName==='TEXTAREA' || e.target===$('timeFilter')) {
    if(e.target.id==='memo' && e.key==='Escape') vp.focus()
    if(e.ctrlKey && ['k','f'].includes(e.key.toLowerCase())) {e.preventDefault();$('search').click()}
    return
  }
  if(!$('timeline').hidden && e.key==='Escape') {showTime(false);return}
  if (e.key==='Escape' && draft && !busy) { cancelDraft(); return }
  const key = e.key.toLowerCase()
  if (e.ctrlKey) {
    if (key==='k' || key==='f') { e.preventDefault(); $('search').click() }
    if (key==='r') { e.preventDefault(); refresh() }
    if (key==='g' && current?.turns.length) { e.preventDefault(); showTime(false);setReading(false); $('number').focus() }
    if (key==='q') window.codexMap.quit()
    return
  }
  if (e.target===$('number')) {
    if (key==='escape') vp.focus()
    return
  }
  if (key==='escape') {
    if (reading) setReading(false)
    else if (!$('detail').hidden) closeDetail()
    else window.codexMap.hide()
    return
  }
  if (key==='?') $('help').click()
  if(!$('timeline').hidden) return
  if (e.target.tagName==='SELECT') return
  if(e.altKey && ['arrowleft','arrowright'].includes(key)){
    e.preventDefault()
    navigate(key==='arrowleft'?-1:1)
    return
  }
  if (key==='arrowleft' || key==='arrowright') {
    e.preventDefault()
    step(key==='arrowleft'?-1:1)
  }
  if (reading) return
  if (key===' ' && e.target.tagName!=='BUTTON') {
    e.preventDefault()
    space = true
    setTool(pan)
  }
  if(key==='m') $('miniToggle').click()
  if(key==='z') $(focused?'all':'one').click()
  if (key==='v' || key==='h') setTool(key==='h')
  if (key==='f') locate(true)
  if (key==='0') zoom(1)
  if (key==='+' || key==='=') zoom(z+.1)
  if (key==='-') zoom(z-.1)
  if (e.shiftKey && e.code==='Digit1') fit()
})
document.addEventListener('keyup',e => { if (e.key===' ') { space=false; setTool(pan) } })
