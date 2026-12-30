'use strict'
const {sessionIdentity}=require('./privacy')
const {setTimeout:delay}=require('node:timers/promises')

// Only retry read-only identity operations. A missing login, ambiguous
// workspace, incompatible API or different identity must fail immediately.
async function checkIdentity(read,onRetry,signal){
  try{return await read()}catch(error){
    if(error.code!=='CODEX_TRANSIENT') throw error
    signal?.throwIfAborted()
    onRetry?.()
    await delay(300,undefined,{signal})
    return read()
  }
}

// Overlap the transport handshake with Electron startup. No RPC beyond
// initialize runs until the renderer requests a fresh account check.
function preconnect(server,ttl=2000){
  const request=Promise.withResolvers()
  let available=true
  function release(){
    available=false
    request.resolve(null)
  }
  const session=server(async(call,events,info)=>{
    const timer=setTimeout(release,ttl)
    events?.once('disconnect',release)
    try{
      const run=await request.promise
      if(run) return run(call,events,info)
    }finally{
      clearTimeout(timer)
      events?.off('disconnect',release)
    }
  })
  session.catch(release)
  return run=>{
    if(!available) return server(run)
    available=false
    request.resolve(run)
    return session
  }
}

// Hand the freshly authenticated process to exactly one history request.
// No account result is cached. The history reader still checks identity
// before listing and before each publish. All later operations use new RPCs.
function connectOnce(server,onInfo,signal,ttl=2000){
  const ready=Promise.withResolvers()
  const next=Promise.withResolvers()
  let timer,available=false
  const release=()=>{
    clearTimeout(timer)
    available=false
    next.resolve(null)
  }
  const session=server(async(call,events,info)=>{
    if(info) onInfo(info)
    const user=await sessionIdentity(call)
    signal.throwIfAborted()
    available=true
    timer=setTimeout(release,ttl)
    signal.addEventListener('abort',release,{once:true})
    events?.once('disconnect',release)
    ready.resolve({
      user,release,
      run(task){
        signal.throwIfAborted()
        if(!available) return server(task)
        available=false
        clearTimeout(timer)
        next.resolve(task)
        return session
      }
    })
    try{
      const task=await next.promise
      if(task){
        signal.throwIfAborted()
        return await task(call,events,info)
      }
    }finally{
      release()
      events?.off('disconnect',release)
      signal.removeEventListener('abort',release)
    }
  })
  session.catch(ready.reject)
  return ready.promise
}
module.exports={connectOnce,checkIdentity,preconnect}
