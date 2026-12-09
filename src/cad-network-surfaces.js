import { V } from './math.js'
import { owned } from './model.js'
const count = (label) => ({ type: 'number', measure: 'factor', label }),
  n = [count('Nombre de files'), count('Nombre de columnes')]
export const network15 = {
  SrfPtGrid: ['Superfície interpolada per punts', 'Superfícies', n],
  SrfControlPtGrid: ['Superfície per una graella de controls', 'Superfícies', n],
  EdgeSrf: ['Superfície a partir de dues, tres o quatre vores', 'Superfícies', [], 2],
}
export const isPointGrid = (cmd) => cmd === 'SrfPtGrid' || cmd === 'SrfControlPtGrid'
export function gridOption(cmd, s) {
  if (!isPointGrid(cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    i = Number(v)
  if (['degree', 'degreeu', 'degreev'].includes(key) && Number.isInteger(i) && i >= 1 && i <= 11)
    return { key, value: i }
  if (['closed', 'closedu', 'closedv', 'keeppoints'].includes(key) && ['yes', 'no'].includes(value))
    return { key, value }
  throw Error('Opció de graella invàlida.')
}
export function axisDefinition(r, N, requested, periodic, interpolate, t) {
  const degree = Math.min(requested, N - 1)
  if (periodic && N < 3) throw Error('Calen tres punts diferents per tancar una fila o columna.')
  const controls = N + (periodic ? degree : 0),
    c = t(new r.NurbsCurve(3, false, degree + 1, controls)),
    cv = t(c.points()),
    k = t(c.knots())
  for (let i = 0; i < controls; i++) cv.set(i, [0, 0, 0, 1])
  if (!(periodic ? k.createPeriodicKnots(1) : k.createUniformKnots(1)))
    throw Error('No s’ha pogut crear el vector de nusos.')
  const [a, b] = c.domain,
    params = Array.from({ length: N }, (_, i) =>
      periodic ? a + ((b - a) * (i + (degree % 2 === 0 ? 0.5 : 0))) / N : a + ((b - a) * i) / (N - 1),
    ),
    matrix = Array.from({ length: N }, () => new Float64Array(N))
  if (interpolate)
    for (let j = 0; j < N; j++) {
      for (let p = j; p < controls; p += N) cv.set(p, [1, 0, 0, 1])
      for (let i = 0; i < N; i++) matrix[i][j] = c.pointAt(params[i])[0]
      for (let p = j; p < controls; p += N) cv.set(p, [0, 0, 0, 1])
    }
  return { degree, controls, knots: k.toList(), matrix, params }
}
export function decompose(A) {
  const N = A.length,
    swaps = []
  for (let k = 0; k < N; k++) {
    let i = k
    for (let j = k + 1; j < N; j++) if (Math.abs(A[j][k]) > Math.abs(A[i][k])) i = j
    if (Math.abs(A[i][k]) < 1e-11) throw Error('La matriu d’interpolació és singular.')
    swaps.push(i)
    ;[A[k], A[i]] = [A[i], A[k]]
    for (let j = k + 1; j < N; j++) {
      const f = A[j][k] / A[k][k]
      A[j][k] = f
      for (let x = k + 1; x < N; x++) A[j][x] -= f * A[k][x]
    }
  }
  return (values) => {
    const b = values.map((v) => [...v])
    for (let k = 0; k < N; k++) {
      const j = swaps[k]
      ;[b[k], b[j]] = [b[j], b[k]]
    }
    for (let k = 0; k < N; k++)
      for (let j = 0; j < k; j++) for (let x = 0; x < b[k].length; x++) b[k][x] -= A[k][j] * b[j][x]
    for (let k = N - 1; k >= 0; k--) {
      for (let j = k + 1; j < N; j++) for (let x = 0; x < b[k].length; x++) b[k][x] -= A[k][j] * b[j][x]
      for (let x = 0; x < b[k].length; x++) b[k][x] /= A[k][k]
    }
    return b
  }
}
export function gridSurface(r, nu, nv, pts, options, interp, t) {
  if (![nu, nv].every((n) => Number.isSafeInteger(n) && n >= 2 && n <= 64) || pts.length !== nu * nv)
    throw Error('Cal una graella completa d’entre 2 i 64 punts per costat.')
  const U = axisDefinition(r, nu, options.degreeu ?? 3, options.closedu === 'yes', interp, t),
    Vv = axisDefinition(r, nv, options.degreev ?? 3, options.closedv === 'yes', interp, t),
    P = Array.from({ length: nu }, (_, i) => pts.slice(i * nv, (i + 1) * nv))
  let controls = P
  if (interp) {
    const collU = decompose(U.matrix),
      collV = decompose(Vv.matrix),
      rows = P.map(collV),
      cols = Array.from({ length: nv }, (_, j) => collU(rows.map((row) => row[j])))
    controls = Array.from({ length: nu }, (_, i) => cols.map((col) => col[i]))
  }
  const s = t(r.NurbsSurface.create(3, false, U.degree + 1, Vv.degree + 1, U.controls, Vv.controls)),
    cv = t(s.points()),
    k = [t(s.knotsU()), t(s.knotsV())]
  for (const [j, def] of [U, Vv].entries()) def.knots.forEach((v, i) => k[j].set(i, v))
  for (let i = 0; i < U.controls; i++)
    for (let j = 0; j < Vv.controls; j++) cv.set(i, j, [...controls[i % nu][j % nv], 1])
  if (!s.isValid) throw Error('La graella no determina una superfície NURBS vàlida.')
  return s
}
function endpoints(c) {
  return [c.pointAtStart, c.pointAtEnd]
}
function directed(c, reverse) {
  if (reverse && !c.reverse()) throw Error('No s’ha pogut orientar una vora.')
  return c
}
function match(c1, c2, t) {
  for (const c of [c1, c2]) {
    c.domain = [0, 1]
    const cv = t(c.points())
    if (c.isRational && !cv.changeEndWeights(1, 1))
      throw Error('No s’han pogut normalitzar els pesos dels extrems.')
    c.domain = [0, 1]
  }
  const d = Math.max(c1.degree, c2.degree)
  for (const c of [c1, c2])
    if (c.degree !== d && !c.increaseDegree(d)) throw Error('No s’han igualat els graus de les vores.')
  const [a, b] = [c1, c2].map((c) => t(c.knots())),
    all = [...new Set([...a.toList(), ...b.toList()])]
      .filter((x) => x > 0 && x < 1)
      .sort((a, b) => a - b)
  for (const v of all) {
    const multiplicity = (k) => k.toList().filter((x) => Math.abs(x - v) < 1e-11).length,
      target = Math.max(multiplicity(a), multiplicity(b))
    for (const k of [a, b])
      if (multiplicity(k) < target && !k.insertKnot(v, target))
        throw Error('Les vores oposades tenen nusos incompatibles.')
  }
  const ca = t(c1.points()),
    cb = t(c2.points())
  if (ca.count !== cb.count) throw Error('Les estructures de les vores oposades no coincideixen.')
  return {
    degree: d,
    knots: a.toList(),
    nodes: Array.from({ length: ca.count }, (_, i) => c1.grevilleParameter(i)),
    a: Array.from({ length: ca.count }, (_, i) => ca.get(i)),
    b: Array.from({ length: cb.count }, (_, i) => cb.get(i)),
  }
}
function matchApex(c, apex, t) {
  c.domain = [0, 1]
  const cv = t(c.points())
  if (c.isRational && !cv.changeEndWeights(1, 1)) throw Error('Pes de la vora incompatible.')
  c.domain = [0, 1]
  return {
    degree: c.degree,
    knots: t(c.knots()).toList(),
    nodes: Array.from({ length: cv.count }, (_, i) => c.grevilleParameter(i)),
    a: Array.from({ length: cv.count }, (_, i) => cv.get(i)),
    b: Array.from({ length: cv.count }, () => [...apex, 1]),
  }
}
function boundary(r, curves, tol, t) {
  if (curves.length < 2 || curves.length > 4) throw Error('Tria dues, tres o quatre corbes de vora.')
  const [first, ...others] = curves
  if (curves.length === 2) {
    const [c1, c2] = curves,
      [p, q] = endpoints(c1),
      [a, b] = endpoints(c2)
    if (V.dist(p, b) + V.dist(q, a) < V.dist(p, a) + V.dist(q, b)) c2.reverse()
    const s = t(r.NurbsSurface.createRuledSurface(c1, c2))
    if (!s?.isValid) throw Error('No s’han pogut unir les dues vores.')
    return s
  }
  if (curves.some((c) => c.isClosed))
    throw Error('Les vores d’una xarxa de tres o quatre costats han de ser obertes.')
  const [a, b] = endpoints(first),
    arms = (p) =>
      others
        .flatMap((c, i) =>
          endpoints(c)
            .map((q, j) => ({ i, c, rev: j === 1, d: V.dist(p, q) }))
            .filter((v) => v.d <= tol),
        )
        .sort((a, b) => a.d - b.d)
  let result
  for (const l of arms(a))
    for (const rr of arms(b)) {
      if (l.i === rr.i) continue
      const c = endpoints(l.c)[Number(!l.rev)],
        d = endpoints(rr.c)[Number(!rr.rev)],
        top = others.find((_, i) => i !== l.i && i !== rr.i)
      let side,
        rev = false
      if (top) {
        const [x, y] = endpoints(top),
          same = Math.max(V.dist(c, x), V.dist(d, y)),
          opposite = Math.max(V.dist(d, x), V.dist(c, y))
        if (Math.min(same, opposite) > tol) continue
        side = top
        rev = opposite < same
      } else if (V.dist(c, d) > tol) side = t(new r.LineCurve(c, d))
      result = { l, rr, side, rev, apex: c }
      break
    }
  if (!result)
    throw Error(
      'Les vores no es troben dins la tolerància. En una cadena oberta de tres vores, tria la central primer.',
    )
  const { l, rr, side, rev, apex } = result,
    left = directed(l.c, l.rev),
    right = directed(rr.c, rr.rev),
    U = side ? match(first, directed(side, rev), t) : matchApex(first, apex, t),
    W = match(left, right, t),
    s = t(r.NurbsSurface.create(3, true, U.degree + 1, W.degree + 1, U.nodes.length, W.nodes.length)),
    K = [t(s.knotsU()), t(s.knotsV())],
    cv = t(s.points())
  U.knots.forEach((v, i) => K[0].set(i, v))
  W.knots.forEach((v, i) => K[1].set(i, v))
  // The Coons patch is assembled in homogeneous coordinates. Affine parameter functions have
  // the Greville abscissae as controls in any spline basis, including nonuniform elevated bases.
  for (let i = 0; i < U.nodes.length; i++)
    for (let j = 0; j < W.nodes.length; j++) {
      const u = U.nodes[i],
        v = W.nodes[j],
        q = Array.from(
          { length: 4 },
          (_, k) =>
            (1 - v) * U.a[i][k] +
            v * U.b[i][k] +
            (1 - u) * W.a[j][k] +
            u * W.b[j][k] -
            (1 - u) * (1 - v) * U.a[0][k] -
            u * (1 - v) * U.a.at(-1)[k] -
            (1 - u) * v * U.b[0][k] -
            u * v * U.b.at(-1)[k],
        )
      if (q[3] < 1e-9) throw Error('La xarxa crea un pes projectiu no positiu.')
      cv.set(i, j, q)
    }
  if (!s.isValid) throw Error('Les vores no determinen una superfície vàlida.')
  return s
}
export function executeSurface15(m, cmd, ids, args, opts = {}) {
  return owned((t) => {
    const r = m.r,
      attr = t(m.attr(network15[cmd][0])),
      out = []
    let s
    if (cmd === 'EdgeSrf') {
      m.editable(ids)
      const curves = ids.map((id) => {
        const o = t(m.objects.findId(id)),
          g = t(o.geometry())
        if (!(g instanceof r.Curve)) throw Error('Selecciona corbes de vora.')
        return t(g.toNurbsCurve())
      })
      s = boundary(r, curves, m.settings.modelAbsoluteTolerance, t)
    } else {
      const [nu, nv, ...p] = args
      s = gridSurface(r, nu, nv, p, opts, cmd === 'SrfPtGrid', t)
      if (opts.keeppoints === 'yes') for (const q of p) out.push(m.checkId(m.objects.addPoint(q, attr)))
    }
    return [m.checkId(m.objects.addSurface(s, attr)), ...out]
  })
}

// Rhino’s grid commands grow their point prompts after the two counts have been entered.
export function pointGridMacro(words, raw, convert, view) {
  const name =
    words[0] === 'srfptgrid' ? 'SrfPtGrid' : words[0] === 'srfcontrolptgrid' ? 'SrfControlPtGrid' : null
  if (!name) return null
  const args = [name],
    counts = []
  let supplied = 0
  for (let i = 1; i < words.length; i++) {
    const word = words[i]
    if (word === 'pause') {
      if (i === words.length - 1) break
      throw Error(
        'Una pausa dins la llista de punts necessita completar la graella de manera interactiva.',
      )
    }
    if (word === 'keeppoints') {
      args.push('KeepPoints=Yes')
      continue
    }
    if (word === 'closed' && counts.length < 2) {
      args.push('Closed=Yes')
      continue
    }
    if (word === 'degree' && counts.length < 2 && /^\d+$/.test(words[i + 1] || '')) {
      const next = 'Degree=' + words[++i]
      gridOption(name, next)
      args.push(next)
      continue
    }
    const opt = gridOption(name, word)
    if (opt) {
      args.push(opt.key + '=' + opt.value)
      continue
    }
    if (counts.length < 2) {
      const n = Number(word)
      if (!Number.isSafeInteger(n) || n < 2 || n > 64)
        throw Error('Nombre de files o columnes fora de rang.')
      counts.push(n)
      args.push(String(n))
      continue
    }
    const point = convert(raw[i], view, true)
    if (!point || (point.startsWith('@') && !supplied) || ++supplied > counts[0] * counts[1])
      throw Error('Coordenada de graella incompatible.')
    args.push(point)
  }
  return [args.join(' ')]
}
