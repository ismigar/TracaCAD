import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {randomUUID,createHash} from 'node:crypto'
import {parseArgs} from 'node:util'

const root=fileURLToPath(new URL('../',import.meta.url))
const bundled=path.join(root,'node_modules','replicad-opencascadejs','dist')
const files=['kernel-occ.js','kernel-occ-wasm.js']

export async function buildOcc({vendorDir=bundled,outputDir=path.join(root,'dist')}={}){
  const [raw,wasm]=await Promise.all([
    readFile(path.join(vendorDir,'replicad_single.js'),'utf8'),
    readFile(path.join(vendorDir,'replicad_single.wasm')),
  ])
  const loader=raw.replaceAll('import.meta.url','globalThis.location.href')
  if(!/export default Module;?\s*$/.test(loader))throw Error('No es reconeix el carregador OpenCascade.')
  if(wasm.length<8 || !WebAssembly.validate(wasm))throw Error('El binari d’OpenCascade no és un WebAssembly vàlid.')
  const output=[
    '(()=>{'+loader.replace(/export default Module;?\s*$/,'globalThis.goldOccFactory=Module;')+'\n})();\n',
    'globalThis.goldOccWasm='+JSON.stringify(wasm.toString('base64'))+';\n',
  ]
  await mkdir(outputDir,{recursive:true})
  const uuid=randomUUID()
  const staging=files.map(name=>path.join(outputDir,'.'+name+'.'+uuid))
  try{
    await Promise.all(staging.map((p,i)=>writeFile(p,output[i],{flag:'wx'})))
    for(let i=0;i<files.length;i++)await rename(staging[i],path.join(outputDir,files[i]))
  }finally{await Promise.all(staging.map(p=>rm(p,{force:true})))}
  return createHash('sha256').update(wasm).digest('hex')
}

if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const {values}=parseArgs({options:{'vendor-dir':{type:'string'},'output-dir':{type:'string'}}})
  const digest=await buildOcc({vendorDir:values['vendor-dir'],outputDir:values['output-dir']})
  console.log('OpenCascade WebAssembly SHA-256: '+digest)
}
