import { gradientAt } from './gh2-gradient-evaluate.js'
import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, curveLengthMap, curveBreakpoints } from './graph-curves.js'
import { point, shape, unit, xyz, world } from './graph-gh2-geometry.js'

const norm = (v) => Math.hypot(...v)
const plus = (a, b, k) => V.add(a, V.mul(b, k))
function linearSystem(m, rhs) {
  const n = m.length,
    k = rhs[0].length
  if (n > 500) throw Error('El sistema d’interpolació és massa gran.')
  for (let i = 0; i < n; i++) {
    let pivot = i
    for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j
    if (Math.abs(m[pivot][i]) < 1e-12) throw Error('Les mostres formen un sistema singular.')
    ;[m[i], m[pivot]] = [m[pivot], m[i]]
    ;[rhs[i], rhs[pivot]] = [rhs[pivot], rhs[i]]
    for (let j = i + 1; j < n; j++) {
      const f = m[j][i] / m[i][i]
      if (!f) continue
      for (let c = i + 1; c < n; c++) m[j][c] -= f * m[i][c]
      for (let c = 0; c < k; c++) rhs[j][c] -= f * rhs[i][c]
    }
  }
  for (let i = n - 1; i >= 0; i--)
    for (let c = 0; c < k; c++) {
      for (let j = i + 1; j < n; j++) rhs[i][c] -= m[i][j] * rhs[j][c]
      rhs[i][c] /= m[i][i]
    }
  return rhs
}
function endTangent(p, q, r, step) {
  const a = V.sub(q, p),
    b = V.sub(r, q),
    u = norm(a),
    v = norm(b)
  const d = V.sub(V.mul(a, (2 * u + v) / (u * (u + v))), V.mul(b, u / (v * (u + v))))
  return V.mul(unit(d), u / step)
}
export function interpolated([ps, degree, style], params = {}) {
  const pts = ps.filter((v) => v != null).map(xyz)
  if (pts.length < 2 || ![1, 3].includes(degree) || ![0, 1, 2, 3, 4, 5].includes(style))
    throw Error('La interpolació GH2 admet graus 1 i 3 amb nusos uniformes, corda o arrel de corda.')
  const periodic = style >= 3
  if (periodic && V.dist(pts[0], pts.at(-1)) > 1e-8) pts.push(pts[0])
  if (degree === 1 || pts.length === 2) return [shape('Polyline', [pts])]
  const h = [],
    knots = [0],
    n = pts.length - 1
  for (let i = 0; i < n; i++) {
    const length = V.dist(pts[i], pts[i + 1])
    if (length < 1e-12) throw Error('Dos punts consecutius coincideixen.')
    h[i] = style % 3 === 0 ? 1 : style % 3 === 1 ? length : Math.sqrt(length)
    knots.push(knots[i] + h[i])
  }
  const K = periodic ? n : n + 1
  if (K > 500 || (periodic && n < 3)) throw Error('Nombre de mostres cúbiques GH2 fora de límits.')
  const m = Array.from({ length: K }, () => new Float64Array(K)),
    rhs = Array.from({ length: K }, () => [0, 0, 0])
  for (let i = periodic ? 0 : 1; i < n; i++) {
    const prev = (i + n - 1) % n,
      next = (i + 1) % K,
      delta = V.mul(V.sub(pts[i + 1], pts[i]), 1 / h[i]),
      before = V.mul(V.sub(pts[i], pts[prev]), 1 / h[prev])
    m[i][prev] = h[prev]
    m[i][i] = 2 * (h[prev] + h[i])
    m[i][next] = h[i]
    rhs[i] = V.mul(V.sub(delta, before), 6)
  }
  if (!periodic) {
    m[0][0] = 2 * h[0]
    m[0][1] = h[0]
    rhs[0] = V.mul(V.sub(V.mul(V.sub(pts[1], pts[0]), 1 / h[0]), endTangent(...pts.slice(0, 3), h[0])), 6)
    m[n][n - 1] = h[n - 1]
    m[n][n] = 2 * h[n - 1]
    rhs[n] = V.mul(
      V.sub(
        V.mul(endTangent(pts[n], pts[n - 1], pts[n - 2], h[n - 1]), -1),
        V.mul(V.sub(pts[n], pts[n - 1]), 1 / h[n - 1]),
      ),
      6,
    )
  }
  const M = linearSystem(m, rhs)
  if (periodic) M.push(M[0])
  const r = params.kernel ?? params.model?.r
  if (!r) throw Error('La interpolació requereix el nucli de corbes.')
  return [
    owned((keep) => {
      const c = keep(new r.NurbsCurve(3, false, 4, 3 * n + 1)),
        cv = keep(c.points()),
        kv = keep(c.knots())
      for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) kv.set(3 * i + k, knots[i])
      cv.set(0, [...pts[0], 1])
      for (let i = 0; i < n; i++) {
        const a = pts[i],
          b = pts[i + 1],
          s = h[i],
          sec = V.mul(V.sub(b, a), 1 / s)
        const da = plus(sec, V.add(V.mul(M[i], 2), M[i + 1]), -s / 6),
          db = plus(sec, V.add(M[i], V.mul(M[i + 1], 2)), s / 6)
        cv.set(3 * i + 1, [...plus(a, da, s / 3), 1])
        cv.set(3 * i + 2, [...plus(b, db, -s / 3), 1])
        cv.set(3 * i + 3, [...b, 1])
      }
      if (!c.isValid) throw Error('La corba interpolada és invàlida.')
      return shape('Native', [c.encode()])
    }),
  ]
}
function binomial(n, k) {
  let v = 1
  for (let j = 1; j <= k; j++) v *= (n + 1 - j) / j
  return v
}
// Compose the curve jet with the inverse arc-length jet. Coefficients below are Taylor coefficients.
function arcJet(derivatives, order) {
  const fact = [1, 1, 2, 6, 24, 120],
    d = derivatives
  const speed = [norm(d[1])],
    radius = [0],
    inverse = [0]
  if (speed[0] < 1e-12) throw Error('La tangent al punt d’unió és nul·la.')
  for (let k = 1; k < order; k++) {
    let squared = 0,
      lower = 0
    for (let j = 0; j <= k; j++) squared += V.dot(d[j + 1], d[k - j + 1]) / (fact[j] * fact[k - j])
    for (let j = 1; j < k; j++) lower += speed[j] * speed[k - j]
    speed[k] = (squared - lower) / (2 * speed[0])
  }
  for (let k = 1; k <= order; k++) radius[k] = speed[k - 1] / k
  const power = (a, n, k) => {
    let out = [1]
    for (let j = 0; j < n; j++) {
      const product = Array(k + 1).fill(0)
      for (let m = 0; m < out.length; m++)
        for (let r = 1; r < a.length && m + r <= k; r++) product[m + r] += out[m] * a[r]
      out = product
    }
    return out[k] ?? 0
  }
  for (let k = 1; k <= order; k++) {
    let v = k === 1 ? 1 : 0
    for (let j = 2; j <= k; j++) v -= radius[j] * power(inverse, j, k)
    inverse[k] = v / radius[1]
  }
  const ds = [d[0]]
  for (let k = 1; k <= order; k++) {
    let v = [0, 0, 0]
    for (let j = 1; j <= k; j++) v = plus(v, d[j], (fact[k] / fact[j]) * power(inverse, j, k))
    ds.push(v)
  }
  return ds
}
function endpoint(g, end, order, p) {
  return withCurve(g, p, (c) => {
    const t = c.domain[end ? 1 : 0]
    return order ? arcJet(c.derivativeAt(t, order), order) : [c.pointAt(t)]
  })
}
export function blend([a, b, order, bulgeA = 1, bulgeB = 1], p) {
  if (!Number.isInteger(order) || order < 0 || order > 4 || ![bulgeA, bulgeB].every(Number.isFinite))
    throw Error('Continuïtat o tensions de l’enllaç GH2 no admeses.')
  const A = endpoint(a, true, order, p),
    B = endpoint(b, false, order, p),
    n = 2 * order + 1,
    cp = Array(n + 1)
  cp[0] = A[0]
  cp[n] = B[0]
  if (!order) return [shape('Line', [A[0], B[0]])]
  const scale = (12 * V.dist(A[0], B[0])) / (n + 1)
  for (let k = 1; k <= order; k++) {
    let fac = 1
    for (let i = 0; i < k; i++) fac *= n - i
    let s = V.mul(A[k], (scale * bulgeA) ** k / fac),
      e = V.mul(B[k], (-scale * bulgeB) ** k / fac)
    for (let j = 0; j < k; j++) {
      const f = (-1) ** (k - j) * binomial(k, j)
      s = plus(s, cp[j], -f)
      e = plus(e, cp[n - j], -f)
    }
    cp[k] = s
    cp[n - k] = e
  }
  const r = p.kernel ?? p.model?.r
  return [
    owned((keep) => {
      const c = keep(r.NurbsCurve.create(false, n, cp))
      if (!c?.isValid) throw Error('Enllaç NURBS invàlid.')
      c.domain = [0, curveLengthMap(c).total]
      return shape('Native', [c.encode()])
    }),
  ]
}
function bending([g], p) {
  return withCurve(g, p, (c) => {
    const [lo, hi] = c.domain,
      knots = c.toNurbsCurve()
    let n
    try {
      const ks = knots.knots()
      try {
        n = Math.max(64, Math.min(4000, 8 * ks.count))
      } finally {
        ks.delete()
      }
    } finally {
      knots.delete()
    }
    const K = (x) => norm(c.curvatureAt(x)),
      ts = [],
      h = (hi - lo) / n
    let a = K(lo),
      b = K(lo + h)
    for (let i = 1; i < n; i++) {
      const d = K(lo + h * (i + 1))
      if (b > a && b >= d && b > 1e-9) {
        let x = lo + h * (i - 1),
          y = lo + h * (i + 1)
        for (let j = 0; j < 48; j++) {
          const u = (2 * x + y) / 3,
            v = (x + 2 * y) / 3
          if (K(u) < K(v)) x = u
          else y = v
        }
        ts.push((x + y) / 2)
      }
      a = b
      b = d
    }
    return [
      ts.map((t) => point(c.pointAt(t))),
      ts.map((value) => ({ kind: 'gh2Locus', mode: 0, value })),
      ts.map((t) => 1 / K(t)),
    ]
  })
}
export const splineOps = {
  gh2CurveThroughPoints: interpolated,
  gh2BlendCurve: blend,
  gh2BlendCurveBulge: blend,
  gh2BendingPoints: bending,
}
export { linearSystem }

