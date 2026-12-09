import { V } from './math.js'
import { owned } from './model.js'
import { curveLengthMap } from './graph-curves.js'
const number = (label, measure = 'radius') => ({ type: 'number', label, measure }),
  point = (label) => ({ type: 'point', label }),
  either = (label) => ({ type: 'pointOrNumber', label })
const a = point('Inici de l’eix'),
  b = point('Final de l’eix'),
  radius = number('Radi inicial del tub'),
  end = { ...number('Radi final o Retorn per conservar el radi inicial'), optional: true }
export const pipeCommands = {
  Pipe: ['Tub al llarg de corba', 'Superfícies', [radius, end], 1],
  PipeRound: ['Tub amb tapes arrodonides', 'Superfícies', [radius, end], 1],
  PipeFlat: ['Tub amb tapes planes', 'Superfícies', [radius, end], 1],
  TaperedExtrusion: [
    'Extrusió amb angle de sortida',
    'Superfícies',
    [number('Alçada de l’extrusió', 'height'), number('Angle de sortida en graus', 'factor')],
    1,
  ],
  RevolveRhino: [
    'Revolució per dos angles',
    'Superfícies',
    [
      a,
      b,
      { ...either('Angle inicial o Retorn per un gir complet'), optional: true },
      { ...either('Angle final o Retorn per un gir complet'), optional: true },
    ],
    1,
  ],
}
export const pipeVariants = {
  'pipe pause cap=round thick=no': 'PipeRound',
  'pipe pause cap=flat thick=no': 'PipeFlat',
  'extrudecrvtapered pause solid=yes': 'TaperedExtrusion',
  revolve: 'RevolveRhino',
}
export function pipeOption(cmd, token) {
  if (!Object.hasOwn(pipeCommands, cmd) || !token.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.*)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    val = v?.toLowerCase()
  if (
    (cmd.startsWith('Pipe') && key === 'cap' && ['none', 'flat', 'round'].includes(val)) ||
    (cmd.startsWith('Pipe') && key === 'thick' && val === 'no') ||
    (cmd.startsWith('Pipe') && key === 'shapeblending' && ['local', 'global'].includes(val)) ||
    (cmd === 'TaperedExtrusion' && key === 'solid' && ['yes', 'no'].includes(val)) ||
    (key === 'deleteinput' && ['yes', 'no'].includes(val))
  )
    return { key, value: val }
  throw Error('Opció de tub o revolució no admesa «' + token + '».')
}
const vector = (p, label = 'direcció') => {
  if (Math.hypot(...p) < 1e-12) throw Error('La ' + label + ' és nul·la.')
  return V.unit(p)
}
const section = (c, x, y, rx, ry = rx) => ({ c, x: V.mul(x, rx), y: V.mul(y, ry) })
const circle = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
].map(([u, v], i) => ({ u, v, w: i % 2 ? Math.SQRT1_2 : 1 }))
function ring(s) {
  return circle.map(({ u, v, w }) => ({ p: V.add(s.c, V.add(V.mul(s.x, u), V.mul(s.y, v))), w }))
}
const midpoint = (p, q) => V.mul(V.add(p, q), 0.5)
function interpolateSections(s, a, b, t) {
  const l = 1 - t
  return s.map((r, i) => V.add(V.add(V.mul(r.p, l * l), V.mul(a[i].p, 2 * l * t)), V.mul(b[i].p, t * t)))
}
function withWeight(row, w) {
  return row.map((cv) => ({ p: cv.p, w: cv.w * w }))
}
function caps(pos, sgn, r, style) {
  const n = V.mul(pos.n, sgn * r),
    tip = style === 'round' ? V.add(pos.c, n) : pos.c,
    peak = ring(section(tip, pos.u, pos.v, 0))
  const middle =
    style === 'round'
      ? withWeight(ring(section(tip, pos.u, pos.v, r)), Math.SQRT1_2)
      : ring(section(pos.c, pos.u, pos.v, r / 2))
  return [peak, middle]
}
function surfaceNet(m, t, rows, uKnots, uDegree = 2) {
  const r = m.r,
    s = t(r.NurbsSurface.create(3, true, uDegree + 1, 3, rows[0].length, rows.length)),
    cv = t(s.points()),
    ku = t(s.knotsU()),
    kv = t(s.knotsV())
  for (let i = 0; i < uKnots.length; i++) ku.set(i, uKnots[i])
  for (let i = 0; i <= (rows.length - 1) / 2; i++) {
    kv.set(i * 2, i)
    kv.set(i * 2 + 1, i)
  }
  rows.forEach((row, j) => row.forEach(({ p, w }, i) => cv.set(i, j, [...V.mul(p, w), w])))
  if (!s.isValid) throw Error('S’ha generat una superfície NURBS invàlida.')
  const b = t(r.Brep.createFromSurface(s))
  if (!b?.isValid) throw Error('El nucli no ha pogut crear la topologia de la superfície.')
  return b
}
export function pipeShape(m, g, radii, style, blend, t, parameters = g.domain) {
  const r0 = radii[0], r1 = radii.at(-1)
  if (!radii.length || radii.length !== parameters.length)
    throw Error('Cal indicar un radi per a cada paràmetre del rail.')
  const [start, end] = g.domain
  if (parameters.some((v, i) => !Number.isFinite(v) || v < start || v > end || (i && v <= parameters[i - 1])))
    throw Error('Els paràmetres del tub han de créixer dins del domini del rail.')
  if (!radii.every((v) => Number.isFinite(v) && v > 0))
    throw Error('Els radis del tub han de ser positius.')
  const map = curveLengthMap(g),
    tol = m.settings.modelAbsoluteTolerance,
    closed = g.isClosed,
    stations = parameters.map((u) => map.lengthAt(u) / map.total)
  if (closed && Math.abs(r0 - r1) > tol)
    throw Error('Un rail tancat necessita el mateix radi al començament i al final.')
  const demos = Array.from({ length: 33 }, (_, i) => g.tangentAt(map.parameter((map.total * i) / 32))),
    directions = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      ...Array.from({ length: 26 }, (_, i) => {
        const h = (2 * i + 1) / 26 - 1,
          k = i * 2.39996322973
        return [Math.sqrt(1 - h * h) * Math.cos(k), Math.sqrt(1 - h * h) * Math.sin(k), h]
      }),
    ]
  const worst = (v) => Math.max(...demos.map((n) => Math.abs(V.dot(v, n)))),
    reference = directions.sort((a, b) => worst(a) - worst(b))[0],
    cache = new Map()
  function radiusAt(f) {
    if (f <= stations[0]) return r0
    const i = stations.findIndex((s) => s >= f)
    if (i < 0) return r1
    const u = (f - stations[i - 1]) / (stations[i] - stations[i - 1])
    const k = blend === 'local' ? u * u * (3 - 2 * u) : u
    return radii[i - 1] + (radii[i] - radii[i - 1]) * k
  }
  function at(f) {
    if (cache.has(f)) return cache.get(f)
    const u = map.parameter(f * map.total),
      c = g.pointAt(u),
      n = vector(g.tangentAt(u)),
      uv = vector(V.cross(reference, n)),
      vv = V.cross(n, uv),
      rad = radiusAt(f),
      k = g.curvatureAt(u)
    if (k.every(Number.isFinite) && Math.hypot(...k) * rad >= 0.999999)
      throw Error('El radi del tub assoleix el radi local de curvatura del rail.')
    const val = { c, n, u: uv, v: vv, ring: ring(section(c, uv, vv, rad)) }
    cache.set(f, val)
    return val
  }
  const rows = [],
    first = at(0),
    last = at(1)
  if (!closed && style !== 'none') rows.push(...caps(first, -1, r0, style))
  rows.push(first.ring)
  function insert(a, b, depth) {
    if (rows.length > 9000) throw Error('La tolerància del tub requereix més de 4.500 trams.')
    const left = at(a),
      right = at(b),
      m = at((a + b) / 2),
      control = m.ring.map((cv, i) => ({
        p: V.sub(V.mul(cv.p, 2), midpoint(left.ring[i].p, right.ring[i].p)),
        w: cv.w,
      }))
    let err = 0
    for (const f of [0.25, 0.75]) {
      const pred = interpolateSections(left.ring, control, right.ring, f),
        exact = at(a + (b - a) * f)
      for (let i = 0; i < 9; i++) err = Math.max(err, V.dist(pred[i], exact.ring[i].p))
    }
    if (err > Math.max(1e-7, tol * 0.35) || V.dot(left.n, right.n) < 0.65) {
      if (depth >= 18)
        throw Error('El rail conté una cantonada o un canvi de tangent que no admet aquest tub.')
      insert(a, (a + b) / 2, depth + 1)
      insert((a + b) / 2, b, depth + 1)
    } else rows.push(control, right.ring)
  }
  const intervals = Math.min(256, Math.max(4, g.spanCount || 1))
  const breaks = [...new Set([...stations, ...Array.from({length: intervals + 1}, (_, i) => i / intervals)])].sort((a, b) => a - b)
  for (let i = 1; i < breaks.length; i++) insert(breaks[i - 1], breaks[i], 0)
  if (!closed && style !== 'none') rows.push(...caps(last, 1, r1, style).reverse())
  const b = surfaceNet(m, t, rows, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
  if ((closed || style !== 'none') && !b.isSolid)
    throw Error('El nucli no ha validat el tancament del tub.')
  return b
}
function taper(m, g, height, angle, axes, solid, t) {
  if (!Number.isFinite(height) || Math.abs(height) < 1e-8 || Math.abs(angle) >= 89.9)
    throw Error('L’alçada ha de ser no nul·la i l’angle inferior a 89,9°.')
  if (!g.isClosed || !g.isPlanar(m.settings.modelAbsoluteTolerance))
    throw Error('Selecciona un perfil pla tancat circular o poligonal.')
  const r = m.r,
    circle = g.tryGetCircle?.(m.settings.modelAbsoluteTolerance),
    top = V.mul(axes.n, height),
    offset = -Math.tan((angle * Math.PI) / 180) * height
  let lo, hi, kn, degree
  if (circle) {
    try {
      const c = circle.center,
        R = circle.radius,
        n = vector(g.tangentAtStart),
        xx = vector(V.sub(g.pointAtStart, c)),
        z = vector(V.cross(xx, n))
      if (Math.abs(V.dot(z, axes.n)) < 0.999999)
        throw Error('El perfil ha de ser paral·lel al pla de construcció.')
      const yy = V.cross(z, xx)
      if (R + offset <= 0) throw Error('El perfil superior ha desaparegut amb l’angle escollit.')
      lo = ring(section(c, xx, yy, R))
      hi = ring(section(V.add(c, top), xx, yy, R + offset))
      kn = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]
      degree = 2
    } finally {
      circle.delete()
    }
  } else {
    const p = t(g.tryGetPolyline?.())
    if (!p) throw Error('El perfil de l’extrusió cònica ha de ser un cercle o un polígon convex.')
    const v = Array.from({ length: p.count - 1 }, (_, i) => p.get(i)),
      N = v.length,
      normal = axes.n,
      tol = m.settings.modelAbsoluteTolerance
    if (N < 3 || v.some((q) => Math.abs(V.dot(V.sub(q, v[0]), normal)) > tol))
      throw Error('El perfil ha de ser un polígon pla.')
    let sign = 0
    for (let i = 0; i < N; i++) {
      const k = V.dot(
        V.cross(V.sub(v[(i + 1) % N], v[i]), V.sub(v[(i + 2) % N], v[(i + 1) % N])),
        normal,
      )
      if (Math.abs(k) > 1e-10 && !sign) sign = Math.sign(k)
      if (Math.abs(k) > 1e-10 && Math.sign(k) !== sign)
        throw Error('El perfil còncau requereix un intersector de superfícies.')
    }
    const tv = v.map((q, i) => {
      const ed1 = vector(V.sub(q, v[(i + N - 1) % N])),
        ed2 = vector(V.sub(v[(i + 1) % N], q)),
        n1 = V.mul(V.cross(ed1, normal), sign),
        n2 = V.mul(V.cross(ed2, normal), sign),
        den = 1 + V.dot(n1, n2)
      if (den < 1e-8) throw Error('El perfil té una cantonada degenerada.')
      return V.add(V.add(q, top), V.mul(V.add(n1, n2), offset / den))
    })
    for (let i = 0; i < N; i++)
      if (V.dot(V.sub(tv[(i + 1) % N], tv[i]), V.sub(v[(i + 1) % N], v[i])) <= 0)
        throw Error('L’angle fa desaparèixer una aresta del perfil.')
    lo = [...v, v[0]].map((p) => ({ p, w: 1 }))
    hi = [...tv, tv[0]].map((p) => ({ p, w: 1 }))
    degree = 1
    kn = lo.map((_, i) => i)
  }
  const middle = lo.map((c, i) => ({ p: midpoint(c.p, hi[i].p), w: c.w })),
    rows = [lo, middle, hi]
  if (solid) {
    const cap = (s) => {
      const p = V.mul(
        s.slice(0, -1).reduce((a, b) => V.add(a, b.p), [0, 0, 0]),
        1 / (s.length - 1),
      )
      return [s.map((v) => ({ p, w: v.w })), s.map((v) => ({ p: midpoint(p, v.p), w: v.w }))]
    }
    rows.unshift(...cap(lo))
    rows.push(...cap(hi).reverse())
  }
  const surf = surfaceNet(m, t, rows, kn, degree)
  if (solid && !surf.isSolid) throw Error('La superfície cònica no forma un sòlid.')
  return surf
}
export function executePipe(m, cmd, ids, args, axes, opts = {}) {
  m.editable(ids)
  const out = ids.map((id) =>
    m.withObject(id, (g, attr, t) => {
      if (!(g instanceof m.r.Curve)) throw Error('Selecciona una corba com a perfil o rail.')
      let geom
      if (cmd === 'TaperedExtrusion') geom = taper(m, g, args[0], args[1], axes, opts.solid !== 'no', t)
      else if (cmd === 'RevolveRhino') {
        const [a, b, start = 0, end = 360] = args,
          n = vector(V.sub(b, a)),
          frame = vector(
            Math.abs(V.dot(n, axes.x)) < 0.9
              ? V.sub(axes.x, V.mul(n, V.dot(n, axes.x)))
              : V.cross(n, axes.n),
          ),
          y = V.cross(n, frame),
          angle = (p) =>
            Array.isArray(p)
              ? Math.atan2(V.dot(V.sub(p, a), y), V.dot(V.sub(p, a), frame))
              : (p * Math.PI) / 180,
          s = angle(start),
          e = angle(end)
        if (Math.abs(e - s) < 1e-8 || Math.abs(e - s) > 2 * Math.PI + 1e-6)
          throw Error('L’angle de revolució ha de ser positiu i com a màxim 360°.')
        let curve = t(g.duplicate())
        if (s) curve.rotate(s, n, a)
        const rev = t(
          m.r.RevSurface.create(curve, t(new m.r.Line(a, b)), Math.min(0, e - s), Math.max(0, e - s)),
        )
        geom = t(m.r.Brep.createFromRevSurface(rev, false, false))
      } else
        geom = pipeShape(
          m,
          g,
          [args[0], args[1] ?? args[0]],
          opts.cap || (cmd === 'PipeRound' ? 'round' : 'flat'),
          opts.shapeblending || 'global',
          t,
        )
      if (!geom?.isValid) throw Error('El nucli no ha validat la superfície.')
      return m.checkId(m.objects.add(geom, attr))
    }),
  )
  if (opts.deleteinput === 'yes') m.remove(ids)
  return out
}
