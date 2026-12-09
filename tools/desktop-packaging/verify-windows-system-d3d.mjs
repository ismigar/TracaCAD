import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {spawnSync,spawn} from 'node:child_process'
import {copyFileSync,readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import rhino3dm from 'rhino3dm'
import {nativeNurbsRecords} from '../../src/cad-nurbs-history3dm.js'

assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(process.platform,'win32')
const {TRACA_P:dir,TRACA_WIN_APP:bundle,SystemRoot}=process.env
assert.ok(dir&&bundle&&SystemRoot)
const systemDll=join(SystemRoot,'System32','d3dcompiler_47.dll')
assert.ok(existsSync(systemDll),'Falta el DLL del sistema')
assert.ok(!existsSync(join(bundle,'d3dcompiler_47.dll')),'El DLL no ha d’anar al costat de l’app')
assert.ok(!existsSync(join(bundle,'resources','elevate.exe')),'No es necessita elevate.exe per usuari')
assert.ok(existsSync(join(bundle,'dxcompiler.dll')),'DXC és un DLL diferent i es conserva')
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
const app=spawn(join(bundle,'traca-cad-desktop.exe'),[
  '--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port,file,
],{stdio:['ignore','pipe','pipe']})
let log=''
for(const stream of [app.stdout,app.stderr])
  stream.on('data',bytes=>{log=(log+bytes.toString()).slice(-8000)})
const endpoint='http://127.0.0.1:'+port
const get=async p=>{const r=await fetch(endpoint+p,{signal:AbortSignal.timeout(1000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function poll(f,step,ms=45000) {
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
  const tm=setTimeout(()=>{wait.delete(seq);reject(Error(method+' timeout'))},4500)
  wait.set(seq,m=>{clearTimeout(tm);m.error?reject(Error(m.error.message)):resolve(m.result)})
  socket.send(JSON.stringify({id:seq,method,params}))
 })]
}
let page,browser
try{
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
 const gl=await ev(`(()=>{const c=document.createElement('canvas'), gl=c.getContext('webgl2');if(!gl)return null;
       const debug=gl.getExtension('WEBGL_debug_renderer_info')
       return {renderer:gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER),version:gl.getParameter(gl.VERSION)}
     })()`)
 assert.ok(gl?.version,'No s’ha pogut obrir un context WebGL2 real')
 console.log('WebGL2',JSON.stringify(gl))
 await ev("traca.command('Box 0,0,0 12,12,0 8')")
 await poll(async()=>{const s=await state(); return s.count===5&&s.dirty},'edició')
 await ev("traca.command('LayoutOne')")
 await ev("traca.command('Save')")
 await poll(async()=>{const s=await state();return s.count===5&&!s.dirty&&sha(readFileSync(file))!==initialHash},'desat')
 const final=readFileSync(file), r=await rhino3dm()
 const b=r.File3dm.fromByteArray(final), objects=b.objects()
 assert.equal(b.archiveVersion,80)
 assert.equal(objects.count,6)
 const types=Array.from({length:objects.count},(_,i)=>objects.get(i).geometry().objectType.value)
 assert.equal(types.filter(x=>x===r.ObjectType.Detail.value).length,1)
 assert.equal(nativeNurbsRecords(initial).length,1)
 assert.deepEqual(nativeNurbsRecords(final),nativeNurbsRecords(initial))
 const ps=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
   "Get-Process -Name traca-cad-desktop -ErrorAction Stop | ForEach-Object { $_.Modules | Where-Object { $_.ModuleName -ieq 'd3dcompiler_47.dll' } | Select-Object -ExpandProperty FileName }"],{encoding:'utf8'})
 assert.equal(ps.status,0,ps.stderr)
 const modules=ps.stdout.trim().split(/\r?\n/).filter(Boolean)
 console.log('D3DCompiler carregat:',JSON.stringify(modules))
 assert.ok(modules.length,'WebGL funciona, però el runner no demostra la càrrega de D3DCompiler')
 for(const module of modules)
   assert.equal(module.toLowerCase(),systemDll.toLowerCase(),'D3DCompiler s’ha de carregar des de System32')
 console.log('PASS instal·lació per usuari sense elevate, DXC separat, D3DCompiler de sistema, WebGL2 i 3DM amb Loft i plànol')
}finally{
 if(log)console.log(log)
 if(browser)await Promise.race([browser[1]('Browser.close').catch(()=>{}),new Promise(r=>setTimeout(r,2000))])
 page?.[0].close();browser?.[0].close()
 if(app.exitCode===null)app.kill()
}
