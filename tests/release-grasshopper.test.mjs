import test from 'node:test'
import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { child, children, encodeRoot, item, pack, parseRoot, unpack } from '../src/gh2-archive.js'
import { encodeGrasshopper2, parseGrasshopper2 } from '../src/gh2-files.js'
import { componentFor, solveGraph } from '../src/graph.js'
import { graphImportCoverage, recoverGraphOriginal } from '../src/graph-original.js'

const authored = {
  name: 'Prova pròpia de fil i punt',
  nodes: [
    { id: 'value', type: 'number', x: 0, y: 0, params: { value: 4 } },
    { id: 'point', type: 'pointXYZ', x: 80, y: 0, params: {} },
    { id: 'panel', type: 'gh2Panel', x: 160, y: 0, params: {} },
  ],
  links: [
    { from: 'value', out: 0, to: 'point', input: 0 },
    { from: 'point', out: 0, to: 'panel', input: 0 },
  ],
}

test('GHZ de creació pròpia: un valor alimenta un punt i conserva els dos cables', () => {
  const byteFile = encodeGrasshopper2(authored)
  const graph = parseGrasshopper2(byteFile, 'Punt.ghz')
  assert.equal(graph.nodes.length, 3)
  assert.equal(graph.links.length, 2)
  assert.equal(graphImportCoverage(graph).unsupported.length, 0)
  const point = graph.nodes.find(n => n.type === 'pointXYZ')
  const solved = solveGraph(graph)
  assert.equal(solved.errors.size, 0)
  assert.deepEqual(solved.results.get(point.id)[0].branches[0].items[0].p, [4, 0, 0])
  assert.deepEqual(encodeGrasshopper2(graph), byteFile)
})

test('Un node GHZ desconegut conserva tots dos cables i l’original sense canvis', () => {
  const { entries } = unpack(encodeGrasshopper2(authored))
  const document = parseRoot(entries['Document.root'])
  const objects = children(child(document, 'Objects'), 'blob')
  const blob = objects.find(value => item(value, 'name') === 'VectorComponents.Points.PointFromXyz')
  assert.ok(blob)
  const field = child(blob, "obj").items.find(field => field.name === "__ioid")
  field.value = "deadbeef-beef-4dad-abcd-000000000001"
  delete field.raw
  entries['Document.root'] = encodeRoot(document)
  const unknownFile = pack(entries)
  const graph = parseGrasshopper2(unknownFile, 'Prova.ghz')
  assert.equal(graph.nodes.length, 3)
  assert.equal(graph.links.length, 2)
  const [unmapped] = graphImportCoverage(graph).unsupported
  assert.ok(unmapped)
  assert.equal(graphImportCoverage(graph).unsupported.length, 1)
  assert.match(solveGraph(graph).errors.get(unmapped.id), /sense implementació/)
  assert.deepEqual(recoverGraphOriginal(graph), { bytes: unknownFile, name: 'Prova.ghz', format: 'ghz' })
  assert.deepEqual(encodeGrasshopper2(graph), unknownFile)
})

const releaseModule = new URL('../src/release-compiled-gh.js', import.meta.url)
const release = await access(releaseModule).then(() => import(releaseModule), err => {
  if (err.code !== 'ENOENT') throw err
  return null
})
test('El perfil de distribució no inspecciona el binari ni reactiva un connector desat', {
  skip: !release && 'Només a la còpia de distribució',
}, () => {
  const data = new Proxy({}, { get: () => { throw Error('S’ha intentat llegir el binari') } })
  for (const name of ['Prova.gha', 'Prova.rhp']) {
    const report = release.parseCompiledPlugin(data, name)
    assert.equal(report.manifest, null)
    assert.deepEqual(report.accepted, [])
    assert.match(report.unsupported[0].reason, /no carrega connectors compilats/)
  }
  const registry = { component: () => { throw Error('No ha de consultar un connector compilat desat') } }
  assert.equal(componentFor({type: 'gha.example/unknown', params: {}}, registry).unsupported, true)
})
