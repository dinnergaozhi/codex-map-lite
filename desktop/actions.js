'use strict'
// Durable map metadata is keyed by thread AND turn: a fork repeats earlier turn IDs.
function saveNow() {
  clearTimeout(saving)
  if (!view || !current) return
  view.folded = [...folded]
  view.positions = [...positions]
  // The selected row can move between the first slice and the full graph.
  const pos=byTurn.get(current.turns[index])?.pos
  const anchor=pos && {left:x+pos.x*z,top:y+pos.y*z}
  view.camera = {x,y,z,anchor,session:current.id,key:current.turns[index]?.key,focus:focusId,detail:!$('detail').hidden}
  if (!window.codexMap.save(view)) toast('未能保存布局或备注，请检查本地存储。')
}
function scheduleSave() {
  if (!view) return
  clearTimeout(saving)
  saving = setTimeout(saveNow,250)
}
window.addEventListener('beforeunload',saveNow)
function actionIcon(name) {
  const span = el('span','ico')
  span.innerHTML = icon(name)
  return span
}
function action(name,title,fn,label='') {
  const button = el('button',name)
  button.title = title
  button.type = 'button'
  button.setAttribute('aria-label',title)
  button.append(actionIcon(name))
  if (label) button.append(label)
  button.onclick = fn
  return button
}
const lookup = key => {
  const s = sessions.find(s=>s.id===key.split(':')[0])
  const i = s?.turns.findIndex(t=>t.key===key)
  return i>=0 ? {s,t:s.turns[i],i} : null
}
function reveal(t) {
  if (!t || !folded.size) return
  const all = MapGraph.layout(group,positions,DX,DY)
  for (let p = all.get(t.key)?.prev;p;p=p.prev) folded.delete(p.t.key)
}
function goTo(key) {
  const target = lookup(key)
  if (!target) return toast('目标会话暂不可用')
  const {s,i} = target
  $('projects').value = s.project
  group = sessions.filter(entry=>entry.project===s.project)
  choose(s,i,true)
}
function updateStars() {
  $('starCount').textContent = Object.keys(view.stars).filter(lookup).length
}
function starButton(t) {
  const marked = !!view.stars[t.key]
  const button = action('star',marked?'取消收藏':'收藏这一轮',()=>{
    if (view.stars[t.key]) delete view.stars[t.key]
    else view.stars[t.key] = true
    updateStars()
    for (const b of document.querySelectorAll('button.star')) {
      if (b.dataset.key===t.key) b.replaceWith(starButton(t))
    }
    saveNow()
  })
  button.dataset.key = t.key
  button.setAttribute('aria-pressed',String(marked))
  return button
}
const canFork = t => prefs.ai && t.status==='completed' && !!t.answer
function cardActions(n,foot) {
  const {item,t} = n
  const star = starButton(t)
  const note = action('note','查看或编辑备注',()=>{
    selectNode(n)
    showTab('备注')
    $('memo').focus()
  })
  note.classList.toggle('saved',!!view.notes[t.key])
  foot.prepend(star,note)
  if (canFork(t)) {
    const button = action('branch','从此轮创建分支',()=>openDraft(t))
    item.append(button)
  }
}
function detailActions(t) {
  const footer = $('actions')
  const note = action('note','编辑备注',()=>{
    showTab('备注')
    $('memo').focus()
  },'备注')
  const link = action('link','关联其他轮次',()=>library(t),'关联')
  const branch = action('branch','创建分支',()=>openDraft(t),'创建分支')
  branch.disabled = !canFork(t)
  if (branch.disabled) branch.title = prefs.ai?'需要已完成的回答才能创建分支':'请在设置与隐私中启用 AI 和分支发送'
  footer.replaceChildren(starButton(t),note,action('detail','知识库与 AI',()=>notebook(t),'知识库'),link,branch)
  const memo = el('textarea')
  memo.id = 'memo'
  memo.placeholder = '添加本地备注，自动保存…'
  memo.maxLength = 5000
  memo.value = view.notes[t.key]||''
  memo.hidden = !memo.value
  memo.oninput = () => {
    if (memo.value.trim()) view.notes[t.key]=memo.value
    else delete view.notes[t.key]
    byTurn.get(t)?.item?.querySelector('.note')?.classList.toggle('saved',!!view.notes[t.key])
    scheduleSave()
  }
  const related = el('div','related')
  if (current.origin && !index) {
    const origin = lookup(current.origin)
    if (origin) related.append(action('branch','回到分叉点',()=>goTo(current.origin),'源自第 '+(origin.i+1)+' 轮 · '+summary(origin.t.question).slice(0,24)))
  }
  for (const pair of view.links) {
    if (!pair.includes(t.key)) continue
    const key = pair.find(k=>k!==t.key)
    const target = lookup(key)
    if (!target) continue
    const line = el('div')
    const open = action('link','查看关联轮次',()=>goTo(key),target.s.group+' · '+summary(target.t.question).slice(0,24))
    const unlink = action('x','取消关联',()=>{
      view.links = view.links.filter(l=>l!==pair)
      line.remove()
      draw()
      saveNow()
    })
    line.append(open,unlink)
    related.append(line)
  }
  $('paper').prepend(related)
  $('activity').replaceChildren(memo)
  scheduleSave()
}
function library(from) {
  const input = $('libFilter')
  $('libTitle').textContent = from ? '关联到其他轮次' : '我的收藏'
  function render() {
    const query = input.value.trim().toLowerCase()
    const items = document.createDocumentFragment()
    for (const s of sessions) s.turns.forEach((t,i)=>{
      if (from ? t===from : !view.stars[t.key]) return
      const note = view.notes[t.key]||''
      if (query && ![note,t.question,s.group,s.title].some(v=>v.toLowerCase().includes(query))) return
      const active = from && view.links.some(l=>l.includes(t.key)&&l.includes(from.key))
      const button = el('button','result')
      button.append(el('small','',s.group+' / '+s.title.slice(0,45)+' · 第 '+(i+1)+' 轮'+(active?' · 已关联':'')),
        el('strong','',summary(t.question)))
      if (note) button.append(el('span','',note))
      button.disabled = !!active
      button.onclick = () => {
        $('library').close()
        if (!from) return goTo(t.key)
        view.links.push([from.key,t.key])
        draw()
        inspect()
        saveNow()
        toast('已关联，可从详情跳转')
      }
      items.append(button)
    })
    if (!items.childElementCount) items.append(el('p','muted',input.value?'未找到匹配的轮次':'点击卡片上的星标收藏问答'))
    $('entries').replaceChildren(items)
    $('entries').scrollTop=0
  }
  input.value=''
  input.oninput=render
  render()
  $('library').showModal()
  input.focus()
}
$('bookmarks').onclick = () => { if (view) library() }
$('library').querySelector('button').onclick=()=>$('library').close()

