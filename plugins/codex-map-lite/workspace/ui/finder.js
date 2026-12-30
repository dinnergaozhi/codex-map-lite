'use strict'
const searchCache=new WeakMap()
const pageSize=40
let matches=[],hitIndex=0,queryWord='',queryVersion=0,pendingSearch
const excerpt=(text,at,size,length)=>{
  const start=Math.max(0,at-size)
  const end=at+length+size*2
  return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'')
}
function findField(t,field,word){
  const cache=searchCache.get(t)||{}
  searchCache.set(t,cache)
  for(const [kind,text] of [['标题',view.titles?.[t.key]],['提问',t.question],['回答',localReply(t)],['备注',view.notes[t.key]]]){
    if(!text || (field && kind!==field)) continue
    const normalized=kind==='标题'||kind==='备注'?text.toLowerCase():(cache[kind]??=text.toLowerCase())
    const at=normalized.indexOf(word)
    if(at>=0) return {kind,text,at}
  }
}
async function search(){
  clearTimeout(pendingSearch)
  const version=++queryVersion
  const word=$('query').value.trim().toLowerCase()
  matches=[]
  $('results').replaceChildren()
  $('openHit').disabled=$('earlier').disabled=$('later').disabled=true
  const field=$('field').selectedIndex?$('field').value:''
  const range=$('scope').selectedIndex
  const found=[]
  let tick=performance.now()
  for(const s of sessions){
    if(range===1 && s.project!==current?.project || range===2 && s!==current) continue
    const before=found.length
    if(word && field!=='会话'){
      for(let i=0;i<s.turns.length;i++){
        if(performance.now()-tick>10){
          await new Promise(resolve=>setTimeout(resolve,0))
          if(version!==queryVersion) return
          tick=performance.now()
        }
        const hit=findField(s.turns[i],field,word)
        if(hit) found.push({s,i,...hit})
      }
    }
    if(found.length===before && (!word || ((!field || field==='会话') &&
      [s.group,s.title].some(text=>text.toLowerCase().includes(word))))) found.push({s,i:0,kind:'会话'})
  }
  if(!word) found.sort((a,b)=>b.s.updated-a.s.updated)
  matches=found
  queryWord=word
  $('hits').textContent=(word?matches.length+' 个结果':'最近会话')+
    (loadingTotal?' · 正在加载 '+sessions.length+' / '+loadingTotal:'')
  selectHit(0,true)
  return true
}
function selectHit(at,redraw=false){
  const offset=Math.floor(at/pageSize)*pageSize
  const list=$('results')
  if(redraw || Math.floor(hitIndex/pageSize)*pageSize!==offset){
    const rows=matches.slice(offset,offset+pageSize).map(({s,i,kind,text,at},j)=>{
      const item=el('button','result')
      item.append(el('small','',s.group+'  /  '+(text?'第 '+(i+1)+' 轮 · ':'')+kind),el('strong','',s.title))
      if(text) item.append(el('span','',excerpt(text,at,22,queryWord.length).replace(/\s+/g,' ')))
      markMatches(item,queryWord)
      item.onmousemove=()=>{if(hitIndex!==offset+j) selectHit(offset+j)}
      item.onfocus=()=>selectHit(offset+j)
      item.onclick=()=>openHit(offset+j)
      return item
    })
    list.replaceChildren(...rows)
    list.scrollTop=0
    $('pages').textContent=matches.length?1+offset/pageSize+' / '+Math.ceil(matches.length/pageSize):'—'
    $('earlier').disabled=!offset
    $('later').disabled=offset+pageSize>=matches.length
    $('openHit').disabled=!matches.length
  }
  hitIndex=at
  list.querySelector('.current')?.classList.remove('current')
  const item=list.children[at-offset]
  item?.classList.add('current')
  const peek=$('peek')
  peek.replaceChildren()
  const hit=matches[at]
  if(!hit){
    peek.append(noteText(loadingTotal?'正在读取更多会话…':'未找到结果。请更换关键词或扩大搜索范围。'))
    return
  }
  const {s,i,kind}=hit,t=s.turns[i]
  peek.append(el('small','',s.group+'  /  '+s.title),el('h3','',t?'第 '+(i+1)+' 轮 · '+date(t.time):'暂无问答'))
  if(!t) return
  for(const [label,str] of [['标题',view.titles?.[t.key]],['提问',t.question],['回答',localReply(t)],['备注',view.notes[t.key]]]){
    if(!str) continue
    const text=excerpt(str,label===kind?hit.at:0,135,queryWord.length).replace(/\n\s*\n/g,"\n")
    const p=el('p',label===kind?'matched':'',text)
    peek.append(el('b','',label==='回答' && t.progress?'执行进度':label),p)
    markMatches(p,queryWord)
  }
  peek.scrollTop=0
  const match=peek.querySelector('.matched mark')
  if(match && match.getBoundingClientRect().bottom>peek.getBoundingClientRect().bottom-20){
    peek.scrollTop=match.getBoundingClientRect().top-peek.getBoundingClientRect().top-peek.clientHeight/2
  }
}
function openHit(at){
  const hit=matches[at]
  if(!hit) return
  const {s,i,kind}=hit
  $('finder').close()
  group=sessions.filter(entry=>entry.project===s.project)
  $('projects').value=s.project
  choose(s,i,!!s.turns.length,kind==='会话'?'':{word:queryWord,kind})
}
function showMatch(t,question,answer){
  const {word,kind}=keyword
  if(kind==='备注'){
    showTab(kind)
    const memo=$('memo'),at=memo.value.toLowerCase().indexOf(word)
    if(at>=0){
      memo.focus()
      memo.setSelectionRange(at,at+word.length)
    }
    return
  }
  const target=kind==='回答'?answer:question
  if(kind!=='标题') markMatches(target,word)
  let mark=target.querySelector('mark')
  // A raw Markdown match may disappear when formatting is rendered.
  if(!mark){
    const str=kind==='标题'?view.titles?.[t.key]:localReply(t)
    const at=str?.toLowerCase().indexOf(word)
    if(!(at>=0)) return
    const source=el('p','rawHit',(kind==='标题'?'标题 · ':'原文 · ')+excerpt(str,at,85,word.length))
    target.before(source)
    markMatches(source,word)
    mark=source.querySelector('mark')
  }
  mark?.scrollIntoView({block:'center'})
}
$('search').onclick=()=>{
  $('finder').showModal()
  $('query').focus()
  $('query').select()
  search()
}
$('finder').onclose=()=>{clearTimeout(pendingSearch);queryVersion++}
$('scope').onchange=$('field').onchange=search
$('earlier').onclick=()=>selectHit(Math.max(0,hitIndex-pageSize))
$('later').onclick=()=>selectHit(Math.min(matches.length-1,hitIndex+pageSize))
$('openHit').onclick=()=>openHit(hitIndex)
$('query').oninput=()=>{
  clearTimeout(pendingSearch)
  queryVersion++
  matches=[]
  $('results').replaceChildren()
  $('peek').replaceChildren()
  $('openHit').disabled=$('earlier').disabled=$('later').disabled=true
  $('hits').textContent='搜索中…'
  pendingSearch=setTimeout(search,90)
}
$('query').onkeydown=async e=>{
  if(e.isComposing || !['Enter','ArrowUp','ArrowDown'].includes(e.key)) return
  e.preventDefault()
  const target=$('query').value.match(/codex-map:\/\/turn\/([\da-f-]+)\/([\da-f-]+)/i)
  if(target && e.key==='Enter'){
    $('finder').close()
    const key=target[1]+':'+target[2]
    if(loadingTotal && !lookup(key)){
      pendingTurn=key
      return toast('加载完成后将自动定位')
    }
    return goTo(key)
  }
  if(!matches.length && !await search()) return
  if(!matches.length || !$('finder').open) return
  if(e.key==='Enter') return openHit(hitIndex)
  selectHit((hitIndex+(e.key==='ArrowUp'?-1:1)+matches.length)%matches.length)
  $('results').querySelector('.current')?.scrollIntoView({block:'nearest'})
}
