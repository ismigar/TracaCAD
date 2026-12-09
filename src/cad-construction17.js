import { decompose } from './cad-network-surfaces.js'
import { V } from './math.js'
import { owned } from './model.js'
import { planarBrep } from './cad-polyhedral.js'
import { interpolation } from './cad-curve-edit.js'
import { closestCurveLocation } from './graph-curves.js'
import { planeCurve } from './cad-intersections.js'
import { bestPlane } from './cad-conics.js'
const P = (label) => ({ type: 'point', label }),
  N = (label, measure = 'height') => ({ type: 'number', label, measure }),
  H = (label) => ({ type: 'hit', label }),
  L = (label, minimum = 2) => ({ type: 'polyline', label, minimum }),
  F = (label, s, count = 0) => [label, 'Construcció', s, count]
export const construction17 = {
  HandleCurve: F('Corba Bézier amb nanses alternes', [
    L('Punt de pas i punt de la seva nansa · Retorn en acabar', 4),
  ]),
  CatenaryLength: F('Catenària per longitud', [
    P('Primer extrem'), P('Segon extrem'), P('Punt que orienta l’eix cap amunt'), N('Longitud de la cadena'),
  ]),
  CatenaryParameter: F('Catenària per paràmetre', [
    P('Primer extrem'), P('Segon extrem'), P('Punt que orienta l’eix cap amunt'), N('Paràmetre a de la catenària'),
  ]),
  CatenaryApex: F('Catenària per altura del vèrtex', [
    P('Primer extrem'), P('Segon extrem'), P('Punt que orienta l’eix cap amunt'), P('Altura del vèrtex'),
  ]),
  Catenary: F('Catenària per tres punts', [
    P('Primer extrem'),
    P('Segon extrem'),
    P('Punt que orienta l’eix de la catenària'),
    P('Punt de pas'),
  ]),
  Parabola3Pt: F('Paràbola per tres punts', [P('Primer extrem'), P('Punt de pas'), P('Darrer extrem')]),
  Hyperbola: F('Hipèrbola a partir del focus', [P('Centre'), P('Focus'), P('Punt final de la branca')]),
  HyperbolaFromFoci: F('Hipèrbola per dos focus', [P('Primer focus'),P('Segon focus'),P('Extrem de la branca')]),
  HyperbolaFromVertex: F('Hipèrbola per vèrtex i focus', [P('Vèrtex'),P('Focus de la branca'),P('Extrem de la branca')]),
  HyperbolaFromCoefficient: F('Hipèrbola per coeficients', [P('Centre · A=1 i B=1'),P('Direcció de la branca'),P('Punt final sobre la hipèrbola')]),
  Spiral: F('Espiral sobre un eix', [
    P('Inici de l’eix'),
    P('Final de l’eix'),
    P('Inici de l’espiral'),
    N('Radi final', 'radius'),
  ]),
  SpiralFlat: F('Espiral plana', [P('Centre'), P('Inici de l’espiral'), N('Radi final', 'radius')]),
  Pyramid: F('Piràmide', [P('Centre de la base'), P('Primer vèrtex'), N('Alçada')]),
  TruncatedPyramid: F('Tronc de piràmide', [
    P('Centre de la base'),
    P('Primer vèrtex'),
    N('Alçada'),
    N('Radi superior', 'radius'),
  ]),
  BoxDiagonal: F('Caixa per diagonal espacial', [
    P('Primer vèrtex'),
    P('Vèrtex oposat en tres dimensions'),
  ]),
  CSec: F(
    'Corba transversal de perfils',
    [P('Primer punt del pla de tall'), P('Segon punt del pla de tall')],
    2,
  ),
  LineThroughPt: F('Recta d’ajust a punts', [], 2),
  SubCrv: F('Retalla la corba per dos punts', [H('Clica una corba'), P('Nou inici'), P('Nou final')]),
  ContinueCurve: F('Continua una corba amb punts de control', [
    H('Tria l’extrem'),
    L('Nous punts de control · Retorn en acabar', 1),
  ]),
  ContinueInterpCrv: F('Continua una corba amb punts interpolats', [
    H('Tria l’extrem'),
    L('Nous punts de pas · Retorn en acabar', 1),
  ]),
  EndBulge: F('Ajusta la curvatura a l’extrem', [
    H('Tria l’extrem de la corba'),
    P('Nova posició del control de curvatura'),
  ]),
  MarkFoci: F('Marca els focus d’una cònica', [], 1),
}
export const constructionVariants = {
  'spiral flat': 'SpiralFlat', 'box diagonal': 'BoxDiagonal',
  'catenary mode=length':'CatenaryLength', 'catenary mode=parameter':'CatenaryParameter',
  'catenary mode=apex':'CatenaryApex',
  'hyperbola fromfoci':'HyperbolaFromFoci','hyperbola fromvertex':'HyperbolaFromVertex',
  'hyperbola fromcoefficient':'HyperbolaFromCoefficient',
}
export function constructionOption(cmd, s) {
  if (!Object.hasOwn(construction17, cmd) || !s.includes('=')) return null
  const [key, v] = s.split('=').map((x) => x.replace(/^_/, '').toLowerCase())
  if (cmd==='HyperbolaFromCoefficient' && ['a','b'].includes(key) && Number.isFinite(+v) && +v>0)
    return {key,value:+v}
  if (['Spiral', 'SpiralFlat'].includes(cmd) && key === 'turns' && +v > 0 && +v <= 256)
    return { key, value: +v }
  if (
    ['Pyramid', 'TruncatedPyramid'].includes(cmd) &&
    key === 'numsides' &&
    Number.isSafeInteger(+v) &&
    +v >= 3 &&
    +v <= 512
  )
    return { key, value: +v }
  if (
    ((['Pyramid', 'TruncatedPyramid'].includes(cmd) && ['solid', 'bothsides'].includes(key)) ||
      (cmd === 'SubCrv' && key === 'copy') ||
      (cmd === 'MarkFoci' && key === 'drawaxis')) &&
    ['yes', 'no'].includes(v)
  )
    return { key, value: v }
  throw Error('Opció de construcció no admesa «' + s + '».')
}
const add = V.add,
  sub = V.sub,
  mul = V.mul,
  dot = V.dot,
  dist = V.dist,
  len = (a) => Math.hypot(...a),
  at = (a, b, f) => add(a, mul(sub(b, a), f))
