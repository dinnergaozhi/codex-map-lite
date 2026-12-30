'use strict'
// Audit the installer-generated .mcp.json without executing its contents.
// The expected runtime is the Node used to install the package. Never accept
// an arbitrary path from disk as an alternative trusted executable.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const kit=path.resolve(process.argv[2])
const alternate=process.argv[3]
const {safePath}=require(path.join(kit,'install.cjs'))
const root=path.join(process.env.LOCALAPPDATA,'CodexMapLite','marketplace')
const files=require(path.join(kit,'files.json'))
const name='codex-map-lite',dir='plugins/'+name+'/'
const config=command=>Buffer.from(JSON.stringify({mcpServers:{
  [name]:{command,args:[path.join(root,dir,'server.cjs'),'serve']}
}},null,2))
assert(Object.hasOwn(files,dir+'.mcp.json'))
let checked=0
for(const [rel,expected] of Object.entries(files)){
  const raw=fs.readFileSync(safePath(kit,rel))
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),expected,rel)
  const installed=fs.readFileSync(safePath(root,rel))
  assert(installed.equals(rel===dir+'.mcp.json'?config(process.execPath):raw),rel)
  checked++
}
function diagnose(node){
  const info=JSON.parse(execFileSync(node,[path.join(kit,'install.cjs'),'diagnose'],{windowsHide:true,encoding:'utf8',timeout:60000}))
  assert.equal(info.installed,info.version)
  assert.equal(info.version,require(path.join(kit,dir,'package.json')).version)
  assert.equal(typeof info.intact,'boolean')
  return {node:info.node,intact:info.intact,issue:info.issue}
}
const primary=diagnose(process.execPath)
assert(primary.intact)
const report={checked,primary}
if(alternate){
  assert(!config(process.execPath).equals(config(alternate)))
  report.alternate=diagnose(alternate)
  assert.equal(report.alternate.intact,false)
  assert.equal(report.alternate.issue,'runtime')
  report.difference='generated .mcp.json command only'
}
console.log(JSON.stringify(report))
