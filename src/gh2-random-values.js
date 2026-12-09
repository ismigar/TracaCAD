import { item } from './gh2-archive.js'

const maxInt = 2147483647
const int32 = (n) => Number.isInteger(n) && n >= -2147483648 && n <= maxInt
const check = (valid, why) => {
  if (!valid) throw Error(why)
}
const u64 = (n) => BigInt.asUintN(64, n)
const rotl = (n, k) => u64(n << k) | (n >> (64n - k))

// xoshiro256** and SplitMix64 are the published Blackman–Vigna algorithms.
// The Math.NET adapter takes its double from the upper 53 bits and sign-extends an Int32 seed.
function xoshiro(seed) {
  let key = u64(BigInt(seed))
  const split = () => {
    key = u64(key + 0x9e3779b97f4a7c15n)
    let z = u64((key ^ (key >> 30n)) * 0xbf58476d1ce4e5b9n)
    z = u64((z ^ (z >> 27n)) * 0x94d049bb133111ebn)
    return z ^ (z >> 31n)
  }
  let a = split(),
    b = split(),
    c = split(),
    d = split()
  const next = () => {
    const out = u64(rotl(u64(b * 5n), 7n) * 9n),
      shift = u64(b << 17n)
    c ^= a
    d ^= b
    b ^= c
    a ^= d
    c ^= shift
    d = rotl(d, 45n)
    return out
  }
  return {
    double: () => Number(next() >> 11n) / 9007199254740992,
    integer: (min, max) => {
      const span = max - min + 1
      if (span === 1) return min
      check(span > 0 && span <= maxInt, 'Interval enter GH2 fora de límits.')
      const bits = BigInt(Math.ceil(Math.log2(span)))
      let v
      do {
        v = Number(next() >> (64n - bits))
      } while (v >= span)
      return min + v
    },
  }
}

// Seeded System.Random uses the 55-value subtractive generator in .NET, including on modern runtimes.
export function systemRandom(seed) {
  const values = new Int32Array(56),
    absolute = seed === -2147483648 ? maxInt : Math.abs(seed)
  let current = (161803398 - absolute) | 0,
    next = 1
  values[55] = current
  for (let i = 1; i < 55; i++) {
    const slot = (21 * i) % 55
    values[slot] = next
    next = (current - next) | 0
    if (next < 0) next += maxInt
    current = values[slot]
  }
  for (let pass = 0; pass < 4; pass++)
    for (let i = 1; i <= 55; i++) {
      const diff = (values[i] - values[1 + ((i + 30) % 55)]) | 0
      values[i] = diff < 0 ? diff + maxInt : diff
    }
  let a = 0,
    b = 21
  function sample() {
    a = (a % 55) + 1
    b = (b % 55) + 1
    let n = (values[a] - values[b]) | 0
    if (n === maxInt) n--
    if (n < 0) n += maxInt
    values[a] = n
    return n
  }
  const double = () => sample() * (1 / maxInt)
  return {
    double,
    integer(min, max) {
      const span = max - min + 1
      if (span <= maxInt) return min + Math.floor(double() * span)
      let value = sample()
      if (sample() % 2 === 0) value = -value
      return min + Math.trunc(((value + maxInt - 1) / (2 * maxInt - 1)) * span)
    },
  }
}

