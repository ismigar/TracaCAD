import { filletAll, filletOne } from './gh2-fillets.js'
import { curvatureGraph, simplifyPolyline } from './gh2-curve-diagrams.js'
import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, curveLengthMap, closestCurveLocation, geometryBounds } from './graph-curves.js'
import { functionAt } from './gh2-functions.js'
import { at, plane, point, shape, unit, vector, xyz, world } from './graph-gh2-geometry.js'
import { rectangleValue, angle, triangleValue } from './gh2-values.js'
import { scalarAt, vectorAt } from './gh2-fields.js'
const tau = 2 * Math.PI
const finite = (n) => {
  if (!Number.isFinite(n)) throw Error('Cal un valor finit GH2.')
  return n
}
function sum(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a + b
  if (a?.kind === 'gh2Field' || b?.kind === 'gh2Field') return { kind: 'gh2Field', type: 'sum', a, b }
  if (
    (a?.kind === 'point' && ['point', 'vector'].includes(b?.kind)) ||
    (b?.kind === 'point' && a?.kind === 'vector')
  )
    return point(V.add(xyz(a), xyz(b)))
  if (a?.kind === 'vector' && b?.kind === 'vector') return vector(V.add(a.v, b.v))
  throw Error('Aquests tipus no admeten una suma GH2.')
}
function turnCurve([base, f, length, rads], curvature, p) {
  const pl = plane(base),
    tol = p?.model?.tolerance ?? 0.001
  if (!(finite(length) > 0)) throw Error('La longitud integrada ha de ser positiva.')
  const count = Math.max(32, Math.ceil(length / Math.max(curvature ? tol : 10 * tol, 1e-6)))
  if (count > 50000) throw Error('La resolució demanada supera els 50.000 passos de corba.')
  const h = length / count,
    scale = Number(rads === false ? Math.PI / 180 : 1),
    pts = [pl.origin]
  let x = 0,
    y = 0,
    angle = 0
  for (let i = 0; i < count; i++) {
    const s = i * h,
      a = functionAt(f, s),
      b = functionAt(f, s + h / 2),
      c = functionAt(f, s + h)
    const angles = curvature
      ? [angle, angle + (h * a) / 2, angle + (h * b) / 2, angle + h * b]
      : [a * scale, b * scale, b * scale, c * scale]
    const weights = [1, 2, 2, 1]
    x += (h / 6) * angles.reduce((v, t, j) => v + weights[j] * Math.cos(t), 0)
    y += (h / 6) * angles.reduce((v, t, j) => v + weights[j] * Math.sin(t), 0)
    if (curvature) angle += (h / 6) * (a + 4 * b + c)
    pts.push(at(pl, x, y))
  }
  return [shape('Polyline', [simplifyPolyline(pts, 0.1 * tol)], pl)]
}
function evalAt(g, pos, p, fn) {
  return withCurve(g, p, (c) => {
    const mode = pos?.kind === 'gh2Locus' ? pos.mode : 0,
      position = finite(pos?.value ?? pos)
    let t = position
    if (mode === 1 || mode === 2) {
      const m = curveLengthMap(c)
      t = m.parameter(mode === 2 ? position * m.total : position)
    } else if (mode !== 0) throw Error('Tipus de locus GH2 desconegut.')
    if (t < c.domain[0] || t > c.domain[1]) throw Error('Paràmetre fora de la corba.')
    return fn(c, t)
  })
}
function osculate([g, pos], p) {
  return evalAt(g, pos, p, (c, t) => {
    const k = c.curvatureAt(t),
      kk = V.dot(k, k),
      v = c.tangentAt(t),
      base = c.pointAt(t)
    if (!(kk > 1e-18)) throw Error('La curvatura és nul·la en aquest punt.')
    const center = V.add(base, V.mul(k, 1 / kk)),
      x = unit(V.sub(base, center)),
      n = unit(V.cross(x, v)),
      pl = { kind: 'plane', origin: center, x, y: V.cross(n, x), n }
    return [shape('Circle', [center, 1 / Math.sqrt(kk)], pl)]
  })
}
function ellipse([base, a, b], p) {
  const pl = plane(base),
    x = scalarAt(a, pl.origin),
    y = scalarAt(b, pl.origin),
    r = p.kernel ?? p.model?.r
  if (!(x > 0 && y > 0 && r))
    throw Error('L’el·lipse necessita dos radis positius i un nucli de geometria.')
  return [
    owned((keep) => {
      const c = keep(new r.NurbsCurve(3, true, 3, 9)),
        cv = keep(c.points()),
        knots = keep(c.knots())
      for (let i = 0; i <= 8; i++) {
        const t = (i * Math.PI) / 4,
          w = i % 2 ? Math.SQRT1_2 : 1,
          v = at(pl, (x * Math.cos(t)) / w, (y * Math.sin(t)) / w)
        cv.set(i, [...V.mul(v, w), w])
      }
      for (let i = 0; i < 10; i++) knots.set(i, (Math.floor(i / 2) * Math.PI) / 2)
      if (!c.isValid) throw Error('El nucli no pot construir l’el·lipse racional.')
      return { ...shape('Native', [c.encode()], pl), gh2Type: 'ellipse', radii: [x, y] }
    }),
  ]
}
function lengthOf(g, p) {
  if (g?.kind === 'vector') return Math.hypot(...g.v)
  if (g?.op === 'Line') return V.dist(...g.args)
  if (g?.op === 'Circle') return tau * g.args[1]
  if (g?.op === 'Polyline') return g.args[0].slice(1).reduce((s, v, i) => s + V.dist(v, g.args[0][i]), 0)
  return withCurve(g, p, (c) => curveLengthMap(c).total)
}
function intervals(d) {
  let [a, b] = d?.kind === 'domain' ? [d.min, d.max] : [0, finite(d)]
  if (![a, b].every(Number.isFinite) || Math.abs(b - a) > 30000)
    throw Error('L’interval de còpies no és vàlid.')
  if (b < a) [a, b] = [b, a]
  if (Math.abs(a - Math.round(a)) < 1e-8) a = Math.round(a)
  if (Math.abs(b - Math.round(b)) < 1e-8) b = Math.round(b)
  const result = [a]
  for (let i = Math.floor(a) + 1; i < b; i++) result.push(i)
  if (a !== b) result.push(b)
  return result
}
export function translated(g, v) {
  if (g == null) return undefined
  if (g.kind === 'point') return { ...g, p: V.add(g.p, v) }
  if (g.kind === 'plane') return { ...g, origin: V.add(g.origin, v) }
  if (g.kind === 'vector') return g
  if (g.op === 'Line' || g.op === 'Arc')
    return {
      ...g,
      args: g.args.map((a) => V.add(a, v)),
      plane: { ...(g.plane ?? world), origin: V.add((g.plane ?? world).origin, v) },
    }
  if (g.op === 'Circle' || g.op === 'Sphere')
    return {
      ...g,
      args: [V.add(g.args[0], v), g.args[1]],
      plane: { ...(g.plane ?? world), origin: V.add((g.plane ?? world).origin, v) },
    }
  if (g.op === 'Polyline') {
    const pts = g.args[0].map((a) => V.add(a, v))
    return {
      ...g,
      args: [pts],
      ...(g.points ? { points: g.points.map((q) => V.add(q, v)) } : {}),
      plane: { ...(g.plane ?? world), origin: V.add((g.plane ?? world).origin, v) },
    }
  }
  if (g.kind === 'shape') return shape('Move', [g, v], g.plane)
  throw Error('No es pot traslladar aquest valor GH2.')
}
const moveList = (g, dirs) => [
  dirs.map((v) => translated(g, v)),
  dirs.map((v) => ({ kind: 'transform', translation: v })),
]
function rk4(x, h, derivative) {
  const a = derivative(x),
    b = derivative(V.add(x, V.mul(a, h / 2))),
    c = derivative(V.add(x, V.mul(b, h / 2))),
    d = derivative(V.add(x, V.mul(c, h)))
  return x.map((v, i) => v + (h * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) / 6)
}
function fieldMotion([g, field, method, strength], p) {
  if (![0, 1, 2].includes(method) || !Number.isFinite(strength))
    throw Error('Paràmetres de moviment del camp invàlids.')
  const bounds = geometryBounds(g, world, p),
    center = V.mul(V.add(bounds.min, bounds.max), 0.5)
  let end = center
  if (strength && method === 0) end = V.add(center, V.mul(vectorAt(field, center), strength))
  if (strength && method !== 0) {
    const f = (q) => {
      const v = vectorAt(field, q)
      return method === 1 ? v : unit(v)
    }
    let previous
    for (let steps = 1; steps <= 4096; steps *= 2) {
      let length = 0
      end = center
      for (let i = 0; i < steps; i++) {
        const next = rk4(end, strength / steps, f)
        length += V.dist(next, end)
        end = next
      }
      if (previous && V.dist(previous, end) <= Math.max(1e-12, 1e-6 * length)) break
      if (steps === 4096) throw Error('La integració de la trajectòria no ha convergit.')
      previous = end
    }
  }
  const d = V.sub(end, center)
  return [translated(g, d), { kind: 'transform', translation: d }]
}
function crossing([list, mode, omit]) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 5 || list.length ** 2 > 500000)
    throw Error('Mode o mida dels parells creuats invàlid.')
  const a = [],
    b = []
  for (let i = 0; i < list.length; i++)
    for (let j = 0; j < list.length; j++) {
      if (
        (omit && (list[i] == null || list[j] == null)) ||
        [false, i === j, j < i, j <= i, j > i, j >= i][mode]
      )
        continue
      a.push(list[i])
      b.push(list[j])
    }
  return [a, b]
}
function rangeByList([items, start, step]) {
  let seq, inc
  if (Number.isFinite(start) && Number.isFinite(step)) {
    seq = (i) => start + i * step
  } else if (start?.kind === 'gh2Angle' && step?.kind === 'gh2Angle') {
    seq = (i) => angle(start.radians + i * step.radians, 0)
  } else throw Error('Calen un inici i un pas numèrics compatibles.')
  inc = 0
  return [
    items.map((_, i) => seq(i)),
    items.map((item) => {
      const v = seq(inc)
      if (item != null) inc++
      return v
    }),
  ]
}
function dissectArc([g], p) {
  if (g?.op === 'Circle') return [g.plane, g.args[1], angle(0), angle(tau)]
  return withCurve(g, p, (c) => {
    const result = c.tryGetArc(),
      ar = Array.isArray(result) ? result[1] : result
    if (!ar) throw Error('La corba no és un arc circular.')
    try {
      if (!ar.isValid) throw Error('La corba no és un arc circular.')
      const q = ar.plane
      return [
        { kind: 'plane', origin: q.origin, x: q.xAxis, y: q.yAxis, n: q.zAxis },
        ar.radius,
        angle(ar.startAngle),
        angle(ar.angleRadians),
      ]
    } finally {
      ar.delete()
    }
  })
}
function trianglePattern([tri, ab, bc, ca]) {
  if (
    tri?.gh2Type !== 'triangle' ||
    ![ab, bc, ca].every(Number.isSafeInteger) ||
    Math.max(...[ab, bc, ca].map(Math.abs)) > 10000 ||
    Math.max(0, ab + bc + ca + 1) ** 2 > 100000
  )
    throw Error('La configuració del patró triangular és invàlida.')
  const [a, b, c] = tri.points,
    u = V.sub(b, a),
    v = V.sub(c, a),
    points = [],
    up = [],
    down = []
  const tagged = (shape, x, y) => ({ ...shape, gh2Meta: { x, y } })
  for (let j = -ab; j <= bc + ca; j++)
    for (let i = -ca; i <= bc - j; i++) {
      const offset = V.add(V.mul(u, i), V.mul(v, j)),
        A = V.add(a, offset),
        B = V.add(b, offset),
        C = V.add(c, offset)
      up.push(tagged(triangleValue([A, B, C]), i, j))
      points.push(tagged(point(A), i, j))
      if (i === bc - j) {
        points.push(tagged(point(B), i + 1, j))
        if (j === bc + ca) points.push(tagged(point(C), i, j + 1))
      } else down.push(tagged(triangleValue([B, C, V.add(C, u)]), i, j))
    }
  return [points, up, down]
}

