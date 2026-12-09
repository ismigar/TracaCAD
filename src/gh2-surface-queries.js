import { V } from './math.js'
import { Model, owned } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { gh2GeometryEncoding } from './gh2-geometry.js'
import { point, vector, unit, xyz, at, plane, world } from './graph-gh2-geometry.js'
import { linearSystem } from './gh2-splines.js'
import { nearestSurface } from './cad-curve-edit.js'

const faces = [
  [
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 0],
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [1, 0, 0],
    [1, 1, 0],
    [1, 0, 1],
  ],
  [
    [1, 1, 0],
    [0, 1, 0],
    [1, 1, 1],
  ],
  [
    [0, 1, 0],
    [0, 0, 0],
    [0, 1, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
  ],
]
const loc = (u, v, normalised = false, face = null) => ({ kind: 'gh2SurfaceLocus', u, v, normalised, face })
function readUV(p) {
  return p?.kind === 'gh2Complex' ? [p.real, p.imaginary] : xyz(p).slice(0, 2)
}
function boxFrame(g, l) {
  const face = l.face ?? 0
  if (!Number.isInteger(face) || !faces[face]) throw Error('La cara de la caixa ha d’estar entre 0 i 5.')
  const vertices = faces[face].map((v) =>
    at(g.plane, ...v.map((t, i) => g.args[i][0] + t * (g.args[i][1] - g.args[i][0]))),
  )
  return [vertices[0], V.sub(vertices[1], vertices[0]), V.sub(vertices[2], vertices[0])]
}
function withSurface(g, l, p, run) {
  const r = p.kernel ?? p.model?.r
  if (!r || !g) throw Error('Cal un nucli de geometria i una superfície.')
  const face = l.face ?? 0
  if (!Number.isInteger(face) || face < 0) throw Error('Índex de cara GH2 no vàlid.')
  function visit(v, keep) {
    let sf = v
    if (v instanceof r.Extrusion) sf = keep(v.toBrep(true))
    if (sf instanceof r.Brep) {
      if (l.closest && !sf.isSurface)
        throw Error('La proximitat de cares BREP retallades necessita verificar els contorns.')
      const list = keep(sf.faces())
      if (face >= list.count) throw Error('La cara de superfície no existeix.')
      sf = keep(list.get(face))
    } else if (face !== 0) throw Error('La superfície només té una cara.')
    if (!(sf instanceof r.Surface)) throw Error('Aquest objecte no és una superfície GH2.')
    return run(sf)
  }
  if (g.op === 'Native')
    return owned((keep) => {
      const decode = () => r.CommonObject.decode(gh2GeometryEncoding(g))
      return visit(p.nativeInput ? p.nativeInput(g, decode) : keep(decode()), keep)
    })
  const m = new Model(r)
  try {
    const id = addGraphGeometry(m, g, p.model ?? m)
    return m.withObject(id, (v, attr, keep) => visit(v, keep))
  } finally {
    m.dispose()
  }
}
export function surfaceQuery(g, l, p) {
  if (l?.kind !== 'gh2SurfaceLocus') throw Error('La consulta demana un locus de superfície.')
  if (g.op === 'DomainBox') {
    const [o, a, b] = boxFrame(g, l),
      n = unit(V.cross(a, b))
    return {
      P: V.add(o, V.add(V.mul(a, l.u), V.mul(b, l.v))),
      du: a,
      dv: b,
      n,
      k: [0, 0],
      directions: [unit(a), unit(b)],
    }
  }
  return withSurface(g, l, p, (s) => {
    const U = s.domain(0),
      Vv = s.domain(1),
      u = l.normalised ? U[0] + l.u * (U[1] - U[0]) : l.u,
      v = l.normalised ? Vv[0] + l.v * (Vv[1] - Vv[0]) : l.v
    const origin = s.pointAt(u, v),
      n = unit(s.normalAt(u, v)),
      du = (U[1] - U[0]) * 1e-5,
      dv = (Vv[1] - Vv[0]) * 1e-5
    function axis(t, delta, domain, sample) {
      const lo = Math.max(domain[0], t - delta),
        hi = Math.min(domain[1], t + delta)
      if (hi <= lo) throw Error('El locus cau fora de la superfície.')
      return V.mul(V.sub(sample(hi), sample(lo)), 1 / (hi - lo))
    }
    const su = axis(u, du, U, (t) => s.pointAt(t, v)),
      sv = axis(v, dv, Vv, (t) => s.pointAt(u, t)),
      nu = axis(u, du, U, (t) => s.normalAt(t, v)),
      nv = axis(v, dv, Vv, (t) => s.normalAt(u, t))
    const E = V.dot(su, su),
      F = V.dot(su, sv),
      G = V.dot(sv, sv),
      den = E * G - F * F
    if (den < 1e-17) throw Error('El locus és singular, sense curvatures principals úniques.')
    const L = -V.dot(su, nu),
      M = -(V.dot(su, nv) + V.dot(sv, nu)) / 2,
      N = -V.dot(sv, nv),
      H = (E * N + G * L - 2 * F * M) / (2 * den),
      K = (L * N - M * M) / den
    const d = Math.sqrt(Math.max(0, H * H - K)),
      k = [H + d, H - d].sort((a, b) => Math.abs(b) - Math.abs(a))
    const directions = k.map((value) => {
      const a = L - value * E,
        b = M - value * F,
        c = N - value * G
      if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < 1e-10) return unit(su)
      const [x, y] = Math.abs(a) + Math.abs(b) > Math.abs(b) + Math.abs(c) ? [-b, a] : [-c, b]
      return unit(V.add(V.mul(su, x), V.mul(sv, y)))
    })
    return { P: origin, du: su, dv: sv, n, k, directions }
  })
}
function closest([g, target], p) {
  const q = xyz(target)
  if (g?.op === 'DomainBox') {
    const options = faces.map((_, i) => {
      const [o, x, y] = boxFrame(g, { face: i }),
        v = V.sub(q, o),
        u = Math.max(0, Math.min(1, V.dot(v, x) / V.dot(x, x))),
        w = Math.max(0, Math.min(1, V.dot(v, y) / V.dot(y, y))),
        P = V.add(o, V.add(V.mul(x, u), V.mul(y, w)))
      return [point(P), loc(u, w, false, i), V.dist(q, P)]
    })
    return options.sort((a, b) => a[2] - b[2])[0]
  }
  return withSurface(g, { face: 0, closest: true }, p, (s) => {
    const k = nearestSurface(s, q)
    return [point(k.p), loc(k.u, k.v), k.d]
  })
}
export function thinField([positions, values]) {
  if (positions.length !== values.length)
    throw Error('El nombre de punts i vectors del camp ha de coincidir.')
  const pts = [],
    vals = []
  for (let i = 0; i < positions.length; i++)
    if (positions[i] != null && values[i] != null) {
      const P = xyz(positions[i]),
        v = values[i],
        q = v.op === 'Line' ? V.sub(v.args[1], v.args[0]) : xyz(v),
        j = pts.findIndex((p) => V.dist(p, P) < 1e-11)
      if (j < 0) {
        pts.push(P)
        vals.push(q)
      } else if (V.dist(vals[j], q) > 1e-8)
        throw Error('Dues mostres al mateix punt tenen vectors diferents.')
    }
  if (!pts.length || pts.length > 490) throw Error('El camp vectorial requereix d’una a 490 mostres.')
  if (pts.length === 1) return [vector(vals[0])]
  const center = V.mul(
      pts.reduce((a, b) => V.add(a, b), [0, 0, 0]),
      1 / pts.length,
    ),
    axes = []
  for (const q of pts) {
    let v = V.sub(q, center)
    for (const a of axes) v = V.sub(v, V.mul(a, V.dot(v, a)))
    if (Math.hypot(...v) > 1e-9) axes.push(unit(v))
    if (axes.length === 3) break
  }
  const n = pts.length,
    d = 1 + axes.length,
    m = Array.from({ length: n + d }, () => new Float64Array(n + d)),
    rhs = Array.from({ length: n + d }, (_, i) => (i < n ? [...vals[i]] : [0, 0, 0]))
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) m[i][j] = V.dist(pts[i], pts[j])
    const row = [1, ...axes.map((a) => V.dot(a, V.sub(pts[i], center)))]
    for (let j = 0; j < d; j++) m[i][n + j] = m[n + j][i] = row[j]
  }
  const c = linearSystem(m, rhs)
  return [{ kind: 'gh2Field', type: 'thinVector', center, axes, pts, rbf: c.slice(0, n), affine: c.slice(n) }]
}
export function thinVectorAt(f, q) {
  const p = xyz(q),
    row = [1, ...f.axes.map((a) => V.dot(a, V.sub(p, f.center)))]
  let v = f.affine.reduce((s, c, i) => V.add(s, V.mul(c, row[i])), [0, 0, 0])
  for (let i = 0; i < f.pts.length; i++) v = V.add(v, V.mul(f.rbf[i], V.dist(f.pts[i], p)))
  return v
}
export const surface16Ops = {
  gh2LocusFromUv: ([p, normalised, face]) => {
    const [u, v] = readUV(p)
    if (![u, v].every(Number.isFinite) || (face != null && !Number.isSafeInteger(face)))
      throw Error('Coordenades o cara del locus GH2 invàlides.')
    return [loc(u, v, Boolean(normalised), face)]
  },
  gh2EvaluateSurface: ([g, l], p) => {
    const s = surfaceQuery(g, l, p),
      x = unit(s.du)
    return [
      point(s.P),
      { ...vector(s.n), gh2Meta: { 'Display·Anchor': point(s.P) } },
      { kind: 'plane', origin: s.P, x, y: unit(V.cross(s.n, x)), n: s.n },
    ]
  },
  gh2SurfaceCurvature: ([g, l], p) => {
    const { k } = surfaceQuery(g, l, p)
    return [k[0] * k[1], (k[0] + k[1]) / 2]
  },
  gh2PrincipalCurvatures: ([g, l], p) => {
    const { k, P, directions } = surfaceQuery(g, l, p)
    return [...k, ...directions.map((v) => ({ ...vector(v), gh2Meta: { 'Display·Anchor': point(P) } }))]
  },
  gh2SurfaceClosestPoint: closest,
  gh2ThinPlate3dVectorField: thinField,
}
