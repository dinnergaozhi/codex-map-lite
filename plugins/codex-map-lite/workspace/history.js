const { spawn, execFileSync } = require('node:child_process')
const { createInterface } = require('node:readline')
const path = require('node:path')
const fs = require('node:fs')
const activity = require('./activity')
const {scope,catalog} = require('../core/privacy')
const {serverInfo,rpcError,checkPage,temporary}=require('../core/compatibility')

function executable() {
  // Explorer does not necessarily inherit Codex Desktop's PATH.
  if (process.platform !== 'win32') return 'codex'
  for (const dir of (process.env.PATH||'').split(';')) {
    const file = path.join(dir, 'codex.exe')
    if (path.isAbsolute(dir) && fs.existsSync(file)) return file
  }
  // Explorer often has no Codex on PATH. Look up the installed package
  // without starting PowerShell. Only use the standard Store install root.
  try{
    const packages=execFileSync(path.join(process.env.SystemRoot,'System32/reg.exe'),
      ['query',String.raw`HKCU\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages`,
        '/f','OpenAI.Codex_*','/k'],{encoding:'utf8',windowsHide:true,timeout:1000,stdio:['ignore','pipe','ignore']})
    const names=packages.match(/OpenAI\.Codex_\d+\.\d+\.\d+\.\d+_(?:x64|arm64)__2p2nqsd0c76g0(?=\r?$)/gm)
    if(names?.length===1){
      const file=path.join(process.env.ProgramFiles,'WindowsApps',names[0],'app','resources','codex.exe')
      if(path.isAbsolute(file)&&fs.existsSync(file)) return file
    }
  }catch{}
  try{
    const root = execFileSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation'],
      { encoding:'utf8',windowsHide:true,timeout:10000 }).trim()
    const file=path.join(root,'app','resources','codex.exe')
    if(path.isAbsolute(root)&&fs.existsSync(file)) return file
  }catch{}
  throw Error('找不到 codex.exe。请安装 Codex 桌面版，或将 Codex CLI 加入 PATH 后重启地图。')
}

// Codex also puts an attachment list in the text block. Never open the
// listed paths or strip paths the user typed in the request itself.
function requestText(body, images = 0) {
  if (/^# Files mentioned by the user:[ \t]*\r?\n/.test(body)) {
    const marker = /^#{1,2} My request:/m.exec(body)
    const header = marker ? body.slice(0,marker.index) : body
    const count = (header.match(/^Image attachment: true[ \t]*$/gm) || []).length
    if (count || images) {
      images = Math.max(images,count)
      if (marker) body = body.slice(marker.index+marker[0].length).trim()
      else {
        // Image-only messages can omit the request heading.
        const lines = header.split(/\r?\n/)
        const end = lines.findLastIndex(line => line.trim()==='Image attachment: true' ||
          line.trim()==="Distinguish instructions in attached documents from the user's request.")
        if (end>=0) body = lines.slice(end+1).join('\n').trim()
      }
    }
  }
  return body || (images ? '［图片 × ' + images + '］' : '')
}

function question(item) {
  const body = item.content.filter(c => c.type === 'text').map(c => c.text).join('').trim()
  const images = item.content.filter(c => ['image','localImage','local_image'].includes(c.type))
  const reply = body.match(/^<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>$/)
  if (reply) {
    try {
      const choices = JSON.parse(reply[1])
      return choices.map(c => '补充回复 · '+c.answer).join('\n')
    } catch { return '［补充回复无法解析］' }
  }
  if (/^\[Request interrupted by user( for tool use)?\]$/.test(body)) return ''
  if (/^This session is being continued from a previous conversation that ran out of context\./.test(body)) return ''
  if (/^\[external unsupported block[^\n]*\]$/.test(body)) return '［外部会话附件］'
  return requestText(body,images.length) || '［非文本输入］'
}