export const analysisOps = {
  gh2FilletEntireCurve: filletAll,
  gh2FilletCurve: filletOne,
  gh2CurvatureGraph: curvatureGraph,
  gh2DissectArc: dissectArc,
  gh2CrossingPairs: crossing,
  gh2RangeFromList: rangeByList,
  gh2TrianglePattern: trianglePattern,
  gh2MoveThroughField: fieldMotion,
  gh2Addition: ([a, b]) => [sum(a, b)],
  gh2EvaluateFunction: ([f, x]) => [functionAt(f, x)],
  gh2CurveFromAngle: (v, p) => turnCurve(v, false, p),
  gh2CurveFromCurvature: (v, p) => turnCurve(v, true, p),
  gh2OsculatingCircle: osculate,
  gh2EllipseFromRadii: ellipse,
  gh2MeasureLength: ([g], p) => [lengthOf(g, p)],
  gh2MeasureArea: ([g]) => {
    if (g?.op === 'Circle') return [Math.PI * g.args[1] ** 2]
    if (g?.gh2Type === 'ellipse') return [Math.PI * g.radii[0] * g.radii[1]]
    if (g?.op === 'Polyline' && V.dist(g.args[0][0], g.args[0].at(-1)) < 1e-8) {
      const vs = g.args[0]
      return [Math.hypot(...vs.slice(1).reduce((c, q, i) => V.add(c, V.cross(vs[i], q)), [0, 0, 0])) / 2]
    }
    throw Error('Cal una regió plana tancada per mesurar-ne l’àrea.')
  },
  gh2Array1D: ([g, m, range]) =>
    moveList(
      g,
      intervals(range).map((t) => V.mul(xyz(m), t)),
    ),
  gh2Array2D: ([g, cell, dx, dy]) => {
    if (cell?.gh2Type !== 'rectangle') throw Error('Cal una cel·la rectangular.')
    const x = V.mul(cell.plane.x, cell.x.max - cell.x.min),
      y = V.mul(cell.plane.y, cell.y.max - cell.y.min),
      xx = intervals(dx),
      yy = intervals(dy)
    if (xx.length * yy.length > 40000) throw Error('Graella de còpies massa gran.')
    return moveList(
      g,
      xx.flatMap((i) => yy.map((j) => V.add(V.mul(x, i), V.mul(y, j)))),
    )
  },
  gh2RectangleFromAxis: ([axis, w, normal]) => {
    if (axis?.op !== 'Line') throw Error('Cal una línia d’eix.')
    const [a, b] = axis.args,
      x = unit(V.sub(b, a)),
      y = unit(V.cross(x, xyz(normal))),
      pl = { kind: 'plane', origin: a, x, y, n: V.cross(x, y) }
    return [rectangleValue(pl, 0, V.dist(a, b), -w / 2, w / 2)]
  },
  gh2Line2Spheres: ([a, b]) => {
    if (a?.op !== 'Sphere' || b?.op !== 'Sphere') throw Error('Calen dues esferes.')
    const x = a.args[0],
      y = b.args[0],
      u = unit(V.sub(y, x))
    return [shape('Line', [V.add(x, V.mul(u, a.args[1])), V.sub(y, V.mul(u, b.args[1]))])]
  },
  gh2CurveCurvature: ([g, l], p) =>
    evalAt(g, l, p, (c, t) => {
      const o = c.pointAt(t),
        x = c.tangentAt(t),
        k = c.curvatureAt(t),
        n = Math.hypot(...V.cross(x,k))>1e-13 ? unit(V.cross(x,k)) : unit(V.cross(x,Math.abs(x[2])>0.8?[0,1,0]:[0,0,1])),
        pl = { kind: 'plane', origin: o, x, y: V.cross(n, x), n }
      return [pl, { ...vector(k), gh2Meta: { 'Display·Anchor': point(o) } }]
    }),
  gh2PickCurve: ([curves, query, method], p) => {
    if (![0, 1, 2, 3, 4].includes(method)) throw Error('Criteri de selecció GH2 desconegut.')
    let best
    for (const [i, g] of curves.entries()) {
      const v = withCurve(g, p, (c) => {
        const q = xyz(query)
        if (method === 0) return closestCurveLocation(c, q)[2]
        const [a, b] = c.domain
        if (method === 1) return V.dist(q, c.pointAt(a))
        if (method === 2) return V.dist(q, c.pointAt(b))
        if (method === 3) return Math.min(V.dist(q, c.pointAt(a)), V.dist(q, c.pointAt(b)))
        const m = curveLengthMap(c)
        return V.dist(q, c.pointAt(m.parameter(m.total / 2)))
      })
      if (!best || v < best.d) best = { g, i, d: v }
    }
    if (!best) throw Error('La llista de corbes és buida.')
    return [best.g, best.i]
  },
}
