import test from 'node:test'
import assert from 'node:assert/strict'
import { child, children, chunk, encodeRoot, field, item, pack, parseRoot, unpack } from '../src/gh2-archive.js'
import { encodeGrasshopper2, parseGrasshopper2 } from '../src/gh2-files.js'
import { solveGraph, treeItems } from '../src/graph.js'
import { recoverGraphOriginal } from '../src/graph-original.js'

const ids = {
  source: '6a5a0000-8431-40f3-821c-001000000001',
  listener: '6a5a0000-8431-40f3-821c-001000000002',
  point: '6a5a0000-8431-40f3-821c-001000000003',
  group: '6a5a0000-8431-40f3-821c-001000000004',
  other: '6a5a0000-8431-40f3-821c-001000000005',
}
function edit(record, key, type, value) {
  const pos = record.items.findIndex(f => f.name === key && f.index === -1)
  if (pos < 0) record.items.push(field(key, type, value))
  else record.items[pos] = field(key, type, value)
}
function documentWithBroadcast(duplicate = false) {
  const t = (id, type, params) => ({ id, type, x: 0, y: 0, params })
  const authored = {
    name: 'Mostra sintètica del projecte',
    nodes: [
      t(ids.source, 'number', {value: 7}),
      t(ids.listener, 'number', {}),
      t(ids.point, 'pointXYZ', {}),
      t(ids.group, 'number', {}),
      ...(duplicate ? [t(ids.other, 'number', {value: 9})] : []),
    ],
    links: [{from: ids.listener, out: 0, to: ids.point, input: 0}],
  }
  const {entries} = unpack(encodeGrasshopper2(authored))
  const doc = parseRoot(entries['Document.root'])
  const byId = new Map(children(child(doc, 'Objects'), 'blob').map(b => [item(child(b, 'obj'), 'id'), b]))
  const into = (id, className, typeId, nick) => {
    const blob = byId.get(id)
    edit(blob, 'name', 16384, className)
    const target = child(blob, 'obj')
    edit(target, '__ioid', 128, typeId)
    edit(target, 'UserName', 16384, nick)
    return target
  }
  for (const id of [ids.source, ...(duplicate ? [ids.other] : [])])
    into(id, 'Grasshopper2.Parameters.Special.Shout', '00000000-0f71-4e41-9379-bbc5c94e3bfb', 'dada')
  into(ids.listener, 'Grasshopper2.Parameters.Special.Listen', '00000000-0400-48a6-95da-69f309009e06', 'dada')
  const group = into(ids.group, 'Grasshopper2.SpecialObjects.GroupObject', '00000000-a510-4750-84a8-2494cf1a3b17', 'Grup propi')
  edit(group, 'Content', -128, [ids.source, ids.listener])
  entries['Document.root'] = encodeRoot(doc)
  return pack(entries)
}

test('GH2: conserva membres d’un grup i la connexió sense fils entre portadors de dades', () => {
  const source = documentWithBroadcast()
  const g = parseGrasshopper2(source, 'Mostra.ghz')
  assert.deepEqual(g.nodes.find(n => n.id === ids.group).params.members, [ids.source, ids.listener])
  assert.equal(g.nodes.find(n => n.id === ids.group).type, 'group')
  assert.deepEqual(g.links.find(l => l.gh2Wireless), {from: ids.source, out: 0, to: ids.listener, input: 0, gh2Wireless: true})
  const solved = solveGraph(g)
  assert.deepEqual([...solved.errors], [])
  assert.deepEqual(treeItems(solved.results.get(ids.point)[0])[0].p, [7, 0, 0])
  assert.deepEqual(recoverGraphOriginal(g).bytes, source)
})

test('GH2: un receptor amb dos emissors candidats no recull dades arbitràries', () => {
  const source = documentWithBroadcast(true)
  const g = parseGrasshopper2(source, 'Ambigua.ghz')
  assert.equal(g.links.some(l => l.gh2Wireless), false)
  assert.equal(g.nodes.find(n => n.id === ids.listener).type, 'unsupported')
  assert.deepEqual(recoverGraphOriginal(g).bytes, source)
})

