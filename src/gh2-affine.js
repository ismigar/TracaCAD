import { V } from './math.js'
import { Model, owned } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { at, plane, point, vector, shape, xyz, world, unit } from './graph-gh2-geometry.js'
import { scalarAt } from './gh2-fields.js'
import { rectangleValue } from './gh2-values.js'

function basis(origin, x, y, z) {
  return { origin, x, y, n: z }
}
function mapFrame(src, dst, scale = [1, 1, 1]) {
  const from = [src.x, src.y, src.n],
    to = [dst.x, dst.y, dst.n]
  const linear = Array.from({ length: 3 }, (_, i) =>
    [0, 1, 2].map((j) => from.reduce((s, row, k) => s + to[k][i] * row[j] * scale[k], 0)),
  )
  return linear.map((r, i) => [...r, dst.origin[i] - V.dot(r, src.origin)]).concat([[0, 0, 0, 1]])
}
const direction = (m, v) => m.slice(0, 3).map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
const position = (m, v) => direction(m, v).map((x, i) => x + m[i][3])
const length = (v) => Math.hypot(...v)
function nativeMap(g, m, p) {
  const r = p.kernel ?? p.model?.r
  if (!r) throw Error('La transformació necessita el nucli de geometria.')
  const tmp = new Model(r)
  try {
    const id = addGraphGeometry(tmp, g, p.model ?? tmp)
    return tmp.withObject(id, (o, attr, keep) => {
      const xf = keep(r.Transform.identity())
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) xf['m' + i + j] = m[i][j]
      if (!o.transform(xf) || !o.isValid) throw Error('La transformació produeix geometria invàlida.')
      return shape('Native', [o.encode()])
    })
  } finally {
    tmp.dispose()
  }
}
export function applyAffine(g, m, p = {}) {
  if (g == null) return null
  const P = (v) => position(m, v),
    D = (v) => direction(m, v)
  const pl = g.plane ?? world,
    x = D(pl.x),
    y = D(pl.y),
    z = D(pl.n),
    lx = length(x),
    ly = length(y),
    lz = length(z)
  const orth =
    lx > 1e-10 &&
    ly > 1e-10 &&
    lz > 1e-10 &&
    Math.abs(V.dot(x, y)) < 1e-9 * lx * ly &&
    Math.abs(V.dot(x, z)) < 1e-9 * lx * lz &&
    Math.abs(V.dot(y, z)) < 1e-9 * ly * lz
  const newPlane = orth ? basis(P(pl.origin), unit(x), unit(y), unit(V.cross(x, y))) : world
  function transform(v) {
    if (v.kind === 'point') return point(P(v.p))
    if (v.kind === 'vector') return vector(D(v.v))
    if (v.kind === 'plane') {
      const nx = unit(D(v.x)),
        n = unit(V.cross(nx, D(v.y)))
      return { kind: 'plane', ...basis(P(v.origin), nx, V.cross(n, nx), n) }
    }
    if (v.kind === 'gh2Datum') return { ...v }
    if (v.kind !== 'shape') throw Error('Aquest valor GH2 no admet una transformació afí.')
    const a = v.args
    if (v.op === 'Line') return shape(v.op, a.map(P), newPlane)
    if (v.op === 'NurbsCurve') return shape(v.op, [a[0].map(P), ...a.slice(1)], newPlane)
    if (v.op === 'Polyline') {
      if (orth && v.gh2Type === 'rectangle')
        return rectangleValue(
          { ...newPlane, kind: 'plane' },
          v.x.min * lx,
          v.x.max * lx,
          v.y.min * ly,
          v.y.max * ly,
        )
      return {
        ...v,
        plane: { kind: 'plane', ...newPlane },
        args: [a[0].map(P)],
        ...(v.gh2Type === 'triangle' ? { points: v.points.map(P) } : {}),
      }
    }
    if (orth && v.op === 'DomainBox') {
      const sz = [lx, ly, Math.sign(V.dot(z, newPlane.n)) * lz]
      return shape(
        v.op,
        a.map((row, i) => row.map((x) => x * sz[i])),
        { kind: 'plane', ...newPlane },
      )
    }
    if (
      orth &&
      Math.abs(lx - ly) < 1e-10 * lx &&
      (v.op === 'Circle' || (v.op === 'Sphere' && Math.abs(lx - lz) < 1e-10 * lx))
    )
      return shape(v.op, [P(a[0]), a[1] * lx], { kind: 'plane', ...newPlane })
    return nativeMap(v, m, p)
  }
  const out = transform(g)
  if (g.gh2Meta) {
    out.gh2Meta = Object.fromEntries(
      Object.entries(g.gh2Meta).map(([k, v]) => {
        if (['point', 'vector', 'shape', 'plane'].includes(v?.kind)) return [k, applyAffine(v, m, p)]
        return [k, v]
      }),
    )
  }
  return out
}
function scaling(mode, [g, pivot, field], p) {
  let pl, scale
  if (mode === 1) {
    if (pivot?.op !== 'Line') throw Error('Cal un eix de recta.')
    const [a, b] = pivot.args,
      x = unit(V.sub(b, a)),
      y = unit(V.cross(Math.abs(x[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0], x))
    pl = basis(a, x, y, V.cross(x, y))
    scale = [scalarAt(field, a), 1, 1]
  } else if (mode === 2) {
    pl = plane(pivot)
    const k = scalarAt(field, pl.origin)
    scale = [k, k, 1]
  } else {
    const a = pivot?.origin ?? xyz(pivot)
    pl = { ...world, origin: a }
    scale = Array(3).fill(scalarAt(field, a))
  }
  const m = mapFrame(pl, pl, scale)
  return [applyAffine(g, m, p), { kind: 'transform', matrix: m }]
}
function orient([g, a, b], p) {
  const m = mapFrame(plane(a), plane(b))
  return [applyAffine(g, m, p), { kind: 'transform', matrix: m }]
}
function orient2([g, base, a, b], p) {
  const pl = plane(base)
  const source = a?.op === 'Line' ? V.sub(a.args[1], a.args[0]) : xyz(a),
    target = b?.op === 'Line' ? V.sub(b.args[1], b.args[0]) : xyz(b)
  const project = (v) => unit(V.sub(v, V.mul(pl.n, V.dot(pl.n, v))))
  const x = project(source),
    y = project(target)
  const m = mapFrame(basis(pl.origin, x, V.cross(pl.n, x), pl.n), basis(pl.origin, y, V.cross(pl.n, y), pl.n))
  return [applyAffine(g, m, p), { kind: 'transform', matrix: m }]
}
export const affineOps = {
  gh2Scale1D: (a, p) => scaling(1, a, p),
  gh2Scale2D: (a, p) => scaling(2, a, p),
  gh2Scale3D: (a, p) => scaling(3, a, p),
  gh2Orient: orient,
  gh2Orient2D: orient2,
  gh2PolygonFromEdge: ([edge, hint, n]) => {
    if (edge?.op !== 'Line' || !Number.isSafeInteger(n) || n < 3 || n > 10000)
      throw Error('Cal una aresta i almenys tres costats.')
    const [a, b] = edge.args,
      d = V.sub(b, a),
      x = unit(d),
      nrm = unit(V.cross(x, V.sub(xyz(hint), a))),
      y = V.cross(nrm, x),
      pl = { kind: 'plane', origin: a, x, y, n: nrm }
    const ps = [a, b]
    let last = b
    for (let i = 1; i < n - 1; i++) {
      const t = (2 * Math.PI * i) / n
      last = V.add(last, V.add(V.mul(x, length(d) * Math.cos(t)), V.mul(y, length(d) * Math.sin(t))))
      ps.push(last)
    }
    const center = V.add(V.mul(V.add(a, b), 0.5), V.mul(y, length(d) / (2 * Math.tan(Math.PI / n))))
    return [
      shape('Polyline', [[...ps, a]], pl),
      { kind: 'plane', origin: center, x: V.mul(y, -1), y: x, n: nrm },
    ]
  },
  gh2CreateMetaData: ([names, values]) => {
    if (names.length !== values.length)
      throw Error('Els noms de metadades i els valors han de tenir la mateixa longitud.')
    const entries = Object.create(null)
    names.forEach((name, i) => {
      if (name == null || values[i] == null) return
      const key = String(name?.value ?? name).replaceAll('.', '·')
      if (!key || Object.hasOwn(entries, key)) throw Error('Nom de metadada absent o duplicat.')
      entries[key] = values[i]
    })
    return [{ kind: 'gh2Metadata', entries }]
  },
  gh2HarvestMetaData: ([v]) => [{ kind: 'gh2Metadata', entries: { ...v?.gh2Meta } }],
  gh2ExplodeMetaData: ([m]) => {
    if (m?.kind !== 'gh2Metadata') throw Error('Cal una col·lecció de metadades GH2.')
    return [Object.keys(m.entries), Object.values(m.entries)]
  },
}
