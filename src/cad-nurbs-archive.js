const order = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15]
const view = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength)
const uint = (n) => {
  const a = new Uint8Array(4)
  view(a).setUint32(0, n, true)
  return a
}
const doubles = (v) => {
  const a = new Uint8Array(8 * v.length),
    d = view(a)
  v.forEach((n, i) => d.setFloat64(8 * i, n, true))
  return a
}
const merge = (parts) => {
  const size = parts.reduce((n, p) => n + p.length, 0)
  if (!Number.isSafeInteger(size) || size >= 2 ** 32)
    throw Error('La mida de l’historial supera el límit del document.')
  const a = new Uint8Array(size)
  let pos = 0
  for (const p of parts) {
    a.set(p, pos)
    pos += p.length
  }
  return a
}
function guid(text) {
  const raw = text.replaceAll('-', '')
  return Uint8Array.from(order, (i) => parseInt(raw.slice(2 * i, 2 * i + 2), 16))
}
function name(bytes) {
  const h = order.map((i) => bytes[i].toString(16).padStart(2, '0')).join('')
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
}
const equal = (a, b) => a.length === b.length && a.every((n, i) => n === b[i])
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let v = i
  for (let b = 0; b < 8; b++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0)
  return v
})
function crc(primitives) {
  let v = 0xffffffff
  for (const p of primitives) for (const b of p) v = (v >>> 8) ^ crcTable[(v ^ b) & 255]
  return (v ^ 0xffffffff) >>> 0
}
const nested = (v) => ({ value: v }),
  version = (n = 0) => [uint(1), uint(n)]
function chunk(t, parts) {
  const pieces = parts.map((p) => p.value || p)
  if (t & 0x8000 && !(t & 0x80000000)) pieces.push(uint(crc(parts.filter((p) => !p.value))))
  const n = pieces.reduce((s, p) => s + p.length, 0)
  return merge([uint(t), uint(n), uint(0), ...pieces])
}
const short = (t) => merge([uint(t), uint(0), uint(0)])
function at(b, p) {
  if (p + 12 > b.length) return null
  const v = view(b),
    t = v.getUint32(p, true),
    n = v.getUint32(p + 4, true),
    hi = v.getUint32(p + 8, true)
  if (!(t & 0x80000000) && (hi || p + 12 + n > b.length)) return null
  return { p, start: p + 12, end: p + 12 + (t & 0x80000000 ? 0 : n), t }
}

export { view, uint, doubles, merge, guid, name, equal, nested, version, chunk, short, at }
