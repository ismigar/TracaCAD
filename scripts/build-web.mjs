import { build } from 'esbuild'
import { buildOcc } from './build-occ.mjs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const resources = path.resolve('dist')
await fs.mkdir(resources, { recursive: true })
for (const name of ['index.html', 'style.css', 'mac-workspace.css', 'rhino-mac-toolbar.css', 'rhino-mac-panel-icons.css'])
  await fs.copyFile(path.join('src', name), path.join(resources, name))
const sequences = await fs.readFile('src/data/oeis.json', 'utf8')
await fs.writeFile(path.join(resources, 'oeis-data.js'), 'globalThis.tracaOeisData=' + sequences + ';')
await fs.copyFile('node_modules/rhino3dm/rhino3dm.min.js', path.join(resources, 'rhino3dm.min.js'))
const geometry9 = await fs.readFile('node_modules/rhino3dm-v9/rhino3dm.min.js', 'utf8')
const binary9 = (await fs.readFile('node_modules/rhino3dm-v9/rhino3dm.wasm')).toString('base64')
await fs.writeFile(
  path.join(resources, 'kernel9.js'),
  '(()=>{' +
    geometry9 +
    '\n;window.rhino3dm9=rhino3dm;window.kernelFiles9=' +
    JSON.stringify(binary9) +
    ';})();',
)
await buildOcc({outputDir:resources})
const wasm = {}
for (const [key, p] of [
  ['rhino', 'rhino3dm/rhino3dm'],
  ['manifold', 'manifold-3d/manifold'],
])
  wasm[key] = (await fs.readFile('node_modules/' + p + '.wasm')).toString('base64')
await fs.writeFile(
  path.join(resources, 'kernels.js'),
  'window.kernelFiles=' + JSON.stringify(wasm) + ';',
)
const bundleResult=await build({
  metafile: true,
  entryPoints: ['src/app.js'],
  outfile: path.join(resources, 'app.js'),
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: 'safari16.4',
  define: { 'import.meta.url': '"file:///traca-offline/"' },
  external: ['node:*'],
})
const licenseDir = path.join(resources, 'Licenses')
await fs.mkdir(licenseDir, { recursive: true })
await fs.cp('licenses', licenseDir, { recursive: true })
// In a licensed distribution snapshot carry the licence and scope notice
// alongside the existing third-party terms in browser and desktop packages.
for(const [source,name] of [['LICENSE','TracaCAD-GPL-3.0.txt'],['NOTICE.md','TracaCAD-avisos.txt']]){
  try { await fs.copyFile(source,path.join(licenseDir,name)) }
  catch(error) { if(error.code!=='ENOENT')throw error }
}
const output=Object.values(bundleResult.metafile.outputs).find(item=>item.entryPoint==='src/app.js')
if(!output)throw Error('No s’ha trobat la llista real de dependències distribuïdes.')
const packages=new Set(['replicad-opencascadejs','rhino3dm','rhino3dm-v9'])
for(const [file,usage] of Object.entries(output.inputs)){
  if(!usage.bytesInOutput)continue
  const match=file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)
  if(match)packages.add(match[1])
}
const knownNotice={
  '@nodable/entities':'nodable-entities.txt',
  rhino3dm:'rhino3dm.txt', 'rhino3dm-v9':'rhino3dm.txt',
}
const inventory=[]
// fflate also ships as an independently attributed implementation inside
// Three's addons. Keep its explicit notice even when esbuild credits Three.
packages.add('fflate')
for(const name of [...packages].sort()){
  const pkg=JSON.parse(await fs.readFile(path.join('node_modules',name,'package.json'),'utf8'))
  const dir=path.join('node_modules',name)
  let notice=knownNotice[name]
  if(!notice){
    const files=await fs.readdir(dir)
    const source=files.find(x=>/^(?:license|licence|copying)(?:\.txt|\.md)?$/i.test(x))
    if(!source)throw Error('No s’ha trobat avís de llicència per a '+name)
    notice=name.replaceAll('/','-')+'.txt'
    await fs.copyFile(path.join(dir,source),path.join(licenseDir,notice))
  }
  await fs.access(path.join(licenseDir,notice))
  inventory.push(name+' '+pkg.version+' · '+(pkg.license??'vegeu l’avís')+' · '+notice)
}
await fs.writeFile(path.join(licenseDir,'DependencyInventory.txt'),
  'Dependències de tercers presents a aquesta compilació web de Traça CAD.\n'+
  'Inclou els motors binaris separats i l’avís explícit de fflate.\n\n'+inventory.join('\n')+'\n')
