export const V = {
  add: (a, b) => a.map((x, i) => x + b[i]),
  sub: (a, b) => a.map((x, i) => x - b[i]),
  mul: (a, k) => a.map((x) => x * k),
  dot: (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0),
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dist: (a, b) => Math.hypot(...a.map((x, i) => x - b[i])),
  unit: (a) => {
    const d = Math.hypot(...a)
    return d ? a.map((x) => x / d) : [0, 0, 0]
  },
}
export const planes = {
  Top: { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
  Perspective: { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
  Front: { x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] },
  Right: { x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0] },
}
export function rectangle(a, b, plane) {
  const d = V.sub(b, a),
    u = V.mul(plane.x, V.dot(d, plane.x)),
    v = V.mul(plane.y, V.dot(d, plane.y))
  if (Math.hypot(...u) < 1e-9 || Math.hypot(...v) < 1e-9)
    throw Error('Cal una amplada i una alçada diferents de zero.')
  return [a, V.add(a, u), V.add(V.add(a, u), v), V.add(a, v), a]
}
export const numberText = (x) => Number(x.toFixed(4)).toString()
export const pointText = (a) => a.map(numberText).join(', ')
export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 255 }
}
export function hex({ r, g, b }) {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
}
