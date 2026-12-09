import { V } from './math.js'
import { withCurve, curveBreakpoints } from './graph-curves.js'
import { shape } from './graph-gh2-geometry.js'

export function simplifyPolyline(points, tolerance) {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length),
    stack = [[0, points.length - 1]]
  keep[0] = keep[points.length - 1] = 1
  while (stack.length) {
    const [a, b] = stack.pop()
    if (b - a < 2) continue
    const u = V.sub(points[b], points[a]),
      d = V.dot(u, u)
    let best = -1,
      largest = tolerance * tolerance
    for (let i = a + 1; i < b; i++) {
      const q = V.sub(points[i], points[a]),
        t = d ? Math.max(0, Math.min(1, V.dot(q, u) / d)) : 0,
        delta = V.sub(q, V.mul(u, t)),
        dist = V.dot(delta, delta)
      if (dist > largest) {
        largest = dist
        best = i
      }
    }
    if (best >= 0) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  return points.filter((_, i) => keep[i])
}
// The component samples 1,001 points per smooth span, trims the comb by curvature
// magnitude, then emits one spoke per 100 increments and at each remaining boundary.
export function curvatureGraph([g, scale, range], params) {
  const lo = range ? Math.min(range.min, range.max) : -Infinity,
    hi = range ? Math.max(range.min, range.max) : Infinity,
    graphs = [],
    spokes = []
  if (!Number.isFinite(scale) || Number.isNaN(lo) || Number.isNaN(hi))
    throw Error('Escala o interval del diagrama de curvatura invàlid.')
  if (g.op === 'Line' || g.op === 'Polyline') {
    if (lo <= 0 && hi >= 0) {
      const pts = g.op === 'Line' ? g.args : g.args[0]
      for (let i = 1; i < pts.length; i++) graphs.push(shape('Polyline', [[pts[i - 1], pts[i]]]))
    }
    return [graphs, spokes]
  }
  return withCurve(g, params, (c) => {
    const ts = curveBreakpoints(c)
    if (ts.length > 1000) throw Error('La corba té massa trams per al diagrama de curvatura.')
    for (let k = 1; k < ts.length; k++) {
      const first = ts[k - 1],
        last = ts[k],
        step = (last - first) / 1000
      let row = []
      const emit = () => {
        if (row.length >= 2) {
          graphs.push(
            shape('Polyline', [
              simplifyPolyline(
                row.map((item) => item.end),
                0.0001,
              ),
            ]),
          )
          row.forEach((v, i) => {
            if ((!i || i === row.length - 1 || v.mark) && V.dist(v.start, v.end) > 1e-32)
              spokes.push(shape('Line', [v.start, v.end]))
          })
        }
        row = []
      }
      for (let i = 0; i <= 1000; i++) {
        let t = first + step * i
        if (!i) t = first + Math.max(Number.MIN_VALUE, Math.abs(first) * Number.EPSILON * 6)
        else if (i === 1000) t = last - Math.max(Number.MIN_VALUE, Math.abs(last) * Number.EPSILON * 6)
        const start = c.pointAt(t),
          v = c.curvatureAt(t),
          curvature = Math.hypot(...v)
        if (!Number.isFinite(curvature) || curvature < lo || curvature > hi) {
          emit()
          continue
        }
        row.push({ start, end: V.sub(start, V.mul(v, Math.abs(scale))), mark: i % 100 === 0 })
      }
      emit()
    }
    return [graphs, spokes]
  })
}
