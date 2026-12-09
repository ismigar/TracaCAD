import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {defaultGdtRow,encodeGdtRows,parseGdtText,gdtDrawing} from '../src/cad-gdt-data.js'

test('els contorns GD&T regenerats mantenen registres, canals i símbols',async()=>{
  const data=await readFile(new URL('../src/gdt-glyphs.json',import.meta.url))
  const notice=await readFile(new URL('../licenses/Y14.5-2018.txt',import.meta.url),'utf8')
  assert.ok(notice.includes(createHash('sha256').update(data).digest('hex')))
  assert.equal(Object.keys(JSON.parse(data)).length,80)
  const base=defaultGdtRow()
  base.datums=[{name:'A',modifier:'mmc'},{name:'B',modifier:''}]
  const parsed=parseGdtText(encodeGdtRows([base],{},true))
  assert.deepEqual(parsed,[base])
  const drawing=gdtDrawing(parsed)
  assert.ok(drawing.width>2000&&drawing.d.startsWith('M'))
  assert.match(drawing.d,/Q-?\d+/)
})
