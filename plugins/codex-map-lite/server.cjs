'use strict'
const {reader,configure,query,denied,offline}=require('./data.cjs')
const {version,name}=require('./package.json')
const str=n=>({type:'string',minLength:1,maxLength:n})
const int=(min,max=2147483647)=>({type:'integer',minimum:min,maximum:max})
const offset=int(0),page={offset,limit:int(1,30)},target={session:str(200),id:str(200)}
function tool(name,description,properties,required=[]){
  return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint:name!=='atlas_open'&&name!=='atlas_setup',destructiveHint:false,openWorldHint:false}}
}
const tools=[
  tool('atlas_setup','首次使用时打开本机项目选择窗口。仅在用户要求初始化时调用。不会授予权限或返回历史。',{}),
  tool('atlas_sessions','列出 Lite 已授权项目的本机会话，query 可筛选标题。',{query:str(160),...page}),
  tool('atlas_search','在 Lite 项目中按字面关键词搜索提问、回答和已保存进度。',{query:str(160),session:str(200),...page},['query']),
  tool('atlas_turn','用 Lite 搜索返回的 session 和 id 读取一轮问答，按 offset 分页。',{...target,offset},['session','id']),
  tool('atlas_open','打开 Codex 整页地图。queued=true 表示已接收，切回 Codex 后自动展开。同时指定 session 和 id 在原生地图定位，仅 browser=true 时打开浏览器。',{...target,browser:{type:'boolean'}})
]
function valid(name,args){
  const schema=tools.find(t=>t.name===name)?.inputSchema
  return !!schema && args && typeof args==='object'&&!Array.isArray(args)&&
    (name!=='atlas_open'||Object.hasOwn(args,'id')===Object.hasOwn(args,'session'))&&
    schema.required.every(k=>Object.hasOwn(args,k))&&Object.entries(args).every(([k,v])=>{
      if(!Object.hasOwn(schema.properties,k)) return false
      const p=schema.properties[k]
      return p.type==='boolean'?typeof v==='boolean':p.type==='integer'?Number.isSafeInteger(v)&&v>=p.minimum&&v<=p.maximum:
        typeof v==='string'&&!!v.trim()&&v.length<=p.maxLength
    })
}
function serve(source=reader()){
  let initialized=false,reading
  const send=m=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...m})+'\n')
  async function receive(line){
    let m
    try{m=JSON.parse(line)}catch{return send({id:null,error:{code:-32700,message:'Parse error'}})}
    const id=m?.id
    if(id===undefined) return
    const reply=result=>send({id,result})
    const fail=(code,message)=>send({id,error:{code,message}})
    if(m.jsonrpc!=='2.0') return fail(-32600,'Invalid request')
    if(m.method==='initialize'){
      initialized=true
      const v=m.params?.protocolVersion
      return reply({serverInfo:{name,version},capabilities:{tools:{}},
        protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(v)?v:'2025-11-25'})
    }
    if(m.method==='ping') return reply({})
    if(!initialized) return fail(-32002,'Not initialized')
    if(m.method==='tools/list') return reply({tools})
    if(m.method!=='tools/call') return fail(-32601,'Unknown method')
    const {name:op,arguments:args={}}=m.params||{}
    if(!valid(op,args)) return fail(-32602,'Invalid arguments')
    let data
    try{
      if(op==='atlas_setup'){
        data=await require('./switch.cjs').setup(source)
      }else if(op==='atlas_open'){
        data=await require('./switch.cjs').openMap(source,args)
      }else{
        reading??=source.read().finally(()=>{reading=null})
        data=query((await reading).sessions,op,args)
      }
    }catch(e){
      data={error:e.message===denied||e.message.startsWith('当前只允许')||e.message.startsWith('目标轮次')?e.message:offline}
    }
    reply({isError:!!data.error,content:[{type:'text',text:JSON.stringify(data)}]})
  }
  let buffer='',overflow=false
  process.stdin.setEncoding('utf8').on('data',chunk=>{
    const lines=chunk.split('\n')
    for(let i=0;i<lines.length;i++){
      if(!overflow) buffer+=lines[i]
      if(buffer.length>65536) overflow=true
      if(i===lines.length-1) break
      if(overflow||buffer.trim()) void receive(overflow?'!':buffer)
      overflow=false;buffer=''
    }
  })
}
if(require.main===module){
  const [op,dir]=process.argv.slice(2)
  if(!op||op==='serve'){
    if(op==='serve')void require('./switch.cjs').launch().catch(()=>{})
    serve()
  }
  else if((op==='grant'&&dir)||op==='revoke'){
    configure(op==='grant'?dir:null).then(()=>console.log(op==='grant'?'已授权所选目录':'已撤销当前账号授权'))
      .catch(()=>{console.error(offline);process.exitCode=1})
  }else process.exitCode=2
}
module.exports={tools,valid,serve}
