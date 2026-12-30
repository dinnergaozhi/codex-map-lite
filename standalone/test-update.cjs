'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {version}=require('./build.cjs')
const out=process.env.LITE_PACKAGE?path.resolve(process.env.LITE_PACKAGE,'../..'):require('./build.cjs').out
const {update}=require(path.join(out,'update.cjs'))
async function run(){
  if(!fs.existsSync(path.join(out,'publisher.json'))){
    assert.deepEqual(await update(version,false),{available:false,configured:false,manual:true})
    await assert.rejects(update(version,true,'ignored'),/发布者/)
    console.log('PASS dev package supports manual updates only')
    // Check compatibility with the last published local feed. This fixture
    // uses a public key and an existing signature. It never signs or installs.
    const dist=path.resolve(__dirname,'../dist')
    const previous=path.join(dist,'codex-map-lite-0.9.9')
    if(!fs.existsSync(path.join(previous,'publisher.json'))||!fs.existsSync(path.join(dist,'latest.json'))){
      console.log('SKIP historical feed check: local fixture not found')
      return
    }
    const feed=JSON.parse(fs.readFileSync(path.join(dist,'latest.json')))
    const fixture=fs.mkdtempSync(path.resolve(__dirname,'../.test-output/feed-'))
    for(const [folder,file] of [[previous,'publisher.json'],[out,'update.cjs']]){
      fs.copyFileSync(path.join(folder,file),path.join(fixture,file))
    }
    const verify=require(path.join(fixture,'update.cjs')).update
    process.env.CODEX_MAP_UPDATE_SOURCE=fixture
    const write=value=>fs.writeFileSync(path.join(fixture,'latest.json'),JSON.stringify(value))
    write({...feed,version:'99.0.0'})
    await assert.rejects(verify('0.9.8',false),/签名/)
    write(feed)
    assert.equal((await verify('0.9.8',false)).available,true)
    assert.equal((await verify(feed.version,false)).available,false)
    assert.equal((await verify(version,false)).available,false)
    await assert.rejects(verify('0.9.8',true,'stale'),/变化/)
    fs.writeFileSync(path.join(fixture,'codex-map-lite-'+feed.version+'.zip'),'invalid')
    await assert.rejects(verify('0.9.8',true,feed.sha256),/校验/)
    console.log('PASS existing feed',feed.version,'tamper, stale, downgrade and damaged ZIP rejected')
    return
  }
  const feed=JSON.parse(fs.readFileSync(path.join(out,'../latest.json')))
  assert.equal(feed.version,version)
  assert.equal(require(path.join(out,'publisher.json')).n,require('./publisher-public.json').n)
  const dir=fs.mkdtempSync(path.resolve(__dirname,'../.test-output/update-'))
  process.env.CODEX_MAP_UPDATE_SOURCE=dir
  const write=value=>fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify(value))
  write({...feed,version:'99.0.0'})
  await assert.rejects(update('0.9.7',false),/签名/)
  write(feed)
  assert(!(await update(version,false)).available)
  assert(!(await update('2.0.0',false)).available)
  assert((await update('0.9.9',false)).available)
  assert((await update('0.9.7',false)).available)
  await assert.rejects(update('0.9.7',true,'changed'),/变化/)
  fs.writeFileSync(path.join(dir,'codex-map-lite-'+version+'.zip'),'broken')
  await assert.rejects(update('0.9.7',true,feed.sha256),/校验/)
  console.log('PASS signed feed, version, downgrade, stale selection, tampered ZIP')
}
run().catch(e=>{console.error(e);process.exitCode=1})
