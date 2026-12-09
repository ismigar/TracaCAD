import {at,chunk,view} from './cad-nurbs-archive.js'

// ON_3dmAnnotationSettings::Write, versions 1.2–1.4. The font name is a
// counted UTF-16 string. World-view hatch scale follows world-view text scale.
const settingsTable=0x10000015, annotation=0x20008034
const cached=new WeakMap()
function record(bytes) {
  for(let p=32;p<bytes.length;) {
    const table=at(bytes,p)
    if(!table)return null
    if(table.t===settingsTable){
      for(let pos=table.start;pos<table.end;){
        const row=at(bytes,pos)
        if(!row || row.end>table.end)return null
        if(row.t===annotation){
          const buffer=view(bytes),font=row.start+1+7*8+7*4
          if(font+4>row.end-4 || bytes[row.start]>>4!==1 || (bytes[row.start]&15)<2)return null
          const count=buffer.getUint32(font,true)
          const scale=font+4+2*count+8+1,flag=scale+8
          if(flag>=row.end-4)return null
          return {row,scale,flag}
        }
        pos=row.end
      }
      return null
    }
    p=table.end
  }
  return null
}
export function archivedHatchScale(bytes) {
  const entry=record(bytes)
  if(!entry)return null
  const scale=view(bytes).getFloat64(entry.scale,true)
  if(!Number.isFinite(scale) || scale<=0 || bytes[entry.flag]>1)return null
  return {enabled:bytes[entry.flag]===1,scale}
}
export function modelHatchScale(model) {
  if(!cached.has(model.doc))cached.set(model.doc,archivedHatchScale(model.doc.toByteArray())??{enabled:true,scale:1})
  return cached.get(model.doc)
}
export function setHatchScale(model,patch) {
  const current=modelHatchScale(model),next={...current,...patch}
  if(typeof next.enabled!=='boolean' || !Number.isFinite(next.scale) || next.scale<=0)throw Error('El factor de trama ha de ser positiu i finit.')
  if(next.enabled===current.enabled && next.scale===current.scale)return false
  return model.change(()=>{
    const bytes=model.bytes(),entry=record(bytes)
    if(!entry)throw Error('El model no conté el registre d’escala de trama.')
    const {row}=entry
    view(bytes).setFloat64(entry.scale,next.scale,true);bytes[entry.flag]=Number(next.enabled)
    // The annotation record contains primitive fields, and the settings table has no CRC of its own.
    bytes.set(chunk(annotation,[bytes.subarray(row.start,row.end-4)]),row.p)
    const doc=model.r.File3dm.fromByteArray(bytes)
    if(!doc)throw Error('No s’ha pogut obrir la configuració de trama modificada.')
    model.swap(doc);cached.set(doc,next)
    return true
  })
}

