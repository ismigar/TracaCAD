import { Triangle, Vector3 } from 'three'
import { V } from './math.js'
import { triangleTree, rayHits, stitchedPaths } from './cad-spatial-query.js'
import { planeTriangle } from './cad-intersections.js'
import { gradientAt } from './gh2-gradient-evaluate.js'
import { functionAt } from './gh2-functions.js'
import { meshShape, meshNormals } from './gh2-mesh-data.js'
import { surfaceMesh17, triangles17 } from './gh2-sampling17.js'
import { triangulate } from './gh2-triangulation.js'
const treeOf = (m) =>
  triangleTree({ meshes: [{ position: m.vertices.flat(), index: triangles17(m).flat() }] })
const yellow = { r: 252, g: 196, b: 25, a: 255 },
  red = { r: 224, g: 49, b: 49, a: 255 }
const rgba = (c) =>
  Object.fromEntries(['r', 'g', 'b', 'a'].map((k) => [k, Math.max(0, Math.min(255, Math.round(c[k])))]))
const cubeDistance = (q, n) => q.reduce((s, v, i) => s + Math.max(n.min[i] - v, 0, v - n.max[i]) ** 2, 0)
export function thicknessValues(mesh, limit) {
  const tree = treeOf(mesh),
    normals = mesh.normals?.length === mesh.vertices.length ? mesh.normals : meshNormals(mesh),
    incident = mesh.vertices.map(() => [])
  for (const f of tree.triangles) for (const i of f.ids) incident[i].push(f.n)
  return mesh.vertices.map((p, i) => {
    // A sharp interior meeting angle receives zero thickness by the default 89° definition.
    const adjacent = incident[i]
    if (
      adjacent.some((n, j) =>
        adjacent.slice(j + 1).some((m) => V.dot(n, m) < -Math.cos((89 * Math.PI) / 180)),
      )
    )
      return 0
    const n = normals[i],
      q = new Vector3(...p),
      target = new Vector3()
    const ray = rayHits(tree, p, V.mul(n, -1), 1e-7, limit).find((h) => V.dot(n, h.triangle.n) < 0)
    let best = ray ? ray.k * ray.k : limit * limit,
      found = !!ray
    const visit = (node) => {
      if (!node || cubeDistance(p, node) > best) return
      if (node.children) {
        const [a, b] = node.children
        if (cubeDistance(p, a) < cubeDistance(p, b)) {
          visit(a)
          visit(b)
        } else {
          visit(b)
          visit(a)
        }
        return
      }
      for (const tri of node.rows) {
        if (tri.ids.includes(i) || V.dot(n, tri.n) >= -1e-8) continue
        tri.nativeTriangle ??= new Triangle(...tri.p.map((q) => new Vector3(...q)))
        tri.nativeTriangle.closestPointToPoint(q, target)
        const d = [target.x - p[0], target.y - p[1], target.z - p[2]],
          d2 = V.dot(d, d)
        if (d2 < 1e-14 || d2 >= best || V.dot(n, d) >= 0 || V.dot(tri.n, d) <= 0) continue
        best = d2
        found = true
      }
    }
    visit(tree.root)
    return found ? Math.sqrt(best) : null
  })
}
export function thickness([g, min, max, gradient], p) {
  const mesh = surfaceMesh17(g, p, 0.65, 0.0125),
    tree = treeOf(mesh),
    diagonal = V.dist(tree.root.min, tree.root.max)
  min = Math.max(0, Number(min))
  const d = Math.min(max ?? diagonal, diagonal)
  if (!Number.isFinite(min) || !(d >= min) || gradient?.kind !== 'gh2Gradient')
    throw Error('Calen un gradient i límits de gruix vàlids.')
  const vals = thicknessValues(mesh, d + 0.1),
    upper = max == null ? vals.reduce((s, v) => Math.max(s, v ?? 0), 0) : d
  const gr = { ...gradient, domain: [min, upper] }
  return [
    meshShape({
      ...mesh,
      colours: vals.map((x) => (x == null || x >= upper ? yellow : x <= min ? red : rgba(gradientAt(gr, x)))),
    }),
  ]
}
const roundEven = (x) => {
  const t = Math.floor(x)
  return x - t === 0.5 ? t + (Math.abs(t) % 2) : Math.round(x)
}
export function heatVoxels(mesh, unit) {
  if (!Number.isFinite(unit) || unit < 0.005) throw Error('La unitat de vòxel ha de ser almenys 0,005.')
  const tree = treeOf(mesh),
    lo = tree.root.min.map((v) => roundEven(v / unit) - 1),
    hi = tree.root.max.map((v) => roundEven(v / unit) + 1),
    [nx, ny, nz] = hi.map((n, i) => n - lo[i] + 1),
    total = nx * ny * nz
  if (total > 4000000) throw Error('La resolució tèrmica excedeix quatre milions de vòxels.')
  const dx = ny * nz,
    dy = nz,
    hot = new Uint16Array(total),
    next = new Uint16Array(total),
    index = (x, y, z) => x * dx + y * dy + z
  for (let x = 1; x < nx - 1; x++)
    for (let y = 1; y < ny - 1; y++) {
      const o = [(lo[0] + x) * unit, (lo[1] + y) * unit, (lo[2] - 1) * unit]
      if (
        [0, 1].some((i) => o[i] <= tree.root.min[i] + unit * 1e-10 || o[i] >= tree.root.max[i] - unit * 1e-10)
      )
        continue
      const hits = rayHits(tree, o, [0, 0, 1]),
        zs = []
      for (const h of hits) {
        const z = h.p[2]
        if (!zs.length || Math.abs(z - zs.at(-1)) > unit * 1e-8) zs.push(z)
      }
      for (let j = 1; j < zs.length; j += 2)
        for (
          let k = Math.max(0, roundEven(zs[j - 1] / unit) - lo[2]);
          k <= Math.min(nz - 1, roundEven(zs[j] / unit) - lo[2]);
          k++
        )
          hot[index(x, y, k)] = 65535
    }
  const neighborhood = []
  for (let u = -1; u <= 1; u++)
    for (let v = -1; v <= 1; v++)
      for (let w = -1; w <= 1; w++) if (u || v || w) neighborhood.push(u * dx + v * dy + w)
  let inside = 0
  const interior = []
  for (let i = 0; i < hot.length; i++)
    if (hot[i]) {
      inside++
      if (neighborhood.some((d) => !hot[i + d])) hot[i] = 1
      else interior.push(i)
    }
  if (!inside) throw Error('El volum tèrmic no conté material a aquesta resolució.')
  next.set(hot)
  function blur(a, b) {
    for (const i of interior)
      b[i] = Math.trunc(
        (700 * a[i] + 50 * (a[i - 1] + a[i + 1] + a[i - dy] + a[i + dy] + a[i - dx] + a[i + dx])) / 1000,
      )
  }
  for (let i = 0; i < 500; i++) {
    blur(hot, next)
    blur(next, hot)
    if (i % 5 === 4) {
      let sum = 0
      for (const j of interior) sum += hot[j] - 1
      if (sum / (65534 * inside) < 0.25) break
    }
  }
  function at(p) {
    const q = p.map((v, j) => v / unit - lo[j]),
      a = q.map(Math.floor),
      f = q.map((x, j) => x - a[j])
    let t = 0,
      sum = 0
    for (let u = 0; u < 2; u++)
      for (let v = 0; v < 2; v++)
        for (let w = 0; w < 2; w++) {
          const x = a[0] + u,
            y = a[1] + v,
            z = a[2] + w
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue
          const value = hot[index(x, y, z)],
            weight = (u ? f[0] : 1 - f[0]) * (v ? f[1] : 1 - f[1]) * (w ? f[2] : 1 - f[2])
          if (value && weight > 0) {
            t += (weight * (value - 1)) / 65534
            sum += weight
          }
        }
    return sum ? t / sum : 0
  }
  function grad(p, n) {
    let max = 0,
      last = at(p)
    for (let i = 1; i < 4; i++) {
      const t = Math.max(last, at(V.sub(p, V.mul(n, i * 0.8 * unit))))
      max = Math.max(max, (t - last) / 0.8)
      last = t
    }
    return Math.min(1, max)
  }
  return { at, grad, tree, inside, nx, ny, nz }
}
const inPolygon = (x, y, p) => {
  let inside = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i],
      b = p[j]
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}
function section(field, pl, unit, g) {
  const lines = []
  for (const f of field.tree.triangles) {
    const seg = planeTriangle(f, pl.origin, pl.n, unit * 1e-7)
    if (!seg.coplanar && seg.p.length === 2) lines.push(seg.p)
  }
  if (!lines.length) return null
  const loops = stitchedPaths(lines, unit * 1e-6)
    .filter((v) => v.length >= 4 && V.dist(v[0], v.at(-1)) < unit * 1e-5)
    .map((v) => v.slice(0, -1))
  if (!loops.length) return null
  const proj = (p) => {
      const v = V.sub(p, pl.origin)
      return [V.dot(v, pl.x), V.dot(v, pl.y)]
    },
    parts = loops.map((pts) => pts.map(proj))
  const depth = (poly) => parts.filter((v) => v !== poly && inPolygon(...poly[0], v)).length,
    contours = loops.map((points, i) => ({
      kind: 'gh2Contour',
      points,
      closed: true,
      type: depth(parts[i]) % 2 ? 1 : 0,
    }))
  const all = parts.flat(),
    min = [0, 1].map((k) => Math.min(...all.map((v) => v[k]))),
    max = [0, 1].map((k) => Math.max(...all.map((v) => v[k]))),
    interior = []
  for (let x = min[0] + unit * 0.5; x < max[0]; x += unit * 1.3579)
    for (let y = min[1] + unit * 0.5; y < max[1]; y += unit * 1.3579)
      if (parts.filter((v) => inPolygon(x, y, v)).length % 2)
        interior.push(V.add(pl.origin, V.add(V.mul(pl.x, x), V.mul(pl.y, y))))
  const [m] = triangulate([interior, pl, false, contours]),
    data = m.args[0]
  return meshShape({ ...data, colours: data.vertices.map((v) => rgba(gradientAt(g, field.at(v)))) })
}
export function cooling([g, unit, gradient, fn, planes], p) {
  const mesh = surfaceMesh17(g, p, Math.max(0.35, (unit ?? 0.3) * 2), 0.015),
    tree = treeOf(mesh)
  unit = Math.max(0.005, unit ?? 0.01 * V.dist(tree.root.min, tree.root.max))
  if (gradient?.kind !== 'gh2Gradient') throw Error('La simulació tèrmica necessita un gradient.')
  const field = heatVoxels(mesh, unit),
    ns = mesh.normals?.length === mesh.vertices.length ? mesh.normals : meshNormals(mesh),
    vals = mesh.vertices.map((q, i) => field.grad(q, ns[i]))
  const sort = vals.slice().sort((a, b) => a - b),
    q3 = sort[Math.floor(0.75 * (sort.length - 1))],
    factor = q3 > 0 ? 0.9 / q3 : 0
  const colours = vals.map((x) => rgba(gradientAt(gradient, fn ? functionAt(fn, x) : x * factor)))
  return [
    meshShape({ ...mesh, colours }),
    planes.map((pl) => (pl ? section(field, pl, unit, gradient) : null)),
  ]
}
