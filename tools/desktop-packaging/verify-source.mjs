import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const manifest='PROCEDENCIA-CANDIDATA.json'
const expected=JSON.parse(readFileSync(resolve(root,manifest),'utf8')).inventory
const files=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(f=>f&&f!==manifest)
assert.deepEqual(files.sort(),Object.keys(expected).sort(),'El manifest no coincideix amb els fitxers seguits per Git.')
for(const path of files) {
  const digest=createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex')
  assert.equal(digest,expected[path], 'Empremta diferent: '+path)
}
console.log('PASS '+files.length+' empremtes de codi font')
