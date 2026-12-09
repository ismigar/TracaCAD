import { V } from './math.js'
import { owned } from './model.js'
import { curveLengthMap, closestCurveLocation } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
import {
  modelTree,
  queryBox,
  rayTriangle,
  segmentClosest,
  closestTriangle,
  stitchedPaths,
} from './cad-spatial-query.js'
const min2 = (a, b) => a.map((x, k) => Math.min(x, b[k])),
  max2 = (a, b) => a.map((x, k) => Math.max(x, b[k])),
  unit = (v) => V.unit(v),
  clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const bbox = (a, b, tol) => ({
  min: min2(a, b).map((x) => x - tol),
  max: max2(a, b).map((x) => x + tol),
})
export function curveSegments(c, tol) {
  let cuts = curveLengthMap(c).breaks
  const out = []
  function run(a, b, p, q, depth) {
    const a3 = [0.25, 0.5, 0.75].map((f) => c.pointAt(a + (b - a) * f)),
      dist = Math.max(...a3.map((x) => segmentClosest(p, q, x, x).d))
    if (dist > tol * 0.37 && depth < 18) {
      const u = (a + b) / 2
      run(a, u, p, a3[1], depth + 1)
      run(u, b, a3[1], q, depth + 1)
    } else {
      if (out.length > 18000)
        throw Error('La corba supera el límit de subdivisions per la tolerància sol·licitada.')
      out.push({ a, b, p, q, ...bbox(p, q, tol * 0.8) })
    }
  }
  for (let i = 1; i < cuts.length; i++)
    run(cuts[i - 1], cuts[i], c.pointAt(cuts[i - 1]), c.pointAt(cuts[i]), 0)
  return out
}
function closeBoxes(a, b) {
  return a.min.every((x, i) => x <= b.max[i] && b.min[i] <= a.max[i])
}
function unique(list, q, tol) {
  if (!list.some((x) => V.dist(x.p, q.p) <= tol * 0.7)) list.push(q)
}
function polishCurves(c, d, u, v) {
  const [a, b] = c.domain,
    [x, y] = d.domain
  for (let k = 0; k < 22; k++) {
    const p = c.pointAt(u),
      q = d.pointAt(v),
      du = c.derivativeAt(u, 1)[1],
      dv = d.derivativeAt(v, 1)[1],
      gap = V.sub(q, p),
      A = V.dot(du, du),
      B = V.dot(du, dv),
      C = V.dot(dv, dv),
      den = A * C - B * B
    if (den < 1e-13 * A * C) break
    const p1 = V.dot(du, gap),
      p2 = V.dot(dv, gap),
      n = clamp(u + (p1 * C - p2 * B) / den, a, b),
      m = clamp(v + (p1 * B - p2 * A) / den, x, y)
    if (Math.abs(n - u) < 1e-13 * (b - a) && Math.abs(m - v) < 1e-13 * (y - x)) break
    u = n
    v = m
  }
  const p = c.pointAt(u),
    q = d.pointAt(v)
  return { u, v, p: V.mul(V.add(p, q), 0.5), d: V.dist(p, q) }
}
export function curveIntersections(c, d, tol, self = false) {
  const a = curveSegments(c, tol),
    b = self ? a : curveSegments(d, tol),
    out = []
  if (a.length * b.length > 36000000)
    throw Error('La parella de corbes és massa densa per a aquesta tolerància.')
  for (let i = 0; i < a.length; i++)
    for (let j = self ? i + 2 : 0; j < b.length; j++) {
      if (self && c.isClosed && i === 0 && j === a.length - 1) continue
      const f = a[i],
        g = b[j]
      if (!closeBoxes(f, g)) continue
      const near = segmentClosest(f.p, f.q, g.p, g.q)
      if (near.d > 2 * tol) continue
      if (c.isLinear(tol * 0.1) && d.isLinear(tol * 0.1)) {
        const vg = V.sub(g.q, g.p),
          vf = V.sub(f.q, f.p)
        if (Math.hypot(...V.cross(vg, vf)) < 1e-10 * Math.hypot(...vg) * Math.hypot(...vf)) {
          const ps = [
            [f.p, f.a, 0],
            [f.q, f.b, 0],
            [g.p, g.a, 1],
            [g.q, g.b, 1],
          ]
          for (const [p, z, other] of ps) {
            const h = other ? segmentClosest(f.p, f.q, p, p) : segmentClosest(g.p, g.q, p, p)
            if (h.d <= tol)
              unique(
                out,
                { p, u: other ? f.a + (f.b - f.a) * h.s : z, v: other ? z : g.a + (g.b - g.a) * h.s },
                tol,
              )
          }
          continue
        }
      }
      const hit = polishCurves(c, d, f.a + (f.b - f.a) * near.s, g.a + (g.b - g.a) * near.t)
      if (hit.d <= tol) unique(out, hit, tol)
    }
  return out.sort((x, y) => x.u - y.u)
}
const contr = (a, b, c, r) => V.dot(a, V.cross(b, c)),
  solve3 = (a, b, c, q) => {
    const d = contr(a, b, c)
    return Math.abs(d) < 1e-16 ? null : [contr(q, b, c) / d, contr(a, q, c) / d, contr(a, b, q) / d]
  }
