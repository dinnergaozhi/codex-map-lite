'use strict'
const { DatabaseSync } = require('node:sqlite')
const path = require('node:path')
const fs = require('node:fs')
const { diffLines } = require('./diff.cjs')

const cap = (s,n=120000) => !s ? '' : s.length>n ? s.slice(0,n)+'\n…［展示已截断］' : s
const blank = () => ({files:[],commands:[],tools:[],skills:[]})
function changes(change,status) {
  const {path:file,kind,diff=''} = change
  const type = kind?.type || 'unknown'
  const move = kind?.move_path || kind?.movePath
  let lines = (diff||'').split(/\r?\n/)
  if (lines.at(-1)==='') lines.pop()
  // Codex returns raw file text for additions and deletions, unified hunks for updates.
  if (type==='add' || type==='delete') {
    const sign = type==='add'?'+':'-'
    lines=lines.map(line=>sign+line)
  } else if (lines[0]?.startsWith('--- ') && lines[1]?.startsWith('+++ ')) lines.splice(0,2)
  const plus=lines.filter(l=>l.startsWith('+')).length
  const minus=lines.filter(l=>l.startsWith('-')).length
  return {path:move||file,from:move?file:null,type,status,plus,minus,diff:cap(lines.join('\n'),350000)}
}
function collect(a,row) {
  for (const i of row.items) {
    const {type,status,durationMs,startedAtMs,completedAtMs} = i
    const meta = {type,status,at:startedAtMs,ms:durationMs??(startedAtMs!=null && completedAtMs!=null?completedAtMs-startedAtMs:null)}
    if (type==='fileChange') {
      for (const change of i.changes||[]) if (change.path) a.files.push(changes(change,status))
    } else if (type==='commandExecution') {
      const test=/\b(?:npm(?:\.cmd)?\s+(?:run\s+)?test|pnpm\s+test|yarn\s+test|node\s+--test|pytest|go\s+test|cargo\s+test|mvn\s+test|dotnet\s+test|gradlew?\s+test|vitest|jest)\b/i.test(i.command||'')
      a.commands.push({...meta,test,command:cap(i.command),cwd:i.cwd,code:i.exitCode,output:cap(i.aggregatedOutput)})
      const sources = [...(i.commandActions||[]).filter(c=>c.type==='read').map(c=>c.path),i.command]
      for (const src of sources) {
        if (!src || (src===i.command && !/\b(Get-Content|cat|type|more|head|sed)\b/i.test(src))) continue
        for (const m of String(src).matchAll(/[\\/]skills[\\/]([^\\/'"\s]+)[\\/]SKILL\.md\b/gi)) {
          if (!a.skills.includes(m[1])) a.skills.push(m[1])
        }
      }
    } else if (['mcpToolCall','dynamicToolCall','collabAgentToolCall','imageView','imageGeneration','webSearch','functionCallOutput'].includes(type)) {
      a.tools.push({...meta,name:[i.server||i.namespace,i.tool||i.name||type].filter(Boolean).join(' / '),plugin:i.pluginId})
    } else if (type==='userMessage') {
      for (const c of i.content||[]) if (c.type==='skill' && c.name && !a.skills.includes(c.name)) a.skills.push(c.name)
    }
  }
}
function stats(a) {
  const applied=a.files.filter(f=>f.status==='completed')
  const tests=a.commands.filter(c=>c.test)
  return {files:new Set(applied.map(f=>f.path)).size,attempts:a.files.length,
    testRuns:tests.length,testSuccess:tests.filter(c=>c.code===0).length,
    plus:applied.reduce((n,f)=>n+f.plus,0),minus:applied.reduce((n,f)=>n+f.minus,0),
    commands:a.commands.length,failed:a.commands.filter(c=>c.status==='failed'||(c.code!=null&&c.code!==0)).length,
    tools:a.tools.length,skills:a.skills.length}
}
function localFile(dir,name) {
  if (!dir || !name || process.platform!=='win32') return
  const clean=s=>s.replace(/^\\\\\?\\(?=[a-z]:)/i,'')
  const file=path.resolve(clean(dir),clean(name))
  if (![clean(dir),file].every(s=>/^[a-z]:[\\/]/i.test(s) && !s.slice(2).includes(':'))) return
  const root=fs.realpathSync(clean(dir)), actual=fs.realpathSync(file)
  const rel=path.relative(root,actual)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !/^[a-z]:\\/i.test(actual)) return
  const stat=fs.statSync(actual)
  if (!stat.isFile() || stat.size>3000000) return
  const data=fs.readFileSync(actual)
  if (!data.includes(0)) return {name:rel,text:data.toString('utf8')}
}
function compare(a,b) {
  const group = rows=>{
    const files=new Map()
    for (const f of rows.flatMap(r=>r.files)) {
      if (f.status!=='completed') continue
      const k=f.path.replaceAll('\\','/').toLowerCase()
      files.set(k,(files.get(k)||'')+'['+f.type+(f.from?' '+f.from:'')+']\n'+(f.diff||'［没有补丁正文］')+'\n')
    }
    return files
  }
  const left=group(a),right=group(b)
  return [...new Set([...left.keys(),...right.keys()])].map(file=>{
    const x=left.get(file)||'',y=right.get(file)||''
    if(x===y) return {file,identical:true}
    const parts=diffLines(x,y,{timeout:100,maxEditLength:2000})
    return {file,left:x,right:y,parts:parts?.map(p=>[p.added?1:p.removed?-1:0,p.value])}
  })
}
// Store only counters on disk. Raw patches and terminal output are connection-local.
function createIndex(filename) {
  const db=new DatabaseSync(filename)
  db.exec('PRAGMA temp_store=MEMORY; CREATE TABLE IF NOT EXISTS metrics(k TEXT PRIMARY KEY, session TEXT, stamp INTEGER, stats TEXT); CREATE INDEX IF NOT EXISTS by_session ON metrics(session,stamp); CREATE TEMP TABLE detail(k TEXT PRIMARY KEY, session TEXT, body TEXT); CREATE INDEX detail_session ON detail(session);')
  const save=db.prepare('INSERT OR REPLACE INTO metrics VALUES(?,?,?,?)')
  const put=db.prepare('INSERT INTO detail VALUES(?,?,?)')
  const get=db.prepare('SELECT body FROM detail WHERE k=?')
  const remove=id=>{
    db.prepare('DELETE FROM detail WHERE session=?').run(id)
    db.prepare('DELETE FROM metrics WHERE session=?').run(id)
  }
  const read=k=>JSON.parse(get.get(k)?.body||'null')
  function replace(session) {
    db.exec('BEGIN')
    try {
      remove(session.id)
      for (const turn of session.turns) {
        const key=session.id+':'+turn.id
        save.run(key,session.id,turn.time??null,JSON.stringify(turn.stats))
        put.run(key,session.id,JSON.stringify(turn.activity))
        delete turn.activity
      }
      db.exec('COMMIT')
    } catch(err) { db.exec('ROLLBACK'); throw err }
  }
  return {read,replace,prune(ids){
    for(const {session} of db.prepare('SELECT DISTINCT session FROM metrics').all()) if(!ids.has(session)) remove(session)
  },close:()=>db.close()}
}
module.exports={blank,collect,stats,localFile,createIndex,compare}
