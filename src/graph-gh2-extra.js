import {channels,fromSpace} from './gh2-colour-space.js'
import { V } from './math.js'
import { angle, rectangleValue } from './gh2-values.js'
const world = { kind: 'plane', origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const pt = (p) => ({ kind: 'point', p }),
  vec = (v) => ({ kind: 'vector', v }),
  line = (a, b) => ({ kind: 'shape', op: 'Line', args: [a, b], plane: world })
const xyz = (v) => {
  const a = v?.p ?? v?.v ?? v
  if (!Array.isArray(a) || a.length !== 3 || !a.every(Number.isFinite))
    throw Error('Calen coordenades 3D.')
  return a
}
const unit = (v) => {
  const l = Math.hypot(...v)
  if (l < 1e-12) throw Error('Vector nul.')
  return V.mul(v, 1 / l)
}
const rad = (v) => (v?.kind === 'gh2Angle' ? v.radians : Number(v))
const domain = (v) => (v?.kind === 'domain' ? [v.min, v.max] : [0, Number(v)])
function rotate(g, pivot, axis, t) {
  const n = unit(axis),
    c = Math.cos(t),
    s = Math.sin(t),
    rot = (v) => V.add(V.add(V.mul(v, c), V.mul(V.cross(n, v), s)), V.mul(n, V.dot(n, v) * (1 - c))),
    at = (v) => V.add(pivot, rot(V.sub(v, pivot)))
  const pl = { ...world, origin: pivot, n }
  const transform = { kind: 'transform', rotation: t, axis: n, center: pivot }
  if (g?.kind === 'point') return [pt(at(g.p)), transform]
  if (g?.kind === 'vector') return [vec(rot(g.v)), transform]
  if (g?.kind === 'plane')
    return [{ kind: 'plane', origin: at(g.origin), x: rot(g.x), y: rot(g.y), n: rot(g.n) }, transform]
  if (g?.op === 'Line') return [line(at(g.args[0]), at(g.args[1])), transform]
  if (g?.kind === 'shape')
    return [{ kind: 'shape', op: 'Rotate', args: [g, pivot, t], plane: pl }, transform]
  throw Error('Geometria GH2 no girable.')
}
const numberOf = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw Error('Cal un nombre finit.')
  return v
}
const roundEven = (n) => {
  const base = Math.floor(n)
  return n - base === 0.5 ? (base % 2 === 0 ? base : base + 1) : Math.round(n)
}
function numbersToPoints([values, pattern]) {
  if (typeof pattern !== 'string' || !pattern.length || !/^[xyz]+$/i.test(pattern))
    throw Error('Patró de coordenades sense implementació.')
  const s = pattern.toUpperCase(),
    pts = []
  if (values.length % s.length) throw Error('Falten coordenades per completar el patró.')
  for (let i = 0; i < values.length; i += s.length) {
    const p = [0, 0, 0]
    for (let j = 0; j < s.length; j++) p['XYZ'.indexOf(s[j])] = numberOf(values[i + j])
    pts.push(pt(p))
  }
  return [pts]
}
function multiply(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a * b
  if (a?.kind === 'vector' && typeof b === 'number') return vec(V.mul(a.v, b))
  if (b?.kind === 'vector' && typeof a === 'number') return vec(V.mul(b.v, a))
  if (typeof a==='number') return multiply(b,a)
  if (typeof b==='number' && a?.kind==='colour')
    return fromSpace(1,channels(a,1).map(c=>c*b),a.a/255)
  if (typeof b==='number' && a?.kind==='gh2Function')
    return {kind:'gh2Function',type:'product',a,b}
  if (typeof b==='number' && a?.kind==='gh2Gradient')
    return {kind:'gh2Gradient',name:(a.name??'Gradient')+' × '+b,scaledSource:a,factor:b,domain:[...a.domain],range:[...a.range]}
  throw Error('Producte GH2 sense equivalència per a aquests tipus.')
}
export const extraOperators = {
  gh2Multiply: (values) => [values.reduce(multiply)],
  gh2LessThan: ([a, b]) => {
    const angles = a?.kind === 'gh2Angle' && b?.kind === 'gh2Angle'
    const x = numberOf(angles ? a.radians : a),
      y = numberOf(angles ? b.radians : b)
    return [x < y, x <= y]
  },
  gh2RoundDecimals: ([x, n]) => {
    if (!Number.isInteger(n) || n < 0 || n > 15) throw Error('Precisió decimal no vàlida.')
    const k = 10 ** n
    const rounded = (v) => {
      if (!Number.isFinite(v)) throw Error('Aquest tipus no es pot arrodonir.')
      return roundEven(v * k) / k
    }
    if (x?.kind === 'point') return [{ ...x, p: x.p.map(rounded) }]
    if (x?.kind === 'vector') return [{ ...x, v: x.v.map(rounded) }]
    return [rounded(x)]
  },
  gh2RotateInPlane: ([g, p, t]) => rotate(g, p?.origin ?? xyz(p), p?.n ?? world.n, rad(t)),
  gh2RotateAboutAxis: ([g, c, n, t]) => rotate(g, xyz(c), xyz(n), rad(t)),
  gh2RectangleFromIntervals: ([pl, x, y]) => [rectangleValue(pl, ...domain(x), ...domain(y))],
  gh2PolygonRadius: ([pl, r, n]) => {
    if (pl?.kind === 'point') pl = { ...world, origin: xyz(pl) }
    if (!(r > 0 && Number.isInteger(n) && n >= 3 && n <= 10000))
      throw Error('Radi o nombre de costats invàlids.')
    const corners = Array.from({ length: n }, (_, i) => {
      const t = (2 * Math.PI * i) / n
      return pl.origin.map((o, j) => o + r * (pl.x[j] * Math.cos(t) + pl.y[j] * Math.sin(t)))
    })
    return [{ kind: 'shape', op: 'Polyline', args: [[...corners, corners[0]]], plane: pl }]
  },
  gh2PointDistanceMetric: ([p, q, k]) => {
    const a = xyz(p),
      b = xyz(q),
      d = a.map((v, i) => Math.abs(v - b[i]))
    if (k === 0) return [Math.hypot(...d)]
    if (k === 1) return [V.dot(d, d)]
    if (k === 2) return [d.reduce((a, b) => a + b, 0)]
    if (k === 8) return [Math.max(...d)]
    if (k === 9) return [d.filter((x) => x !== 0).length]
    if (k === 10) return [d.reduce((a, b) => a + b, 0) / d.length]
    if (k === 11 || k === 12) {
      const s = V.dot(d, d) / d.length
      return [k === 11 ? s : Math.sqrt(s)]
    }
    throw Error('Mètrica GH2 sense equivalència: ' + k)
  },
  gh2DotFromText: ([p, t]) => [
    {
      kind: 'textTag',
      text: String(t),
      plane: { ...world, origin: xyz(p) },
      height: 1,
      color: '#222222',
      justification: 0,
    },
  ],
  gh2PointsToNumbers: ([ps, s]) => {
    if (typeof s !== 'string' || !/^[XYZ]+$/i.test(s))
      throw Error('Patró de coordenades GH2 desconegut.')
    return [ps.flatMap((p) => [...s.toUpperCase()].map((c) => xyz(p)['XYZ'.indexOf(c)]))]
  },
  gh2NumbersToPoints: numbersToPoints,
  gh2IntervalFromLimits: ([a, b]) => {
    numberOf(a)
    numberOf(b)
    return [
      { kind: 'domain', min: a, max: b },
      { kind: 'domain', min: Math.min(a, b), max: Math.max(a, b) },
    ]
  },
  gh2RangeFromLimits: ([a, b, n]) => {
    if (typeof a !== 'number' || typeof b !== 'number' || !Number.isInteger(n) || n < 1 || n > 100000)
      throw Error('Aquest rang necessita extrems numèrics i un nombre positiu de passos.')
    return [
      Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n),
      String(a) + '..' + String(b) + '..#' + n,
    ]
  },
}
