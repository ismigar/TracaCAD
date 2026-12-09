import { V } from './math.js'
import { owned } from './model.js'
import { withCurve } from './graph-curves.js'
import { shape } from './graph-gh2-geometry.js'

export function joinCurves([curves, method, retain], p) {
  if (method !== 0)
    throw Error('L’enllaç per tangent o curvatura requereix el mètode de continuïtat específic.')
  const tol = (p.model?.settings?.modelAbsoluteTolerance ?? 0.001) * 2.1
  const rows = curves
    .filter(Boolean)
    .map((g, i) => withCurve(g, p, (c) => ({ g, i, ends: [c.pointAtStart, c.pointAtEnd] })))
  const vertices = [],
    groups = [],
    edgePoints = []
  function group(q) {
    const v = vertices.findIndex((v) => V.dist(v, q) <= tol)
    if (v >= 0) return v
    vertices.push(q)
    groups.push([])
    return vertices.length - 1
  }
  for (const edge of rows) {
    const index = edge.ends.map(group)
    edgePoints.push(index)
    index.forEach((v, k) => groups[v].push([edge.i, k]))
  }
  const used = new Set(),
    strings = []
  function walk(i, rev) {
    const chain = []
    while (!used.has(i)) {
      used.add(i)
      chain.push([i, rev])
      const v = edgePoints[i][rev ? 0 : 1],
        options = groups[v]
      if (options.length !== 2) break
      const next = options.find(([j, k]) => !used.has(j) && (!retain || k === 0))
      if (!next) break
      ;[i, rev] = next
    }
    strings.push(chain)
  }
  for (const { i } of rows)
    if (!used.has(i)) {
      const [a, b] = edgePoints[i]
      if (groups[a].length !== 2) walk(i, false)
      else if (groups[b].length !== 2 && !retain) walk(i, true)
    }
  for (const { i } of rows) if (!used.has(i)) walk(i, false)
  strings.sort((a, b) => Math.min(...a.map((v) => v[0])) - Math.min(...b.map((v) => v[0])))
  const r = p.kernel ?? p.model.r
  return [
    strings.map((chain) => {
      if (chain.length === 1 && !chain[0][1]) return rows[chain[0][0]].g
      if (chain.every(([i]) => rows[i].g.op === 'Line')) {
        const pts = chain.map(([i, reversed]) => rows[i].ends[reversed ? 1 : 0]),
          [index, flip] = chain.at(-1)
        pts.push(rows[index].ends[flip ? 0 : 1])
        return shape('Polyline', [pts])
      }
      return owned((keep) => {
        const joined = keep(new r.PolyCurve())
        for (const [i, reversed] of chain)
          withCurve(rows[i].g, p, (c) => {
            const part = keep(c.duplicate())
            if (reversed) part.reverse()
            if (!joined.appendCurve(part)) throw Error('Les corbes no s’han pogut unir.')
          })
        return shape('Native', [joined.encode()])
      })
    }),
  ]
}
const clamp = (x) => Math.min(1, Math.max(0, x))
function nearest(a, b, c, d) {
  const u = V.sub(b, a),
    v = V.sub(d, c),
    w = V.sub(a, c),
    A = V.dot(u, u),
    B = V.dot(u, v),
    C = V.dot(v, v),
    D = V.dot(u, w),
    E = V.dot(v, w),
    den = A * C - B * B
  const candidates = [
    [0, clamp(E / C)],
    [1, clamp((E + B) / C)],
    [clamp(-D / A), 0],
    [clamp((B - D) / A), 1],
  ]
  if (den > 1e-14 * A * C) {
    const s = (B * E - C * D) / den,
      t = (A * E - B * D) / den
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) candidates.push([s, t])
  }
  let best
  for (const [s, t] of candidates)
    if (Number.isFinite(s) && Number.isFinite(t)) {
      const p = V.add(a, V.mul(u, s)),
        q = V.add(c, V.mul(v, t)),
        dist = V.dist(p, q)
      if (!best || dist < best.dist) best = { p, q, s, t, dist }
    }
  return best
}
export function curveMinimum([a, b]) {
  if (a == null || b == null) return [null, null, null, null]
  const pts = (g) => (g.op === 'Line' ? g.args : g.op === 'Polyline' ? g.args[0] : null),
    A = pts(a),
    B = pts(b)
  if (!A || !B) throw Error('La distància mínima verificable requereix línies o polilínies.')
  let best
  for (let i = 1; i < A.length; i++)
    for (let j = 1; j < B.length; j++) {
      const v = nearest(A[i - 1], A[i], B[j - 1], B[j])
      if (v && (!best || v.dist < best.dist)) best = { ...v, a: i - 1 + v.s, b: j - 1 + v.t }
    }
  if (!best) throw Error('Les corbes són degenerades.')
  const locus = (value) => ({ kind: 'gh2Locus', mode: 0, value })
  return [best.dist, locus(best.a), locus(best.b), shape('Line', [best.p, best.q])]
}
