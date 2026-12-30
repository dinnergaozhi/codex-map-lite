'use strict'
// Export only files covered by the clean ZIP build's plugin inventory.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {out,name,version}=require('./build.cjs')
const root=path.resolve(__dirname,'..')
const check=process.argv.includes('--check')
const prefix='plugins/'+name+'/'
const hashes=JSON.parse(fs.readFileSync(path.join(out,'files.json')))
const expected=new Set()
function publish(rel,bytes){
  const file=path.join(root,rel)
  if(check)assert(fs.readFileSync(file).equals(bytes),'Stale marketplace file: '+rel)
  else{
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fs.writeFileSync(file,bytes)
  }
  expected.add(rel)
}
for(const [rel,hash] of Object.entries(hashes)){
  if(!rel.startsWith(prefix))continue
  assert(!rel.split('/').includes('..')&&!/[\\:]/.test(rel))
  const bytes=fs.readFileSync(path.join(out,rel))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,rel)
  publish(rel,bytes)
}
for(const file of ['LICENSE','THIRD_PARTY.md'])publish(prefix+file,fs.readFileSync(path.join(out,file)))
for(const entry of fs.readdirSync(path.join(root,prefix),{recursive:true,withFileTypes:true})){
  if(entry.isDirectory())continue
  const rel=path.relative(root,path.join(entry.parentPath,entry.name)).split(path.sep).join('/')
  assert(expected.has(rel),'Unexpected file in marketplace plugin: '+rel)
}
const catalog={name:'codex-map-github',interface:{displayName:'Codex Map GitHub'},
  plugins:[{name,source:{source:'local',path:'./plugins/'+name},
    policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Productivity'}]}
publish('.agents/plugins/marketplace.json',Buffer.from(JSON.stringify(catalog,null,2)+'\n'))
console.log('Marketplace',version,expected.size,'files',check?'verified':'exported')
