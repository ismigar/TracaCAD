import { generator, samples } from './gh2-random-values.js'
import { V } from './math.js'
import { point, xyz } from './graph-gh2-geometry.js'

const base = (v) => (v?.kind === 'gh2Datum' ? v.value : v)
const withMeta = (v, source) =>
  source?.gh2Meta ? { kind: 'gh2Datum', value: v, gh2Meta: source.gh2Meta } : v
const even = (v) => (v % 1 === 0.5 ? 2 * Math.round(v / 2) : Math.round(v))
const limit = (n, max) => {
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw Error('Comptatge estadístic GH2 fora de límits.')
  return n
}

function smooth([data, radius, method, inclusive, edges]) {
  radius = limit(Math.abs(radius), 20000)
  if (!radius || !method) return [data]
  if (![1, 2, 3, 4].includes(method) || ![0, 1, 2].includes(edges) || data.length * radius > 20_000_000)
    throw Error('Mètode, límit o mida del filtre numèric GH2 no admès.')
  const sigma = radius / 3
  const weights = Array.from({ length: radius }, (_, i) =>
    method === 2
      ? Math.fround(Math.exp((-i * i) / (2 * sigma * sigma)) / (Math.sqrt(2 * Math.PI) * sigma))
      : method === 3
        ? radius - i
        : 1,
  )
  if (method === 2 || method === 3) {
    const total = weights.reduce((sum, value) => Math.fround(sum + value), 0)
    const scale = Math.fround(1 / total)
    for (let i = 0; i < weights.length; i++) weights[i] = Math.fround(weights[i] * scale)
  }
  const values = data.map(base)
  const size = data.length
  const get = (i) => {
    if (i >= 0 && i < size) return values[i]
    if (edges === 1) return values[Math.max(0, Math.min(size - 1, i))]
    if (edges === 2) return values[((i % size) + size) % size]
  }
  return [
    values.map((x, i) => {
      if (x == null) return null
      if (!Number.isFinite(x)) throw Error('El filtre necessita una llista numèrica.')
      const selected = []
      let sum = 0,
        total = 0
      const add = (v, w) => {
        if (v == null || !Number.isFinite(v)) return
        if (method === 4) selected.push(v)
        else {
          sum += w * v
          total += w
        }
      }
      if (inclusive) add(x, weights[0])
      for (let j = 1; j < (method === 4 ? radius + 1 : radius); j++) {
        add(get(i - j), weights[j])
        add(get(i + j), weights[j])
      }
      if (method === 4) {
        selected.sort((a, b) => a - b)
        const n = selected.length
        return n ? withMeta((selected[(n - 1) >> 1] + selected[n >> 1]) / 2, data[i]) : null
      }
      return total ? withMeta(sum / total, data[i]) : null
    }),
  ]
}
function shake([data, vigour, rng]) {
  if (!Number.isFinite(vigour)) throw Error('El vigor ha de ser finit.')
  const n = data.length,
    indices = data.map((_, i) => i)
  if (n >= 2 && vigour > 0) {
    const spread = Math.min(n, even(n * vigour)),
      random = generator(rng)
    const keys = indices.map((i) => {
      const a = Math.max(0, i - spread),
        b = Math.min(n, i + spread)
      return a === b ? a : random.integer(a, b - 1)
    })
    // Array.Sort uses the reference IntrospectiveSort, including its order of equal keys.
    sortKeyMap(keys, indices)
  }
  return [indices.map((i) => data[i]), indices]
}
function sortKeyMap(keys, map) {
  const swap = (a, b) => {
    ;[keys[a], keys[b]] = [keys[b], keys[a]]
    ;[map[a], map[b]] = [map[b], map[a]]
  }
  function sort(lo, hi, depth) {
    while (hi > lo) {
      const size = hi - lo + 1
      if (size <= 16) {
        if (size <= 3) {
          if (keys[lo] > keys[lo + 1]) swap(lo, lo + 1)
          if (size === 3) {
            if (keys[lo] > keys[hi]) swap(lo, hi)
            if (keys[lo + 1] > keys[hi]) swap(lo + 1, hi)
          }
          return
        }
        for (let i = lo + 1; i <= hi; i++)
          for (let j = i; j > lo && keys[j] < keys[j - 1]; j--) swap(j, j - 1)
        return
      }
      if (depth-- === 0) {
        function down(i, n) {
          while (2 * i <= n) {
            let j = 2 * i
            if (j < n && keys[lo + j - 1] < keys[lo + j]) j++
            if (keys[lo + i - 1] >= keys[lo + j - 1]) break
            swap(lo + i - 1, lo + j - 1)
            i = j
          }
        }
        for (let i = size >> 1; i >= 1; i--) down(i, size)
        for (let i = size; i > 1; i--) {
          swap(lo, lo + i - 1)
          down(1, i - 1)
        }
        return
      }
      const mid = lo + ((hi - lo) >> 1)
      if (keys[lo] > keys[mid]) swap(lo, mid)
      if (keys[lo] > keys[hi]) swap(lo, hi)
      if (keys[mid] > keys[hi]) swap(mid, hi)
      const pivot = keys[mid]
      swap(mid, hi - 1)
      let left = lo,
        right = hi - 1
      while (true) {
        while (keys[++left] < pivot) {}
        while (pivot < keys[--right]) {}
        if (left >= right) break
        swap(left, right)
      }
      swap(left, hi - 1)
      sort(left + 1, hi, depth)
      hi = left - 1
    }
  }
  sort(0, keys.length - 1, 2 * (1 + Math.floor(Math.log2(keys.length || 1))))
}
function cycle([ps, mode]) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 10)
    throw Error('Mètrica de cicle de punts GH2 desconeguda.')
  if (ps.length < 2 || mode === 0) return [ps]
  const pts = ps.map((p) => (p == null ? null : xyz(p))),
    valid = pts.filter(Boolean)
  if (valid.length < 2) return [ps]
  const center = V.mul(
    valid.reduce((a, b) => V.add(a, b), [0, 0, 0]),
    1 / valid.length,
  )
  const coords = pts.map((p, i) => {
    if (!p) return Infinity
    if (mode <= 3) return p[mode - 1]
    if (mode <= 6) return -p[mode - 4]
    if (mode >= 9) return (mode === 10 ? 1 : -1) * V.dist(p, center)
    if (valid.length !== pts.length)
      throw Error('La mètrica angular requereix una seqüència de punts completa.')
    const a = V.unit(V.sub(pts[(i + pts.length - 1) % pts.length], p)),
      b = V.unit(V.sub(pts[(i + 1) % pts.length], p))
    return (mode === 7 ? -1 : 1) * V.dot(a, b)
  })
  let k = 0
  for (let i = 1; i < coords.length; i++) if (coords[i] < coords[k]) k = i
  return [[...ps.slice(k), ...ps.slice(0, k)]]
}
function logGamma(v) {
  // Lanczos' approximation, applied to positive alpha parameters.
  const a = [
    676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ]
  if (v < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * v)) - logGamma(1 - v)
  const z = v - 1,
    t = z + 7.5
  return (
    0.5 * Math.log(2 * Math.PI) +
    (z + 0.5) * Math.log(t) -
    t +
    Math.log(a.reduce((s, c, i) => s + c / (z + i + 1), 0.9999999999998099))
  )
}
function dirichlet([n, t, alpha, beta, gamma, rng]) {
  limit(n, 100000)
  const abc = [alpha, beta, gamma]
  if (
    t?.gh2Type !== 'triangle' ||
    !abc.every((v) => v >= 0 && Number.isFinite(v)) ||
    !abc.some((v) => v > 1e-9)
  )
    throw Error('Cal un triangle i tres coeficients Dirichlet vàlids.')
  const random = generator(rng),
    [a, b, c] = t.points,
    ab = V.sub(b, a),
    ac = V.sub(c, a)
  const offsets = abc.map((v) => (v > 1e-9 ? Math.log(v) + logGamma(v) : 0))
  return [
    Array.from({ length: n }, () => {
      const logs = abc.map((v, i) => (v <= 1e-9 ? -1000 : (Math.log(random.double()) + offsets[i]) / v))
      const hi = Math.max(...logs),
        w = logs.map((x) => Math.exp(x - hi)),
        total = w.reduce((x, y) => x + y, 0)
      return point(V.add(a, V.add(V.mul(ab, w[1] / total), V.mul(ac, w[2] / total))))
    }),
  ]
}
export const statisticsOps = {
  gh2SmoothNumbers: smooth,
  gh2ShakeList: shake,
  gh2CyclePoints: cycle,
  gh2DirichletDistribution: dirichlet,
}
export const statisticsTrees = {
  gh2FlipTree([source, index]) {
    const values = index.branches.flatMap((v) => v.items),
      which = values[0]
    if (values.length !== 1 || !Number.isSafeInteger(which))
      throw Error('Cal un únic índex de coordenada per girar l’arbre.')
    const rows = new Map()
    for (const br of source.branches) {
      const k = Math.min(br.path.length - 1, Math.max(0, which))
      if (k < 0) throw Error('Un camí buit no admet transposició.')
      for (const [i, v] of br.items.entries()) {
        const path = [...br.path],
          j = path[k]
        path[k] = i
        const key = path.join(';')
        if (!rows.has(key)) rows.set(key, { path, items: [] })
        const row = rows.get(key)
        if (j > 100000) throw Error('L’índex de l’arbre transposat supera el límit.')
        row.items[j] = v
      }
    }
    const branches = [...rows.values()].sort((a, b) => {
      for (let i = 0; i < Math.min(a.path.length, b.path.length); i++)
        if (a.path[i] !== b.path[i]) return a.path[i] - b.path[i]
      return a.path.length - b.path.length
    })
    return [{ branches: branches.map((b) => ({ ...b, items: Array.from(b.items, (v) => v ?? null) })) }]
  },
  gh2RandomNumberTree([t, d, r]) {
    const only = (v) => {
      const vals = v.branches.flatMap((b) => b.items)
      if (vals.length !== 1) throw Error('Cal una sola distribució i un generador per arbre.')
      return base(vals[0])
    }
    const vals = samples(
      t.branches.reduce((s, b) => s + b.items.length, 0),
      only(d),
      generator(only(r)),
    )
    let i = 0
    return [
      {
        branches: t.branches.map((b) => ({
          path: [...b.path],
          items: b.items.map((v) => {
            const q = vals[i++]
            return v == null ? null : withMeta(q, v)
          }),
        })),
      },
    ]
  },
}
