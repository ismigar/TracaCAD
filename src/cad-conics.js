import { V } from './math.js'
import { owned } from './model.js'
import { closestCurveLocation } from './graph-curves.js'
const point = (label) => ({ type: 'point', label }),
  num = (label, measure = 'radius') => ({ type: 'number', label, measure }),
  object = (label) => ({ type: 'object', label }),
  either = (label) => ({ type: 'pointOrNumber', label })
const cmd = (label, args = [], min = 0) => [label, 'Corbes', args, min],
  center = point('Centre'),
  a = point('Primer punt'),
  b = point('Segon punt'),
  end = point('Extrem'),
  apex = point('Vèrtex dels tangents'),
  rho = either('Punt de pas o rho entre 0 i 1'),
  picked = point('Punt de contacte sobre la corba'),
  ref = object('Clica la corba de referència'),
  focus = point('Focus'),
  vertex = point('Vèrtex'),
  radius = num('Radi')
export const conicCommands = {
  Conic: cmd('Cònica racional', [a, end, apex, rho]),
  ConicTangent: cmd('Cònica tangent a una corba', [ref, picked, end, apex, rho]),
  ConicPerpendicular: cmd('Cònica perpendicular a una corba', [ref, picked, end, apex, rho]),
  ConicTwoTangents: cmd('Cònica tangent a dues corbes', [ref, picked, ref, picked, rho]),
  Parabola: cmd('Paràbola per focus', [focus, point('Direcció d’obertura'), end]),
  ParabolaVertex: cmd('Paràbola per vèrtex', [vertex, focus, end]),
  Paraboloid: cmd('Paraboloide per focus', [focus, point('Direcció d’obertura'), end]),
  ParaboloidVertex: cmd('Paraboloide per vèrtex', [vertex, focus, end]),
  ArcStartEndRadius: cmd('Arc per extrems i radi', [
    a,
    end,
    either('Radi amb signe o punt al costat de l’arc'),
  ]),
  RectangleRoundedArc: cmd('Rectangle amb arcs arrodonits', [a, b, radius]),
  RectangleRoundedConic: cmd('Rectangle amb cantonades còniques', [
    a,
    b,
    radius,
    either('Rho de les cantonades (Retorn per 0,5)'),
  ]),
  CircleFitPoints: cmd('Cercle ajustat als punts', [], 1),
  SphereFitPoints: cmd('Esfera ajustada als punts', [], 1),
  EllipseFitPoints: cmd('El·lipse ajustada als punts', [], 1),
  PlaneThroughPt: cmd('Pla ajustat als punts', [], 1),
  CircleAroundCurve: cmd('Cercle perpendicular a corba', [ref, picked, radius]),
  EllipseAroundCurve: cmd('El·lipse perpendicular a corba', [
    ref,
    picked,
    point('Extrem del primer semieix'),
    point('Extrem del segon semieix'),
  ]),
  SphereAroundCurve: cmd('Esfera centrada en corba', [ref, picked, radius]),
  EllipsoidAroundCurve: cmd('El·lipsoide centrat en corba', [
    ref,
    picked,
    point('Extrem del primer semieix'),
    point('Extrem del segon semieix'),
    num('Tercer semieix', 'height'),
  ]),
  CircleDeformable: cmd('Cercle NURBS deformable', [center, radius]),
  EllipseDeformable: cmd('El·lipse NURBS deformable', [
    center,
    point('Extrem del primer semieix'),
    point('Extrem del segon semieix'),
  ]),
  EllipsoidDiameter: cmd('El·lipsoide per diàmetre', [
    a,
    b,
    point('Extrem del segon semieix'),
    num('Tercer semieix', 'height'),
  ]),
  EllipsoidCorner: cmd('El·lipsoide pel rectangle contenidor', [a, b, num('Tercer semieix', 'height')]),
  Helix: cmd('Hèlix per eix i radi', [
    a,
    point('Final de l’eix'),
    either('Radi o punt inicial de l’hèlix'),
  ]),
  HelixVertical: cmd('Hèlix vertical', [
    a,
    num('Alçada de l’eix', 'height'),
    either('Radi o punt inicial de l’hèlix'),
  ]),
}
conicCommands.RectangleRoundedConic[2].at(-1).optional = true
export const conicVariants = {
  'conic tangent pause pause tangent': 'ConicTwoTangents',
  'conic tangent': 'ConicTangent',
  'conic perpendicular': 'ConicPerpendicular',
  'parabola vertex': 'ParabolaVertex',
  'paraboloid vertex': 'ParaboloidVertex',
  'arc startpoint pause pause radius': 'ArcStartEndRadius',
  'rectangle rounded pause pause corner=arc pause': 'RectangleRoundedArc',
  'rectangle rounded pause pause corner=conic pause': 'RectangleRoundedConic',
  planethroughpt: 'PlaneThroughPt',
  'helix vertical': 'HelixVertical',
  ...Object.fromEntries(
    ['Circle', 'Sphere', 'Ellipse'].map((s) => [s.toLowerCase() + ' fitpoints', s + 'FitPoints']),
  ),
  ...Object.fromEntries(
    ['Circle', 'Ellipse', 'Sphere', 'Ellipsoid'].map((s) => [
      s.toLowerCase() + ' aroundcurve',
      s + 'AroundCurve',
    ]),
  ),
  'ellipse deformable': 'EllipseDeformable',
  'circle deformable': 'CircleDeformable',
  'ellipsoid diameter': 'EllipsoidDiameter',
  'ellipsoid corner': 'EllipsoidCorner',
}
export function conicOption(cmd, s) {
  if (!Object.hasOwn(conicCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    low = v?.toLowerCase(),
    n = Number(v)
  if (
    cmd.startsWith('Helix') &&
    ['turns', 'pitch'].includes(key) &&
    Number.isFinite(n) &&
    Math.abs(n) > 1e-8 &&
    Math.abs(n) <= 10000
  )
    return { key, value: n }
  if (cmd.startsWith('Helix') && key === 'reverse' && ['yes', 'no'].includes(low))
    return { key, value: low }
  if (cmd.startsWith('Parabol') && ['half', 'markfocus', 'solid'].includes(key) && ['yes', 'no'].includes(low))
    return { key, value: low }
  if (cmd.endsWith('Deformable') && key === 'pointcount' && Number.isInteger(n) && n >= 4 && n <= 256)
    return { key, value: n }
  throw Error('Opció de cònica o hèlix no admesa «' + s + '».')
}
const unit = (p) => {
  if (!p || Math.hypot(...p) < 1e-10) throw Error('Els punts no determinen una direcció.')
  return V.unit(p)
}
const projection = (p, n) => V.sub(p, V.mul(n, V.dot(p, n)))
const mid = (a, b) => V.mul(V.add(a, b), 0.5),
  screenFrame = (n, hint) => {
    n = unit(n)
    const p = projection(hint, n),
      x = unit(Math.hypot(...p) > 1e-7 ? p : projection(Math.abs(n[0]) > 0.8 ? [0, 1, 0] : [1, 0, 0], n))
    return { x, y: V.cross(n, x), n }
  }
const xyz = (o, x, y, u, v) => V.add(o, V.add(V.mul(x, u), V.mul(y, v)))
function q2(r, t, a, b, c, w = 1) {
  if (!(w > 0 && Number.isFinite(w))) throw Error('El pes de la cònica ha de ser positiu.')
  const g = t(new r.NurbsCurve(3, true, 3, 3)),
    cv = t(g.points()),
    kn = t(g.knots())
  ;[a, b, c].forEach((v, i) => {
    const weight = i === 1 ? w : 1
    cv.set(i, [...V.mul(v, weight), weight])
  })
  ;[0, 0, 1, 1].forEach((v, i) => kn.set(i, v))
  return g
}
function conicWeight(a, p, b, rho) {
  if (!Array.isArray(rho)) {
    if (!(rho > 0 && rho < 1)) throw Error('Rho ha d’estar entre 0 i 1.')
    return rho / (1 - rho)
  }
  const u = V.sub(p, a),
    v = V.sub(b, a),
    x = V.sub(rho, a),
    aa = V.dot(u, u),
    ab = V.dot(u, v),
    bb = V.dot(v, v),
    det = aa * bb - ab * ab
  if (det < 1e-16) throw Error('Els tres punts de la cònica estan alineats.')
  const l1 = (V.dot(x, u) * bb - V.dot(x, v) * ab) / det,
    l2 = (V.dot(x, v) * aa - V.dot(x, u) * ab) / det,
    l0 = 1 - l1 - l2
  if (Math.min(l0, l1, l2) <= 0 || V.dist(rho, xyz(a, u, v, l1, l2)) > 1e-5 * Math.max(1, Math.sqrt(bb)))
    throw Error('El punt de pas ha d’estar dins el triangle coplanari de la cònica.')
  return l1 / (2 * Math.sqrt(l0 * l2))
}
export function fitLinear(rows, values) {
  const n = rows[0].length,
    a = Array.from({ length: n }, () => Array(n + 1).fill(0))
  for (let k = 0; k < rows.length; k++)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) a[i][j] += rows[k][i] * rows[k][j]
      a[i][n] += rows[k][i] * values[k]
    }
  for (let i = 0; i < n; i++) {
    let p = i
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j
    if (Math.abs(a[p][i]) < 1e-12) throw Error('Els punts no determinen una solució única.')
    ;[a[i], a[p]] = [a[p], a[i]]
    const d = a[i][i]
    for (let k = i; k <= n; k++) a[i][k] /= d
    for (let j = 0; j < n; j++)
      if (i !== j) {
        const f = a[j][i]
        for (let k = i; k <= n; k++) a[j][k] -= f * a[i][k]
      }
  }
  return a.map((r) => r[n])
}
export function bestPlane(pts) {
  const o = V.mul(
      pts.reduce((a, b) => V.add(a, b), [0, 0, 0]),
      1 / pts.length,
    ),
    d = pts.map((p) => V.sub(p, o)),
    a = Array.from({ length: 3 }, (_, i) =>
      Array.from({ length: 3 }, (_, j) => d.reduce((s, p) => s + p[i] * p[j], 0)),
    ),
    e = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
  for (let it = 0; it < 32; it++) {
    const [p, q] = [
      [0, 1],
      [0, 2],
      [1, 2],
    ].sort(([i, j], [k, l]) => Math.abs(a[k][l]) - Math.abs(a[i][j]))[0]
    if (Math.abs(a[p][q]) < 1e-15 * Math.max(1, ...a.map((r, i) => r[i]))) break
    const phi = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]),
      c = Math.cos(phi),
      s = Math.sin(phi),
      app = a[p][p],
      aqq = a[q][q],
      apq = a[p][q]
    a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq
    a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq
    a[p][q] = a[q][p] = 0
    for (let k = 0; k < 3; k++) {
      if (k !== p && k !== q) {
        const kp = a[k][p],
          kq = a[k][q]
        a[k][p] = a[p][k] = c * kp - s * kq
        a[k][q] = a[q][k] = s * kp + c * kq
      }
      const ep = e[k][p],
        eq = e[k][q]
      e[k][p] = c * ep - s * eq
      e[k][q] = s * ep + c * eq
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j])
  if (a[order[1]][order[1]] < 1e-14 * Math.max(1, a[order[2]][order[2]]))
    throw Error('Els punts són col·lineals.')
  const n = e.map((r) => r[order[0]]),
    x = e.map((r) => r[order[2]]),
    y = V.cross(n, x)
  return { o, x, y, n }
}
function transformed(r, g, t, o, axes, scales) {
  const xf = t(r.Transform.identity())
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) xf['m' + i + j] = [axes.x, axes.y, axes.n][j][i] * scales[j]
    xf['m' + i + '3'] = o[i]
  }
  if (!g.transform(xf) || !g.isValid) throw Error('Transformació de cònica invàlida.')
  return g
}
function ellipsoid(r, t, o, x, y, u, v, w = 0) {
  if (!(u > 0 && v > 0 && (w === 0 || w > 0))) throw Error('Els semieixos han de ser positius.')
  const geom = w
    ? t(r.Brep.createFromSurface(t(t(new r.Sphere([0, 0, 0], 1)).toNurbsSurface())))
    : t(r.NurbsCurve.createFromCircle(t(new r.Circle([0, 0, 0], 1))))
  return transformed(r, geom, t, o, { x, y, n: V.cross(x, y) }, [u, v, w || 1])
}
function curveRef(m, id, p) {
  return m.withObject(id, (g) => {
    if (!(g instanceof m.r.Curve)) throw Error('Cal una corba de referència.')
    const [near, u] = closestCurveLocation(g, p)
    return { p: near.p, v: unit(g.tangentAt(u)) }
  })
}
function intersectRay(a, b, tol) {
  const d = V.sub(b.p, a.p),
    dot = V.dot(a.v, b.v),
    den = 1 - dot * dot
  if (Math.abs(den) < 1e-10) throw Error('Les tangents són paral·leles.')
  const s = (V.dot(d, a.v) - dot * V.dot(d, b.v)) / den,
    k = (dot * V.dot(d, a.v) - V.dot(d, b.v)) / den,
    pa = V.add(a.p, V.mul(a.v, s)),
    pb = V.add(b.p, V.mul(b.v, k))
  if (V.dist(pa, pb) > tol) throw Error('Les tangents no són coplanàries.')
  return mid(pa, pb)
}
function fitShape(m, cmd, ids, t) {
  const r = m.r,
    pts = ids.flatMap((id) =>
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
  const minimum = cmd === 'SphereFitPoints' ? 4 : cmd === 'EllipseFitPoints' ? 5 : 3
  if (pts.length < minimum) throw Error('Calen almenys ' + minimum + ' punts per a aquest ajust.')
  if (pts.length > 25000) throw Error('El conjunt d’ajust supera els 25.000 punts.')
  const pl = bestPlane(pts),
    d = pts.map((p) => V.sub(p, pl.o)),
    scale = Math.max(...d.map((p) => Math.hypot(...p)))
  if (!scale) throw Error('Punts coincidents.')
  if (cmd === 'SphereFitPoints') {
    const rows = d.map((p) => [...V.mul(p, 2 / scale), 1]),
      sol = fitLinear(
        rows,
        d.map((p) => V.dot(p, p) / scale ** 2),
      ),
      c = sol.slice(0, 3),
      rad = Math.sqrt(sol[3] + V.dot(c, c)) * scale
    return t(r.Brep.createFromSphere(t(new r.Sphere(V.add(pl.o, V.mul(c, scale)), rad))))
  }
  const xy = d.map((p) => [V.dot(p, pl.x) / scale, V.dot(p, pl.y) / scale])
  if (cmd === 'PlaneThroughPt') {
    const u = xy.map((p) => p[0] * scale),
      v = xy.map((p) => p[1] * scale),
      a = Math.min(...u),
      b = Math.max(...u),
      c = Math.min(...v),
      f = Math.max(...v)
    const lo = t(new r.LineCurve(xyz(pl.o, pl.x, pl.y, a, c), xyz(pl.o, pl.x, pl.y, b, c))),
      hi = t(new r.LineCurve(xyz(pl.o, pl.x, pl.y, a, f), xyz(pl.o, pl.x, pl.y, b, f)))
    return t(r.NurbsSurface.createRuledSurface(lo, hi))
  }
  if (cmd === 'CircleFitPoints') {
    const [cx, cy, offset] = fitLinear(
        xy.map(([u, v]) => [2 * u, 2 * v, 1]),
        xy.map(([u, v]) => u * u + v * v),
      ),
      rad = Math.sqrt(offset + cx * cx + cy * cy) * scale
    return ellipsoid(r, t, xyz(pl.o, pl.x, pl.y, cx * scale, cy * scale), pl.x, pl.y, rad, rad)
  }
  const [A, B, C, D, E] = fitLinear(
      xy.map(([x, y]) => [x * x, 2 * x * y, y * y, x, y]),
      xy.map(() => 1),
    ),
    det = A * C - B * B
  if (!(det > 0)) throw Error('Les dades no defineixen una el·lipse.')
  const cx = (B * E - C * D) / (2 * det),
    cy = (B * D - A * E) / (2 * det),
    constant = 1 - (D * cx + E * cy) / 2,
    angle = 0.5 * Math.atan2(2 * B, A - C),
    cs = Math.cos(angle),
    sn = Math.sin(angle),
    u = scale * Math.sqrt(constant / (A * cs * cs + 2 * B * cs * sn + C * sn * sn)),
    v = scale * Math.sqrt(constant / (A * sn * sn - 2 * B * cs * sn + C * cs * cs)),
    x = V.add(V.mul(pl.x, cs), V.mul(pl.y, sn))
  return ellipsoid(r, t, xyz(pl.o, pl.x, pl.y, cx * scale, cy * scale), x, V.cross(pl.n, x), u, v)
}
function arc3(r, t, a, b, c) {
  return t(t(r.Arc.createFromPoints(a, b, c)).toNurbsCurve())
}
function roundedRect(r, t, [a, b, rad, rho = 0.5], ax, conic) {
  const d = V.sub(b, a),
    sx = V.dot(d, ax.x),
    sy = V.dot(d, ax.y)
  if (!(rad > 0 && 2 * rad <= Math.min(Math.abs(sx), Math.abs(sy))))
    throw Error('El radi supera la meitat d’un costat del rectangle.')
  const u = V.mul(ax.x, Math.sign(sx)),
    v = V.mul(ax.y, Math.sign(sy)),
    w = Math.abs(sx),
    h = Math.abs(sy),
    corners = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].map(([x, y]) => xyz(a, u, v, x, y)),
    pcs = t(new r.PolyCurve()),
    incoming = [],
    outgoing = []
  for (let i = 0; i < 4; i++) {
    const p = corners[i]
    incoming.push(V.add(p, V.mul(unit(V.sub(corners[(i + 3) % 4], p)), rad)))
    outgoing.push(V.add(p, V.mul(unit(V.sub(corners[(i + 1) % 4], p)), rad)))
  }
  // A picked point defines one corner's weight, shared by all four.
  let weight = Math.SQRT1_2
  if (conic) {
    if (Array.isArray(rho)) {
      let found = false
      for (let i = 0; i < 4 && !found; i++) {
        try { weight=conicWeight(incoming[i],corners[i],outgoing[i],rho);found=true } catch {}
      }
      if (!found) throw Error('El punt de pas ha d’estar dins d’una cantonada.')
    } else weight = conicWeight(incoming[0], corners[0], outgoing[0], rho)
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    if (V.dist(outgoing[i], incoming[j]) > 1e-10)
      pcs.appendSegment(t(new r.LineCurve(outgoing[i], incoming[j])))
    pcs.appendSegment(
      q2(
        r,
        t,
        incoming[j],
        corners[j],
        outgoing[j],
        weight,
      ),
    )
  }
  return pcs
}
function parabolaData(cmd, [a, b, e]) {
  const n = unit(V.sub(b, a)),
    isVertex = cmd.endsWith('Vertex')
  let F, vert, f
  if (isVertex) {
    F = b
    vert = a
    f = V.dist(a, b)
  } else {
    F = a
    const dx = V.sub(e, F)
    f = (Math.hypot(...dx) - V.dot(dx, n)) / 2
    if (!(f > 1e-9)) throw Error('El punt final no pot estar sobre l’eix d’obertura.')
    vert = V.sub(F, V.mul(n, f))
  }
  const y = projection(V.sub(e, vert), n),
    len = Math.hypot(...y),
    x = unit(y),
    height = (len * len) / (4 * f),
    P = xyz(vert, x, n, len, height),
    M = xyz(vert, x, n, -len, height)
  return { F, vert, n, x, len, height, P, M }
}
function helixFrame([a, b, c], axes, vertical, opts) {
  const axis = vertical ? V.mul(axes.n, b) : V.sub(b, a),
    h = Math.hypot(...axis),
    z = unit(axis),
    flat = Array.isArray(c) ? projection(V.sub(c, a), z) : null,
    rad = flat ? Math.hypot(...flat) : c
  if (!(rad > 0)) throw Error('Cal un radi positiu.')
  const { x, y } = screenFrame(z, flat || axes.x),
    turns = opts.pitch ? h / opts.pitch : (opts.turns ?? 3),
    angle = 2 * Math.PI * turns * (opts.reverse === 'yes' ? -1 : 1)
  return {a,h,z,rad,x,y,angle}
}
export function previewHelix(args,axes,vertical,opts={}){
  const {a,h,z,rad,x,y,angle}=helixFrame(args,axes,vertical,opts)
  const count=Math.max(64,Math.min(4096,Math.ceil(Math.abs(angle)*8)))
  return Array.from({length:count+1},(_,i)=>{
    const s=i/count
    return V.add(xyz(a,x,y,rad*Math.cos(angle*s),rad*Math.sin(angle*s)),V.mul(z,h*s))
  })
}
function helix(r,t,args,axes,vertical,opts,tol){
  const {a,h,z,rad,x,y,angle}=helixFrame(args,axes,vertical,opts),
    segments = Math.max(
      1,
      Math.ceil(
        Math.abs(angle) / Math.min(Math.PI / 2, (Math.max(1e-10, tol / (rad * 4)) * 384) ** 0.25),
      ),
    )
  if (segments > 8000) throw Error('L’hèlix supera els 8.000 trams a la tolerància actual.')
  const position = (s) =>
      V.add(xyz(a, x, y, rad * Math.cos(angle * s), rad * Math.sin(angle * s)), V.mul(z, h * s)),
    derivative = (s) =>
      V.add(
        V.add(V.mul(x, -rad * angle * Math.sin(angle * s)), V.mul(y, rad * angle * Math.cos(angle * s))),
        V.mul(z, h),
      ),
    cvs = []
  for (let i = 0; i < segments; i++) {
    const l = i / segments,
      u = (i + 1) / segments,
      h3 = (u - l) / 3
    if (!i) cvs.push(position(l))
    cvs.push(
      V.add(position(l), V.mul(derivative(l), h3)),
      V.sub(position(u), V.mul(derivative(u), h3)),
      position(u),
    )
  }
  const g = t(new r.NurbsCurve(3, false, 4, cvs.length)),
    cv = t(g.points()),
    kn = t(g.knots())
  cvs.forEach((p, i) => cv.set(i, [...p, 1]))
  for (let i = 0; i <= segments; i++) for (let k = 0; k < 3; k++) kn.set(3 * i + k, i / segments)
  return g
}
export function executeConic(m, cmd, ids, args, ax, opts = {}) {
  const r = m.r
  return owned((t) => {
    let g,
      extra = []
    const [a, b, c, d, e] = args
    if (cmd.endsWith('FitPoints') || cmd === 'PlaneThroughPt') {
      m.editable(ids)
      g = fitShape(m, cmd, ids, t)
    } else if (cmd.startsWith('Conic')) {
      let start = a,
        stop = b,
        p = c,
        weight = d
      if (cmd === 'ConicTwoTangents') {
        const l = curveRef(m, a, b),
          h = curveRef(m, c, d)
        start = l.p
        stop = h.p
        p = intersectRay(l, h, m.settings.modelAbsoluteTolerance)
        weight = e
      } else if (cmd !== 'Conic') {
        const l = curveRef(m, a, b)
        start = l.p
        stop = c
        let dir = l.v
        if (cmd === 'ConicPerpendicular') dir = unit(V.cross(ax.n, dir))
        p = V.add(start, V.mul(dir, V.dot(V.sub(d, start), dir)))
        weight = e
      }
      if (Math.hypot(...V.cross(V.sub(p, start), V.sub(stop, start))) < 1e-10)
        throw Error('Els punts de la cònica estan alineats.')
      g = q2(r, t, start, p, stop, conicWeight(start, p, stop, weight))
    } else if (cmd.startsWith('Parabol')) {
      const data = parabolaData(cmd, args),
        { vert, n, x, len, height, P, M, F } = data
      let curve
      if (cmd.startsWith('Paraboloid') || opts.half === 'yes')
        curve = q2(r, t, vert, V.add(vert, V.mul(x, len / 2)), P)
      else curve = q2(r, t, M, V.sub(vert, V.mul(n, height)), P)
      if (cmd.startsWith('Paraboloid')) {
        const rev = t(r.RevSurface.create(curve, t(new r.Line(vert, V.add(vert, n))), 0, Math.PI * 2))
        g = t(r.Brep.createFromRevSurface(rev, false, opts.solid === 'yes'))
      } else g = curve
      if (opts.markfocus === 'yes') extra = [m.make('Point', [F])]
    } else if (cmd === 'ArcStartEndRadius') {
      const center = mid(a, b),
        line = unit(V.sub(b, a)),
        normal = unit(V.cross(ax.n, line)),
        half = V.dist(a, b) / 2
      let rad = c,
        sign = 1
      if (Array.isArray(c)) {
        const sag = V.dot(V.sub(c, center), normal)
        sign = Math.sign(sag)
        rad = (sag * sag + half * half) / (2 * Math.abs(sag))
      } else {
        sign = Math.sign(rad)
        rad = Math.abs(rad)
      }
      if (!(rad >= half && sign)) throw Error('El radi no pot ser menor que la meitat de la corda.')
      const sag = (half * half) / (rad + Math.sqrt(rad * rad - half * half))
      g = arc3(r, t, a, V.add(center, V.mul(normal, sign * sag)), b)
    } else if (cmd.startsWith('RectangleRounded')) g = roundedRect(r, t, args, ax, cmd.endsWith('Conic'))
    else if (cmd.startsWith('Helix'))
      g = helix(r, t, args, ax, cmd === 'HelixVertical', opts, m.settings.modelAbsoluteTolerance)
    else if (cmd.endsWith('AroundCurve')) {
      const ref = curveRef(m, a, b),
        pl = screenFrame(ref.v, ax.x),
        o = ref.p
      if (cmd === 'CircleAroundCurve' || cmd === 'SphereAroundCurve')
        g = ellipsoid(r, t, o, pl.x, pl.y, c, c, cmd === 'SphereAroundCurve' ? c : 0)
      else {
        const x = unit(projection(V.sub(c, o), pl.n)),
          y = V.cross(pl.n, x)
        g = ellipsoid(
          r,
          t,
          o,
          x,
          y,
          Math.hypot(...projection(V.sub(c, o), pl.n)),
          Math.abs(V.dot(V.sub(d, o), y)),
          cmd === 'EllipsoidAroundCurve' ? Math.abs(e) : 0,
        )
      }
    } else if (cmd.endsWith('Deformable')) {
      const n = opts.pointcount ?? 12,
        circle = cmd === 'CircleDeformable',
        x = circle ? ax.x : unit(projection(V.sub(b, a), ax.n)),
        y = V.cross(ax.n, x),
        u = circle ? b : Math.hypot(...projection(V.sub(b, a), ax.n)),
        v = circle ? b : Math.abs(V.dot(V.sub(c, a), y)),
        factor = 3 / (2 + Math.cos((2 * Math.PI) / n))
      if (!(u > 0 && v > 0)) throw Error('Els semieixos han de ser positius.')
      g = t(
        r.NurbsCurve.create(
          true,
          3,
          Array.from({ length: n }, (_, i) =>
            xyz(
              a,
              x,
              y,
              u * factor * Math.cos((2 * Math.PI * i) / n),
              v * factor * Math.sin((2 * Math.PI * i) / n),
            ),
          ),
        ),
      )
    } else {
      const o = mid(a, b),
        byCorners = cmd === 'EllipsoidCorner',
        x = byCorners ? ax.x : unit(projection(V.sub(b, a), ax.n)),
        y = V.cross(ax.n, x),
        u = byCorners ? Math.abs(V.dot(V.sub(b, a), x)) / 2 : V.dist(o, b),
        v = byCorners ? Math.abs(V.dot(V.sub(b, a), y)) / 2 : Math.abs(V.dot(V.sub(c, o), y))
      g = ellipsoid(r, t, o, x, y, u, v, Math.abs(byCorners ? c : d))
    }
    if (!g?.isValid) throw Error('El nucli no ha pogut validar la geometria resultant.')
    return [m.checkId(m.objects.add(g, t(m.attr(conicCommands[cmd][0])))), ...extra]
  })
}
