import { closestGeometry } from './graph-gh2-spatial.js'
import { V } from './math.js'
import { at, point, vector, plane, shape, unit, xyz, world } from './graph-gh2-geometry.js'
import { segmentJunctions } from './gh2-network.js'
import { rectangleValue } from './gh2-values.js'
import { withCurve, curveLengthMap } from './graph-curves.js'

const tau = 2 * Math.PI
const lerp = (a, b, t) => V.add(a, V.mul(V.sub(b, a), t))
const line = (a, b, pl = world) => shape('Line', [a, b], pl)
const locus = (value) => ({ kind: 'gh2Locus', mode: 0, value })
const local = (p, pl) => [pl.x, pl.y, pl.n].map((v) => V.dot(V.sub(p, pl.origin), v))
const tol = (p) => p?.model?.tolerance ?? 0.001
const finite = (n) => {
  if (!Number.isFinite(n)) throw Error('El coeficient ha de ser finit.')
  return n
}
function fixedLine(center, direction, pl) {
  const d = V.mul(unit(direction), 2)
  return line(V.sub(center, d), V.add(center, d), pl)
}
function explicit([slope, intercept, pl]) {
  pl = plane(pl)
  return [fixedLine(at(pl, 0, finite(intercept)), V.add(pl.x, V.mul(pl.y, finite(slope))), pl)]
}
function implicit([a, b, c, pl]) {
  ;[a, b, c].forEach(finite)
  pl = plane(pl)
  if (a === 0 && b === 0) throw Error('Els dos factors de la recta no poden ser zero.')
  // The native equation is Bx + Ay + C = 0. The segments follow its two intercepts.
  let p, q
  if (a === 0) {
    p = at(pl, -c / b, 0)
    q = at(pl, -c / b, 1)
  } else if (b === 0) {
    p = at(pl, 0, -c / a)
    q = at(pl, 1, -c / a)
  } else if (c === 0) {
    p = at(pl, -a, b)
    q = at(pl, a, -b)
  } else {
    p = at(pl, -c / b, 0)
    q = at(pl, 0, -c / a)
  }
  const d = unit(V.sub(q, p)),
    center = V.add(p, V.mul(d, V.dot(V.sub(pl.origin, p), d)))
  return [fixedLine(center, d, pl)]
}
function throughBox([g, box]) {
  if (g?.op !== 'Line') throw Error('Cal una recta guia.')
  const b =
    box?.op === 'DomainBox'
      ? box.args
      : box?.gh2Type === 'rectangle'
        ? [
            [box.x.min, box.x.max],
            [box.y.min, box.y.max],
            [0, 0],
          ]
        : null
  if (!b) throw Error('Cal un rectangle o una caixa orientada.')
  const pl = plane(box.plane),
    a = local(g.args[0], pl),
    z = local(g.args[1], pl),
    d = V.sub(z, a)
  let lo = -Infinity,
    hi = Infinity
  for (let j = 0; j < 3; j++) {
    const x = Math.min(...b[j]),
      y = Math.max(...b[j])
    if (Math.abs(d[j]) < 1e-12) {
      if (a[j] < x - 1e-9 || a[j] > y + 1e-9) throw Error('La recta no travessa la caixa.')
      continue
    }
    let u = (x - a[j]) / d[j],
      v = (y - a[j]) / d[j]
    if (u > v) [u, v] = [v, u]
    lo = Math.max(lo, u)
    hi = Math.min(hi, v)
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 1e-12)
    throw Error('La recta no travessa la caixa.')
  return [line(lerp(...g.args, lo), lerp(...g.args, hi), pl)]
}
function rectangleEdge([edge, h, direction]) {
  if (edge?.op !== 'Line') throw Error('Cal una aresta recta.')
  const [a, b] = edge.args,
    x = unit(V.sub(b, a)),
    n = unit(V.cross(x, xyz(direction))),
    y = unit(V.cross(n, x))
  return [rectangleValue({ kind: 'plane', origin: a, x, y, n }, 0, V.dist(a, b), 0, finite(h))]
}
function rectangleOffsets([r, left, right, bottom, top]) {
  if (r?.gh2Type !== 'rectangle') throw Error('Cal un rectangle.')
  const x0 = Math.min(r.x.min, r.x.max),
    x1 = Math.max(r.x.min, r.x.max),
    y0 = Math.min(r.y.min, r.y.max),
    y1 = Math.max(r.y.min, r.y.max)
  right ??= left
  top ??= bottom
  const nx = x0 - finite(left),
    xx = x1 + finite(right),
    ny = y0 - finite(bottom),
    yy = y1 + finite(top)
  if (nx > xx || ny > yy) return [null, null, null]
  return [
    rectangleValue(r.plane, nx, xx, ny, yy),
    2 * (xx - nx + (yy - ny) - (x1 - x0) - (y1 - y0)),
    (xx - nx) * (yy - ny) - (x1 - x0) * (y1 - y0),
  ]
}
function lineCircle(a, b, c, tolerance) {
  const pl = c.plane,
    rad = c.args[1],
    p = local(a, pl),
    q = local(b, pl),
    d = V.sub(q, p)
  let candidates = []
  if (Math.abs(d[2]) > tolerance) {
    const t = -p[2] / d[2],
      v = V.add(p, V.mul(d, t))
    if (Math.abs(Math.hypot(v[0], v[1]) - rad) <= tolerance) candidates = [t]
  } else if (Math.abs(p[2]) <= tolerance) {
    const A = d[0] ** 2 + d[1] ** 2,
      B = p[0] * d[0] + p[1] * d[1],
      C = p[0] ** 2 + p[1] ** 2 - rad * rad
    if (A < 1e-25) return []
    const disc = B * B - A * C
    if (disc >= -1e-14 * A * rad * rad) {
      const root = Math.sqrt(Math.max(0, disc))
      candidates = root > 1e-14 ? [(-B - root) / A, (-B + root) / A] : [-B / A]
    }
  }
  return candidates
    .filter((t) => t >= -1e-10 && t <= 1 + 1e-10)
    .map((t) => {
      const v = V.add(p, V.mul(d, t)),
        angle = Math.atan2(v[1], v[0])
      return [Math.max(0, Math.min(1, t)), angle < 0 ? angle + tau : angle, lerp(a, b, t)]
    })
}
function segments(g) {
  if (g?.op === 'Line') return [g.args]
  if (g?.op === 'Polyline') return g.args[0].slice(1).map((p, i) => [g.args[0][i], p])
  return null
}
export function curveHits(a, b, tolerance = 1e-7) {
  const A = segments(a),
    B = segments(b),
    hits = []
  if (!A && B)
    return curveHits(b, a, tolerance)
      .map(([x, y, p]) => [y, x, p])
      .sort((a, b) => a[0] - b[0])
  if (!A || (!B && b?.op !== 'Circle'))
    throw Error('Les interseccions demanen línies, polilínies o línies amb cercles.')
  for (const [i, aa] of A.entries()) {
    if (B) {
      for (const [j, bb] of B.entries())
        for (const [u, v, p] of segmentJunctions(...aa, ...bb, tolerance)) hits.push([i + u, j + v, p])
    } else for (const [u, v, p] of lineCircle(...aa, b, tolerance)) hits.push([i + u, v, p])
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return hits.filter(
    (v, i) => !i || Math.abs(v[0] - hits[i - 1][0]) > 1e-8 || V.dist(v[2], hits[i - 1][2]) > tolerance,
  )
}
function contains(g, v) {
  const p = local(v, g.plane ?? world)
  if (g.op === 'Circle') return Math.hypot(p[0], p[1]) <= g.args[1]
  if (g.op !== 'Polyline' || V.dist(g.args[0][0], g.args[0].at(-1)) > 1e-8)
    throw Error('Cal una regió plana tancada.')
  const ps = g.args[0].map((v) => local(v, g.plane ?? world))
  let inside = false
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1],
      b = ps[i]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside
  }
  return inside
}
function trimRegion([g, region], p) {
  const seg = segments(g)
  if (!seg) throw Error('El retall de regió admet rectes i polilínies.')
  const h = curveHits(g, region, tol(p)),
    ts = [0, ...h.map((v) => v[0]).filter((v) => v > 1e-9 && v < seg.length - 1e-9), seg.length],
    outside = [],
    inside = []
  const pos = (t) => {
    const i = Math.min(seg.length - 1, Math.floor(t))
    return lerp(...seg[i], t - i)
  }
  for (let i = 1; i < ts.length; i++) {
    const a = ts[i - 1],
      b = ts[i]
    if (b - a <= 1e-10) continue
    const pts = [pos(a)]
    for (let j = Math.floor(a) + 1; j < b - 1e-10; j++) pts.push(pos(j))
    pts.push(pos(b))
    ;(contains(region, pos((a + b) / 2)) ? inside : outside).push(
      pts.length === 2 ? line(...pts, g.plane) : shape('Polyline', [pts], g.plane),
    )
  }
  return [outside, inside, h.map((x) => point(x[2]))]
}
function ray([g, r, obstacles, mode], p) {
  if (g?.op !== 'Line' || !Number.isFinite(r) || r <= 0 || ![0, 1].includes(mode))
    throw Error('Cal un raig, un radi positiu i un mètode de visibilitat conegut.')
  const a = g.args[0],
    d = unit(V.sub(g.args[1], a)),
    l = line(a, V.add(a, V.mul(d, r)))
  let t = 1,
    index = -1
  for (const [i, ob] of obstacles.entries())
    if (ob != null)
      for (const [u] of curveHits(l, ob, tol(p)))
        if (u >= 0 && u < t) {
          t = u
          index = i
        }
  const v = V.mul(d, r * t)
  return [point(V.add(a, v)), { ...vector(v), gh2Meta: { 'Display·Anchor': a } }, r * t, index]
}
function divideLength([g, length, partial], p) {
  if (!(length > 1e-12 && Number.isFinite(length))) throw Error('Cal una longitud positiva.')
  return withCurve(g, p, (c) => {
    const m = curveLengthMap(c),
      n = Math.floor(m.total / length + 1e-10)
    if (n > 40000) throw Error('Massa subdivisions de la corba.')
    const ds = Array.from({ length: n + 1 }, (_, i) => Math.min(i * length, m.total))
    if (partial && m.total - ds.at(-1) > tol(p)) ds.push(m.total)
    if (c.isClosed && ds.length > 1 && m.total - ds.at(-1) <= 1e-10) ds.pop()
    const ts = ds.map((v) => m.parameter(v))
    return [ts.map((t) => point(c.pointAt(t))), ts.map((t) => vector(c.tangentAt(t))), ts.map(locus)]
  })
}
function explode([g, retain], p) {
  if (g?.op === 'Polyline' && !retain) {
    const pts = g.args[0]
    return [pts.slice(1).map((v, i) => line(pts[i], v, g.plane)), pts.map(point), pts.length - 1]
  }
  return withCurve(g, p, (c, r) => {
    const parts = []
    function visit(v, depth) {
      if (depth > 12 || parts.length > 10000) throw Error('Massa fragments per explotar la corba.')
      if (v instanceof r.PolyCurve) {
        for (let j = 0; j < v.segmentCount; j++) {
          const s = v.segmentCurve(j)
          try {
            visit(s, depth + 1)
          } finally {
            s.delete()
          }
        }
        return
      }
      if (v.isPolyline() && !retain) {
        const poly = v.tryGetPolyline()
        if (poly) {
          try {
            const pts = poly.toPoint3dArray()
            if (pts.length > 2) {
              pts.slice(1).forEach((pt, i) => parts.push([line(pts[i], pt), pts[i], pt]))
              return
            }
          } finally {
            poly.delete()
          }
        }
      }
      const a = v.pointAt(v.domain[0]),
        b = v.pointAt(v.domain[1])
      parts.push([v.isLinear(1e-9) ? line(a, b) : shape('Native', [v.encode()], g.plane), a, b])
    }
    visit(c, 0)
    return [parts.map((a) => a[0]), [point(parts[0][1]), ...parts.map((a) => point(a[2]))], parts.length]
  })
}
function pipeContainment([axes, radii, target, strict], p) {
  const q = xyz(target),
    indices = []
  for (const [i, g] of axes.entries()) {
    const radius = radii[Math.min(i, radii.length - 1)]
    if (g == null || radius == null) continue
    const r = Math.abs(finite(radius)) + (strict ? -1 : 1) * tol(p)
    if (r <= 0) continue
    let distance
    if (g.op === 'Line') {
      const [a, b] = g.args,
        d = V.sub(b, a),
        t = Math.max(0, Math.min(1, V.dot(V.sub(q, a), d) / V.dot(d, d)))
      distance = V.dist(q, lerp(a, b, t))
    } else distance = closestGeometry(g, point(q), p)[2]
    if (distance < r) indices.push(i)
  }
  return [indices.length > 0, indices]
}
const pointOf = (v) => (v?.op === 'Circle' || v?.op === 'Sphere' ? v.args[0] : (v?.origin ?? xyz(v)))
export const linearOps = {
  gh2PointDistance: ([a, b]) => [V.dist(pointOf(a), pointOf(b))],
  gh2LineExplicit: explicit,
  gh2LineImplicit: implicit,
  gh2LineThroughBox: throughBox,
  gh2RectangleFromLine: rectangleEdge,
  gh2RectangleFromOffsets: rectangleOffsets,
  gh2TrimWithRegion: trimRegion,
  gh2IsovistRay: ray,
  gh2DivideByLength: divideLength,
  gh2ExplodeCurve: explode,
  gh2PipeContainment: pipeContainment,
  gh2CurveCurveIntersection: ([a, b], p) => {
    const h = curveHits(a, b, tol(p))
    return [h.length, h.map((v) => point(v[2])), h.map((v) => locus(v[0])), h.map((v) => locus(v[1]))]
  },
}

