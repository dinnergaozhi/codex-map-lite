'use strict'
const {version}=require('../package.json')

// The server reports its own version under the client's name in userAgent.
// A different build is not evidence that the required methods have changed.
function serverInfo(hello){
  if(!hello || typeof hello!=='object' || Array.isArray(hello)) throw incompatible('initialize')
  const match=typeof hello.userAgent==='string' &&
    hello.userAgent.match(/(?:^|\s)codex_map\/(\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.+-]+)?)(?=\s|$)/)
  return {map:version,codex:match?.[1]||null}
}
function incompatible(method){
  const error=Error('本机 Codex 的 '+method+' 接口不兼容。请更新正在使用的 Codex 桌面版或 CLI 后重试。')
  error.code='INCOMPATIBLE'
  return error
}
function temporary(message){
  return Object.assign(Error(message),{code:'CODEX_TRANSIENT'})
}
function rpcError(method,err){
  if(err.code===-32601 || err.code===-32602) return incompatible(method)
  const message=String(err.message||'Codex 请求失败').slice(0,240)
  return [-32001,408,429,500,502,503,504].includes(err.code)?temporary(message):Error(message)
}
function checkPage(method,page,itemsView){
  const turns=method==='thread/turns/list'
  if(!turns && method!=='thread/list') return
  if(!Array.isArray(page?.data) || (page.nextCursor!=null && typeof page.nextCursor!=='string') ||
    page.data.some(row=>typeof row?.id!=='string'||!row.id||
      (turns && itemsView!=='summary' && (!Array.isArray(row.items)||row.items.some(item=>!item?.type||
        (item.type==='userMessage'&&!Array.isArray(item.content)))))||
      (!turns && row.cwd!=null && typeof row.cwd!=='string'))) throw incompatible(method)
}
module.exports={serverInfo,incompatible,rpcError,checkPage,temporary}
