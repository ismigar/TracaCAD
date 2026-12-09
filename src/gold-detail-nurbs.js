import { V } from './math.js'

function setControl(s, net, i, p, w) {
  const cv = [p[0] * w, p[1] * w, p[2] * w, w]
  if (s.curve) net.set(i, cv)
  else net.set(Math.floor(i / s.nv), i % s.nv, cv)
}
function copyStrings(from, to) {
  for (const [key, value] of from.getUserStrings()) to.setUserString(key, value)
}

export function goldCageGeometry(model, id) {
  return model.withObject(id, (g, _a, t) => {
    const r = model.r
    if (
      g instanceof r.Point ||
      g instanceof r.Mesh ||
      g instanceof r.NurbsCurve ||
      g instanceof r.NurbsSurface
    )
      return true
    if (!(g instanceof r.Brep) || !g.isSurface) return false
    const faces = t(g.faces())
    if (faces.count !== 1) return false
    const s = t(t(faces.get(0)).underlyingSurface())
    return !s.isClosed(0) && !s.isClosed(1)
  })
}

// Metadata for the structure-preserving mode. Native 4D control vertices contain weighted xyz.
export function cageNurbs(r, g, t) {
  let shape = g,
    face = null,
    underlying = null
  const brep = g instanceof r.Brep
  if (brep) {
    const faces = t(g.faces())
    if (!g.isSurface || faces.count !== 1)
      throw Error(
        'La gàbia de superfícies admet una cara sense retalls. Selecciona una superfície NURBS o una malla.',
      )
    face = t(faces.get(0))
    underlying = t(face.underlyingSurface())
    shape = t(underlying.toNurbsSurface())
    if (!shape || shape.isClosed(0) || shape.isClosed(1))
      throw Error(
        'La gàbia admet pedaços B-rep oberts sense costura. Les superfícies NURBS independents poden ser tancades.',
      )
  }
  const curve = shape instanceof r.NurbsCurve
  if (!curve && !(shape instanceof r.NurbsSurface)) return null
  const net = t(shape.points()),
    nu = curve ? net.count : net.countU,
    nv = curve ? 1 : net.countV
  const points = [],
    weights = []
  for (let u = 0; u < nu; u++)
    for (let v = 0; v < nv; v++) {
      const q = curve ? net.get(u) : net.get(u, v),
        w = q[3]
      if (q.length !== 4 || !Number.isFinite(w) || w <= 0)
        throw Error('La gàbia admet punts de control NURBS finits amb pesos positius.')
      const point = q.slice(0, 3).map((k) => k / w)
      if (!point.every(Number.isFinite)) throw Error('Coordenada de control NURBS invàlida.')
      points.push(point)
      weights.push(w)
    }
  const knot = (k) => Array.from({ length: k.count }, (_, i) => k.get(i))
  const knots = curve ? [knot(t(shape.knots()))] : [knot(t(shape.knotsU())), knot(t(shape.knotsV()))]
  const kind = curve ? 'curve' : brep ? 'face' : 'surface'
  const signature = JSON.stringify([
    kind,
    nu,
    nv,
    curve ? shape.order : shape.orderU,
    curve ? 0 : shape.orderV,
    knots,
    weights,
  ])
  return {
    kind,
    curve,
    brep,
    shape,
    face,
    underlying,
    net,
    nu,
    nv,
    knots,
    points,
    weights,
    signature,
    orders: curve ? [shape.order] : [shape.orderU, shape.orderV],
  }
}

export function writeCageNurbs(s, points) {
  if (points.length !== s.weights.length) throw Error('L’estructura NURBS ha canviat durant la deformació.')
  for (let i = 0; i < points.length; i++) setControl(s, s.net, i, points[i], s.weights[i])
  if (!s.shape.isValid) throw Error('El desplaçament ha produït una NURBS invàlida.')
}
function samples(knots, domain, cap) {
  const values = [domain[0], ...new Set(knots.filter((v) => v > domain[0] && v < domain[1])), domain[1]]
  const intervals = values.length - 1
  if (intervals >= cap)
    return Array.from({ length: cap }, (_, i) => domain[0] + ((domain[1] - domain[0]) * i) / (cap - 1))
  const subdivisions = Math.min(16, Math.floor((cap - 1) / intervals)),
    result = []
  for (let i = 1; i < values.length; i++)
    for (let n = 0; n < subdivisions; n++)
      result.push(values[i - 1] + ((values[i] - values[i - 1]) * n) / subdivisions)
  result.push(domain[1])
  return result
}
export function restNurbsSamples(r, g, t, rest) {
  const src = cageNurbs(r, g, t)
  const copy = t(src.shape.duplicate()),
    s = cageNurbs(r, copy, t)
  writeCageNurbs(s, rest)
  const u = samples(s.knots[0], s.curve ? s.shape.domain : s.shape.domain(0), s.curve ? 129 : 33)
  if (s.curve) return u.map((k) => [[k], s.shape.pointAt(k)])
  const v = samples(s.knots[1], s.shape.domain(1), 33)
  return u.flatMap((i) => v.map((j) => [[i, j], s.shape.pointAt(i, j)]))
}
export function measureCageNurbs(s, samples, shift) {
  let max = 0
  for (const [uv, p] of samples) max = Math.max(max, V.dist(s.shape.pointAt(...uv), shift(p)))
  return { max, samples: samples.length }
}

