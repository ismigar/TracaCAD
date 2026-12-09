// GrasshopperIO.DataBase.Archive, Node.ReadVersion1/2 and Value wire types.
// Read containers and primitives only. Serializable payloads are carried as byte arrays.
import { unzipSync, zipSync } from 'three/addons/libs/fflate.module.js'
const utf8 = new TextDecoder('utf-8', { fatal: true }),
  encoder = new TextEncoder()
const limit = 96 * 1024 * 1024
export const error = (msg) => {
  throw Error('Grasshopper 2 · ' + msg)
}
const checksums = Uint32Array.from({ length: 256 }, (_, i) => {
  let v = i
  for (let j = 0; j < 8; j++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0)
  return v
})
function zipDirectory(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i) => v.getUint16(i, true),
    u32 = (i) => v.getUint32(i, true)
  const bad = () => error('Directori ZIP del GHZ invàlid.')
  let end = bytes.length - 22
  for (const floor = Math.max(0, end - 65535); end >= floor; end--)
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break
  if (end < 0 || u32(end) !== 0x06054b50 || u16(end + 4) || u16(end + 6)) bad()
  const count = u16(end + 10),
    start = u32(end + 16),
    directory = new Map()
  if (count > 8192 || u16(end + 8) !== count || start + u32(end + 12) !== end) bad()
  let size = 0,
    at = start
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || u32(at) !== 0x02014b50) bad()
    const flags = u16(at + 8),
      method = u16(at + 10),
      bytesIn = u32(at + 20),
      bytesOut = u32(at + 24),
      local = u32(at + 42)
    const nameLen = u16(at + 28),
      next = at + 46 + nameLen + u16(at + 30) + u16(at + 32)
    if (
      next > end ||
      local + 30 > start ||
      u32(local) !== 0x04034b50 ||
      u16(local + 8) !== method ||
      u16(local + 6) !== flags ||
      flags & 1 ||
      ![0, 8].includes(method)
    )
      bad()
    const name = utf8.decode(bytes.subarray(at + 46, at + 46 + nameLen))
    const body = local + 30 + u16(local + 26) + u16(local + 28)
    if (
      !name ||
      Object.hasOwn(Object.prototype, name) ||
      name.includes('\\') ||
      name.startsWith('/') ||
      name.split('/').some((k) => k === '.' || k === '..') ||
      directory.has(name) ||
      body + bytesIn > start ||
      utf8.decode(bytes.subarray(local + 30, local + 30 + u16(local + 26))) !== name
    )
      bad()
    size += bytesOut
    if (size > limit) error('El contingut del GHZ supera els 96 MiB.')
    directory.set(name, { size: bytesOut, crc: u32(at + 16) })
    at = next
  }
  if (at !== end) bad()
  return directory
}
export function unpack(input) {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : null
  if (!bytes?.length || bytes.length > limit) error('Mida de fitxer invàlida.')
  const directory = zipDirectory(bytes)
  const entries = unzipSync(bytes)
  for (const [name, d] of directory) {
    const data = entries[name]
    if (!data || data.length !== d.size) error('La mida del recurs GHZ no coincideix.')
    let crc = 0xffffffff
    for (const x of data) crc = (crc >>> 8) ^ checksums[(crc ^ x) & 255]
    if ((crc ^ 0xffffffff) >>> 0 !== d.crc) error('Suma CRC incorrecta al recurs GHZ ' + name + '.')
  }
  const version = entries.version
  if (
    !version ||
    version.length !== 25 ||
    ![1, 2].includes(version[0]) ||
    new DataView(version.buffer, version.byteOffset, version.byteLength).getUint32(5, true) !== 61110891 ||
    !entries['Document.root']
  )
    error('Falta una capçalera de document GHZ compatible.')
  return { bytes, entries }
}
export function pack(entries) {
  return zipSync(entries, { level: 6 })
}
const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const order = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15]
function guid(bytes) {
  const raw = order.map((i) => hex[bytes[i]]).join('')
  return [raw.slice(0, 8), raw.slice(8, 12), raw.slice(12, 16), raw.slice(16, 20), raw.slice(20)].join('-')
}
export function parseRoot(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0,
    objects = 0,
    entries = 0
  const take = (n) => {
    if (!Number.isSafeInteger(n) || n < 0 || at + n > bytes.length) error('Arbre binari truncat.')
    const start = at
    at += n
    return start
  }
  const byte = () => v.getUint8(take(1)),
    i32 = () => v.getInt32(take(4), true),
    u32 = () => v.getUint32(take(4), true)
  const f64 = () => v.getFloat64(take(8), true)
  const raw = (n) => {
    const i = take(n)
    return bytes.subarray(i, i + n)
  }
  const count = (max) => {
    const n = i32()
    if (n < 0 || n > max) error('Comptatge d’arbre incompatible.')
    return n
  }
  const text = () => {
    let n = 0
    for (let j = 0; j < 5; j++) {
      const x = byte()
      n += (x & 127) * 2 ** (7 * j)
      if (x < 128) return utf8.decode(raw(n))
    }
    error('Longitud de text incorrecta.')
  }
  function scalar(type) {
    switch (type) {
      case 1: {
        const v = byte()
        if (v > 1) error('Booleà incorrecte.')
        return !!v
      }
      case 2:
        return byte()
      case 4:
        return i32()
      case 8:
        return u32()
      case 16:
      case 64:
        return v.getBigInt64(take(8), true)
      case 32:
        return v.getBigUint64(take(8), true)
      case 128:
        return guid(raw(16))
      case 512:
        return v.getFloat32(take(4), true)
      case 1024:
        return f64()
      case 2048: {
        const lo = BigInt(u32()),
          mid = BigInt(u32()),
          hi = BigInt(u32()),
          flags = u32()
        if ((flags & 0x7f00ffff) !== 0 || ((flags >>> 16) & 255) > 28) error('Decimal corrupta.')
        const s = (lo + (mid << 32n) + (hi << 64n)).toString()
        return Number((flags >>> 31 ? '-' : '') + s + 'e-' + ((flags >>> 16) & 255))
      }
      case 4096:
        return [f64(), f64()]
      case 8192:
        return [i32(), i32(), i32(), i32()]
      case 16384:
        return text()
      case 256:
      case 32768:
        return raw(count(limit))
      case 65536: {
        const path = () =>
          byte() ? { folders: Array.from({ length: count(2048) }, text), file: text(), ext: text() } : null
        return { absolute: path(), relative: path() }
      }
      default:
        error('Tipus binari desconegut ' + type + '.')
    }
  }
  function node(depth) {
    if (depth > 100 || ++objects > 300000) error('Arbre massa profund o extens.')
    const start = at,
      version = byte(),
      name = text(),
      index = i32()
    if (version !== 1 && version !== 2) error('Versió de node desconeguda ' + version + '.')
    if (version === 2 && byte() && i32() !== -1)
      error('Taula de dades compartides heretada sense conversió.')
    const ni = count(200000),
      nc = count(150000)
    entries += ni
    if (entries > 600000) error('Massa camps al document.')
    const items = []
    for (let i = 0; i < ni; i++) {
      const start = at,
        label = text(),
        idx = i32(),
        type = i32()
      let value
      if (type < 0) {
        const n = count(12000000)
        if (-type === 2) value = raw(n)
        else {
          if (n > 1500000 || n > bytes.length - at) error('Vector de dades massa gran.')
          value = Array.from({ length: n }, () => scalar(-type))
        }
      } else value = scalar(type)
      items.push({ name: label, index: idx, type, value, raw: bytes.subarray(start, at) })
    }
    const children = Array.from({ length: nc }, () => node(depth + 1))
    return { name, index, version, items, children, raw: bytes.subarray(start, at) }
  }
  const root = node(0)
  if (at !== bytes.length) error('Bytes sobrants després de l’arrel.')
  return root
}
export const item = (n, key, index = -1) => n?.items.find((i) => i.name === key && i.index === index)?.value
export const child = (n, key, index = -1) => n?.children.find((i) => i.name === key && i.index === index)
export const children = (n, key) =>
  (n?.children ?? []).filter((c) => c.name === key).sort((a, b) => a.index - b.index)