export function unitDir(p) {
  if (len(p) < 1e-10) throw Error('Cal una direcció no nul·la.')
  return V.unit(p)
}
export function cubicJoined(r, controls, breaks, t) {
  const c = t(new r.NurbsCurve(3, false, 4, controls.length)),
    pts = t(c.points()),
    kn = t(c.knots())
  controls.forEach((p, i) => pts.set(i, [...p, 1]))
  breaks.forEach((k, i) => {
    for (let j = 0; j < 3; j++) kn.set(i * 3 + j, k)
  })
  if (!c.isValid) throw Error('No s’ha pogut construir la corba cúbica.')
  return c
}
export function adaptiveCurve(r, fn, t, tol, parts = 1) {
  const points = [],
    knots = [0]
  function interval(a, b, level) {
    const h = b - a,
      e = h * 1e-5,
      A = fn(a),
      B = fn(b),
      C = add(A, mul(sub(fn(a + e), A), h / (3 * e))),
      D = sub(B, mul(sub(B, fn(b - e)), h / (3 * e))),
      approx = (s) => at(at(at(A, C, s), at(C, D, s), s), at(at(C, D, s), at(D, B, s), s), s)
    if ([0.25, 0.5, 0.75].some((f) => dist(fn(a + f * h), approx(f)) > tol * 0.45)) {
      if (level > 13 || points.length > 25000)
        throw Error('La corba excedeix el pressupost de tolerància.')
      interval(a, (a + b) / 2, level + 1)
      interval((a + b) / 2, b, level + 1)
    } else {
      if (!points.length) points.push(A)
      points.push(C, D, B)
      knots.push(b)
    }
  }
  for (let i = 0; i < parts; i++) interval(i / parts, (i + 1) / parts, 0)
  return cubicJoined(r, points, knots, t)
}
// Recover the axes from a normalized implicit ellipse and verify its focal distance on the curve.
function ellipseFoci(c, tol) {
  if (!c.isClosed) return null
  const [a, b] = c.domain,
    pts = Array.from({ length: 48 }, (_, i) => c.pointAt(a + ((b - a) * i) / 48)),
    frame = bestPlane(pts),
    scale = Math.max(...pts.map((p) => dist(frame.o, p)))
  if (!scale || pts.some((p) => Math.abs(dot(sub(p, frame.o), frame.n)) > tol)) return null
  const rows = pts.map((p) => {
    const d = mul(sub(p, frame.o), 1 / scale),
      x = dot(d, frame.x),
      y = dot(d, frame.y)
    return [x * x, 2 * x * y, y * y, x, y]
  })
  const col = (i, j) => rows.reduce((s, r) => s + r[i] * r[j], 0),
    M = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => col(i, j)))
  let coefficient
  try {
    coefficient = decompose(M)(rows[0].map((_, i) => [rows.reduce((s, r) => s + r[i], 0)])).flat()
  } catch {
    return null
  }
  const [A, B, C, D, E] = coefficient,
    det = A * C - B * B
  if (!(det > 0)) return null
  const u = (B * E - C * D) / (2 * det),
    v = (B * D - A * E) / (2 * det),
    height = 1 - (D * u + E * v) / 2,
    disc = Math.hypot(A - C, 2 * B),
    s1 = (A + C - disc) / 2,
    s2 = (A + C + disc) / 2
  if (!(height / s1 > 0 && height / s2 > 0)) return null
  const major = scale * Math.sqrt(height / s1),
    minor = scale * Math.sqrt(height / s2),
    phi = Math.atan2(2 * B, A - C) / 2,
    axis = add(mul(frame.x, -Math.sin(phi)), mul(frame.y, Math.cos(phi))),
    O = add(frame.o, mul(add(mul(frame.x, u), mul(frame.y, v)), scale)),
    d = Math.sqrt(Math.max(0, major * major - minor * minor)),
    focus = [sub(O, mul(axis, d)), add(O, mul(axis, d))]
  if (pts.some((p) => Math.abs(dist(p, focus[0]) + dist(p, focus[1]) - 2 * major) > tol * 0.2))
    return null
  return focus
}
export function writeShape(m, id, g, a, copy = false) {
  if (!g?.isValid) throw Error('El nucli ha rebutjat la geometria.')
  if (!copy) m.objects.delete(id)
  const out = m.checkId(m.objects.add(g, a))
  if (!copy && out !== id) throw Error('S’ha perdut la identitat de l’objecte.')
  return out
}
function catenary(m, cmd, [A, B, D, P], t) {
  const n = unitDir(sub(D, A)),
    chord = sub(B, A),
    h = dot(chord, n),
    e = unitDir(sub(chord, mul(n, h))),
    d = dot(chord, e)
  if (cmd !== 'Catenary') {
    let sign = 1, a
    if (cmd === 'CatenaryParameter') {
      if (!(P > 0)) throw Error('El paràmetre de la catenària ha de ser positiu.')
      a = P
    } else if (cmd === 'CatenaryLength') {
      if (!(P > len(chord))) throw Error('La longitud ha de superar la distància entre els extrems.')
      const ratio = Math.sqrt((P - h) * (P + h)) / d
      let low = 0, high = 1
      const sinhc = z => z < 0.001 ? 1 + z*z/6 + z**4/120 : Math.sinh(z) / z
      while (sinhc(high) < ratio) high *= 2
      for (let i = 0; i < 80; i++) {
        const mid = (low + high) / 2
        if (sinhc(mid) < ratio) low = mid
        else high = mid
      }
      a = d / (2 * high)
    } else {
      const apex = dot(sub(P,A),n)
      if (apex > Math.max(0,h)) sign = -1
      const u = -sign * apex, v = sign * (h-apex)
      if (u < 0 || v < 0 || u+v === 0)
        throw Error('El vèrtex ha de quedar a una banda dels dos extrems.')
      // Horizontal distance from the vertex to a support at height y:
      // a*acosh(1+y/a) = 2*a*asinh(sqrt(y/(2*a))).
      const span = t => 2*t*(Math.asinh(Math.sqrt(u/(2*t))) + Math.asinh(Math.sqrt(v/(2*t))))
      let low = 0, high = d
      while (span(high) < d && Number.isFinite(high)) high *= 2
      for (let i = 0; i < 80; i++) {
        const mid = (low+high)/2
        if (span(mid) < d) low = mid
        else high = mid
      }
      a = high
    }
    const z=d/(2*a), halfSpan=a*Math.sinh(z)
    if (!Number.isFinite(halfSpan) || halfSpan <= 0 || !Number.isFinite(a))
      throw Error('La catenària supera el rang de coordenades del document.')
    const offset=z-Math.asinh(sign*h/(2*halfSpan))
    const point = u => {
      if (u === 0) return A
      if (u === 1) return B
      const y=2*a*Math.sinh(u*z)*Math.sinh(u*z-offset)
      return add(A,add(mul(e,u*d),mul(n,sign*y)))
    }
    return adaptiveCurve(m.r,point,t,m.settings.modelAbsoluteTolerance)
  }
  const v = sub(P, A),
    atx = dot(v, e),
    aty = dot(v, n)
  if (
    dist(add(A, add(mul(e, atx), mul(n, aty))), P) > m.settings.modelAbsoluteTolerance ||
    atx <= 0 ||
    atx >= d
  )
    throw Error('El punt de pas ha de caure al pla, entre els extrems.')
  const sign = Math.sign(aty - (h * atx) / d)
  if (!sign) throw Error('Un punt alineat dona una catenària degenerada.')
  const Y = -sign * h,
    goal = -sign * aty
  function y(a, x) {
    const k = d / (2 * a),
      peak = d / 2 - a * Math.asinh(Y / (2 * a * Math.sinh(k)))
    return 2 * a * Math.sinh(x / (2 * a)) * Math.sinh((x / 2 - peak) / a)
  }
  let lo = d / 200,
    hi = d
  while (y(hi, atx) < goal && hi < d * 1e10) hi *= 2
  if (!(y(lo, atx) <= goal && y(hi, atx) >= goal))
    throw Error('La catenària no convergeix per a aquests punts.')
  for (let i = 0; i < 80; i++) {
    const mid = Math.sqrt(lo * hi)
    if (y(mid, atx) < goal) lo = mid
    else hi = mid
  }
  return adaptiveCurve(
    m.r,
    (u) => (u === 1 ? B : u === 0 ? A : add(A, add(mul(e, u * d), mul(n, -sign * y(hi, u * d))))),
    t,
    m.settings.modelAbsoluteTolerance,
  )
}
function conic(m, cmd, [a, b, c], t, options) {
  const r = m.r
  if (cmd === 'Parabola3Pt') {
    const ctrl = sub(mul(b, 2), mul(add(a, c), 0.5))
    if (len(V.cross(sub(b, a), sub(c, a))) < 1e-10) throw Error('Els tres punts són alineats.')
    return t(r.NurbsCurve.create(false, 2, [a, ctrl, c]))
  }
  if (cmd === 'HyperbolaFromFoci') {
    const center=mul(add(a,b),.5)
    b=dot(sub(c,center),sub(b,center))>=0?b:a
    a=center
  }
  if (cmd === 'HyperbolaFromVertex') {
    const axis=unitDir(sub(b,a)), q=sub(c,a), u=dot(q,axis),f=dist(b,a),v=len(sub(q,mul(axis,u)))
    const residual=v*v-4*u*f
    if(u<=0 || residual<=0)throw Error('El punt no defineix una hipèrbola amb aquest vèrtex i focus.')
    const major=u*f*(Math.hypot(u-f,v)+u+f)/residual
    a=sub(a,mul(axis,major))
  }
  if (cmd === 'HyperbolaFromCoefficient') {
    const major=options.a??1,minor=options.b??1,axis=unitDir(sub(b,a)),q=sub(c,a),u=dot(q,axis)
    const y=len(sub(q,mul(axis,u))),x=major*Math.hypot(1,y/minor)
    if(u<=0 || Math.abs(u-x)>m.settings.modelAbsoluteTolerance)
      throw Error('L’extrem ha de quedar sobre la branca indicada pels coeficients A i B.')
    c=add(c,mul(axis,x-u));b=add(a,mul(axis,Math.hypot(major,minor)))
  }
  const axis = unitDir(sub(b, a)),
    x = dot(sub(c, a), axis),
    dy = sub(sub(c, a), mul(axis, x)),
    y = len(dy),
    f = dist(a, b)
  if (x <= 0 || y < 1e-12) throw Error('Tria un punt de branca separat de l’eix.')
  const q = x * x + y * y + f * f,
    A = Math.sqrt((2 * x * x * f * f) / (q + Math.sqrt(q * q - 4 * x * x * f * f))),
    B = Math.sqrt(f * f - A * A)
  if (A <= 0 || B <= 0) throw Error('La hipèrbola és degenerada.')
  const X = x / A,
    w = X,
    mid = add(a, mul(axis, A / X)),
    other = sub(c, mul(dy, 2)),
    C = t(new r.NurbsCurve(3, true, 3, 3)),
    v = t(C.points()),
    k = t(C.knots())
  ;[other, mid, c].forEach((p, i) => {
    const z = i === 1 ? w : 1
    v.set(i, [...mul(p, z), z])
  })
  ;[0, 0, 1, 1].forEach((u, i) => k.set(i, u))
  return C
}
function pyramid(m, cmd, [o, p, h, top], ax, opt, t) {
  if (Math.abs(h) < 1e-9 || (cmd === 'TruncatedPyramid' && !(top > 0)))
    throw Error('Les dimensions de la piràmide són invàlides.')
  const radial = sub(sub(p, o), mul(ax.n, dot(sub(p, o), ax.n))),
    radius = len(radial),
    x = unitDir(radial),
    y = V.cross(ax.n, x),
    N = opt.numsides || 4,
    closed = opt.solid !== 'no',
    base = opt.bothsides === 'yes' ? sub(o, mul(ax.n, h)) : o,
    end = add(o, mul(ax.n, h)),
    ring = (center, size) =>
      Array.from({ length: N }, (_, i) =>
        add(
          center,
          add(
            mul(x, size * Math.cos((2 * Math.PI * i) / N)),
            mul(y, size * Math.sin((2 * Math.PI * i) / N)),
          ),
        ),
      ),
    pts = ring(base, radius),
    r = Array.from({ length: N }, (_, i) => i),
    faces = []
  if (closed) faces.push([[...r].reverse()])
  if (cmd === 'TruncatedPyramid') {
    pts.push(...ring(end, top))
    if (closed) faces.push([r.map((i) => i + N)])
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N
      faces.push([[i, j, j + N, i + N]])
    }
  } else {
    pts.push(end)
    for (let i = 0; i < N; i++) faces.push([[i, (i + 1) % N, N]])
  }
  if (h < 0) for (const f of faces) f[0].reverse()
  return planarBrep(m, { pts, faces }, t)
}
function fitLine(pts) {
  if (pts.length < 2) throw Error('Calen dos punts com a mínim.')
  const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length),
    v = pts.map((p) => sub(p, c)),
    ext = v.reduce((a, b) => (len(b) > len(a) ? b : a)),
    M = Array.from({ length: 3 }, (_, i) => [0, 1, 2].map((j) => v.reduce((s, p) => s + p[i] * p[j], 0)))
  let n = unitDir(ext)
  for (let k = 0; k < 80; k++) n = unitDir(M.map((a) => dot(a, n)))
  const d = v.map((p) => dot(n, p))
  return [add(c, mul(n, Math.min(...d))), add(c, mul(n, Math.max(...d)))]
}
export function executeConstruction(m, cmd, ids, args, ax, opt) {
  return owned((t) => {
    const r = m.r,
      tol = m.settings.modelAbsoluteTolerance
    let g
    if (cmd === 'HandleCurve') {
      const all = args[0]
      if (all.length % 2) throw Error('Cada punt de pas necessita la seva nansa.')
      const cvs = [all[0]],
        kn = [0]
      for (let i = 2; i < all.length; i += 2) {
        if (dist(all[i - 2], all[i]) < 1e-10) throw Error('Separa els punts consecutius.')
        cvs.push(all[i - 1], sub(mul(all[i], 2), all[i + 1]), all[i])
        kn.push(i / 2)
      }
      g = cubicJoined(r, cvs, kn, t)
    } else if (cmd.startsWith('Catenary')) g = catenary(m, cmd, args, t)
    else if (cmd === 'Parabola3Pt' || cmd.startsWith('Hyperbola')) g = conic(m, cmd, args, t, opt)
    else if (cmd === 'Pyramid' || cmd === 'TruncatedPyramid') g = pyramid(m, cmd, args, ax, opt, t)
    else if (cmd === 'BoxDiagonal') {
      const [a, b] = args,
        d = sub(b, a),
        h = dot(d, ax.n)
      if (Math.min(Math.abs(h), Math.abs(dot(d, ax.x)), Math.abs(dot(d, ax.y))) < tol)
        throw Error('La diagonal ha d’estendre’s en els tres eixos.')
      return [m.make('Box', [a, sub(b, mul(ax.n, h)), h], ax)]
    } else if (cmd.startsWith('Spiral')) {
      const flat = cmd === 'SpiralFlat',
        [a, b, p, en] = flat ? [args[0], add(args[0], ax.n), args[1], args[2]] : args,
        z = unitDir(sub(b, a)),
        v = sub(sub(p, a), mul(z, dot(sub(p, a), z))),
        x = unitDir(v),
        y = V.cross(z, x),
        theta = Math.PI * 2 * (opt.turns || 3),
        start = len(v),
        h = flat ? 0 : dist(a, b)
      if (en < 0) throw Error('Cal un radi final positiu o zero.')
      g = adaptiveCurve(
        r,
        (u) => {
          const rr = start + (en - start) * u
          return add(
            a,
            add(mul(z, h * u), add(mul(x, rr * Math.cos(theta * u)), mul(y, rr * Math.sin(theta * u)))),
          )
        },
        t,
        tol,
        Math.ceil(theta / Math.PI),
      )
    } else if (cmd === 'LineThroughPt') {
      const pts = ids.flatMap((id) =>
        m.withObject(id, (g) =>
          g instanceof r.Point
            ? [g.location]
            : g instanceof r.PointCloud
              ? g.getPoints()
              : (() => {
                  throw Error('Selecciona punts o núvols de punts.')
                })(),
        ),
      )
      g = t(new r.LineCurve(...fitLine(pts)))
    } else if (cmd === 'CSec') {
      const n = unitDir(V.cross(sub(args[1], args[0]), ax.n)),
        p = ids.map((id) =>
          m.withObject(id, (c) => {
            if (!(c instanceof r.Curve)) throw Error('Calen corbes guia.')
            const h = planeCurve(c, args[0], n, tol)
            if (h.length !== 1) throw Error('El pla ha de travessar cada guia una vegada.')
            return h[0].p
          }),
        )
      g = interpolation(r, p, {}, t)
    } else if (cmd === 'MarkFoci') {
      const out = []
      for (const id of ids)
        m.withObject(id, (c, a, own) => {
          const cn = own(c.toNurbsCurve?.())
          if (!cn) throw Error('Selecciona una cònica.')
          const z = own(c.tryGetCircle?.(tol))
          if (z) {
            out.push(m.checkId(m.objects.addPoint(z.center, a)))
            return
          }
          const k = m.subdKernel
          let focus = null
          if (k) {
            const nc = t(k.CommonObject.decode(cn.encode())),
              el = nc.tryGetEllipse?.(tol)
            if (el?.[0]) {
              const E = el[1],
                O = E.Plane.Origin,
                X = E.Radius1 >= E.Radius2 ? E.Plane.XAxis : E.Plane.YAxis,
                f = Math.sqrt(Math.abs(E.Radius1 ** 2 - E.Radius2 ** 2))
              focus = [-1, 1].map((s) => [O.X + s * f * X.X, O.Y + s * f * X.Y, O.Z + s * f * X.Z])
            }
          }
          if (!focus) focus = ellipseFoci(cn, tol)
          if (!focus) {
            const cv = own(cn.points())
            if (cn.degree !== 2 || cv.count !== 3)
              throw Error('Cal una el·lipse o una cònica d’un tram quadràtic.')
            const [u0, u1] = cn.domain,
              um = (u0 + u1) / 2,
              P = cn.pointAt(um),
              T = unitDir(cn.tangentAt(um)),
              cur = cn.curvatureAt(um),
              R = 1 / len(cur),
              N = unitDir(cur),
              ends = [cn.pointAtStart, cn.pointAtEnd],
              mid = mul(add(...ends), 0.5),
              p0 = cv.get(0),
              pm = cv.get(1),
              p2 = cv.get(2),
              W = pm[3] / Math.sqrt(p0[3] * p2[3])
            if (Math.abs(dot(sub(mid, P), T)) > tol)
              throw Error('La cònica quadràtica ha d’estar centrada al vèrtex per marcar els focus.')
            if (Math.abs(W - 1) < 1e-7) focus = [add(P, mul(N, R / 2))]
            else if (W > 1) {
              const A = dot(sub(mid, P), N) / (W - 1),
                c = Math.sqrt(A * A + A * R),
                O = sub(P, mul(N, A))
              focus = [add(O, mul(N, c)), sub(O, mul(N, c))]
            } else throw Error('No es poden determinar els focus d’aquesta cònica.')
          }
          for (const p of focus) out.push(m.checkId(m.objects.addPoint(p, a)))
          if (opt.drawaxis === 'yes' && focus.length === 2)
            out.push(m.checkId(m.objects.addLine(...focus, a)))
        })
      return out
    } else {
      const h = args[0]
      return m.withObject(h.id, (c, a, own) => {
        if (!(c instanceof r.Curve)) throw Error('Selecciona una corba.')
        const ends = c.domain
        if (cmd === 'SubCrv') {
          const uv = args
            .slice(1)
            .map((p) => closestCurveLocation(c, p)[1])
            .sort((x, y) => x - y)
          const trimmed = own(c.trim(...uv))
          return [writeShape(m, h.id, trimmed, a, opt.copy === 'yes')]
        }
        const reverse = dist(h.p, c.pointAtStart) < dist(h.p, c.pointAtEnd),
          orig = own(c.duplicate())
        if (reverse) orig.reverse()
        if (cmd === 'EndBulge') {
          const shape = own(orig.toNurbsCurve()),
            v = own(shape.points())
          if (shape.degree < 3 || v.count < 4) throw Error('Cal una corba de grau tres o superior.')
          const i = v.count - 3,
            w = v.get(i)[3]
          v.set(i, [...mul(args[1], w), w])
          if (reverse) shape.reverse()
          return [writeShape(m, h.id, shape, a)]
        }
        const pts = [orig.pointAtEnd, ...args[1]],
          c2 =
            cmd === 'ContinueInterpCrv'
              ? interpolation(r, pts, {}, own)
              : own(r.NurbsCurve.create(false, Math.min(3, pts.length - 1), pts))
        if (c2.degree >= 2) {
          const v = own(c2.points?.()),
            w = v?.get(1)
          if (v && w && cmd === 'ContinueCurve') {
            const p = add(pts[0], mul(V.unit(orig.tangentAt(ends[1])), dist(pts[0], w.slice(0, 3))))
            v.set(1, [...p, 1])
          }
        }
        const compound = own(new r.PolyCurve())
        if (!compound.appendSegment(orig) || !compound.appendSegment(c2))
          throw Error('No s’han pogut unir les extensions.')
        if (reverse) compound.reverse()
        return [writeShape(m, h.id, compound, a)]
      })
    }
    if (!g?.isValid) throw Error('La geometria construïda és invàlida.')
    return [m.checkId(m.objects.add(g, t(m.attr(cmd))))]
  })
}