function edge(cls) {
  const path = document.createElementNS('http://www.w3.org/2000/svg','path')
  path.setAttribute('class',cls)
  $('edges').append(path)
  return path
}
function drawExtras() {
  const rendered = new Map(nodes.map(n=>[n.t.key,n]))
  for (const [a,b] of view.links) {
    const from = rendered.get(a), to = rendered.get(b)
    if (!from || !to) continue
    const path = edge('manual-edge')
    const update = ()=>{
      const ax=from.pos.x+W/2, ay=from.pos.y+H, bx=to.pos.x+W/2, by=to.pos.y+H
      path.setAttribute('d','M'+ax+' '+ay+' C'+ax+' '+(ay+66)+' '+bx+' '+(by+66)+' '+bx+' '+by)
    }
    for (const n of [from,to]) (n.links??=[]).push(update)
    update()
  }
  const source = draft && rendered.get(draft.key)
  if (!source) return
  const target = {item:draft.item,prev:source,pos:draft.pos,edge:edge('draft-edge'),out:[]}
  source.out.push(target)
  $('cards').append(draft.item)
  place(target)
}

function openDraft(turn) {
  if(!prefs.ai) return toast('请在设置与隐私中启用 AI 和分支发送')
  if ($('refresh').disabled && !draft) return toast('读取中，请稍后再试')
  if (draft) {
    returnToDraft()
    if (turn.key!==draft.key) toast('请先发送或关闭已有分支草稿')
    return
  }
  const {s,i}=lookup(turn.key)
  current=s
  index=i
  closeDetail()
  sidebar()
  folded.delete(turn.key)
  reveal(turn)
  draw()
  const source = byTurn.get(turn)
  const pos = {x:source.pos.x+DX,y:source.pos.y}
  while ([...graph.values()].some(n=>Math.abs(n.pos.x-pos.x)<W+16 && Math.abs(n.pos.y-pos.y)<H+20)) pos.y+=DY
  const item = el('form','card draft')
  const title = el('div','title')
  title.append(el('i'),el('strong','','新的分支'),el('small','','继承至第 '+(i+1)+' 轮'))
  const phrases = el('div','phrases')
  const input = el('textarea')
  input.maxLength=8000
  input.placeholder='输入这个分支的新问题'
  const submit = action('send','创建分支并发送 (Ctrl+Enter)',()=>submitDraft())
  submit.disabled=true
  const cancel = action('x','取消草稿',cancelDraft)
  for (const phrase of ['展开说明','举例','通俗易懂','对比解释']) {
    const button = el('button','',phrase)
    button.type='button'
    button.onclick=()=>{
      input.setRangeText(phrase,input.selectionStart,input.selectionEnd,'end')
      input.focus()
      input.oninput()
    }
    phrases.append(button)
  }
  input.oninput=()=>{submit.disabled=!input.value.trim() || busy}
  input.onkeydown=e=>{
    if (e.isComposing) return
    if (e.key==='Escape') {e.preventDefault();cancelDraft()}
    if (e.key==='Enter' && (e.ctrlKey||e.metaKey)) {e.preventDefault();submitDraft()}
  }
  const footer=el('footer')
  const status=el('small','','发送到 Codex · 只读环境')
  footer.append(status,cancel,submit)
  item.append(title,phrases,input,footer)
  item.onsubmit=e=>{e.preventDefault();submitDraft()}
  draft={item,input,pos,status,key:turn.key,parent:s.id,anchor:turn.lastTurnId}
  $('refresh').disabled=true
  $('resumeDraft').hidden=false
  draw()
  frameDraft()
}
function frameDraft() {
  const source=byTurn.get(lookup(draft.key)?.t)
  if (!source) return
  const w = draft.pos.x-source.pos.x+W, h = draft.pos.y-source.pos.y+H
  z = Math.min(1,(vp.clientWidth-52)/w,Math.max(.8,(vp.clientHeight-96)/h))
  x = (vp.clientWidth-w*z)/2-source.pos.x*z
  y = Math.min(48-source.pos.y*z,vp.clientHeight-70-(draft.pos.y+H)*z)
  paint()
  draft.input.focus({preventScroll:true})
}
function returnToDraft() {
  const target = lookup(draft.key)
  if (!target) return
  group = sessions.filter(s=>s.project===target.s.project)
  $('projects').value=target.s.project
  choose(target.s,target.i)
  frameDraft()
}
$('resumeDraft').onclick=returnToDraft
function clearDraft() {
  draft=null
  $('refresh').disabled=false
  $('resumeDraft').hidden=true
}
function cancelDraft() {
  if (busy || !draft) return
  const source=lookup(draft.key)?.t
  clearDraft()
  draw()
  if(source && current?.turns[index]===source) ensureVisible(byTurn.get(source))
  vp.focus()
}
window.codexMap.onBranch(delta=>{
  if (!busy || !draft) return
  if (!draft.stream) draft.stream=''
  draft.stream+=delta
  draft.input.value=draft.stream
  draft.input.scrollTop=draft.input.scrollHeight
  draft.status.textContent='Codex 正在回复…'
})
async function submitDraft() {
  if (!draft || busy || !draft.input.value.trim()) return
  const {parent,anchor,input,item,pos,status}=draft
  const text=input.value.trim()
  busy=true
  for (const b of item.querySelectorAll('button')) b.disabled=true
  input.readOnly=true
  status.textContent='正在创建独立分支…'
  item.classList.add('pending')
  let result
  try { result=await window.codexMap.branch({parent,anchor,text}) }
  catch (e) { result={error:e.message} }
  busy=false
  if (!result.id) {
    input.readOnly=false
    input.value=text
    for (const b of item.querySelectorAll('button')) b.disabled=false
    item.classList.remove('pending')
    status.textContent='未发送 · 请核对后再试'
    toast(result.error||'创建分支失败',7000)
    return
  }
  clearDraft()
  await refresh()
  const child = sessions.find(s=>s.id===result.id)
  if (!child?.turns.length || result.error || result.status!=='completed') {
    draw()
    toast('分支已创建，'+(result.error||'未收到完整回答，请刷新检查。'),8000)
    return
  }
  positions.set(child.turns[0].key,pos)
  const original = lookup(child.origin||'')
  if (original) folded.delete(original.t.key)
  if (focused && !group.includes(child)) focusId=child.parent || child.id
  current=child
  group=sessions.filter(s=>s.project===current.project)
  $('projects').value=child.project
  index=0
  reveal(child.turns[0])
  sidebar()
  draw()
  const node=byTurn.get(child.turns[0])
  if (!node) choose(child,0,true)
  else selectNode(node)
  saveNow()
  toast('已创建分支，原会话保持不变')
}
