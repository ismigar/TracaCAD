import { V } from './math.js'
import { owned } from './model.js'
import { sampleCurve } from './display.js'

export const snapModes = {
  end: 'Extrem',
  near: 'Proper',
  point: 'Punt',
  mid: 'Mig',
  center: 'Centre',
  intersection: 'Intersecció',
  perpendicular: 'Perpendicular',
  tan: 'Tangent',
  quad: 'Quadrant',
  knot: 'Nus',
  vertex: 'Vèrtex',
}
const tau = Math.PI * 2
const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v))
const atAngle = (c, t) => V.add(c.o, V.add(V.mul(c.x, c.r * Math.cos(t)), V.mul(c.y, c.r * Math.sin(t))))
const turn = (t) => ((t % tau) + tau) % tau
function onArc(c, p) {
  const d = V.sub(p, c.o),
    t = turn(Math.atan2(V.dot(d, c.y), V.dot(d, c.x)) - c.start)
  return t <= c.sweep + 1e-8 || tau - t < 1e-8
}
function lineOn(a, b, p) {
  const axis = V.sub(b, a),
    len = V.dot(axis, axis)
  return len ? V.dot(V.sub(p, a), axis) / len : 0
}
function addCurve(s, curve) {
  owned((keep) => {
    const poly = keep(curve.tryGetPolyline())
    if (poly) {
      const pts = Array.from({ length: poly.count }, (_, i) => poly.get(i))
      for (const p of pts) s.end.push(p)
      for (let i = 1; i < pts.length; i++) {
        s.lines.push([pts[i - 1], pts[i]])
        s.mid.push(lerp(pts[i - 1], pts[i], 0.5))
      }
      return
    }
    const circle = keep(curve.tryGetCircle()) || keep(curve.tryGetArc())
    if (circle) {
      const plane = circle.plane,
        start = circle.startAngle ?? 0,
        sweep = circle.angleRadians ?? tau
      const c = {
        o: circle.center,
        r: circle.radius,
        x: plane.xAxis,
        y: plane.yAxis,
        n: plane.zAxis,
        start,
        sweep,
      }
      s.circles.push(c)
      s.center.push(c.o)
      s.end.push(curve.pointAtStart)
      if (sweep < tau - 1e-8) s.end.push(curve.pointAtEnd)
      s.mid.push(atAngle(c, start + sweep / 2))
      return
    }
    const samples = sampleCurve(curve)
    if (samples.length < 2) return
    if (!curve.isClosed) s.end.push(curve.pointAtStart, curve.pointAtEnd)
    const nurbs = keep(curve.toNurbsCurve())
    if (nurbs) {
      const knots = keep(nurbs.knots()),
        pts = keep(nurbs.points()),
        values = knots.toList()
      const k = [values[0], ...values, values.at(-1)]
      const controls = Array.from({ length: pts.count }, (_, i) => pts.get(i))
      const degree = nurbs.degree,
        [lo, hi] = nurbs.domain
      const evaluate = (t) => evaluateNurbs(k, controls, degree, t)
      const steps = Math.max(64, Math.min(512, nurbs.spanCount * 8))
      const path = Array.from({ length: steps + 1 }, (_, i) => evaluate(lo + ((hi - lo) * i) / steps))
      for (const knot of new Set(values)) if (knot >= lo && knot <= hi) s.knot.push(evaluate(knot))
      // Find the halfway point by accumulated chord length, then evaluate on the curve itself.
      const lengths = [0]
      for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + V.dist(path[i], path[i - 1]))
      const half = lengths.at(-1) / 2,
        j = lengths.findIndex((l) => l >= half)
      if (j > 0)
        s.mid.push(
          evaluate(
            lo + ((hi - lo) * (j - 1 + (half - lengths[j - 1]) / (lengths[j] - lengths[j - 1]))) / steps,
          ),
        )
      const ellipse = curve.isClosed && curve.isEllipse()
      if (ellipse) {
        const bounds = keep(curve.getBoundingBox(true))
        s.center.push(lerp(bounds.min, bounds.max, 0.5))
      }
      s.curves.push({ path, lo, hi, evaluate, ellipse })
    }
  })
}
// Evaluate the homogeneous control points from openNURBS on their native knot interval.
function evaluateNurbs(knots, controls, degree, t) {
  let low = degree,
    high = controls.length
  while (high - low > 1) {
    const m = Math.floor((high + low) / 2)
    if (knots[m] <= t) low = m
    else high = m
  }
  const d = controls.slice(low - degree, low + 1).map((p) => [...p])
  for (let r = 1; r <= degree; r++)
    for (let j = degree; j >= r; j--) {
      const i = low - degree + j,
        span = knots[i + degree - r + 1] - knots[i]
      d[j] = lerp(d[j - 1], d[j], span ? (t - knots[i]) / span : 0)
    }
  const [x, y, z, w] = d[degree]
  return [x / w, y / w, z / w]
}
export function objectSnapData(model, info, data) {
  const s = {
    end: [],
    mid: [],
    center: [],
    point: data.points || [],
    knot: [],
    lines: [],
    circles: [],
    curves: [],
    vertices: [],
  }
  if (info.kind === 'Mesh') s.vertices = data.meshes.map((m) => m.position)
  if (info.kind === 'Curve') model.withObject(info.id, (g) => addCurve(s, g))
  if (info.kind === 'Brep' || info.kind === 'Extrusion')
    model.withObject(info.id, (g, attr, keep) => {
      const b = info.kind === 'Extrusion' ? keep(g.toBrep(true)) : g
      if (!b) return
      const edges = keep(b.edges())
      for (let i = 0; i < edges.count; i++) owned((own) => addCurve(s, own(edges.get(i))))
    })
  return s
}
const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
function screenParam(pos, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  return Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
}
function screenNear(pos, a, b, limit) {
  const t = screenParam(pos, a, b)
  return distance2(pos, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) <= limit * limit
}
function minimize(lo, hi, f) {
  for (let i = 0; i < 32; i++) {
    const d = (hi - lo) / 3
    if (f(lo + d) < f(hi - d)) hi -= d
    else lo += d
  }
  return (hi + lo) / 2
}
function lineIntersection(l, m, tol) {
  const [a, b] = l,
    [c, d] = m,
    r = V.sub(b, a),
    s = V.sub(d, c),
    n = V.cross(r, s),
    nn = V.dot(n, n)
  if (nn < 1e-20 * V.dot(r, r) * V.dot(s, s) || !nn) return null
  const delta = V.sub(c, a),
    t = V.dot(V.cross(delta, s), n) / nn,
    u = V.dot(V.cross(delta, r), n) / nn
  if (t < 0 || t > 1 || u < 0 || u > 1) return null
  const p = lerp(a, b, t),
    q = lerp(c, d, u)
  return V.dist(p, q) <= tol ? p : null
}
function lineCircle([a, b], c, tol) {
  const dir = V.sub(b, a),
    d = V.sub(a, c.o),
    h = V.dot(d, c.n),
    slope = V.dot(dir, c.n)
  if (Math.abs(slope) > tol) {
    const t = -h / slope,
      p = lerp(a, b, t)
    return t >= 0 && t <= 1 && Math.abs(V.dist(p, c.o) - c.r) <= tol && onArc(c, p) ? [p] : []
  }
  if (Math.abs(h) > tol) return []
  const aa = V.dot(dir, dir),
    bb = V.dot(d, dir),
    cc = V.dot(d, d) - c.r * c.r
  const det = bb * bb - aa * cc
  if (!aa || det < -tol * tol * aa) return []
  const root = Math.sqrt(Math.max(0, det))
  return [(-bb - root) / aa, (-bb + root) / aa]
    .filter((t) => t >= 0 && t <= 1)
    .map((t) => lerp(a, b, t))
    .filter((p) => onArc(c, p))
}
function circleCross(a, b, tol) {
  if (Math.abs(V.dot(a.n, b.n)) < 1 - 1e-8) return []
  const d = V.sub(b.o, a.o),
    len = Math.hypot(...d)
  if (
    len <= tol ||
    Math.abs(V.dot(d, a.n)) > tol ||
    len > a.r + b.r + tol ||
    len < Math.abs(a.r - b.r) - tol
  )
    return []
  const axis = V.unit(d),
    x = (a.r * a.r - b.r * b.r + len * len) / (2 * len),
    y = Math.sqrt(Math.max(0, a.r * a.r - x * x)),
    foot = V.add(a.o, V.mul(axis, x)),
    v = V.cross(a.n, axis)
  return [V.add(foot, V.mul(v, y)), V.sub(foot, V.mul(v, y))].filter((p) => onArc(a, p) && onArc(b, p))
}
/** Discrete, constrained and nearest snaps compete within a screen-space aperture. */
export function findObjectSnap(
  descriptors,
  modes,
  pos,
  project,
  base,
  axes,
  tolerance = 1e-6,
  aperture = 9,
) {
  let best = null,
    priority = Infinity,
    distance = Infinity
  const lines = [],
    circles = []
  let accepts = null
  const owners = new Map()
  const offer = (kind, p, rank = 0) => {
    if (!p || !p.every(Number.isFinite) || (accepts && !accepts(p))) return
    const q = project(p)
    if (q.z !== undefined && (q.z < -1.00001 || q.z > 1.00001)) return
    const d = distance2(pos, q)
    if (d <= aperture * aperture && (rank < priority || (rank === priority && d < distance))) {
      best = { kind, point: p }
      priority = rank
      distance = d
    }
  }
  const dynamic =
    modes.has('near') || modes.has('intersection') || modes.has('perpendicular') || modes.has('tan')
  for (const s of descriptors) {
    accepts = s.accepts || null
    for (const k of ['end', 'mid', 'point', 'center', 'knot'])
      if (modes.has(k)) for (const p of s[k]) offer(k, p)
    if (modes.has('vertex'))
      for (const a of s.vertices)
        for (let i = 0; i < a.length; i += 3) offer('vertex', [a[i], a[i + 1], a[i + 2]])
    if (dynamic)
      for (const l of s.lines) {
        const [a, b] = l,
          sa = project(a),
          sb = project(b)
        if (!screenNear(pos, sa, sb, aperture + 1)) continue
        if (modes.has('intersection')) { lines.push(l); if (accepts) owners.set(l,accepts) }
        if (modes.has('near')) {
          const t = minimize(0, 1, (u) => distance2(pos, project(lerp(a, b, u))))
          offer('near', lerp(a, b, t), 2)
        }
        if (base && modes.has('perpendicular')) {
          const t = lineOn(a, b, base)
          if (t >= 0 && t <= 1) offer('perpendicular', lerp(a, b, t))
        }
      }
    for (const c of s.circles) {
      if (modes.has('quad')) {
        const dir = Math.abs(V.dot(axes.x, c.n)) < 0.99 ? axes.x : axes.y,
          angle = Math.atan2(V.dot(dir, c.y), V.dot(dir, c.x))
        for (let i = 0; i < 4; i++) {
          const p = atAngle(c, angle + (i * Math.PI) / 2)
          if (onArc(c, p)) offer('quad', p)
        }
      }
      if (!dynamic) continue
      if (modes.has('intersection')) { circles.push(c); if (accepts) owners.set(c,accepts) }
      if (base) {
        const d = V.sub(base, c.o),
          x = V.dot(d, c.x),
          y = V.dot(d, c.y),
          len = Math.hypot(x, y),
          angle = Math.atan2(y, x)
        if (modes.has('perpendicular') && len > tolerance)
          for (const t of [angle, angle + Math.PI]) {
            const p = atAngle(c, t)
            if (onArc(c, p)) offer('perpendicular', p)
          }
        if (modes.has('tan') && len >= c.r && Math.abs(V.dot(d, c.n)) <= tolerance)
          for (const sign of [-1, 1]) {
            const p = atAngle(c, angle + sign * Math.acos(c.r / len))
            if (onArc(c, p)) offer('tan', p)
          }
      }
      if (modes.has('near')) {
        const n = 32,
          step = c.sweep / n
        let j = 0,
          nearest = Infinity
        for (let i = 0; i <= n; i++) {
          const d = distance2(project(atAngle(c, c.start + i * step)), pos)
          if (d < nearest) {
            j = i
            nearest = d
          }
        }
        const t = minimize(
          Math.max(c.start, c.start + (j - 1) * step),
          Math.min(c.start + c.sweep, c.start + (j + 1) * step),
          (u) => distance2(project(atAngle(c, u)), pos),
        )
        offer('near', atAngle(c, t), 2)
      }
    }
    if (modes.has('quad'))
      for (const c of s.curves)
        if (c.ellipse) {
          const dt = (c.hi - c.lo) / (c.path.length - 1)
          for (const axis of [axes.x, axes.y])
            for (const sign of [-1, 1]) {
              const dots = c.path.map((p) => sign * V.dot(p, axis))
              if (Math.max(...dots) - Math.min(...dots) < tolerance) continue
              const i = dots.indexOf(Math.min(...dots))
              const wrapped = (t) =>
                c.lo + ((((t - c.lo) % (c.hi - c.lo)) + (c.hi - c.lo)) % (c.hi - c.lo))
              const min = minimize(
                c.lo + (i - 1) * dt,
                c.lo + (i + 1) * dt,
                (t) => sign * V.dot(c.evaluate(wrapped(t)), axis),
              )
              offer('quad', c.evaluate(wrapped(min)))
            }
        }
    if (modes.has('near'))
      for (const c of s.curves)
        for (let i = 1; i < c.path.length; i++) {
          if (!screenNear(pos, project(c.path[i - 1]), project(c.path[i]), aperture + 2)) continue
          const dt = (c.hi - c.lo) / (c.path.length - 1)
          const t = minimize(c.lo + (i - 1) * dt, c.lo + i * dt, (u) =>
            distance2(pos, project(c.evaluate(u))),
          )
          offer('near', c.evaluate(t), 2)
        }
  }
  accepts = null
  const intersection = (a,b,p) => {
    if (p && owners.get(a)?.(p) !== false && owners.get(b)?.(p) !== false) offer('intersection',p)
  }
  if (modes.has('intersection')) {
    for (let i = 0; i < lines.length; i++) {
      for (let j = 0; j < i; j++) intersection(lines[i],lines[j],lineIntersection(lines[i],lines[j],tolerance))
      for (const c of circles)
        for (const p of lineCircle(lines[i], c, tolerance)) intersection(lines[i],c,p)
    }
    for (let i = 0; i < circles.length; i++)
      for (let j = 0; j < i; j++)
        for (const p of circleCross(circles[i], circles[j], tolerance)) intersection(circles[i],circles[j],p)
  }
  return best
}
