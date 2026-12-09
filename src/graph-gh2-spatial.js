import { principal } from './gh2-covariance17.js'
export { principal } from './gh2-covariance17.js'
import { V } from './math.js'
import { owned } from './model.js'
import { registerCurveComponents, withCurve } from './graph-curves.js'
import {
  xyz,
  plane,
  at,
  world,
  point,
  vector,
  shape,
  unit,
  radians,
  gridCoordinates,
} from './graph-gh2-geometry.js'
import { scalarAt, vectorAt } from './gh2-fields.js'
const common = {}
registerCurveComponents((type, _label, _category, _inputs, _outputs, _defaults, compute) => {
  common[type] = compute
})
const tau = 2 * Math.PI
const locus = (t) => ({ kind: 'gh2Locus', mode: 0, value: t })
const finite = (v) => {
  if (!Number.isFinite(v)) throw Error('Nombre GH2 fora de domini.')
  return v
}
const line = (a, b) => shape('Line', [a, b])
const local = (v, pl) => {
  const d = V.sub(v, pl.origin)
  return [V.dot(d, pl.x), V.dot(d, pl.y), V.dot(d, pl.n)]
}
const norm2 = (v) => V.dot(v, v)
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0]
const clip = (v, l, h) => Math.max(l, Math.min(h, v))
function rotate(v, n, t) {
  return V.add(
    V.add(V.mul(v, Math.cos(t)), V.mul(V.cross(n, v), Math.sin(t))),
    V.mul(n, V.dot(n, v) * (1 - Math.cos(t))),
  )
}
function planeRotation([base, a], axis) {
  const pl = plane(base)
  return [
    {
      ...pl,
      ...Object.fromEntries(['x', 'y', 'n'].map((k) => [k, rotate(pl[k], pl[axis], radians(a))])),
    },
  ]
}
export function closestGeometry(g, p, params) {
  const q = xyz(p)
  if (g?.kind === 'point') return [g, 0, V.dist(g.p, q)]
  if (g?.op === 'Arc') {
    const [a, b, c] = g.args,
      ab = V.sub(b, a),
      ac = V.sub(c, a),
      normal = V.cross(ab, ac),
      den = 2 * norm2(normal)
    if (den < 1e-24) throw Error('Els punts de l’arc GH2 són col·lineals.')
    const center = V.add(
      a,
      V.mul(
        V.add(V.mul(V.cross(ac, normal), norm2(ab)), V.mul(V.cross(normal, ab), norm2(ac))),
        1 / den,
      ),
    )
    const x = unit(V.sub(a, center)),
      y = V.cross(unit(normal), x),
      radius = V.dist(center, a)
    const azimuth = (p) => {
      const d = V.sub(p, center),
        t = Math.atan2(V.dot(d, y), V.dot(d, x))
      return t < 0 ? t + tau : t
    }
    const end = azimuth(c),
      t = azimuth(q),
      angle = t <= end ? t : V.dist(q, a) <= V.dist(q, c) ? 0 : end
    const result = V.add(
      center,
      V.add(V.mul(x, radius * Math.cos(angle)), V.mul(y, radius * Math.sin(angle))),
    )
    const domain = g.gh2Domain ?? [0, end],
      parameter = domain[0] + (angle / end) * (domain[1] - domain[0])
    return [point(result), parameter, V.dist(q, result)]
  }
  if (g?.op === 'Circle') {
    const [center, r] = g.args,
      pl = g.plane,
      offset = V.sub(q, center)
    let t = Math.atan2(V.dot(offset, pl.y), V.dot(offset, pl.x))
    if (t < 0) t += tau
    const hit = V.add(center, V.add(V.mul(pl.x, r * Math.cos(t)), V.mul(pl.y, r * Math.sin(t))))
    return [point(hit), t, V.dist(q, hit)]
  }
  if (g?.op === 'Line' || g?.op === 'Polyline') {
    const pts = g.op === 'Line' ? g.args : g.args[0]
    let nearest
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        d = V.sub(pts[i], a),
        len = norm2(d),
        f = len ? clip(V.dot(d, V.sub(q, a)) / len, 0, 1) : 0,
        hit = V.add(a, V.mul(d, f)),
        dist = V.dist(hit, q)
      if (!nearest || dist < nearest[2]) nearest = [point(hit), i - 1 + f, dist]
    }
    if (nearest) return nearest
  }
  return common.curveClosestPoint([p, g], params)
}
function lineFit(points) {
  if (points.length < 2) throw Error('Calen dos punts per ajustar una recta.')
  if (points.length === 2) return [line(...points), 0]
  const { center, rel, dirs, eigen } = principal(points)
  if (eigen[0] < 1e-18) throw Error('Els punts coincideixen.')
  let d = dirs[0]
  if (V.dot(d, V.sub(points.at(-1), points[0])) < 0) d = V.mul(d, -1)
  let lo = Infinity,
    hi = -Infinity,
    se = 0
  for (const p of rel) {
    const t = V.dot(d, p)
    lo = Math.min(t, lo)
    hi = Math.max(t, hi)
    se += norm2(V.sub(p, V.mul(d, t))) / rel.length
  }
  return [line(V.add(center, V.mul(d, lo)), V.add(center, V.mul(d, hi))), se]
}
function circleFit(points) {
  if (points.length < 3) throw Error('Calen almenys tres punts per ajustar un cercle.')
  const {
    center,
    rel,
    dirs: [x, y, n],
    eigen: e,
  } = principal(points)
  if (!(e[1] > 1e-14 * e[0])) throw Error('Els punts no determinen cap cercle.')
  const rhs = rel.reduce((v, p) => V.add(v, V.mul(p, norm2(p) / 2)), [0, 0, 0])
  const shift = V.add(V.mul(x, V.dot(rhs, x) / e[0]), V.mul(y, V.dot(rhs, y) / e[1])),
    c = V.add(center, shift)
  // The fitted sphere intersects the best-fit plane. Distances below are measured to the circle.
  const r = Math.sqrt(rel.reduce((s, p) => s + norm2(p), 0) / rel.length + norm2(shift))
  const pl = { kind: 'plane', origin: c, x, y, n },
    circle = shape('Circle', [c, r], pl)
  const err = points.reduce((sum, p) => {
    const q = V.sub(p, c),
      l = V.dot(q, n)
    return sum + (l * l + (Math.hypot(V.dot(q, x), V.dot(q, y)) - r) ** 2) / points.length
  }, 0)
  return [circle, err]
}
function hull([base, points]) {
  let pl=base ? plane(base) : null
  if(!pl){
    const ps=points.filter(Boolean).map(xyz)
    if(ps.every(v=>Math.abs(v[2])<1e-10))pl=world
    else{
      const {center,dirs}=principal(ps)
      pl={kind:'plane',origin:center,x:dirs[0],y:dirs[1],n:unit(V.cross(dirs[0],dirs[1]))}
    }
  }
  const
    samples = points
      .map((p, i) => ({ v: local(xyz(p), pl), i }))
      .sort((a, b) => a.v[0] - b.v[0] || a.v[1] - b.v[1] || a.i - b.i)
  const distinct = samples.filter(
    (a, i) => !i || a.v[0] !== samples[i - 1].v[0] || a.v[1] !== samples[i - 1].v[1],
  )
  if (distinct.length < 3) throw Error('Calen tres punts diferents per a l’envolupant.')
  function half(order) {
    const stack = []
    for (const p of order) {
      while (stack.length >= 2) {
        const a = stack.at(-2).v,
          b = stack.at(-1).v
        if (cross2(V.sub(b, a), V.sub(p.v, b)) > 0) break
        stack.pop()
      }
      stack.push(p)
    }
    stack.pop()
    return stack
  }
  const poly = [...half(distinct), ...half([...distinct].reverse())]
  if (poly.length < 3) throw Error('Els punts són col·lineals.')
  const closed = [...poly, poly[0]]
  return [shape('Polyline', [closed.map((p) => at(pl, p.v[0], p.v[1]))], pl), closed.map((p) => p.i)]
}
function rays([base, a, t, b, s]) {
  const pl = plane(base),
    p = local(xyz(a), pl),
    q = local(xyz(b), pl),
    u = [Math.cos(radians(t)), Math.sin(radians(t))],
    v = [Math.cos(radians(s)), Math.sin(radians(s))],
    den = cross2(u, v)
  if (Math.abs(den) < 1e-14) throw Error('Les direccions de triangulació són paral·leles.')
  const diff = V.sub(q, p),
    f = cross2(diff, v) / den,
    g = cross2(diff, u) / den,
    hit = point(at(pl, p[0] + f * u[0], p[1] + f * u[1]))
  return [f >= 0 && g >= 0 ? hit : undefined, hit]
}
function lineInto([p, field, cloud, radii]) {
  const a = xyz(p),
    d = vectorAt(field, a),
    len = norm2(d)
  if (len < 1e-24) throw Error('El vector de penetració és nul.')
  let maxT = 1,
    index = -1
  for (const [i, p] of cloud.entries()) {
    const c = xyz(p),
      radius = scalarAt(radii, c)
    if (radius <= 0) continue
    const v = V.sub(c, a),
      t = V.dot(v, d) / len,
      foot = V.mul(d, clip(t, Math.min(0, maxT), Math.max(0, maxT)))
    if (V.dist(foot, v) > radius) continue
    const h = (radius ** 2 - norm2(V.sub(v, V.mul(d, t)))) / len
    if (h < -1e-14) continue
    maxT = t - Math.sqrt(Math.max(0, h))
    index = i
  }
  return [line(a, V.add(a, V.mul(d, maxT))), index]
}
function arcTangents([source, f, g, size]) {
  const p = xyz(source),
    u = unit(vectorAt(f, p)),
    v = unit(vectorAt(g, p)),
    value = scalarAt(size, p),
    theta = Math.acos(clip(V.dot(u, v), -1, 1)),
    normal = V.cross(u, v)
  if (Math.hypot(...normal) < 1e-12) {
    if (V.dot(u, v) > 0 && value < 0) return [line(p, V.add(p, V.mul(u, -value))), undefined]
    throw Error('Les tangents no delimiten un arc.')
  }
  const n = unit(normal),
    left = V.cross(n, u)
  const make = (direction, angle) => {
    const radius = value > 0 ? value : -value / angle
    if (!(radius > 0)) throw Error('Radi d’arc no vàlid.')
    const center = V.add(p, V.mul(left, direction * radius)),
      axis = V.mul(n, direction),
      radial = V.sub(p, center),
      mid = V.add(center, rotate(radial, axis, angle / 2)),
      end = V.add(center, rotate(radial, axis, angle))
    return shape('Arc', [p, mid, end])
  }
  const output = [make(1, theta), make(-1, tau - theta)]
  return V.dot(n, [1, 1, 1]) >= 0 ? output : output.reverse()
}
function nonCrossing([inputA, inputB, base]) {
  if (inputA.length !== inputB.length || inputA.length > 1500)
    throw Error('Les dues col·leccions han de tenir la mateixa mida i un màxim de 1.500 punts.')
  const pl = plane(base),
    a = inputA.map(xyz),
    b = inputB.map(xyz),
    aa = a.map((p) => local(p, pl)),
    bb = b.map((p) => local(p, pl)),
    free = new Set(b.keys()),
    pairs = []
  for (const p of aa) {
    let at = -1,
      minimum = Infinity
    for (const i of free) {
      const d = (p[0] - bb[i][0]) ** 2 + (p[1] - bb[i][1]) ** 2
      if (d < minimum) {
        minimum = d
        at = i
      }
    }
    free.delete(at)
    pairs.push(at)
  }
  let changed = true,
    budget = 5e6
  while (changed) {
    changed = false
    for (let i = 0; i < a.length; i++)
      for (let j = i + 1; j < a.length; j++) {
        if (--budget < 0) throw Error('El càlcul de creuaments supera el pressupost.')
        const w = V.sub(bb[pairs[i]], aa[i]),
          v = V.sub(bb[pairs[j]], aa[j]),
          diff = V.sub(aa[j], aa[i]),
          det = cross2(w, v)
        if (Math.abs(det) < 1e-12) continue
        const t = cross2(diff, v) / det,
          s = cross2(diff, w) / det
        if (t > 1e-12 && s > 1e-12 && t < 1 - 1e-12 && s < 1 - 1e-12) {
          ;[pairs[i], pairs[j]] = [pairs[j], pairs[i]]
          changed = true
        }
      }
  }
  return [a.map((p, i) => line(p, b[pairs[i]]))]
}
export const spatialOps = {
  gh2CurveClosestPoint: ([g, p], params) => {
    const [a, t, d] = closestGeometry(g, p, params)
    return [a, locus(t), d]
  },
  gh2CurveNurbsForm: ([g], p) =>
    withCurve(g, p, (c) =>
      owned((keep) => {
        const n = keep(c.toNurbsCurve())
        if (!n?.isValid) throw Error('La corba no té forma NURBS.')
        const points = keep(n.points()),
          knots = keep(n.knots()),
          vs = [],
          ws = []
        for (let i = 0; i < points.count; i++) {
          const [x, y, z, w] = points.get(i)
          if (!w) throw Error('Punt de control a l’infinit.')
          vs.push(point([x / w, y / w, z / w]))
          ws.push(w)
        }
        return [vs, ws, knots.toList(), n.degree]
      }),
    ),
  gh2CurveEndPoints: ([g], p) => withCurve(g, p, (c) => [point(c.pointAtStart), point(c.pointAtEnd)]),
  gh2CurveEndTangents: ([g], p) =>
    withCurve(g, p, (c) => [vector(c.tangentAt(c.domain[0])), vector(c.tangentAt(c.domain[1]))]),
  gh2CurveLocusFromRatio: ([r]) => [{ kind: 'gh2Locus', mode: 2, value: finite(r) }],
  gh2CurveFromPoints: ([pts, d, p]) => {
    if (!Number.isInteger(d) || d < 1 || d >= pts.length)
      throw Error('Grau de NURBS incompatible amb els punts.')
    return [shape('NurbsCurve', [pts.map(xyz), d, Boolean(p)])]
  },
  gh2PullPoint: ([p, shapes], params) => {
    let hit
    for (const [i, s] of shapes.entries()) {
      const [v, , d] = closestGeometry(s, p, params)
      if (!hit || d < hit[1]) hit = [v, d, i]
    }
    if (!hit) throw Error('Falten formes per projectar.')
    return hit
  },
  gh2ClosestPoints: ([p, cloud, n, min, max]) => {
    const q = xyz(p)
    if (!Number.isInteger(n) || n < 1) throw Error('El comptatge de veïns ha de ser positiu.')
    const sorted = cloud
      .map((v, i) => [v, i, V.dist(q, xyz(v))])
      .filter(([, i, d]) => d >= (min ?? 0) && d <= (max ?? Infinity))
      .sort((a, b) => a[2] - b[2] || a[1] - b[1])
      .slice(0, n)
    return [0, 1, 2].map((i) => sorted.map((s) => s[i]))
  },
  gh2CircleNPoints: ([pts]) => circleFit(pts.map(xyz)),
  gh2LineNPoints: ([pts]) => lineFit(pts.map(xyz)),
  gh2PointFrom2Angles: rays,
  gh2Line2Cloud: lineInto,
  gh2ConvexHull2D: hull,
  gh2ArcFrom2Tangents: arcTangents,
  gh2NonCrossingLines: nonCrossing,
  gh2CustomRectangleGrid: ([p, xs, ys]) => {
    if (xs.length < 2 || ys.length < 2 || ![...xs, ...ys].every(Number.isFinite))
      throw Error('Cada eix de graella necessita almenys dues transicions vàlides.')
    return gridCoordinates(plane(p), xs, ys)
  },
  gh2WorldXY: ([p]) => [{ ...world, origin: xyz(p) }],
  gh2WorldYZ: ([p]) => [{ kind: 'plane', origin: xyz(p), x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0] }],
  gh2PlaneRotate: (a) => planeRotation(a, 'n'),
  gh2PlaneRotateX: (a) => planeRotation(a, 'x'),
  gh2PlaneRotateY: (a) => planeRotation(a, 'y'),
  gh2OffsetPlane: ([p, d]) => {
    const pl = plane(p)
    return [{ ...pl, origin: at(pl, 0, 0, scalarAt(d, pl.origin)) }]
  },
  gh2StarPolygon: ([p, ra, rb, n]) => {
    const pl = plane(p)
    if (!Number.isInteger(n) || n < 2 || n > 10000) throw Error('Nombre de puntes no admès.')
    const pts = Array.from({ length: n * 2 }, (_, i) => {
      const t = (i * Math.PI) / n,
        r = i % 2 ? rb : ra
      return at(pl, r * Math.cos(t), r * Math.sin(t))
    })
    return [shape('Polyline', [[...pts, pts[0]]], pl)]
  },
}
