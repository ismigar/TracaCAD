import {bluePattern} from './gh2-blue-noise.js'
import { engine, generator, distribution, samples } from './gh2-random-values.js'

const tau = 2 * Math.PI
const unitSquareStep = 0.6180339887498948
const world = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const defaultEngine = engine(1, 0)

function count(n) {
  if (!Number.isInteger(n) || n > 100000) throw Error('El comptatge GH2 supera el límit o no és enter.')
  return Math.max(0, n)
}
const sequence = (n, fn) => Array.from({ length: count(n) }, (_, i) => fn(i))
const xyz = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
function frame(p) {
  if (![p?.origin, p?.x, p?.y, p?.n].every(xyz)) throw Error('Cal un pla GH2 amb eixos vàlids.')
  return p
}
function point(p, x, y, z = 0) {
  return { kind: 'point', p: p.origin.map((v, i) => v + x * p.x[i] + y * p.y[i] + z * p.n[i]) }
}
function interval(d) {
  const ends = Array.isArray(d) ? [...d] : [d?.min, d?.max]
  if (ends.length !== 2 || !ends.every(Number.isFinite)) throw Error('Cal un interval GH2 vàlid.')
  return ends
}
const lerp = ([a, b], u) => (1 - u) * a + u * b
function rectangular(shape, increasing) {
  if (shape?.op === 'Move' && xyz(shape.args?.[1])) {
    const place = rectangular(shape.args[0], increasing),
      offset = shape.args[1]
    return (u, v) => {
      const p = place(u, v)
      return { kind: 'point', p: p.p.map((x, i) => x + offset[i]) }
    }
  }
  if (shape?.gh2Type !== 'rectangle') throw Error('Cal un rectangle GH2.')
  const p = frame(shape.plane),
    x = interval(shape.x),
    y = interval(shape.y)
  if (increasing) {
    x.sort((a, b) => a - b)
    y.sort((a, b) => a - b)
  }
  return (u, v) => point(p, lerp(x, u), lerp(y, v))
}
function radial(shape, kind, scaleOrigin = false) {
  if (shape?.op !== kind || !Number.isFinite(shape.args?.[1]) || shape.args[1] <= 0)
    throw Error(kind === 'Sphere' ? 'Cal una esfera vàlida.' : 'Cal un cercle vàlid.')
  const center = shape.args[0]?.p ?? shape.args[0],
    radius = shape.args[1]
  if (!xyz(center)) throw Error('Centre geomètric GH2 invàlid.')
  // PopulateOnSphere composes Scale * PlaneToPlane. The other components apply the scale locally.
  const p = frame({ ...(shape.plane ?? world), origin: scaleOrigin ? center.map((v) => v * radius) : center })
  return (x, y, z = 0) => point(p, x * radius, y * radius, z * radius)
}
function boxPoint(box) {
  if (box?.op !== 'DomainBox' || box.args.length !== 3) throw Error('Cal una caixa GH2.')
  const axes = box.args.map(interval),
    p = frame(box.plane)
  return (x, y, z) => point(p, lerp(axes[0], x), lerp(axes[1], y), lerp(axes[2], z))
}
const positive = (value) => {
  if (typeof value !== 'number') throw Error('Cal una magnitud numèrica GH2.')
  return Number.isNaN(value) ? 1e-6 : Math.max(1e-6, value)
}
const roundEven = (x) => {
  const lo = Math.floor(x)
  return x - lo === 0.5 ? (lo % 2 === 0 ? lo : lo + 1) : Math.round(x)
}
function widened(a, b) {
  const [lo, hi] = interval([a, b]).sort((x, y) => x - y)
  const extra = Math.max(0, 1e-12 - (hi - lo)) * 0.5
  return [lo - extra, hi + extra]
}
function triangular(a, mode, c) {
  const [lo, hi] = widened(a, c)
  return distribution(4, lo, Math.max(lo, Math.min(mode, hi)), hi)
}
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
function asDistribution(value, discrete = false) {
  if (value?.kind === 'gh2Distribution') {
    if (discrete && value.type === 2) return distribution(3, roundEven(value.a), roundEven(value.b))
    return value
  }
  if (typeof value === 'number' || value?.kind === 'domain') {
    const [lo, hi] = interval(typeof value === 'number' ? [0, value] : value).sort((a, b) => a - b)
    return discrete ? distribution(3, roundEven(lo), roundEven(hi)) : distribution(2, lo, hi)
  }
  if (typeof value === 'string') {
    const range = /^\s*(\S+)\s+to\s+(\S+)\s*$/i.exec(value)
    if (range && range.slice(1).every((v) => decimal.test(v))) {
      const [lo, hi] = range.slice(1).map(Number)
      if (discrete && ![lo, hi].every(Number.isInteger))
        throw Error('Calen límits enters en una distribució discreta escrita.')
      return distribution(discrete ? 3 : 2, lo, hi)
    }
    const call = /^\s*([a-z]+)\s*\(([^()]*)\)\s*$/i.exec(value)
    if (call) {
      const words = call[2].split(',').map((v) => v.trim()),
        [a, b, c] = words.map(Number)
      if (words.every((v) => decimal.test(v))) {
        const name = call[1].toLowerCase()
        if (name === 'uniform' && words.length === 2) return distribution(discrete ? 3 : 2, a, b)
        if (discrete && name === 'binomial' && words.length === 2) return distribution(103, b, 0, 0, a)
        if (!discrete && words.length === 2 && ['normal', 'gaussian', 'gauss'].includes(name))
          return distribution(10, a, b)
        if (!discrete && words.length === 2 && name === 'cauchy') return distribution(40, a, b)
        // The text signature is (minimum, maximum, mode); the component's mode is its middle port.
        if (!discrete && words.length === 3 && name === 'triangular') return distribution(4, a, c, b)
      }
    }
  }
  throw Error('Cal una distribució estadística GH2 convertible.')
}
function asEngine(v) {
  if (v === undefined) return defaultEngine
  if (v?.kind === 'gh2Random') return v
  if (Number.isFinite(v)) {
    const whole = Math.trunc(v)
    if (!Number.isSafeInteger(whole)) throw Error('La llavor GH2 excedeix la precisió entera disponible.')
    return engine(1, whole >= -2147483648 && whole <= 2147483647 ? whole : whole % 2147483647)
  }
  throw Error('Cal un generador aleatori GH2.')
}
function draw(n, value, source, discrete = false) {
  const size = count(n)
  if (!size) return []
  return samples(size, asDistribution(value, discrete), generator(asEngine(source)), discrete)
}
function polar([n, plane, dist, source]) {
  const size = count(n)
  if (!size) return [[]]
  const p = frame(plane),
    e = asEngine(source),
    angles = generator(engine(e.algorithm, ~e.seed))
  return [
    draw(size, dist, e).map((radius) => {
      const a = tau * angles.double()
      return point(p, radius * Math.cos(a), radius * Math.sin(a))
    }),
  ]
}
function cartesian([n, plane, dx, dy, dz, source]) {
  const size = count(n)
  if (!size) return [[]]
  const p = frame(plane),
    e = asEngine(source)
  // The independent y and z streams use the 300th/301st and 500th/501st primes.
  const ySeed = (Math.imul(e.seed, 1987) + 1993) | 0,
    zSeed = (Math.imul(e.seed, 3571) + 3581) | 0
  const x = draw(size, dx, e),
    y = draw(size, dy, engine(e.algorithm, ySeed)),
    z = draw(size, dz, engine(e.algorithm, zSeed))
  return [sequence(size, (i) => point(p, x[i], y[i], z[i]))]
}
function pointsInBox([n, box, source]) {
  const size = count(n)
  if (!size) return [[]]
  const random = generator(asEngine(source)),
    place = boxPoint(box)
  return [sequence(size, () => place(random.double(), random.double(), random.double()))]
}
function fibonacci(i, n) {
  const u = i * unitSquareStep
  return [u - Math.floor(u), i * (1 / n)]
}
function disc(u, v) {
  const a = tau * u,
    r = Math.sqrt(v)
  return [r * Math.cos(a), r * Math.sin(a)]
}
function sphere(i, n) {
  const a = (tau * i) / 1.618033988749895,
    polar = Math.acos(1 - (2 * (i + 0.5)) / n)
  return [Math.cos(a) * Math.sin(polar), Math.sin(a) * Math.sin(polar), Math.cos(polar)]
}
function relaxedRectangle(place, n, iterations) {
  const origin = place(0, 0).p
  const distance = (q) => Math.hypot(...q.p.map((x, i) => x - origin[i]))
  const width = distance(place(1, 0)),
    height = distance(place(0, 1))
  const radius = 1.5 * Math.sqrt((width * height) / (n * Math.PI))
  if (!(radius > 0) || !Number.isFinite(radius))
    throw Error('La relaxació necessita un rectangle amb àrea finita positiva.')
  const x = generator(defaultEngine),
    y = generator(engine(1, 7))
  let points = sequence(n, () => [width * x.double(), height * y.double()])
  let comparisons = 0
  for (let step = 0; step < iterations; step++) {
    const cells = new Map()
    const key = (i, j) => i + ',' + j
    for (const [i, p] of points.entries()) {
      const k = key(Math.floor(p[0] / radius), Math.floor(p[1] / radius))
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(i)
    }
    points = points.map(([px, py]) => {
      const cx = Math.floor(px / radius),
        cy = Math.floor(py / radius),
        near = []
      if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cy))
        throw Error('La proporció del rectangle excedeix la precisió de la distribució GH2.')
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const bucket = cells.get(key(cx + i, cy + j))
          if (!bucket) continue
          comparisons += bucket.length
          if (comparisons > 20000000) throw Error('La relaxació GH2 supera el pressupost de càlcul.')
          for (const index of bucket) {
            const dx = px - points[index][0],
              dy = py - points[index][1],
              dist = Math.hypot(dx, dy)
            if (dist >= 1e-8 && dist <= radius) near.push({ index, dx, dy, dist })
          }
        }
      near.sort((a, b) => a.dist - b.dist || a.index - b.index)
      let dx = 0,
        dy = 0
      for (const v of near.slice(0, 8)) {
        const w = Math.fround((radius - v.dist) / radius)
        dx += w * (v.dx / v.dist)
        dy += w * (v.dy / v.dist)
      }
      const norm = Math.hypot(dx, dy),
        max = 0.5 * radius
      if (norm > max) {
        dx = (max * dx) / norm
        dy = (max * dy) / norm
      }
      return [Math.max(0, Math.min(width, px + dx)), Math.max(0, Math.min(height, py + dy))]
    })
  }
  return points.map(([x, y]) => place(x / width, y / height))
}
function populate(kind, [region, n, mode], increasing = true) {
  const size = count(n)
  if (!size) return [[]]
  const place = kind === 'rectangle' ? rectangular(region, increasing) : radial(region, kind, kind === 'Sphere')
  if((mode===5||mode===6)&&kind!=='Sphere'){
    if(kind==='Circle')return[bluePattern(size,mode===5,2,2,true).map(([x,y])=>place(x,y))]
    const a=place(0,0).p, width=Math.hypot(...place(1,0).p.map((v,i)=>v-a[i])),height=Math.hypot(...place(0,1).p.map((v,i)=>v-a[i]))
    return [bluePattern(size,mode===5,width,height,false).map(([x,y])=>place(x/width,y/height))]
  }
  if (kind === 'rectangle' && (mode === 1 || mode === 2))
    return [relaxedRectangle(place, size, mode === 1 ? 2 : 20)]
  if (mode === 20)
    return [
      sequence(size, (i) => {
        if (kind === 'Sphere') return place(...sphere(i, size))
        const [u, v] = fibonacci(i, size)
        return kind === 'rectangle' ? place(u, v) : place(...disc(u, v))
      }),
    ]
  if (mode === 0) {
    const first = generator(defaultEngine),
      second = generator(engine(1, 7))
    return [
      sequence(size, () => {
        const u = first.double(),
          v = second.double()
        if (kind === 'rectangle') return place(u, v)
        const a = tau * v
        if (kind === 'Circle') return place(Math.sqrt(u) * Math.sin(a), Math.sqrt(u) * Math.cos(a))
        const latitude = Math.asin(2 * u - 1),
          ring = Math.cos(latitude)
        return place(ring * Math.cos(a), ring * Math.sin(a), Math.sin(latitude))
      }),
    ]
  }
  throw Error('Mètode GH2 de distribució de punts sense implementació verificada: ' + mode + '.')
}

