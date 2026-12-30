'use strict'
// No credentials or production plugin settings in this temporary home.
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {name,version}=require('./build.cjs')
const out=process.env.LITE_PACKAGE?path.resolve(process.env.LITE_PACKAGE,'../..'):require('./build.cjs').out
const tmp=fs.mkdtempSync(path.resolve(__dirname,'../.test-output/probe-'))
process.env.LOCALAPPDATA=path.join(tmp,'local')
process.env.CODEX_HOME=process.env.CODEX_SQLITE_HOME=process.env.CODEX_LOG_DIR=path.join(tmp,'home')
process.env.CODEX_MAP_CHILD='1'
for(const dir of [process.env.LOCALAPPDATA,process.env.CODEX_HOME])fs.mkdirSync(dir)
const {install,uninstall}=require(path.join(out,'install.cjs'))
const {withServer}=require(path.join(out,'plugins',name,'core/history'))
async function run(){
  assert.equal(install().installed,version)
  if(process.argv.includes('--audit')){
    const args=[path.join(__dirname,'test-runtime.cjs'),out]
    if(process.env.LITE_ALTERNATE_NODE)args.push(process.env.LITE_ALTERNATE_NODE)
    require('node:child_process').execFileSync(process.execPath,args,{windowsHide:true,stdio:'inherit',timeout:130000})
  }
  await withServer(async call=>{
    const skills=(await call('skills/list',{forceReload:true})).data[0].skills
    assert(skills.some(s=>s.enabled&&s.name===name+':lite-map'))
    const status=(await call('mcpServerStatus/list',{})).data.find(x=>x.name===name)
    assert.equal(status?.serverInfo?.version,version,status?.toolsError)
    console.log('Isolated plugin',version,Object.keys(status.tools))
    assert.deepEqual(Object.keys(status.tools).sort(),['atlas_open','atlas_search','atlas_sessions','atlas_setup','atlas_turn'])
    if(process.argv.includes('--audit')){
      const {thread}=await call('thread/start',{ephemeral:true,cwd:process.cwd(),sandbox:'read-only',approvalPolicy:'never'})
      for(const [tool,args] of Object.entries({atlas_sessions:{},atlas_search:{query:'fixture'},atlas_turn:{session:'test',id:'test'},atlas_open:{}})){
        const response=await call('mcpServer/tool/call',{threadId:thread.id,server:name,tool,arguments:args})
        assert.equal(response.isError,true,tool)
        const body=JSON.parse(response.content[0].text)
        assert.deepEqual(Object.keys(body),['error'])
        assert.match(body.error,/未授权|暂时无法/)
      }
      console.log('PASS all four history tools denied in empty profile')
    }
  })
}
run().finally(()=>uninstall()).catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1})
