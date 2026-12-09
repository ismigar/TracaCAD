// Smooth level-zero SubD records from the public OpenNURBS v6 archive format.
// The CRC of a parent covers its own fields; a nested chunk owns its own CRC.
const checksum = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let b = 0; b < 8; b++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  return c
})
function crc32(bytes) {
  let c = 0xffffffff
  for (const v of bytes) c = checksum[(c ^ v) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
class BufferWriter {
  constructor() {
    this.bytes = new Uint8Array(1024)
    this.pos = 0
    this.view = new DataView(this.bytes.buffer)
  }
  grow(n) {
    if (this.pos + n > this.bytes.length) {
      const a = new Uint8Array(Math.max(this.pos + n, 2 * this.bytes.length))
      a.set(this.bytes)
      this.bytes = a
      this.view = new DataView(a.buffer)
    }
  }
  u8(v) {
    this.grow(1)
    this.bytes[this.pos++] = v
  }
  u16(v) {
    this.grow(2)
    this.view.setUint16(this.pos, v, true)
    this.pos += 2
  }
  u32(v) {
    this.grow(4)
    this.view.setUint32(this.pos, v, true)
    this.pos += 4
  }
  double(v) {
    this.grow(8)
    this.view.setFloat64(this.pos, v, true)
    this.pos += 8
  }
  add(bytes) {
    this.grow(bytes.length)
    this.bytes.set(bytes, this.pos)
    this.pos += bytes.length
  }
  finish() {
    return this.bytes.subarray(0, this.pos)
  }
}
function chunk(id, payload, kids = [], crc = true) {
  const out = new BufferWriter()
  out.u32(id)
  out.u32(payload.length + kids.reduce((s, b) => s + b.length, 0) + (crc ? 4 : 0))
  out.u32(0)
  out.add(payload)
  kids.forEach((k) => out.add(k))
  if (crc) out.u32(crc32(payload))
  return out.finish()
}
function topology(vertices, faces) {
  if (
    !vertices.length ||
    faces.length < 4 ||
    vertices.some((p) => p.length !== 3 || !p.every(Number.isFinite))
  )
    throw Error('La xarxa SubD no té una gàbia finita.')
  const edges = [],
    byKey = new Map(),
    verticesToEdges = vertices.map(() => []),
    verticesToFaces = vertices.map(() => [])
  const facesToEdges = faces.map((face, i) => {
    if (face.length < 3 || face.length > 65535 || new Set(face).size !== face.length)
      throw Error('La gàbia SubD conté una cara degenerada.')
    return face.map((a, j) => {
      const b = face[(j + 1) % face.length]
      if (!Number.isInteger(a) || a < 0 || a >= vertices.length) throw Error('Índex de vèrtex SubD invàlid.')
      const key = a < b ? a + '/' + b : b + '/' + a
      if (!byKey.has(key)) {
        byKey.set(key, edges.length)
        edges.push({ a, b, faces: [] })
        verticesToEdges[a].push([edges.length - 1, 0])
        verticesToEdges[b].push([edges.length - 1, 1])
      }
      const n = byKey.get(key),
        ed = edges[n],
        flip = ed.a === a ? 0 : 1
      ed.faces.push([i, flip])
      verticesToFaces[a].push([i, 0])
      return [n, flip]
    })
  })
  if (edges.some((e) => e.faces.length !== 2 || e.faces[0][1] === e.faces[1][1]))
    throw Error('Les cares de la gàbia SubD no formen una frontera orientada i tancada.')
  return { edges, facesToEdges, verticesToEdges, verticesToFaces }
}
export function encodeSubDCage(vertices, faces) {
  const { edges, facesToEdges, verticesToEdges, verticesToFaces } = topology(vertices, faces),
    nv = vertices.length,
    ne = edges.length,
    nf = faces.length
  if (nv + ne + nf > 1500000) throw Error('La gàbia supera els límits del motor SubD.')
  const level = new BufferWriter(),
    bbox = [1, 0, 0, -1, 0, 0],
    startE = 1 + nv,
    startF = 1 + nv + ne
  level.u32(1)
  level.u32(1)
  level.u16(0)
  for (let i = 0; i < 3; i++) level.u8(4)
  bbox.forEach((n) => level.double(n))
  ;[1, startE, startF, startF + nf].forEach((n) => level.u32(n))
  const base = (a, i) => {
    level.u32(a)
    level.u32(i + 1)
    level.u16(0)
    level.u8(0)
    level.u8(0)
  }
  const refs = (list, offset) => {
    level.u16(list.length)
    for (const [i, rev] of list) {
      level.u32(i + offset)
      level.u8(rev)
    }
  }
  for (const [i, v] of vertices.entries()) {
    base(1 + i, i)
    level.u8(1)
    v.forEach((x) => level.double(x))
    level.u16(verticesToEdges[i].length)
    level.u16(verticesToFaces[i].length)
    level.u8(0)
    refs(verticesToEdges[i], startE)
    refs(verticesToFaces[i], startF)
    level.u8(0)
  }
  for (const [i, e] of edges.entries()) {
    base(startE + i, i)
    level.u8(1)
    level.u16(e.faces.length)
    for (let j = 0; j < 3; j++) level.double(0)
    refs(
      [
        [e.a, 0],
        [e.b, 0],
      ],
      1,
    )
    refs(e.faces, startF)
    level.u8(0)
  }
  for (const [i, edges] of facesToEdges.entries()) {
    base(startF + i, i)
    level.u32(0)
    level.u32(0)
    level.u16(edges.length)
    refs(edges, startE)
    level.u8(0)
  }
  level.u8(0)
  const dim = new BufferWriter()
  ;[1, 0, 1, nv, ne, nf].forEach((x) => dim.u32(x))
  bbox.forEach((n) => dim.double(n))
  const anon = 0x40008000,
    kids = [
      chunk(
        0x2fffb,
        Uint8Array.of(217, 164, 155, 240, 91, 69, 195, 66, 186, 59, 230, 204, 172, 239, 133, 59),
      ),
      chunk(0x2fffc, Uint8Array.of(1), [chunk(anon, dim.finish(), [chunk(anon, level.finish())])]),
      chunk(0x80027fff, new Uint8Array(), [], false),
    ]
  const file = chunk(0x27ffa, new Uint8Array(), kids, false)
  let binary = ''
  for (let i = 0; i < file.length; i += 16384) binary += String.fromCharCode(...file.subarray(i, i + 16384))
  return { version: 10000, archive3dm: 60, opennurbs: -1844930024, data: btoa(binary) }
}
