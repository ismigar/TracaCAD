// Builds a *private preview distribution*, not a publisher.
import { execFileSync } from 'node:child_process'
import { cp, mkdir, writeFile, readdir, lstat, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const [destination, ...rest] = process.argv.slice(2)
if(!destination || rest.length) throw Error('Ús: node scripts/package-preview.mjs /carpeta-nova')
const out=path.resolve(destination)
const staticFiles=['app.js','index.html','kernel-occ.js','kernel-occ-wasm.js','kernel9.js','kernels.js',
  'mac-workspace.css','oeis-data.js','rhino-mac-panel-icons.css','rhino-mac-toolbar.css',
  'rhino3dm.min.js','style.css']
const from=(...parts)=>path.join(root,...parts)
for(const name of staticFiles) if(!(await lstat(from('dist',name))).isFile())
  throw Error('Falta el fitxer de compilació: '+name)
for(const name of await readdir(from('dist','Licenses'))) {
  if(!name.endsWith('.txt') || !(await lstat(from('dist','Licenses',name))).isFile())
    throw Error('Fitxer inesperat al directori de llicències: '+name)
}
await mkdir(out)
await mkdir(path.join(out,'dist'))
for(const name of staticFiles) await cp(from('dist',name),path.join(out,'dist',name))
await cp(from('dist','Licenses'),path.join(out,'dist','Licenses'),{recursive:true})
for(const [source, target] of [
  ['scripts/start-preview.py','start-preview.py'],['scripts/render-blender.mjs','render-blender.mjs'],
  ['scripts/render-cycles.py','render-cycles.py'],
  ['Exemples/Joieria-parametrica.tgraph','Joieria-parametrica.tgraph'],
  ['docs/compatibilitat-3dm.md','Compatibilitat Rhino 8.md'],
]) await cp(from(...source.split('/')),path.join(out,target))
await writeFile(path.join(out,'Render amb Blender.md'),
  (await readFile(from('docs','render-blender.md'),'utf8')).replaceAll('scripts/render-blender.mjs','render-blender.mjs'))
execFileSync(process.execPath,[from('scripts','make-rhino8-loft-proof.mjs'),path.join(out,'Prova Rhino 8')])
await writeFile(path.join(out,'Obre Traça CAD.command'),
  '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec python3 start-preview.py\n',{mode:0o755})
await writeFile(path.join(out,'Llegeix-me.txt'),
  'Traça CAD · còpia de prova privada (no redistribuir)\n\n'+
  'Obre «Obre Traça CAD.command» al Mac, o executa python3 start-preview.py.\n'+
  'La terminal mostra l’adreça local fixa. Tanca-la per aturar la còpia.\n'+
  'El render amb Blender és opcional i es fa amb node render-blender.mjs.\n'+
  'Obre Joieria-parametrica.tgraph al panell de grafs per provar les eines de joieria.\n')
