import { generator, engine } from './gh2-random-values.js'
import { point, at } from './graph-gh2-geometry.js'

function relax(pts, axes) {
  const extents = axes.map((a) => a[1] - a[0]),
    volume = extents.reduce((a, b) => a * b),
    distance = 1.5 * Math.cbrt(volume / ((pts.length * 4 * Math.PI) / 3))
  if (distance <= 0) throw Error('La caixa de distribució ha de tenir volum.')
  const max = 0.5 * distance,
    cell = (p) => p.map((x) => Math.floor(x / distance)),
    grid = new Map()
  for (const [i, p] of pts.entries()) {
    const key = cell(p).join()
    if (!grid.has(key)) grid.set(key, [])
    grid.get(key).push(i)
  }
  return pts.map((p, i) => {
    const [a, b, c] = cell(p),
      neighbours = []
    for (let x = a - 1; x <= a + 1; x++)
      for (let y = b - 1; y <= b + 1; y++)
        for (let z = c - 1; z <= c + 1; z++) {
          const ids = grid.get([x, y, z].join())
          if (!ids) continue
          for (const j of ids) {
            if (i === j) continue
            const q = pts[j],
              d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
            if (d >= 1e-8 && d <= distance) neighbours.push([j, d])
          }
        }
    neighbours.sort((a, b) => a[1] - b[1] || a[0] - b[0])
    const v = [0, 0, 0]
    for (const [j, d] of neighbours.slice(0, 12)) {
      const step = Math.fround((distance - d) / distance) / d
      for (let k = 0; k < 3; k++) v[k] += (p[k] - pts[j][k]) * step
    }
    const l = Math.hypot(...v),
      scale = l > max ? max / l : 1
    return p.map((x, k) => Math.max(axes[k][0], Math.min(axes[k][1], x + scale * v[k])))
  })
}
export function populateBox([box, n, mode]) {
  if (box?.op !== 'DomainBox' || !Number.isSafeInteger(n) || n < 0 || n > 30000)
    throw Error('Cal una caixa i un comptatge de punts vàlids.')
  if (![0, 1, 2].includes(mode)) throw Error('Algorisme de distribució de caixa GH2 no admès.')
  if (!n) return [[]]
  const axes = box.args.map((a) => [Math.min(...a), Math.max(...a)]),
    r = generator(engine(1, 0)),
    r7 = generator(engine(1, 7))
  const chunks = axes.map(([lo, hi], i) =>
    Array.from({ length: n }, () => (i === 0 ? r : r7).double() * (hi - lo) + lo),
  )
  let ps = Array.from({ length: n }, (_, i) => chunks.map((a) => a[i]))
  for (let j = 0; j < [0, 2, 20][mode]; j++) ps = relax(ps, axes)
  return [ps.map((p) => point(at(box.plane, ...p)))]
}
