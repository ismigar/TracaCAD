import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, curveBreakpoints } from './graph-curves.js'
const cache = new WeakMap()
const sub2 = (u, v) => [u[0] - v[0], u[1] - v[1]],
  cross = (u, v) => u[0] * v[1] - u[1] * v[0]
function distance(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    d = dx * dx + dy * dy,
    t = d ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / d)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}
function pathOf(g, p, eps) {
  if (g?.op === 'Line') return g.args
  if (g?.op === 'Polyline') return g.args[0]
  const prev = cache.get(g)
  if (prev && prev.eps <= eps) return prev.pts
  return withCurve(g, p, (c) =>
    owned((keep) => {
      const ts = curveBreakpoints(c),
        pts = [c.pointAtStart]
      for (let i = 1; i < ts.length; i++) {
        const sub = keep(c.trim(ts[i - 1], ts[i])),
          nurb = keep(sub.toNurbsCurve()),
          points = keep(nurb.points()),
          rows = Array.from({ length: points.count }, (_, j) => points.get(j))
        if (rows.length !== nurb.degree + 1 || rows.some((row) => !(row[3] > 0)))
          throw Error('No es pot certificar el contorn de la corba paramètrica.')
        const projection = (r) => r.slice(0, 3).map((v) => v / r[3])
        function split(cvs, depth) {
          const s = projection(cvs[0]),
            e = projection(cvs.at(-1))
          if (cvs.slice(1, -1).every((v) => distance(projection(v), s, e) < eps)) {
            pts.push(e)
            return
          }
          if (depth > 18 || pts.length > 25000) throw Error('El contorn excedeix el límit de subdivisió.')
          let r = cvs
          const a = [r[0]],
            b = [r.at(-1)]
          while (r.length > 1) {
            r = r.slice(1).map((v, j) => v.map((k, i) => (k + r[j][i]) / 2))
            a.push(r[0])
            b.push(r.at(-1))
          }
          split(a, depth + 1)
          split(b.reverse(), depth + 1)
        }
        split(rows, 0)
      }
      cache.set(g, { eps, pts })
      return pts
    }),
  )
}
function hit(a, b, c, d, eps) {
  if (
    Math.max(a[0], b[0]) + eps < Math.min(c[0], d[0]) ||
    Math.max(c[0], d[0]) + eps < Math.min(a[0], b[0]) ||
    Math.max(a[1], b[1]) + eps < Math.min(c[1], d[1]) ||
    Math.max(c[1], d[1]) + eps < Math.min(a[1], b[1])
  )
    return false
  const ab = sub2(b, a),
    cd = sub2(d, c),
    p = cross(ab, sub2(c, a)),
    q = cross(ab, sub2(d, a)),
    r = cross(cd, sub2(a, c)),
    s = cross(cd, sub2(b, c))
  return (
    (p * q < 0 && r * s < 0) ||
    Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b)) <= eps
  )
}
function inside(poly, p) {
  let state = false
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1],
      b = poly[i]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]))
      state = !state
  }
  return state
}
export function curveRelation([a, b], p) {
  const tolerance = p.model?.tolerance ?? 0.001,
    A = pathOf(a, p, tolerance / 8),
    B = pathOf(b, p, tolerance / 8)
  if (A.length < 2 || B.length < 2) throw Error('Dues corbes són necessàries per establir la relació.')
  if (
    A.some((q) => Math.abs(q[2] - A[0][2]) > tolerance) ||
    B.some((q) => Math.abs(q[2] - A[0][2]) > tolerance)
  )
    throw Error('La relació de corbes admet contorns coplanars paral·lels a XY.')
  for (let i = 1; i < A.length; i++)
    for (let j = 1; j < B.length; j++)
      if (hit(A[i - 1], A[i], B[j - 1], B[j], tolerance)) return [3, false, false]
  if (V.dist(A[0], A.at(-1)) < tolerance && inside(A, B[0])) return [2, false, true]
  if (V.dist(B[0], B.at(-1)) < tolerance && inside(B, A[0])) return [1, true, false]
  return [0, false, false]
}
export function graphSetMeta([g, nodeData, edgeData, mode]) {
  if (g?.kind !== 'gh2Network' || ![0, 1, 2].includes(mode))
    throw Error('Graf o mètode d’assignació de metadades invàlid.')
  const apply = (rows, data) =>
    rows.map((v, i) => {
      const literal = data[i],
        next = literal?.entries ?? {}
      if (literal != null && literal.kind !== 'gh2Metadata')
        throw Error('Calen metadades per a cada element del graf.')
      return {
        ...v,
        meta: mode === 0 ? { ...next } : mode === 1 ? { ...v.meta, ...next } : { ...next, ...v.meta },
      }
    })
  return [{ ...g, nodes: apply(g.nodes, nodeData), edges: apply(g.edges, edgeData) }]
}
