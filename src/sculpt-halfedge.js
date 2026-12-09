import { V } from './math.js'
import { relaxTargetPatch } from './sculpt-relaxation.js'

const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a)
const area = (p, f) => V.cross(V.sub(p[f[1]], p[f[0]]), V.sub(p[f[2]], p[f[0]]))
const sameSide = (a, b) => V.dot(a, b) > 1e-9 * Math.max(V.dot(a, a), V.dot(b, b))
const quality = (p, f) => {
  const sq = f.reduce((sum, a, i) => sum + V.dist(p[a], p[f[(i + 1) % 3]]) ** 2, 0)
  return sq ? Math.hypot(...area(p, f)) / sq : 0
}

export function meshLinks(points, faces) {
  const edges = new Map(),
    incident = points.map(() => []),
    neighbors = points.map(() => new Set())
  faces.forEach((face, fi) => {
    if (!face) return
    for (let j = 0; j < face.length; j++) {
      const a = face[j],
        b = face[(j + 1) % face.length],
        k = key(a, b)
      incident[a].push(fi)
      neighbors[a].add(b)
      neighbors[b].add(a)
      let e = edges.get(k)
      if (!e) {
        e = { a, b, uses: [] }
        edges.set(k, e)
      }
      e.uses.push({ fi, a, b })
    }
  })
  const boundary = new Set()
  for (const e of edges.values())
    if (e.uses.length !== 2) {
      boundary.add(e.a)
      boundary.add(e.b)
    }
  return { edges, incident, neighbors, boundary }
}

function flap(faces, edge) {
  if (edge?.uses.length !== 2) return
  const [l, r] = edge.uses
  if (l.a !== r.b || l.b !== r.a) return
  const f = faces[l.fi],
    g = faces[r.fi]
  if (f?.length !== 3 || g?.length !== 3) return
  const c = f.find((x) => x !== l.a && x !== l.b),
    d = g.find((x) => x !== l.a && x !== l.b)
  if (c == null || d == null || c === d) return
  return { l, r, c, d }
}

// Topological primitives use directed triangle winding. The adaptive brush chooses which edges to operate on.
export function flipHalfedge(points, faces, links, edge, improve = false, contact = false) {
  const sides = flap(faces, edge)
  if (!sides) return false
  const { l, r, c, d } = sides
  if (links.neighbors[c].has(d)) return false
  const old = [faces[l.fi], faces[r.fi]],
    next = [
      [c, d, l.b],
      [d, c, l.a],
    ]
  // The target-length contact brush selects the diagonal by opposite angles,
  // including across a fold where the summed face normal can point backwards.
  if (!contact) {
    const n = V.add(area(points, old[0]), area(points, old[1]))
    if (next.some((f) => !sameSide(n, area(points, f)))) return false
  }
  if (improve) {
    const angleQuality = (pair) => Math.min(...pair.map((f) => quality(points, f)))
    const q0 = angleQuality(old),
      q1 = angleQuality(next)
    const error = (v, delta) => (links.neighbors[v].size + delta - (links.boundary.has(v) ? 4 : 6)) ** 2
    const valenceGain = [l.a, l.b, c, d].reduce((s, v, i) => s + error(v, 0) - error(v, i < 2 ? -1 : 1), 0)
    if (!(q1 > q0 + 1e-5 || (valenceGain > 0 && q1 >= q0 * 0.995))) return false
  }
  faces[l.fi] = next[0]
  faces[r.fi] = next[1]
  return true
}

export function collapseHalfedge(points, faces, links, keep, drop, allowBoundaryKeep = false) {
  const e = links.edges.get(key(keep, drop)),
    pair = flap(faces, e)
  if (!pair || (!allowBoundaryKeep && links.boundary.has(keep)) || links.boundary.has(drop)) return false
  const { c, d } = pair
  const shared = [...links.neighbors[keep]].filter((v) => links.neighbors[drop].has(v))
  if (shared.length !== 2 || !shared.includes(c) || !shared.includes(d)) return false
  const triKey = (f) => [...f].sort((a, b) => a - b).join(',')
  const adjacent = new Set(
    links.incident[keep].filter((fi) => !faces[fi].includes(drop)).map((fi) => triKey(faces[fi])),
  )
  const edits = []
  for (const fi of links.incident[drop]) {
    const f = faces[fi]
    if (f.length !== 3) return false
    if (f.includes(keep)) {
      edits.push([fi, null])
      continue
    }
    const next = f.map((v) => (v === drop ? keep : v)),
      k = triKey(next)
    if (adjacent.has(k) || (!allowBoundaryKeep && !sameSide(area(points, f), area(points, next)))) return false
    adjacent.add(k)
    edits.push([fi, next])
  }
  for (const [fi, f] of edits) faces[fi] = f
  return true
}

