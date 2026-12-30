'use strict'
let firstPick,compareVersion=0
function contextMenu(e,t) {
  e.preventDefault()
  const menu=$('context')
  const left=lookup(firstPick||'')
  menu.replaceChildren(
    btn('查看执行记录',()=>{goTo(t.key);showTab('命令')}),
    btn('设为对比 A',()=>{firstPick=t.key;toast('已选 A，右键另一张卡片进行对比')}),
    btn(left?'与 A 对比':'选择对比轮次',()=>compareDialog(left?.t||t,left?t:null)),
    el('hr'),btn('AI 生成节点标题',()=>titleDialog(t)),
    btn('保存到知识库',()=>notebook(t)),
    btn('提取技术决策',()=>notebook(t,'decision')),
    btn('提取踩坑经验',()=>notebook(t,'lesson')),
    btn('查看关联笔记',()=>notebook(t,'related')))
  menu.hidden=false
  menu.style.left=Math.min(e.clientX,innerWidth-menu.offsetWidth-10)+'px'
  menu.style.top=Math.min(e.clientY,innerHeight-menu.offsetHeight-10)+'px'
}
document.addEventListener('click',()=>{$('context').hidden=true})
document.addEventListener('keydown',e=>{
  if(!$('context').hidden){$('context').hidden=true;if(e.key==='Escape') e.stopImmediatePropagation()}
},true)
window.addEventListener('blur',()=>{$('context').hidden=true})
$('compareMode').onclick=()=>{
  const a=lookup(firstPick||'')?.t,b=current?.turns[index]
  if(b) compareDialog(a||b,a&&a!==b?b:null)
}
function compareDialog(a,b) {
  const s=lookup(a.key).s
  const pool=sessions.filter(v=>v.project===s.project||v.id===lookup(b?.key||'')?.s.id)
  const all=pool.flatMap(v=>v.turns)
  b??=pool.find(v=>v.origin===a.key)?.turns[0]||all[all.indexOf(a)+1]||all.find(t=>t!==a)
  if(!b) return toast('请先在工作区中选择两个轮次。')
  const pair=$('pair')
  pair.replaceChildren()
  const inputs=[a,b].map((t,j)=>{
    const col=el('div','pairCol')
    const input=el('select')
    for(const v of pool){
      const group=el('optgroup')
      group.label=v.title
      v.turns.forEach((r,i)=>group.append(new Option((i+1)+' · '+nodeTitle(r).slice(0,100),r.key)))
      input.append(group)
    }
    input.value=t.key
    input.onchange=render
    col.append(el('b','',j?'B':'A'),input)
    pair.append(col)
    return input
  })
  function chain(key) {
    const rows=[]
    let item=lookup(key)
    while(item && rows.length<=500) {
      rows.unshift(item.t)
      item=item.i?{...item,i:item.i-1,t:item.s.turns[item.i-1]}:lookup(item.s.origin||'')
    }
    return rows
  }
  async function render(){
    const version=++compareVersion
    const report=$('report')
    report.replaceChildren()
    const [a,b]=inputs.map(sel=>sel.value)
    if(a===b) return report.append(noteText('请选择不同的两轮。'))
    const [x,y]=[chain(a),chain(b)]
    let i=0
    while(x[i] && x[i]===y[i]) i++
    const range=$('compareScope').selectedIndex
    if(range&&!i) return report.append(noteText('两轮没有可验证的共同分叉点，请使用「所选两轮」。'))
    const sides=[x,y].map(rows=>range?rows.slice(i):rows.slice(-1))
    const columns=el('div','columns')
    report.append(noteText((i?'共同起点 · '+nodeTitle(x[i-1]).slice(0,65):'独立会话')+'。比较已记录的补丁，不代表两份独立工作区的最终文件。'),columns)
    for(const [j,turns] of sides.entries()) {
      const col=el('section','sideReport')
      const end=lookup(inputs[j].value)
      col.append(el('small','',end.s.title+' / 第 '+(end.i+1)+' 轮'))
      const sum=k=>turns.reduce((n,t)=>n+t.stats[k],0)
      const totals=el('div','totals')
      for(const [name,value] of [['轮次',turns.length],['文件次',sum('files')],['增删','+'+sum('plus')+' −'+sum('minus')],['命令',sum('commands')],['异常',sum('failed')],['工具',sum('tools')],['耗时',turns.length&&turns.every(t=>t.ms!=null)?duration(turns.reduce((n,t)=>n+t.ms,0)):'—']]){
        const stat=el('div')
        stat.append(el('small','',name),el('b','',value))
        totals.append(stat)
      }
      col.append(totals)
      col.append(noteText(sum('testRuns')?'疑似测试命令中 '+sum('testSuccess')+' / '+sum('testRuns')+' 条退出码为 0。':'未识别到测试命令。'))
      const answers=el('div','answers')
      if(!turns.length) answers.append(noteText('所选节点就是共同起点。'))
      for(const t of turns) {
        const d=details(nodeTitle(t),t===turns.at(-1))
        answers.append(lazy(d,()=>{
          const md=el('div','md')
          content(md,t)
          d.append(el('p','question',t.question),md)
        }))
      }
      col.append(answers)
      columns.append(col)
    }
    report.append(el('h3','','补丁差异 · 左 A / 右 B'))
    try{
      const diffs=await api.compare(...sides.map(side=>side.map(t=>t.key)))
      if(version!==compareVersion) return
      if(!diffs.length) report.append(noteText('没有已成功记录的文件补丁。'))
      diffs.forEach(({file,parts,identical,left,right},j)=>{
        const d=details((identical?'相同 · ':!left?'仅 B · ':!right?'仅 A · ':'有变化 · ')+file,j===0&&!identical)
        report.append(lazy(d,()=>{
          if(identical) return d.append(noteText('两侧补丁相同。'))
          const pair=el('div','columns diffPair')
          if(parts){
            for(const sign of [-1,1]){
              const pane=el('pre','codeBlock patch')
              for(const [type,value] of parts) if(!type||type===sign) pane.append(el('span',!type?'plain':type===1?'added':'removed',value))
              pair.append(pane)
            }
          }else pair.append(patchBlock(left),patchBlock(right))
          d.append(pair)
        }))
      })
    } catch(e){report.append(noteText(explain(e)))}
  }
  $('compareScope').selectedIndex=0
  $('compareScope').onchange=render
  $('comparison').showModal()
  render()
}
function aiButton(mode,keys,apply){
  if(!prefs.ai) return noteText('AI 已关闭，可在「设置与隐私」中启用。')
  const button=btn('用 Codex 生成',async()=>{
    const old=button.textContent
    button.disabled=true
    button.textContent='生成中…'
    const status=el('small','warn')
    button.parentNode.querySelector('.warn')?.remove()
    button.after(status)
    try{
      const selected=keys()
      const preview=await api.preview(selected)
      const body=modal('aiPreview','确认发送的问答节选')
      const confirm=$('aiPreview')
      confirm.returnValue=''
      body.append(noteText('以下 '+preview.length+' 轮节选会发送到当前 Codex 账号的临时会话。已尝试隐藏常见密钥和邮箱，请检查遗漏。'))
      for(const row of preview) {
        const d=details(stateName(row.status)+' · '+summary(row.question).slice(0,55),true)
        d.append(el('p','question',row.question),el('p','question',row.answer))
        body.append(d)
      }
      const actions=el('div','buttons')
      actions.append(btn('取消',()=>confirm.close()),btn('确认发送并生成',()=>confirm.close('send'),'primary'))
      body.append(actions)
      await new Promise(resolve=>confirm.addEventListener('close',resolve,{once:true}))
      if(confirm.returnValue!=='send') return
      const result=await api.generate(mode,selected,preview)
      if(button.isConnected) apply(result)
    }catch(e){status.textContent=explain(e)}
    finally{button.disabled=false;button.textContent=old}
  },'primary')
  return button
}
const disclosure=()=>noteText('点击生成会把所选问答的节选交给当前 Codex 账号处理，可能消耗额度。不会发送终端日志或补丁。')
function titleDialog(t){
  const body=modal('assistant','节点标题')
  const input=el('input')
  input.maxLength=80
  input.value=nodeTitle(t).slice(0,80)
  const save=title=>{
    view.titles??={}
    if(title) view.titles[t.key]=title
    else delete view.titles[t.key]
    $('assistant').close()
    saveNow();draw()
    if(!$('timeline').hidden) renderTime()
  }
  const actions=el('div','buttons')
  actions.append(aiButton('title',()=>[t.key],text=>input.value=text),btn('恢复原题',()=>save('')),btn('应用标题',()=>save(input.value.trim())))
  body.append(noteText('仅更改地图显示，原始问题保留在详情中。'),input,disclosure(),actions)
}
function stageSummary(rows) {
  const body=modal('assistant','AI 阶段总结')
  const project=current.project
  const list=[...rows].sort((a,b)=>a.t.time-b.t.time)
  const from=el('select'),to=el('select')
  list.forEach(({t},i)=>{
    const title=(i+1)+' · '+date(t.time)+' · '+nodeTitle(t).slice(0,50)
    from.add(new Option(title,i));to.add(new Option(title,i))
  })
  from.selectedIndex=Math.max(0,list.length-20)
  to.selectedIndex=list.length-1
  const input=el('textarea')
  input.placeholder='选择起止轮次，生成后可编辑和保存。'
  const select=()=>{
    const result=list.slice(from.selectedIndex,to.selectedIndex+1).map(r=>r.t.key)
    if(!result.length||result.length>100) throw Error('请选择连续的 1 至 100 轮。')
    return result
  }
  const saved=el('div')
  function history(){
    saved.replaceChildren(el('h4','','已保存的项目总结'))
    for(const v of view.stages?.filter(s=>s.project===project)||[]){
      const d=details(v.label)
      d.append(el('p','question',v.text),btn('复制',()=>copyText(v.text)),btn('定位末轮',()=>{$('assistant').close();goTo(v.end)}))
      saved.append(d)
    }
  }
  history()
  const actions=el('div','buttons')
  const generator=aiButton('stage',select,text=>input.value=text)
  actions.append(generator,btn('复制',()=>copyText(input.value)),btn('保存到本机',()=>{
    if(!input.value.trim()) return
    try{
      const keys=select()
      ;(view.stages??=[]).unshift({project,keys,label:date(list[from.selectedIndex].t.time)+' — '+date(list[to.selectedIndex].t.time)+' · '+keys.length+' 轮',end:keys.at(-1),text:input.value})
      saveNow();history()
    }catch(e){saved.prepend(noteText(explain(e)))}
  }))
  body.append(noteText('按当前筛选结果选取范围，每次最多 100 轮。'),from,to,disclosure(),input,actions,saved)
}
async function notebook(t,kind='qa'){
  const body=modal('notebook','Markdown · 关联笔记')
  const tabs=el('div','buttons')
  for(const [key,label] of Object.entries({qa:'保存问答',decision:'技术决策',lesson:'踩坑经验',related:'关联笔记'})){
    tabs.append(btn(label,()=>notebook(t,key),key===kind?'chosen':''))
  }
  const panel=el('div')
  body.append(tabs,panel)
  const message=el('p','muted')
  if(!prefs.folder){
    panel.append(noteText('请先在左下角「设置与隐私」选择笔记目录。可以使用普通文件夹或已有知识库。'))
    return
  }
  if(kind==='related'){
    panel.append(message)
    try{
      const notes=await api.notes(t.key)
      message.textContent='此轮通过地图保存了 '+notes.length+' 篇笔记。可将笔记中的回跳链接粘贴到 Ctrl+K 后按 Enter。'
      for(const note of notes){
        const d=details(note.title)
        d.append(el('p','path',note.path),el('p','question',note.body),btn('回到原轮次',()=>{$('notebook').close();goTo(t.key)}))
        panel.append(d)
      }
      if(!await api.protocol(false)){
        const register=btn('启用 Windows 笔记回跳链接',async()=>{
          register.textContent=await api.protocol(true)?'已开启系统回跳':'未注册，请使用 Ctrl+K 粘贴链接'
        })
        panel.append(noteText('可选。将 codex-map:// 注册到当前用户，点击笔记中的链接即可启动本机地图。'),register)
      }
    }catch(e){message.textContent=explain(e)}
    return
  }
  const title=el('input')
  title.maxLength=120
  title.value=({qa:'',decision:'技术决策 · ',lesson:'踩坑经验 · '})[kind]+nodeTitle(t).slice(0,64)
  const input=el('textarea')
  input.maxLength=40000
  input.value=kind==='qa'?('## 问题\n\n'+t.question+'\n\n## 回答\n\n'+t.answer):''
  input.placeholder='输入内容，或点击下方按钮自动提取…'
  const destination={qa:'03 知识',decision:'05 决策',lesson:'04 经验'}[kind]
  panel.append(noteText('保存到 '+destination+' · 请检查敏感信息和内容准确性。仅在确认后新建 Markdown 笔记。'),title,input)
  if(kind!=='qa') panel.append(disclosure())
  const actions=el('div','buttons')
  if(kind!=='qa') actions.append(aiButton(kind,()=>[t.key],text=>input.value=text))
  const save=btn('确认保存',async()=>{
    save.disabled=true
    try{
      const file=await api.writeNote(t.key,{kind,title:title.value,body:input.value})
      message.textContent='已保存 · '+file
      save.textContent='已保存'
    } catch(e){message.textContent=explain(e);save.disabled=false}
  },'primary')
  actions.append(save)
  panel.append(actions,message)
}
