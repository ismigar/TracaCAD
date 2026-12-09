import { at, chunk, doubles, equal, guid, merge, name, nested, short, uint, view } from './cad-nurbs-archive.js'

const tableType=0x10000017, tableIdType=0x20008080, tableBodyType=0x20000081
const classType=0x27ffa, dataType=0x27ffd, headerType=0x2fff9, anonymous=0x40008000
const objectTable=0x10000013, objectRecord=0x20008070, endType=0x7fff
const appId=guid('fcea57ae-7c24-4bc5-a067-1dffa6139859')
const classId=guid('4c865638-2d45-4f5d-9f10-618a0dbd3978')
const dataId=guid('e142da6f-d632-4412-aff8-37df51c61556')
const placeholder='Place Holder'
const decoder=new TextDecoder('utf-16le',{fatal:true})
const data64=bytes=>{
  let out=''
  for(let i=0;i<bytes.length;i+=24576)out+=String.fromCharCode(...bytes.subarray(i,i+24576))
  return btoa(out)
}
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
function textBytes(text) {
  const b=new Uint8Array(4+2*(text.length+1)),v=view(b)
  v.setUint32(0,text.length+1,true)
  for(let i=0;i<text.length;i++)v.setUint16(4+2*i,text.charCodeAt(i),true)
  return b
}
function readText(b,start,end) {
  if(start+4>end)return null
  const n=view(b).getUint32(start,true),next=start+4+2*n
  if(!n || next>end || view(b).getUint16(next-2,true)!==0)return null
  try {return [decoder.decode(b.subarray(start+4,next-2)),next]} catch {return null}
}
function records(b,start,end) {
  const rows=[]
  for(let p=start;p<end;) {
    const row=at(b,p)
    if(!row || row.end>end)throw Error('El 3DM conté un registre de posició incomplet.')
    rows.push(row)
    p=row.end
  }
  return rows
}
function isPositionTable(b,row) {
  if(row.t!==tableType)return false
  const id=at(b,row.start)
  return id?.t===tableIdType && equal(appId,b.subarray(id.start,id.start+16))
}
function readTable(b,row) {
  const header=at(b,row.start),body=at(b,header.end)
  if(body?.t!==tableBodyType || body.end>row.end || body.end-body.start<8 ||
      view(b).getUint32(body.start,true)!==1)return null
  let p=body.start+4
  for(let i=0;i<2;i++){
    const item=readText(b,p,body.end)
    if(!item || item[0]!==placeholder)return null
    p=item[1]
  }
  if(p+4>body.end)return null
  const count=view(b).getUint32(p,true), entries=[]
  p+=4
  if(count>(body.end-p)/22)return null
  for(let i=0;i<count;i++){
    if(p+16>body.end)return null
    const id=name(b.subarray(p,p+16)),item=readText(b,p+16,body.end)
    if(!item)return null
    entries.push({id,name:item[0]})
    p=item[1]
  }
  return p===body.end && new Set(entries.map(row=>row.id)).size===count ? entries : null
}
export function namedPositionTable(bytes) {
  if(bytes.length<32 || ![80,90].includes(Number(String.fromCharCode(...bytes.subarray(24,32)).trim())))return []
  for(const row of records(bytes,32,bytes.length))if(isPositionTable(bytes,row))return readTable(bytes,row)
  return []
}
function positionData(b,row) {
  if(row.t!==dataType || b[row.start]!==0x22)return
  const h=at(b,row.start+1)
  if(h?.t!==headerType || h.end-h.start!==193 ||
     !equal(classId,b.subarray(h.start,h.start+16)) ||
     !equal(dataId,b.subarray(h.start+16,h.start+32)) ||
     !equal(appId,b.subarray(h.start+164,h.start+180)))return
  const payload=at(b,h.end)
  if(payload?.t!==anonymous || payload.end!==row.end || payload.end-payload.start<12)
    throw Error('Les dades de posició de l’objecte són incompletes.')
  const v=view(b),item=readText(b,payload.start+4,payload.end-4)
  if(!item || item[0]!==placeholder || v.getUint32(payload.start,true)!==1 || item[1]+132>payload.end-4)
    throw Error('El format de posicions d’aquest objecte és desconegut.')
  const matrix=p=>Array.from({length:16},(_,i)=>v.getFloat64(p+8*i,true))
  const current=matrix(h.start+36),count=v.getUint32(item[1]+128,true),first=item[1]+132
  if(!current.every(Number.isFinite) || first+145*count!==payload.end-4)
    throw Error('Les dades de posició de l’objecte són invàlides.')
  const saved=[]
  for(let p=first;p<payload.end-4;p+=145){
    const transform=matrix(p+16)
    if(!transform.every(Number.isFinite) || b[p+144]>1)
      throw Error('La transformació desada és invàlida.')
    saved.push({id:name(b.subarray(p,p+16)),transform,flag:b[p+144]})
  }
  return {current,saved,header:h,payload,offset:item[1]}
}
function geometryData(g) {
  const encoding=g.encode(),b=from64(encoding.data),object=at(b,0)
  if(object?.t!==classType || object.end!==b.length)throw Error('No es pot llegir la geometria de l’objecte.')
  const rows=records(b,object.start,object.end)
  return {encoding,b,rows}
}
export function objectPositions(g) {
  const {b,rows}=geometryData(g)
  for(const row of rows){
    const data=positionData(b,row)
    if(data)return {current:data.current,saved:data.saved}
  }
}
export function namedPositionSignature(encoding) {
  const b=from64(encoding.data),c=at(b,0)
  if(c?.t!==classType || c.end!==b.length)return null
  const rows=records(b,c.start,c.end)
  for(const row of rows) {
    const data=positionData(b,row)
    if(data)return [data64(chunk(classType,rows.filter(r=>r!==row).map(r=>nested(b.subarray(r.p,r.end))))),
      data.current,data.saved]
  }
  return null
}
export function writeObjectPositions(r,g,{current,saved},keep) {
  const {encoding,b,rows}=geometryData(g)
  const data=saved.length ? chunk(dataType,[
    Uint8Array.of(0x22),
    nested(chunk(headerType,[classId,dataId,uint(1),doubles(current),appId,Uint8Array.of(1),
      uint(encoding.archive3dm),uint(encoding.opennurbs)])),
    nested(chunk(anonymous,[uint(1),textBytes(placeholder),doubles(current),uint(saved.length),
      ...saved.flatMap(row=>[guid(row.id),doubles(row.transform),Uint8Array.of(row.flag)])])),
  ]) : null
  const parts=rows.filter(row=>!positionData(b,row)).map(row=>nested(b.subarray(row.p,row.end)))
  if(data)parts.splice(parts.length-1,0,nested(data))
  const copy=keep(r.CommonObject.decode({...encoding,data:data64(chunk(classType,parts))}))
  if(!copy?.isValid)throw Error('No s’han pogut desar les posicions amb l’objecte.')
  return copy
}
function writeTable(entries,archive) {
  return chunk(tableType,[
    nested(chunk(tableIdType,[appId,nested(chunk(0x20008082,[uint(1),uint(0),Uint8Array.of(1),
      uint(archive),uint(0x92049a06)]))])),
    nested(chunk(tableBodyType,[uint(1),textBytes(placeholder),textBytes(placeholder),uint(entries.length),
      ...entries.flatMap(row=>[guid(row.id),textBytes(row.name)])])),
    nested(short(0xffffffff)),
  ])
}
function synchronizedClass(b,c) {
  const rows=records(b,c.start,c.end)
  for(const row of rows) {
    const data=positionData(b,row)
    if(!data)continue
    const current=doubles(data.current),old=b.subarray(data.offset,data.offset+128)
    if(equal(current,old))return
    const {payload,header}=data
    const updated=chunk(dataType,[Uint8Array.of(0x22),nested(b.subarray(header.p,header.end)),
      nested(chunk(anonymous,[b.subarray(payload.start,data.offset),current,
        b.subarray(data.offset+128,payload.end-4)]))])
    return chunk(classType,rows.map(child=>nested(child===row?updated:b.subarray(child.p,child.end))))
  }
}
function synchronizedObjects(b,table) {
  let changed=false
  const entries=records(b,table.start,table.end).map(row=>{
    if(row.t!==objectRecord)return b.subarray(row.p,row.end)
    // The record includes a type tag, the class and the object attributes.
    const children=records(b,row.start,row.end-4)
    const c=children.find(item=>item.t===classType),updated=c && synchronizedClass(b,c)
    if(!updated)return b.subarray(row.p,row.end)
    changed=true
    return chunk(objectRecord,children.map(item=>nested(item===c?updated:b.subarray(item.p,item.end))))
  })
  return changed ? chunk(objectTable,entries.map(nested)) : b.subarray(table.p,table.end)
}
export function withNamedPositions(b,entries) {
  if(entries===null)return b
  const rows=records(b,32,b.length),eof=rows.at(-1),archive=Number(String.fromCharCode(...b.subarray(24,32)).trim())
  if(eof?.t!==endType || eof.end-eof.start!==8)return b
  const original=rows.find(row=>isPositionTable(b,row))
  if(original && !readTable(b,original))return b
  let wrote=false
  const body=[]
  for(const row of rows.slice(0,-1)){
    if(row===original) {
      if(entries.length)body.push(JSON.stringify(entries)===JSON.stringify(readTable(b,row))?
        b.subarray(row.p,row.end):writeTable(entries,archive))
      wrote=true
    } else body.push(row.t===objectTable && entries.length?synchronizedObjects(b,row):b.subarray(row.p,row.end))
  }
  if(!wrote && entries.length)body.push(writeTable(entries,archive))
  const head=b.subarray(0,32),tail=b.slice(eof.p)
  view(tail).setUint32(12,head.length+body.reduce((sum,p)=>sum+p.length,0)+tail.length,true)
  return merge([head,...body,tail])
}
