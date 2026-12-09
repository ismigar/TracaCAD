import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, cp, readFile, writeFile, rm} from 'node:fs/promises'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {buildOcc} from '../scripts/build-occ.mjs'
import {withCascadeHandles} from '../src/gold-occ-input.js'

function volume(o) {
  return withCascadeHandles(keep=>{
    const box=keep(new o.BRepPrimAPI_MakeBox(2,3,4))
    const result=keep(box.Shape())
    const props=keep(new o.GProp_GProps())
    o.BRepGProp.VolumeProperties(result,props,true,false,false)
    return props.Mass()
  })
}

test('el nucli dividit es carrega localment i una variant de WASM dona el mateix sòlid',async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'traca-occ-split-test-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const stage=path.join(root,'dist'), vendorDir=path.join(root,'vendor')
  await mkdir(vendorDir)
  const official=fileURLToPath(new URL('../node_modules/replicad-opencascadejs/dist/',import.meta.url))
  const original=await readFile(path.join(official,'replicad_single.wasm'))
  await cp(path.join(official,'replicad_single.js'),path.join(vendorDir,'replicad_single.js'))
  // A no-op custom section makes the binary byte-different without changing
  // its code or ABI. The test proves the replacement path, not a source rebuild.
  const label=Buffer.from('traca-test')
  const replaced=Buffer.concat([original,Buffer.from([0,label.length+1,label.length]),label])
  assert.equal(WebAssembly.Module.customSections(new WebAssembly.Module(replaced),'traca-test').length,1)
  await writeFile(path.join(vendorDir,'replicad_single.wasm'),replaced)
  const pinned=await buildOcc({outputDir:stage})
  const baseline=await readFile(path.join(stage,'kernel-occ.js'))
  const sha=await buildOcc({vendorDir,outputDir:stage})
  assert.notEqual(sha,pinned)
  assert.deepEqual(await readFile(path.join(stage,'kernel-occ.js')),baseline)

  const keys=['document','location','goldOccFactory','goldOccWasm']
  const prior=Object.fromEntries(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
  const loads=[]
  const payloads=new Map(await Promise.all(['kernel-occ.js','kernel-occ-wasm.js'].map(async name=>
    [name, await readFile(path.join(stage,name),'utf8')])))
  try{
    globalThis.location={href:pathToFileURL(path.join(stage,'index.html')).href}
    globalThis.document={
      createElement:()=>({remove(){}}),
      head:{append(script){loads.push(script.src);queueMicrotask(()=>{
        try{(0,eval)(payloads.get(script.src));script.onload()}
        catch{script.onerror()}
      })}},
    }
    const {loadGoldSolidKernel}=await import('../src/gold-solid-kernel.js?replacement-test')
    const o=await loadGoldSolidKernel()
    assert.deepEqual(loads,['kernel-occ.js','kernel-occ-wasm.js'])
    assert.ok(Math.abs(volume(o)-24)<1e-8)
    assert.equal(globalThis.goldOccWasm,null)
    assert.equal(await loadGoldSolidKernel(),o)
  }finally{
    for(const k of keys)if(prior[k])Object.defineProperty(globalThis,k,prior[k]);else delete globalThis[k]
  }

  await writeFile(path.join(vendorDir,'replicad_single.wasm'),Buffer.alloc(10))
  await assert.rejects(buildOcc({vendorDir,outputDir:stage}),/WebAssembly vàlid/)
  assert.deepEqual(await readFile(path.join(stage,'kernel-occ.js')),baseline)
  assert.equal(await readFile(path.join(stage,'kernel-occ-wasm.js'),'utf8'),payloads.get('kernel-occ-wasm.js'))
})
