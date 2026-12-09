import Delaunator from 'delaunator'
import Constrainautor from '@kninnug/constrainautor'
import { V } from './math.js'
import { Vector3, Triangle } from 'three'
import { modelTree, queryBox, segmentClosest, triangleTree } from './cad-spatial-query.js'
import { triangleIntersection } from './cad-intersections.js'
function mapPoints(eps) {
  const pts = [],
    buckets = new Map()
  function get(p) {
    const base = p.map((v) => Math.floor(v / eps))
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const ids = buckets.get([base[0] + i, base[1] + j, base[2] + k].join('/'))
          if (ids) for (const id of ids) if (V.dist(p, pts[id]) <= eps) return id
        }
    const key = base.join('/')
    if (!buckets.has(key)) buckets.set(key, [])
    const id = pts.length
    pts.push(p)
    buckets.get(key).push(id)
    return id
  }
  return { pts, get }
}
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0],
  sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]],
  keyedge = (a, b) => (a < b ? a + '/' + b : b + '/' + a)
export function planeCutterTree(plane) {
  return triangleTree({ meshes:[{ position:plane.corners.flat(), index:[0,1,2,0,2,3] }] })
}
export function splitMeshRegions(m, id, cutters, planes = []) {
  return splitTrees(
    modelTree(m, id),
    [...cutters.map(c=>modelTree(m,c)),...planes.map(planeCutterTree)],
    m.settings.modelAbsoluteTolerance,
  )
}
export function splitTrees(src, soup, tol) {
  const eps = Math.max(tol * 0.08, 1e-9),
    points = mapPoints(eps),
    rows = [],
    seams = new Set()
  for (const f of src.triangles) {
    const [o, b, c] = f.p,
      x = V.unit(V.sub(b, o)),
      y = V.unit(V.cross(f.n, x)),
      uv = (p) => [V.dot(V.sub(p, o), x), V.dot(V.sub(p, o), y)],
      xyz = (p) => V.add(o, V.add(V.mul(x, p[0]), V.mul(y, p[1]))),
      raw = [],
      local = mapPoints(eps),
      verts = f.p.map(local.get)
    for (const tree of soup)
      queryBox(
        tree,
        f.min.map((v) => v - eps),
        f.max.map((v) => v + eps),
        (other) => raw.push(...triangleIntersection(f, other, tol)),
      )
    if (!raw.length) {
      rows.push(f.p.map(points.get))
      continue
    }
    const lines = [
      ...verts.map((a, i) => [a, verts[(i + 1) % 3], false]),
      ...raw.map((seg) => [local.get(seg[0]), local.get(seg[1]), true]).filter(([a, b]) => a !== b),
    ]
    // A constrained triangulation requires all crossings (including internal cutter crossings) as explicit vertices.
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++) {
        const [a, b] = lines[i].map((z) => z),
          [c, d] = lines[j],
          A = uv(local.pts[a]),
          B = uv(local.pts[b]),
          C = uv(local.pts[c]),
          D = uv(local.pts[d]),
          AB = sub2(B, A),
          CD = sub2(D, C),
          den = cross2(AB, CD)
        if (Math.abs(den) < 1e-12) continue
        const S = sub2(C, A),
          u = cross2(S, CD) / den,
          v = cross2(S, AB) / den
        if (u > 0 && u < 1 && v > 0 && v < 1) local.get(xyz([A[0] + u * AB[0], A[1] + u * AB[1]]))
      }
    if (local.pts.length > 2000) throw Error('S’han trobat més de 2.000 encreuaments en una sola cara.')
    const xy = local.pts.map(uv),
      del = Delaunator.from(xy),
      constraint = new Constrainautor(del),
      indices = local.pts.map(points.get),
      edgeSet = new Set()
    for (const [a, b, seam] of lines) {
      const list = local.pts
        .map((p, i) => ({ i, ...segmentClosest(local.pts[a], local.pts[b], p, p) }))
        .filter((e) => e.d <= eps)
        .sort((a, b) => a.s - b.s)
      for (let j = 1; j < list.length; j++) {
        const u = list[j - 1].i,
          v = list[j].i,
          k = keyedge(u, v)
        if (!edgeSet.has(k)) {
          constraint.constrainOne(u, v)
          edgeSet.add(k)
        }
        if (seam) seams.add(keyedge(indices[u], indices[v]))
      }
    }
    for (let j = 0; j < del.triangles.length; j += 3) {
      const q = Array.from(del.triangles.slice(j, j + 3)),
        a = xy[q[0]],
        b = xy[q[1]],
        c = xy[q[2]]
      if (cross2(sub2(b, a), sub2(c, a)) < 0) q.reverse()
      rows.push(q.map((k) => indices[k]))
    }
  }
  if (!seams.size) throw Error('Les malles no comparteixen cap corba de tall.')
  const adj = rows.map(() => []),
    incident = new Map()
  rows.forEach((r, i) =>
    r.forEach((a, j) => {
      const key = keyedge(a, r[(j + 1) % 3])
      if (seams.has(key)) return
      const list = incident.get(key) || []
      for (const k of list) {
        adj[i].push(k)
        adj[k].push(i)
      }
      list.push(i)
      incident.set(key, list)
    }),
  )
  const done = new Set(),
    groups = []
  for (let i = 0; i < rows.length; i++) {
    if (done.has(i)) continue
    const queue = [i]
    done.add(i)
    for (let j = 0; j < queue.length; j++)
      for (const k of adj[queue[j]])
        if (!done.has(k)) {
          done.add(k)
          queue.push(k)
        }
    groups.push(queue.map((j) => rows[j]))
  }
  if (groups.length < 2) throw Error('La intersecció no separa la malla en regions independents.')
  return { points: points.pts, groups }
}
export function nearestRegion(result, p) {
  let best = Infinity,
    index = 0
  const P = new Vector3(...p),
    q = new Vector3()
  for (const [i, group] of result.groups.entries())
    for (const row of group) {
      new Triangle(...row.map((k) => new Vector3(...result.points[k]))).closestPointToPoint(P, q)
      const v = P.distanceToSquared(q)
      if (v < best) {
        best = v
        index = i
      }
    }
  return index
}
export function regionMeshes(m, result, groups, t) {
  return groups.map((rows) => {
    const mesh = t(new m.r.Mesh()),
      cv = t(mesh.vertices()),
      fs = t(mesh.faces()),
      seen = new Map()
    for (const r of rows) {
      const idx = r.map((i) => {
        if (!seen.has(i)) seen.set(i, cv.add(...result.points[i]))
        return seen.get(i)
      })
      fs.addTriFace(...idx)
    }
    t(mesh.normals()).computeNormals()
    if (!mesh.isValid) throw Error('La malla tallada no és vàlida.')
    return mesh
  })
}
