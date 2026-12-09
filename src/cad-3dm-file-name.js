import { at, chunk, equal, merge, view } from './cad-nurbs-archive.js'

const propertiesTable = 0x10000014
const archiveNameType = 0x20008027
const openNurbsVersion = 0xa0000026
const tableEnd = 0xffffffff
const eofType = 0x7fff

function properties(bytes) {
  let table, eof
  for (let offset = 32; offset < bytes.length;) {
    const row = at(bytes, offset)
    if (!row) return null
    if (row.t === propertiesTable) {
      if (table) throw Error('El 3DM té més d’una taula de propietats.')
      table = row
    }
    if (row.t === eofType) eof = row
    offset = row.end
  }
  if (!table || !eof || eof.end !== bytes.length || eof.end - eof.start !== 8) return null
  return { table, eof }
}

function nameSlot(bytes, table) {
  const data = view(bytes)
  let record, insert = table.start
  for (let offset = table.start; offset < table.end;) {
    const row = at(bytes, offset)
    if (!row || row.end > table.end) break
    if (row.t === openNurbsVersion) insert = row.end
    if (row.t === archiveNameType) {
      if (record) throw Error('El 3DM té més d’una propietat de nom original.')
      const count = row.end - row.start >= 8 ? data.getUint32(row.start, true) : -1
      if (row.end - row.start !== 8 + count * 2 || count < 0 ||
          (count !== 0 && data.getUint16(row.end - 6, true) !== 0) ||
          !equal(bytes.subarray(row.p, row.end), chunk(archiveNameType, [bytes.subarray(row.start, row.end - 4)])))
        throw Error('La propietat del nom original del 3DM està malmesa.')
      record = { ...row, meaningful: count > 1 }
    }
    if (row.t === tableEnd && row.end === table.end) return { insert, record }
    offset = row.end
  }
  throw Error('La taula de propietats del 3DM està malmesa.')
}

export function readArchiveFileName(bytes) {
  const major = Number(String.fromCharCode(...bytes.subarray(24, 32)).trim())
  if (major !== 80 && major !== 90) return null
  const layout = properties(bytes)
  if (!layout) return null
  const { record } = nameSlot(bytes, layout.table)
  return record?.meaningful ? Uint8Array.from(bytes.subarray(record.p, record.end)) : null
}

export function preserveArchiveFileName(bytes, sourceName) {
  if (!sourceName) return bytes
  const layout = properties(bytes)
  if (!layout) throw Error('El 3DM de destinació no té una taula de propietats llegible.')
  const { table, eof } = layout
  const { record, insert } = nameSlot(bytes, table)
  if (record?.meaningful) {
    if (!equal(sourceName, bytes.subarray(record.p, record.end)))
      throw Error('El desament 3DM canviaria la propietat del nom original.')
    return bytes
  }
  const propertyTable = chunk(propertiesTable, [
    bytes.subarray(table.start, record?.p ?? insert),
    sourceName,
    bytes.subarray(record?.end ?? insert, table.end),
  ])
  const tail = Uint8Array.from(bytes.subarray(eof.p))
  view(tail).setUint32(12, bytes.length - (table.end - table.p) + propertyTable.length, true)
  return merge([bytes.subarray(0, table.p), propertyTable, bytes.subarray(table.end, eof.p), tail])
}
