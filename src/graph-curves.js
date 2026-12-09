import { V, planes } from './math.js'
import { Model, nativePlane, owned } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'

const origin = [0, 0, 0]
const world = { kind: 'plane', origin, ...planes.Top }
const point = (p) => ({ kind: 'point', p })
const vector = (v) => ({ kind: 'vector', v })
const shape = (op, args, plane = world) => ({ kind: 'shape', op, args, plane })
const fail = (message) => {
  throw Error(message)
}
const scalar = (x) => (Number.isFinite(Number(x)) ? Number(x) : fail('Cal un valor numèric finit.'))
function xyz(p) {
  const pos = Array.isArray(p) ? p : p?.p || p?.v || p?.origin
  if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite))
    fail('Cal un punt o vector 3D vàlid.')
  return pos
}
function unit(v) {
  if (Math.hypot(...v) < 1e-14) fail('El vector de direcció és nul.')
  return V.unit(v)
}
function frame(value = world) {
  const x = unit(value.x || value.xAxis || planes.Top.x)
  const n = unit(V.cross(x, value.y || value.yAxis || planes.Top.y))
  return { kind: 'plane', origin: xyz(value), x, y: V.cross(n, x), n }
}
const local = (p, pl) => [pl.x, pl.y, pl.n].map((axis) => V.dot(V.sub(p, pl.origin), axis))
const fromLocal = ([x, y, z], pl) =>
  V.add(pl.origin, V.add(V.mul(pl.x, x), V.add(V.mul(pl.y, y), V.mul(pl.n, z))))
const fraction = (a, b, u) => a + (b - a) * u
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
function kernel(params) {
  return (
    params.kernel ||
    params.model?.r ||
    fail('Cal carregar el nucli geomètric per consultar aquesta corba.')
  )
}

