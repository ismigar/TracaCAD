import { V } from './math.js'
import { owned, Model } from './model.js'
import { blend, linearSystem } from './gh2-splines.js'
import { withCurve, curveLengthMap, curveBreakpoints } from './graph-curves.js'
import { addGraphGeometry } from './graph-geometry.js'
import { executeTangents } from './cad-tangent-tools.js'

const xyz = (v) => v?.p || v?.v || v
const native = (g) => ({
  kind: 'shape',
  op: 'Native',
  args: [g.encode()],
  typeName: 'Rhino.Geometry.' + g.constructor.name,
})
// Nonzero B-spline weights on one knot span (Piegl & Tiller, A2.2).
function localBasis(u, knots, p, count) {
  if (u === 1) return [[count - 1, 1]]
  let a = p,
    b = count
  while (a + 1 < b) {
    const m = (a + b) >> 1
    if (knots[m] > u) b = m
    else a = m
  }
  const values = [1],
    left = [],
    right = []
  for (let j = 1; j <= p; j++) {
    left[j] = u - knots[a + 1 - j]
    right[j] = knots[a + j] - u
    let saved = 0
    for (let k = 0; k < j; k++) {
      const den = right[k + 1] + left[j - k],
        f = den ? values[k] / den : 0
      values[k] = saved + right[k + 1] * f
      saved = left[j - k] * f
    }
    values[j] = saved
  }
  return values.map((v, i) => [a - p + i, v])
}
function rebuild(g, requestedDegree, requestedCount, tangents, p) {
  return withCurve(g, p, (c, r) =>
    owned((t) => {
      let degree = requestedDegree == null ? c.degree : Number(requestedDegree)
      let count = Number(requestedCount)
      if (!Number.isInteger(degree) || !Number.isInteger(count))
        throw Error('Calen un grau i un nombre de punts de control enters.')
      // The GH component defaults Degree to the original curve. RhinoCommon clamps
      // the degree to [1,11] and uses at least three distinct controls on a periodic curve and degree + 1 on an open curve.
      degree = Math.min(11, Math.max(1, degree))
      count = Math.max(c.isClosed ? 3 : degree + 1, count)
      if (count > 500) throw Error('La reconstrucció local admet fins a 500 punts diferents.')
      const periodic = c.isClosed,
        fullCount = periodic ? count + degree : count,
        U = Array.from({ length: fullCount + degree + 1 }, (_, i) =>
          periodic ? (i - degree) / count : Math.max(0, Math.min(1, (i - degree) / (count - degree))),
        ),
        [a, b] = c.domain,
        h = b - a,
        arc = c.isPolyline() ? curveLengthMap(c) : null,
        sourceParameter = u => arc ? arc.parameter(u * arc.total) : a + h * u,
        system = Array.from({ length: count }, () => new Float64Array(count)),
        rhs = []
      for (let i = 0; i < count; i++) {
        let u = U.slice(i + 1, i + degree + 1).reduce((sum, x) => sum + x, 0) / degree
        if (periodic) u = ((u % 1) + 1) % 1
        if (!periodic && tangents && degree >= 2 && count >= 4 && (i === 1 || i === count - 2)) {
          const end = i === 1 ? a : b,
            step = (h / (degree * (count - degree))) * (i === 1 ? 1 : -1)
          system[i][i] = 1
          rhs[i] = V.add(c.pointAt(end), V.mul(c.derivativeAt(end, 1)[1], step))
          continue
        }
        for (const [j, w] of localBasis(u, U, degree, fullCount)) system[i][j % count] += w
        rhs[i] = c.pointAt(sourceParameter(u))
      }
      const control = linearSystem(system, rhs),
        out = t(new r.NurbsCurve(3, false, degree + 1, fullCount)),
        cv = t(out.points()),
        knots = t(out.knots())
      for (let i = 0; i < fullCount; i++) cv.set(i, [...control[i % count], 1])
      U.slice(1, -1).forEach((u, i) => knots.set(i, a + h * u))
      if (!out.isValid || (periodic && !out.isClosed))
        throw Error('La reconstrucció ha produït una NURBS invàlida.')
      let deviation = 0
      for (let i = 0; i <= 4 * count; i++) {
        const u = a + (h * (i + 0.5)) / (4 * count + 1)
        deviation = Math.max(deviation, V.dist(c.pointAt(sourceParameter((u-a)/h)), out.pointAt(u)))
      }
      return [
        {
          ...native(out),
          rebuild: {
            method: 'greville',
            degree,
            distinctControlPoints: count,
            periodic,
            sampledDeviation: deviation,
          },
        },
      ]
    }),
  )
}
function roundPolyline(points, radius, r, t, byDistance = false) {
  const closed = V.dist(points[0], points.at(-1)) < 1e-9
  const vertices = closed ? points.slice(0, -1) : points
  const corners = vertices.map((corner, i) => {
    if (!closed && (i === 0 || i === vertices.length - 1)) return { in: corner, out: corner }
    const prev = vertices[(i - 1 + vertices.length) % vertices.length],
      next = vertices[(i + 1) % vertices.length]
    const a = V.sub(prev, corner),
      b = V.sub(next, corner),
      la = Math.hypot(...a),
      lb = Math.hypot(...b)
    if (!la || !lb) throw Error('La polilínia té vèrtexs coincidents.')
    const u = V.mul(a, 1 / la),
      v = V.mul(b, 1 / lb),
      angle = Math.acos(Math.max(-1, Math.min(1, V.dot(u, v))))
    if (V.dot(u, v) < 0 && Math.hypot(...V.cross(u,v)) < 1e-8) return { in: corner, out: corner }
    if (angle < 1e-9) throw Error('La polilínia conté una inversió de direcció degenerada.')
    // GH1 FilletSegments caps each tangent setback at half of either incident edge.
    const half = angle / 2,
      dist = Math.min(byDistance ? radius : radius / Math.tan(half), la / 2, lb / 2),
      rad = dist * Math.tan(half)
    const start = V.add(corner, V.mul(u, dist)),
      end = V.add(corner, V.mul(v, dist)),
      bisect = V.unit(V.add(u, v))
    const center = V.add(corner, V.mul(bisect, rad / Math.sin(half))),
      middle = V.sub(center, V.mul(bisect, rad))
    const arc = t(r.Arc.createFromPoints(start, middle, end))
    if (!arc?.isValid) throw Error('La cantonada no determina cap arc vàlid.')
    return { in: start, out: end, arc }
  })
  const poly = t(new r.PolyCurve())
  let last = corners[0].in
  for (const corner of corners) {
    if (V.dist(last, corner.in) > 1e-10 && !poly.appendCurve(t(new r.LineCurve(last, corner.in))))
      throw Error('No es poden unir els trams fillet.')
    if (corner.arc && !poly.appendArc(corner.arc)) throw Error('No s’ha pogut afegir l’arc tangent.')
    last = corner.out
  }
  if (closed && V.dist(last, corners[0].in) > 1e-10) poly.appendCurve(t(new r.LineCurve(last, corners[0].in)))
  if (!poly.isValid) throw Error('El contorn arrodonit és invàlid.')
  return native(poly)
}
function blendTo(a, b, pt, order, p) {
  const aim = xyz(pt),
    r = p.kernel,
    tol = p.model?.settings.modelAbsoluteTolerance || 0.001
  if (!Array.isArray(aim) || aim.length !== 3) throw Error('Cal el punt de pas de la corba.')
  order = Math.max(1, Math.min(2, order))
  let best = { d: Infinity },
    attempts = 0
  // Each Bezier control point is a polynomial in bulge of degree at most
  // the continuity order. Evaluate the family in memory during the scalar search.
  const controlSets = [0, 1, 2].map((w) =>
    owned((t) => {
      const [value] = blend([a, b, order, w, w], p),
        curve = t(r.CommonObject.decode(value.args[0])),
        cvs = t(curve.points())
      return Array.from({ length: cvs.count }, (_, i) => {
        const h = cvs.get(i)
        return h.slice(0, 3).map((x) => x / h[3])
      })
    }),
  )
  const sample = (weight) => {
    if (++attempts > 1500) throw Error('S’ha superat el límit d’ajust de l’enllaç.')
    const cp = controlSets[0].map((v, i) =>
      v.map((x, j) => {
        const first = controlSets[1][i][j] - x,
          second = controlSets[2][i][j] - 2 * controlSets[1][i][j] + x
        return x + first * weight + (second * weight * (weight - 1)) / 2
      }),
    )
    const sq = (u) => {
      const row = cp.map((v) => v.slice())
      for (let level = 1; level < row.length; level++)
        for (let i = 0; i < row.length - level; i++)
          for (let j = 0; j < 3; j++) row[i][j] += (row[i + 1][j] - row[i][j]) * u
      const delta = V.sub(row[0], aim)
      return V.dot(delta, delta)
    }
    let iBest = 0,
      dist = Infinity
    for (let i = 0; i <= 24; i++) {
      const d = sq(i / 24)
      if (d < dist) {
        dist = d
        iBest = i
      }
    }
    let x = Math.max(0, iBest - 1) / 24,
      y = Math.min(24, iBest + 1) / 24
    for (let j = 0; j < 24; j++) {
      const h = (y - x) / 3
      if (sq(x + h) < sq(y - h)) y -= h
      else x += h
    }
    const d = Math.sqrt(Math.min(dist, sq((x + y) / 2)))
    if (d < best.d) best = { d, weight }
    return d
  }
  const answer = () => blend([a, b, order, best.weight, best.weight], p)
  for (const bounds of [
    [0, 2],
    [2, 10],
    [10, 50],
    [50, 100],
  ]) {
    let [lo, hi] = bounds
    for (let iter = 0; iter < 8; iter++) {
      const step = (hi - lo) / 15
      let iBest = 0,
        dBest = Infinity
      for (let i = 0; i < 16; i++) {
        const d = sample(lo + step * i)
        if (d < dBest) {
          dBest = d
          iBest = i
        }
      }
      if (best.d <= tol * 0.01) return answer()
      if (iBest === 0 || iBest === 15) break
      const base = lo
      lo = base + step * (iBest - 1)
      hi = base + step * (iBest + 1)
    }
  }
  if (best.d <= tol) return answer()
  throw Error('El punt de pas queda a ' + Number(best.d.toPrecision(4)) + ' del millor enllaç local.')
}
export function registerGoldCurveBuild(def) {
  const set = (type, label, ins, outs, fn, extra = {}) =>
    def(type, label, 'Corbes', ins, outs, [], fn, { gold: true, ...extra })
  set(
    'goldRebuild',
    'Reconstrueix corba',
    ['Corba', 'Grau', 'Nombre', 'Tangents'],
    ['Corba'],
    ([g, d, n, t], p) => rebuild(g, d, n, t, p),
  )
  set(
    'goldBlendPt',
    'Enllaç que passa per un punt',
    ['Corba A', 'Corba B', 'Punt', 'Continuïtat'],
    ['Enllaç'],
    ([a, b, q, k], p) => blendTo(a, b, q, k, p),
  )
  set('goldFilletDistance', 'Arrodoneix per distància', ['Corba', 'Distància'], ['Corba'], ([g, distance], p) => {
    if (!(distance >= 0)) throw Error('La distància d’arrodoniment ha de ser positiva o zero.')
    if (distance === 0) return [g]
    return withCurve(g, p, (c,r) => owned(t => {
      const pl = t(c.tryGetPolyline())
      if (!pl) throw Error('L’arrodoniment per distància requereix una polilínia amb trams rectes.')
      return [roundPolyline(Array.from({length:pl.count},(_,i)=>pl.get(i)),distance,r,t,true)]
    }))
  })
  set('goldFillet', 'Arrodoneix cantonades', ['Corba', 'Radi'], ['Corba'], ([g, rad], p) => {
    if (rad === 0) return [g]
    if (!(rad > 0)) throw Error('El radi d’arrodoniment ha de ser positiu.')
    const rounded = withCurve(g, p, (c, r) =>
      owned((t) => {
        const pts = t(c.tryGetPolyline())
        if(!pts) {
          const knots=curveBreakpoints(c), angle=p.model?.settings.modelAngleToleranceRadians || Math.PI/180
          const candidate=knots.slice(1,-1).map((u,i)=>[u-(u-knots[i])*1e-7,u+(knots[i+2]-u)*1e-7])
          if(c.isClosed)candidate.push([knots.at(-1),knots[0]])
          if(candidate.every(([a,b])=>V.dot(c.tangentAt(a),c.tangentAt(b))>=Math.cos(angle)))return g
        }
        return pts
          ? roundPolyline(
              Array.from({ length: pts.count }, (_, i) => pts.get(i)),
              rad,
              r,
              t,
            )
          : null
      }),
    )
    if (rounded) return [rounded]
    const m = new Model(p.kernel)
    try {
      const id = addGraphGeometry(m, g, p.model || m),
        [out] = executeTangents(m, 'FilletCorners', [id], [rad])
      return m.withObject(out, (c) => [native(c)])
    } finally {
      m.dispose()
    }
  })
  set(
    'goldArc3',
    'Arc per tres punts',
    ['Inici', 'Punt interior', 'Final'],
    ['Arc', 'Radi', 'Longitud'],
    ([a, b, c], p) =>
      owned((t) => {
        const r = p.kernel,
          arc = t(r.Arc.createFromPoints(xyz(a), xyz(b), xyz(c)))
        if (!arc?.isValid) throw Error('Els punts no formen cap arc.')
        const curve = t(r.ArcCurve.createFromArc(arc))
        return [native(curve), arc.radius, curveLengthMap(curve).total]
      }),
  )
}
