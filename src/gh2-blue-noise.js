import { ldbnTable } from './gh2-ldbn-tables.js'
// Ahmed et al., Low-Discrepancy Blue Noise Sampling, SIGGRAPH Asia 2016.
// The signed ratio and rectangular dimensions match the point distribution exposed by Rhino 9.
const reverse = Uint8Array.from({ length: 256 }, (_, i) => {
  let r = 0
  for (let b = 0; b < 8; b++) {
    r = (r << 1) | (i & 1)
    i >>>= 1
  }
  return r
})
const phi = (i) =>
  (reverse[i & 255] * 65536 + reverse[(i >>> 8) & 255] * 256 + reverse[(i >>> 16) & 255]) / 16777216
export function blueNoise(n, ordered, x0, y0, x1, y1) {
  const w = x1 - x0,
    h = y1 - y0,
    ratio = w / h
  if (!(w > 0 && h > 0 && Number.isSafeInteger(n) && n >= 0))
    throw Error('El domini de mostreig blau és invàlid.')
  const nx = Math.floor(Math.sqrt(n * ratio)),
    ny = Math.floor(Math.sqrt(n / ratio)),
    table = ldbnTable(ordered ? 'BNOT' : 'STEP'),
    points = []
  if (nx * ny > 300000) throw Error('El mostreig blau excedeix el límit local.')
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const code = table[(y & 127) * 128 + (x & 127)],
        u = phi((y & ~15) + (code & 15)),
        v = phi((x & ~15) + (code >>> 4))
      points.push([x0 + (w * (x + u)) / nx, y0 + (h * (y + v)) / ny])
    }
  return points
}
// Partition both arrays on the same pivot. Native output preserves the partition's order.
function select(points, keys, k) {
  const swap = (i, j) => {
    ;[keys[i], keys[j]] = [keys[j], keys[i]]
    ;[points[i], points[j]] = [points[j], points[i]]
  }
  let lo = 0,
    hi = keys.length - 1
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2)
    if (keys[mid] < keys[lo]) swap(lo, mid)
    if (keys[hi] < keys[lo]) swap(lo, hi)
    if (keys[mid] < keys[hi]) swap(mid, hi)
    const pivot = keys[hi]
    let a = lo,
      b = hi - 1
    for (;;) {
      while (keys[a] < pivot) a++
      while (b > lo && keys[b] > pivot) b--
      if (a >= b) break
      swap(a++, b--)
    }
    swap(a, hi)
    if (a === k) break
    if (a < k) lo = a + 1
    else hi = a - 1
  }
}
export function bluePattern(n, ordered, width, height, disc) {
  if (n === 0) return []
  const x0 = disc ? -1 : 0,
    y0 = disc ? -1 : 0,
    x1 = disc ? 1 : width,
    y1 = disc ? 1 : height
  let size = (disc ? Math.floor(((n * 4) / Math.PI) * 1.15) : Math.floor(n * 1.25)) + 25,
    source
  for (let attempts = 0; attempts < 30; attempts++) {
    source = blueNoise(size, ordered, x0, y0, x1, y1)
    if (source.length >= n) break
    size = Math.max(Math.floor(size * 1.25), size + 25)
  }
  if (source.length < n) throw Error('No s’han pogut obtenir els punts de mostreig blau.')
  if (source.length === n) return source
  const radius = source.map(([x, y]) => (disc ? Math.hypot(x, y) : Math.max(x / width, y / height)))
  select(source, radius, n - 1)
  const ref = radius[n - 1]
  return source.slice(0, n).map(([x, y]) => [x / ref, y / ref])
}
