import { at, shape } from './graph-gh2-geometry.js'
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
const outside = (p, c) => !c || d2(p, c) > c[2] ** 2 + 1e-10
function diameter(p, q) {
  return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.sqrt(d2(p, q)) / 2]
}
function circle3(a, b, c) {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    cx = c[0] - a[0],
    cy = c[1] - a[1],
    den = 2 * (bx * cy - by * cx)
  if (Math.abs(den) < 1e-13)
    return [diameter(a, b), diameter(a, c), diameter(b, c)].sort((a, b) => b[2] - a[2])[0]
  const bb = bx * bx + by * by,
    cc = cx * cx + cy * cy,
    x = (cy * bb - by * cc) / den,
    y = (bx * cc - cx * bb) / den
  return [a[0] + x, a[1] + y, Math.hypot(x, y)]
}
function enclosing(points) {
  // Shuffle deterministically before the incremental minimum-enclosing-circle algorithm.
  const pts = points.slice()
  let seed = 518513
  for (let i = pts.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = seed % (i + 1)
    ;[pts[i], pts[j]] = [pts[j], pts[i]]
  }
  let disk
  for (let i = 0; i < pts.length; i++)
    if (outside(pts[i], disk)) {
      disk = [...pts[i], 0]
      for (let j = 0; j < i; j++)
        if (outside(pts[j], disk)) {
          disk = diameter(pts[i], pts[j])
          for (let k = 0; k < j; k++) if (outside(pts[k], disk)) disk = circle3(pts[i], pts[j], pts[k])
        }
    }
  if (pts.some((p) => outside(p, disk)))
    throw Error('No s’ha pogut encerclar la distribució dels cercles.')
  return disk
}
export function packDisc([m, g, mode]) {
  const n = Math.abs(m)
  if (g?.op !== 'Circle' || !Number.isSafeInteger(n) || n > 30000 || !(g.args[1] > 0))
    throw Error('Domini o nombre de cercles invàlid.')
  if (!n) return [[], 0]
  if (n === 1) return [[g], 1]
  if (![2, 3].includes(mode))
    throw Error('El patró d’empaquetament de cercles GH2 ' + mode + ' no està disponible.')
  const s = mode === 2 ? Math.ceil(Math.sqrt(n)) : Math.ceil(Math.sqrt(n / 3)),
    raw = []
  for (let i = -s; i <= s; i++) {
    const lo = mode === 2 ? -s : Math.max(-s, -i - s),
      hi = mode === 2 ? s : Math.min(s, -i + s)
    for (let j = lo; j <= hi; j++) raw.push(mode === 2 ? [i * 2, j * 2] : [2 * i + j, Math.sqrt(3) * j])
  }
  raw.sort((a, b) => Math.hypot(a[0] - 0.1, a[1] - 0.2) - Math.hypot(b[0] - 0.1, b[1] - 0.2))
  const pts = raw.slice(0, n)
  const support = pts.map(([x, y]) => {
    const h = Math.hypot(x, y)
    return h > 1e-6 ? [x + x / h, y + y / h] : [1, 0]
  })
  const enc =
    n === 2
      ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, 1 + Math.sqrt(d2(...pts)) / 2]
      : enclosing(support)
  const pl = { ...g.plane, origin: g.args[0] },
    ratio = g.args[1] / enc[2]
  return [
    pts.map(([x, y]) => {
      const center = at(pl, (x - enc[0]) * ratio, (y - enc[1]) * ratio)
      return shape('Circle', [center, ratio], { ...pl, origin: center })
    }),
    n / enc[2] ** 2,
  ]
}
