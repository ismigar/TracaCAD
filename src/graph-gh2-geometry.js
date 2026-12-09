import { V } from './math.js'
import { angle, rectangleValue, triangleValue } from './gh2-values.js'
import { vectorAt } from './gh2-fields.js'
import { count } from './graph-gh2-list.js'

const world = { kind: 'plane', origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const point = (p) => ({ kind: 'point', p }),
  vector = (v) => ({ kind: 'vector', v }),
  shape = (op, args, plane = world) => ({ kind: 'shape', op, args, plane })
function xyz(v) {
  const p = v?.p ?? v?.v ?? (Array.isArray(v) ? v : null)
  if (!p || p.length !== 3 || !p.every(Number.isFinite)) throw Error('Cal un punt o vector 3D.')
  return p
}
function plane(v) {
  if (v?.kind === 'plane') return v
  return { ...world, origin: xyz(v) }
}
const at = (pl, x, y, z = 0) => pl.origin.map((c, i) => c + x * pl.x[i] + y * pl.y[i] + z * pl.n[i])
function unit(v) {
  const m = Math.hypot(...v)
  if (!(m > 1e-13)) throw Error('Vector de longitud zero.')
  return V.mul(v, 1 / m)
}
function radians(a) {
  const r = a?.kind === 'gh2Angle' ? a.radians : a
  if (!Number.isFinite(r)) throw Error('Cal un angle vàlid.')
  return r
}
function sphere(pl, az, el, r = 1) {
  return at(pl, r * Math.cos(el) * Math.cos(az), r * Math.cos(el) * Math.sin(az), r * Math.sin(el))
}
function getShape(g, name) {
  if (g?.op !== name) throw Error('Cal geometria de tipus ' + name + '.')
  return g.args
}
function circlePlane(c, n) {
  const normal = unit(n)
  const axis = normal[0] === 0 && normal[1] === 0 ? [1, 0, 0] : unit(V.cross([0, 0, 1], normal))
  return { kind: 'plane', origin: c, x: axis, y: unit(V.cross(normal, axis)), n: normal }
}
function tangents([a, b], internal) {
  const [ca, ra] = getShape(a, 'Circle'),
    [cb, rb] = getShape(b, 'Circle'),
    ax = plane(a.plane),
    bx = plane(b.plane)
  const d = V.sub(cb, ca),
    l = Math.hypot(...d),
    u = unit(d),
    v = unit(V.cross(ax.n, u))
  if (Math.abs(V.dot(d, ax.n)) > 1e-8 || Math.abs(V.dot(ax.n, bx.n)) < 1 - 1e-8)
    throw Error('Calen cercles coplanaris.')
  const sign = internal ? -1 : 1,
    h = (ra - sign * rb) / l
  if (Math.abs(h) >= 1) throw Error('Els cercles no tenen dues tangents diferents.')
  return [1, -1].map((side) => {
    const normal = V.add(V.mul(u, h), V.mul(v, side * Math.sqrt(1 - h * h)))
    return shape('Line', [V.add(ca, V.mul(normal, ra)), V.add(cb, V.mul(normal, sign * rb))], ax)
  })
}
function move([g, m]) {
  let d
  if (m?.kind === 'gh2Field') {
    const pts =
      g?.op === 'PolygonMesh'
        ? g.args[0].vertices
        : g?.op === 'Polyline'
          ? g.args[0]
          : g?.op === 'Line'
            ? g.args
            : null
    const anchor = pts?.length
      ? [0, 1, 2].map((i) => {
          let lo = Infinity,
            hi = -Infinity
          for (const p of pts) {
            lo = Math.min(lo, p[i])
            hi = Math.max(hi, p[i])
          }
          return (lo + hi) / 2
        })
      : (g?.p ?? g?.origin ?? (['Circle', 'Sphere'].includes(g?.op) ? g.args[0] : undefined))
    if (!anchor) throw Error('Cal el centre de la geometria per avaluar el camp de desplaçament.')
    d = vectorAt(m, anchor)
  } else d = m?.kind === 'vector' || Number.isFinite(m) ? vectorAt(m, [0, 0, 0]) : xyz(m)
  const xf = { kind: 'transform', translation: d }
  if (g == null) return [undefined, xf]
  if (g?.kind === 'point') return [point(V.add(g.p, d)), xf]
  if (g?.kind === 'vector') return [g, xf]
  if (g?.kind === 'plane') return [{ ...g, origin: V.add(g.origin, d) }, xf]
  if (g?.op === 'Line')
    return [
      shape(
        'Line',
        g.args.map((x) => V.add(x, d)),
        g.plane,
      ),
      xf,
    ]
  if (['Circle', 'Sphere'].includes(g?.op))
    return [
      shape(g.op, [V.add(g.args[0], d), g.args[1]], { ...g.plane, origin: V.add(g.plane.origin, d) }),
      xf,
    ]
  if (g?.kind === 'shape') return [shape('Move', [g, d]), xf]
  throw Error('Geometria GH2 no desplaçable.')
}
function endpoints(v) {
  if (v?.kind === 'domain') return [v.min, v.max]
  if (typeof v === 'number') return [0, v]
  throw Error('Cal un interval de graella.')
}
function cuts(v) {
  const [a, b] = endpoints(v)
  if (!Number.isFinite(a + b) || a === b) throw Error('Domini de graella invàlid.')
  if (a > b) return cuts({ kind: 'domain', min: b, max: a }).reverse()
  count(Math.ceil(b) - Math.floor(a) + 1)
  const out = [a]
  for (let i = Math.floor(a) + 1; i < b; i++) out.push(i)
  out.push(b)
  return out
}
function grid([base, dx, dy, sx, sy = sx], p) {
  let pl = plane(base),
    xx = cuts(dx).map((v) => v * sx),
    yy = cuts(dy).map((v) => v * sy)
  if (!(sx > 0 && sy > 0)) throw Error('La mida de la cel·la ha de ser positiva.')
  return gridCoordinates(pl, xx, yy)
}
export function gridCoordinates(pl, xx, yy) {
  count(xx.length * yy.length)
  const points = [],
    cells = []
  for (let i = 0; i < xx.length; i++)
    for (let j = 0; j < yy.length; j++) {
      const gh2Meta = { U: i, V: j }
      points.push({ ...point(at(pl, xx[i], yy[j])), gh2Meta })
      if (i + 1 < xx.length && j + 1 < yy.length)
        cells.push({ ...rectangleValue(pl, xx[i], xx[i + 1], yy[j], yy[j + 1]), gh2Meta })
    }
  return [
    points,
    cells,
    yy.map((y, j) => ({
      ...shape('Line', [at(pl, xx[0], y), at(pl, xx.at(-1), y)], pl),
      gh2Meta: { V: j },
    })),
    xx.map((x, i) => ({
      ...shape('Line', [at(pl, x, yy[0]), at(pl, x, yy.at(-1))], pl),
      gh2Meta: { U: i },
    })),
  ]
}
export { world, point, vector, shape, xyz, plane, at, unit, radians, circlePlane }
export const geoOperators = {
  gh2AngleFromTurns: ([v]) => [angle(v, 2)],
  gh2AngleFromDegrees: ([v]) => [angle(v, 1)],
  gh2AngleFromRadians: ([v]) => [angle(v)],
  gh2AngleFromSlope: ([v]) => [angle(v, 4)],
  gh2AngleInDegrees: ([a]) => [angle((radians(a) * 180) / Math.PI, 1)],
  gh2VectorRotate: ([v,axis,a])=>{
    const dir=unit(xyz(axis)),source=xyz(v),rad=radians(a),c=Math.cos(rad)
    const perp=V.mul(V.cross(dir,source),Math.sin(rad))
    return [vector(V.add(V.add(V.mul(source,c),perp),V.mul(dir,(1-c)*V.dot(dir,source))))]
  },
  gh2DecomposeAngle: ([a]) => {
    const v = radians(a)
    return [
      v,
      (v * 180) / Math.PI,
      v / (2 * Math.PI),
      Math.sin(v) ** 2,
      Math.abs(v) >= Math.PI / 2 ? Math.sign(v) * Infinity : 100 * Math.tan(v),
    ]
  },
  gh2PointToXyz: ([a]) => xyz(a),
  gh2PointFromUv: ([u, v]) => [point([u, v, 0])],
  gh2PointCartesian: ([x, y, z, base]) => [point(at(plane(base), x, y, z))],
  gh2PointCylindrical: ([a, r, z, base]) => [
    point(at(plane(base), r * Math.cos(radians(a)), r * Math.sin(radians(a)), z)),
  ],
  gh2PointSpherical: ([a, b, r, base]) => [point(sphere(plane(base), radians(a), radians(b), r))],
  gh2VectorFromAngles: ([a, b, base]) => {
    const pl = plane(base)
    return [vector(V.sub(sphere(pl, radians(a), radians(b)), pl.origin))]
  },
  gh2VectorAngle3D: ([a, b]) => {
    const t = Math.acos(Math.max(-1, Math.min(1, V.dot(unit(xyz(a)), unit(xyz(b))))))
    return [angle(t), angle(2 * Math.PI - t)]
  },
  gh2PointBarycentric: ([a, b, c, tri]) => {
    if (tri?.gh2Type !== 'triangle' || !(Math.abs(a + b + c) > 1e-15))
      throw Error('Coordenades baricèntriques invàlides.')
    return [
      point(
        [0, 1, 2].map(
          (i) => (a * tri.points[0][i] + b * tri.points[1][i] + c * tri.points[2][i]) / (a + b + c),
        ),
      ),
    ]
  },
  gh2Triangle3Points: ([a, b, c]) => [triangleValue([a, b, c].map(xyz))],
  gh2LineFromSpan: ([a, d]) => [shape('Line', [xyz(a), V.add(xyz(a), d?.kind === "gh2Field" || Number.isFinite(d) ? vectorAt(d, xyz(a)) : xyz(d))])],
  gh2LineThroughSphere: ([l, s]) => {
    const [a, b] = getShape(l, 'Line'),
      [c, r] = getShape(s, 'Sphere'),
      d = unit(V.sub(b, a)),
      h = V.dot(V.sub(c, a), d),
      foot = V.add(a, V.mul(d, h)),
      k = r * r - V.dot(V.sub(c, foot), V.sub(c, foot))
    if (k <= 0) throw Error('La recta no travessa la esfera.')
    return [shape('Line', [V.sub(foot, V.mul(d, Math.sqrt(k))), V.add(foot, V.mul(d, Math.sqrt(k)))])]
  },
  gh2Line2CuePoints: ([l, u, v]) => {
    const [a, b] = getShape(l, 'Line'),
      d = unit(V.sub(b, a)),
      on = (p) => V.add(a, V.mul(d, V.dot(V.sub(xyz(p), a), d)))
    return [shape('Line', [on(u), on(v)])]
  },
  gh2Line2CuePlanes: ([line, u, v]) => {
    const [a, b] = getShape(line, 'Line'),
      direction = V.sub(b, a)
    const endpoints = [u, v].map((cue) => {
      const pl = plane(cue),
        denom = V.dot(pl.n, direction)
      if (Math.abs(denom) < 1e-12) throw Error('La recta guia és paral·lela a un pla de referència.')
      return V.add(a, V.mul(direction, V.dot(pl.n, V.sub(pl.origin, a)) / denom))
    })
    return [shape('Line', endpoints)]
  },
  gh2LinePerpendicular: ([source, line]) => {
    if (line?.op !== 'Line')
      throw Error('La perpendicular local GH2 requereix una recta en aquest executor.')
    const [a, b] = line.args,
      c = xyz(source),
      d = V.sub(b, a),
      squared = V.dot(d, d)
    if (squared < 1e-24) throw Error('Recta de longitud zero.')
    const t = V.dot(V.sub(c, a), d) / squared
    if (t < -1e-9 || t > 1 + 1e-9) throw Error('El peu de la perpendicular és fora del segment guia.')
    const v = Math.min(1, Math.max(0, t))
    return [shape('Line', [c, V.add(a, V.mul(d, v))]), { kind: 'gh2Locus', mode: 0, value: v }]
  },
  gh2RectangleBoundingLines: ([source, rect]) => {
    if (rect?.gh2Type !== 'rectangle') throw Error('Cal un rectangle GH2.')
    const q = xyz(source),
      pl = rect.plane,
      rel = V.sub(q, pl.origin),
      u = V.dot(rel, pl.x),
      v = V.dot(rel, pl.y)
    const xs = [rect.x.min, rect.x.max].sort((a, b) => a - b),
      ys = [rect.y.min, rect.y.max].sort((a, b) => a - b)
    if (u >= xs[0] && u <= xs[1] && v >= ys[0] && v <= ys[1])
      throw Error('El punt ha de ser exterior al rectangle.')
    const cx = (xs[0] + xs[1]) / 2 - u,
      cy = (ys[0] + ys[1]) / 2 - v
    const corners = xs
      .flatMap((x) =>
        ys.map((y) => ({
          point: at(pl, x, y),
          angle: Math.atan2(cx * (y - v) - cy * (x - u), cx * (x - u) + cy * (y - v)),
        })),
      )
      .sort((a, b) => a.angle - b.angle)
    return [corners[0], corners.at(-1)].map((c) => shape('Line', [q, c.point]))
  },
  gh2CircleNormal: ([c, n, r]) => {
    const pl = circlePlane(xyz(c), xyz(n))
    if (!(r > 0)) throw Error('Radi de cercle invàlid.')
    return [shape('Circle', [pl.origin, r], pl)]
  },
  gh2CircleValue: ([p, value, metric]) => {
    const pl = plane(p)
    const radii = [
      value,
      value / 2,
      value / (2 * Math.PI),
      Math.sqrt(value / Math.PI),
      Math.sqrt(value / (4 * Math.PI)),
      Math.cbrt((3 * value) / (4 * Math.PI)),
      value / 8,
      Math.sqrt(value) / 2,
    ]
    const r = radii[metric]
    if (!(r > 0)) throw Error('Valor o mètrica de cercle invàlids.')
    return [shape('Circle', [pl.origin, r], pl)]
  },
  gh2CircleInTangents: (a) => tangents(a, true),
  gh2CircleExTangents: (a) => tangents(a, false),
  gh2Move: move,
  gh2MoveField: move,
  gh2SquareGrid: grid,
  gh2RectangleGrid: grid,
}
