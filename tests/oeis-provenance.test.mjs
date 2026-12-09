import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {prepareSequenceCatalog,sequenceLookup} from '../src/gh2-oeis.js'

test('la còpia local OEIS coincideix amb l’empremta del seu origen i permet consultes sense xarxa',async()=>{
  const data=await readFile(new URL('../src/data/oeis.json',import.meta.url))
  const recipe=JSON.parse(await readFile(new URL('../src/data/oeis-provenance.json',import.meta.url),'utf8'))
  assert.equal(createHash('sha256').update(data).digest('hex'),recipe.outputSha256)
  await prepareSequenceCatalog()
  const [name, terms]=sequenceLookup([45])
  assert.match(name,/Fibonacci/)
  assert.deepEqual(terms.slice(0,9),[0,1,1,2,3,5,8,13,21])
  const [col,titleTerms]=sequenceLookup([1])
  assert.match(col,/groups/)
  assert.deepEqual(titleTerms.slice(0,4),[0,1,1,1])
})
