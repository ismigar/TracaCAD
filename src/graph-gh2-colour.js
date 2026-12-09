import { deltaE2000 } from './gh2-colour-distance.js'
import {
  colour,
  clamp,
  requireColour,
  rgbFromHSV,
  channels,
  inSpace,
  toHSV,
  toHsp,
  fromHsl,
  fromHsp,
  fromXyz,
  toLab,
  fromLab,
} from './gh2-colour-space.js'
import { gradientOperators } from './gh2-gradient-ops.js'
import {gradientAt} from './gh2-gradient-evaluate.js'
export { rgbFromHSV } from './gh2-colour-space.js'
export {gradientAt} from './gh2-gradient-evaluate.js'
export const colourOperators = {
  ...gradientOperators,
  gh2AdjustColourSpace: ([c, space]) => [inSpace(c, space)],
  gh2ColourToHsp: ([c]) => toHsp(requireColour(c)),
  gh2ColourFromHsp: ([h, s, p]) => [inSpace(fromHsp(h, s, p), 4)],
  gh2AdjustHueSatLum: ([c, h, s, l]) => {
    requireColour(c)
    const hueDelta = h?.kind === 'gh2Angle' ? (h.radians * 180) / Math.PI : (h ?? 0),
      space = [2, 3, 4].includes(c.gh2Space) ? c.gh2Space : 4
    if (![hueDelta, s, l].every(Number.isFinite)) throw Error('Ajust HSL GH2 invàlid.')
    if (Math.abs(hueDelta) < 0.001 && Math.abs(s) < 1e-5 && Math.abs(l) < 1e-5) return [c, 0]
    const [x, y, z] = channels(c, space),
      adjusted = (space === 2 ? fromHsl : space === 3 ? rgbFromHSV : fromHsp)(
        x + hueDelta,
        clamp(y + s),
        clamp(z + l),
      )
    adjusted.a = c.a
    return [inSpace(adjusted, c.gh2Space ?? 0), deltaE2000(toLab(c), toLab(adjusted))]
  },
  gh2ColourFromRgb: ([r, g, b]) => [colour(r, g, b)],
  gh2ColourFromHsv: ([h, s, v]) => [rgbFromHSV(h, s, v)],
  gh2ColourToHsv: ([c]) => toHSV(requireColour(c)),
  gh2ColourFromXyz: ([x, y, z]) => [fromXyz(x, y, z)],
  gh2ColourFromLab: ([l, a, b]) => [fromLab(l, a, b)],
  gh2ColourToLab: ([c]) => toLab(requireColour(c)),
  gh2ColourFromYxy: ([Y, x, y]) => [
    y ? fromXyz((x * Y) / y, Y, ((1 - x - y) * Y) / y) : colour(0, 0, 0),
  ],
  gh2ColourFromCmyk: ([c, m, y, k]) => [colour((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k))],
  gh2ColourTransparency: ([c, t, k]) => [
    { ...requireColour(c), a: 255 * clamp((t ?? c.a / 255) * (k ?? 1)) },
  ],
  gh2EvaluateGradient: ([g, t]) => [gradientAt(g, t?.kind === 'vector' || t?.kind === 'point' ? Math.hypot(...(t.v ?? t.p)) : t)],
  gh2GradientFromInterval: ([domain, colors, interpolation]) => {
    if (typeof domain === 'number' && Number.isFinite(domain))
      domain = { kind: 'domain', min: 0, max: domain }
    if (domain?.kind !== 'domain' || colors.length < 2) throw Error('Calen un interval i dos colors.')
    return [
      {
        kind: 'gh2Gradient',
        domain: [domain.min, domain.max],
        range: [0, 1],
        space: 0,
        interpolation,
        stops: colors.map((c, i) => ({
          t: i / (colors.length - 1),
          incoming: requireColour(c),
          outgoing: c,
        })),
      },
    ]
  },
  gh2AssignDisplayColour: ([value, c]) => {
    c = requireColour(c)
    const previewColor =
      '#' +
      [c.r, c.g, c.b]
        .map((x) =>
          Math.max(0, Math.min(255, Math.round(x)))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    return [
      typeof value === 'object' && value !== null
        ? { ...value, gh2Meta: { ...value.gh2Meta, 'Display·Colour': c }, previewColor }
        : { kind: 'gh2Datum', value, gh2Meta: { 'Display·Colour': c }, previewColor },
    ]
  },
}
