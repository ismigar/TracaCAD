import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { planLocalRender } from '../scripts/render-blender.mjs'

const cli=fileURLToPath(new URL('../scripts/render-blender.mjs',import.meta.url))
const run=promisify(execFile)
const camera={eye:[3,3,3],target:[0,0,0],up:[0,0,1],shift:[0,0],span:4,fov:37,perspective:true}
const packet=()=>({format:'traca.cycles.v1', scene:{objects:[{material:{},meshes:[],paths:[],points:[[1,0,0]]}],
  camera,center:[0,0,0],size:1,groundZ:0,metersPerUnit:.001,lights:[],textures:{},settings:{samples:2,width:32,height:32,transparent:true}}})

async function workspace(t){
  const dir=await mkdtemp(path.join(tmpdir(),'traca-test-render-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const filename=path.join(dir,'source.traca-render.json')
  return {dir,filename,save: data=>writeFile(filename,JSON.stringify(data))}
}

test('external textures are resolved only inside the selected texture folder',async t=>{
  const {dir,filename,save}=await workspace(t), payload=packet()
  payload.scene.textures.wood={local:'C:\\User\\Textures\\wood.png'}
  await save(payload)
  const textures=path.join(dir,'textures'), out=path.join(dir,'output.png')
  await mkdir(textures)
  await assert.rejects(planLocalRender(filename,out),/Falta una textura externa: wood\.png/)
  const outside=path.join(dir,'outside.png')
  await writeFile(outside,'outside')
  await symlink(outside,path.join(textures,'wood.png'))
  await assert.rejects(planLocalRender(filename,out,textures),/carpeta autoritzada/)
  await rm(path.join(textures,'wood.png'))
  await writeFile(path.join(textures,'wood.png'),'inside')
  const result=await planLocalRender(filename,out,textures)
  assert.equal(result.scene.textures.wood.data,Buffer.from('inside').toString('base64'))
})

test('custom mesh channels and unsafe or duplicate batch file names are rejected',async t=>{
  const {dir,filename,save}=await workspace(t), payload=packet()
  payload.scene.objects[0].material.customMeshChannels={2:{id:'abc'}}
  await save(payload)
  await assert.rejects(planLocalRender(filename,path.join(dir,'out.png')),/nucli natiu/)
  delete payload.scene.objects[0].material.customMeshChannels
  payload.jobs=[{name:'../outside',camera}]
  await save(payload)
  await assert.rejects(planLocalRender(filename,dir),/sortida invàlid/)
  payload.jobs=[{name:'Vista',camera},{name:'vista',camera}]
  await save(payload)
  await assert.rejects(planLocalRender(filename,dir),/mateix nom/)
  payload.jobs.pop()
  await save(payload)
  assert.equal((await planLocalRender(filename,dir)).entries[0].file,path.join(await realpath(dir),'Vista.png'))
})

test('CLI hands off a local scene using trusted script and does not replace existing output', {skip:process.platform==='win32'}, async t=>{
  const {dir,filename,save}=await workspace(t)
  const executable=path.join(dir,'blender-test'), out=path.join(dir,'final.png')
  await save(packet())
  // Stand-in executable tests the process boundary, not the Cycles render engine.
  await writeFile(executable,'#!'+process.execPath+`\nconst fs=require('node:fs');const a=process.argv.slice(2);
if (!a.includes('--disable-autoexec') || !a.includes('--offline-mode') || !a[a.indexOf('--python')+1].endsWith('render-cycles.py')) process.exit(2);
const [,input,out]=a.slice(a.indexOf('--')); const scene=JSON.parse(fs.readFileSync(input));
if (!scene.objects?.length || input.includes('source.traca-render.json')) process.exit(3);
fs.writeFileSync(out,Buffer.from([137,80,78,71,13,10,26,10]));`,{mode:0o700})
  const result=await run(process.execPath,[cli,filename,out,'--blender',executable])
  assert.match(result.stdout,/PNG desat/)
  assert.equal((await readFile(out)).length,8)
  await assert.rejects(run(process.execPath,[cli,filename,out,'--blender',executable]),/Ja existeix/)
})