function collide([shapes, tolerance], p) {
  const eps = tolerance ?? tol(p)
  if (!Number.isFinite(eps) || eps < 0 || shapes.length > 2500)
    throw Error('Tolerància o col·lecció de col·lisió GH2 no vàlida.')
  const neighbours = shapes.map(() => [])
  function nearby(a, b) {
    if (a?.op === 'Circle' && b?.op === 'Circle') {
      if (Math.abs(V.dot(a.plane.n, b.plane.n)) < 1 - 1e-10)
        throw Error('La col·lisió entre cercles requereix plans paral·lels.')
      const rel = V.sub(b.args[0], a.args[0]),
        h = V.dot(rel, a.plane.n),
        d = Math.sqrt(Math.max(0, V.dot(rel, rel) - h * h)),
        r = a.args[1],
        s = b.args[1]
      const planar = Math.max(0, d - r - s, Math.abs(r - s) - d)
      return Math.hypot(h, planar) <= eps
    }
    if (a?.op === 'Sphere' && b?.op === 'Sphere')
      return V.dist(a.args[0], b.args[0]) <= a.args[1] + b.args[1] + eps
    if (segments(a) && segments(b)) return curveHits(a, b, eps).length > 0
    throw Error('Aquesta parella geomètrica no disposa de prova de col·lisió GH2.')
  }
  for (let i = 0; i < shapes.length; i++)
    for (let j = i + 1; j < shapes.length; j++)
      if (shapes[i] && shapes[j] && nearby(shapes[i], shapes[j])) {
        neighbours[i].push(j)
        neighbours[j].push(i)
      }
  return [neighbours.map((row) => !!row.length), neighbours.map((row) => (row.length ? row.join(',') : null))]
}
linearOps.gh2CollideList = collide
linearOps.gh2Isovist2D = ([base, count, r, obstacles, mode], params) => {
  const pl = plane(base)
  if (!Number.isSafeInteger(count) || count < 3 || count > 20000) throw Error('Nombre de raigs GH2 no vàlid.')
  const buckets = [[], [], [], []]
  for (let i = 0; i < count; i++) {
    const theta = (i * tau) / count,
      dr = V.add(V.mul(pl.x, Math.cos(theta)), V.mul(pl.y, Math.sin(theta)))
    const values = ray([line(pl.origin, V.add(pl.origin, dr)), r, obstacles, mode], params)
    values.forEach((v, j) => buckets[j].push(v))
  }
  return buckets
}