export function asBoundary(m, g, t) {
  const r = m.r
  return g instanceof r.Brep
    ? g
    : g instanceof r.Extrusion
      ? t(g.toBrep(true))
      : g instanceof r.Surface
        ? t(r.Brep.createFromSurface(g))
        : null
}
function curveFace(c, s, param, p, tol) {
  let { u, v } = nearestSurface(s, p),
    w = param
  const U = s.domain(0),
    W = s.domain(1),
    C = c.domain
  for (let i = 0; i < 22; i++) {
    const sp = s.pointAt(u, v),
      cp = c.pointAt(w),
      gap = V.sub(cp, sp)
    if (Math.hypot(...gap) < tol * 0.05) return { u: w, p: V.mul(V.add(cp, sp), 0.5) }
    const du = (U[1] - U[0]) * 1e-6,
      dv = (W[1] - W[0]) * 1e-6,
      l = clamp(u - du, ...U),
      h = clamp(u + du, ...U),
      x = clamp(v - dv, ...W),
      y = clamp(v + dv, ...W),
      su = V.mul(V.sub(s.pointAt(h, v), s.pointAt(l, v)), 1 / (h - l)),
      sv = V.mul(V.sub(s.pointAt(u, y), s.pointAt(u, x)), 1 / (y - x)),
      dc = V.mul(c.derivativeAt(w, 1)[1], -1),
      step = solve3(su, sv, dc, gap)
    if (!step) break
    u = clamp(u + step[0], ...U)
    v = clamp(v + step[1], ...W)
    w = clamp(w + step[2], ...C)
  }
  return null
}
export function curveObjectHits(m, curve, otherId, tol) {
  return m.withObject(otherId, (g, a, t) => {
    if (g instanceof m.r.Curve) return curveIntersections(curve, g, tol)
    if (g instanceof m.r.Point) {
      const [p, u, d] = closestCurveLocation(curve, g.location)
      return d <= tol ? [{ p: p.p, u }] : []
    }
    const b = asBoundary(m, g, t),
      faces = b ? t(b.faces()) : null,
      cache = new Map(),
      tree = modelTree(m, otherId),
      out = []
    if (!tree.root) throw Error('Aquest objecte no pot tallar una corba.')
    for (const s of curveSegments(curve, tol)) {
      const dir = V.sub(s.q, s.p)
      queryBox(tree, s.min, s.max, (f) => {
        const w = rayTriangle(s.p, dir, ...f.p)
        if (w === null || w < -1e-7 || w > 1 + 1e-7) return
        const p = V.add(s.p, V.mul(dir, w)),
          u = s.a + (s.b - s.a) * w
        if (faces && !cache.has(f.face)) cache.set(f.face, t(faces.get(f.face)))
        const face = cache.get(f.face)
        const hit = face ? curveFace(curve, face, u, p, tol) : { p, u }
        if (hit) unique(out, hit, tol)
      })
    }
    return out.sort((a, b) => a.u - b.u)
  })
}
export function planeTriangle(f, o, n, tol = 1e-8) {
  const d = f.p.map((p) => V.dot(V.sub(p, o), n)),
    list = []
  if (d.every((x) => Math.abs(x) <= tol)) return { coplanar: true, p: f.p }
  function add(p) {
    if (!list.some((q) => V.dist(q, p) <= tol)) list.push(p)
  }
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3
    if (Math.abs(d[i]) <= tol) add(f.p[i])
    if (d[i] * d[j] < 0) {
      const t = d[i] / (d[i] - d[j])
      add(V.add(f.p[i], V.mul(V.sub(f.p[j], f.p[i]), t)))
    }
  }
  return { p: list }
}
function planeLineSegment(f, g, lo, hi, v) {
  const A = lo + (hi - lo) * 0.5
  const [a, b] = f,
    da = V.dot(a, v),
    db = V.dot(b, v),
    q = (x) => V.add(a, V.mul(V.sub(b, a), (x - da) / (db - da)))
  return [q(lo), q(hi)]
}
export function triangleIntersection(f, g, tol) {
  const step = V.cross(f.n, g.n),
    mag = Math.hypot(...step)
  if (mag < 1e-10) return []
  const v = V.mul(step, 1 / mag),
    F = planeTriangle(f, g.p[0], g.n, tol * 0.02).p,
    G = planeTriangle(g, f.p[0], f.n, tol * 0.02).p
  if (F.length !== 2 || G.length !== 2) return []
  const f1 = F.map((p) => V.dot(p, v)).sort((a, b) => a - b),
    g1 = G.map((p) => V.dot(p, v)).sort((a, b) => a - b),
    lo = Math.max(f1[0], g1[0]),
    hi = Math.min(f1[1], g1[1])
  if (hi - lo < tol * 0.04) return []
  return [planeLineSegment(F, G, lo, hi, v)]
}
export function meshIntersection(a, b, tol) {
  const seg = []
  for (const f of a.triangles)
    queryBox(
      b,
      f.min.map((x) => x - tol),
      f.max.map((x) => x + tol),
      (g) => seg.push(...triangleIntersection(f, g, tol)),
    )
  return stitchedPaths(seg, tol * 0.15)
}
export function planeCurve(c, o, n, tol, omitCoplanar = false) {
  const cuts = curveSegments(c, tol),
    out = []
  function add(u) {
    const p = c.pointAt(u)
    if (Math.abs(V.dot(V.sub(p, o), n)) <= tol) unique(out, { u, p }, tol)
  }
  for (const s of cuts) {
    let a = s.a,
      b = s.b,
      d0 = V.dot(V.sub(s.p, o), n),
      d1 = V.dot(V.sub(s.q, o), n)
    if (Math.abs(d0) <= tol && Math.abs(d1) <= tol) {
      if (!omitCoplanar) {
        add(a)
        add(b)
      }
      continue
    }
    if (Math.abs(d0) <= tol * 0.05) add(a)
    if (Math.abs(d1) <= tol * 0.05) add(b)
    if (d0 * d1 >= 0) continue
    for (let j = 0; j < 48; j++) {
      const m = (a + b) / 2,
        d = V.dot(V.sub(c.pointAt(m), o), n)
      if (d * d0 <= 0) b = m
      else {
        a = m
        d0 = d
      }
    }
    add((a + b) / 2)
  }
  return out
}
export function nearestObject(m, id, p) {
  return m.withObject(id, (g, a, t) => {
    const r = m.r
    if (g instanceof r.Point) return g.location
    if (g instanceof r.Curve) return closestCurveLocation(g, p)[0].p
    if (g instanceof r.PointCloud) {
      const pts = g.getPoints()
      return pts.reduce((best, q) => (!best || V.dist(q, p) < V.dist(best, p) ? q : best), null)
    }
    const tree = modelTree(m, id),
      h = closestTriangle(tree, p)
    if (!h) throw Error('L’objecte no té un punt més proper disponible.')
    const b = asBoundary(m, g, t)
    if (!b) return h.p
    const face = t(t(b.faces()).get(h.triangle.face))
    const q = nearestSurface(face, p).p
    return V.dist(q, h.p) <
      Math.max(m.settings.modelAbsoluteTolerance, V.dist(tree.root.min, tree.root.max) * 0.035)
      ? q
      : h.p
  })
}
export function parameterParts(c, hits, t, tol, r) {
  const [a, b] = c.domain,
    eps = (b - a) * 1e-10,
    params = [
      ...new Set(
        hits
          .map((h) => h.u)
          .filter((u) => u > a + eps && u < b - eps)
          .sort((x, y) => x - y),
      ),
    ].filter((u, i, all) => !i || u - all[i - 1] > eps)
  if (!params.length) return []
  const seamHit = hits.some((h) => Math.abs(h.u - a) <= eps || Math.abs(h.u - b) <= eps)
  if (c.isClosed && params.length === 1 && !seamHit) {
    const q = t(c.duplicate())
    if (!q.changeClosedCurveSeam(params[0])) return []
    return [q]
  }
  const values = [a, ...params, b],
    pieces = values
      .slice(1)
      .map((p, i) => t(c.trim(values[i], p)))
      .filter((p) => p?.isValid)
  if (c.isClosed && !seamHit && pieces.length > 1) {
    const first = pieces.shift(),
      last = pieces.pop()
    const poly = t(new r.PolyCurve())
    if (!poly.appendSegment(last) || !poly.appendSegment(first))
      throw Error('No s’han pogut unir els trams a la costura.')
    pieces.push(poly)
  }
  return pieces
}
