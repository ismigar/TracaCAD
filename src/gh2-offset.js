import {offsetRegionBoundary} from './gh2-regions17.js'
import { rectangleValue } from './gh2-values.js'
import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, curveBreakpoints, curveLengthMap } from './graph-curves.js'
import { unit, shape, world } from './graph-gh2-geometry.js'
const plus = (u, v, t) => V.add(u, V.mul(v, t))
export function offsetCurve([g, d, style, cap, plane], p) {
  if(g==null)return [[]]
  if(g?.gh2Region) return offsetRegionBoundary(g,d,style,cap,p)
  if(g?.op==='Circle' && Number.isFinite(d) && cap===0 && [0,1,2,3,4].includes(style)) {
    const rad=g.args[1]+d
    return [rad>0?[shape('Circle',[g.args[0],rad],g.plane)]:[]]
  }
  if (g?.gh2Type === 'rectangle' && [0, 1].includes(style) && cap === 0 && Number.isFinite(d)) {
    if (g.x.max - g.x.min + 2 * d <= 0 || g.y.max - g.y.min + 2 * d <= 0)
      throw Error('El rectangle desapareix a aquesta distància.')
    return [[rectangleValue(g.plane, g.x.min - d, g.x.max + d, g.y.min - d, g.y.max + d)]]
  }
  if (!Number.isFinite(d) || style !== 0 || cap !== 0)
    throw Error('Aquest desplaçament GH2 admet corbes planes suaus sense tapes.')
  if (!d) return [[g]]
  if (g.op === 'Circle') {
    const r = g.args[1] + d
    if (r <= 0) throw Error('El radi del cercle desplaçat s’ha anul·lat.')
    return [[shape('Circle', [g.args[0], r], g.plane)]]
  }
  return withCurve(g, p, (c, r) =>
    owned((keep) => {
      const tolerance = Math.min(0.0002, (p.model?.tolerance ?? 0.001) / 5),
        knots = curveBreakpoints(c)
      const origin = c.pointAtStart,
        axis = unit(c.tangentAt(knots[0])),
        samples = Array.from({ length: 25 }, (_, i) =>
          c.pointAt(knots[0] + ((knots.at(-1) - knots[0]) * i) / 24),
        )
      let n = plane?.n
      if (!n) {
        for (const v of samples) {
          const cross = V.cross(axis, V.sub(v, origin))
          if (Math.hypot(...cross) > 1e-8) {
            n = unit(cross)
            break
          }
        }
        n ??= g.plane?.n ?? world.n
      }
      if (samples.some((v) => Math.abs(V.dot(V.sub(v, origin), n)) > tolerance))
        throw Error('La corba de desplaçament no és plana.')
      if (c.isPolyline() && !c.isLinear(tolerance))
        throw Error('Els angles de la polilínia requereixen una resolució de cantonades.')
      const length = curveLengthMap(c),
        tMid = length.parameter(length.total / 2),
        mid = c.pointAt(tMid),
        bounds = keep(c.getBoundingBox()),
        center = bounds.center
      const normal = unit(V.cross(n, c.tangentAt(tMid))),
        orientation = V.dot(normal, V.sub(mid, center))
      const off = d * (orientation < 0 ? -1 : 1)
      function jet(t) {
        const P = c.pointAt(t),
          T = c.tangentAt(t),
          N = unit(V.cross(n, T)),
          factor = 1 - off * V.dot(c.curvatureAt(t), N)
        if (factor <= 1e-7) throw Error('El desplaçament té una cúspide que requereix retallar llaços.')
        return { p: plus(P, N, off), v: V.mul(c.derivativeAt(t, 1)[1], factor) }
      }
      const pieces = []
      function subdivide(a, b, lo, hi, depth) {
        const h = hi - lo,
          cs = [a.p, plus(a.p, a.v, h / 3), plus(b.p, b.v, -h / 3), b.p]
        const evaluate = (t) =>
          cs.reduce((s, c, i) => plus(s, c, [1, 3, 3, 1][i] * t ** i * (1 - t) ** (3 - i)), [0, 0, 0])
        let valid = true
        for (const t of [0.2, 0.4, 0.5, 0.6, 0.8])
          if (V.dist(evaluate(t), jet(lo + h * t).p) > tolerance) {
            valid = false
            break
          }
        if (valid) {
          pieces.push({ lo, hi, cs })
          return
        }
        if (depth > 18 || pieces.length > 6000)
          throw Error('No s’ha pogut aproximar el desplaçament dins tolerància.')
        const tm = (hi + lo) / 2,
          m = jet(tm)
        subdivide(a, m, lo, tm, depth + 1)
        subdivide(m, b, tm, hi, depth + 1)
      }
      for (let i = 1; i < knots.length; i++)
        subdivide(jet(knots[i - 1]), jet(knots[i]), knots[i - 1], knots[i], 0)
      const result = keep(new r.NurbsCurve(3, false, 4, 3 * pieces.length + 1)),
        cp = keep(result.points()),
        kv = keep(result.knots())
      for (const [i, { lo, hi, cs }] of pieces.entries()) {
        for (let j = 0; j < 4; j++) cp.set(3 * i + j, [...cs[j], 1])
        for (let j = 0; j < 3; j++) {
          kv.set(3 * i + j, lo)
          if (i === pieces.length - 1) kv.set(3 * (i + 1) + j, hi)
        }
      }
      if (!result.isValid) throw Error('El desplaçament no ha produït una corba vàlida.')
      return [[shape('Native', [result.encode()])]]
    }),
  )
}