export function replaceCageFace(model, id, g, attrs, t, s, notes) {
  const out = t(model.r.Brep.createFromSurface(s.shape))
  if (!out?.isValid || !out.isSurface)
    throw Error('No s’ha pogut reconstruir el contorn natural de la superfície.')
  if (s.face.orientationIsReversed) out.flip()
  copyStrings(g, out)
  const f = t(t(out.faces()).get(0)),
    underlying = t(f.underlyingSurface())
  for (const [k, v] of notes.face) f.setUserString(k, v)
  for (const [k, v] of notes.surface) underlying.setUserString(k, v)
  // Vertex and edge annotations on imported topology have no stable correspondence after a B-rep rebuild.
  for (const list of [t(g.edges()), t(g.vertices())]) {
    for (let i = 0; i < list.count; i++)
      if (t(list.get(i)).userStringCount)
        throw Error('La cara té dades pròpies a una vora o vèrtex. El desplaçament no s’ha aplicat.')
  }
  model.objects.delete(id)
  if (model.checkId(model.objects.addBrep(out, attrs)) !== id)
    throw Error('No s’ha pogut conservar la identitat de la superfície.')
}

// B-spline basis and its banded collocation system at the Greville abscissae of clamped curves.
function collocation(inner, n, degree) {
  if (degree < 1 || degree > 24 || n <= degree || inner.length !== n + degree - 1) return null
  if (
    inner.slice(0, degree).some((x) => x !== inner[0]) ||
    inner.slice(-degree).some((x) => x !== inner.at(-1))
  )
    return null
  const knots = [inner[0], ...inner, inner.at(-1)],
    rows = [],
    bands = [],
    width = 2 * degree + 1
  let last = -Infinity
  for (let i = 0; i < n; i++) {
    let u = 0
    for (let k = 1; k <= degree; k++) u += knots[i + k] / degree
    if (i === 0) u = knots[degree]
    if (i === n - 1) u = knots[n]
    if (!(u > last)) return null
    last = u
    let lo = degree,
      hi = n
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2)
      if (u < knots[mid]) hi = mid
      else lo = mid
    }
    const span = lo,
      basis = [1],
      left = [],
      right = []
    for (let j = 1; j <= degree; j++) {
      left[j] = u - knots[span + 1 - j]
      right[j] = knots[span + j] - u
      let acc = 0
      for (let k = 0; k < j; k++) {
        const d = right[k + 1] + left[j - k],
          q = d ? basis[k] / d : 0
        basis[k] = acc + right[k + 1] * q
        acc = left[j - k] * q
      }
      basis[j] = acc
    }
    const row = [],
      band = new Float64Array(width)
    basis.forEach((v, k) => {
      if (!v) return
      const j = span - degree + k
      row.push([j, v])
      band[degree + j - i] = v
    })
    rows.push(row)
    bands.push(band)
  }
  for (let k = 0; k < n; k++) {
    const diagonal = bands[k][degree]
    if (!Number.isFinite(diagonal) || Math.abs(diagonal) < 1e-11) return null
    for (let i = k + 1; i < Math.min(n, k + degree + 1); i++) {
      const term = degree + k - i,
        multiplier = bands[i][term] / diagonal
      if (!multiplier) continue
      bands[i][term] = multiplier
      for (let j = k + 1; j < Math.min(n, k + degree + 1); j++)
        bands[i][degree + j - i] -= multiplier * bands[k][degree + j - k]
    }
  }
  return { rows, bands, n, degree }
}
function solve(system, vecs) {
  const { n, degree, bands } = system
  for (let i = 0; i < n; i++)
    for (let j = Math.max(0, i - degree); j < i; j++) {
      const a = bands[i][degree + j - i]
      if (a) for (let k = 0; k < 3; k++) vecs[i][k] -= a * vecs[j][k]
    }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < Math.min(n, i + degree + 1); j++) {
      const a = bands[i][degree + j - i]
      if (a) for (let k = 0; k < 3; k++) vecs[i][k] -= a * vecs[j][k]
    }
    for (let k = 0; k < 3; k++) vecs[i][k] /= bands[i][degree]
  }
}
export function prepareCageFit(s, rest) {
  const u = collocation(s.knots[0], s.nu, s.orders[0] - 1),
    v = s.curve ? null : collocation(s.knots[1], s.nv, s.orders[1] - 1)
  // For periodic / unclamped nets, maintain coincident and repeated seam controls by mapping their control polygon.
  if (!u || (!s.curve && !v)) return null
  const samples = [],
    vrows = v?.rows ?? [[[0, 1]]]
  for (const bu of u.rows)
    for (const bv of vrows) {
      const p = [0, 0, 0]
      let total = 0
      for (const [i, wu] of bu)
        for (const [j, wv] of bv) {
          const index = i * s.nv + j,
            w = wu * wv * s.weights[index]
          total += w
          for (let k = 0; k < 3; k++) p[k] += w * rest[index][k]
        }
      if (!(total > 0)) return null
      samples.push([p.map((x) => x / total), total])
    }
  return { u, v, samples, nu: s.nu, nv: s.nv, weights: s.weights }
}
export function fitCageControls(fit, rest, shift) {
  if (!fit) return rest.map(shift)
  const { u, v, samples, nu, nv, weights } = fit
  const rhs = samples.map(([p, w]) => V.mul(V.sub(shift(p), p), w))
  for (let j = 0; j < nv; j++)
    solve(
      u,
      Array.from({ length: nu }, (_, i) => rhs[i * nv + j]),
    )
  if (v) for (let i = 0; i < nu; i++) solve(v, rhs.slice(i * nv, (i + 1) * nv))
  return rest.map((p, i) => V.add(p, V.mul(rhs[i], 1 / weights[i])))
}
