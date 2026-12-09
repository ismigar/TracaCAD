import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp, mkdir, writeFile, readFile, cp, rm} from 'node:fs/promises'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {buildOcc} from '../../scripts/build-occ.mjs'

const [vendor, ...webs] = process.argv.slice(2)
if(!vendor || !webs.length) throw Error('Ús: node verify-packaged-occ.mjs VENDOR DIRECTORI-TRACA-WEB [...]')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const wasmName = 'kernel-occ-wasm.js', jsName = 'kernel-occ.js'
const pinned = 'a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9'
const hashPayload = async dir => {
  const match = (await readFile(path.join(dir,wasmName),'utf8')).match(/^globalThis\.goldOccWasm="([A-Za-z0-9+/=]+)";\n$/)
  assert.ok(match, 'Embolcall WASM de Traça desconegut')
  return sha(Buffer.from(match[1],'base64'))
}
const scratch = await mkdtemp(path.join(tmpdir(),'traca-occ-package-'))
try {
  const raw = await readFile(path.join(vendor,'replicad_single.wasm'))
  assert.equal(sha(raw), pinned, 'La font reconstruïda no coincideix amb el WebAssembly fixat')
  const baseline = path.join(scratch,'rebuilt')
  assert.equal(await buildOcc({vendorDir:vendor,outputDir:baseline}),pinned)
  const modified = path.join(scratch,'modified')
  await mkdir(modified)
  await cp(path.join(vendor,'replicad_single.js'),path.join(modified,'replicad_single.js'))
  // A no-op custom section proves that a *different* WASM actually runs.
  const label = Buffer.from('traca-package')
  const variant = Buffer.concat([raw,Buffer.from([0,label.length+1,label.length]),label])
  assert.equal(WebAssembly.Module.customSections(new WebAssembly.Module(variant),'traca-package').length,1)
  await writeFile(path.join(modified,'replicad_single.wasm'),variant)
  for(const [i,input] of webs.entries()){
    const source = path.resolve(input), dir = path.join(scratch,'package-'+i)
    assert.equal(await hashPayload(source),pinned)
    for(const name of [wasmName,jsName])
      assert.deepEqual(await readFile(path.join(source,name)),await readFile(path.join(baseline,name)),name)
    await cp(source,dir,{recursive:true})
    assert.notEqual(await buildOcc({vendorDir:modified,outputDir:dir}),pinned)
    assert.equal(await hashPayload(dir),sha(variant))
    const loaded = []
    const payload = new Map(await Promise.all([jsName,wasmName].map(async name =>
      [name,await readFile(path.join(dir,name),'utf8')])))
    try{
      globalThis.location = {href:pathToFileURL(path.join(dir,'index.html')).href}
      globalThis.document = {
        createElement:()=>({remove(){}}),
        head:{append(script){loaded.push(script.src);queueMicrotask(()=>{
          try{(0,eval)(payload.get(script.src));script.onload()}
          catch{script.onerror()}
        })}},
      }
      const {loadGoldSolidKernel} = await import('../../src/gold-solid-kernel.js?package='+i)
      const oc = await loadGoldSolidKernel()
      assert.deepEqual(loaded,[jsName,wasmName])
      const box = new oc.BRepPrimAPI_MakeBox(2,3,4)
      const shape = box.Shape(), props = new oc.GProp_GProps()
      try{
        oc.BRepGProp.VolumeProperties(shape,props,true,false,false)
        assert.ok(Math.abs(props.Mass()-24)<1e-8)
      }finally{props.delete();shape.delete();box.delete()}
    }finally{
      for(const key of ['location','document','goldOccFactory','goldOccWasm'])delete globalThis[key]
    }
    assert.equal(await hashPayload(source),pinned,'El paquet original no s’ha de modificar')
    console.log(JSON.stringify({input,original:pinned,replaced:sha(variant),volume:24}))
  }
}finally{await rm(scratch,{recursive:true,force:true})}
