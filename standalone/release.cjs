'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {build,out,version}=require('./build.cjs')
const development=process.argv.includes('--dev')
function sign(...args){
  execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'sign-feed.ps1'),'-Package',out,...args],{stdio:'inherit',windowsHide:true})
}
build()
if(!development){
  fs.copyFileSync(path.join(__dirname,'publisher-public.json'),path.join(out,'publisher.json'))
  if(require('./publisher-public.json').n!==require(path.join(out,'publisher.json')).n){
    throw Error('Publisher differs from the previous release')
  }
}
const zip=out+(development?'-dev':'')+'.zip'
const args=['-NoProfile','-NonInteractive','-File',path.join(__dirname,'pack.ps1'),'-Folder',out]
if(development)args.push('-Development')
const list=execFileSync('pwsh.exe',args,{encoding:'utf8',windowsHide:true}).split(/\r?\n/)
if(list.some(n=>n.endsWith('/publisher.json'))===development)throw Error('Incorrect publisher metadata')
for(const item of ['.agents/plugins/marketplace.json','.codex-plugin/plugin.json','MapSwitch.exe','WebView2Loader.dll','workspace/ui/index.html','server.cjs','install.cjs','files.json','安装插件.exe','卸载插件.exe','环境检测.exe']){
  if(!list.some(n=>n.endsWith('/'+item)))throw Error('Missing '+item)
}
if(list.some(n=>/\/(?:preview|node_modules|desktop|grants)\//.test(n))) throw Error('Unexpected content')
const hash=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
fs.writeFileSync(zip+'.sha256',hash+'  '+path.basename(zip)+'\n')
if(!development&&!process.argv.includes('--prepare'))sign('-Version',version)
console.log(path.basename(zip),fs.statSync(zip).size,hash)