function closestBlendParameter(c, target) {
  const [lo, hi] = c.domain
  const d2 = (t) => {
    const delta = V.sub(c.pointAt(t), target)
    return V.dot(delta, delta)
  }
  let best = Math.min(d2(lo), d2(hi)),
    a = d2(lo),
    b = d2(lo + (hi - lo) / 32)
  for (let j = 1; j < 32; j++) {
    const z = d2(lo + ((hi - lo) * (j + 1)) / 32)
    if (b <= a && b <= z) {
      let x = lo + ((hi - lo) * (j - 1)) / 32,
        y = lo + ((hi - lo) * (j + 1)) / 32
      for (let k = 0; k < 40; k++) {
        const t = (2 * x + y) / 3,
          u = (x + 2 * y) / 3
        if (d2(t) < d2(u)) y = u
        else x = t
      }
      best = Math.min(best, d2((x + y) / 2))
    }
    a = b
    b = z
  }
  return Math.sqrt(best)
}
function blendThrough([a, b, pt, order], p) {
  const target = xyz(pt),
    cache = new Map()
  function distance(t) {
    if (!cache.has(t)) {
      const [g] = blend([a, b, order, t, t], p)
      cache.set(
        t,
        withCurve(g, p, (c) => closestBlendParameter(c, target)),
      )
    }
    return cache.get(t)
  }
  let best = 0,
    d = Infinity
  for (const [lo, hi] of [
    [0, 2],
    [2, 5],
    [5, 10],
    [10, 50],
    [50, 100],
    [100, 500],
  ]) {
    let index = 0,
      local = Infinity
    for (let k = 0; k <= 12; k++) {
      const t = lo + ((hi - lo) * k) / 12,
        s = distance(t)
      if (s < local) {
        local = s
        index = k
      }
    }
    let l = lo + ((hi - lo) * Math.max(0, index - 1)) / 12,
      h = lo + ((hi - lo) * Math.min(12, index + 1)) / 12
    for (let k = 0; k < 46; k++) {
      const x = (2 * l + h) / 3,
        y = (l + 2 * h) / 3
      if (distance(x) < distance(y)) h = y
      else l = x
    }
    const t = (l + h) / 2,
      s = distance(t)
    if (s < d) {
      d = s
      best = t
    }
    if (d <= 1e-6) break
  }
  if (d > 1e-6) throw Error('Cap enllaç trobat passa pel punt dins la tolerància de 0,000001.')
  return blend([a, b, order, best, best], p)
}
function connect([values, close, bulge, order], p) {
  const parts = values.filter(Boolean),
    r = p.kernel ?? p.model?.r
  if (!parts.length || parts.length > 500) throw Error('La connexió requereix entre una i 500 corbes.')
  const joins = []
  return owned((keep) => {
    const c = keep(new r.PolyCurve())
    const append = (g) =>
      withCurve(g, p, (src) => {
        if (!c.appendCurve(src)) throw Error('No s’ha pogut unir un tram de la policorba.')
      })
    const gap = (a, b) => {
      const e = withCurve(a, p, (src) => src.pointAtEnd),
        s = withCurve(b, p, (src) => src.pointAtStart)
      if (V.dist(e, s) < 0.1 * (p.model?.tolerance ?? 0.001)) {
        joins.push(null)
        return
      }
      const [g] = blend([a, b, order, bulge, bulge], p)
      append(g)
      joins.push(g)
    }
    append(parts[0])
    for (let i = 1; i < parts.length; i++) {
      gap(parts[i - 1], parts[i])
      append(parts[i])
    }
    if (close) gap(parts.at(-1), parts[0])
    if (!c.isValid) throw Error('La policorba connectada és invàlida.')
    return [shape('Native', [c.encode()]), joins]
  })
}
splineOps.gh2BlendThroughPoint = blendThrough
splineOps.gh2ConnectCurves = connect

