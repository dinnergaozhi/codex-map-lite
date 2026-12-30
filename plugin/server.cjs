'use strict'
// This file is also the standalone stdio entry point in the installed plugin.
const fs=require('node:fs')
const net=require('node:net')
const path=require('node:path')
const pipe=id=>'\\\\.\\pipe\\codex-map-'+id
const str=maxLength=>({type:'string',minLength:1,maxLength})
const int=(minimum,maximum=2147483647)=>({type:'integer',minimum,maximum})
const page={offset:int(0),limit:int(1,30)}
const target={session:str(200),turn:int(1),expectedId:str(200)}
function tool(name,description,properties,required=[],readOnlyHint=true){
  return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false}}
}
const tools=[
  tool('map_current','读取地图当前选中会话、轮次和本地时间。',{}),
  tool('map_sessions','列出已授权会话、项目和可见轮数。query 按会话名或项目名过滤。',{query:str(160),...page}),
  tool('map_search','按关键词搜索问题和回答，或按项目名、会话、时间浏览。since 和 until 是 Unix 秒，含起不含止。返回地图轮次和脱敏片段。',
    {query:str(160),project:str(200),session:str(200),since:int(0,9999999999),until:int(1,9999999999),...page}),
  tool('map_turn','按会话 ID 和从 1 开始的地图轮次阅读脱敏问答，长文本用 offset 分页。',{...target,offset:int(0)},['session','turn']),
  tool('map_locate','显示地图并定位到指定会话和轮次。搜索后传 expectedId 防止误跳。',target,['session','turn'],false),
  tool('map_draft','打开可编辑的分支草稿，等待用户在地图确认发送。',{...target,text:str(2000)},['session','turn','expectedId','text'],false)
]
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
function valid(name,args){
  const schema=tools.find(t=>t.name===name)?.inputSchema
  return !!schema && object(args) && schema.required.every(k=>Object.hasOwn(args,k)) &&
    Object.entries(args).every(([k,v])=>{
      if(!Object.hasOwn(schema.properties,k)) return false
      const p=schema.properties[k]
      return p.type==='string'?typeof v==='string'&&!!v.trim()&&v.length<=p.maxLength:
        Number.isSafeInteger(v)&&v>=p.minimum&&v<=p.maximum
    }) && !(args.since>=args.until)
}

function client(profile){
  // Bind a stdio session to the first account it sees, including across restarts.
  let owner
  return async(name,args)=>{
    const {id,secret,account}=JSON.parse(fs.readFileSync(path.join(profile,'map-bridge.json'),'utf8'))
    if(![id,secret,account].every(s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s))) throw Error()
    if(owner && owner!==account) return {error:'地图账号已更换，请重启插件并新建对话。'}
    owner=account
    return new Promise((resolve,reject)=>{
      const socket=net.connect(pipe(id))
      const fail=()=>{socket.destroy();reject(Error())}
      let data=''
      socket.setTimeout(12000,fail).setEncoding('utf8')
      socket.on('error',fail).on('close',()=>reject(Error()))
      socket.once('connect',()=>socket.write(JSON.stringify({secret,name,args})+'\n'))
      socket.on('data',chunk=>{
        data+=chunk
        if(data.length>262144) return fail()
        if(data.includes('\n')){
          try{resolve(JSON.parse(data))}catch{reject(Error())}
          socket.destroy()
        }
      })
    })
  }
}
function serve(call){
  const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
  let initialized=false
  const send=message=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n')
  async function receive(line){
    let m
    try{m=JSON.parse(line)}catch{return send({id:null,error:{code:-32700,message:'Parse error'}})}
    const id=m?.id
    const error=(code,message)=>send({id:id??null,error:{code,message}})
    const reply=result=>send({id,result})
    if(m?.jsonrpc!=='2.0'||typeof m.method!=='string'||(id!==undefined&&!['string','number'].includes(typeof id)))
      return error(-32600,'Invalid Request')
    if(id===undefined) return
    if(m.method==='ping') return reply({})
    if(m.method==='initialize'){
      const v=m.params?.protocolVersion
      if(typeof v!=='string') return error(-32602,'Invalid parameters')
      initialized=true
      return reply({protocolVersion:versions.includes(v)?v:versions[0],capabilities:{tools:{}},
        serverInfo:{name:'codex-map',version:'0.8.2'}})
    }
    if(!initialized) return error(-32002,'Not initialized')
    if(m.method==='tools/list') return reply({tools})
    if(m.method!=='tools/call') return error(-32601,'Method not found')
    const {name,arguments:args={}}=m.params||{}
    if(!valid(name,args)) return error(-32602,'Invalid tool or arguments')
    let data
    try{data=await call(name,args)}catch{data={error:'未连接地图。请打开 Codex Map，在「设置与隐私」启用 MCP 查询并等待加载完成。'}}
    reply({isError:!!data.error,content:[{type:'text',text:JSON.stringify(data)}]})
  }
  let buffer='',overflow=false
  process.stdin.setEncoding('utf8').on('data',chunk=>{
    const pieces=chunk.split('\n')
    for(let i=0;i<pieces.length;i++){
      if(!overflow) buffer+=pieces[i]
      if(buffer.length>65536) overflow=true
      if(i===pieces.length-1) break
      if(overflow || buffer.trim()) receive(overflow?'!':buffer)
      buffer=''
      overflow=false
    }
  })
}
if(require.main===module) serve(client(path.join(process.env.APPDATA||path.join(require('node:os').homedir(),'AppData','Roaming'),'Codex Map')))
module.exports={valid,pipe,client,serve,tools}
