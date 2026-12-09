import { V } from './math.js'
import { meshShape, meshData } from './gh2-mesh-data.js'
import { scalarAt } from './gh2-fields.js'
import { triangles17 } from './gh2-sampling17.js'
import { triangleTree, closestTriangle } from './cad-spatial-query.js'
import { meshLinks, collapseHalfedge, flipHalfedge } from './sculpt-halfedge.js'
import { splitTriangle } from './sculpt-remesh.js'
import { shape } from './graph-gh2-geometry.js'
const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a)
const midpoint = (a, b) => V.mul(V.add(a, b), 0.5)
const normal = (vs, f) => V.unit(V.cross(V.sub(vs[f[1]], vs[f[0]]), V.sub(vs[f[2]], vs[f[0]])))
const center = (pts) => V.mul(pts.reduce(V.add, [0, 0, 0]), 1 / pts.length)
function dual(vs, faces) {
  const links = meshLinks(vs, faces),
    facePoints = faces.map((f) => center(f.map((i) => vs[i]))),
    vertices = facePoints.slice(),
    triangles = [],
    cellFaces = [],
    mid = new Map()
  for (const [i, fids] of links.incident.entries()) {
    if (!fids.length) continue
    const p = vs[i],
      n = V.unit(fids.map((j) => normal(vs, faces[j])).reduce(V.add, [0, 0, 0])),
      x = V.unit(V.sub(facePoints[fids[0]], p)),
      y = V.cross(n, x),
      ring = [...fids]
    if (links.boundary.has(i)) {
      for (const k of links.neighbors[i])
        if (links.edges.get(key(i, k)).uses.length === 1) {
          const id = key(i, k)
          if (!mid.has(id)) {
            mid.set(id, vertices.length)
            vertices.push(midpoint(p, vs[k]))
          }
          ring.push(mid.get(id))
        }
    }
    const angular = (v) => {
      const d = V.sub(vertices[v], p)
      return Math.atan2(V.dot(d, y), V.dot(d, x))
    }
    ring.sort((a, b) => angular(a) - angular(b))
    const ds = ring.map(angular)
    let start = 0,
      largest = -1
    if (links.boundary.has(i)) {
      for (let j = 0; j < ring.length; j++) {
        const gap = (ds[(j + 1) % ring.length] - ds[j] + 2 * Math.PI) % (2 * Math.PI)
        if (gap > largest) {
          largest = gap
          start = (j + 1) % ring.length
        }
      }
    }
    const poly = ring.slice(start).concat(ring.slice(0, start)),
      k = vertices.length
    vertices.push(links.boundary.has(i) ? p : center(ring.map((n) => vertices[n])))
    const count = links.boundary.has(i) ? poly.length - 1 : poly.length,
      cell = []
    for (let j = 0; j < count; j++) {
      cell.push(triangles.length)
      triangles.push([k, poly[j], poly[(j + 1) % poly.length]])
    }
    cellFaces.push(cell)
  }
  return meshShape({ vertices, faces: triangles, cellFaces })
}
export function triRemesh([input, sharp, curves, points, length, iterations], p) {
  if (curves?.length || points?.length)
    throw Error(
      'La remalla amb corbes o punts de restricció addicionals requereix la projecció d’aquestes restriccions.',
    )
  if (!Number.isInteger(iterations) || iterations < 0 || iterations > 100)
    throw Error('Les iteracions de remalla han de ser entre 0 i 100.')
  const m = meshData(input, p)
  if (!m.faces.length) throw Error('La remalla exigeix una malla no buida.')
  let vs = m.vertices.map((q) => q.slice()),
    faces = triangles17(m).map((f) => f.slice())
  const base = triangleTree({ meshes: [{ position: vs.flat(), index: faces.flat() }] }),
    pull = (q) => closestTriangle(base, q).p
  const target = (q) => {
    const t = typeof length === 'number' ? length : scalarAt(length, q)
    if (!(t > 0) || !Number.isFinite(t)) throw Error('La longitud objectiu ha de ser finita i positiva.')
    return t
  }
  const featureEdges = (links) =>
    new Set(
      [...links.edges].flatMap(([k, e]) =>
        e.uses.length === 1 ||
        (sharp &&
          e.uses.length === 2 &&
          V.dot(normal(vs, faces[e.uses[0].fi]), normal(vs, faces[e.uses[1].fi])) < Math.cos(Math.PI / 6))
          ? [k]
          : [],
      ),
    )
  let features = featureEdges(meshLinks(vs, faces))
  for (let it = 0; it < iterations; it++) {
    let t = meshLinks(vs, faces)
    const split = new Map()
    for (const [k, e] of t.edges) {
      const q = midpoint(vs[e.a], vs[e.b])
      if (V.dist(vs[e.a], vs[e.b]) <= 1.333333 * target(q)) continue
      const i = vs.length
      split.set(k, i)
      vs.push(features.has(k) ? q : pull(q))
      if (features.delete(k)) {
        features.add(key(e.a, i))
        features.add(key(i, e.b))
      }
    }
    if (split.size) faces = faces.flatMap((f) => splitTriangle(f, (a, b) => split.get(key(a, b)), vs))
    if (faces.length > 120000) throw Error('La remalla excedeix els límits de resolució.')
    t = meshLinks(vs, faces)
    const anchors = new Set([...features].flatMap((k) => k.split(',').map(Number))),
      busy = new Set(),
      short = []
    for (const e of t.edges.values())
      if (!anchors.has(e.a) && !anchors.has(e.b)) {
        const ratio = V.dist(vs[e.a], vs[e.b]) / target(midpoint(vs[e.a], vs[e.b]))
        if (ratio < 0.8) short.push([ratio, e])
      }
    short.sort((a, b) => a[0] - b[0])
    for (const [, e] of short) {
      const ids = [e.a, e.b, ...t.neighbors[e.a], ...t.neighbors[e.b]]
      if (ids.some((i) => busy.has(i))) continue
      if (collapseHalfedge(vs, faces, t, e.a, e.b)) {
        vs[e.a] = pull(midpoint(vs[e.a], vs[e.b]))
        ids.forEach((i) => busy.add(i))
      }
    }
    faces = faces.filter(Boolean)
    t = meshLinks(vs, faces)
    busy.clear()
    for (const [k, e] of t.edges) {
      if (features.has(k) || e.uses.length !== 2) continue
      const patch = e.uses.flatMap((v) => faces[v.fi])
      if (patch.some((i) => busy.has(i))) continue
      if (flipHalfedge(vs, faces, t, e, true)) patch.forEach((i) => busy.add(i))
    }
    t = meshLinks(vs, faces)
    const old = vs.slice()
    for (let i = 0; i < vs.length; i++) {
      if (!t.incident[i].length || anchors.has(i) || t.boundary.has(i)) continue
      const nb = [...t.neighbors[i]],
        n = V.unit(t.incident[i].map((j) => normal(old, faces[j])).reduce(V.add, [0, 0, 0])),
        d = V.sub(center(nb.map((j) => old[j])), old[i]),
        q = pull(V.add(old[i], V.mul(V.sub(d, V.mul(n, V.dot(d, n))), 0.8)))
      const original = vs[i]
      vs[i] = q
      if (t.incident[i].some((j) => V.dot(normal(vs, faces[j]), normal(old, faces[j])) <= 0)) vs[i] = original
    }
  }
  const used = new Map(),
    coords = [],
    fout = faces.map((f) =>
      f.map((i) => {
        if (!used.has(i)) {
          used.set(i, coords.length)
          coords.push(vs[i])
        }
        return used.get(i)
      }),
    )
  const edges = [...features]
    .map((k) => k.split(',').map(Number))
    .filter(([a, b]) => used.has(a) && used.has(b))
    .map(([a, b]) => shape('Line', [vs[a], vs[b]]))
  return [meshShape({ vertices: coords, faces: fout }), dual(coords, fout), edges]
}
