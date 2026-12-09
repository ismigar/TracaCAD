// CIEDE2000, Sharma, Wu and Dalal (2005), with equally weighted viewing factors.
export function deltaE2000(a, b) {
  const [l1, a1, b1] = a,
    [l2, a2, b2] = b,
    rad = Math.PI / 180,
    deg = 1 / rad
  const c = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2,
    g = 0.5 * (1 - Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)))
  const x1 = a1 * (1 + g),
    x2 = a2 * (1 + g),
    c1 = Math.hypot(x1, b1),
    c2 = Math.hypot(x2, b2)
  const h = (x, y) => (x === 0 && y === 0 ? 0 : (Math.atan2(y, x) * deg + 360) % 360)
  const h1 = h(x1, b1),
    h2 = h(x2, b2),
    dl = l2 - l1,
    dc = c2 - c1,
    raw = h2 - h1
  const dh = c1 * c2 === 0 ? 0 : raw > 180 ? raw - 360 : raw < -180 ? raw + 360 : raw
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh * rad) / 2),
    L = (l1 + l2) / 2,
    C = (c1 + c2) / 2
  const H =
      c1 * c2 === 0
        ? h1 + h2
        : Math.abs(raw) <= 180
          ? (h1 + h2) / 2
          : h1 + h2 < 360
            ? (h1 + h2 + 360) / 2
            : (h1 + h2 - 360) / 2,
    cos = (v) => Math.cos(v * rad)
  const t = 1 - 0.17 * cos(H - 30) + 0.24 * cos(2 * H) + 0.32 * cos(3 * H + 6) - 0.2 * cos(4 * H - 63)
  const kL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2),
    kC = 1 + 0.045 * C,
    kH = 1 + 0.015 * C * t
  const r =
    -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * rad * Math.exp(-(((H - 275) / 25) ** 2)))
  return Math.sqrt((dl / kL) ** 2 + (dc / kC) ** 2 + (dH / kH) ** 2 + r * (dc / kC) * (dH / kH))
}
