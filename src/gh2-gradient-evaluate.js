import { colour, clamp, channels, fromSpace, inSpace, gamma, inverse } from './gh2-colour-space.js'
import { functionAt } from './gh2-functions.js'

// The continuous native cubic uses zero first derivatives at both endpoints.
const splineCache = new WeakMap()
function cubicSetup(g) {
  const stops = g.stops,
    keys = ['r', 'g', 'b', 'a'],
    n = stops.length
  if (
    n < 2 ||
    stops.some((s, i) => i && !(s.t > stops[i - 1].t)) ||
    stops.some((s) => keys.some((k) => Math.abs(s.incoming[k] - s.outgoing[k]) > 1e-8))
  )
    throw Error('Gradient cúbic GH2 amb parades discontínues o repetides.')
  const h = stops.slice(1).map((s, i) => s.t - stops[i].t)
  const coordinates = stops.map((s) => [...channels(s.incoming, g.space), s.incoming.a / 255])
  return coordinates[0].map((_, j) => {
    const values = coordinates.map((s) => s[j]),
      slope = h.map((dt, i) => (values[i + 1] - values[i]) / dt)
    const a = new Float64Array(n),
      b = new Float64Array(n),
      c = new Float64Array(n),
      d = new Float64Array(n),
      second = new Float64Array(n)
    b[0] = 2 * h[0]
    c[0] = h[0]
    d[0] = 6 * slope[0]
    for (let i = 1; i < n - 1; i++) {
      a[i] = h[i - 1]
      c[i] = h[i]
      b[i] = 2 * (a[i] + c[i])
      d[i] = 6 * (slope[i] - slope[i - 1])
    }
    a[n - 1] = h[n - 2]
    b[n - 1] = 2 * h[n - 2]
    d[n - 1] = -6 * slope[n - 2]
    for (let i = 1; i < n; i++) {
      const f = a[i] / b[i - 1]
      b[i] -= f * c[i - 1]
      d[i] -= f * d[i - 1]
    }
    second[n - 1] = d[n - 1] / b[n - 1]
    for (let i = n - 2; i >= 0; i--) second[i] = (d[i] - c[i] * second[i + 1]) / b[i]
    return { values, second }
  })
}
function cubicGradient(g, i, t) {
  let channels = splineCache.get(g)
  if (!channels) {
    channels = cubicSetup(g)
    splineCache.set(g, channels)
  }
  const b = (t - g.stops[i].t) / (g.stops[i + 1].t - g.stops[i].t),
    a = 1 - b,
    scale = (g.stops[i + 1].t - g.stops[i].t) ** 2 / 6
  const rgba = channels.map(({ values, second }, j) => {
    const v =
      a * values[i] +
      b * values[i + 1] +
      scale * ((a ** 3 - a) * second[i] + (b ** 3 - b) * second[i + 1])
    return v
  })
  const alpha = rgba.pop()
  return fromSpace(g.space, rgba, clamp(alpha))
}
export function gradientAt(g, param) {
  if (g?.kind !== 'gh2Gradient' || !Number.isFinite(param))
    throw Error('Cal un gradient i un paràmetre.')
  if(g.scaledSource) {
    const source=gradientAt(g.scaledSource,param), grey=inverse(g.factor)
    return fromSpace(1,channels(source,1).map(ch=>ch*grey),source.a/255)
  }
  const lo = g.domain[0],
    hi = g.domain[1],
    s = g.stops
  if (lo === hi) {
    if (s?.length === 1) return s[0].incoming
    throw Error('El domini del gradient és nul.')
  }
  const t = g.range[0] + ((param - lo) / (hi - lo)) * (g.range[1] - g.range[0])
  if (g.functions)
    return fromSpace(
      g.space,
      g.functions.map((f) => functionAt(f, t)),
    )
  if (!s?.length) throw Error('El gradient no conté parades.')
  if (t <= s[0].t) return s[0].incoming
  if (t >= s.at(-1).t) return s.at(-1).outgoing
  const i = s.findIndex((st) => st.t >= t),
    a = s[i - 1],
    b = s[i]
  if (t === b.t) return b.incoming
  if (g.interpolation === 20) return cubicGradient(g, i - 1, t)
  let f = (t - a.t) / (b.t - a.t)
  if (g.interpolation === 1) return f < 0.5 ? a.outgoing : b.incoming
  if (g.interpolation === 2) return a.outgoing
  if (g.interpolation === 11) f = f * f * (3 - 2 * f)
  else if (g.interpolation !== 10)
    throw Error('Interpolació de gradient GH2 no admesa: ' + g.interpolation)
  if (g.space === 1) {
    const c = colour(
      ...['r', 'g', 'b'].map((k) =>
        gamma(inverse(a.outgoing[k] / 255) * (1 - f) + inverse(b.incoming[k] / 255) * f),
      ),
      (a.outgoing.a * (1 - f) + b.incoming.a * f) / 255,
    )
    return inSpace(c, 1)
  }
  if (g.space !== 0) {
    const start = channels(a.outgoing, g.space),
      end = channels(b.incoming, g.space)
    return fromSpace(
      g.space,
      start.map((v, i) => v + (end[i] - v) * f),
      (a.outgoing.a * (1 - f) + b.incoming.a * f) / 255,
    )
  }
  const c = { kind: 'colour' }
  for (const k of ['r', 'g', 'b', 'a']) c[k] = a.outgoing[k] + (b.incoming[k] - a.outgoing[k]) * f
  return c
}