const shape = (op, args) => ({kind: 'shape', op, args})
const line = shape('Line', [[0, 0, 0], [10, 0, 0]])
const point = p => ({ kind: 'point', p })
const vector = v => ({ kind: 'vector', v })
function compute(type, defaults){
  const graph = {name: 'Mostra pròpia', nodes: [{id: type, type, x: 0, y: 0, params: {defaults}}], links: []}
  const out = solveGraph(graph)
  assert.deepEqual([...out.errors], [])
  return out.results.get(type).map(treeItems)
}
test('GH2: desplaça punts, avalua una recta i extreu els vèrtexs d’una malla pròpia', () => {
  const [moved, xf] = compute('gh2Move', [point([1, 2, 3]), vector([10, -1, 0])])
  assert.deepEqual(moved, [point([11, 1, 3])])
  assert.deepEqual(xf[0].matrix, [[1,0,0,10],[0,1,0,-1],[0,0,1,0],[0,0,0,1]])
  const [noShape, position] = compute('gh2Move', [undefined, vector([1, 2, 3])])
  assert.deepEqual(noShape, [null])
  assert.deepEqual(position[0].matrix[2], [0,0,1,3])
  const [pt, tangent, locus] = compute('gh2EvaluateLength', [line, 0.3, true])
  assert.deepEqual(pt, [point([3, 0, 0])])
  assert.deepEqual(tangent, [vector([1, 0, 0])])
  assert.equal(locus[0].kind, 'gh2Locus')
  const vertices = [[0,0,0],[1,0,0],[0,1,0]]
  const [positions, normals, colours] = compute('gh2MeshVertices', [shape('PolygonMesh', [{vertices,faces:[[0,1,2]]}])])
  assert.deepEqual(positions, vertices.map(point))
  assert.deepEqual(normals, vertices.map(() => vector([0,0,1])))
  assert.deepEqual(colours, [])
})

test('GH2: les llistes de valors no perden l’ordre ni les branques', () => {
  const picked = { branches: [{path:[2,1],items:[3,7]}, {path:[2,4],items:[11]}] }
  for (const type of ['gh2Preset','gh2ValueList']) {
    const g = {name: 'Prova llista pròpia', nodes: [{id: 'picked', type, x: 0, y: 0, params: {defaults: {0: picked}}}], links: []}
    const result = solveGraph(g)
    assert.deepEqual([...result.errors], [])
    assert.deepEqual(result.results.get('picked'), [picked])
  }
})


test('GH2: una cadena conserva el graf interior i les fronteres sense carregar connectors', () => {
  const num = (id, value) => ({ id, type: 'number', x: 0, y: 0, params: {value} })
  const pt = (id) => ({ id, type: 'pointXYZ', x: 50, y: 0, params: {defaults:[3, 5, 7]} })
  const outer = {
    name: 'Cadena pròpia', nodes: [num(ids.source, 11), pt(ids.point)],
    links: [{from: ids.source, out: 0, to: ids.point, input: 0}],
  }
  const {entries} = unpack(encodeGrasshopper2(outer))
  const doc = parseRoot(entries['Document.root'])
  const blob = children(child(doc, 'Objects'), 'blob')[1]
  assert.equal(item(child(blob, 'obj'), 'id'), ids.point)
  edit(blob, 'name', 16384, 'Grasshopper2.Components.Standard.Chain')
  edit(blob, 'pId', 128, '00000000-390c-4df5-8778-eca7227dc7cb')
  const obj = child(blob, 'obj')
  edit(obj, '__ioid', 128, '00000000-3baf-4e2d-8f59-4be3e23087bf')
  const {entries: inside} = unpack(encodeGrasshopper2({name:'Interior',nodes:[pt(ids.other)],links:[]}))
  const inner = child(parseRoot(inside['Document.root']), 'Objects')
  obj.children.push(chunk('Chain', inner.items, inner.children))
  edit(obj, 'LeadingObject', 128, ids.other)
  edit(obj, 'TrailingObject', 128, ids.other)
  entries['Document.root'] = encodeRoot(doc)
  const bytes = pack(entries)
  const graph = parseGrasshopper2(bytes, 'Cadena.ghz')
  const chain = graph.nodes.find(n=>n.id===ids.point)
  assert.equal(chain.type, 'gh2Cluster')
  assert.equal(chain.params.definition.nodes.length, 5)
  assert.equal(chain.params.definition.links.length, 4)
  assert.deepEqual(recoverGraphOriginal(graph).bytes, bytes)
})