// Update just the two triangles of a successful flip so later edges see its
// new diagonal without rebuilding the complete mesh for every comparison.
function relinkFaces(links, faces, old, indices) {
  for (const [k, f] of old.entries()) for (let j=0;j<3;j++) {
    const a=f[j], b=f[(j+1)%3], id=key(a,b), edge=links.edges.get(id)
    edge.uses=edge.uses.filter(u=>u.fi!==indices[k])
    if (!edge.uses.length) {
      links.edges.delete(id)
      links.neighbors[a].delete(b)
      links.neighbors[b].delete(a)
    }
  }
  for (const fi of indices) {
    const f=faces[fi]
    for (let j=0;j<3;j++) {
      const a=f[j], b=f[(j+1)%3], id=key(a,b)
      if (!links.edges.has(id)) links.edges.set(id,{a,b,uses:[]})
      links.edges.get(id).uses.push({a,b,fi})
      links.neighbors[a].add(b)
      links.neighbors[b].add(a)
    }
  }
}

function angleAt(points, i, a, b) {
  const u=V.unit(V.sub(points[a],points[i])), v=V.unit(V.sub(points[b],points[i]))
  return Math.acos(Math.max(-1,Math.min(1,V.dot(u,v))))
}

function flipPatch(points, faces, links, ordered, changed, events) {
  let count=0
  for (const [a,b] of ordered) {
    const edge=links.edges.get(key(a,b)), pair=flap(faces,edge)
    if (!pair) continue
    const {c,d,l,r}=pair
    const current=angleAt(points,c,a,b)+angleAt(points,d,a,b)
    const alternative=angleAt(points,a,c,d)+angleAt(points,b,c,d)
    if (current <= alternative + 1e-13) continue
    const indices=[l.fi,r.fi], old=indices.map(i=>faces[i])
    if (!flipHalfedge(points,faces,links,edge,false,true)) continue
    relinkFaces(links,faces,old,indices)
    events?.push(['flip', a, b])
    for (const i of [a,b,c,d]) changed.add(i)
    count++
  }
  return count
}

