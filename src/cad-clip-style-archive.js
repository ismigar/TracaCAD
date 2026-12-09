import { at, chunk, equal, guid, merge, name, nested, version, view } from './cad-nurbs-archive.js'

const objectTable = 0x10000013, objectRecord = 0x20008070
const objectType = 0x82000071, attributes = 0x02008072
const classObject = 0x27ffa, classId = 0x2fffb, classData = 0x2fffc
const anonymous = 0x40008000, clipType = 0x20000000, endOfFile = 0x7fff
const clippingSurface = guid('dbc5a584-ce3f-4170-98a8-497069ca5c36')
const hasStyle = bytes => bytes.some(value => value !== 0)

function children(bytes, start, end) {
  const result = []
  for (let offset = start; offset < end;) {
    const record = at(bytes, offset)
    if (!record || record.end > end) return null
    result.push(record)
    offset = record.end
  }
  return result
}

function archiveParts(bytes) {
  const header = new TextDecoder().decode(bytes.subarray(0, 32))
  if (!/^3D Geometry File Format\s+(80|90)$/.test(header)) return null
  const records = children(bytes, 32, bytes.length)
  const table = records?.find(record => record.t === objectTable)
  const eof = records?.at(-1)
  if (!table || eof?.t !== endOfFile || eof.end - eof.start !== 8) return null
  const objects = children(bytes, table.start, table.end)
  return objects ? { table, objects, eof } : null
}

function clipRecord(bytes, record) {
  if (record.t !== objectRecord) return null
  const fields = children(bytes, record.start, record.end - 4)
  const type = fields?.[0]
  const d = view(bytes)
  if (type?.t !== objectType || d.getUint32(type.p + 4, true) !== clipType) return null
  const object = fields.find(entry => entry.t === classObject)
  const attrs = fields.find(entry => entry.t === attributes)
  if (!object || !attrs || attrs.end - attrs.start < 21 || bytes[attrs.start] >> 4 !== 2) return null
  const entries = children(bytes, object.start, object.end)
  const typeId = entries?.find(entry => entry.t === classId)
  const data = entries?.find(entry => entry.t === classData)
  if (!typeId || !data || !equal(bytes.subarray(typeId.start, typeId.end - 4), clippingSurface)) return null
  const surface = at(bytes, data.start)
  if (surface?.t !== anonymous || surface.end !== data.end - 4 || surface.end - surface.start < 12 ||
      d.getUint32(surface.start, true) !== 1) return null
  const minor = d.getUint32(surface.start + 4, true)
  if (minor > 1) return null
  const plane = at(bytes, surface.start + 8)
  const clipping = plane?.t === anonymous ? at(bytes, plane.end) : null
  if (clipping?.t !== anonymous || clipping.end !== surface.end - 4 - 16 * minor) return null
  return { id: name(bytes.subarray(attrs.start + 1, attrs.start + 17)), object, data, surface, plane, clipping, minor }
}

export function clipStylesInArchive(bytes) {
  const styles = new Map()
  for (const record of archiveParts(bytes)?.objects || []) {
    const clip = clipRecord(bytes, record)
    if (!clip?.minor) continue
    const style = bytes.subarray(clip.clipping.end, clip.surface.end - 4)
    if (hasStyle(style)) styles.set(clip.id, Uint8Array.from(style))
  }
  return styles
}

// 3DM container CRCs include their own primitive bytes, excluding nested chunks.
function replaceChild(bytes, parent, child, replacement) {
  const header = Uint8Array.from(bytes.subarray(parent.p, parent.start))
  view(header).setUint32(4, parent.end - parent.start + replacement.length - (child.end - child.p), true)
  return merge([header, bytes.subarray(parent.start, child.p), replacement, bytes.subarray(child.end, parent.end)])
}

export function preserveClipStyles(bytes, styles) {
  if (!styles?.size) return bytes
  const parts = archiveParts(bytes)
  if (!parts) return bytes
  const { table, objects, eof } = parts
  let changed = false
  const records = objects.map(record => {
    const clip = clipRecord(bytes, record)
    const exact = bytes.subarray(record.p, record.end)
    const style = clip && styles.get(clip.id)
    if (!style || (clip.minor && hasStyle(bytes.subarray(clip.clipping.end, clip.surface.end - 4)))) return exact
    const surface = chunk(anonymous, [
      ...version(1),
      nested(bytes.subarray(clip.plane.p, clip.plane.end)),
      nested(bytes.subarray(clip.clipping.p, clip.clipping.end)),
      style,
    ])
    const data = replaceChild(bytes, clip.data, clip.surface, surface)
    const object = replaceChild(bytes, clip.object, clip.data, data)
    changed = true
    return replaceChild(bytes, record, clip.object, object)
  })
  if (!changed) return bytes
  const updatedTable = chunk(objectTable, records)
  const ending = Uint8Array.from(bytes.subarray(eof.p))
  view(ending).setBigUint64(eof.start - eof.p, BigInt(bytes.length + updatedTable.length - (table.end - table.p)), true)
  return merge([bytes.subarray(0, table.p), updatedTable, bytes.subarray(table.end, eof.p), ending])
}