// Obtain a temporary analytic curve for ordinary graph shapes. Use the shared model materializer
// for compound transforms and other geometry, without adding transient objects to the user's document.
export function withNative(g, p, fn) {
  const r = kernel(p)
  if (g?.op === 'Reference') {
    if (!p.model) fail('La definició referencia un objecte d’un document 3DM que cal obrir.')
    return p.model.withObject(g.args[0], (geo) => fn(geo, r))
  }
  return owned((keep) => {
    const a = g?.args || []
    let geo
    if (g?.kind === 'point') geo = keep(new r.Point(xyz(g)))
    else if (g?.op === 'Line') geo = keep(new r.LineCurve(a[0], a[1]))
    else if (g?.op === 'Polyline') geo = keep(new r.PolylineCurve(a[0]))
    else if (g?.op === 'NurbsCurve' || g?.op === 'Curve') {
      const degree = g.op === 'Curve' ? Math.min(3, a[0].length - 1) : a[1]
      geo = keep(r.NurbsCurve.create(g.op === 'NurbsCurve' && a[2], degree, a[0]))
    } else if (g?.op === 'Circle') {
      const c = keep(new r.Circle(a[0], a[1]))
      c.plane = nativePlane(frame(g.plane), a[0])
      geo = keep(r.ArcCurve.createFromCircle(c))
    } else {
      const tmp = new Model(r)
      try {
        const id = addGraphGeometry(tmp, g, p.model || tmp)
        return tmp.withObject(id, (entity) => fn(entity, r))
      } finally {
        tmp.dispose()
      }
    }
    if (!geo?.isValid) fail('Geometria buida o invàlida.')
    return fn(geo, r)
  })
}
export function withCurve(g, p, fn) {
  return withNative(g, p, (geo, r) => {
    if (geo.objectType.value !== r.ObjectType.Curve.value) fail('L’entrada ha de ser una corba.')
    return fn(geo, r)
  })
}
function breakpoints(c) {
  const [a, b] = c.domain
  if (!(b > a)) fail('La corba té un domini buit.')
  if (c.spanCount <= 1) return [a, b]
  return owned((keep) => {
    let knots
    if (typeof c.knots === 'function') knots = keep(c.knots()).toList()
    else {
      const nurbs = keep(c.toNurbsCurve())
      if (!nurbs) fail('No es poden determinar els trams de la corba.')
      knots = keep(nurbs.knots())
        .toList()
        .map((t) => c.getCurveParameterFromNurbsFormParameter(t))
        .filter(([ok]) => ok)
        .map(([, t]) => t)
    }
    return [...new Set([a, ...knots.filter((t) => t > a && t < b), b])].sort((x, y) => x - y)
  })
}
const gaussNodes = [0, -0.5384693101056831, 0.5384693101056831, -0.906179845938664, 0.906179845938664]
const gaussWeights = [
  0.5688888888888889, 0.4786286704993665, 0.4786286704993665, 0.2369268850561891, 0.2369268850561891,
]
const speed = (c, t) => Math.hypot(...c.derivativeAt(t, 1)[1])
function gaussLength(c, a, b) {
  const mid = (a + b) / 2,
    half = (b - a) / 2
  let sum = 0
  for (let i = 0; i < 5; i++) sum += gaussWeights[i] * speed(c, mid + half * gaussNodes[i])
  return sum * half
}
// Integrate over native knot spans. The length/parameter table also supports nonuniform parameter speeds.
function measure(c) {
  const breaks = breakpoints(c)
  const spans = []
  let total = 0
  function integrate(a, b, estimate, depth) {
    const mid = (a + b) / 2,
      left = gaussLength(c, a, mid),
      right = gaussLength(c, mid, b)
    const length = left + right
    if (!Number.isFinite(length)) fail('No es pot mesurar la longitud de la corba.')
    if (Math.abs(length - estimate) > 2e-10 * Math.max(1, length)) {
      if (depth >= 15) fail('No s’ha pogut assolir la precisió de longitud en aquest tram.')
      integrate(a, mid, left, depth + 1)
      integrate(mid, b, right, depth + 1)
    } else {
      spans.push({ a, b, start: total, length })
      total += length
    }
  }
  for (let i = 1; i < breaks.length; i++)
    integrate(breaks[i - 1], breaks[i], gaussLength(c, breaks[i - 1], breaks[i]), 0)
  if (!(total > 1e-12)) fail('La corba té longitud nul·la.')
  function parameter(length) {
    if (length <= 0) return breaks[0]
    if (length >= total) return breaks.at(-1)
    let lower = 0,
      upper = spans.length - 1
    while (lower < upper) {
      const i = (lower + upper) >> 1
      if (spans[i].start + spans[i].length < length) lower = i + 1
      else upper = i
    }
    const span = spans[lower],
      target = length - span.start
    let lo = span.a,
      hi = span.b,
      t = fraction(lo, hi, target / span.length)
    for (let i = 0; i < 30; i++) {
      const residual = gaussLength(c, span.a, t) - target
      if (Math.abs(residual) <= 1e-10 * Math.max(1, total)) return t
      if (residual > 0) hi = t
      else lo = t
      const deriv = speed(c, t),
        next = t - residual / deriv
      t = Number.isFinite(next) && next > lo && next < hi ? next : (lo + hi) / 2
    }
    return t
  }
  function lengthAt(t) {
    if (t <= breaks[0]) return 0
    if (t >= breaks.at(-1)) return total
    const span = spans.find((s) => t <= s.b)
    return span.start + gaussLength(c, span.a, t)
  }
  return { total, breaks, parameter, lengthAt }
}
function curveKinks(c, breaks, r) {
  const out = []
  for (const t of breaks.slice(1, -1)) {
    const below = c.derivativeAtSide(t, 1, r.CurveEvaluationSide.Below)[1]
    const above = c.derivativeAtSide(t, 1, r.CurveEvaluationSide.Above)[1]
    // GH1 uses first-derivative (C1) discontinuities, including abrupt speed changes on a line.
    if (V.dist(below, above) > 1e-9 * Math.max(1, Math.hypot(...below), Math.hypot(...above)))
      out.push(t)
  }
  return out
}
function divide(c, count, kinks, r) {
  if (!Number.isInteger(count) || count < 0 || count > 20000)
    fail('Tria entre 0 i 20.000 divisions enteres.')
  const ts = []
  let breaks
  if (count > 0) {
    const m = measure(c)
    breaks = m.breaks
    for (let i = 0; i < count + (c.isClosed ? 0 : 1); i++) ts.push(m.parameter((m.total * i) / count))
  }
  if (kinks) {
    breaks ||= breakpoints(c)
    const eps = 1e-10 * (breaks.at(-1) - breaks[0])
    ts.push(...curveKinks(c, breaks, r))
    ts.sort((a, b) => a - b)
    for (let i = ts.length - 1; i > 0; i--) if (ts[i] - ts[i - 1] < eps) ts.splice(i, 1)
  }
  return [ts.map((t) => point(c.pointAt(t))), ts.map((t) => vector(c.tangentAt(t))), ts]
}
function nativeBounds(geo) {
  const b = geo.getBoundingBox(true)
  try {
    if (!b.isValid) fail('No es poden obtenir els límits de la geometria.')
    return { min: b.min, max: b.max }
  } finally {
    b.delete()
  }
}
function partBounds(c, a, b) {
  if (a === c.domain[0] && b === c.domain[1]) return nativeBounds(c)
  const trimmed = c.trim(a, b)
  if (!trimmed) fail('No es pot acotar aquest tram de corba.')
  try {
    return nativeBounds(trimmed)
  } finally {
    trimmed.delete()
  }
}
const d2 = (a, b) => V.dot(V.sub(a, b), V.sub(a, b))
// On a polynomial Bézier span, the distance can have an interior extremum only
// where (C - query) · C' vanishes. Bernstein bounds isolate all candidate parameters.
function polynomialNearest(curve, query) {
  const degree = curve.degree
  if (degree < 2 || degree > 12 || curve.isRational) return null
  const breaks = breakpoints(curve)
  const choose = (n, k) => {
    let a = 1
    for (let i = 1; i <= k; i++) a = (a * (n - i + 1)) / i
    return a
  }
  let best = null
  function test(param) {
    const q = curve.pointAt(param),
      d = V.dist(q, query)
    if (!best || d < best[2]) best = [point(q), param, d]
  }
  function isolate(values, a, b, level) {
    const min = Math.min(...values),
      max = Math.max(...values)
    if (min > 0 || max < 0) return
    if (level === 38 || min === max) {
      test((a + b) / 2)
      return
    }
    const left = [values[0]],
      right = [values.at(-1)]
    let row = values
    while (row.length > 1) {
      row = row.slice(1).map((v, i) => (v + row[i]) / 2)
      left.push(row[0])
      right.push(row.at(-1))
    }
    const mid = (a + b) / 2
    isolate(left, a, mid, level + 1)
    isolate(right.reverse(), mid, b, level + 1)
  }
  for (let i = 1; i < breaks.length; i++) {
    const a = breaks[i - 1],
      b = breaks[i]
    const pts = owned((t) => {
      const seg = t(curve.trim(a, b))
      if (!seg?.points) return null
      const ctrl = t(seg.points())
      if (ctrl.count !== degree + 1) return null
      return Array.from({ length: ctrl.count }, (_, i) => ctrl.get(i).slice(0, 3))
    })
    if (!pts) return null
    const tangents = pts.slice(1).map((v, k) => V.mul(V.sub(v, pts[k]), degree))
    const values = Array(2 * degree).fill(0)
    for (let m = 0; m <= degree; m++)
      for (let n = 0; n < degree; n++)
        values[m + n] +=
          (V.dot(V.sub(pts[m], query), tangents[n]) * choose(degree, m) * choose(degree - 1, n)) /
          choose(2 * degree - 1, m + n)
    test(a)
    test(b)
    isolate(values, a, b, 0)
  }
  return best
}
// A rational circle's angle is monotone along one revolution, but is not its
// NURBS parameter. Invert the angle in the original domain and verify the point.
function circleParameter(curve, center, normal, radius, target) {
  const [start, end] = curve.domain
  const tolerance = 64 * Number.EPSILON * Math.max(radius, Math.hypot(...target), 1)
  for (const t of [start, end]) {
    const p = curve.pointAt(t)
    if (V.dist(p, target) <= tolerance) return [point(p), t]
  }
  const x = V.unit(V.sub(curve.pointAt(start), center))
  let y = V.unit(V.cross(normal, x))
  if (V.dot(y, curve.tangentAt(start)) < 0) y = V.mul(y, -1)
  const angle = (p) => {
    const v = V.sub(p, center)
    const a = Math.atan2(V.dot(v, y), V.dot(v, x))
    return a < 0 ? a + 2 * Math.PI : a
  }
  const targetAngle = angle(target)
  let lo = start, hi = end
  for (let i = 0; i < 52; i++) {
    const mid = (lo + hi) / 2
    if (mid === lo || mid === hi) break
    if (angle(curve.pointAt(mid)) < targetAngle) lo = mid
    else hi = mid
  }
  const t = (lo + hi) / 2, p = curve.pointAt(t)
  return V.dist(p, target) <= tolerance ? [point(p), t] : null
}
function nearestOnCurve(c, query) {
  if (c.constructor.name === 'NurbsCurve' && c.isRational) {
    const arc = c.tryGetArc(1e-10)
    if (arc) {
      try {
        const center = arc.center, axis = arc.plane.zAxis, radius = arc.radius
        const offset = V.sub(query, center)
        if (
          Math.hypot(...V.sub(offset, V.mul(axis, V.dot(offset, axis)))) <
          1e-12 * Math.max(1, radius)
        ) {
          const t = c.domain[0],
            at = c.pointAt(t)
          return [point(at), t, V.dist(query, at)]
        }
        const target = arc.closestPoint(query)
        const projected = circleParameter(c, center, axis, radius, target)
        if (projected) return [...projected, V.dist(query, projected[0].p)]
      } finally {
        arc.delete()
      }
    }
  }
  if (c.segmentCount)
    return owned((keep) => {
      let best = null
      for (let i = 0; i < c.segmentCount; i++) {
        const segment = keep(c.segmentCurve(i))
        const [pt, ts, d] = nearestOnCurve(segment, query)
        if (!best || d < best[2]) best = [pt, c.polyCurveParameter(i, ts), d]
      }
      return best
    })
  if (c.constructor.name === 'NurbsCurve') {
    const nearest = polynomialNearest(c, query)
    if (nearest) return nearest
  }
  const knots = breakpoints(c)
  let tBest = knots[0],
    best2 = d2(query, c.pointAt(tBest))
  const consider = (t) => {
    const d = d2(query, c.pointAt(t))
    if (d < best2 || (d === best2 && t < tBest)) {
      best2 = d
      tBest = t
    }
  }
  if (c.constructor.name === 'ArcCurve') {
    const arc = c.arc()
    try {
      const [start, end] = arc.angleDomain,
        ang = arc.closestParameter(query)
      if (Number.isFinite(ang)) consider(fraction(knots[0], knots.at(-1), (ang - start) / (end - start)))
      consider(knots.at(-1))
    } finally {
      arc.delete()
    }
  } else if (c.degree === 1 && !c.isRational) {
    for (let i = 1; i < knots.length; i++) {
      const a = knots[i - 1],
        b = knots[i],
        start = c.pointAt(a),
        seg = V.sub(c.pointAt(b), start),
        len2 = V.dot(seg, seg)
      consider(len2 ? fraction(a, b, clamp(V.dot(V.sub(query, start), seg) / len2, 0, 1)) : a)
    }
  } else {
    // Each trimmed control hull bounds its curve, including rational NURBS. Discard a span
    // only when that bound cannot improve the current distance beyond the geometric tolerance.
    const hull = nativeBounds(c),
      tol = Math.max(1, V.dist(hull.min, hull.max)) * 2e-8
    let visited = 0
    const refine = (a, b, t) => {
      for (let i = 0; i < 10; i++) {
        const [p, dp, ddp] = c.derivativeAt(t, 2),
          delta = V.sub(p, query)
        const denominator = V.dot(dp, dp) + V.dot(delta, ddp)
        if (Math.abs(denominator) < 1e-18) break
        const next = clamp(t - V.dot(delta, dp) / denominator, a, b)
        if (Math.abs(next - t) < 1e-14 * (b - a)) break
        t = next
      }
      consider(t)
    }
    const lower = (box) =>
      d2(
        query,
        box.min.map((x, i) => clamp(query[i], x, box.max[i])),
      )
    const visit = (a, b, bound, depth) => {
      if (Math.sqrt(bound) >= Math.sqrt(best2) - tol) return
      if (++visited > 30000 || depth > 45)
        fail('No s’ha pogut certificar la proximitat d’aquesta corba.')
      const mid = (a + b) / 2
      consider(mid)
      if (depth < 3) refine(a, b, mid)
      const left = lower(partBounds(c, a, mid)),
        right = lower(partBounds(c, mid, b))
      if (left <= right) {
        visit(a, mid, left, depth + 1)
        visit(mid, b, right, depth + 1)
      } else {
        visit(mid, b, right, depth + 1)
        visit(a, mid, left, depth + 1)
      }
    }
    for (const t of knots) consider(t)
    for (let i = 1; i < knots.length; i++) refine(knots[i - 1], knots[i], (knots[i - 1] + knots[i]) / 2)
    for (let i = 1; i < knots.length; i++)
      visit(knots[i - 1], knots[i], lower(partBounds(c, knots[i - 1], knots[i])), 0)
  }
  return [point(c.pointAt(tBest)), tBest, Math.sqrt(best2)]
}