export function balanceMesh(refined, influence, fixed, smoothing, patch = {}) {
  const {collapseRatio = .78, originalCount = Infinity, edges: patchEdges, splitReserved} = patch
  const { points: initial, faces: source, mask } = refined,
    points = [...initial],
    faces = [...source]
  const removed = new Set(),
    changed = new Set(),
    stats = { split: refined.parents.length, collapse: 0, flip: 0, relaxed: 0 }
  let links = meshLinks(points, faces)
  const mutable = (v) => influence[v]?.weight > 0 && !fixed.has(v) && !links.boundary.has(v)
  const eligible = (edge) => {
    const pair = flap(faces, edge)
    return pair && [edge.a, edge.b, pair.c, pair.d].every(mutable)
  }
  const replacements = new Map()
  if (patch.contractions) {
    for (const {keep,drop,move,positionOnly} of patch.contractions.values()) {
      const original = points[keep]
      if (move) points[keep] = V.mul(V.add(points[keep],points[drop]),.5).map(Math.fround)
      if (positionOnly) { changed.add(keep); continue }
      if (!collapseHalfedge(points,faces,links,keep,drop,true)) {
        points[keep] = original
        continue
      }
      patch.contactEvents?.push(['collapse', keep, drop])
      stats.collapse++
      removed.add(drop)
      replacements.set(drop,keep)
      for (const i of [keep,...links.neighbors[keep],...links.neighbors[drop]]) changed.add(i)
    }
  }
  const edges = patch.contractions ? [] : [...links.edges.values()]
    .filter(e => e.a < originalCount && e.b < originalCount && !splitReserved?.has(e.a) && !splitReserved?.has(e.b) && eligible(e))
    .map((e) => ({
      e,
      ratio: V.dist(points[e.a], points[e.b]) / Math.min(influence[e.a].target, influence[e.b].target),
    }))
  edges.sort((x, y) => x.ratio - y.ratio || x.e.a - y.e.a || x.e.b - y.e.b)
  // Disjoint vertex stars keep the cached adjacency valid within each pass.
  const used = new Set()
  for (const { e, ratio } of edges) {
    if (ratio >= collapseRatio) break
    const star = new Set([e.a, e.b, ...links.neighbors[e.a], ...links.neighbors[e.b]])
    if ([...star].some((v) => used.has(v) || fixed.has(v))) continue
    const keep = Math.min(e.a, e.b),
      drop = Math.max(e.a, e.b)
    if (!collapseHalfedge(points, faces, links, keep, drop)) continue
    removed.add(drop)
    stats.collapse++
    for (const v of star) {
      used.add(v)
      changed.add(v)
    }
  }
  links = meshLinks(points, faces)
  used.clear()
  if (patchEdges) {
    let ordered = patchEdges
    if (replacements.size) {
      const seen = new Set()
      ordered=patchEdges.map(pair=>pair.map(i=>replacements.get(i) ?? i)).filter(([a,b])=>{
        const id=key(a,b)
        if (a===b || seen.has(id)) return false
        seen.add(id);return true
      })
    }
    stats.flip = flipPatch(points,faces,links,ordered,changed,patch.contactEvents)
  }
  else for (const e of links.edges.values()) {
    if (!eligible(e)) continue
    const pair = flap(faces, e),
      local = [e.a, e.b, pair.c, pair.d]
    if (local.some((v) => used.has(v)) || !flipHalfedge(points, faces, links, e, true)) continue
    for (const v of local) {
      used.add(v)
      changed.add(v)
    }
    stats.flip++
  }
  if (smoothing && patch.surface) {
    links = meshLinks(points, faces)
    stats.relaxed = relaxTargetPatch(points, faces, links, patch.surface, influence, fixed, changed)
  } else if (smoothing) {
    links = meshLinks(points, faces)
    for (let i = 0; i < points.length; i++) {
      if (!mutable(i) || links.neighbors[i].size < 3) continue
      const ring = links.incident[i]
      if (!ring.every((fi) => faces[fi].length === 3) || [...links.neighbors[i]].some((v) => fixed.has(v)))
        continue
      const n = V.unit(ring.reduce((s, fi) => V.add(s, area(points, faces[fi])), [0, 0, 0]))
      const average = V.mul(
        [...links.neighbors[i]].reduce((s, j) => V.add(s, initial[j]), [0, 0, 0]),
        1 / links.neighbors[i].size,
      )
      const delta = V.sub(average, initial[i]),
        tangent = V.sub(delta, V.mul(n, V.dot(delta, n)))
      const next = V.add(initial[i], V.mul(tangent, 0.38 * influence[i].weight))
      if (V.dist(next, initial[i]) < 1e-10) continue
      const before = ring.map((fi) => area(points, faces[fi]))
      points[i] = next
      if (!ring.every((fi, j) => sameSide(before[j], area(points, faces[fi])))) {
        points[i] = initial[i]
        continue
      }
      stats.relaxed++
      changed.add(i)
      for (const j of links.neighbors[i]) changed.add(j)
    }
  }
  const sources = points.map((_, i) => i).filter((i) => !removed.has(i)),
    indices = new Int32Array(points.length)
  sources.forEach((v, i) => {
    indices[v] = i
  })
  const outputFaces = faces.filter(Boolean).map((f) => f.map((v) => indices[v])),
    displayFaces = [],
    lineIndices = []
  for (const f of outputFaces) {
    displayFaces.push(f[0], f[1], f[2])
    if (f.length === 4) displayFaces.push(f[0], f[2], f[3])
    for (let j = 0; j < f.length; j++) lineIndices.push(f[j], f[(j + 1) % f.length])
  }
  return {
    points: sources.map((i) => points[i]),
    faces: outputFaces,
    mask: sources.map((i) => mask[i]),
    sources,
    changed,
    stats,
    displayFaces,
    lineIndices,
  }
}
