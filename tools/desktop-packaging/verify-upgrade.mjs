import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, chmodSync, renameSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import rhino3dm from 'rhino3dm'
import { Model } from '../../src/model.js'
import { nativeNurbsRecords } from '../../src/cad-nurbs-history3dm.js'

assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const [oldDir,newDir,reportPath]=process.argv.slice(2).map(p=>resolve(p))
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const spec={
 darwin:['arm64','.dmg','354f01f788c678343a9ad3b4bd7f82f852f6f9429d3733f6b69a3f5dd521a261'],
 win32:['x64','.exe','94d47b5cf385b3aa71ca56b9fbbc9499d4b3bbf2a833da43760adef638a5d460'],
 linux:['x64','.AppImage','7ba9fa757101eafa0a0b532cd65681d8a0d8c55016fac77ee9dd1751aadc109e']
}[process.platform]
assert.equal(process.arch,spec[0])
const sha=x=>createHash('sha256').update(x).digest('hex')
const fileSha=p=>sha(readFileSync(p))
function only(dir, ext) {
 const names=readdirSync(dir).filter(p=>p.startsWith('Traca-CAD-Desktop-')&&p.endsWith(ext))
 assert.equal(names.length,1); return join(dir,names[0])
}
const old=only(oldDir,spec[1]), next=only(newDir,spec[1])
const receipt=JSON.parse(readFileSync(join(newDir,'acceptance.json'),'utf8'))
assert.equal(receipt.commit,'5484462599389b4d929fcf93564111e95770efeb')
assert.equal(receipt.platform,process.platform); assert.equal(receipt.arch,process.arch)
assert.equal(fileSha(old),spec[2]); assert.equal(fileSha(next),receipt.sha256)
const oldWeb=JSON.parse(readFileSync(join(oldDir,'proves-paquets.json'),'utf8'))
assert.equal(oldWeb.commit,'a0afa4f6dbae88a9591d1163d1b49aa6acf8eebd')
const oldWebHash=Object.values(oldWeb.platforms).find(x=>x.platform===process.platform)?.webSha256
assert.match(oldWebHash,/^[a-f0-9]{64}$/); assert.notEqual(oldWebHash,receipt.webSha256)
const scratch=join(tmpdir(),'traca-upgrade-'+process.pid)
mkdirSync(scratch)
const fixture=join(scratch,'fixtures')
const source=join(fixture,'Traça - Loft editat.3dm')
const document=join(scratch,'Projecte-local.3dm')
const installed=join(scratch,'Installed Traça CAD')
mkdirSync(installed)
const hashResources=(p,hash)=>assert.equal(fileSha(join(p,'traca-web/app.js')),hash)
function run(cmd,args,opts={}){
 const x=spawnSync(cmd,args,{encoding:'utf8',stdio:'inherit',timeout:180000,...opts})
 if(x.error)throw x.error
 assert.equal(x.status,0,cmd+' failed')
}
function install(artifact,phase,webHash){
 if(process.platform==='win32'){
  run(artifact,['/S','/D='+installed],{windowsVerbatimArguments:true})
  const resources=join(installed,'resources')
  hashResources(resources,webHash)
  return [join(installed,'traca-cad-desktop.exe'),resources]
 }
 if(process.platform==='darwin'){
  const mount=join(scratch,'mount-'+phase);mkdirSync(mount)
  run('/usr/bin/hdiutil',['verify',artifact])
  run('/usr/bin/hdiutil',['attach','-quiet','-readonly','-nobrowse','-mountpoint',mount,artifact])
  const p=join(installed,'Traca CAD Desktop.app')
  try {
   const bundles=readdirSync(mount).filter(n=>n.endsWith('.app'))
   assert.equal(bundles.length,1)
   if(existsSync(p))renameSync(p,join(scratch,'App anterior.app'))
   run('/usr/bin/ditto',[join(mount,bundles[0]),p])
   run('/usr/bin/codesign',['--verify','--deep','--strict',p])
  } finally { run('/usr/bin/hdiutil',['detach',mount]) }
  const resources=join(p,'Contents/Resources')
  hashResources(resources,webHash)
  return [join(p,'Contents/MacOS/traca-cad-desktop'),resources]
 }
 const replacement=join(installed,'Traça CAD.AppImage')
 copyFileSync(artifact,replacement);chmodSync(replacement,0o700)
 assert.equal(fileSha(replacement),fileSha(artifact))
 const here=join(scratch,'extracted-'+phase);mkdirSync(here)
 run(replacement,['--appimage-extract'],{cwd:here,stdio:'ignore'})
 const resources=join(here,'squashfs-root/resources')
 hashResources(resources,webHash)
 return [join(here,'squashfs-root/AppRun'),resources]
}
async function poll(fn,label,ms=45000){
 const until=Date.now()+ms; let last
 while(Date.now()<until){
  try{const x=await fn();if(x)return x}catch(e){last=e}
  await new Promise(r=>setTimeout(r,150))
 }
 throw Error('Temps excedit: '+label+(last?'; '+last.message:''))
}
async function socket(url){
 const ws=new WebSocket(url);await once(ws,'open')
 let id=0
 const pending=new Map()
 ws.addEventListener('message',e=>{
  const msg=JSON.parse(e.data)
  if(!pending.has(msg.id))return
  const p=pending.get(msg.id);pending.delete(msg.id)
  clearTimeout(p.timer)
  msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result)
 })
 async function rpc(method,params={}){
  return new Promise((resolve,reject)=>{
    const seq=++id
    const timer=setTimeout(()=>{pending.delete(seq);reject(Error('CDP timeout: '+method))},6000)
    pending.set(seq,{resolve,reject,timer});ws.send(JSON.stringify({id:seq,method,params}))
  })
 }
 return {ws,rpc}
}
const report={platform:process.platform,arch:process.arch,from:spec[2],to:receipt.sha256,commit:receipt.commit}
const getState="(()=>{const s=traca.state();return {name:s.name,count:s.items.length,dirty:s.dirty,archiveVersion:s.archiveVersion,error:s.error}})()"
const profileKey='traca.theme'
const command=x=>'traca.command('+JSON.stringify(x)+')'
async function session(exe,phase){
 const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening')
 const port=reservation.address().port
 await new Promise(r=>reservation.close(r))
 const flags=['--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port,'--disable-gpu',document]
 const child=spawn(exe,flags,{stdio:'inherit',cwd:scratch,windowsHide:true})
 let childError;child.on('error',e=>{childError=e})
 const exited=once(child,'exit').catch(()=>[])
 const host='http://127.0.0.1:'+port
 const get=async p=>{const r=await fetch(host+p,{signal:AbortSignal.timeout(1500)});if(!r.ok)throw Error('HTTP '+r.status); return r.json()}
 let page, browser
 try{
  const tab=await poll(async()=>{
   if(childError || child.exitCode!==null)throw (childError??Error('app exit '+child.exitCode))
   return (await get('/json/list')).find(x=>x.type==='page'&&x.url==='tracacad://studio/index.html')
  },'finestra local '+phase,60000)
  page=await socket(tab.webSocketDebuggerUrl)
  browser=await socket((await get('/json/version')).webSocketDebuggerUrl)
  const ev=async expression=>{
    const v=await page.rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description??v.exceptionDetails.text)
    return v.result.value
  }
  const start=phase===2?4:5
  const b=await poll(async()=>{const s=await ev(getState);return s.name==='Projecte-local.3dm'&&s.count===start&&s},'obrir model anterior')
  assert.equal(b.archiveVersion,8)
  const pre=await ev('localStorage.getItem('+JSON.stringify(profileKey)+')')
  if(phase===3)assert.equal(pre,'dark','No es conserva el tema del perfil anterior')
  else {
   assert.equal(pre,null)
   await ev(command('ThemeDark'))
   assert.equal(await ev('localStorage.getItem('+JSON.stringify(profileKey)+')'),'dark')
  }
  if(phase===2&&process.platform==='linux'){
    await ev(command('LayoutOne'))
    await poll(async()=> (await ev(getState)).dirty,'creació del plànol natiu de la preestrena 2')
  }
  if(phase===3&&process.platform==='win32'){
    await ev(command('LayoutOne'))
    await poll(async()=> (await ev(getState)).dirty,'creació del plànol natiu amb la nova preestrena')
  }
  await ev(command(phase===2?'Box 120,0,0 132,12,0 8':'Box 150,0,0 162,12,0 8'))
  await poll(async()=>{const s=await ev(getState);return s.count===start+1&&s.dirty},'edició del model')
  const before=fileSha(document)
  await ev(command('Save'))
  const end=await poll(async()=>{const s=await ev(getState);return s.count===start+1&&!s.dirty&&fileSha(document)!==before&&s},'desat real del model')
  report['preview'+phase]={opened:b.count,saved:end.count,pref:await ev('localStorage.getItem('+JSON.stringify(profileKey)+')'),sha256:fileSha(document)}
  // Graceful browser shutdown so the profile is flushed before replacing the package.
  await Promise.race([browser.rpc('Browser.close').catch(()=>{}),exited])
  const waitExit=ms=>Promise.race([exited,new Promise(r=>setTimeout(()=>r(null),ms))])
  let result=await waitExit(process.platform==='darwin'?1500:10000)
  if(!result&&process.platform==='darwin'){
    // A windowless Mac app remains running by design. Stop only the exact
    // process we launched on this ephemeral runner, after the window closed.
    await poll(async()=>!(await get('/json/list')).some(t=>t.type==='page'),'tancament de la finestra a macOS',8000)
    child.kill('SIGTERM')
    result=await waitExit(10000)
  }
  assert.ok(result,'L’aplicació no ha acabat correctament')
  assert.ok(result[0]===0||(process.platform==='darwin'&&result[1]==='SIGTERM'))
 }finally{
  page?.ws.close();browser?.ws.close()
  if(child.exitCode===null&&child.signalCode===null)child.kill()
  await Promise.race([exited,new Promise(r=>setTimeout(r,1500))])
 }
}
function layout(resources){
 const exe=join(resources,'traca-native',process.platform==='win32'?'TracaGeometry.exe':'TracaGeometry')
 if(!existsSync(exe))return null
 const data=readFileSync(document)
 const execute=method=>{
   const out=spawnSync(exe,[method,'80','0','0',String(data.length)],{input:data,encoding:'utf8',maxBuffer:8*1024*1024})
   assert.equal(out.status,0);return JSON.parse(out.stdout)
 }
 const r=execute('layout-read'), sig=execute('layout-signatures')
 assert.equal(r.pages.length,1);assert.equal(r.skipped,0);assert.equal(r.pages[0].details.length,1)
 assert.equal(r.pages[0].width,297);assert.equal(r.pages[0].height,210)
 return {page:r.pages[0],signatures:sig}
}
run(process.execPath,[join(root,'scripts/make-rhino8-loft-proof.mjs'),fixture])
copyFileSync(source,document)
const before=readFileSync(source)
const original=nativeNurbsRecords(before)
assert.equal(original.length,1)
const [oldExe,oldRes]=install(old,2,oldWebHash)
await session(oldExe,2)
assert.deepEqual(nativeNurbsRecords(readFileSync(document)),original)
const l0=layout(oldRes)
const [newExe,newRes]=install(next,3,receipt.webSha256)
await session(newExe,3)
const l1=layout(newRes)
assert.deepEqual(nativeNurbsRecords(readFileSync(document)),original)
if(process.platform==='linux')assert.deepEqual(l1,l0,'S’ha alterat el plànol Linux desat per la versió anterior')
if(process.platform==='win32')assert.ok(l1&&!l0,'Falta el plànol Windows nou')
const model=new Model(await rhino3dm())
try {model.load(readFileSync(document));assert.equal(model.entries().length,6);assert.equal(model.units,'mm')}
finally{model.dispose()}
assert.deepEqual(readFileSync(source),before)
report.layout=process.platform==='linux'?'A4 and native detail retained':process.platform==='win32'?'A4 and native detail added after upgrade':'not tested in Mac edition'
writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n')
console.log('PASS upgrade preview 2 → 3 · '+process.platform+' · context preserved · 4 → 5 → 6 objects · same Loft history · '+report.layout)
