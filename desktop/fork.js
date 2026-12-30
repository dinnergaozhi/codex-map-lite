const {withServer,readRows,listParams,parseTurns} = require('./history')
const policy = {sandbox:'read-only',approvalPolicy:'never'}
async function send(call,events,threadId,text,progress=()=>{}) {
  let timer,turnId,finish
  const done = new Promise(resolve=>{finish=resolve})
  const disconnect = () => finish('disconnected')
  const receive = (method,p) => {
    if (p?.threadId!==threadId) return
    if (method==='turn/completed' && (!turnId || p.turn.id===turnId)) finish(p.turn.status)
    if (method==='item/agentMessage/delta') progress(p.delta)
  }
  events.on('notification',receive)
  events.once('disconnect',disconnect)
  try {
    const {turn} = await call('turn/start',{threadId,input:[{type:'text',text,text_elements:[]}]})
    turnId = turn.id
    timer = setTimeout(()=>finish('timeout'),300000)
    const status = await done
    if (status==='timeout') await call('turn/interrupt',{threadId,turnId}).catch(()=>{})
    return status
  } finally {
    clearTimeout(timer)
    events.off('notification',receive)
    events.off('disconnect',disconnect)
  }
}

async function fork({parent,anchor,text},created,progress,check,projects) {
  return withServer(async (call,events)=>{
    await check(call)
    const {data} = await call('thread/list',{...listParams,includedThreadIds:[parent]})
    if (!data.some(t=>t.id===parent && projects.has(require('./privacy').scope(t)?.id))) throw Error('来源会话不可用，请刷新地图。')
    const rows = await readRows(call,parent)
    const boundary = rows.findIndex(r=>r.id===anchor)
    const source = parseTurns(rows).find(t=>t.lastTurnId===anchor)
    if (boundary<0 || !source?.answer || source.status!=='completed') throw Error('只能从已有完整回答的轮次创建分支。')
    await check(call)
    const {thread} = await call('thread/fork',{threadId:parent,lastTurnId:anchor,excludeTurns:true,...policy})
    if (!thread?.id || thread.id===parent) throw Error('Codex 未返回独立分支。')
    const id = thread.id
    created(id)
    // Guard against old servers that silently ignore lastTurnId.
    const copy = await readRows(call,id,'summary')
    if (copy.length!==boundary+1 || copy.some((t,i)=>t.id!==rows[i].id)) {
      throw Error('分支继承范围不匹配，已停止发送。')
    }
    await check(call)
    await call('thread/name/set',{threadId:id,name:'分支 · '+text.replace(/\s+/g,' ').slice(0,50)})
    const status = await send(call,events,id,text,progress)
    return {id,status}
  })
}
module.exports = {fork,send,policy}