const blankBounds = () => ({
  min: [Infinity, Infinity, Infinity],
  max: [-Infinity, -Infinity, -Infinity],
})
function addPoint(box, p) {
  for (let i = 0; i < 3; i++) {
    box.min[i] = Math.min(box.min[i], p[i])
    box.max[i] = Math.max(box.max[i], p[i])
  }
  return box
}
const addBounds = (a, b) => addPoint(addPoint(a, b.min), b.max)
const boxShape = (bounds, plane) =>
  shape(
    'DomainBox',
    bounds.min.map((v, i) => [v, bounds.max[i]]),
    plane,
  )
function corners(box) {
  if (box?.op !== 'DomainBox') fail('Cal una caixa amb dominis X, Y i Z.')
  const [x, y, z] = box.args.map((d) => [Math.min(...d), Math.max(...d)])
  const pl = frame(box.plane)
  return [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ].map(([i, j, k]) => fromLocal([x[i], y[j], z[k]], pl))
}
function tightCurveBounds(c) {
  const domain = breakpoints(c),
    curveBounds = nativeBounds(c),
    tol = Math.max(1, V.dist(curveBounds.min, curveBounds.max)) * 2e-8
  const known = blankBounds(),
    envelope = blankBounds()
  for (const t of domain) addPoint(known, c.pointAt(t))
  let visited = 0
  const visit = (a, b) => {
    if (++visited > 30000 || (a + b) / 2 === a || (a + b) / 2 === b)
      fail('No s’han pogut acotar els extrems de la corba.')
    const hull = partBounds(c, a, b),
      mid = (a + b) / 2
    addPoint(known, c.pointAt(mid))
    if (hull.min.every((v, i) => v >= known.min[i] - tol && hull.max[i] <= known.max[i] + tol)) {
      addBounds(envelope, hull)
      return
    }
    visit(a, mid)
    visit(mid, b)
  }
  for (let i = 1; i < domain.length; i++) visit(domain[i - 1], domain[i])
  return envelope
}
export function geometryBounds(g, pl, p) {
  if (g?.kind === 'goldGroup') {
    if (!g.members.length) fail('El grup és buit.')
    return g.members.reduce((bounds, member) => addBounds(bounds, geometryBounds(member, pl, p)), blankBounds())
  }
  if (g?.kind === 'point') return addPoint(blankBounds(), local(xyz(g), pl))
  if (g?.op === 'DomainBox')
    return corners(g).reduce((b, pt) => addPoint(b, local(pt, pl)), blankBounds())
  if (g?.op === 'Sphere' || g?.op === 'Cylinder' || g?.op === 'Circle') {
    const [center, r, h = 0] = g.args,
      a = local(center, pl),
      normal = frame(g.plane).n,
      box = blankBounds()
    for (const [i, axis] of [pl.x, pl.y, pl.n].entries()) {
      const d = V.dot(axis, normal),
        radial = g.op === 'Sphere' ? r : r * Math.sqrt(Math.max(0, 1 - d * d))
      const end = g.op === 'Cylinder' ? a[i] + d * h : a[i]
      box.min[i] = Math.min(a[i], end) - radial
      box.max[i] = Math.max(a[i], end) + radial
    }
    return box
  }
  return withNative(g, p, (native, r) =>
    owned((keep) => {
      const h = keep(native.duplicate()),
        xf = keep(r.Transform.planeToPlane(nativePlane(pl, pl.origin), r.Plane.worldXY()))
      if (!h.transform(xf)) fail('No es pot expressar la geometria al pla de la caixa.')
      if (h.objectType.value === r.ObjectType.Curve.value) return tightCurveBounds(h)
      if (
        h.objectType.value === r.ObjectType.Mesh.value ||
        h.objectType.value === r.ObjectType.Point.value
      )
        return nativeBounds(h)
      const exact = p.model?.subdKernel
      if (exact && (h instanceof r.Brep || h instanceof r.Surface || h instanceof r.Extrusion)) {
        const copy = keep(exact.CommonObject.decode(h.encode()))
        const b = copy.getBoundingBox(true)
        const coords = q => [q.X, q.Y, q.Z]
        if (b?.Min && b?.Max && [...coords(b.Min),...coords(b.Max)].every(Number.isFinite))
          return {min:coords(b.Min),max:coords(b.Max)}
      }
      fail('La caixa ajustada per a aquesta mena de superfície encara no està implementada.')
    }),
  )
}