function osculating([g, gradient], p) {
  const [, loci] = bending([g], p)
  const circles = [],
    radii = []
  withCurve(g, p, (c) => {
    for (const { value: t } of loci) {
      const k = c.curvatureAt(t),
        R = 1 / norm(k),
        tan = unit(c.tangentAt(t)),
        out = V.mul(unit(k), -1)
      if (!Number.isFinite(R)) continue
      const center = V.sub(c.pointAt(t), V.mul(out, R)),
        plane = { kind: 'plane', origin: center, x: tan, y: out, n: unit(V.cross(tan, out)) }
      circles.push(shape('Circle', [center, R], plane))
      radii.push({
        kind: 'textTag',
        text: String(Number(R.toFixed(6))),
        plane: { ...world, origin: center },
        height: 0,
      })
    }
  })
  if (gradient && circles.length) {
    const rs = circles.map((c) => c.args[1]),
      lo = Math.min(...rs),
      hi = Math.max(...rs),
      grad = {
        ...gradient,
        domain: gradient.domain.map((v, i) => (gradient.autoBounds?.[i] && lo !== hi ? (i ? hi : lo) : v)),
      }
    circles.forEach((c, i) => {
      const colour = gradientAt(grad, rs[i]),
        hex = '#' + ['r', 'g', 'b'].map((k) => Math.round(colour[k]).toString(16).padStart(2, '0')).join('')
      c.gh2Meta = { 'Display·Colour': colour }
      c.previewColor = hex
      radii[i].gh2Meta = c.gh2Meta
      radii[i].color = hex
    })
  }
  return [circles, radii]
}
splineOps.gh2OsculatingGraph = osculating
function classifiedDomains(g, p, arcs) {
  return withCurve(g, p, (c) => {
    const breaks = c.segmentCount
        ? Array.from({ length: c.segmentCount + 1 }, (_, i) => (i ? c.segmentDomain(i - 1)[1] : c.domain[0]))
        : curveBreakpoints(c),
      rows = []
    function geometry(seg) {
      if (arcs) {
        if (!seg.isArc(1e-8)) return
        const a = seg.tryGetArc(1e-8)
        if (!a) return
        try {
          return { center: a.center, radius: a.radius, n: a.plane.zAxis }
        } finally {
          a.delete()
        }
      }
      if (seg.isLinear(1e-8)) return { direction: unit(V.sub(seg.pointAtEnd, seg.pointAtStart)) }
    }
    for (let i = 1; i < breaks.length; i++) {
      const segment = c.trim(breaks[i - 1], breaks[i])
      if (!segment) throw Error('No s’ha pogut classificar el tram de la corba.')
      let g
      try {
        g = geometry(segment)
      } finally {
        segment.delete()
      }
      if (!g) continue
      const prev = rows.at(-1),
        same =
          prev &&
          prev.max === breaks[i - 1] &&
          (arcs
            ? V.dist(prev.g.center, g.center) < 1e-8 &&
              Math.abs(g.radius - prev.g.radius) < 1e-8 &&
              Math.abs(V.dot(g.n, prev.g.n)) > 1 - 1e-8
            : V.dot(prev.g.direction, g.direction) > 1 - 1e-8)
      if (same) prev.max = breaks[i]
      else rows.push({ min: breaks[i - 1], max: breaks[i], g })
    }
    const spans = rows.map(({ min, max }) => ({ kind: 'domain', min, max }))
    return [spans, spans.length]
  })
}
splineOps.gh2CurveCircularDomains = ([g], p) => classifiedDomains(g, p, true)
splineOps.gh2CurveLinearDomains = ([g], p) => classifiedDomains(g, p, false)
splineOps.gh2TrimCurve = ([g, d], p) =>
  withCurve(g, p, (c) => {
    const [lo, hi] = c.domain,
      a = Math.max(lo, d.min),
      b = Math.min(hi, d.max)
    if (d?.kind !== 'domain' || !(b > a)) throw Error('L’interval de retall no solapa la corba.')
    const sub = c.trim(a, b)
    if (!sub) throw Error('El nucli no ha pogut retallar la corba.')
    try {
      return [shape('Native', [sub.encode()])]
    } finally {
      sub.delete()
    }
  })
