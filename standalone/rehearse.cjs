// Ephemeral publisher only in the isolated, extracted test copy.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const [old,feed]=process.argv.slice(2).map(x=>path.resolve(x))
const lab=path.resolve(__dirname,'../.test-output')+path.sep
if(!old.startsWith(lab)||!feed.startsWith(lab))throw Error('Test directory required')
fs.mkdirSync(feed)
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:3072})
fs.writeFileSync(path.join(old,'publisher.json'),JSON.stringify(publicKey.export({format:'jwk'})))
const version=require('./plugin/package.json').version
const name='codex-map-lite-'+version
const bytes=fs.readFileSync(path.join(__dirname,'../dist',name+'-dev.zip'))
const sha256=crypto.createHash('sha256').update(bytes).digest('hex')
const signature=crypto.sign('sha256',Buffer.from('codex-map-lite/'+version+'/'+sha256),privateKey).toString('base64')
fs.writeFileSync(path.join(feed,name+'.zip'),bytes)
fs.writeFileSync(path.join(feed,'latest.json'),JSON.stringify({version,sha256,signature}))