export function registerCurveComponents(def) {
  def(
    'lineSDL',
    'Línia per direcció',
    'Corbes',
    ['Inici', 'Direcció', 'Longitud'],
    ['Línia'],
    [undefined, vector([0, 0, 1]), 10],
    ([start, direction, length]) => {
      const a = xyz(start),
        delta = V.mul(unit(xyz(direction)), scalar(length))
      if (Math.hypot(...delta) < 1e-12) fail('La longitud de la línia és zero.')
      return [shape('Line', [a, V.add(a, delta)])]
    },
  )
  def(
    'nurbsCurve',
    'NURBS per punts de control',
    'Corbes',
    ['Vèrtexs', 'Grau', 'Periòdica'],
    ['Corba', 'Longitud', 'Domini'],
    [undefined, 3, false],
    ([vertices, degree, periodic], params) => {
      const pts = vertices.map(xyz)
      if (pts.length < 2) fail('Una corba NURBS requereix almenys dos punts de control.')
      const order = clamp(Math.round(scalar(degree)), 1, Math.min(11, pts.length - 1))
      if (typeof periodic !== 'boolean') fail('L’opció periòdica requereix un valor booleà.')
      const g = shape('NurbsCurve', [pts, order, periodic])
      return withCurve(g, params, (c) => [
        g,
        measure(c).total,
        { kind: 'domain', min: c.domain[0], max: c.domain[1] },
      ])
    },
    { listInputs: [0] },
  )
  def(
    'divideCurve',
    'Divideix corba',
    'Corbes',
    ['Corba', 'Divisions', 'Inclou canvis de tangent'],
    ['Punts', 'Tangents', 'Paràmetres'],
    [undefined, 10, false],
    ([g, n, k], p) => withCurve(g, p, (c, r) => divide(c, scalar(n), k === true, r)),
    { listOutputs: [0, 1, 2] },
  )
  def(
    'curveClosestPoint',
    'Punt més proper de corba',
    'Corbes',
    ['Punt', 'Corba'],
    ['Punt', 'Paràmetre', 'Distància'],
    [],
    ([pt, g], p) => withCurve(g, p, (c) => nearestOnCurve(c, xyz(pt))),
  )
  def(
    'planeOffset',
    'Desplaça pla',
    'Geometria',
    ['Pla', 'Distància'],
    ['Pla'],
    [world, 1],
    ([input, h]) => {
      const pl = frame(input)
      return [{ ...pl, origin: V.add(pl.origin, V.mul(pl.n, scalar(h))) }]
    },
  )
  def(
    'boxCorners',
    'Cantonades de caixa',
    'Sòlids',
    ['Caixa'],
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    [],
    ([box]) => corners(box).map(point),
  )
  def(
    'boundingBox',
    'Caixa delimitadora',
    'Sòlids',
    ['Geometria', 'Pla'],
    ['Caixa orientada', 'Caixa local'],
    [undefined, world],
    ([gs, input], p) => {
      const pl = frame(input)
      let bounds = gs.map((g) => geometryBounds(g, pl, p))
      if (p.unionBox && bounds.length) bounds = [bounds.reduce(addBounds, blankBounds())]
      return [bounds.map((b) => boxShape(b, pl)), bounds.map((b) => boxShape(b, world))]
    },
    { listInputs: [0], listOutputs: [0, 1] },
  )
}

export { measure as curveLengthMap, nearestOnCurve as closestCurveLocation, breakpoints as curveBreakpoints }