// Green's theorem gives all central moments without tessellating a polygon.
function polygonMass([g]) {
  let o,
    x,
    y,
    n,
    area,
    cx = 0,
    cy = 0,
    xx = 0,
    yy = 0,
    xy = 0
  if (g?.op === 'Circle') {
    o = g.args[0]
    ;({ x, y, n } = g.plane)
    const r = g.args[1]
    area = Math.PI * r * r
    xx = yy = (area * r * r) / 4
  } else {
    const ps = g?.op === 'Polyline' ? g.args[0] : null
    if (!ps || ps.length < 4 || V.dist(ps[0], ps.at(-1)) > 1e-7)
      throw Error('El centroide d’àrea necessita un polígon pla tancat o un cercle.')
    o = ps[0]
    const first = ps.find((v) => V.dist(o, v) > 1e-9)
    if (!first) throw Error('Polígon buit.')
    x = unit(V.sub(first, o))
    let sum = [0, 0, 0]
    for (let i = 1; i < ps.length; i++) sum = V.add(sum, V.cross(V.sub(ps[i - 1], o), V.sub(ps[i], o)))
    n = unit(sum)
    y = V.cross(n, x)
    area = 0
    const rows = ps.map((q) => {
      const d = V.sub(q, o)
      if (Math.abs(V.dot(d, n)) > 1e-6) throw Error('El polígon no és pla.')
      return [V.dot(d, x), V.dot(d, y)]
    })
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = rows[i - 1],
        [c, d] = rows[i],
        k = a * d - b * c
      area += k / 2
      cx += ((a + c) * k) / 6
      cy += ((b + d) * k) / 6
      xx += ((a * a + a * c + c * c) * k) / 12
      yy += ((b * b + b * d + d * d) * k) / 12
      xy += ((2 * a * b + a * d + c * b + 2 * c * d) * k) / 24
    }
    if (area <= 1e-17) throw Error('L’àrea del polígon és nul·la.')
    cx /= area
    cy /= area
    xx -= area * cx * cx
    yy -= area * cy * cy
    xy -= area * cx * cy
  }
  const center = point(V.add(o, V.add(V.mul(x, cx), V.mul(y, cy)))),
    angle = 0.5 * Math.atan2(-2 * xy, yy - xx)
  const major = V.add(V.mul(x, Math.cos(angle)), V.mul(y, Math.sin(angle))),
    minor = V.cross(n, major)
  const total = xx + yy,
    delta = Math.hypot(xx - yy, 2 * xy)
  const axes = [minor, major, n].map((v, i) => ({
    ...vector(v),
    gh2Meta: { 'Display·Anchor': center },
    previewColor: ['#c2255c', '#74b816', '#228be6'][i],
  }))
  return [area, center, axes, [(total - delta) / 2, (total + delta) / 2, total]]
}
linearOps.gh2AreaCentroid = polygonMass
