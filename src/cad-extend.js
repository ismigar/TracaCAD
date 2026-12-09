import { V } from './math.js'
import { curveBreakpoints, curveLengthMap, closestCurveLocation } from './graph-curves.js'
import { curveObjectHits, curveIntersections } from './cad-intersections.js'
const hit = { type: 'hit', label: 'Clica prop de l’extrem de la corba' },
  either = { type: 'pointOrNumber', label: 'Final de l’extensió o longitud' },
  center = { type: 'point', label: 'Centre de l’arc' },
  config = (label, args, min = 0) => [label, 'Corbes', args, min]
export const extendCommands = {
  ExtendNatural: config('Prolonga la corba de forma natural', [hit, either]),
  ExtendLine: config('Prolonga la tangent amb una recta', [hit, either]),
  ExtendSmooth: config('Prolonga mantenint la curvatura', [hit, either]),
  ExtendArc: config('Prolonga amb el radi de curvatura', [hit, either]),
  ExtendArcPoint: config('Prolonga amb un arc tangent fins al punt', [
    hit,
    { type: 'point', label: 'Punt final de l’arc' },
  ]),
  ExtendArcCenter: config('Prolonga amb un arc de centre indicat', [hit, center, either]),
  ExtendBoundary: config('Prolonga fins als objectes seleccionats', [hit], 1),
  Connect: config('Retalla o prolonga dues corbes per unir-ne els extrems', [hit, hit]),
  ConnectRepeat: config('Connecta parelles repetidament', [hit, hit]),
}
export const extendVariants = {
  'extend enter type=arc': 'ExtendArc',
  'extend enter type=arc pause center': 'ExtendArcCenter',
  'extend enter type=arc pause topoint': 'ExtendArcPoint',
  'extend enter type=line': 'ExtendLine',
  'extend enter type=smooth': 'ExtendSmooth',
  'extend type=natural': 'ExtendBoundary',
  'extenddynamic type=natural': 'ExtendNatural',
  '*connect': 'ConnectRepeat',
}
export function extendOption(cmd, raw) {
  if (!Object.hasOwn(extendCommands, cmd) || !raw.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(raw) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    (cmd.startsWith('Extend') && key === 'join' && ['yes', 'no', 'merge'].includes(value)) ||
    (cmd.startsWith('Connect') && key === 'join' && ['yes', 'no'].includes(value))
  )
    return { key, value }
  throw Error('Opció de prolongació invàlida.')
}
const len = (p) => Math.hypot(...p),
  unit = (p) => {
    const d = len(p)
    if (d < 1e-12) throw Error('La direcció de la corba és degenerada.')
    return V.mul(p, 1 / d)
  },
  tau = 2 * Math.PI,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x))
