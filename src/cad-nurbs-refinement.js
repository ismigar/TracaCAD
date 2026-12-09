import { V } from './math.js'
import { closestCurveLocation, curveLengthMap } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'

const point = (label) => ({ type: 'point', label }),
  scalar = (label) => ({ type: 'number', measure: 'factor', label }),
  choose = { type: 'confirm', label: 'Opcions o Retorn', optional: true },
  pick = point('Punt pròxim al nus o al segment'),
  cmd = (label, args = []) => [label, 'Corbes i superfícies', args, 1]
export const refinementCommands = {
  InsertKnot: cmd('Insereix un nus sense canviar la forma', [pick]),
  RemoveKnot: cmd('Elimina el nus interior més proper', [pick]),
  RemoveMultiKnot: cmd('Redueix les multiplicitats dels nusos interiors'),
  MakeUniform: cmd('Uniformitza els nusos'),
  MakeUniformUV: cmd('Uniformitza els nusos de la superfície', [choose]),
  MakePeriodic: cmd('Fa periòdica una corba o superfície tancada'),
  ChangeDegree: cmd('Canvia el grau de la corba o de la superfície', [scalar('Grau entre 1 i 11')]),
  CrvSeam: cmd('Canvia la costura d’una corba tancada', [point('Nova costura')]),
  CloseCrv: cmd('Tanca les corbes obertes', [choose]),
  SubCrvShorten: cmd('Retalla la corba entre dos extrems', [
    point('Nou inici'),
    { type: 'point-number', label: 'Nou final o longitud' },
  ]),
  SubCrvShortenCopy: cmd('Copia un tram de corba', [
    point('Nou inici'),
    { type: 'point-number', label: 'Nou final o longitud' },
  ]),
  DeleteSubCrv: cmd('Elimina un segment de policorba', [pick]),
  ExtractSubCrv: cmd('Extreu un segment de policorba', [pick]),
  ConvertToLines: cmd('Aproxima la corba amb una polilínia', [choose]),
  ConvertToArcs: cmd('Aproxima la corba amb arcs i rectes', [choose]),
}
export const refinementVariants = {
  'convert pause output=lines deleteinput=yes': 'ConvertToLines',
  'convert pause output=arcs': 'ConvertToArcs',
  'subcrv mode=shorten': 'SubCrvShorten',
  'subcrv copy=yes mode=shorten': 'SubCrvShortenCopy',
}
export function refinementOption(cmd, token) {
  if (!Object.hasOwn(refinementCommands, cmd) || !token.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    numeric = Number(v)
  if (
    ['InsertKnot', 'RemoveKnot', 'MakeUniformUV', 'ChangeDegree'].includes(cmd) &&
    key === 'direction' &&
    ['u', 'v', 'both'].includes(value)
  )
    return { key, value }
  if (
    ['ConvertToLines', 'ConvertToArcs', 'CloseCrv'].includes(cmd) &&
    key === 'tolerance' &&
    Number.isFinite(numeric) &&
    numeric >= (cmd === 'CloseCrv' ? 0 : 1e-12)
  )
    return { key, value: numeric }
  if (
    (cmd === 'CloseCrv' && key === 'closewidegapswithline' && ['yes', 'no'].includes(value)) ||
    (cmd === 'ExtractSubCrv' && ['copy', 'join'].includes(key) && ['yes', 'no'].includes(value)) ||
    (cmd.startsWith('ConvertTo') && key === 'deleteinput' && ['yes', 'no'].includes(value))
  )
    return { key, value }
  throw Error('Opció de refinament NURBS invàlida.')
}
const index = (points, target) =>
  points.reduce((best, x, i) => (Math.abs(target - x) < Math.abs(target - points[best]) ? i : best), 0)
function curveKnots(r, t, degree, vector, points, rational) {
  const c = t(new r.NurbsCurve(3, rational, degree + 1, points.length)),
    cv = t(c.points()),
    kn = t(c.knots())
  points.forEach((p, i) => cv.set(i, p))
  vector.forEach((s, i) => kn.set(i, s))
  if (!c.isValid) throw Error('No s’ha pogut validar la corba NURBS.')
  return c
}
function reducedKnots(c, t, which) {
  const all = t(c.knots()).toList(),
    cv = t(c.points()),
    p = c.degree,
    [lo, hi] = c.domain,
    N = cv.count - 1,
    old = Array.from({ length: cv.count }, (_, i) => cv.get(i))
  if (N <= p || which <= lo || which >= hi)
    throw Error('El nus ha de ser interior i hi ha d’haver prou controls.')
  const shorter = [...all]
  shorter.splice(shorter.indexOf(which), 1)
  const full = [shorter[0], ...shorter, shorter.at(-1)],
    span = full.findLastIndex((k) => k <= which),
    mult = full.filter((k) => k === which).length
  // Invert homogeneous Boehm insertion. Its squared residual yields a tridiagonal system.
  const diag = new Float64Array(N),
    off = new Float64Array(N),
    rhs = Array.from({ length: N }, () => [0, 0, 0, 0])
  for (let i = 0; i < old.length; i++) {
    let row
    if (i <= span - p) row = [[i, 1]]
    else if (i >= span - mult + 1) row = [[i - 1, 1]]
    else {
      const alpha = (which - full[i]) / (full[i + p] - full[i])
      row = [
        [i - 1, 1 - alpha],
        [i, alpha],
      ]
    }
    for (const [j, w] of row) {
      diag[j] += w * w
      for (let k = 0; k < 4; k++) rhs[j][k] += w * old[i][k]
    }
    if (row.length === 2) off[row[0][0]] += row[0][1] * row[1][1]
  }
  // Keep both endpoints fixed. Interior knot removal may change the shape when the knot is necessary.
  for (const j of [0, N - 1]) {
    const near = j === 0 ? 1 : N - 2,
      k = Math.min(j, near)
    for (let d = 0; d < 4; d++) rhs[near][d] -= off[k] * old[j === 0 ? 0 : old.length - 1][d]
    off[k] = 0
    diag[j] = 1
    rhs[j] = [...old[j === 0 ? 0 : old.length - 1]]
  }
  for (let j = 1; j < N; j++) {
    const f = off[j - 1] / diag[j - 1]
    diag[j] -= f * off[j - 1]
    for (let k = 0; k < 4; k++) rhs[j][k] -= f * rhs[j - 1][k]
  }
  for (let j = N - 1; j >= 0; j--) {
    if (!(diag[j] > 1e-12)) throw Error('El sistema de reducció dels controls és singular.')
    for (let k = 0; k < 4; k++)
      rhs[j][k] = (rhs[j][k] - (j + 1 < N ? off[j] * rhs[j + 1][k] : 0)) / diag[j]
  }
  if (rhs.some((p) => !p.every(Number.isFinite) || p[3] < 1e-10))
    throw Error('La reducció produiria un pes NURBS invàlid.')
  return { vector: shorter, points: rhs }
}
function lowerDegree(r, c, degree, t) {
  if (c.isPeriodic) throw Error('La reducció de grau requereix una corba oberta o amb costura pinçada.')
  const cv = t(c.points()),
    P = Array.from({ length: cv.count }, (_, i) => cv.get(i)),
    kn = t(c.knots()).toList(),
    [lo, hi] = c.domain,
    mid = kn.filter((k) => k > lo && k < hi),
    spans = [lo, ...new Set(mid), hi],
    shorter = [...Array(degree).fill(lo)]
  for (const val of new Set(mid)) {
    const mult = mid.filter((k) => k === val).length
    shorter.push(...Array(Math.max(1, mult - (c.degree - degree))).fill(val))
  }
  shorter.push(...Array(degree).fill(hi))
  const count = shorter.length - degree + 1,
    n = count - 2
  if (count > 192) throw Error('La reducció de grau admet fins a 192 controls per direcció.')
  if (!n) return curveKnots(r, t, degree, shorter, [P[0], P.at(-1)], c.isRational)
  const full = [shorter[0], ...shorter, shorter.at(-1)],
    xyz = curveKnots(
      r,
      t,
      c.degree,
      kn,
      P.map((v) => [v[0], v[1], v[2], 1]),
      false,
    ),
    weights = curveKnots(
      r,
      t,
      c.degree,
      kn,
      P.map((v) => [v[3], 0, 0, 1]),
      false,
    )
  const A = Array.from({ length: n }, () => new Float64Array(n)),
    b = Array.from({ length: n }, () => [0, 0, 0, 0]),
    steps = Math.max(c.degree + degree + 3, 12)
  for (let k = 0; k < spans.length - 1; k++)
    for (let sample = 0; sample < steps; sample++) {
      const u = spans[k] + ((spans[k + 1] - spans[k]) * (sample + 0.5)) / steps,
        span = full.findLastIndex((x) => x <= u),
        basis = Array(degree + 1).fill(0),
        left = [],
        right = []
      basis[0] = 1
      for (let j = 1; j <= degree; j++) {
        left[j] = u - full[span + 1 - j]
        right[j] = full[span + j] - u
        let saved = 0
        for (let a = 0; a < j; a++) {
          const den = right[a + 1] + left[j - a],
            q = den ? basis[a] / den : 0
          basis[a] = saved + right[a + 1] * q
          saved = left[j - a] * q
        }
        basis[j] = saved
      }
      const data = [...xyz.pointAt(u), weights.pointAt(u)[0]],
        parts = [],
        w = (spans[k + 1] - spans[k]) / steps
      for (let j = 0; j <= degree; j++) {
        const index = span - degree + j,
          q = basis[j]
        if (index === 0 || index === count - 1) {
          const p = index === 0 ? P[0] : P.at(-1)
          for (let z = 0; z < 4; z++) data[z] -= q * p[z]
        } else parts.push([index - 1, q])
      }
      for (const [i, v] of parts) {
        for (const [j, q] of parts) A[i][j] += v * q * w
        for (let z = 0; z < 4; z++) b[i][z] += v * data[z] * w
      }
    }
  for (let i = 0; i < n; i++) {
    if (Math.abs(A[i][i]) < 1e-15 * (hi - lo))
      throw Error('La reducció de grau no té una solució estable.')
    for (let j = i + 1; j < n; j++) {
      const q = A[j][i] / A[i][i]
      if (!q) continue
      for (let k = i + 1; k < n; k++) A[j][k] -= q * A[i][k]
      for (let z = 0; z < 4; z++) b[j][z] -= q * b[i][z]
    }
  }
  for (let i = n - 1; i >= 0; i--)
    for (let z = 0; z < 4; z++) {
      for (let j = i + 1; j < n; j++) b[i][z] -= A[i][j] * b[j][z]
      b[i][z] /= A[i][i]
    }
  if (b.some((p) => !p.every(Number.isFinite) || p[3] <= 1e-10))
    throw Error('La reducció de grau produiria un pes NURBS invàlid.')
  return curveKnots(r, t, degree, shorter, [P[0], ...b, P.at(-1)], c.isRational)
}
function changeKnots(r, src, cmd, param, t) {
  let c = t(src.toNurbsCurve()),
    kn = t(c.knots())
  const [lo, hi] = c.domain
  if (cmd === 'ChangeDegree') {
    if (param < c.degree) return lowerDegree(r, c, param, t)
    if (param > c.degree && !c.increaseDegree(param)) throw Error('No s’ha pogut elevar el grau.')
    return c
  }
  if (cmd === 'InsertKnot') {
    if (param <= lo || param >= hi || !kn.insertKnot(param, 1))
      throw Error('No s’ha pogut inserir un nus interior.')
    return c
  }
  if (cmd === 'MakePeriodic') {
    if (c.isPeriodic) return c
    if (!c.isClosed) throw Error('Cal una corba o direcció tancada.')
    const d = c.degree
    if (d < 2) throw Error('Cal un grau 2 o superior per fer-la periòdica.')
    const verts = t(c.points()),
      all = Array.from({ length: verts.count }, (_, i) => verts.get(i))
    const pt = (p) => (c.isRational && p[3] ? [p[0] / p[3], p[1] / p[3], p[2] / p[3]] : p.slice(0, 3))
    const distinct =
      all.length > 1 && V.dist(pt(all[0]), pt(all.at(-1))) <= 1e-6 ? all.slice(0, -1) : all
    if (distinct.length < Math.max(3, d))
      throw Error('Calen prou punts de control per construir una geometria periòdica.')
    const wrapped = [...distinct, ...distinct.slice(0, d)],
      knots = Array.from({ length: distinct.length + 2 * d - 1 }, (_, i) => i - (d - 1))
    const out = curveKnots(r, t, d, knots, wrapped, c.isRational)
    if (!out.isValid || !out.isPeriodic) throw Error('No s’ha pogut fer periòdica la geometria.')
    return out
  }
  if (cmd === 'MakeUniform' || cmd === 'MakeUniformUV') {
    const periodic = c.isPeriodic,
      spacing = (hi - lo) / Math.max(1, t(c.points()).count - c.degree)
    if (!(periodic ? kn.createPeriodicKnots(spacing) : kn.createUniformKnots(spacing)))
      throw Error('No s’han pogut uniformitzar els nusos.')
    c.domain = [lo, hi]
    return c
  }
  if (c.isPeriodic) throw Error('La reducció de nusos requereix una corba oberta o una costura pinçada.')
  const interior = kn.toList().filter((k) => k > lo && k < hi)
  if (cmd === 'RemoveKnot' && !interior.length) throw Error('No hi ha nusos interiors.')
  const remove =
    cmd === 'RemoveKnot'
      ? [interior[index(interior, param)]]
      : interior.filter((k, i) => i && interior[i - 1] === k)
  for (const which of remove) {
    const q = reducedKnots(c, t, which)
    c = curveKnots(r, t, c.degree, q.vector, q.points, c.isRational)
  }
  return c
}
function surfaceRows(r, s, d, cmd, param, t) {
  const verts = t(s.points()),
    count = [verts.countU, verts.countV],
    order = [s.orderU, s.orderV],
    knots = [t(s.knotsU()).toList(), t(s.knotsV()).toList()],
    out = []
  for (let j = 0; j < count[1 - d]; j++) {
    const v = Array.from({ length: count[d] }, (_, i) => (d ? verts.get(j, i) : verts.get(i, j))),
      c = curveKnots(r, t, order[d] - 1, knots[d], v, s.isRational)
    out.push(changeKnots(r, c, cmd, param, t))
  }
  count[d] = t(out[0].points()).count
  order[d] = out[0].order
  knots[d] = t(out[0].knots()).toList()
  const surf = t(r.NurbsSurface.create(3, s.isRational, ...order, ...count)),
    cv = t(surf.points())
  for (let k = 0; k < 2; k++) {
    const v = k ? t(surf.knotsV()) : t(surf.knotsU())
    knots[k].forEach((x, i) => v.set(i, x))
  }
  out.forEach((c, j) => {
    const v = t(c.points())
    for (let i = 0; i < count[d]; i++) cv.set(d ? j : i, d ? i : j, v.get(i))
  })
  return surf
}
function trimPortion(r, g, from, to, t) {
  const [lo, hi] = g.domain
  let a = closestCurveLocation(g, from)[1],
    b
  if (Array.isArray(to)) b = closestCurveLocation(g, to)[1]
  else {
    if (!(Math.abs(to) > 0)) throw Error('La longitud ha de ser positiva o negativa.')
    const tail = to > 0 ? g.trim(a, hi) : g.trim(lo, a)
    const piece = t(tail)
    if (!piece) throw Error('L’extrem cau fora de la corba.')
    const map = curveLengthMap(piece)
    if (Math.abs(to) > map.total + 1e-8)
      throw Error('La longitud supera la part disponible de la corba.')
    b = map.parameter(to > 0 ? to : map.total + to)
  }
  if (Math.abs(a - b) < 1e-11 * (hi - lo)) throw Error('Els extrems coincideixen.')
  const reverse = a > b,
    curve = t(g.trim(Math.min(a, b), Math.max(a, b)))
  if (!curve?.isValid) throw Error('Interval de retall invàlid.')
  if (reverse) curve.reverse()
  return curve
}
function approximated(r, g, asArcs, tol, t) {
  const map = curveLengthMap(g),
    pc = t(new r.PolyCurve()),
    linePoints = [],
    limit = 32768
  function fit(a, b, depth) {
    const s = g.pointAt(a),
      e = g.pointAt(b),
      mid = (a + b) / 2,
      q = g.pointAt(mid),
      d = V.sub(e, s),
      d2 = V.dot(d, d)
    let arc = null
    if (asArcs && Math.hypot(...V.cross(V.sub(q, s), d)) > 1e-12 * Math.max(1, d2)) {
      const raw = t(r.Arc.createFromPoints(s, q, e))
      if (raw?.isValid) arc = t(raw.toNurbsCurve())
    }
    const check = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].some((f) => {
      const p = g.pointAt(a + (b - a) * f)
      if (arc) return closestCurveLocation(arc, p)[2] > tol * 0.7
      const f0 = d2 ? Math.max(0, Math.min(1, V.dot(V.sub(p, s), d) / d2)) : 0
      return V.dist(p, V.add(s, V.mul(d, f0))) > tol * 0.7
    })
    if (check) {
      if (depth >= 18) throw Error('No es pot assolir la tolerància sol·licitada.')
      fit(a, mid, depth + 1)
      fit(mid, b, depth + 1)
      return
    }
    if (pc.segmentCount + linePoints.length >= limit)
      throw Error('El resultat supera el límit de segments.')
    if (asArcs) {
      const seg = arc || t(new r.LineCurve(s, e))
      if (!pc.appendSegment(seg)) throw Error('No es poden unir els segments aproximats.')
    } else {
      if (!linePoints.length) linePoints.push(s)
      linePoints.push(e)
    }
  }
  for (let i = 0; i < map.breaks.length - 1; i++) fit(map.breaks[i], map.breaks[i + 1], 0)
  return asArcs ? pc : t(new r.PolylineCurve(linePoints))
}
function segmentRuns(r, g, p, copy, del, join, t) {
  let segments
  if (g instanceof r.PolyCurve)
    segments = Array.from({ length: g.segmentCount }, (_, i) => t(t(g.segmentCurve(i)).duplicate()))
  else {
    const v = t(g.tryGetPolyline())
    if (!v) throw Error('Selecciona una policorba o una polilínia.')
    segments = Array.from({ length: v.count - 1 }, (_, i) => t(new r.LineCurve(v.get(i), v.get(i + 1))))
  }
  if (segments.length < 2) throw Error('Calen dos o més segments.')
  const dist = segments.map((c) => closestCurveLocation(c, p)[2]),
    j = dist.indexOf(Math.min(...dist)),
    runs = g.isClosed
      ? [[...segments.slice(j + 1), ...segments.slice(0, j)]]
      : [segments.slice(0, j), segments.slice(j + 1)],
    remaining = []
  for (const run of runs) {
    if (!run.length) continue
    if (!join) remaining.push(...run)
    else if (run.length === 1) remaining.push(run[0])
    else {
      const poly = t(new r.PolyCurve())
      for (const c of run)
        if (!poly.appendSegment(c)) throw Error('No s’han pogut unir els segments restants.')
      remaining.push(poly)
    }
  }
  return { source: copy ? [] : remaining, extracted: del ? [] : [segments[j]] }
}
export function executeRefinement(m, cmd, ids, args, opt = {}) {
  m.editable(ids)
  const out = [],
    r = m.r
  for (const id of ids)
    m.withObject(id, (g, attr, t) => {
      const add = (shape) => {
          if (!shape?.isValid) throw Error('La geometria resultant és invàlida.')
          return m.checkId(m.objects.add(shape, attr))
        },
        keep = (shape) => {
          m.objects.delete(id)
          const rid = add(shape)
          if (rid !== id) throw Error('No s’ha conservat la identitat de l’objecte.')
          return rid
        }
      if (cmd === 'ChangeDegree' && (!Number.isInteger(args[0]) || args[0] < 1 || args[0] > 11))
        throw Error('Cal un grau entre 1 i 11.')
      if (g instanceof r.Curve) {
        let result,
          copy = false
        if (['InsertKnot', 'RemoveKnot', 'RemoveMultiKnot', 'MakeUniform', 'MakePeriodic'].includes(cmd)) {
          const c = t(g.toNurbsCurve())
          result = changeKnots(r, c, cmd, args[0] && closestCurveLocation(c, args[0])[1], t)
        } else if (cmd === 'ChangeDegree') {
          result = changeKnots(r, g, cmd, args[0], t)
        } else if (cmd === 'CloseCrv') {
          if (g.isClosed) {
            out.push(id)
            return
          }
          result = t(g.duplicate())
          const tol = opt.tolerance ?? m.settings.modelAbsoluteTolerance
          if (tol === 0 || V.dist(g.pointAtStart, g.pointAtEnd) <= tol) {
            result = t(g.toNurbsCurve())
            if (!result.setEndPoint(g.pointAtStart) || !result.isClosed)
              throw Error('No s’ha pogut tancar movent els extrems.')
          } else if (opt.closewidegapswithline !== 'no') {
            const close = t(new r.LineCurve(g.pointAtEnd, g.pointAtStart))
            result = t(new r.PolyCurve())
            if (!result.appendSegment(g) || !result.appendSegment(close) || !result.isClosed)
              throw Error('No s’ha pogut afegir el segment de tancament.')
          } else {
            out.push(id)
            return
          }
        } else if (cmd === 'CrvSeam') {
          if (!g.isClosed) throw Error('Selecciona una corba tancada.')
          result = t(g.duplicate())
          if (!result.changeClosedCurveSeam(closestCurveLocation(g, args[0])[1]))
            throw Error('No s’ha pogut moure la costura.')
        } else if (cmd.startsWith('SubCrvShorten')) {
          result = trimPortion(r, g, ...args, t)
          copy = cmd.endsWith('Copy')
        } else if (['DeleteSubCrv', 'ExtractSubCrv'].includes(cmd)) {
          const copy = opt.copy === 'yes' && cmd === 'ExtractSubCrv',
            parts = segmentRuns(r, g, args[0], copy, cmd === 'DeleteSubCrv', opt.join !== 'no', t)
          if (!copy) {
            const [first, ...rest] = parts.source
            out.push(keep(first), ...rest.map(add))
          }
          out.push(...parts.extracted.map(add))
          return
        } else if (cmd === 'ConvertToArcs' || cmd === 'ConvertToLines') {
          result = approximated(
            r,
            g,
            cmd === 'ConvertToArcs',
            opt.tolerance ?? m.settings.modelAbsoluteTolerance,
            t,
          )
          copy = opt.deleteinput === 'no'
        } else throw Error('Aquest mode requereix una superfície.')
        out.push(copy ? add(result) : keep(result))
        return
      }
      if (
        ![
          'InsertKnot',
          'RemoveKnot',
          'RemoveMultiKnot',
          'MakeUniform',
          'MakeUniformUV',
          'MakePeriodic',
          'ChangeDegree',
        ].includes(cmd)
      )
        throw Error('Selecciona una corba.')
      let s
      if (g instanceof r.Brep) {
        if (!g.isSurface || t(g.faces()).count !== 1)
          throw Error('Selecciona una superfície simple i sense retalls.')
        s = t(t(t(g.faces()).get(0)).toNurbsSurface())
      } else if (g instanceof r.Surface) s = t(g.toNurbsSurface())
      else throw Error('Selecciona una corba o una superfície NURBS.')
      const q = Array.isArray(args[0]) ? nearestSurface(s, args[0]) : {},
        dirs =
          cmd === 'MakePeriodic'
            ? (opt.direction === 'v' ? [1] : opt.direction === 'u' ? [0] : [0, 1]).filter((d) =>
                s.isClosed(d),
              )
            : opt.direction === 'v'
              ? [1]
              : opt.direction === 'u'
                ? [0]
                : ['InsertKnot', 'RemoveKnot', 'MakeUniformUV'].includes(cmd) && !opt.direction
                  ? [0]
                  : [0, 1]
      if (cmd === 'MakePeriodic' && !dirs.length)
        throw Error('La superfície ha de ser tancada almenys en una direcció.')
      for (const d of dirs)
        s = surfaceRows(r, s, d, cmd, cmd === 'ChangeDegree' ? args[0] : d ? q.v : q.u, t)
      out.push(keep(s))
    })
  return out
}
