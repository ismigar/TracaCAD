import colourNames from './gh2-colour-names.json' with { type: 'json' }
import openColor from './gh2-open-color.json' with { type: 'json' }
import { adjustedHueDegrees } from './gh2-hue.js'
export const colour = (r, g, b, a = 1) => ({
  kind: 'colour',
  r: 255 * r,
  g: 255 * g,
  b: 255 * b,
  a: 255 * a,
})
export const clamp = (x) => Math.max(0, Math.min(1, x)),
  hue = (x) => ((x % 360) + 360) % 360
export const requireColour = (c) => {
  if (c?.kind === 'vector' && c.v?.length === 3 && c.v.every(Number.isFinite))
    return colour(...c.v.map((v) => Math.fround(clamp(0.5 * v + 0.5))))
  if (typeof c === 'string') {
    const name = c.trim().toLowerCase(), swatch = /^([a-z]+)([0-9])$/.exec(name)
    const hex = colourNames[name] ?? (swatch && openColor[swatch[1]]?.[+swatch[2]]?.slice(1))
      ?? (/^#[a-f0-9]{6}$/.test(name) ? name.slice(1) : null)
    if (typeof hex === 'string')
      return colour(...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255))
  }
  if (c?.kind !== 'colour') throw Error('Cal un color GH2.')
  return c
}
export function rgbFromHSV(h, s, v) {
  const f = (n) => {
    const k = (n + hue(h) / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return colour(f(5), f(3), f(1))
}
export function toHSV(c) {
  const [r, g, b] = [c.r, c.g, c.b].map((x) => x / 255),
    v = Math.max(r, g, b),
    m = Math.min(r, g, b),
    d = v - m
  return [
    d ? hue(60 * (v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4)) : 0,
    v ? d / v : 0,
    v,
  ]
}
export const inverse = (v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92)
export const gamma = (v) => clamp(v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v)
const white = [95.047, 100, 108.883],
  delta = 6 / 29
export function fromXyz(x, y, z) {
  x /= white[0]
  y /= white[1]
  z /= white[2]
  return colour(
    gamma(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    gamma(-0.969266 * x + 1.8760108 * y + 0.041556 * z),
    gamma(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  )
}
export function toXyz(c) {
  const [r, g, b] = [c.r, c.g, c.b].map((x) => inverse(x / 255))
  return [
    white[0] * (0.4124 * r + 0.3576 * g + 0.1805 * b),
    100 * (0.2126 * r + 0.7152 * g + 0.0722 * b),
    white[2] * (0.0193 * r + 0.1192 * g + 0.9505 * b),
  ]
}
export function fromLab(l, a, b) {
  const fy = (l + 16) / 116,
    inv = (v) => (v > delta ? v ** 3 : 3 * delta ** 2 * (v - 4 / 29))
  return fromXyz(...[fy + a / 500, fy, fy - b / 200].map((v, i) => white[i] * inv(v)))
}
export function toLab(c) {
  const [x, y, z] = toXyz(c).map((n, i) => {
    const v = n / white[i]
    return v > delta ** 3 ? Math.cbrt(v) : v / (3 * delta ** 2) + 4 / 29
  })
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
export const rawRGB = (c) => [c.r, c.g, c.b].map((x) => x / 255)
export function toHsl(c) {
  const [h, s, v] = toHSV(c),
    l = v * (1 - s / 2)
  return [h, l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l), l]
}
export function fromHsl(h, s, l) {
  const v = l + s * Math.min(l, 1 - l)
  return rgbFromHSV(h, v ? 2 * (1 - l / v) : 0, v)
}
const perceptual = (c) =>
  rawRGB(c).reduce((total, k, i) => total + [0.299, 0.587, 0.114][i] * Math.max(0, k) ** 2.4, 0) **
  (1 / 2.4)
export function toHsp(c) {
  const [h, s] = toHsl(c),
    t = hue(h) / 1.8,
    i = Math.min(199, Math.floor(t))
  return [
    adjustedHueDegrees[i] + (adjustedHueDegrees[i + 1] - adjustedHueDegrees[i]) * (t - i),
    s,
    perceptual(c),
  ]
}
export function fromHsp(h, s, p) {
  h = hue(h)
  let i = adjustedHueDegrees.findIndex((v) => v > h) - 1
  if (i < 0) i = 199
  const k = 1.8 * (i + (h - adjustedHueDegrees[i]) / (adjustedHueDegrees[i + 1] - adjustedHueDegrees[i]))
  if (p <= 0 || p >= 1) return fromHsl(k, s, clamp(p))
  let lo = 0,
    hi = 1,
    c
  for (let n = 0; n < 32; n++) {
    const l = (lo + hi) / 2
    c = fromHsl(k, s, l)
    const d = perceptual(c) - p
    if (Math.abs(d) < 0.0001) break
    if (d > 0) hi = l
    else lo = l
  }
  return c
}
export function channels(c, space) {
  if (c.gh2Space === space && Array.isArray(c.gh2Channels)) return c.gh2Channels.slice()
  const rgb = rawRGB(c)
  switch (space) {
    case 0:
      return rgb
    case 1:
      return rgb.map(inverse)
    case 2:
      return toHsl(c)
    case 3:
      return toHSV(c)
    case 4:
      return toHsp(c)
    case 10:
      return rgb.map((x) => 1 - x)
    case 11: {
      const k = 1 - Math.max(...rgb)
      return [...rgb.map((v) => (k === 1 ? 0 : (1 - v - k) / (1 - k))), k]
    }
    case 20:
      return toLab(c)
    case 21:
      return toXyz(c)
    case 22: {
      const [x, y, z] = toXyz(c),
        sum = x + y + z
      return [y, sum ? x / sum : 0, sum ? y / sum : 0]
    }
    default:
      throw Error('Espai de color GH2 desconegut: ' + space)
  }
}
export function inSpace(c, space) {
  return { ...requireColour(c), gh2Space: space, gh2Channels: channels(c, space) }
}

export function fromSpace(space, values, alpha = 1) {
  const [x, y, z, k] = values
  if (![x, y, z, alpha].every(Number.isFinite)) throw Error('Canals de color GH2 no finits.')
  let c
  switch (space) {
    case 0: {
      const out = colour(clamp(x), clamp(y), clamp(z), alpha)
      return [x, y, z].some((ch) => ch < 0 || ch > 1)
        ? { ...out, gh2Space: 0, gh2Channels: [x, y, z] }
        : out
    }
    case 1:
      c = colour(gamma(x), gamma(y), gamma(z))
      break
    case 2:
      c = fromHsl(x, y, z)
      break
    case 3:
      c = rgbFromHSV(x, y, z)
      break
    case 4:
      c = fromHsp(x, y, z)
      break
    case 10:
      c = colour(1 - x, 1 - y, 1 - z)
      break
    case 11:
      if (!Number.isFinite(k)) throw Error('Falta el canal negre CMYK.')
      c = colour((1 - x) * (1 - k), (1 - y) * (1 - k), (1 - z) * (1 - k))
      break
    case 20:
      c = fromLab(x, y, z)
      break
    case 21:
      c = fromXyz(x, y, z)
      break
    case 22:
      c = z ? fromXyz((x * y) / z, x, ((1 - y - z) * x) / z) : colour(0, 0, 0)
      break
    default:
      throw Error('Espai de color GH2 sense conversió ' + space + '.')
  }
  return { ...c, a: alpha * 255, gh2Space: space, gh2Channels: values.slice(0, space === 11 ? 4 : 3) }
}
