// Canonical OpenNURBS v8 SubD archive. Each nested chunk owns its checksum.
// References are archive component indices with a type and a primary-motif bit.
// The OpenNURBS reader translates these to native links; no runtime pointers are edited.
const anon=0x40008000,classObject=0x27ffa,classId=0x2fffb,classData=0x2fffc
const subdId=Uint8Array.of(0xd9,0xa4,0x9b,0xf0,0x5b,0x45,0xc3,0x42,0xba,0x3b,0xe6,0xcc,0xac,0xef,0x85,0x3b)
export const reflectId=Uint8Array.of(0xbd,0x7a,0x6c,0x3c,0xd5,0xf3,0xc2,0x41,0x96,0xc9,0xdb,0x9a,0xea,0xf0,0x6e,0x90)
const invalid=()=>{throw Error('El registre de simetria SubD no té una estructura compatible.')}
const dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength)
const u32=x=>{const a=new Uint8Array(4);dv(a).setUint32(0,x,true);return a}
const numeric=x=>{const a=new Uint8Array(8*x.length),v=dv(a);x.forEach((k,i)=>v.setFloat64(8*i,k,true));return a}
const concat=parts=>{
  const size=parts.reduce((n,a)=>n+a.length,0)
  if(size>134217728)invalid()
  const out=new Uint8Array(size);let at=0
  for(const a of parts){out.set(a,at);at+=a.length}
  return out
}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?(c>>>1)^0xedb88320:c>>>1;return c})
function crc(parts){
 let v=0xffffffff
 for(const a of parts)for(const b of a)v=(v>>>8)^table[(v^b)&255]
 return (v^0xffffffff)>>>0
}
const block=raw=>({raw})
function chunk(type,parts,checksum=true){
  const bytes=parts.map(a=>a.raw||a),data=checksum?[...bytes,u32(crc(parts.filter(x=>!x.raw)))]:bytes
  return concat([u32(type),u32(data.reduce((n,v)=>n+v.length,0)),u32(0),...data])
}
function header(bytes,start,type){
  const v=dv(bytes)
  if(start<0||start+12>bytes.length||v.getUint32(start,true)!==type||v.getUint32(start+8,true)!==0)invalid()
  const stop=start+12+v.getUint32(start+4,true)
  if(stop>bytes.length)invalid()
  return {start,body:start+12,stop}
}
function eq(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i])}
export function containsBytes(body,pattern){
  for(let at=body.indexOf(pattern[0]);at>=0;at=body.indexOf(pattern[0],at+1))
    if(eq(body.subarray(at,at+pattern.length),pattern))return true
  return false
}
function encode(bytes,version){
  const chunks=[]
  for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
  return {version:10000,archive3dm:80,opennurbs:version,data:btoa(chunks.join(''))}
}
function decode(encoded){return Uint8Array.from(atob(encoded.data),c=>c.charCodeAt(0))}
export function archiveOfSubD(model,geometry,keep){
  if(!(geometry instanceof model.r.SubD))throw Error('Selecciona un SubD.')
  const d=keep(new model.r.File3dm()),objects=d.objects();keep({delete:()=>d.delete.call(objects)})
  model.checkId(objects.add(geometry,keep(new model.r.ObjectAttributes())))
  const entire=d.toByteArray(),v=dv(entire),library=geometry.encode().opennurbs
  // The isolated document has exactly one model object. Validate the outer
  // class header and its UUID; a class identifier may also appear in user data.
  let found
  for(let i=entire.indexOf(0xfa);i>=0;i=entire.indexOf(0xfa,i+1)){
    if(i+58>entire.length||v.getUint32(i,true)!==classObject||
      v.getUint32(i+12,true)!==classId||v.getUint32(i+16,true)!==20||
      !eq(entire.subarray(i+24,i+40),subdId)||v.getUint32(i+44,true)!==classData)continue
    const h=header(entire,i,classObject)
    if(found)invalid()
    found=entire.subarray(i,h.stop)
  }
  if(!found)invalid()
  return {bytes:found,library}
}
class Cursor{
  constructor(bytes,start,stop){this.bytes=bytes;this.v=dv(bytes);this.p=start;this.stop=stop}
  take(n){if(n<0||this.p+n>this.stop)invalid();const i=this.p;this.p+=n;return i}
  byte(){return this.bytes[this.take(1)]}
  short(){return this.v.getUint16(this.take(2),true)}
  uint(){return this.v.getUint32(this.take(4),true)}
  refs(record){
    const count=this.short(),start=this.take(count*5)
    if(record)record.connections=Array.from({length:count},(_,i)=>this.v.getUint32(start+5*i,true)+'/'+this.bytes[start+5*i+4]).join(',')
    return count
  }
  additions(){for(;;){const size=this.byte();if(size===255)return;if(size===254)invalid();this.take(size)}}
}
function levelData(bytes,h){
  const c=new Cursor(bytes,h.body,h.stop-4)
  if(c.uint()!==1||c.uint()!==1)invalid()
  c.take(2+3+48)
  const p=[c.uint(),c.uint(),c.uint(),c.uint()]
  if(p[0]!==1||p[3]>1500001||p.some((n,i)=>i>0&&n<p[i-1]))invalid()
  const records=[]
  for(let group=0;group<3;group++)for(let i=p[group];i<p[group+1];i++){
    const archive=c.uint(),id=c.uint();if(archive!==i||!id)invalid()
    c.take(2)
    const displace=c.byte();if(displace!==0&&displace!==24)invalid();c.take(displace)
    const groupId=c.byte();if(groupId!==0&&groupId!==4)invalid();c.take(groupId)
    const start=c.p,size=c.byte();let next=0,flags=0
    if(size===5){next=c.uint();flags=c.byte()}
    else if(size!==0)invalid()
    const stop=c.p;c.additions()
    const entry={id,archive,type:2+2*group,start,stop,next,primary:Boolean(flags&1)}
    if(size!==0 && ((flags&6)!==entry.type||next<p[group]||next>=p[group+1]))invalid()
    if(group===0){
      entry.tag=c.byte();const off=c.take(24);entry.point=[0,8,16].map(n=>c.v.getFloat64(off+n,true))
      const ec=c.short(),fc=c.short(),saved=c.byte()
      if(saved===4){const n=c.uint();if(n>fc)invalid();c.take(n*101)}else if(saved!==0)invalid()
      if(c.refs()!==ec||c.refs()!==fc)invalid()
    }else if(group===1){
      entry.tag=c.byte();const fc=c.short(),weight=c.take(24)
      if(c.refs(entry)!==2||c.refs()!==fc)invalid()
      const second=bytes[c.p]===8?c.v.getFloat64(c.p+1,true):0
      entry.sharpness=c.v.getFloat64(weight+16,true)+'/'+second
    }else{
      c.take(8);const ec=c.short();if(c.refs(entry)!==ec)invalid()
    }
    c.additions();records.push(entry)
  }
  if(c.byte()!==0||c.p!==c.stop)invalid()
  return {h,records}
}
export function readSubDSymmetry(input){
 const bytes=input.bytes||decode(input),view=dv(bytes),root=header(bytes,0,classObject)
 const id=header(bytes,root.body,classId);if(!eq(bytes.subarray(id.body,id.body+16),subdId))invalid()
 const data=header(bytes,id.stop,classData);if(bytes[data.body]!==1)invalid()
 const sub=header(bytes,data.body+1,anon);if(sub.stop!==data.stop-4)invalid()
 const head=sub.body,n=view.getUint32(head+8,true)
 if(view.getUint32(head,true)!==1||view.getUint32(head+4,true)!==4||n<1||n>64)invalid()
 let pos=head+72
 const levels=[]
 for(let i=0;i<n;i++){const h=header(bytes,pos,anon);levels.push(levelData(bytes,h));pos=h.stop}
 const mapping=header(bytes,pos+1,anon),sym=header(bytes,mapping.stop,anon)
 if(view.getUint32(sym.body,true)!==1)invalid()
 const type=bytes[sym.body+8],isSynced=bytes[sym.stop+8]===1
 const hash=header(bytes,sym.stop+26,anon);if(hash.stop!==sub.stop-4)invalid()
 let plane,coordinate
 if(type===1){
   const detail=header(bytes,sym.body+33,anon)
   if(!eq(bytes.subarray(sym.body+17,sym.body+33),reflectId)||detail.body+40>detail.stop)invalid()
   plane=[0,8,16,24].map(k=>view.getFloat64(detail.body+8+k,true));coordinate=bytes[detail.stop]
 }
 return {bytes,library:input.library??input.opennurbs,root,data,sub,levels,mapping,sym,hash,type,isSynced,plane,coordinate}
}
function symmetryChunk(plane,coordinate){
 const version=(m)=>[u32(1),u32(m)]
 if(!plane)return chunk(anon,[...version(4),Uint8Array.of(0)])
 if(plane.length!==4||!plane.every(Number.isFinite)||Math.abs(Math.hypot(...plane.slice(0,3))-1)>1e-9||![1,2].includes(coordinate))invalid()
 const geometry=chunk(anon,[...version(3),numeric(plane)])
 // The v2 descriptor stores the coordinate system. The enclosing SubD's
 // synchronized flag makes the public reader compute its topology/geometry hashes.
 return chunk(anon,[...version(2),Uint8Array.of(1),u32(2),u32(1),reflectId,block(geometry),Uint8Array.of(coordinate)])
}
export function writeSubDSymmetry(state,plane,coordinate,groups,renderSource=state){
 const {bytes,root,data,sub,levels,mapping,sym,hash}=state
 if(plane&&levels.length!==1)throw Error('La creació de simetria requereix un sol nivell de control.')
 function rebuildLevel({h,records}){
   const byName=new Map(records.map(r=>[r.type+'/'+r.id,r.archive])),pieces=[];let at=h.body
   for(const record of records){
     pieces.push(bytes.subarray(at,record.start))
     if(!plane)pieces.push(Uint8Array.of(0))
     else{
       const link=groups.get(record.type+'/'+record.id),next=link&&byName.get(record.type+'/'+link.id)
       if(!next)invalid()
       pieces.push(Uint8Array.of(5),u32(next),Uint8Array.of(record.type+(link.primary?1:0)))
     }
     at=record.stop
   }
   pieces.push(bytes.subarray(at,h.stop-4));return chunk(anon,pieces)
 }
 const source=renderSource.bytes,render=source.subarray(renderSource.mapping.start,renderSource.mapping.stop),descriptor=symmetryChunk(plane,coordinate)
 const props=bytes.slice(sym.stop,hash.start);props[8]=plane?1:0
 if(renderSource!==state){
   // Existing faces keep their source mapping. The former topology hash is historical
   // once a new reflected net exists; never mark that old atlas as current.
   props.set(source.subarray(renderSource.sym.stop+9,renderSource.hash.start),9);props[25]=0
 }
 const inner=chunk(anon,[bytes.subarray(sub.body,levels[0].h.start),...levels.map(l=>block(rebuildLevel(l))),
   source.subarray(renderSource.mapping.start-1,renderSource.mapping.start),block(render),block(descriptor),props,block(source.subarray(renderSource.hash.start,renderSource.hash.stop))])
 const classDataBytes=chunk(classData,[bytes.subarray(data.body,sub.start),block(inner)])
 return encode(chunk(classObject,[bytes.subarray(root.body,data.start),classDataBytes,bytes.subarray(data.stop,root.stop)],false),state.library)
}
export function reflectionGroups(state){
 if(state.type!==1||state.levels.length!==1)return null
 const rows=state.levels[0].records,lookup=new Map(rows.map(r=>[r.archive,r])),groups=new Map()
 for(const r of rows){
   const n=lookup.get(r.next)
   if(!n||n.type!==r.type||n.next!==r.archive||(r===n?!r.primary:r.primary===n.primary))invalid()
   groups.set(r.type+'/'+r.id,{id:n.id,primary:r.primary})
 }
 return groups
}