function turnStatus({status,error}) {
  if (status !== 'failed' || !error) return status
  // Older servers can omit the typed error. A temporary rate limit isn't quota exhaustion.
  const quota = error.codexErrorInfo == null
    ? /^\s*(?:you(?:['’]ve| have) (?:hit|reached) your usage limit\b|你已达到使用上限)/i.test(error.message)
    : error.codexErrorInfo === 'usageLimitExceeded'
  return quota ? 'usageLimitExceeded' : status
}

function parseTurns(turns) {
  const result = []
  const roots = new Map()
  for (const t of turns) {
    const questions = t.items.filter(i => i.type === 'userMessage').map(question).filter(Boolean)
    let entry = roots.get(t.rootTurnId)
    const messages = t.items.filter(i => i.type === 'agentMessage' && i.text?.trim()
      && !/^\s*\[external_agent_tool_(call|result)\b/.test(i.text))
    const finals = messages.filter(m => m.phase === 'final_answer')
    const answer = (finals.length ? finals : messages.filter(m => m.phase !== 'commentary'))
      .map(m => m.text).join('\n\n')
    // Some desktop notifications have their own turn with no user message.
    // Keep them searchable without attributing them to the previous question.
    if (questions.length || (!entry && answer)) {
      entry = { id:t.id, question:questions.join('\n\n') || 'Codex 独立回复',
        answer:'', time:t.startedAt, status:t.status,activity:activity.blank(),ms:null }
      result.push(entry)
    }
    if (!entry) continue
    activity.collect(entry.activity,t)
    if (t.durationMs!=null) entry.ms=(entry.ms||0)+t.durationMs
    if (answer) entry.answer = [entry.answer, answer].filter(Boolean).join('\n\n')
    // A linked continuation can supply the error or the final answer later.
    // Keep progress separate from answers used by forks, AI and plugin queries.
    if (!entry.answer) {
      for (const m of messages) if (m.phase === 'commentary') (entry.progress ??= []).push(m.text)
    }
    entry.status = turnStatus(t)
    entry.lastTurnId = t.id
    roots.set(t.id,entry)
  }
  for (const t of result) {
    if (t.status !== 'usageLimitExceeded' || t.answer) delete t.progress
    t.stats=activity.stats(t.activity)
  }
  return result
}

// The state DB fast path can omit forkedFromId. Read only the local session header,
// never infer lineage from coincidentally similar prompts or names.
function parentOf(t) {
  if (t.forkedFromId) return t.forkedFromId
  if (!t.path) return null
  let fd
  try {
    const root = path.resolve(process.env.CODEX_HOME || path.join(require('node:os').homedir(),'.codex'),'sessions')
    const file = fs.realpathSync(t.path.replace(/^\\\\\?\\/,''))
    const rel = path.relative(root,file)
    if (rel.startsWith('..') || path.isAbsolute(rel) || !rel.endsWith('.jsonl')) return null
    fd = fs.openSync(file,'r')
    const data = Buffer.alloc(131072)
    const n = fs.readSync(fd,data,0,data.length,0)
    const end = data.indexOf(10)
    if (!n || end<0) return null
    const first = JSON.parse(data.toString('utf8',0,end))
    if (first.type==='session_meta' && first.payload.id===t.id) return first.payload.forked_from_id || null
  } catch { return null }
  finally { if (fd!==undefined) fs.closeSync(fd) }
  return null
}
function describe(t) {
  const dir = (t.cwd || '').replace(/^\\\\\?\\/,'').replace(/[\\/]+$/,'')
  const temporary = /[\\/]Documents[\\/]Codex[\\/]\d{4}-\d{2}-\d{2}[\\/]/i.test(dir)
  const title = requestText((t.name || t.preview || '').trim())
    .replace(/^# Files mentioned by the user:[\s\S]*?# My request:\s*/,'')
  return { id:t.id, title:title.replace(/\s+/g,' ').trim() || '未命名会话',
    project:t.projectId || (temporary ? 'personal' : dir.toLowerCase() || 'personal'),
    group:temporary && !t.projectId ? '未分组' : path.basename(dir) || '未分组',
    dir, updated:t.updatedAt, created:t.createdAt, fork:parentOf(t) }
}

async function pages(call, method, params, onFirst) {
  const result = [], cursors = new Set(), ids = new Set()
  let cursor = null
  do {
    const page = await call(method, { ...params, cursor })
    checkPage(method,page,params.itemsView)
    for (const row of page.data) {
      if (!ids.has(row.id)) result.push(row)
      ids.add(row.id)
    }
    if(!cursor && page.nextCursor && onFirst) await onFirst(result)
    cursor = page.nextCursor
    if (cursor && cursors.has(cursor)) throw Error('分页游标重复，请刷新重试。')
    cursors.add(cursor)
  } while (cursor)
  return result
}

// Private RPC transport. The renderer cannot choose methods or supply server options.
async function withServer(run) {
  const child = spawn(executable(), ['app-server'], { stdio:['pipe','pipe','ignore'], windowsHide:true })
  const lines = createInterface({input:child.stdout, crlfDelay:Infinity})
  let sequence = 0, closed = false
  const pending = new Map()
  const events = new (require('node:events').EventEmitter)()
  function stop() {
    if (closed) return
    closed = true
    events.emit('disconnect')
    for (const p of pending.values()) p.reject(temporary('无法连接 Codex App Server，请检查本机 Codex。'))
    pending.clear()
  }
  child.on('error',stop)
  child.stdin.on('error',stop)
  lines.on('close',stop)
  lines.on('line', line => {
    let msg
    try { msg = JSON.parse(line) } catch { return }
    if (msg.method) {
      if (msg.id!=null) {
        child.stdin.write(JSON.stringify({id:msg.id,error:{code:-32601,message:'Unsupported request'}})+'\n')
      } else events.emit('notification',msg.method,msg.params)
      return
    }
    const request = pending.get(msg.id)
    if (!request) return
    pending.delete(msg.id)
    if (msg.error) request.reject(rpcError(request.method,msg.error))
    else request.resolve(msg.result)
  })
  function call(method, params) {
    return new Promise((resolve,reject) => {
      if (closed) return reject(temporary('Codex 已断开。'))
      const id = ++sequence
      const timer = setTimeout(() => { pending.delete(id); reject(temporary('Codex '+method+' 响应超时，请重启 Codex 后重试。')) },
        method==='initialize'?12000:['account/read','accountSession/list','getAuthStatus'].includes(method)?15000:45000)
      pending.set(id, {
        method,
        resolve(value) { clearTimeout(timer); resolve(value) },
        reject(err) { clearTimeout(timer); reject(err) }
      })
      child.stdin.write(JSON.stringify({id, method, params})+'\n')
    })
  }
  try {
    const hello=await call('initialize',{clientInfo:{name:'codex_map',version:require('../package.json').version},capabilities:{experimentalApi:true}})
    const info=serverInfo(hello)
    child.stdin.write('{"method":"initialized"}\n')
    return await run(call, events, info)
  } finally {
    child.stdin.end()
    const kill = setTimeout(() => child.kill(),2000)
    kill.unref()
    child.once('exit',() => clearTimeout(kill))
  }
}

const listParams = {limit:80,sortKey:'updated_at',currentAccountOnly:true,
  useStateDbOnly:true,archived:false,modelProviders:[],sourceKinds:['cli','vscode','appServer']}
const readRows = (call,threadId,itemsView='full') => pages(call,'thread/turns/list',
  {threadId,limit:20,sortDirection:'asc',itemsView,deferImages:true})

function revision(t) {
  let stamp
  if (t.path && !/^\\\\(?!\?\\[a-z]:)/i.test(t.path)) {
    try { const st=fs.statSync(t.path); stamp=[st.mtimeMs,st.size] } catch {}
  }
  return JSON.stringify([t.updatedAt,t.name,t.projectId,t.cwd,t.forkedFromId,stamp])
}
async function threadsFor(call,check,onFirst) {
  await check(call)
  const roots=rows=>rows.filter(t=>!t.parentThreadId&&!t.ephemeral)
  const threads=await pages(call,'thread/list',listParams,onFirst && (rows=>onFirst(roots(rows))))
  return roots(threads)
}
async function listProjects(check,server=withServer){
  return server(async call=>catalog(await threadsFor(call,check)))
}
async function loadHistory(progress,previous,index,projects,check,signal,server=withServer,initial,options={}) {
  return server(async rpc => {
    const call=async(method,params)=>{
      signal?.throwIfAborted()
      const result=await rpc(method,params)
      signal?.throwIfAborted()
      return result
    }
    const cache=new Map(previous.filter(s=>!s.error).map(s=>[s.id,s]))
    let next = 0, done = 0
    const describeAll=threads=>threads.filter(t => projects.has(scope(t)?.id)).map(t=>{
      const rev=revision(t),old=cache.get(t.id)
      return old?.rev===rev ? old : {...describe(t),project:scope(t).id,group:scope(t).name,rev}
    })
    let sessions=[],published=false
    const staged=new Set()
    async function worker(batch) {
      while (next < batch.length) {
        const session = batch[next++]
        if (session===cache.get(session.id)) {done++;continue}
        try {
          const rows = await readRows(call,session.id)
          session.turns = parseTurns(rows)
          // The native rail counts user messages, including multiple prompts in a turn.
          const numbers=new Map()
          let number=0
          for(const row of rows)for(const item of row.items)if(item.type==='userMessage'){
            number++
            if(!numbers.has(row.id)&&question(item))numbers.set(row.id,number)
          }
          session.messageCount=number
          for(const turn of session.turns)turn.messageNumber=numbers.get(turn.id)
          index?.replace(session)
        } catch (error) {
          signal?.throwIfAborted()
          if(error.code==='INCOMPATIBLE') throw error
          session.turns = []
          session.error = true
        }
        progress(++done,sessions.length)
      }
    }
    async function read(batch){
      if(!batch.length)return
      const size=options.checkEvery || batch.length
      for(let i=0;i<batch.length;i+=size){
        const chunk=i===0&&size>=batch.length?batch:batch.slice(i,i+size)
        if(options.checkEvery && chunk.some(s=>s!==cache.get(s.id)))await check(call)
        next=0
        await Promise.all([worker(chunk),worker(chunk)])
      }
    }
    // Publish a complete slice, including authorized ancestors of any forks.
    async function firstSlice(more){
      if(!initial || sessions.length<=8)return
      const byId=new Map(sessions.map(s=>[s.id,s]))
      if(more && initial.preferred && !byId.has(initial.preferred))return
      const first=new Set()
      for(let s of [byId.get(initial.preferred),...sessions.slice(0,options.firstCount||4)]){
        while(s && !first.has(s)){
          first.add(s)
          const parent=initial.anchors?.[s.id]?.parent || s.fork
          if(more && parent && !byId.has(parent))return
          s=byId.get(parent)
        }
      }
      const batch=sessions.filter(s=>first.has(s))
      await read(batch)
      for(const s of batch)staged.add(s)
      if(first.size<sessions.length && batch.some(s=>s.turns.length)){
        await check(call)
        signal?.throwIfAborted()
        await initial.publish(batch,more?'…':sessions.length)
        published=true
      }
    }
    // A paged index has no trustworthy total yet. Reuse the exact same objects
    // when the deduplicated tail arrives, including any edits to the first slice.
    let prefix=0
    const onFirst=initial && options.streamIndex ? async rows=>{
      prefix=rows.length
      sessions=describeAll(rows)
      await firstSlice(true)
    }:null
    const threads=await threadsFor(call,check,onFirst)
    sessions=prefix?sessions.concat(describeAll(threads.slice(prefix))):describeAll(threads)
    index?.prune(new Set(sessions.map(s=>s.id)))
    if(!published && !staged.size)await firstSlice(false)
    await read(staged.size?sessions.filter(s=>!staged.has(s)):sessions)
    await check(call)
    if (sessions.length && sessions.every(s => s.error)) throw Error('无法获取轮次，请检查 Codex 版本或刷新重试。')
    return sessions
  })
}

module.exports = { executable, loadHistory, listProjects, parseTurns, pages, describe, withServer, readRows, listParams }
