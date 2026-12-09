import { patchTriangles } from './sculpt-remesh.js'
import { V } from './math.js'

const edge = (a, b) => (a < b ? a + ',' + b : b + ',' + a)
const faceKey = (f) => [...f].sort((a, b) => a - b).join(',')

function pieces(input) {
  const parents = input.map((_, i) => i),
    owner = new Map()
  const find = (i) => {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]]
      i = parents[i]
    }
    return i
  }
  for (const [index, f] of input.entries())
    for (let j = 0; j < f.length; j++) {
      const k = edge(f[j], f[(j + 1) % f.length])
      if (owner.has(k)) parents[find(index)] = find(owner.get(k))
      else owner.set(k, index)
    }
  const groups = new Map()
  for (const [i, f] of input.entries()) {
    const id = find(i)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(f)
  }
  return [...groups.values()]
}

function patchFaceOrder(input, raw, inserted, splits, events) {
  const rank = new Map()
  for (const f of input) for (const i of f) if (!rank.has(i)) rank.set(i, rank.size)
  const extra = []
  const shapes = input
    .map((f) => {
      const tris = patchTriangles(f, raw)
      if (tris.length === 2) extra.push(tris[1])
      return tris[0]
    })
    .concat(extra)
  const faces = [],
    uses = new Map()
  function set(id, next) {
    if (faces[id])
      for (let i = 0; i < 3; i++) {
        const f = faces[id],
          k = edge(f[i], f[(i + 1) % 3])
        uses.get(k)?.delete(id)
      }
    faces[id] = next
    if (next)
      for (let i = 0; i < 3; i++) {
        const k = edge(next[i], next[(i + 1) % 3])
        if (!uses.has(k)) uses.set(k, new Set())
        uses.get(k).add(id)
      }
  }
  const order = (a, b) => {
    const i = rank.get(a),
      j = rank.get(b)
    return Math.min(i, j) * rank.size + Math.max(i, j)
  }
  for (const f of shapes) {
    const priorities = f.map((a, i) => order(a, f[(i + 1) % 3]))
    const i = priorities.indexOf(Math.min(...priorities))
    set(faces.length, [f[i], f[(i + 1) % 3], f[(i + 2) % 3]])
  }
  function pair(a, b) {
    const adjacent = uses.get(edge(a, b))
    if (adjacent?.size !== 2) return null
    let left, right
    for (const id of adjacent) {
      const f = faces[id],
        i = f.indexOf(a)
      if (f[(i + 1) % 3] === b) left = [id, f[(i + 2) % 3]]
      else right = [id, f[(i + 1) % 3]]
    }
    return left && right ? [left, right] : null
  }
  for (const [key, a] of splits) {
    const ends = key.split(',').map(Number),
      b = ends[0] === a ? ends[1] : ends[0]
    const sides = pair(a, b)
    if (!sides) continue
    const [[left, c], [right, d]] = sides,
      m = inserted.get(key)
    set(left, [c, m, b])
    set(right, [d, m, a])
    set(faces.length, [m, c, a])
    set(faces.length, [m, d, b])
  }
  for (const [action, a, b] of events) {
    if (action === 'collapse') {
      const sides = pair(a, b)
      if (!sides) continue
      const [[, c], [, d]] = sides
      const changed = []
      for (const [i, f] of faces.entries()) {
        if (!f?.includes(b)) continue
        if (f.includes(a)) { changed.push([i, null]); continue }
        // When the first halfedge merges with a deleted triangle, its successor
        // becomes the first halfedge of the surviving face.
        const firstMerged = (f[0] === c && f[1] === b) || (f[0] === b && f[1] === d)
        const ordered = firstMerged ? [f[1], f[2], f[0]] : f
        changed.push([i, ordered.map(v => v === b ? a : v)])
      }
      for (const [i, f] of changed) set(i, f)
    } else {
      const sides = pair(a, b)
      if (!sides) continue
      const [[left, c], [right, d]] = sides
      const keepLeft = faces[left][0] === c,
        keepRight = faces[right][0] === d
      set(left, keepLeft ? [c, a, d] : [d, c, a])
      set(right, keepRight ? [d, b, c] : [c, d, b])
    }
  }
  return faces.filter(Boolean)
}

function setContactNormals(mesh, kernel, orderedPieces, outside, sourceNormals, sources, own) {
  const points = own(mesh.vertices()),
    normals = own(mesh.normals()),
    sums = new Map()
  for (const f of outside) for (const i of f) sums.set(i, sourceNormals[sources[i]])
  for (const patch of orderedPieces) {
    const part = own(new kernel.Mesh())
    const vertices = own(part.vertices()),
      faces = own(part.faces()),
      indices = new Map()
    for (const f of patch) {
      const ids = f.map((i) => {
        if (!indices.has(i)) indices.set(i, vertices.add(...points.point3dAt(i)))
        return indices.get(i)
      })
      faces.addTriFace(...ids)
    }
    const local = own(part.normals())
    local.computeNormals()
    for (const [i, j] of indices) {
      const n = local.get(j)
      sums.set(i, sums.has(i) ? V.add(sums.get(i), n) : n)
    }
  }
  for (const [i, n] of sums) normals.set(i, V.unit(n))
}

// A second brush contact visits the previous patch in face order. The first
// edge of each triangle and the slots retained by a split/flip determine which
// edge will be refined next, even when the oriented mesh is otherwise equal.
export function orderContactFaces(mesh, remesh, inside, kernel, sourceNormals, own) {
  const outside = [],
    region = []
  for (const f of remesh.input) (f.every((i) => inside[i]) ? region : outside).push(f)
  const base = remesh.refinement
  const inserted = new Map(base.parents.map(([a, b], i) => [edge(a, b), remesh.raw.length + i]))
  const originalToNew = new Map(remesh.plan.sources.map((source, i) => [source, i]))
  const mapped = (f) => f.map((i) => originalToNew.get(i))
  const outsideFaces = outside.map(mapped)
  const orderedPieces = pieces(region).map((component) =>
    patchFaceOrder(component, remesh.raw, inserted, remesh.quarterEdges, remesh.contactEvents).map(mapped),
  )
  const candidate = outsideFaces.concat(...orderedPieces)
  const present = new Map(remesh.plan.faces.map((f) => [faceKey(f), f]))
  if (candidate.length !== remesh.plan.faces.length || !candidate.every((f) => present.has(faceKey(f))))
    return false
  const faces = own(mesh.faces())
  for (const [i, f] of candidate.entries()) {
    const ok = f.length === 3 ? faces.setTriFace(i, ...f) : faces.setQuadFace(i, ...f)
    if (!ok) throw Error('No s’ha pogut conservar l’ordre de les cares del contacte.')
  }
  setContactNormals(mesh, kernel, orderedPieces, outsideFaces, sourceNormals, remesh.plan.sources, own)
  remesh.plan.faces = candidate
  return true
}
