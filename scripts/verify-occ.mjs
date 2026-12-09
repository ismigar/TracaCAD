// Verify the unmodified OpenCascade payload intended for the release candidate.
// A custom kernel can still be rebuilt; it needs its own provenance record.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const pkg='replicad-opencascadejs', version='1.2.1'
const sha256='a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9'
const hash=b=>createHash('sha256').update(b).digest('hex')
const at=(...parts)=>path.join(root,...parts)
const lock=JSON.parse(await readFile(at('package-lock.json'),'utf8')).packages['node_modules/'+pkg]
const installed=JSON.parse(await readFile(at('node_modules',pkg,'package.json'),'utf8'))
assert.equal(lock?.version,version,'Cal revisar la procedència de la versió fixada al lockfile.')
assert.equal(installed.version,version,'La còpia instal·lada no correspon a la versió auditada.')
const wasm=await readFile(at('node_modules',pkg,'dist','replicad_single.wasm'))
assert.equal(hash(wasm),sha256,'El binari instal·lat no correspon a la còpia auditada.')
const files=process.argv.slice(2)
for(const file of files.length?files:[at('dist','kernel-occ-wasm.js')]){
  const code=await readFile(file,'utf8')
  const match=code.match(/(?:^|\n)globalThis\.goldOccWasm="([A-Za-z0-9+/=]+)";(?:\}\)\(\);)?\s*$/)
  assert.ok(match,'No s’ha trobat el nucli WebAssembly a '+file)
  const payload=Buffer.from(match[1],'base64')
  assert.equal(payload.length,wasm.length,'Longitud de nucli inesperada: '+file)
  assert.equal(hash(payload),sha256,'El paquet no incorpora el mateix nucli auditat: '+file)
  console.log(file+': '+version+' · SHA-256 '+sha256)
}
