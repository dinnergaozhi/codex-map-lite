'use strict'
// Locations use stable turn IDs. No history is written to disk.
const past=[],future=[]
let restoring=false,extent,miniView,miniDrag
function snapshot(){
  const key=current?.turns[index]?.key
  if(!key) return
  const pos=byTurn.get(current.turns[index])?.pos
  return {key,focusId,detail:!$('detail').hidden,reading,x,y,z,px:pos?.x,py:pos?.y}
}
function historyButtons(){
  $('back').disabled=!past.length
  $('forward').disabled=!future.length
}
function remember(s,i,force=false){
  if(restoring) return
  const here=snapshot()
  if(!here || (!force && here.key===s?.turns[i]?.key)) return
  past.push(here)
  if(past.length>100) past.shift()
  future.length=0
  historyButtons()
}
function navigate(dir){
  const from=dir<0?past:future,to=dir<0?future:past
  while(from.length){
    const state=from.pop()
    const target=lookup(state.key)
    if(!target) continue
    const here=snapshot()
    if(here) to.push(here)
    restoring=true
    try{
      const {s,i,t}=target
      group=sessions.filter(entry=>entry.project===s.project)
      $('projects').value=s.project
      focused=!!state.focusId
      choose(s,i,state.detail)
      if(focused && state.focusId!==focusId && group.some(entry=>entry.id===state.focusId)){
        focusId=state.focusId
        draw()
        if(!byTurn.has(t)){focusId=s.id;draw()}
      }
      const pos=byTurn.get(t)?.pos
      if(pos && state.px!=null){
        z=state.z
        x=state.x+(state.px-pos.x)*z
        y=state.y+(state.py-pos.y)*z
        paint()
      }
      if(state.reading) setReading(true)
    }finally{restoring=false}
    break
  }
  historyButtons()
}
$('back').onclick=()=>navigate(-1)
$('forward').onclick=()=>navigate(1)
function measureMap(){
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const {pos} of nodes){
    left=Math.min(left,pos.x)
    right=Math.max(right,pos.x+W)
    top=Math.min(top,pos.y)
    bottom=Math.max(bottom,pos.y+H)
  }
  extent=nodes.length?{left,top,width:right-left,height:bottom-top}:null
}
function context(canvas){
  const ratio=devicePixelRatio
  const w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio)
  if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h}
  const ctx=canvas.getContext('2d')
  ctx.setTransform(ratio,0,0,ratio,0,0)
  ctx.clearRect(0,0,w,h)
  return ctx
}
function drawBlocks(canvas,scale,dx,dy,small){
  const ctx=context(canvas)
  const w=Math.max(1.5,W*scale),h=Math.max(1.5,H*scale)
  const width=canvas.clientWidth,height=canvas.clientHeight
  const selected=byTurn.get(current?.turns[index])
  const px=n=>dx+n.pos.x*scale,py=n=>dy+n.pos.y*scale
  const thin=!small && extent?.height===H && h<28
  if(!small){
    ctx.beginPath()
    for(const n of nodes){
      if(!n.prev) continue
      const a=px(n.prev)+w,b=px(n),mid=(a+b)/2
      const start=py(n.prev)+h/2,end=py(n)+h/2
      ctx.moveTo(a,start)
      ctx.bezierCurveTo(mid,start,mid,end,b,end)
    }
    ctx.strokeStyle='#96abc6'
    ctx.stroke()
  }
  for(const n of nodes){
    const a=px(n),b=py(n)
    if(a+w<0 || b+h<0 || a>width || b>height) continue
    ctx.fillStyle=n.session===current?'#81aafa':n.session.parent?'#b4a1e5':'#bccce0'
    if(thin){
      ctx.fillRect(a,b+h/2-14,Math.max(1,w-.4),28)
      const stride=Math.max(1,Math.ceil(55/(DX*scale)))
      if(!(n.i%stride)){
        ctx.fillStyle='#536480'
        ctx.font='12px Segoe UI'
        ctx.fillText('#'+(n.i+1),a,b+h/2+34)
      }
    }else ctx.fillRect(a,b,w,h)
    if(!small && w>32){
      ctx.fillStyle='#203859'
      ctx.font='600 12px Segoe UI'
      ctx.fillText('#'+(n.i+1),a+5,b+17,w-10)
      if(view.stars[n.t.key]) {ctx.fillStyle='#dc8615';ctx.fillRect(a+4,b+h-7,w-8,3)}
    }
  }
  if(selected){
    ctx.strokeStyle='#1552cc'
    ctx.lineWidth=2
    const y0=py(selected)+(thin?h/2-14:0)
    ctx.strokeRect(px(selected)-1,y0-1,w+2,thin?30:h+2)
    if(thin){
      ctx.font='600 14px Segoe UI, Microsoft YaHei'
      ctx.fillStyle='#174ea5'
      const label='第 '+(selected.i+1)+' 轮 · '+nodeTitle(selected.t).slice(0,20)
      ctx.fillText(label,Math.max(10,Math.min(px(selected),width-ctx.measureText(label).width-12)),y0-18,width-20)
    }
  }
  return ctx
}
function drawNavigator(level){
  const overview=$('overview'),mini=$('mini')
  overview.hidden=level!=='overview'
  if(!overview.hidden) drawBlocks(overview,z,x,y,false)
  $('navigator').hidden=!extent || $('miniToggle').getAttribute('aria-pressed')!=='true'
  if($('navigator').hidden) return
  const info=$('zoom').textContent+' · '+(level==='overview'?'全图':level==='summary'?'摘要':'正文')+' · '+nodes.length+' 轮'
  if($('mapInfo').textContent!==info) $('mapInfo').textContent=info
  const scale=Math.min((mini.clientWidth-20)/extent.width,(mini.clientHeight-20)/extent.height)
  const dx=(mini.clientWidth-extent.width*scale)/2-extent.left*scale
  const dy=(mini.clientHeight-extent.height*scale)/2-extent.top*scale
  miniView={scale,dx,dy}
  const ctx=drawBlocks(mini,scale,dx,dy,true)
  const w=Math.max(5,vp.clientWidth*scale/z),h=Math.max(5,vp.clientHeight*scale/z)
  const a=dx+(vp.clientWidth/2-x)*scale/z-w/2,b=dy+(vp.clientHeight/2-y)*scale/z-h/2
  ctx.fillStyle='#2565db24'
  ctx.strokeStyle='#2461d8'
  ctx.lineWidth=1.5
  ctx.fillRect(a,b,w,h)
  ctx.strokeRect(a,b,w,h)
}
function overviewHit(e){
  if($('overview').hidden) return
  const box=vp.getBoundingClientRect()
  const a=(e.clientX-box.left-x)/z,b=(e.clientY-box.top-y)/z
  const pad=extent?.height===H?Math.max(0,14/z-H/2):0
  return nodes.findLast(({pos})=>a>=pos.x && a<=pos.x+W && b>=pos.y-pad && b<=pos.y+H+pad)
}
function slideMini(e){
  if(e.pointerId!==miniDrag || !miniView || !extent) return
  const box=$('mini').getBoundingClientRect()
  const {scale,dx,dy}=miniView
  const clamp=(a,min,size)=>Math.max(min,Math.min(min+size,a))
  x=vp.clientWidth/2-clamp((e.clientX-box.left-dx)/scale,extent.left,extent.width)*z
  y=vp.clientHeight/2-clamp((e.clientY-box.top-dy)/scale,extent.top,extent.height)*z
  paint()
}
$('mini').onpointerdown=e=>{
  if(e.button) return
  miniDrag=e.pointerId
  $('mini').setPointerCapture(miniDrag)
  slideMini(e)
}
$('mini').onpointermove=slideMini
$('mini').onlostpointercapture=()=>{miniDrag=null}
$('miniToggle').onclick=$('miniClose').onclick=()=>{
  const toggle=$('miniToggle')
  toggle.setAttribute('aria-pressed',toggle.getAttribute('aria-pressed')!=='true')
  queueWindow()
}
