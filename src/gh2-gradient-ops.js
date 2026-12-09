import { displayMetadataOperators } from './gh2-display-style.js'
import { visibilityColours } from './gh2-visibility.js'
import { fromSpace, rawRGB, channels, toHsl, toHSV, toLab, requireColour } from './gh2-colour-space.js'
import { deltaE2000 } from './gh2-colour-distance.js'
import { scalarAt } from './gh2-fields.js'
import { gradientAt } from './gh2-gradient-evaluate.js'

const range = (min, max) => ({ kind: 'domain', min, max })
function colourCoordinates(c, metric) {
  const rgb = rawRGB(requireColour(c))
  if (!metric) return rgb
  if (metric === 1) return rgb.map((v) => v ** (1 / 2.4))
  const [h, s, v] = metric === 2 ? toHSV(c) : toHsl(c)
  const l =
    metric >= 4
      ? rgb.reduce((sum, x, i) => sum + [0.299, 0.587, 0.114][i] * x ** 2.4, 0) ** (1.4 / 2.4)
      : v
  const radius = metric === 5 ? 0.5 * Math.sin(Math.PI * l) * s : s
  const angle = (h * Math.PI) / 180
  return [radius * Math.cos(angle), radius * Math.sin(angle), 2 * l - 1]
}
function distance(a, b, m = 6) {
  if (!Number.isInteger(m) || m < 0 || m > 6) throw Error('Mètrica de distància de colors desconeguda.')
  if (m === 6) return deltaE2000(toLab(requireColour(a)), toLab(requireColour(b)))
  const x = colourCoordinates(a, m),
    y = colourCoordinates(b, m)
  return Math.fround(Math.hypot(...x.map((v, i) => v - y[i])))
}
function functionBounds(f) {
  if (f?.type === 'gradientChannel') return f.gradient.domain
  if (f?.samples) return [f.samples[0], f.samples.at(-2)]
  if (f?.type === 'bumps' && f.bumps.length)
    return [Math.min(...f.bumps.map((b) => b[0] - b[1])), Math.max(...f.bumps.map((b) => b[0] + b[1]))]
  if (f?.type === 'cosine' || f?.type === 'sine') {
    if (f.d) return [(-4 * Math.PI) / Math.abs(f.d), (4 * Math.PI) / Math.abs(f.d)]
  }
  if (f?.type === 'sinc' && f.d) return [-8 / f.d, 8 / f.d].sort((a, b) => a - b)
  if (Number.isFinite(f) || f?.type === 'constant') return [-1, 1]
  return [-5, 5]
}
function makeFunctional(a, b, c, space) {
  const functions = [a, b, c]
  if (!functions.every((f) => Number.isFinite(f) || f?.kind === 'gh2Function'))
    throw Error('El gradient necessita tres funcions.')
  const extents = functions.map(functionBounds)
  const domain = [Math.min(...extents.map((d) => d[0])), Math.max(...extents.map((d) => d[1]))]
  return { kind: 'gh2Gradient', functions, space: space ?? 0, domain, range: [...domain] }
}
const channelCache = new WeakMap()
export function sampleGradientChannels(g) {
  if (g?.kind !== 'gh2Gradient' || !g.stops?.length)
    throw Error('Cal un gradient amb parades per obtenir els interpoladors.')
  if (channelCache.has(g)) return channelCache.get(g)
  const fs = [0, 1, 2].map((channel) => ({
    kind: 'gh2Function',
    type: 'gradientChannel',
    gradient: g,
    channel,
  }))
  let lo = Infinity,
    hi = -Infinity
  for (let i = 0; i <= 1000; i++) {
    const x = g.domain[0] + ((g.domain[1] - g.domain[0]) * i) / 1000
    const values = channels(gradientAt(g, x), g.space).slice(0, 3)
    lo = Math.min(lo, ...values)
    hi = Math.max(hi, ...values)
  }
  const result = [...fs, range(...g.domain), range(lo, hi), g.space]
  channelCache.set(g, result)
  return result
}
export const gradientOperators = {
  ...displayMetadataOperators,
  gh2VisibilityShader: visibilityColours,
  gh2ColourDistance: ([a, b, metric]) => [distance(a, b, metric)],
  gh2ColourFromField: ([point, field, g]) => [gradientAt(g, scalarAt(field, point))],
  gh2GradientFromGrips: ([locations, colours, interpolation = 10, space = 0]) => {
    if (!locations?.length || locations.length !== colours?.length || !locations.every(Number.isFinite))
      throw Error('Cada parada del gradient necessita una posició i un color.')
    const stops = locations
      .map((t, i) => ({ t, incoming: requireColour(colours[i]), outgoing: colours[i] }))
      .sort((a, b) => a.t - b.t)
    const domain = [stops[0].t, stops.at(-1).t]
    return [{ kind: 'gh2Gradient', stops, interpolation, space, domain, range: [...domain] }]
  },
  gh2DissectGradient: ([g]) => {
    if (!g?.stops?.length) throw Error('Aquest gradient no conté parades.')
    const width = g.range[1] - g.range[0]
    const positions = g.stops.map((s) =>
      width ? g.domain[0] + ((s.t - g.range[0]) * (g.domain[1] - g.domain[0])) / width : g.domain[0],
    )
    return [
      positions,
      g.stops.map((s) => {
        const a = s.incoming,
          b = s.outgoing
        if (['r', 'g', 'b', 'a'].every((k) => Math.abs(a[k] - b[k]) < 1e-10)) return a
        const space = a.gh2Space ?? 0,
          x = channels(a, space),
          y = channels(b, space)
        return fromSpace(
          space,
          x.map((v, i) => (v + y[i]) / 2),
          (a.a + b.a) / 510,
        )
      }),
      g.interpolation,
      g.space,
    ]
  },
  gh2GradientFunctions: ([g]) => sampleGradientChannels(g),
  gh2GradientFromFunctions: ([a, b, c, space]) => [makeFunctional(a, b, c, space)],
}
