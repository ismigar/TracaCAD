import {at,chunk,merge,name,view} from './cad-nurbs-archive.js'

const lightTable = 0x10000012
const lightRecord = 0x20008060
const lightAttributes = 0x02008061
const endOfTable = 0xffffffff
const endOfFile = 0x7fff

function records(bytes,start,end) {
  const result=[]
  for (let offset=start;offset<end;) {
    const record=at(bytes,offset)
    if (!record || record.end>end) throw Error('Taula de llums 3DM no vàlida.')
    result.push(record)
    offset=record.end
  }
  return result
}

export function readLightTable(bytes) {
  const file=records(bytes,32,bytes.length)
  const table=file.find(record=>record.t===lightTable)
  const eof=file.at(-1)
  if (!table || eof?.t!==endOfFile || eof.end-eof.start!==8)
    throw Error('No s’ha pogut llegir la taula de llums del document.')
  const sections=records(bytes,table.start,table.end)
  const end=sections.pop()
  if (end?.t!==endOfTable) throw Error('Taula de llums 3DM incompleta.')
  const lights=new Map()
  for (const record of sections) {
    if (record.t!==lightRecord) throw Error('Registre de llum 3DM desconegut.')
    const attrs=records(bytes,record.start,record.end-4).find(item=>item.t===lightAttributes)
    if (!attrs || attrs.end-attrs.start<21) throw Error('Falten els atributs d’un llum 3DM.')
    const id=name(bytes.subarray(attrs.start+1,attrs.start+17))
    if (lights.has(id)) throw Error('Identificador de llum 3DM duplicat.')
    lights.set(id,bytes.subarray(record.p,record.end))
  }
  return {table,eof,end,lights}
}

export function replaceLightRecords(bytes,replacements) {
  const {table,eof,end,lights}=readLightTable(bytes)
  for (const [id,record] of replacements) {
    if (record) lights.set(id,record)
    else lights.delete(id)
  }
  const updated=chunk(lightTable,[...lights.values(),bytes.subarray(end.p,end.end)])
  const ending=Uint8Array.from(bytes.subarray(eof.p))
  view(ending).setBigUint64(eof.start-eof.p,BigInt(bytes.length+updated.length-(table.end-table.p)),true)
  return merge([bytes.subarray(0,table.p),updated,bytes.subarray(table.end,eof.p),ending])
}