export const field = (name, type, value, index = -1) => ({ name, type, value, index })
export const chunk = (name, items = [], children = [], index = -1) => ({
  name,
  items,
  children,
  index,
  version: 2,
})
// Raw fields from a vendor archive keep their original bits, including Decimal scale,
// reserved strings, serializable values, date precision and floating point encodings.
export function encodeRoot(root) {
  const chunks = []
  function scalarBytes(size, method, n) {
    const b = new Uint8Array(size)
    new DataView(b.buffer)[method](0, n, true)
    chunks.push(b)
  }
  const byte = (n) => scalarBytes(1, 'setUint8', n),
    int = (n) => scalarBytes(4, 'setInt32', n)
  const text = (s) => {
    const b = encoder.encode(s)
    let n = b.length
    while (n >= 128) {
      byte((n % 128) + 128)
      n = Math.floor(n / 128)
    }
    byte(n)
    chunks.push(b)
  }
  function scalar(t, v) {
    switch (t) {
      case 1:
      case 2:
        byte(Number(v))
        break
      case 4:
        int(v)
        break
      case 8:
        scalarBytes(4, 'setUint32', v)
        break
      case 16:
      case 64:
        scalarBytes(8, 'setBigInt64', BigInt(v))
        break
      case 32:
        scalarBytes(8, 'setBigUint64', BigInt(v))
        break
      case 512:
        scalarBytes(4, 'setFloat32', v)
        break
      case 1024:
        scalarBytes(8, 'setFloat64', v)
        break
      case 128: {
        if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) error('GUID incorrecte.')
        const h = v.replaceAll('-', '')
        chunks.push(Uint8Array.from(order, (i) => parseInt(h.slice(i * 2, i * 2 + 2), 16)))
        break
      }
      case 2048: {
        if (!Number.isFinite(v)) error('Decimal no finit.')
        const [mant, exp = '0'] = Math.abs(v).toString().split('e')
        let digits = (mant.split('.')[1] || '').length - Number(exp),
          n = BigInt(mant.replace('.', ''))
        if (digits < 0) {
          n *= 10n ** BigInt(-digits)
          digits = 0
        }
        if (digits > 28 || n >> 96n) error('Valor fora de la precisió decimal GH2.')
        for (let i = 0; i < 3; i++) {
          scalarBytes(4, 'setUint32', Number(n & 0xffffffffn))
          n >>= 32n
        }
        scalarBytes(4, 'setUint32', digits * 65536 + (v < 0 ? 0x80000000 : 0))
        break
      }
      case 8192:
        for (const n of v) int(n)
        break
      case 16384:
        text(v)
        break
      default:
        error('Escriptura de tipus no admesa ' + t + '.')
    }
  }
  function write(n) {
    byte(n.version ?? 2)
    text(n.name)
    int(n.index ?? -1)
    if ((n.version ?? 2) === 2) byte(0)
    int(n.items.length)
    int(n.children.length)
    for (const f of n.items) {
      if (f.raw) {
        chunks.push(f.raw)
        continue
      }
      text(f.name)
      int(f.index ?? -1)
      int(f.type)
      if (f.type < 0) {
        int(f.value.length)
        if (f.type === -2) chunks.push(Uint8Array.from(f.value))
        else for (const a of f.value) scalar(-f.type, a)
      } else scalar(f.type, f.value)
    }
    for (const c of n.children) write(c)
  }
  write(root)
  const output = new Uint8Array(chunks.reduce((s, x) => s + x.length, 0))
  let pos = 0
  for (const b of chunks) {
    output.set(b, pos)
    pos += b.length
  }
  return output
}
