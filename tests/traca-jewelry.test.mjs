import test from 'node:test'
import assert from 'node:assert/strict'
import rhino3dm from 'rhino3dm'
import { stoneRow, stoneProngs, stoneBezel } from '../src/graph-traca-jewelry.js'
import { components, outputGeometry, solveGraph } from '../src/graph.js'
import { addGraphGeometry } from '../src/graph-geometry.js'
import { Model } from '../src/model.js'
import { Workbench } from '../src/workbench.js'

function closedMesh(shape) {
  const { vertices, faces } = shape.args[0]
  assert.ok(vertices.every((p) => p.length === 3 && p.every(Number.isFinite)))
  const edges = new Map()
  for (const f of faces) for (let i = 0; i < f.length; i++) {
    const a = f[i], b = f[(i + 1) % f.length]
    assert.ok(a !== b && vertices[a] && vertices[b])
    const key = [a, b].sort((a, b) => a - b).join(':')
    const orientations = edges.get(key) || []
    orientations.push(Math.sign(b - a))
    edges.set(key, orientations)
  }
  for (const directions of edges.values()) {
    assert.equal(directions.length, 2)
    assert.equal(directions[0] + directions[1], 0)
  }
}

test('distribueix centres per distància al llarg de la guia amb marges i sense repetir la costura', () => {
  const [centres, stones] = stoneRow([[0, 0, 0], [4, 0, 0], [4, 8, 0]], 3, 2)
  assert.deepEqual(centres.map(({ p }) => p), [[1, 0, 0], [4, 2, 0], [4, 7, 0]])
  stones.forEach(closedMesh)
  const [closed] = stoneRow([[0,0,0], [10,0,0], [10,10,0], [0,10,0], [0,0,0]], 4, 2)
  assert.deepEqual(closed.map(({p}) => p), [[0,0,0], [10,0,0], [10,10,0], [0,10,0]])
  assert.throws(() => stoneRow([[0, 0, 0], [4, 0, 0]], 3, 2), /solapen/)
  assert.throws(() => stoneRow([[1, 1, 1], [1, 1, 1]], 1, 2), /longitud zero/)
  assert.throws(() => stoneRow([[0, 0, 0], [1, 0, 0]], 1, 2), /no cap/)
})

test('crea grapes tancades i un castó amb un forat i una vora bisellada', () => {
  const prongs = stoneProngs([0, 0, 0], 4, 6, 0.7, 2, 90)
  assert.equal(prongs.length, 6)
  prongs.forEach(closedMesh)
  const bezel = stoneBezel([0, 0, 0], 4, 0.6, 2, 0.2)
  closedMesh(bezel)
  assert.ok(bezel.args[0].vertices.every(([x, y]) => Math.hypot(x, y) >= 2 - 1e-10))
  assert.equal(bezel.args[0].faces.length, 24 * 5)
  assert.equal(stoneBezel([0, 0, 0], 4, 0.6, 2).args[0].faces.length, 24 * 4)
  assert.throws(() => stoneBezel([0, 0, 0], 4, 0.6, 2, 0.6), /més petit/)
  assert.throws(() => stoneProngs([0, 0, 0], 1, 12, 3, 2), /solapen/)
})

test('els nodes de Traça funcionen al graf i creen malles editables que es poden tornar a obrir', async () => {
  const nodes = ['tracaStoneRow', 'tracaStoneProngs', 'tracaStoneBezel'].map((type, i) =>
    ({ id: 'node' + i, type, x: i * 120, y: 0 }))
  const graph = { nodes, links: [1,2].map((i) => ({ from: 'node0', out: 0, to: 'node' + i, input: 0 })) }
  const solved = solveGraph(graph)
  assert.deepEqual([...solved.errors], [])
  assert.ok(nodes.every(({type}) => components[type].category === 'Joieria · Traça'))
  const shapes = nodes.map(({ id }) => outputGeometry(graph, solved, id).filter(({kind}) => kind === 'shape'))
  assert.deepEqual(shapes.map((group) => group.length), [5, 20, 5])
  const r = await rhino3dm()
  const model = new Model(r)
  try {
    shapes.flat().forEach((shape) => addGraphGeometry(model, shape))
    const reopened = r.File3dm.fromByteArray(model.doc.toByteArray())
    const objects = reopened.objects()
    try {
      assert.equal(objects.count, 30)
      for (let i = 0; i < objects.count; i++) {
        const object = objects.get(i), geom = object.geometry()
        try {
          assert.ok(geom instanceof r.Mesh && geom.isValid && geom.isClosed)
        } finally { geom.delete(); object.delete() }
      }
    } finally { reopened.delete.call(objects); reopened.delete() }
  } finally { model.dispose() }
})

test('l’exemple de joieria recalcula la geometria al moure el control de diàmetre', async () => {
  const { readFile } = await import('node:fs/promises')
  const bytes = await readFile(new URL('../Exemples/Joieria-parametrica.tgraph', import.meta.url))
  let graph
  const workbench = { h: { notice() {} }, editor: { replace(g) { graph = g } } }
  assert.equal(await Workbench.prototype.importFile.call(workbench, bytes, 'Joieria-parametrica.tgraph'), true)
  const initial = solveGraph(graph)
  assert.deepEqual([...initial.errors], [])
  assert.equal(outputGeometry(graph, initial).length, 26)
  graph.nodes.find(({id}) => id === 'diameter').params.value = 3
  const edited = solveGraph(graph)
  assert.deepEqual([...edited.errors], [])
  assert.equal(outputGeometry(graph, edited).length, 26)
  assert.notDeepEqual(outputGeometry(graph, edited), outputGeometry(graph, initial))
})

test('els nodes de joieria compten la generació de malles al pressupost local', () => {
  const graph = { nodes: [{ id: 'row', type: 'tracaStoneRow', x: 0, y: 0 }], links: [] }
  const work = { left: 10, consume(n) { if ((this.left -= n) < 0) throw Error('pressupost exhaurit') } }
  assert.match(solveGraph(graph, null, { work }).errors.get('row'), /pressupost exhaurit/)
})
