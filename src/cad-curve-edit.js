import { V } from './math.js'
import { owned } from './model.js'
import { curveLengthMap, closestCurveLocation } from './graph-curves.js'

export function curveControlFrame(curve, index, planeNormal) {
  const parameter=curve.grevilleParameter(index)
  const x=V.unit(curve.tangentAt(parameter)), curvature=curve.curvatureAt(parameter)
  const reference=Math.abs(V.dot(planeNormal,x))>1-1e-10 ? (Math.abs(x[0])<.9 ? [1,0,0] : [0,1,0]) : planeNormal
  const n=Math.hypot(...curvature)>1e-9 ? V.unit(curvature) : V.unit(V.cross(reference,x))
  const y=V.unit(V.cross(n,x))
  if (!Math.hypot(...y)) throw Error('No es determina el marc UVN de la corba.')
  return {x,y,n}
}

export function surfaceControlFrame(surface, control) {
  const {u,v}=nearestSurface(surface,control)
  const [valid,frame]=surface.frameAt(u,v)
  if (!valid) throw Error('No es determina el marc UVN de la superfície.')
  return {x:frame.xAxis,y:frame.yAxis,n:frame.zAxis}
}

const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  finish = { type: 'pointOrNumber', label: 'Extrem de la línia o longitud' }
const cmd = (label, args = [], min = 1) => [label, 'Corbes', args, min]
export const curveEditCommands = {
  InterpCrv: cmd('Corba interpolada', [], 0),
  InterpolatedLine: cmd('Línia cúbica deformable', [p('Primer punt'), p('Segon punt')], 0),
  CurveThroughPt: cmd('Corba interpolada per objectes puntuals', [], 2),
  PolylineThroughPoints: cmd('Polilínia per objectes puntuals', [], 2),
  CurveThroughPolyline: cmd('Interpola vèrtexs de polilínia'),
  ControlCurveThroughPolyline: cmd('Corba amb controls als vèrtexs de polilínia'),
  Divide: cmd('Divideix corbes per nombre de segments', [
    n('Nombre de segments de la mateixa longitud'),
  ]),
  DivideLength: cmd('Divideix corbes per longitud', [n('Longitud de cada segment')]),
  ExtractPt: cmd('Extreu els punts de control i vèrtexs'),
  ToNurbsCrv: cmd('Converteix a corba NURBS'),
  MarkNormalLine: cmd('Línia normal a una corba o superfície', [
    p('Origen sobre la corba o superfície'),
    finish,
  ]),
  MarkNormalLineBoth: cmd('Línia normal a tots dos costats', [
    p('Origen sobre la corba o superfície'),
    finish,
  ]),
  LinePerpFrom: cmd('Perpendicular des d’una corba', [
    p('Posició aproximada del peu de la perpendicular'),
    p('Extrem de la línia'),
  ]),
  LineTangentFrom: cmd('Tangent des d’una corba plana', [
    p('Posició aproximada del punt de tangència'),
    p('Extrem de la línia'),
  ]),
}
export const curve14Variants = {
  'interpcrv degree=3 pause pause enter': 'InterpolatedLine',
  'curvethroughpt pause degree=1 curvetype=interpolated': 'PolylineThroughPoints',
  'curvethroughpolyline pause curvetype=interpolated': 'CurveThroughPolyline',
  'curvethroughpolyline pause curvetype=controlpoint': 'ControlCurveThroughPolyline',
  'divide pause length': 'DivideLength',
  'line normal': 'MarkNormalLine',
  'line normal pause pause bothsides': 'MarkNormalLineBoth',
  'line perpendicular': 'LinePerpFrom',
  'line tangent': 'LineTangentFrom',
}
export function curveOption(cmd, raw) {
  const m = /^_?(knots|markends|groupoutput|degree|curvetype)=_?(\w+)$/i.exec(raw)
  if (!m) return
  const key = m[1].toLowerCase(),
    value = m[2].toLowerCase()
  if (['Divide', 'DivideLength'].includes(cmd) && key === 'markends' && ['yes', 'no'].includes(value))
    return { key, value }
  if (
    ['InterpCrv', 'CurveThroughPt', 'CurveThroughPolyline', 'ControlCurveThroughPolyline'].includes(cmd)
  ) {
    if (key === 'knots' && ['uniform', 'chord', 'sqrtchrd'].includes(value)) return { key, value }
    if (key === 'degree' && ['1', '3'].includes(value)) return { key, value }
    if (cmd !== 'InterpCrv' && key === 'curvetype' && ['interpolated', 'controlpoint'].includes(value))
      return { key, value }
  }
  return null
}
function unit(d) {
  if (Math.hypot(...d) < 1e-12) throw Error('La direcció queda indeterminada.')
  return V.unit(d)
}
function distinct(points) {
  const seen = new Set()
  return points.filter((p, i) => {
    const k = p.join(',')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}
export function interpolation(r, points, options, t) {
  if (points.length < 2) throw Error('Calen almenys dos punts diferents.')
  if (options.degree === '1') return t(new r.PolylineCurve(points))
  const n = points.length - 1,
    h = [],
    knots = [0],
    M = Array.from({ length: n + 1 }, () => [0, 0, 0]),
    upper = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    const dist = V.dist(points[i], points[i + 1])
    if (dist < 1e-12) throw Error('Hi ha punts consecutius coincidents.')
    h.push(options.knots === 'chord' ? dist : options.knots === 'sqrtchrd' ? Math.sqrt(dist) : 1)
    knots.push(knots[i] + h[i])
  }
  // A clamped piecewise cubic Hermite representation with continuous first and second derivatives.
  // Solve the tridiagonal natural-spline system, then store exact Bezier controls in one NURBS.
  for (let i = 1; i < n; i++) {
    const a = h[i - 1],
      b = 2 * (h[i - 1] + h[i]),
      c = h[i],
      den = b - a * upper[i - 1]
    const rhs = V.mul(
      V.sub(
        V.mul(V.sub(points[i + 1], points[i]), 1 / c),
        V.mul(V.sub(points[i], points[i - 1]), 1 / a),
      ),
      6,
    )
    upper[i] = c / den
    M[i] = V.mul(V.sub(rhs, V.mul(M[i - 1], a)), 1 / den)
  }
  for (let i = n - 1; i > 0; i--) M[i] = V.sub(M[i], V.mul(M[i + 1], upper[i]))
  const curve = t(new r.NurbsCurve(3, false, 4, n * 3 + 1)),
    cv = t(curve.points()),
    kv = t(curve.knots())
  let ki = 0
  for (let i = 0; i <= n; i++) for (let j = 0; j < 3; j++) kv.set(ki++, knots[i])
  const set = (j, q) => cv.set(j, [...q, 1])
  set(0, points[0])
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[i + 1],
      s = h[i],
      delta = V.mul(V.sub(b, a), 1 / s)
    const da = V.sub(delta, V.mul(V.add(V.mul(M[i], 2), M[i + 1]), s / 6)),
      db = V.add(delta, V.mul(V.add(M[i], V.mul(M[i + 1], 2)), s / 6))
    set(i * 3 + 1, V.add(a, V.mul(da, s / 3)))
    set(i * 3 + 2, V.sub(b, V.mul(db, s / 3)))
    set(i * 3 + 3, b)
  }
  if (!curve.isValid) throw Error('Els punts no formen una interpolació vàlida.')
  return curve
}
function controls(r, g, t) {
  if (g instanceof r.Point) return [g.location]
  if (g instanceof r.PointCloud) return g.getPoints()
  if (g instanceof r.Mesh) return t(g.vertices()).toPoint3dArray()
  if (g instanceof r.PolyCurve)
    return Array.from({ length: g.segmentCount }, (_, i) => controls(r, t(g.segmentCurve(i)), t)).flat()
  if (g instanceof r.Curve) {
    const cv = t(t(g.toNurbsCurve()).points())
    return Array.from({ length: cv.count }, (_, i) => {
      const [x, y, z, w] = cv.get(i)
      return [x / w, y / w, z / w]
    })
  }
  if (g instanceof r.Brep) {
    const fs = t(g.faces())
    return Array.from({ length: fs.count }, (_, i) =>
      controls(r, t(t(fs.get(i)).duplicateSurface()), t),
    ).flat()
  }
  if (g instanceof r.Extrusion) return controls(r, t(g.toBrep(true)), t)
  if (g instanceof r.Surface) {
    const cv = t(t(g.toNurbsSurface()).points()),
      out = []
    for (let i = 0; i < cv.countU; i++) for (let j = 0; j < cv.countV; j++) out.push(cv.getPoint(i, j))
    return out
  }
  if (g instanceof r.SubD)
    return t(t(r.Mesh.createFromSubDControlNet(g, false)).vertices()).toPoint3dArray()
  throw Error('Aquest tipus d’objecte no exposa punts de control.')
}
export function nearestSurface(s, p) {
  const du = s.domain(0),
    dv = s.domain(1),
    sample = (u, v) => {
      const x = s.pointAt(u, v)
      return { u, v, p: x, d: V.dist(x, p) }
    }
  let best = sample(du[0], dv[0])
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      const q = sample(du[0] + ((du[1] - du[0]) * i) / 12, dv[0] + ((dv[1] - dv[0]) * j) / 12)
      if (q.d < best.d) best = q
    }
  let stepU = (du[1] - du[0]) / 12,
    stepV = (dv[1] - dv[0]) / 12
  for (let k = 0; k < 90 && Math.max(stepU / (du[1] - du[0]), stepV / (dv[1] - dv[0])) > 1e-12; k++) {
    const old = best
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1]) {
        const q = sample(
          Math.max(du[0], Math.min(du[1], old.u + i * stepU)),
          Math.max(dv[0], Math.min(dv[1], old.v + j * stepV)),
        )
        if (q.d < best.d) best = q
      }
    if (best === old) {
      stepU /= 2
      stepV /= 2
    }
  }
  return best
}
function tangentContact(c, p, pick, tol) {
  if (!c.isPlanar(tol)) throw Error('La tangent des d’un punt requereix una corba plana.')
  const [min, max] = c.domain,
    normalAt = (t) => {
      const d = c.derivativeAt(t, 2)
      return V.cross(d[1], d[2])
    }
  let normal
  for (let i = 0; i <= 16; i++) {
    const n = normalAt(min + ((max - min) * i) / 16)
    if (Math.hypot(...n) > 1e-11) {
      normal = unit(n)
      break
    }
  }
  if (!normal) {
    const q = closestCurveLocation(c, pick)
    if (
      V.dist(q[0].p, p) < tol ||
      Math.hypot(...V.cross(unit(c.tangentAt(q[1])), V.sub(p, q[0].p))) > tol
    )
      throw Error('El punt no està sobre la tangent de la recta.')
    return q[0].p
  }
  if (Math.abs(V.dot(V.sub(p, c.pointAtStart), normal)) > tol)
    throw Error('El punt final ha d’estar en el pla de la corba.')
  const residual = (t) => V.dot(V.cross(c.tangentAt(t), V.sub(p, c.pointAt(t))), normal)
  const seeds = [],
    pieces = Math.min(8192, Math.max(128, (Number(c.spanCount) || 1) * 32))
  let a = min,
    fa = residual(a)
  for (let i = 1; i <= pieces; i++) {
    const b = min + ((max - min) * i) / pieces,
      fb = residual(b)
    if (Math.abs(fa) < tol * 0.1) seeds.push(a)
    if (fa * fb < 0) {
      let lo = a,
        hi = b,
        f = fa
      for (let j = 0; j < 48; j++) {
        const mid = (lo + hi) / 2,
          r = residual(mid)
        if (r * f > 0) lo = mid
        else hi = mid
      }
      seeds.push((lo + hi) / 2)
    }
    a = b
    fa = fb
  }
  if (Math.abs(fa) < tol * 0.1) seeds.push(max)
  const choices = seeds.map((t) => c.pointAt(t)).filter((q) => V.dist(q, p) > tol)
  if (!choices.length) throw Error('No s’ha trobat una tangent que passi pel punt final.')
  return choices.reduce((best, q) => (V.dist(q, pick) < V.dist(best, pick) ? q : best))
}
export function executeCurveEdit(m, cmd, ids, args, axes, options = {}) {
  if (curveEditCommands[cmd][3]) m.editable(ids)
  const r = m.r
  const store = (g, t) => m.checkId(m.objects.add(g, t(m.attr(curveEditCommands[cmd][0]))))
  if (['InterpCrv', 'InterpolatedLine', 'CurveThroughPt', 'PolylineThroughPoints'].includes(cmd)) {
    const points =
      ids.length && cmd.includes('Through')
        ? distinct(
            ids.map((id) =>
              m.withObject(id, (g) => {
                if (!(g instanceof r.Point))
                  throw Error('Selecciona objectes de punt en l’ordre desitjat.')
                return g.location
              }),
            ),
          )
        : args
    return owned((t) => [
      store(
        options.curvetype === 'controlpoint'
          ? t(
              r.NurbsCurve.create(
                false,
                Math.min(Number(options.degree || 3), points.length - 1),
                points,
              ),
            )
          : interpolation(
              r,
              points,
              { ...options, degree: cmd === 'PolylineThroughPoints' ? '1' : options.degree },
              t,
            ),
        t,
      ),
    ])
  }
  const out = []
  for (const id of ids)
    m.withObject(id, (g, attr, t) => {
      if (cmd === 'ExtractPt') {
        for (const p of distinct(controls(r, g, t))) out.push(m.make('Point', [p], axes))
        return
      }
      if (cmd.startsWith('MarkNormalLine')) {
        let a, dir
        if (g instanceof r.Curve) {
          const [pt, u] = closestCurveLocation(g, args[0])
          a = pt.p
          const dv = g.derivativeAt(u, 2),
            tangent = unit(dv[1])
          dir = unit(V.sub(dv[2], V.mul(tangent, V.dot(dv[2], tangent))))
        } else {
          let surf = g
          if (g instanceof r.Brep || g instanceof r.Extrusion) {
            const fs = t((g instanceof r.Extrusion ? t(g.toBrep(true)) : g).faces())
            if (fs.count !== 1)
              throw Error('Extreu la cara de la polisuperfície abans de calcular-ne la normal.')
            surf = t(fs.get(0))
          }
          if (!(surf instanceof r.Surface)) throw Error('Selecciona una corba o una superfície.')
          const q = nearestSurface(surf, args[0])
          a = q.p
          dir = unit(surf.normalAt(q.u, q.v))
        }
        const length = Array.isArray(args[1]) ? V.dot(V.sub(args[1], a), dir) : args[1]
        if (Math.abs(length) < 1e-10) throw Error('Longitud nul·la.')
        out.push(
          m.make(
            'Line',
            [cmd.endsWith('Both') ? V.sub(a, V.mul(dir, length)) : a, V.add(a, V.mul(dir, length))],
            axes,
          ),
        )
        return
      }
      if (!(g instanceof r.Curve)) throw Error('Selecciona corbes.')
      if (cmd === 'LinePerpFrom' || cmd === 'LineTangentFrom') {
        const [hint, end] = args,
          tol = Math.max(1e-9, m.settings.modelAbsoluteTolerance * 1e-4),
          a =
            cmd === 'LineTangentFrom'
              ? tangentContact(g, end, hint, tol)
              : closestCurveLocation(g, end)[0].p
        if (cmd === 'LinePerpFrom') {
          const u = closestCurveLocation(g, a)[1]
          if (Math.abs(V.dot(unit(g.tangentAt(u)), V.sub(end, a))) > tol)
            throw Error('No hi ha un contacte perpendicular interior a la corba.')
        }
        if (V.dist(a, end) <= tol) throw Error('El punt final coincideix amb el contacte.')
        out.push(m.make('Line', [a, end], axes))
        return
      }
      if (cmd === 'CurveThroughPolyline' || cmd === 'ControlCurveThroughPolyline') {
        const poly = t(g.tryGetPolyline())
        if (!poly) throw Error('Selecciona polilínies.')
        const points = Array.from({ length: poly.count }, (_, i) => poly.get(i)),
          control = options.curvetype
            ? options.curvetype === 'controlpoint'
            : cmd === 'ControlCurveThroughPolyline'
        out.push(
          store(
            control
              ? t(
                  r.NurbsCurve.create(
                    false,
                    Math.min(Number(options.degree || 3), points.length - 1),
                    points,
                  ),
                )
              : interpolation(r, points, options, t),
            t,
          ),
        )
        return
      }
      if (cmd === 'ToNurbsCrv') {
        if (g instanceof r.NurbsCurve) {
          out.push(id)
          return
        }
        const c = t(g.toNurbsCurve())
        if (!c?.isValid) throw Error('No s’ha pogut convertir la corba.')
        m.objects.delete(id)
        out.push(m.checkId(m.objects.addCurve(c, attr)))
        return
      }
      const length = curveLengthMap(g),
        step = cmd === 'Divide' ? length.total / args[0] : args[0]
      if (
        !(step > 0) ||
        !Number.isFinite(step) ||
        (cmd === 'Divide' && (!Number.isSafeInteger(args[0]) || args[0] < 1))
      )
        throw Error('La divisió necessita una longitud positiva o un enter positiu.')
      if (length.total / step > 10000)
        throw Error('Una corba admet fins a 10.000 divisions per operació.')
      const ends = options.markends !== 'no'
      if (ends || g.isClosed) out.push(m.make('Point', [g.pointAtStart], axes))
      for (let i = 1; i * step < length.total - 1e-9 * Math.max(1, length.total); i++)
        out.push(m.make('Point', [g.pointAt(length.parameter(i * step))], axes))
      if (ends && !g.isClosed) out.push(m.make('Point', [g.pointAtEnd], axes))
    })
  return out
}
