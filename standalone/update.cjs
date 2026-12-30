'use strict'
// No network access by default. The package pins its publisher, never a key from the feed.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {join}=path
const fail=message=>{throw Object.assign(Error(message),{safe:true})}
const versionPattern=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
const newer=(a,b)=>a.localeCompare(b,'en',{numeric:true})>0
async function load(base,file,max){
  if(/^https:\/\//i.test(base)){
    const origin=new URL(base)
    if(origin.search||origin.hash)fail('更新源必须是目录。')
    let url=new URL(file,base.replace(/\/?$/,'/'))
    const signal=AbortSignal.timeout(20000)
    let response
    for(let hop=0; ; hop++){
      const asset=origin.origin==='https://github.com' &&
        ['https://release-assets.githubusercontent.com','https://objects.githubusercontent.com'].includes(url.origin)
      if(hop>4||url.username||url.password||url.protocol!=='https:'||
          (url.origin!==origin.origin&&!asset))fail('更新地址无效。')
      response=await fetch(url,{signal,redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer'})
      if(![301,302,303,307,308].includes(response.status))break
      await response.body?.cancel()
      const location=response.headers.get('location')
      if(!location)fail('缺少更新跳转地址。')
      url=new URL(location,url)
    }
    if(!response.ok)fail('更新服务暂不可用。')
    let length=0
    const chunks=[]
    for await(const chunk of response.body){
      if((length+=chunk.length)>max)fail('更新文件超过大小限制。')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  if(!path.isAbsolute(base)||/^[/\\]{2}/.test(base))fail('请配置本机绝对目录或 HTTPS 更新地址。')
  const location=join(base,file)
  const stat=fs.lstatSync(location)
  if(!stat.isFile()||stat.size>max)fail('更新文件异常。')
  return fs.readFileSync(location)
}
async function update(current,apply,expected){
  if(!fs.existsSync(join(__dirname,'publisher.json'))){
    if(apply)fail('本包缺少发布者信息，无法自动升级。')
    return {available:false,configured:false,manual:true}
  }
  const base=process.env.CODEX_MAP_UPDATE_SOURCE||path.dirname(__dirname)
  if(!process.env.CODEX_MAP_UPDATE_SOURCE&&!fs.existsSync(join(base,'latest.json')))return {available:false,configured:false}
  const feed=JSON.parse(await load(base,'latest.json',16384))
  const {version,sha256,signature}=feed
  const key=crypto.createPublicKey({key:JSON.parse(fs.readFileSync(join(__dirname,'publisher.json'))),format:'jwk'})
  if(typeof version!=='string'||!versionPattern.test(version)||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)||
     typeof signature!=='string'||!crypto.verify('sha256',Buffer.from('codex-map-lite/'+version+'/'+sha256),key,Buffer.from(signature,'base64')))
    fail('更新签名无效，已停止。')
  const available=newer(version,current)
  if(!apply)return {available,configured:true,version,sha256}
  if(!available||expected!==sha256)fail('更新已变化，请重新检查版本。')
  const name='codex-map-lite-'+version
  const bytes=await load(base,name+'.zip',64*1024*1024)
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==sha256)fail('更新包校验失败，未安装。')
  const parent=join(process.env.LOCALAPPDATA,'CodexMapLite','updates')
  fs.mkdirSync(parent,{recursive:true})
  const dir=fs.mkdtempSync(join(parent,'release-'))
  const archive=join(dir,name+'.zip')
  fs.writeFileSync(archive,bytes,{flag:'wx'})
  const options={windowsHide:true,timeout:120000,encoding:'utf8',stdio:['ignore','pipe','pipe']}
  const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:LITE_ARCHIVE,$env:LITE_DIR,[Text.Encoding]::UTF8)"],
    {...options,env:{...process.env,LITE_ARCHIVE:archive,LITE_DIR:dir}})
  const cwd=join(dir,name)
  const info=JSON.parse(fs.readFileSync(join(cwd,'plugins','codex-map-lite','package.json')))
  if(info.version!==version||info.name!=='codex-map-lite')fail('更新包版本不一致。')
  const run=op=>JSON.parse(execFileSync(process.execPath,['install.cjs',op],{...options,cwd}))
  run('install')
  if(!run('doctor').intact)fail('安装后检测失败，请重新运行环境检测。')
  return {installed:version,folder:cwd}
}
module.exports={update,newer,load}