export const randomOperators = {
  gh2RandomEngine: ([algorithm, seed]) => [engine(algorithm, seed)],
  gh2RandomNumbers: ([n, d, e]) => [draw(n, d, e)],
  gh2RandomIntegers: ([n, d, e]) => [draw(n, d, e, true)],
  gh2RandomPointsInBox: pointsInBox,
  gh2RandomCartesianPoints: cartesian,
  gh2RandomPolarPoints: polar,
  gh2UniformDistribution: ([a, b]) => {
    const [lo, hi] = widened(a, b)
    return [distribution(2, lo, hi), distribution(3, roundEven(lo), roundEven(hi))]
  },
  gh2TriangularDistribution: ([a, mode, c]) => [triangular(a, mode, c)],
  gh2SemiCircleDistribution: ([a, b]) => [distribution(6, ...widened(a, b))],
  gh2GompertzDistribution: ([shape, scale]) => [distribution(50, positive(shape), positive(scale))],
  gh2UPowerDistribution: ([a, b, k]) => [distribution(34, Math.min(a, b), Math.max(a, b), 0, Math.max(0, k))],
  gh2NormalDistribution: ([mean, deviation]) => [distribution(10, mean, positive(deviation))],
  gh2CauchyDistribution: ([mode, scale]) => [distribution(40, mode, positive(scale))],
  gh2BinomialDistribution: ([p, k]) => [distribution(103, Math.min(1, Math.max(0, p)), 0, 0, Math.max(0, k))],
  gh2FibonacciSquare: ([n, geometry]) => populate('rectangle', [geometry, n, 20], false),
  gh2FibonacciDisc: ([n, geometry]) => populate('Circle', [geometry, n, 20]),
  gh2PopulateRectangle: (a) => populate('rectangle', a),
  gh2PopulateDisc: (a) => populate('Circle', a),
  gh2PopulateOnSphere: (a) => populate('Sphere', a),
}
