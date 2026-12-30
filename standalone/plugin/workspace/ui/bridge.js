'use strict'
// Provide the desktop renderer's API inside the local, installed Windows plugin.
;(() => {
  const token = location.hash.slice(1)
  history.replaceState(null, '', '/')
  let generation, transitioning=false, locked = false, title, matched = false, initial = true
  const unavailable = async () => { throw Error('Lite 暂不支持此操作。') }
  const hide = () => window.chrome?.webview?.postMessage('chat')
  // Keep the sidebar and its React icon portals bounded even for 10k sessions.
  let disposeList
  window.mapSidebar=(rows,selected)=>{
    disposeList?.()
    disposeList=null
    if(rows.length<160)return false
    const list=$('threads'),height=40
    $('total').textContent='会话 · '+rows.length
    const at=rows.indexOf(selected)
    const offset=at*height
    const scroll=offset<list.scrollTop||offset+height>list.scrollTop+list.clientHeight
      ?Math.max(0,offset-2*height):list.scrollTop
    let first=-1,last=-1
    const spacer=size=>{
      const div=document.createElement('div')
      div.style.height=size+'px'
      div.setAttribute('aria-hidden','true')
      return div
    }
    function render(top){
      const start=Math.max(0,Math.floor(top/height)-10)
      const end=Math.min(rows.length,Math.ceil((top+list.clientHeight)/height)+10)
      if(start===first&&end===last)return
      first=start
      last=end
      const fragment=document.createDocumentFragment()
      fragment.append(spacer(start*height))
      for(let i=start;i<end;i++){
        const s=rows[i],button=el('button',s===selected?'current':'')
        button.dataset.row=i
        button.title=s.title+'\n'+s.dir+' · '+date(s.updated)
        button.setAttribute('aria-label',s.title+'，第 '+(i+1)+' 个，共 '+rows.length+' 个会话')
        button.append(s.parent?actionIcon('branch'):el('i'),el('span','',s.title),el('small','',s.error?'!':s.turns.length))
        if(s.parent){
          button.classList.add('child')
          button.style.paddingLeft=(8+Math.min(s.depth,5)*13)+'px'
        }
        button.onclick=()=>choose(s)
        fragment.append(button)
      }
      fragment.append(spacer((rows.length-end)*height))
      list.replaceChildren(fragment)
    }
    const update=()=>render(list.scrollTop)
    const keys=e=>{
      if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)||!e.target.dataset.row)return
      e.preventDefault()
      e.stopPropagation()
      const i=Number(e.target.dataset.row)
      const to=e.key==='Home'?0:e.key==='End'?rows.length-1:Math.min(rows.length-1,Math.max(0,i+(e.key==='ArrowUp'?-1:1)))
      if(to*height<list.scrollTop)list.scrollTop=to*height
      if((to+1)*height>list.scrollTop+list.clientHeight)list.scrollTop=(to+1)*height-list.clientHeight
      update()
      list.querySelector('[data-row="'+to+'"]')?.focus({preventScroll:true})
    }
    const observer=new ResizeObserver(update)
    observer.observe(list)
    list.addEventListener('scroll',update)
    list.addEventListener('keydown',keys)
    disposeList=()=>{
      observer.disconnect()
      list.removeEventListener('scroll',update)
      list.removeEventListener('keydown',keys)
    }
    render(scroll)
    list.scrollTop=scroll
    return true
  }
  function lock() {
    if(locked||transitioning)return
    if(!document.body){addEventListener('DOMContentLoaded',lock,{once:true});return}
    disposeList?.()
    disposeList=null
    locked = true
    document.body.style.visibility=''
    const box = document.createElement('p')
    box.textContent = '无法核验地图权限。请切回对话，核对授权后重新打开切换框。'
    document.body.replaceChildren(box)
    window.chrome?.webview?.postMessage('locked')
  }
  async function request(name, body) {
    if (locked) throw Error('地图已锁定')
    try {
      const r = await fetch('/'+name, {method:'POST', credentials:'omit', cache:'no-store',
        headers:{Authorization:'Bearer '+token,'X-Generation':String(generation)},body:JSON.stringify(body),signal:AbortSignal.timeout(name==='rest'?600000:45000)})
      if(r.status===409&&transitioning)return {}
      if (!r.ok) throw Error('无法核验本机地图')
      const data=await r.json()
      if(locked) throw Error('地图已锁定')
      return data
    } catch(e) {if(['configure','clear','revoke'].includes(name))transitioning=false;lock();throw e}
  }
  function follow() {
    if (!hydrated || locked || draft || document.querySelector('dialog[open]')) return
    if(!current){document.documentElement.dataset.ready='true';return}
    const matches = sessions.filter(s=>s.title===title)
    const found = matches.length===1 && matches[0].turns.length
    if(initial&&view?.camera&&current.turns[index]?.key===view.camera.key){
      matched=true
    }else if (found && !matched) {
      matched=true
      const s=matches[0]
      if(current.project!==s.project) openProject(s)
      choose(s,s.turns.length-1,true)
    } else if(initial && current.turns.length){
      inspect()
      locate(true)
    }
    initial=false
    $('hide').title='返回 Codex 对话'
    document.documentElement.dataset.ready='true'
  }
  window.mapThread = encoded => {
    const next = new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
    if(title===next)return
    title=next
    matched=false
    if(document.readyState==='complete') follow()
  }
  let queued,writing,last,failed=''
  const serialize=({stars={},notes={},links=[],positions=[],folded=[],paused=false,camera})=>
    JSON.stringify({stars,notes,links,positions,folded,paused,camera})
  let jumping=false
  window.mapJump=async key=>{
    if(!window.chrome?.webview||jumping||draft||locked||transitioning)return
    jumping=true
    try{
      await flush()
      const {target}=await request('jump',key)
      if(!target||locked||document.hidden||current?.turns[index]?.key!==key){
        if(!locked)toast('此卡片没有可定位的原始提问。')
        return
      }
      window.chrome.webview.postMessage(target)
    }catch{if(!locked)toast('未能返回对话，请检查保存状态。')}
    finally{jumping=false}
  }
  async function drain(){
    while(queued&&!locked){
      const value=queued
      queued=null
      const result=await request('save',JSON.parse(value))
      failed=result.error||''
      if(failed){toast(failed,0);last=null;return}
      last=value
    }
  }
  function save(value){
    if(transitioning||locked)return true
    const next=serialize(value)
    if(!writing&&next===last)return true
    queued=next
    if(!writing){
      document.documentElement.dataset.saved='pending'
      writing=drain().catch(()=>{failed='保存失败'}).finally(()=>{
        writing=null
        document.documentElement.dataset.saved=failed?'error':'true'
      })
    }
    return true
  }
  async function flush(){
    if(locked||transitioning)return
    saveNow()
    while(writing)await writing
    if(failed)throw Error(failed)
  }
  window.flushMap=flush
  async function update(name,input){
    if(name!=='clear')await flush()
    transitioning=true
    try{
      const result=await request(name,input)
      if(!result.reload)throw Error(result.error||'保存失败，请重试。')
      // Drop all old search results, detail panes and graph state on a scope change.
      document.body.style.visibility='hidden'
      history.replaceState(null,'','/#'+token)
      location.reload()
    }catch(e){transitioning=false;throw e}
  }
  let firstSlice,firstRead
  const noop=()=>{}
  // Overlap the authenticated first request with the static renderer downloads.
  // Never reuse a previous page's credentials or authorization result.
  const startup=request('start').then(result=>{
    generation=result.generation
    if(result.settings&&!result.damaged&&!document.hidden){
      firstRead=request('initial')
      firstRead.catch(noop)
    }
    return result
  })
  startup.catch(noop)
  window.codexMap={
    start:async()=>{
      const result=await startup
      if(!document.hidden&&$('shield').open)$('shield').close()
      return result
    },
    catalog:()=>request('catalog'),update,save,
    onInitial:fn=>{firstSlice=fn},
    loaded:()=>request('loaded'),
    load:async auto=>{
      const pending=firstRead
      firstRead=null
      let data=await (pending||request(auto?'sync':!view&&firstSlice?'initial':'data'))
      if(data.total){
        last=serialize(data.view||{})
        firstSlice(data)
        await initialReady
        document.documentElement.dataset.ready='true'
        toast('已显示 '+data.sessions.length+' 个会话，正在同步其余历史…',0)
        data=await request('rest')
        data.hasInitial=true
      }
      setTimeout(follow,0)
      if(auto&&data.order===null&&!data.delta?.length){
        if(!syncPending){syncStatus();return {unchanged:true}}
        data.order=rawSessions.map(s=>s.id)
      }
      if(!view)last=serialize(data.view||{})
      return data
    },
    onGoTo:noop,onBranch:noop,onProgress:noop,shield:noop,
    hide,quit:hide,activity:key=>request('activity',[[key]]),compare:(a,b)=>request('compare',[a,b]),
    notes:async()=>[],protocol:async()=>false,writeNote:unavailable,feedback:unavailable,
    generate:unavailable,preview:unavailable,branch:unavailable,file:unavailable,
    plugin:unavailable,folder:unavailable
  }
  addEventListener('DOMContentLoaded',()=>{
    new MutationObserver(()=>{
      if(locked)return
      for(const button of $('activity').querySelectorAll('button')){
        if(['查看关联笔记','打开本地文件'].includes(button.textContent))button.hidden=true
      }
    }).observe($('activity'),{childList:true,subtree:true})
    const check=async()=>{
      if(locked||transitioning||document.hidden||generation===undefined)return
      try {await request('check');if(!document.hidden&&!locked)$('shield').close()}catch{}
    }
    document.addEventListener('visibilitychange',()=>{
      if(locked||transitioning)return
      if(document.hidden){void flush().catch(noop);if(!$('shield').open)$('shield').showModal()}
      else void check()
    })
    // A native show request must wait for revalidation, including repeated opens.
    window.confirmMap = async encoded => {
      if(locked || document.hidden || !document.documentElement.dataset.ready)return false
      if(!encoded)await check()
      else {
        const target=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))))
        const {allowed}=await request('locate',{revision:target.revision})
        if(!allowed||locked||document.hidden||draft)return false
        const find=()=>sessions.find(s=>s.id===target.session && s.turns.some(t=>t.id===target.id))
        if(!find()&&loadingTotal){
          for(let i=0;i<120&&loadingTotal&&!locked;i++)await new Promise(resolve=>setTimeout(resolve,50))
        }else if(!find()&&!$('refresh').disabled)await refresh()
        const s=find()
        if(!s||locked||document.hidden||document.querySelector('dialog[open]')){
          toast('未能定位目标轮次，请检查项目、权限或关闭当前对话框后重试。')
          return false
        }
        matched=true
        if(current?.project!==s.project)openProject(s)
        choose(s,s.turns.findIndex(t=>t.id===target.id),true)
        return current.id===target.session&&current.turns[index].id===target.id
      }
      return !locked && !document.hidden
    }
    document.addEventListener('focusout',e=>{if(e.target.id==='memo'&&!transitioning)saveNow()})
    setInterval(check,30000)
  })
})()
