import { Triangle, Vector3 } from 'three'
import { V } from './math.js'
import { geometryFor } from './display.js'
const machine = 1e-12
export function rayTriangle(o, d, a, b, c, eps = machine) {
  const e1 = V.sub(b, a),
    e2 = V.sub(c, a),
    h = V.cross(d, e2),
    det = V.dot(e1, h)
  if (Math.abs(det) < machine * Math.max(1e-15, Math.hypot(...e1) * Math.hypot(...e2))) return null
  const q = V.sub(o, a),
    u = V.dot(q, h) / det
  if (u < -eps || u > 1 + eps) return null
  const k = V.cross(q, e1),
    v = V.dot(d, k) / det
  if (v < -eps || u + v > 1 + eps) return null
  return V.dot(e2, k) / det
}
const minPoint = (a, b) => a.map((x, i) => Math.min(x, b[i])),
  maxPoint = (a, b) => a.map((x, i) => Math.max(x, b[i]))
export function triangleTree(data) {
  const triangles = [],
    handles = []
  for (const m of data.meshes) {
    const vertices = Array.from({ length: m.position.length / 3 }, (_, i) => [
      m.position[3 * i],
      m.position[3 * i + 1],
      m.position[3 * i + 2],
    ])
    handles.push(vertices)
    for (let i = 0; i < m.index.length; i += 3) {
      const ids = [m.index[i], m.index[i + 1], m.index[i + 2]],
        p = ids.map((j) => vertices[j]),
        min = p.reduce(minPoint),
        max = p.reduce(maxPoint),
        n = V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0]))
      if (Math.hypot(...n) < 1e-16) continue
      triangles.push({
        p,
        ids,
        face: m.faceIndex ?? m.triangleFaces?.[i / 3] ?? 0,
        min,
        max,
        mid: V.mul(V.add(min, max), 0.5),
        n: V.unit(n),
      })
    }
  }
  if (triangles.length > 600000)
    throw Error('El model supera el límit de 600.000 triangles per objecte.')
  function build(rows) {
    const min = rows.map((x) => x.min).reduce(minPoint),
      max = rows.map((x) => x.max).reduce(maxPoint)
    if (rows.length <= 8) return { min, max, rows }
    const extent = V.sub(max, min),
      axis = extent.indexOf(Math.max(...extent))
    rows.sort((a, b) => a.mid[axis] - b.mid[axis])
    const half = rows.length >> 1
    return { min, max, children: [build(rows.slice(0, half)), build(rows.slice(half))] }
  }
  return { triangles, root: triangles.length ? build([...triangles]) : null, vertices: handles }
}
const cache = new WeakMap()
export function invalidateModelTree(m, id) {
  cache.get(m)?.items.delete(id)
}
export function modelTree(m, id) {
  let state = cache.get(m)
  if (!state || state.doc !== m.doc || state.revision !== m.revision) {
    state = { doc: m.doc, revision: m.revision, items: new Map() }
    cache.set(m, state)
  }
  if (!state.items.has(id)) {
    const data = geometryFor(m, id)
    if (data.partial) throw Error('La triangulació de l’objecte és incompleta.')
    state.items.set(id, triangleTree(data))
  }
  return state.items.get(id)
}
const intersects = (a, b, min, max) => a.every((x, i) => x <= max[i] && b[i] >= min[i])
export function queryBox(tree, min, max, fn) {
  function run(n) {
    if (!n || !intersects(n.min, n.max, min, max)) return
    if (n.rows) {
      for (const r of n.rows) if (intersects(r.min, r.max, min, max)) fn(r)
    } else n.children.forEach(run)
  }
  run(tree.root)
}
function rayBox(o, d, n, floor, ceil) {
  let lo = floor,
    hi = ceil
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-15) {
      if (o[i] < n.min[i] - machine || o[i] > n.max[i] + machine) return false
      continue
    }
    const a = (n.min[i] - o[i]) / d[i],
      b = (n.max[i] - o[i]) / d[i]
    lo = Math.max(lo, Math.min(a, b))
    hi = Math.min(hi, Math.max(a, b))
    if (lo > hi + machine) return false
  }
  return true
}
export function rayHits(tree, o, d, floor = 0, ceil = Infinity) {
  const out = []
  function run(n) {
    if (!n || !rayBox(o, d, n, floor, ceil)) return
    if (n.rows) {
      for (const f of n.rows) {
        const k = rayTriangle(o, d, ...f.p)
        if (k !== null && k >= floor && k <= ceil)
          out.push({ k, p: V.add(o, V.mul(d, k)), face: f.face, triangle: f })
      }
    } else n.children.forEach(run)
  }
  run(tree.root)
  return out.sort((a, b) => a.k - b.k)
}
const boxDistance = (p, n) => p.reduce((s, x, i) => s + Math.max(n.min[i] - x, 0, x - n.max[i]) ** 2, 0)
const vec = (p) => new Vector3(...p)
export function closestTriangle(tree, p) {
  const q = vec(p),
    target = new Vector3()
  let winner = null,
    best = Infinity
  function run(n) {
    if (!n || boxDistance(p, n) > best) return
    if (n.rows) {
      for (const f of n.rows) {
        f.three ??= new Triangle(...f.p.map(vec))
        f.three.closestPointToPoint(q, target)
        const d = target.distanceToSquared(q)
        if (d < best) {
          best = d
          winner = { p: target.toArray(), triangle: f, d: Math.sqrt(d) }
        }
      }
    } else for (const c of [...n.children].sort((a, b) => boxDistance(p, a) - boxDistance(p, b))) run(c)
  }
  run(tree.root)
  return winner
}
export function segmentClosest(a, b, c, d) {
  const e = V.sub(b, a),
    f = V.sub(d, c),
    g = V.sub(a, c),
    A = V.dot(e, e),
    B = V.dot(e, f),
    C = V.dot(f, f),
    D = V.dot(e, g),
    E = V.dot(f, g),
    den = A * C - B * B,
    clamp = (x) => Math.max(0, Math.min(1, x))
  let s = den > 1e-15 * A * C ? clamp((B * E - C * D) / den) : 0,
    t = 0
  if (C) {
    t = clamp((B * s + E) / C)
    s = A ? clamp((B * t - D) / A) : 0
    t = clamp((B * s + E) / C)
  } else if (A) s = clamp(-D / A)
  const p = V.add(a, V.mul(e, s)),
    q = V.add(c, V.mul(f, t))
  return { p, q, s, t, d: V.dist(p, q) }
}
export function stitchedPaths(segments, tolerance) {
  const bucket = new Map(),
    points = [],
    adj = [],
    edges = [],
    eps = Math.max(tolerance, 1e-10)
  function index(p) {
    const q = p.map((v) => Math.floor(v / eps))
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const list = bucket.get([q[0] + a, q[1] + b, q[2] + c].join('/'))
          if (list) for (const i of list) if (V.dist(p, points[i]) <= eps) return i
        }
    const k = q.join('/'),
      i = points.length
    points.push(p)
    adj.push([])
    if (!bucket.has(k)) bucket.set(k, [])
    bucket.get(k).push(i)
    return i
  }
  const unique = new Set()
  for (const [p, q] of segments) {
    const a = index(p),
      b = index(q)
    if (a === b) continue
    const key = a < b ? a + '/' + b : b + '/' + a
    if (unique.has(key)) continue
    unique.add(key)
    const j = edges.length
    edges.push([a, b])
    adj[a].push(j)
    adj[b].push(j)
  }
  const visited = new Set(),
    out = []
  function walk(i, j) {
    const ids = [i]
    while (!visited.has(j)) {
      visited.add(j)
      i = edges[j][0] === i ? edges[j][1] : edges[j][0]
      ids.push(i)
      const next = adj[i].filter((k) => !visited.has(k))
      if (adj[i].length !== 2 || next.length !== 1) break
      j = next[0]
    }
    return ids.map((k) => points[k])
  }
  for (let i = 0; i < adj.length; i++)
    if (adj[i].length !== 2) for (const j of adj[i]) if (!visited.has(j)) out.push(walk(i, j))
  for (let j = 0; j < edges.length; j++) if (!visited.has(j)) out.push(walk(edges[j][0], j))
  return out
}
