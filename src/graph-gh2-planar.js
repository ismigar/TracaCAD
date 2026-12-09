import { V } from './math.js'
import {
  at,
  world,
  point,
  plane,
  vector,
  xyz,
  unit,
  radians,
  shape,
  gridCoordinates,
} from './graph-gh2-geometry.js'
import { rectangleValue } from './gh2-values.js'
import { vectorAt } from './gh2-fields.js'
import { randomOperators } from './graph-gh2-random.js'
const dot = V.dot
const bounds = (pts, axis) => {
  let a = Infinity,
    b = -Infinity
  for (const p of pts) {
    a = Math.min(a, p[axis])
    b = Math.max(b, p[axis])
  }
  return [a, b]
}
const local = (p, pl) => [pl.x, pl.y, pl.n].map((v) => dot(V.sub(p, pl.origin), v))
function affine(g, apply, dir) {
  if (g == null) return undefined
  if (g.kind === 'point') return point(apply(g.p))
  if (g.kind === 'vector') return vector(dir(g.v))
  if (g.kind === 'plane') {
    const x = unit(dir(g.x)),
      n = unit(V.cross(x, dir(g.y)))
    return { kind: 'plane', origin: apply(g.origin), x, n, y: V.cross(n, x) }
  }
  if (g.op === 'Line' || g.op === 'Arc') return shape(g.op, g.args.map(apply))
  if (g.op === 'Polyline' || g.op === 'NurbsCurve' || g.op === 'Curve')
    return shape(g.op, [g.args[0].map(apply), ...g.args.slice(1)])
  throw Error('La transformació GH2 no admet aquesta geometria.')
}
function section([b, base]) {
  if (b?.op !== 'DomainBox') throw Error('Cal una caixa tridimensional.')
  const pl = plane(base),
    vertices = Array.from({ length: 8 }, (_, i) =>
      at(b.plane, ...b.args.map((q, j) => q[(i >> j) & 1])),
    ),
    points = []
  const add = (p) => {
    if (!points.some((v) => V.dist(v, p) < 1e-8)) points.push(p)
  }
  for (const [i, a] of vertices.entries())
    for (let j = 0; j < 3; j++) {
      if (i & (1 << j)) continue
      const d = vertices[i | (1 << j)],
        da = dot(V.sub(a, pl.origin), pl.n),
        db = dot(V.sub(d, pl.origin), pl.n)
      if (Math.abs(da) < 1e-10) add(a)
      if (Math.abs(db) < 1e-10) add(d)
      if (da * db < 0) {
        const f = da / (da - db)
        add(V.add(a, V.mul(V.sub(d, a), f)))
      }
    }
  if (points.length < 3) return [undefined]
  const c = points.reduce((a, p) => V.add(a, V.mul(p, 1 / points.length)), [0, 0, 0])
  const angle = (p) => Math.atan2(dot(V.sub(p, c), pl.y), dot(V.sub(p, c), pl.x))
  points.sort((a, b) => angle(a) - angle(b))
  return [shape('Polyline', [[...points, points[0]]], pl)]
}
function polygon(region) {
  if (region?.op !== 'Polyline') throw Error('La regió ha de ser una polilínia tancada.')
  const pts = region.args[0],
    pl = plane(region.plane ?? world)
  if (pts.length < 4 || V.dist(pts[0], pts.at(-1)) > 1e-8) throw Error('La polilínia no és tancada.')
  const coords = pts.map((p) => local(p, pl))
  if (coords.some((p) => Math.abs(p[2]) > 1e-6))
    throw Error('No es pot establir el pla del polígon GH2.')
  return [coords, pl]
}
function classify(poly, p, tol = 1e-8) {
  let inside = false
  for (let j = 1; j < poly.length; j++) {
    const a = poly[j - 1],
      b = poly[j],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      px = p[0] - a[0],
      py = p[1] - a[1],
      len = Math.hypot(dx, dy)
    if (
      Math.abs(dx * py - dy * px) <= tol * len &&
      px * dx + py * dy >= -tol &&
      px * dx + py * dy <= len * len + tol
    )
      return 0
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) * dx) / dy) inside = !inside
  }
  return inside ? 1 : -1
}
function containment([regions, p, strict]) {
  const hits = []
  for (const [i, g] of regions.entries()) {
    let side
    if (g.op === 'Circle') {
      const q = local(xyz(p), g.plane),
        d = Math.hypot(q[0], q[1]) - g.args[1]
      side = Math.abs(q[2]) > 1e-8 ? -1 : Math.abs(d) < 1e-8 ? 0 : d < 0 ? 1 : -1
    } else {
      const [ps, pl] = polygon(g),
        q = local(xyz(p), pl)
      side = Math.abs(q[2]) < 1e-8 ? classify(ps, q) : -1
    }
    if (side > 0 || (!strict && side === 0)) hits.push(i)
  }
  return [hits.length > 0, hits]
}
function populateRegion([g, n, mode]) {
  const [ps, pl] = polygon(g)
  if (!Number.isInteger(n) || n < 0 || n > 20000)
    throw Error('El comptatge de punts de regió no és vàlid.')
  if (!n) return [[]]
  if (![0, 1, 2, 5, 6, 20].includes(mode))
    throw Error(
      'Populate Region requereix el mostrejador ' +
        mode +
        ' de Rhino.Geometry.Point3d.CreateNoiseDistribution2D o una seqüència sense correspondència verificada.',
    )
  const xx = bounds(ps, 0),
    yy = bounds(ps, 1),
    area = Math.abs(ps.slice(1).reduce((s, p, i) => s + ps[i][0] * p[1] - ps[i][1] * p[0], 0)) / 2,
    box = (xx[1] - xx[0]) * (yy[1] - yy[0])
  if (!(area > 1e-12) || !(box > 0)) throw Error('La regió té àrea nul·la.')
  const rect = rectangleValue(world, ...xx, ...yy),
    center = [(xx[0] + xx[1]) / 2, (yy[0] + yy[1]) / 2, 0]
  let size = Math.max(n, Math.trunc((1.5 * box * n) / area))
  for (let attempt = 0; attempt < 8 && size < 50000; attempt++, size = Math.trunc(1.25 * size)) {
    const source = randomOperators.gh2PopulateRectangle([rect, size, mode])[0]
    let lo = 0,
      hi = 2
    for (let i = 0; i < 32; i++) {
      const factor = (lo + hi) / 2,
        pts = []
      for (const a of source) {
        const p = V.add(center, V.mul(V.sub(a.p, center), factor))
        if (classify(ps, p) >= 0) {
          pts.push(p)
          if (pts.length > n) break
        }
      }
      if (pts.length === n) return [pts.map((p) => point(at(pl, p[0], p[1])))]
      if (pts.length > n) lo = factor
      else {
        hi = factor
        if (factor <= 1) break
      }
    }
  }
  throw Error('La distribució de regió no ha convergit al nombre demanat.')
}
function projection([g, base]) {
  const pl = plane(base),
    dir = (p) => V.sub(p, V.mul(pl.n, dot(p, pl.n))),
    apply = (p) => V.add(pl.origin, dir(V.sub(p, pl.origin)))
  return [affine(g, apply, dir), { kind: 'transform', projection: pl }]
}
function line2Planes([a, b]) {
  const p = plane(a),
    q = plane(b),
    n = V.cross(p.n, q.n),
    nn = dot(n, n)
  if (nn < 1e-16) throw Error('Els plans no s’intersequen en una recta.')
  const x = V.mul(
    V.add(V.mul(V.cross(q.n, n), dot(p.n, p.origin)), V.mul(V.cross(n, p.n), dot(q.n, q.origin))),
    1 / nn,
  )
  const d = unit(n),
    t = dot(V.sub(p.origin, x), d),
    u = dot(V.sub(q.origin, x), d),
    s = t <= u ? 1 : -1
  return [shape('Line', [V.add(x, V.mul(d, t - s)), V.add(x, V.mul(d, t + s))])]
}
function boxGrid([base, nx, px, ny, py]) {
  if (
    base.gh2Type !== 'rectangle' ||
    ![nx, px, ny, py].every((n) => Number.isInteger(n) && n >= 0) ||
    (nx + px + 2) * (ny + py + 2) > 60000
  )
    throw Error('Dimensions de patró rectangular no vàlides.')
  const x = base.x.min,
    y = base.y.min,
    dx = base.x.max - x,
    dy = base.y.max - y
  const xx = Array.from({ length: nx + px + 2 }, (_, i) => x + (i - nx) * dx),
    yy = Array.from({ length: ny + py + 2 }, (_, i) => y + (i - ny) * dy)
  const [points, cells] = gridCoordinates(base.plane, xx, yy),
    ordered = []
  const push = (i, j) => ordered.push(points[i * yy.length + j])
  for (let i = 0; i < xx.length - 1; i++)
    for (let j = 0; j < yy.length - 1; j++) {
      push(i, j)
      if (i === xx.length - 2) push(i + 1, j)
      if (j === yy.length - 2) push(i, j + 1)
      if (i === xx.length - 2 && j === yy.length - 2) push(i + 1, j + 1)
    }
  for (const v of [...points, ...cells]) {
    v.gh2Meta = { x: v.gh2Meta.U - nx, y: v.gh2Meta.V - ny }
  }
  return [ordered, cells]
}
export const planarOps = {
  gh2BoxSection: section,
  gh2RegionContainment: containment,
  gh2PopulateRegion: populateRegion,
  gh2Project: projection,
  gh2Line2Planes: line2Planes,
  gh2RectanglePattern: boxGrid,
  gh2RectangleFrom3Points: ([a, b, c]) => {
    const o = xyz(a),
      ab = V.sub(xyz(b), o),
      x = unit(ab),
      ac = V.sub(xyz(c), o),
      n = unit(V.cross(x, ac)),
      y = V.cross(n, x)
    return [rectangleValue({ kind: 'plane', origin: o, x, y, n }, 0, Math.hypot(...ab), 0, dot(ac, y))]
  },
  gh2YawPitchRoll: ([y, p, r]) => {
    const [a, b, c] = [y, p, r].map(radians),
      ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b),
      cc = Math.cos(c),
      sc = Math.sin(c)
    return [
      {
        kind: 'transform',
        matrix: [
          [ca * cb, ca * sb * sc - sa * cc, ca * sb * cc + sa * sc],
          [sa * cb, sa * sb * sc + ca * cc, sa * sb * cc - ca * sc],
          [-sb, cb * sc, cb * cc],
        ],
      },
    ]
  },
  gh2TransformShape: ([g, m]) => {
    if (!m?.matrix) throw Error('La transformació GH2 no té una matriu de rotació.')
    const rot = (p) => m.matrix.map((row) => dot(row, p))
    return [affine(g, rot, rot)]
  },
  gh2ExtendCurve: ([g, mode, start, end]) => {
    if (g?.op !== 'Line' || ![0, 1, 2].includes(mode) || ![start, end].every(Number.isFinite))
      throw Error('El mètode d’extensió GH2 necessita una corba o un nucli diferent.')
    const [a, b] = g.args,
      d = unit(V.sub(b, a))
    return [shape('Line', [V.sub(a, V.mul(d, start)), V.add(b, V.mul(d, end))])]
  },
  gh2ArcFromTangent: ([a, m, b]) => {
    const p = xyz(a),
      q = xyz(b),
      t = unit(vectorAt(m, p)),
      d = V.sub(q, p),
      n = unit(V.cross(t, d)),
      left = V.cross(n, t),
      radius = dot(d, d) / (2 * dot(d, left))
    if (!(radius > 0)) throw Error('Els punts i la tangent no formen cap arc.')
    const c = V.add(p, V.mul(left, radius)),
      end = V.sub(q, c),
      theta = Math.atan2(dot(end, t), -dot(end, left)),
      ang = (theta > 0 ? theta : theta + 2 * Math.PI) / 2
    return [
      shape('Arc', [
        p,
        V.add(c, V.add(V.mul(left, -radius * Math.cos(ang)), V.mul(t, radius * Math.sin(ang)))),
        q,
      ]),
    ]
  },
}