function source(m, pick, t) {
  const obj = t(m.objects.findId(pick.id)),
    g = t(obj.geometry()),
    attr = t(obj.attributes())
  if (!(g instanceof m.r.Curve) || g.isClosed) throw Error('Tria una corba oberta.')
  const near = closestCurveLocation(g, pick.p)[1],
    flip = near < (g.domain[0] + g.domain[1]) / 2,
    c = t(g.duplicate())
  if (flip) c.reverse()
  return { id: pick.id, c, flip, attr }
}
function arc(r, o, u, v, start, angle, t) {
  const R = len(u),
    rad = (s) => V.add(o, V.add(V.mul(u, Math.cos(s)), V.mul(v, R * Math.sin(s))))
  if (angle <= 1e-11 || angle >= tau - 1e-9)
    throw Error('L’extensió circular arriba a una volta completa.')
  const a = t(r.Arc.createFromPoints(rad(start), rad(start + angle / 2), rad(start + angle)))
  if (!a.isValid) throw Error('No s’ha pogut construir l’arc.')
  return t(a.toNurbsCurve())
}
function arcSpec(src, mode, anchor, target, t) {
  const c = src.c,
    p = c.pointAtEnd,
    d = c.domain[1],
    T = unit(c.tangentAt(d))
  let O = anchor
  if (mode === 'ExtendArcPoint') {
    const vec = V.sub(target, p),
      radial = V.sub(vec, V.mul(T, V.dot(vec, T))),
      h = len(radial)
    if (h < 1e-12) throw Error('El punt de destí és sobre la recta tangent.')
    O = V.add(p, V.mul(radial, V.dot(vec, vec) / (2 * h * h)))
  }
  if (!O) {
    const curvature = c.curvatureAt(d),
      k2 = V.dot(curvature, curvature)
    if (k2 < 1e-20) throw Error('La corba té curvatura zero. Indica un centre o un punt final.')
    O = V.add(p, V.mul(curvature, 1 / k2))
  }
  const U = V.sub(p, O),
    R = len(U)
  if (!R || Math.abs(V.dot(U, T)) > 1e-5 * R)
    throw Error('El radi ha de ser perpendicular a la tangent de l’extrem.')
  const angle = (q) => (Math.atan2(V.dot(V.sub(q, O), T), V.dot(V.sub(q, O), U) / R) + tau) % tau
  return { O, U, T, R, angle }
}
function sweep(c, coef, q) {
  let list = c.map((a) => [...a])
  const left = [list[0]],
    right = [list.at(-1)]
  while (list.length > 1) {
    list = list.slice(1).map((a, i) => a.map((v, j) => list[i][j] + (v - list[i][j]) * coef))
    left.push(list[0])
    right.unshift(list.at(-1))
  }
  return q ? right : left
}
function controls(c, u, v, t) {
  const seg = t(c.trim(u, v)),
    n = t(seg.toNurbsCurve()),
    cv = t(n.points())
  if (cv.count !== n.degree + 1) throw Error('La divisió del tram racional no és Bézier.')
  return Array.from({ length: cv.count }, (_, i) => cv.get(i))
}
function bspline(r, spans, domain, t) {
  const p = spans[0].length - 1,
    points = [...spans[0], ...spans.slice(1).flatMap((s) => s.slice(1))],
    g = t(
      new r.NurbsCurve(
        3,
        points.some((q) => q[3] !== 1),
        p + 1,
        points.length,
      ),
    ),
    cv = t(g.points()),
    kn = t(g.knots())
  points.forEach((q, i) => cv.set(i, q))
  let j = 0
  for (const u of domain) for (let i = 0; i < p; i++) kn.set(j++, u)
  if (!g.isValid) throw Error('La prolongació racional no és vàlida.')
  return g
}
function polynomial(src, r, t) {
  const c = src.c,
    n = t(c.toNurbsCurve()),
    cuts = curveBreakpoints(n),
    a = cuts.at(-2),
    b = cuts.at(-1),
    cv = controls(n, a, b, t),
    row = (s) => sweep(cv, 1 + s, false),
    end = (s) => {
      const H = row(s).at(-1)
      if (H[3] < 1e-10) throw Error('S’ha arribat a una singularitat de l’extensió racional.')
      return H.slice(0, 3).map((x) => x / H[3])
    },
    span = (s) => {
      const split = sweep(row(s), 1 / (1 + s), true)
      return split
    },
    part = (s, t) => bspline(r, [span(s)], [b, b + (b - a) * s], t),
    full = (s, t) => {
      const seg = cuts.slice(1, -1).map((v, i) => controls(n, cuts[i], v, t))
      return bspline(r, [...seg, row(s)], [...cuts.slice(0, -1), b + (b - a) * s], t)
    }
  return { end, part, full }
}
function solveDistance(poly, p, target, t) {
  const L = typeof target === 'number' ? target : V.dist(target, p)
  if (!(L > 1e-12)) throw Error('La longitud d’extensió ha de ser positiva.')
  let hi = 0.05
  for (let j = 0; j < 35; j++) {
    if (V.dist(poly.end(hi), p) >= L) break
    hi *= 1.6
  }
  if (typeof target !== 'number') {
    let a = 0,
      b = hi * 1.4
    for (let i = 0; i < 45; i++) {
      const u = (2 * a + b) / 3,
        v = (a + 2 * b) / 3
      if (V.dist(poly.end(u), target) < V.dist(poly.end(v), target)) b = v
      else a = u
    }
    if ((a + b) / 2 < 1e-10) throw Error('El punt cau al darrere de l’extrem.')
    return (a + b) / 2
  }
  let lo = 0
  for (let j = 0; j < 42; j++) {
    const mid = (hi + lo) / 2,
      c = poly.part(mid, t)
    if (curveLengthMap(c).total < L) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
function endKind(c, t, tol) {
  let part = c
  if (typeof c.segmentCount === 'number') part = t(c.segmentCurve(c.segmentCount - 1))
  else {
    const poly = t(c.tryGetPolyline())
    if (poly) return 'line'
  }
  if (part.isLinear(tol * 0.02)) return 'line'
  if (part.isArc(tol * 0.02)) return 'arc'
  return 'smooth'
}
function combine(r, c, e, t) {
  const g = t(new r.PolyCurve())
  if (!g.appendSegment(c) || !g.appendSegment(e)) throw Error('No s’ha pogut unir la prolongació.')
  return g
}
function extended(m, s, mode, value, anchor, join, t) {
  const r = m.r,
    c = s.c,
    p = c.pointAtEnd,
    T = unit(c.tangentAt(c.domain[1])),
    kind =
      mode === 'ExtendNatural'
        ? endKind(c, t, m.settings.modelAbsoluteTolerance)
        : mode === 'ExtendSmooth'
          ? 'smooth'
          : mode === 'ExtendLine'
            ? 'line'
            : 'arc',
    L = typeof value === 'number' ? value : null
  if (L !== null && L < 0) {
    const map = curveLengthMap(c)
    if (-L >= map.total) throw Error('La longitud elimina tota la corba.')
    return t(c.trim(c.domain[0], map.parameter(map.total + L)))
  }
  let e, full
  if (kind === 'line') {
    const distance = L ?? V.dot(V.sub(value, p), T)
    if (!(distance > 0)) throw Error('L’extensió ha d’avançar des de l’extrem.')
    const q = V.add(p, V.mul(T, distance))
    e = t(new r.LineCurve(p, q))
    if (c.isLinear(m.settings.modelAbsoluteTolerance * 0.02))
      full = () => t(new r.LineCurve(c.pointAtStart, q))
    else {
      const v = t(c.tryGetPolyline())
      if (v)
        full = () =>
          t(new r.PolylineCurve([...Array.from({ length: v.count - 1 }, (_, i) => v.get(i)), q]))
    }
  } else if (kind === 'arc') {
    const a = arcSpec(s, mode, anchor, value, t),
      angle = L !== null ? L / a.R : a.angle(value)
    e = arc(r, a.O, a.U, a.T, 0, angle, t)
    const old = t(c.tryGetArc())
    if (
      old &&
      V.dist(old.center, a.O) < m.settings.modelAbsoluteTolerance * 0.01 &&
      Math.abs(a.R - old.radius) < m.settings.modelAbsoluteTolerance * 0.01
    )
      full = () => {
        const sweep = old.angle
        if (sweep + angle >= tau - 1e-8) throw Error('L’extensió superaria una circumferència completa.')
        return arc(r, a.O, a.U, a.T, -sweep, sweep + angle, t)
      }
  } else {
    const poly = polynomial(s, r, t),
      coef = solveDistance(poly, p, value, t)
    e = poly.part(coef, t)
    full = () => poly.full(coef, t)
  }
  if (join === 'no') return e
  if (join !== 'yes' && full) return full()
  return combine(r, c, e, t)
}
function replace(m, s, g, t, separate) {
  if (s.flip && !separate) g.reverse()
  if (separate) {
    const attr = t(m.attr('Extensió'))
    attr.layerIndex = s.attr.layerIndex
    return m.checkId(m.objects.addCurve(g, attr))
  }
  m.objects.delete(s.id)
  return m.checkId(m.objects.addCurve(g, s.attr))
}
function reach(m, s, ids, t) {
  const p = s.c.pointAtEnd,
    sz = Math.max(
      1,
      ...ids.map((id) =>
        m.withObject(id, (g) => {
          const box = g.getBoundingBox()
          return Math.max(V.dist(p, box.min), V.dist(p, box.max)) + V.dist(box.min, box.max)
        }),
      ),
    )
  let L = sz * 3
  const kind = endKind(s.c, t, m.settings.modelAbsoluteTolerance)
  if (kind === 'arc') {
    const a = arcSpec(s, 'ExtendNatural', null, null, t)
    L = Math.min(L, (tau - 0.00001) * a.R)
  }
  return extended(m, s, 'ExtendNatural', L, null, 'no', t)
}
function connect(m, items, opt, t) {
  const [a, b] = items,
    tol = m.settings.modelAbsoluteTolerance,
    extended = items.map((s, i) => {
      const e = reach(m, s, [items[1 - i].id], t)
      return combine(m.r, s.c, e, t)
    }),
    hits = curveIntersections(extended[0], extended[1], tol).sort((p, q) =>
      items.reduce((d, s) => d + V.dist(s.c.pointAtEnd, p.p) - V.dist(s.c.pointAtEnd, q.p), 0),
    )
  if (!hits.length) throw Error('Les continuacions de les dues corbes no es troben.')
  const h = hits[0],
    curves = extended.map((c, i) => {
      const v = i ? h.v : h.u,
        q = t(c.trim(c.domain[0], v))
      if (!q?.isValid) throw Error('La connexió elimina la corba.')
      return q
    })
  if (opt.join === 'yes') {
    curves[1].reverse()
    const joined = combine(m.r, curves[0], curves[1], t)
    m.objects.delete(b.id)
    return [replace(m, a, joined, t, false)]
  }
  return items.map((s, i) => replace(m, s, curves[i], t, false))
}
export function executeExtend(m, cmd, ids, args, opts = {}) {
  const pick = args[0],
    separate = opts.join === 'no'
  return m.withObject(pick.id, (g, a, t) => {
    const s = source(m, pick, t)
    if (cmd.startsWith('Connect')) {
      if (args[1].id === s.id) throw Error('Tria dues corbes diferents.')
      m.editable([s.id, args[1].id])
      return connect(m, [s, source(m, args[1], t)], opts, t)
    }
    if (!separate) m.editable([s.id])
    let value = args.at(-1),
      mode = cmd
    if (cmd === 'ExtendBoundary') {
      if (ids.includes(s.id)) throw Error('La corba i el límit han de ser diferents.')
      const e = reach(m, s, ids, t),
        hits = ids
          .flatMap((id) => curveObjectHits(m, e, id, m.settings.modelAbsoluteTolerance))
          .filter((h) => V.dist(h.p, s.c.pointAtEnd) > m.settings.modelAbsoluteTolerance * 0.05)
          .sort((a, b) => a.u - b.u)
      if (!hits.length) throw Error('La continuació no arriba a cap límit.')
      value = hits[0].p
      mode = 'ExtendNatural'
    }
    return [
      replace(
        m,
        s,
        extended(m, s, mode, value, cmd === 'ExtendArcCenter' ? args[1] : null, opts.join, t),
        t,
        separate,
      ),
    ]
  })
}
