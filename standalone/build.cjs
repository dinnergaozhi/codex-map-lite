'use strict'
const fs=require('node:fs'),path=require('node:path')
const {name,version}=require('./plugin/package.json')
const root=path.resolve(__dirname,'..')
const out=path.join(root,'dist',name+'-'+version)
const dest=path.join(out,'plugins',name)
const market='codex-map-lab'
function build(){
  const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
  if(require('./plugin/.codex-plugin/plugin.json').version!==version ||
     !read('windows/Setup.cs').includes('AssemblyVersion("'+version+'.0")') ||
     !read('plugin/web/index.html').includes('>v'+version+'<') ||
     read('README.md').split(/\r?\n/,1)[0]!=='# Codex Map Lite v'+version){
    throw Error('Lite component version mismatch: '+version)
  }
  if(require('../package.json').version!==version) throw Error('Repository version mismatch')
  // Keep the previous output for inspection, outside the archive tree.
  const lab=path.join(root,'.test-output')
  fs.mkdirSync(lab,{recursive:true})
  if(fs.existsSync(out))fs.renameSync(out, path.join(fs.mkdtempSync(path.join(lab,'previous-')),name))
  const source=path.join(__dirname,'plugin')
  const files=require('./plugin-files.json')
  for(const file of files){
    const target=path.join(dest,file)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.copyFileSync(path.join(source,file),target)
  }
  for(const file of ['LICENSE','THIRD_PARTY.md'])fs.copyFileSync(path.join(root,file),path.join(out,file))
  function copy(from,to){
    fs.copyFileSync(path.join(root,from),path.join(dest,to))
  }
  for(const file of ['compatibility.js','privacy.js','graph.js','startup.js'])
    copy('desktop/'+file,'core/'+file)
  copy('desktop/icon.svg','web/icon.svg')
  copy('node_modules/markdown-it/dist/browser/markdown-it.umd.min.js','web/markdown.js')
  copy('node_modules/markdown-it/LICENSE','markdown-it-LICENSE')
  for(const file of ['install.cjs','update.cjs','README.md']){
    fs.copyFileSync(path.join(__dirname,file),path.join(out,file))
  }
  const workspace='workspace/',ui=workspace+'ui/'
  const transform=(from,to,fn)=>fs.writeFileSync(path.join(dest,to),fn(fs.readFileSync(path.join(root,from),'utf8')))
  for(const file of ['icon.svg','map.css','actions.css','studio.css','settings.css','theme.css','ant.css','layout.css',
      'graph.js','map.js','actions.js','studio.js','notebook.js','navigation.js','finder.js','feedback.js','detail-resize.js','ant-ui.js'])
    copy('desktop/'+file,ui+file)
  copy('desktop/ant-NOTICES.txt',workspace+'ant-NOTICES.txt')
  copy('node_modules/@highlightjs/cdn-assets/styles/github.min.css',ui+'github.min.css')
  copy('node_modules/@highlightjs/cdn-assets/highlight.min.js',ui+'highlight.min.js')
  copy('node_modules/@highlightjs/cdn-assets/LICENSE',workspace+'highlight-LICENSE')
  copy('node_modules/markdown-it/dist/browser/markdown-it.umd.min.js',ui+'markdown.js')
  copy('node_modules/diff/dist/diff.js',workspace+'diff.cjs')
  copy('node_modules/diff/LICENSE',workspace+'diff-LICENSE')
  const privacy=fs.readFileSync(path.join(__dirname,'privacy.html'),'utf8')
  // Only a primary click on a card jumps. Footer actions, pan and drag retain desktop semantics.
  transform('desktop/map.js',ui+'map.js',source=>{
    const click='if (!g.moved && (g.hit || g.node)) selectNode(g.hit || g.node)'
    if(!source.includes(click))throw Error('Map click handler changed')
    return source.replace('moveTo(byTurn.get(t),z>=.7)','moveTo(byTurn.get(t),false)')
      .replace("function sidebar() {","function sidebar() {\n  if(window.mapSidebar(group,current))return")
      .replace(click,'if (!g.moved && (g.hit || g.node)) { const n=g.hit||g.node; selectNode(n); window.mapJump?.(n.t.key) }')
  })
  transform('desktop/index.html',ui+'index.html',s=>s
    .replace(/<dialog id="privacy"[\s\S]*?<\/dialog>/,()=>privacy)
    .replace("img-src 'self'", "img-src 'self'; connect-src 'self'")
    .replace('../node_modules/@highlightjs/cdn-assets/styles/','')
    .replace('../node_modules/@highlightjs/cdn-assets/','')
    .replace('../node_modules/markdown-it/dist/browser/markdown-it.umd.min.js','markdown.js')
    .replace('</title>', '</title><script src="bridge.js"></script>')
    .replace('</head>', '<link rel="stylesheet" href="workspace.css"></head>'))
  transform('desktop/activity.js',workspace+'activity.js',s=>s.replace("require('diff')","require('./diff.cjs')"))
  // Keep Lite project groups identical to the permission scopes, including temporary directories.
  const history=s=>s.replace('{...describe(t),rev}', '{...describe(t),project:scope(t).id,group:scope(t).name,rev}')
  transform('desktop/history.js','core/history.js',history)
  transform('desktop/history.js',workspace+'history.js',s=>history(s)
    .replace('session.turns = parseTurns(rows)', `session.turns = parseTurns(rows)
          // The native rail counts user messages, including multiple prompts in a turn.
          const numbers=new Map()
          let number=0
          for(const row of rows)for(const item of row.items)if(item.type==='userMessage'){
            number++
            if(!numbers.has(row.id)&&question(item))numbers.set(row.id,number)
          }
          session.messageCount=number
          for(const turn of session.turns)turn.messageNumber=numbers.get(turn.id)`)
    .replace("require('./privacy')","require('../core/privacy')")
    .replace("require('./compatibility')","require('../core/compatibility')"))
  require('node:child_process').execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-File',
    path.join(__dirname,'build-host.ps1'),'-Destination',path.join(dest,'windows',version),'-Package',out],{windowsHide:true,stdio:'inherit'})
  const dir=path.join(out,'.agents/plugins')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'marketplace.json'),JSON.stringify({
    name:market,interface:{displayName:'Codex Map Lab'},
    plugins:[{name,source:{source:'local',path:'./plugins/'+name},
      policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Productivity'}]
  },null,2)+'\n')
  const sums={}
  for(const dir of ['.agents','plugins']){
    for(const entry of fs.readdirSync(path.join(out,dir),{recursive:true,withFileTypes:true})){
      if(!entry.isFile())continue
      const file=path.join(entry.parentPath,entry.name)
      sums[path.relative(out,file).split(path.sep).join('/')]=require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    }
  }
  fs.writeFileSync(path.join(out,'files.json'),JSON.stringify(sums,null,2))
  return out
}
if(require.main===module) console.log(build())
module.exports={build,out,dest,market,name,version}
