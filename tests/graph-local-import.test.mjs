import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGraphJSON, stringifyGraph } from '../src/graph-json.js'
import { encodeGraphGHX } from '../src/ghx-write.js'
import {
  canRecoverGraphOriginal, retainGraphOriginal, recoverGraphOriginal, graphImportCoverage,
} from '../src/graph-original.js'

test('conserva els bytes i els cables d’un graf importat amb un bloc desconegut', () => {
  const authored = {
    name: 'Author-created fixture',
    nodes: [
      { id: 'value', type: 'number', x: 0, y: 0, params: { value: 3 } },
      { id: 'viewer', type: 'pointXYZ', x: 80, y: 0, params: {} },
    ],
    links: [{ from: 'value', out: 0, to: 'viewer', input: 0 }],
  }
  const xml = new TextDecoder().decode(encodeGraphGHX(authored))
  const guid = /<item name="GUID" [^>]+>([a-f0-9-]{36})<\/item>/ig
  const entries = [...xml.matchAll(guid)]
  assert.ok(entries.length >= 2)
  const altered = xml.replace(entries[1][0], entries[1][0].replace(entries[1][1], 'deadbeef-beef-4dad-abcd-000000000001'))
  const original = new TextEncoder().encode(altered)
  const graph = {
    ...authored, nodes: authored.nodes.map(n => n.id === 'viewer' ? { ...n, type: 'unsupported' } : n),
  }
  graph.importedOriginal = retainGraphOriginal(original, 'C:\\Proves\\Prova.ghx', 'ghx')
  const saved = parseGraphJSON(stringifyGraph(graph))
  assert.equal(saved.nodes.length, 2)
  assert.equal(saved.links.length, 1)
  assert.equal(graphImportCoverage(saved).unsupported.length, 1)
  assert.deepEqual(recoverGraphOriginal(saved), { bytes: original, name: 'Prova.ghx', format: 'ghx' })
})

test('recupera els bytes d’un GHZ des de la font existent sense duplicar-la', () => {
  const bytes = Uint8Array.of(0, 0x80, 0xff)
  const example = { gh2Source: { archive: 'AID/', fileName: 'Prova GH2' }, nodes: [] }
  assert.deepEqual(recoverGraphOriginal(example), { bytes, name: 'Prova GH2.ghz', format: 'ghz' })
  assert.equal(canRecoverGraphOriginal({}), false)
  assert.throws(() => recoverGraphOriginal({}), /original recuperable/)
})
