import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js'
import { V } from './math.js'
import { geometryBounds } from './graph-curves.js'
import { meshData, meshShape } from './gh2-mesh-data.js'
import { scalarAt } from './gh2-fields.js'
import { rectangleValue } from './gh2-values.js'
import { at, plane, xyz, world, shape } from './graph-gh2-geometry.js'
const mix = (a, b, t) => V.add(a, V.mul(V.sub(b, a), t))
const roundEven = (x) => (x % 1 === 0.5 ? 2 * Math.round(x / 2) : Math.round(x))
function bounding([shapes, base], p) {
  const pl = base ? plane(base) : world,
    parts = shapes.filter(Boolean).map((g) => geometryBounds(g, pl, p))
  if (!parts.length) throw Error('La caixa necessita geometria.')
  return [
    shape(
      'DomainBox',
      [0, 1, 2].map((k) => [
        Math.min(...parts.map((a) => a.min[k])),
        Math.max(...parts.map((a) => a.max[k])),
      ]),
      pl,
    ),
  ]
}
function cubes([box, offset]) {
  if (box?.op !== 'DomainBox' || !Number.isFinite(offset))
    throw Error('Cal una caixa vàlida per construir els cubs.')
  const ls = box.args.map((a) => Math.abs(a[1] - a[0])),
    center = box.args.map((a) => (a[0] + a[1]) / 2)
  return [
    Math.min(...ls) / 2 - offset,
    Math.max(...ls) / 2 + offset,
    Math.cbrt(ls[0] * ls[1] * ls[2]) / 2,
  ].map((s) =>
    s < 0
      ? null
      : shape(
          'DomainBox',
          center.map((c) => [c - s, c + s]),
          box.plane,
        ),
  )
}
function minRectangle([base, points]) {
  const pl = base ? plane(base) : world,
    coords = points.filter(Boolean).map((q) => {
      const r = V.sub(xyz(q), pl.origin)
      return [V.dot(r, pl.x), V.dot(r, pl.y)]
    })
  if (coords.length < 3 || coords.length > 6000)
    throw Error('L’envolupant mínima requereix de 3 a 6000 punts.')
  const sort = coords.sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  function half(order) {
    const s = []
    for (const p of order) {
      while (s.length > 1 && cross(s.at(-2), s.at(-1), p) <= 0) s.pop()
      s.push(p)
    }
    s.pop()
    return s
  }
  const hull = [...half(sort), ...half([...sort].reverse())]
  if (hull.length < 3) throw Error('Els punts del rectangle són col·lineals.')
  let best
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i],
      b = hull[(i + 1) % hull.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      u = (b[0] - a[0]) / l,
      v = (b[1] - a[1]) / l
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    for (const [x, y] of hull) {
      const s = u * x + v * y,
        t = -v * x + u * y
      x0 = Math.min(x0, s)
      x1 = Math.max(x1, s)
      y0 = Math.min(y0, t)
      y1 = Math.max(y1, t)
    }
    const area = (x1 - x0) * (y1 - y0)
    if (!best || area < best.area - 1e-10) {
      const X = V.add(V.mul(pl.x, u), V.mul(pl.y, v)),
        Y = V.add(V.mul(pl.x, -v), V.mul(pl.y, u))
      best = { area, rect: rectangleValue({ ...pl, x: X, y: Y }, x0, x1, y0, y1) }
    }
  }
  return [best.rect]
}
const key = (i, j) => (i < j ? i + ',' + j : j + ',' + i)
function root(field, iso, p0, p1, a, b, steps) {
  if (a === 0) return p0
  if (b === 0) return p1
  let lo = p0,
    hi = p1,
    x = a,
    y = b,
    hit
  for (let i = 0; i < Math.max(1, steps); i++) {
    hit = mix(lo, hi, -x / (y - x))
    const v = scalarAt(field, hit) - iso
    if (!Number.isFinite(v)) throw Error('El camp presenta valors no finits al contorn.')
    if (Math.abs(v) < 1e-9) break
    if (v * x < 0) {
      hi = hit
      y = v
    } else {
      lo = hit
      x = v
    }
  }
  return hit
}
function isoOnMesh([field, g, levels], p) {
  const m = meshData(g, p),
    ps = m.vertices
  if (!ps.length || m.faces.length * levels.length > 1e7)
    throw Error('La malla de contorn no és vàlida o és massa gran.')
  const values = ps.map((v) => scalarAt(field, v)),
    out = [],
    triangles = []
  for (const f of m.faces) {
    if (f.length === 3) {
      triangles.push(f)
      continue
    }
    if (f.length !== 4) throw Error('La malla de contorn admet triangles i quadrilàters.')
    const [a, b, c, d] = f
    triangles.push(
      ...(V.dist(ps[a], ps[c]) <= V.dist(ps[b], ps[d])
        ? [
            [a, b, c],
            [a, c, d],
          ]
        : [
            [a, b, d],
            [b, c, d],
          ]),
    )
  }
  for (const iso of levels) {
    if (!Number.isFinite(iso)) throw Error('El nivell del contorn ha de ser finit.')
    const crossings = new Map(),
      nodes = [],
      adj = new Map(),
      segs = []
    function hit(a, b) {
      const x = values[a] - iso,
        y = values[b] - iso
      if (x < 0 === y < 0) return -1
      const id = x === 0 ? key(a, a) : y === 0 ? key(b, b) : key(a, b)
      if (!crossings.has(id)) {
        crossings.set(id, nodes.length)
        nodes.push(root(field, iso, ps[a], ps[b], x, y, 12))
      }
      return crossings.get(id)
    }
    for (const [a, b, c] of triangles) {
      const ids = [...new Set([hit(a, b), hit(b, c), hit(c, a)].filter((i) => i >= 0))]
      if (ids.length !== 2) continue
      const nr = segs.length
      segs.push(ids)
      for (const id of ids) {
        if (!adj.has(id)) adj.set(id, [])
        adj.get(id).push(nr)
      }
    }
    const used = new Set()
    function walk(start, first) {
      const pts = [nodes[start]]
      let prev = start,
        edge = first
      while (edge !== undefined) {
        if (used.has(edge)) break
        used.add(edge)
        const [a, b] = segs[edge],
          next = a === prev ? b : a
        pts.push(nodes[next])
        prev = next
        edge = adj.get(next)?.find((i) => !used.has(i))
      }
      if (pts.length >= 2) out.push(shape('Polyline', [pts]))
    }
    for (const [v, edges] of adj) if (edges.length !== 2) for (const e of edges) if (!used.has(e)) walk(v, e)
    for (let i = 0; i < segs.length; i++) if (!used.has(i)) walk(segs[i][0], i)
  }
  return [out]
}
const axes = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
]
const edges = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
]
function volumeGrid(length, density) {
  const [a, b, c] = [...length].sort((x, y) => x - y),
    estimate = Math.cbrt((density * a * a) / (b * c))
  let best = 1,
    err = Infinity
  for (let n = Math.max(1, Math.floor(estimate) - 3); n < Math.floor(estimate) + 4; n++) {
    const diff = Math.abs(n * roundEven((n * b) / a) * roundEven((n * c) / a) - density)
    if (diff < err) {
      err = diff
      best = n
    }
  }
  const res = Math.min(200, Math.max(2, best))
  return length.map((v) => Math.max(1, roundEven((res * v) / a)))
}
function isoMesh([field, box, iso, density, steps]) {
  if (
    box?.op !== 'DomainBox' ||
    !Number.isFinite(iso) ||
    !Number.isSafeInteger(density) ||
    density <= 0 ||
    !Number.isSafeInteger(steps) ||
    steps < 0 ||
    steps > 100
  )
    throw Error('Paràmetres de la isosuperfície invàlids.')
  const limits = box.args.map((a) => [Math.min(...a), Math.max(...a)]),
    extent = limits.map((a) => a[1] - a[0])
  if (extent.some((s) => s <= 0)) throw Error('La caixa de mostreig necessita volum no nul.')
  const [nx, ny, nz] = volumeGrid(extent, density),
    size = (nx + 1) * (ny + 1) * (nz + 1)
  if (size > 1500000) throw Error('El volum requereix massa mostres.')
  const row = nx + 1,
    layer = row * (ny + 1),
    values = new Float64Array(size),
    position = (id) => {
      const k = Math.floor(id / layer),
        j = Math.floor((id - k * layer) / row),
        i = id % row
      return at(
        box.plane,
        limits[0][0] + (extent[0] * i) / nx,
        limits[1][0] + (extent[1] * j) / ny,
        limits[2][0] + (extent[2] * k) / nz,
      )
    }
  for (let i = 0; i < size; i++) {
    values[i] = scalarAt(field, position(i)) - iso
    if (!Number.isFinite(values[i])) throw Error('El camp té mostres no finites a la caixa.')
  }
  const vertices = [],
    faces = [],
    hits = new Map(),
    offsets = axes.map(([x, y, z]) => x + y * row + z * layer)
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const id = k * layer + j * row + i,
          mask = offsets.reduce((m, d, k) => m | ((values[id + d] < 0 ? 1 : 0) << k), 0)
        if (!edgeTable[mask]) continue
        const ids = edges.map(([u, v], e) => {
          if (!(edgeTable[mask] & (1 << e))) return -1
          const a = id + offsets[u],
            b = id + offsets[v],
            keyId = values[a] === 0 ? key(a, a) : values[b] === 0 ? key(b, b) : key(a, b)
          if (!hits.has(keyId)) {
            hits.set(keyId, vertices.length)
            vertices.push(root(field, iso, position(a), position(b), values[a], values[b], steps + 1))
          }
          return hits.get(keyId)
        })
        for (let p = mask * 16; triTable[p] !== -1; p += 3) {
          const t = [ids[triTable[p + 2]], ids[triTable[p + 1]], ids[triTable[p]]]
          if (new Set(t).size === 3) faces.push(t)
        }
      }
  if (!faces.length) return [null]
  return [meshShape({ vertices, faces })]
}
export const isoOps = {
  gh2BoundingBox: bounding,
  gh2CubeFromBox: cubes,
  gh2MinimumRectangle: minRectangle,
  gh2FieldIsoCurveOnMesh: isoOnMesh,
  gh2FieldIsoMesh: isoMesh,
}
