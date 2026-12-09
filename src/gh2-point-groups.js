import { V } from './math.js'
import { plane, point, world, xyz } from './graph-gh2-geometry.js'
import { principal } from './graph-gh2-spatial.js'
import { generator, engine } from './gh2-random-values.js'
import { groupColour } from './gh2-group-palette.js'

/** Branches of the grouped outputs retain the original item indices. */
export function mapTrees(inputs, lists, count, fn, work, params = {}) {
  const rows = inputs.reduce((a, t) => (t.branches.length > a.length ? t.branches : a), []),
    result = Array.from({ length: count }, () => ({ branches: [] }))
  for (const [bi, row] of (rows.length ? rows : [{ path: [0] }]).entries()) {
    const b = inputs.map(
      (t) =>
        t.branches.find((k) => String(k.path) === String(row.path)) ??
        t.branches[Math.min(bi, t.branches.length - 1)],
    )
    if (b.some((r, i) => !lists.includes(i) && !r?.items?.length)) continue
    const iterations = Math.max(1, ...b.map((v, i) => (lists.includes(i) ? 0 : v.items.length)))
    for (let it = 0; it < iterations; it++) {
      const args = b.map((v, i) =>
        lists.includes(i) ? (v?.items ?? []) : v.items[Math.min(it, v.items.length - 1)],
      )
      const values = fn(args, params),
        prefix = iterations > 1 ? [...row.path, it] : row.path
      for (const [i, branches] of values.entries())
        for (const out of branches)
          result[i].branches.push({ path: [...prefix, ...out.path], items: out.items })
      work.consume(1)
    }
  }
  return result
}
const flat = (items) => [{ path: [], items }]
function groupsOut(points, groups) {
  const ranking = groups.map((g, i) => [g.length, i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]),
    ranks = new Map(ranking.map(([, i], r) => [i, r]))
  const colored = groups.map((ids, i) => ({
    path: [i],
    items: ids.map((j) => ({
      ...points[j],
      gh2Meta: { ...points[j].gh2Meta, 'Display·Colour': groupColour(ranks.get(i)) },
    })),
  }))
  return [colored, groups.map((items, i) => ({ path: [i], items }))]
}
function grid([items, size, base]) {
  if (!(size > 0)) throw Error('La mida de cel·la ha de ser positiva.')
  const pts = items.filter(Boolean).map(xyz)
  if (!base && pts.length >= 3) {
    const { center, dirs } = principal(pts)
    base = { kind: 'plane', origin: center, x: dirs[0], y: dirs[1], n: dirs[2] }
  }
  const pl = plane(base ?? world),
    groups = new Map()
  for (const [i, item] of items.entries())
    if (item != null) {
      const d = V.sub(xyz(item), pl.origin),
        cell = [pl.x, pl.y, pl.n].map((dir) => Math.floor(V.dot(dir, d) / size)).join(',')
      if (!groups.has(cell)) groups.set(cell, [])
      groups.get(cell).push(i)
    }
  return groupsOut(items, [...groups.values()])
}
function nearby(points, radius) {
  if (!(radius > 0) || points.length > 12000)
    throw Error('Radi o comptatge de punts de veïnatge invàlid.')
  const cells = new Map(),
    keys = points.map((p) => p?.map((v) => Math.floor(v / radius)))
  keys.forEach((k, i) => {
    if (k) {
      const s = k.join(',')
      if (!cells.has(s)) cells.set(s, [])
      cells.get(s).push(i)
    }
  })
  return (i) => {
    const k = keys[i],
      near = []
    if (!k) return near
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const s = [k[0] + a, k[1] + b, k[2] + c].join(',')
          for (const j of cells.get(s) ?? []) if (V.dist(points[i], points[j]) <= radius) near.push(j)
        }
    return near.sort((a, b) => a - b)
  }
}
function density([items, radius, min]) {
  if (!(Number.isInteger(min) && min > 0)) throw Error('El nombre mínim de punts ha de ser positiu.')
  const points = items.map((p) => (p == null ? null : xyz(p))),
    near = nearby(points, radius),
    labels = new Int32Array(points.length),
    groups = []
  for (let i = 0; i < points.length; i++) {
    if (labels[i] || !points[i]) continue
    const ns = near(i)
    if (ns.length < min) {
      labels[i] = -1
      continue
    }
    const group = [i],
      id = groups.length + 1,
      queue = ns.filter((j) => j !== i)
    groups.push(group)
    labels[i] = id
    for (let at = 0; at < queue.length; at++) {
      const j = queue[at]
      if (labels[j] === -1) {
        labels[j] = id
        group.push(j)
      } else if (!labels[j]) {
        labels[j] = id
        group.push(j)
        const n = near(j)
        if (n.length >= min) for (const v of n) if (labels[v] <= 0) queue.push(v)
      }
      if (queue.length > 2000000) throw Error('Massa veïnatges per agrupar.')
    }
  }
  const outliers = items.map((_, i) => i).filter((i) => labels[i] === -1)
  return [...groupsOut(items, groups), flat(outliers.map((i) => items[i])), flat(outliers)]
}
function chain([items, radius]) {
  const points = items.map((p) => (p == null ? null : xyz(p))),
    near = nearby(points, radius),
    unused = new Set(items.map((_, i) => i).filter((i) => points[i])),
    groups = []
  for (let i = points.length - 1; i >= 0; i--) {
    if (!unused.delete(i)) continue
    const group = [i]
    for (let k = 0; k < group.length; k++) {
      const neighbours = near(group[k])
      for (let j = neighbours.length - 1; j >= 0; j--) {
        const h = neighbours[j]
        if (unused.delete(h)) group.push(h)
      }
    }
    groups.push(group)
  }
  return groupsOut(items, groups)
}
function kmeans([items, k, seeds, rng]) {
  const ids = items.map((_, i) => i).filter((i) => items[i] != null),
    pts = ids.map((i) => xyz(items[i])),
    random = generator(rng?.kind === 'gh2Random' ? rng : engine(1, Number(rng ?? 0)))
  if (!Number.isInteger(k) || k < 1 || k > pts.length || pts.length * k > 1500000)
    throw Error('Nombre de grups K-means invàlid.')
  let centers = (seeds ?? []).filter(Boolean).slice(0, k).map(xyz)
  if (!centers.length) centers.push(pts[random.integer(0, pts.length - 1)])
  const sq = (a, b) => V.dot(V.sub(a, b), V.sub(a, b)),
    dist = pts.map((p) => Math.min(...centers.map((c) => sq(p, c))))
  while (centers.length < k) {
    const target = random.double() * dist.reduce((s, x) => s + x, 0)
    let j = 0,
      acc = dist[0]
    while (j < dist.length - 1 && acc < target) acc += dist[++j]
    centers.push(pts[j])
    for (let i = 0; i < pts.length; i++) dist[i] = Math.min(dist[i], sq(pts[i], pts[j]))
  }
  let groups, old
  for (let run = 0; run < 200; run++) {
    groups = centers.map(() => [])
    const labels = pts.map((p, i) => {
      let best = 0,
        d = Infinity
      for (let j = 0; j < centers.length; j++) {
        const e = sq(centers[j], p)
        if (e < d) {
          best = j
          d = e
        }
      }
      groups[best].push(ids[i])
      return best
    })
    if (old && labels.every((v, i) => v === old[i])) break
    centers = groups.map((g, i) =>
      g.length
        ? g.reduce((s, j) => V.add(s, V.mul(xyz(items[j]), 1 / g.length)), [0, 0, 0])
        : centers[i],
    )
    old = labels
    if (run === 199) throw Error('K-means no ha convergit.')
  }
  const active = groups.map((g, i) => [g, centers[i]]).filter(([g]) => g.length)
  return [
    ...groupsOut(
      items,
      active.map((v) => v[0]),
    ),
    flat(active.map(([, c]) => point(c))),
  ]
}
export const groupTreeOps = {
  gh2PointGroupByGrid: (ts, p, w) => mapTrees(ts, [0], 2, grid, w),
  gh2PointGroupByDensity: (ts, p, w) => mapTrees(ts, [0], 4, density, w),
  gh2PointGroupByChain: (ts, p, w) => mapTrees(ts, [0], 2, chain, w),
  gh2PointGroupByKMeans: (ts, p, w) => mapTrees(ts, [0, 2], 3, kmeans, w),
}
export function planeGroups([p, planes]) {
  return [p, planes.map((pl) => (V.dot(V.sub(xyz(p), pl.origin), pl.n) >= 0 ? 'A' : 'B')).join('')]
}
