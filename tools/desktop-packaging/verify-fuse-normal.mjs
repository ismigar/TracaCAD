import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {spawnSync} from 'node:child_process'
import {copyFileSync,readFileSync,writeFileSync,chmodSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import rhino3dm from 'rhino3dm'
import {nativeNurbsRecords} from '../../src/cad-nurbs-history3dm.js'

assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
const {TRACA_P:dir,TRACA_PKG:bundle}=process.env
const slowVm=process.env.TRACA_VERIFY_SLOW_VM==='1'
assert.ok(dir&&bundle)
const file=join(dir,'Prova-llancador.3dm')
const fixture=join(dir,'fixtures','Traça - Loft editat.3dm')
copyFileSync(fixture,file)
const initial=readFileSync(file),sha=b=>createHash('sha256').update(b).digest('hex')
const initialHash=sha(initial)
const reservation=createServer()
reservation.listen(0,'127.0.0.1')
await once(reservation,'listening')
const port=reservation.address().port
await new Promise(r=>reservation.close(r))
const root='/tmp/.mount_'
const launch=join(dir,'normal-launch')
const desktop=join(dir,'Normal.desktop')
const done=join(dir,'normal-exit')
const log=join(dir,'normal-app.log')
writeFileSync(launch,
'#!/usr/bin/env bash\nset +e\n"$TRACA_PKG" --remote-debugging-address=127.0.0.1 --remote-debugging-port='+port+' "'+file+'" >"'+log+'" 2>&1\nprintf "%d\\n" "$?" >"'+done+'"\n')
chmodSync(launch,0o700)
writeFileSync(desktop,'[Desktop Entry]\nType=Application\nName=Traça CAD AppImage\nExec='+launch+'\nTerminal=false\n')
assert.equal(spawnSync('gio',['launch',desktop],{stdio:'inherit'}).status,0)
const endpoint='http://127.0.0.1:'+port
const get=async p=>{const r=await fetch(endpoint+p,{signal:AbortSignal.timeout(1000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function poll(f,step,ms=slowVm?120000:45000) {
 let last
 for(let until=Date.now()+ms;Date.now()<until;){
   try {const value=await f();if(value)return value}catch(e){last=e}
   await new Promise(r=>setTimeout(r,150))
 }
 throw Error('Temps excedit: '+step+' '+(last?.message??''))
}
async function ws(url) {
 const socket=new WebSocket(url)
 await once(socket,'open')
 const wait=new Map();let id=0
 socket.addEventListener('message',e=>{
  const msg=JSON.parse(e.data)
  if(wait.has(msg.id)){const f=wait.get(msg.id);wait.delete(msg.id);f(msg)}
 })
 return [socket,(method,params={})=>new Promise((resolve,reject)=>{
  const seq=++id
  const tm=setTimeout(()=>{wait.delete(seq);reject(Error(method+' timeout'))},slowVm?20000:4500)
  wait.set(seq,m=>{clearTimeout(tm);m.error?reject(Error(m.error.message)):resolve(m.result)})
  socket.send(JSON.stringify({id:seq,method,params}))
 })]
}
let page,browser
try{
 const mt=await poll(()=>spawnSync('findmnt',['-rn','-o','TARGET,FSTYPE'],{encoding:'utf8'}).stdout.split('\n').find(x=>x.startsWith(root)&&x.includes('fuse.Traca-CAD.AppImage')),'muntatge FUSE')
 console.log(mt)
 const info=await poll(async()=>(await get('/json/list')).find(x=>x.url==='tracacad://studio/index.html'),'finestra Traça')
 page=await ws(info.webSocketDebuggerUrl)
 browser=await ws((await get('/json/version')).webSocketDebuggerUrl)
 const ev=async expression=>{
  const v=await page[1]('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
  if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description??v.exceptionDetails.text)
  return v.result.value
 }
 const state=()=>ev("(()=>{const s=traca.state();return {name:s.name,count:s.items.length,dirty:s.dirty,archive:s.archiveVersion,error:s.error}})()")
 const opened=await poll(async()=>{const s=await state();return s.name==='Prova-llancador.3dm'&&s.count===4&&s},'obertura del 3DM')
 assert.equal(opened.archive,8)
 await ev("traca.command('Box 0,0,0 12,12,0 8')")
 await poll(async()=>{const s=await state(); return s.count===5&&s.dirty},'edició')
 if(slowVm){
  await ev("traca.command('Save')")
  await poll(async()=>{const s=await state();return s.count===5&&!s.dirty&&sha(readFileSync(file))!==initialHash},'desat de geometria')
  console.log('PASS Debian: geometria desada abans d’afegir el plànol')
 }
 const beforeLayout=sha(readFileSync(file))
 await ev("traca.command('LayoutOne')")
 await poll(async()=>{const s=await state();return s.dirty},'edició del plànol')
 await ev("traca.command('Save')")
 await poll(async()=>{const s=await state();return s.count===5&&!s.dirty&&sha(readFileSync(file))!==beforeLayout},'desat del plànol')
 const final=readFileSync(file), r=await rhino3dm()
 const b=r.File3dm.fromByteArray(final), objects=b.objects()
 assert.equal(b.archiveVersion,80)
 assert.equal(objects.count,6)
 const types=Array.from({length:objects.count},(_,i)=>objects.get(i).geometry().objectType.value)
 assert.equal(types.filter(x=>x===r.ObjectType.Detail.value).length,1)
 assert.equal(nativeNurbsRecords(initial).length,1)
 assert.deepEqual(nativeNurbsRecords(final),nativeNurbsRecords(initial))
 console.log('PASS llançador local → muntatge FUSE → edició i desat 3DM → historial Loft intacte')
 }catch(e){
  if(page)try{
   const status=await page[1]('Runtime.evaluate',{returnByValue:true,expression:"(()=>{const s=traca.state();return {name:s.name,count:s.items.length,dirty:s.dirty,command:s.command,error:s.error,notices:document.body.innerText.trim().split(String.fromCharCode(10)).slice(-22)}})()"})
   console.log('Estat quan ha fallat:',JSON.stringify(status.result.value))
  }catch{}
  throw e
 }finally{
 if(existsSync(log))console.log(readFileSync(log,'utf8').split('\n').slice(-14).join('\n'))
 if(browser){
  await Promise.race([browser[1]('Browser.close').catch(()=>{}),poll(()=>existsSync(done),'sortida',6500).catch(()=>{})])
 }
 page?.[0].close();browser?.[0].close()
}
