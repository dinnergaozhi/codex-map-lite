'use strict'
;(()=>{
  const grip=document.getElementById('detailGrip')
  const panel=document.getElementById('detail')
  const area=panel.parentElement
  const min=280
  const maximum=()=>Math.max(min, Math.min(900,area.clientWidth-320))
  const resize=width=>{
    const size=Math.round(Math.min(maximum(),Math.max(min,width)))
    panel.style.setProperty('--pane-size',size+'px')
  }
  const reset=()=>panel.style.removeProperty('--pane-size')
  grip.setAttribute('aria-valuemin',min)
  const observer=new ResizeObserver(()=>{
    if(!grip.offsetWidth) return
    grip.setAttribute('aria-valuemax',maximum())
    grip.setAttribute('aria-valuenow',panel.offsetWidth)
  })
  observer.observe(panel)
  observer.observe(area)

  let drag
  grip.onpointerdown=e=>{
    if(e.button!==0 || !e.isPrimary || drag) return
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,width:panel.getBoundingClientRect().width}
    grip.classList.add('dragging')
  }
  grip.onpointermove=e=>{
    if(e.pointerId===drag?.id) resize(drag.width+drag.x-e.clientX)
  }
  grip.onlostpointercapture=e=>{
    if(e.pointerId!==drag?.id) return
    drag=null
    grip.classList.remove('dragging')
  }
  grip.ondblclick=reset
  grip.onkeydown=e=>{
    const step=e.shiftKey?40:10
    if(e.key==='ArrowLeft') resize(panel.offsetWidth+step)
    else if(e.key==='ArrowRight') resize(panel.offsetWidth-step)
    else if(e.key==='Enter') reset()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
})()