export const engine = (algorithm, seed) => {
  check(
    Number.isInteger(algorithm) && algorithm >= 0 && algorithm <= 9 && int32(seed),
    'Algorisme o llavor aleatòria GH2 invàlids.',
  )
  return { kind: 'gh2Random', algorithm, seed }
}
export function generator(e) {
  check(e?.kind === 'gh2Random' && int32(e.seed), 'Cal un generador GH2 amb llavor entera.')
  if (e.algorithm === 1) return xoshiro(e.seed)
  if (e.algorithm === 0) return systemRandom(e.seed)
  throw Error('Algorisme aleatori GH2 sense executor: ' + e.algorithm + '.')
}
export function distribution(type, a, b = 0, c = 0, k = 0) {
  check([a, b, c].every(Number.isFinite) && int32(k), 'Paràmetres estadístics GH2 invàlids.')
  switch (type) {
    case 2:
      check(a <= b, 'Interval de distribució invàlid.')
      break
    case 6:
      check(a < b, 'Cal un interval de semicercle amb amplada positiva.')
      break
    case 34:
      check(a < b && k >= 0, 'Límits o potència de la distribució U invàlids.')
      break
    case 50:
      check(a > 0 && b > 0, 'La forma i l’escala de Gompertz han de ser positives.')
      break
    case 3:
      check(int32(a) && int32(b) && a <= b && b < maxInt, 'Límits enters de distribució invàlids.')
      break
    case 4:
      check(a <= b && b <= c && a < c, 'Cal un mode entre els límits triangulars.')
      break
    case 10:
      check(b >= 0, 'La desviació no pot ser negativa.')
      break
    case 40:
      check(b > 0, 'L’escala ha de ser positiva.')
      break
    case 103:
      check(a >= 0 && a <= 1 && k >= 0, 'Probabilitat o nombre de proves invàlids.')
      break
    default:
      throw Error('Distribució GH2 sense executor: ' + type + '.')
  }
  return { kind: 'gh2Distribution', type, a, b, c, k }
}
export function readRandomValue(type, node) {
  if (!node) return undefined
  const id = item(node, '__ioid')
  const isEngine =
    type === 'Grasshopper2.Types.Random.RandomEngine' && id === '00000000-4208-446c-b1b3-46c97d6e51e4'
  const continuous =
    type === 'Grasshopper2.Types.Random.ContinuousDistribution' && id === '00000000-b4a7-4e81-8c71-899d55d0e8ad'
  const discrete =
    type === 'Grasshopper2.Types.Random.DiscreteDistribution' && id === '00000000-35d9-4ac9-b5ea-a9aa2235396a'
  if (!isEngine && !continuous && !discrete) return undefined
  try {
    if (isEngine) return engine(item(node, 'Algorithm'), item(node, 'Seed'))
    const kind = item(node, 'type')
    if (discrete !== [3, 103].includes(kind))
      throw Error('Tipus de distribució GH2 no admès per aquest arxiu: ' + kind + '.')
    const values = [item(node, 'a'), item(node, 'b'), continuous ? item(node, 'c') : 0, item(node, 'k')]
    if (!values.every(Number.isFinite)) throw Error('Falten camps de la distribució GH2.')
    return distribution(kind, ...values)
  } catch (e) {
    return { kind: 'unavailable', reason: e.message }
  }
}
const normPair = (u, v) => {
  const a = 2 * u - 1,
    b = 2 * v - 1,
    s = a * a + b * b
  if (!s || s >= 1) return []
  const scale = Math.sqrt((-2 * Math.log(s)) / s)
  return [a * scale, b * scale]
}
function blockOfNormals(random) {
  // Math.NET reserves 128 uniforms for a 100-value normal sample. Unused draws affect the following block.
  const draws = Array.from({ length: 128 }, random.double),
    result = []
  for (let i = 0; i < draws.length && result.length < 100; i += 2) result.push(...normPair(draws[i], draws[i + 1]))
  while (result.length < 100) result.push(...normPair(random.double(), random.double()))
  return result
}
// GH2 samples its custom continuous distributions on a grid of 512 probability steps.
// Interior points interpolate neighbouring quantiles. The two tails invert the CDF directly.
const bitView = new DataView(new ArrayBuffer(8))
function signedFloatRank(x) {
  bitView.setFloat64(0, x)
  const bits = bitView.getBigInt64(0)
  return bits < 0 ? -(1n << 63n) - bits : bits
}
function inverse(cdf, lo, hi, p) {
  for (let step = 0; step < 1200; step++) {
    const mid = 0.5 * lo + 0.5 * hi
    if (signedFloatRank(hi) - signedFloatRank(lo) < 32n) return mid
    const v = cdf(mid)
    if (!Number.isFinite(v)) throw Error('La funció de probabilitat GH2 no té un valor finit.')
    if (v < p) lo = mid
    else if (v > p) hi = mid
    else return mid
  }
  throw Error('El quantil GH2 no ha convergit.')
}
function quantileSampler({ type, a, b, k }) {
  const center = 0.5 * a + 0.5 * b,
    radius = 0.5 * (b - a)
  const lo = type === 50 ? 0 : Math.max(-1e9, a),
    hi = type === 50 ? 1e9 : Math.min(1e9, b)
  if (!(lo < hi)) throw Error('La distribució GH2 excedeix el domini de la taula de quantils.')
  const cdf = (x) => {
    if (type === 50) return 1 - Math.exp(-a * (Math.exp(x / b) - 1))
    if (x <= a) return 0
    if (x >= b) return 1
    const t = x - center
    if (type === 34) return 0.5 * (1 + Math.pow(t / radius, 2 * k + 1))
    return (
      0.5 +
      t * Math.sqrt(radius * radius - t * t) * (1 / (Math.PI * radius * radius)) +
      Math.asin(t / radius) / Math.PI
    )
  }
  const from = cdf(lo),
    to = cdf(hi)
  const table = new Map([
    [0, lo],
    [512, hi],
  ])
  function entry(i) {
    if (!table.has(i)) {
      const u = i / 512
      table.set(i, inverse(cdf, lo, hi, (1 - u) * from + u * to))
    }
    return table.get(i)
  }
  return (u) => {
    const pos = u * 512,
      i = Math.floor(pos),
      mix = pos - i
    if (i < 2) return inverse(cdf, entry(0), entry(2), u)
    if (i > 510) return inverse(cdf, entry(510), entry(512), u)
    return mix < 1e-32 ? entry(i) : (1 - mix) * entry(i) + mix * entry(i + 1)
  }
}
export function samples(n, d, rng, discrete = false) {
  check(Number.isInteger(n) && n >= 0 && n <= 100000, 'Comptatge de mostres GH2 fora de límits.')
  if (d?.kind !== 'gh2Distribution') throw Error('Cal una distribució estadística GH2 admesa.')
  const { type, a, b, c, k } = d
  if (discrete !== [3, 103].includes(type)) throw Error('El tipus de distribució no correspon al port GH2.')
  if (type === 10) {
    const out = []
    while (out.length < n) {
      const block = blockOfNormals(rng)
      out.push(...block.slice(0, n - out.length).map((v) => a + b * v))
    }
    return out
  }
  if ([6, 34, 50].includes(type)) {
    const quantile = quantileSampler(d)
    return Array.from({ length: n }, () => quantile(rng.double()))
  }
  if (type === 103) check(n * k <= 5000000, 'La distribució binomial excedeix el pressupost de càlcul.')
  return Array.from({ length: n }, () => {
    if (type === 3) return rng.integer(a, b)
    if (type === 103) {
      let value = 0
      for (let i = 0; i < k; i++) if (rng.double() < a) value++
      return value
    }
    const u = rng.double()
    if (type === 2) return a + (b - a) * u
    if (type === 4)
      return u < (b - a) / (c - a)
        ? a + Math.sqrt(u * ((c - a) * (b - a)))
        : c - Math.sqrt((1 - u) * ((c - a) * (c - b)))
    if (type === 40) return a + b * Math.tan(Math.PI * (u - 0.5))
    throw Error('Mostreig GH2 sense executor: ' + type + '.')
  })
}
