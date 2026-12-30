'use strict'
const $=id=>document.getElementById(id)
const token=location.hash.slice(1)||sessionStorage.getItem('view')
if(token){sessionStorage.setItem('view',token);history.replaceState(null,'','/')}
const paths={
 menu:'M3 5h18v14H3zM9 5v14',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 locate:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 2v6M12 16v6M2 12h6M16 12h6',
 refresh:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M6 6l12 12M6 18L18 6',
 chat:'M5 18a9 9 0 1 1 6 3H3zM8 12h.2M12 12h.2M16 12h.2'
}
const el=(tag,cls,text)=>{
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(text!=null)n.textContent=text
  return n
}
function icon(name){
  const n=el('span')
  n.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
  return n.firstChild
}
document.querySelectorAll('[data-icon]').forEach(n=>n.append(icon(n.dataset.icon)))
const md=window.markdownit({html:false,linkify:false})
md.renderer.rules.image=()=> '［图片］'
md.renderer.rules.link_open=()=>'<span>'
md.renderer.rules.link_close=()=>'</span>'
const viewport=$('viewport'),world=$('world'),article=document.querySelector('article')
const input=document.querySelector('input')
const narrow=()=>innerWidth<=700
document.body.classList.toggle('collapsed',narrow())
const labels={completed:'完成',inProgress:'进行中',interrupted:'未完结',failed:'失败',usageLimitExceeded:'额度用尽'}
const date=t=>t?new Date(t*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):''
const body=t=>t.answer||t.progress||'暂未记录最终回答'
const tag=t=>el('em','tag '+t.status,labels[t.status]||'未完结')
const norm=t=>t.toLowerCase().replace(/\s+/g,' ').trim()
let sessions=[],nodes=new Map(),current,x=26,y=26,z=1,drag,busy=false,locked=false
function transform(){
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  $('zoom').textContent=Math.round(100*z)+'%'
}
function locate(){
  if(!current)return
  const {pos}=current
  x=Math.max(16,Math.min(42,(viewport.clientWidth-304*z)/2))-pos.x*z
  y=Math.max(16,Math.min(50,(viewport.clientHeight-222*z)/2))-pos.y*z
  transform()
}
function zoom(value,cx=viewport.clientWidth/2,cy=viewport.clientHeight/2){
  const next=Math.max(.35,Math.min(1.6,Math.round(value*100)/100))
  x=cx-(cx-x)*next/z;y=cy-(cy-y)*next/z;z=next;transform()
}
function draw(){
  world.replaceChildren()
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('class','wires')
  world.append(svg)
  for(const n of nodes.values()){
    const {s,t,i,pos,prev}=n
    if(prev){
      const path=document.createElementNS(svg.namespaceURI,'path')
      const a=prev.pos.x+304,b=prev.pos.y+111,c=pos.x,d=pos.y+111
      path.setAttribute('d','M'+a+' '+b+' C'+(a+25)+' '+b+' '+(c-25)+' '+d+' '+c+' '+d)
      svg.append(path)
    }
    const card=n.card=el('button','card')
    card.style.left=pos.x+'px';card.style.top=pos.y+'px'
    const top=el('div','meta'),info=el('div','info')
    top.append(el('b','','第 '+(i+1)+' 轮'),el('span','name',s.title),el('time','',date(t.time)))
    info.append(tag(t))
    for(const [key,title] of [['files','文件'],['commands','命令'],['tools','工具']]){
      if(t.stats[key])info.append(el('span','',t.stats[key]+' '+title))
    }
    const excerpt=body(t).slice(0,600).replace(/!\[[^\]]*\]\([^)]*\)/g,'［图片］')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*#\x60]+/g,'').replace(/\s+/g,' ')
    card.append(top,el('strong','',t.question.slice(0,160)),el('div','excerpt',excerpt),info)
    card.onclick=()=>select(n,true,false)
    world.append(card)
  }
  if(!nodes.size) world.append(el('p','','当前项目暂无可显示的轮次'))
}
function list(){
  const word=norm(input.value),rows=$('list')
  rows.replaceChildren()
  const projects=new Set(sessions.map(s=>s.project))
  let count=0
  for(const s of sessions){
    const add=(t,label,end)=>{
      const row=el('button','row')
      row.classList.toggle('selected',word?current?.t===t:current?.s===s)
      row.append(icon(word?'search':'chat'),el('span','',projects.size>1?s.group+' · '+label:label),el('em','',end))
      row.title=label
      row.disabled=!t
      row.onclick=()=>{
        if(narrow())document.body.classList.add('collapsed')
        select(nodes.get(t.key),true,true)
      }
      rows.append(row);count++
    }
    if(!word) add(s.turns[0],s.title,s.error?'未读取':s.turns.length)
    else s.turns.forEach((t,i)=>{
      const hit=[t.question,t.answer,t.progress,s.title].find(v=>v&&norm(v).includes(word))
      if(!hit)return
      const at=norm(hit).indexOf(word),text=hit.replace(/\s+/g,' ').trim()
      add(t,(at>6?'…':'')+text.slice(Math.max(0,at-6),at+90),'第 '+(i+1)+' 轮')
    })
  }
  $('project').textContent=word?'搜索结果 · '+count:(projects.size>1?projects.size+' 个项目':sessions[0]?.group||'项目')+' · '+sessions.length+' 个会话'
  if(!count)rows.append(el('p','label',word?'没有找到匹配的问答':'暂无会话'))
}
function detail(n){
  const {s,i,t}=n
  article.hidden=false
  $('counter').textContent='第 '+(i+1)+' 轮 / 共 '+s.turns.length+' 轮'
  $('prev').disabled=!i;$('next').disabled=i===s.turns.length-1
  const answer=el('div','md'),reader=$('reader'),label=el('div','label')
  label.append(tag(t),el('span','',t.progress?'执行进度':'Codex'),el('time','',date(t.time)))
  answer.innerHTML=md.render(body(t))
  reader.replaceChildren(el('div','question',t.question),label,answer)
  reader.scrollTop=0
  const word=input.value.trim().toLowerCase()
  if(word){
    const walk=document.createTreeWalker(reader,NodeFilter.SHOW_TEXT)
    while(walk.nextNode()){
      const node=walk.currentNode,at=node.data.toLowerCase().indexOf(word)
      if(at<0)continue
      const mark=el('mark','',node.data.slice(at,at+word.length))
      node.replaceWith(node.data.slice(0,at),mark,node.data.slice(at+word.length))
      reader.scrollTop=Math.max(0,mark.getBoundingClientRect().top-reader.getBoundingClientRect().top-100)
      break
    }
  }
}
function select(n,open=true,center=true){
  if(!n)return
  current?.card.classList.remove('picked')
  current=n;n.card.classList.add('picked')
  if(open)detail(n)
  list()
  const b=n.card.getBoundingClientRect(),v=viewport.getBoundingClientRect()
  if(center||b.right>v.right||b.left<v.left||b.bottom>v.bottom||b.top<v.top)locate()
}
input.oninput=list
input.onkeydown=e=>{if(e.key==='Enter')$('list').querySelector('button:not(:disabled)')?.click()}
$('menu').onclick=()=>{document.body.classList.toggle('collapsed');locate()}
$('close').onclick=()=>{article.hidden=true;locate()}
$('locate').onclick=locate
$('plus').onclick=()=>zoom(z+.1)
$('minus').onclick=()=>zoom(z-.1)
$('zoom').onclick=()=>{z=1;locate()}
for(const [id,step] of [['prev',-1],['next',1]]){
  $(id).onclick=()=>select(nodes.get(current.s.turns[current.i+step]?.key))
}
window.onresize=locate
window.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();document.body.classList.remove('collapsed');input.select();input.focus()
  }else if(e.key==='Escape'){
    if(input.value){input.value='';list()}else $('close').click()
    if(narrow())document.body.classList.add('collapsed')
  }else if(e.target!==input&&current){
    if(e.key==='ArrowLeft')$('prev').click()
    if(e.key==='ArrowRight')$('next').click()
  }
}
viewport.onpointerdown=e=>{
  if(e.button!==0)return
  drag={cx:e.clientX,cy:e.clientY,x,y}
}
viewport.onpointermove=e=>{
  if(!drag||!e.buttons)return
  const dx=e.clientX-drag.cx,dy=e.clientY-drag.cy
  if(Math.abs(dx)+Math.abs(dy)>5){
    viewport.setPointerCapture(e.pointerId);viewport.classList.add('drag')
    x=drag.x+dx;y=drag.y+dy;transform()
  }
}
viewport.onpointerup=viewport.onpointercancel=()=>{drag=null;viewport.classList.remove('drag')}
viewport.addEventListener('wheel',e=>{
  e.preventDefault()
  if(e.ctrlKey||e.metaKey){
    const b=viewport.getBoundingClientRect()
    zoom(z-Math.sign(e.deltaY)*.1,e.clientX-b.left,e.clientY-b.top)
  }else{
    x-=e.shiftKey?e.deltaY:e.deltaX;y-=e.shiftKey?0:e.deltaY;transform()
  }
},{passive:false})
async function api(path,extra={}){
  const r=await fetch('/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,...extra},
    credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(45000)})
  const result=await r.json()
  if(!r.ok) throw Error(result.error||'未能核对地图')
  return result
}
function lock(e){
  locked=true
  $('cover').hidden=false
  $('cover').textContent=(e.message.includes('授权')?e.message:'连接已断开或访问已过期。')+' 请通过 Codex 重新打开地图。'
  sessions=[];nodes.clear();current=null;input.value=''
  for(const id of ['list','world','reader','project','totals','counter'])$(id).replaceChildren()
}
async function load(){
  if(busy||locked)return
  busy=true;$('refresh').disabled=true
  try{
    const initial=!current,old=current?.t.key,open=!article.hidden
    const data=await api('data')
    if(locked)return
    sessions=data.sessions
    nodes=MapGraph.layout(sessions,new Map(),352,268)
    current=null
    $('totals').textContent=sessions.length+' 个会话 · '+nodes.size+' 轮'
    const failed=sessions.filter(s=>s.error).length
    $('state').textContent=failed?failed+' 个会话未读取':'本机只读 · 已同步'
    article.hidden=true
    draw();list()
    select(nodes.get(old)||nodes.get(data.selected),initial?!narrow():open)
    if(initial){
      $('cover').hidden=!document.hidden
      await new Promise(r=>requestAnimationFrame(r))
      if(document.hidden)await api('check')
      await api('ready',{'X-Selected':current?.t.key||'empty'})
    }
    if(!locked)$('cover').hidden=!document.hidden
  }catch(e){lock(e)}finally{busy=false;$('refresh').disabled=false}
}
let checking
function verify(){
  if(locked||busy||document.hidden)return
  checking??=api('check').then(()=>{if(!locked)$('cover').hidden=true}).catch(lock).finally(()=>{checking=null})
  return checking
}
$('refresh').onclick=load
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)$('cover').hidden=false
  else verify()
})
window.addEventListener('pagehide',()=>{$('cover').hidden=false})
window.addEventListener('pageshow',e=>{if(e.persisted)verify()})
setInterval(verify,30000)
void load()
