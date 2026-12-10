// OpenNURBS v8 HistoryRecord table, using its published v1.2 record and v1.3
// object-reference schemas. Native ancestors, descendants and source command
// fields are required for CAD applications opening a saved construction history.
import { readMatchingLoftProfiles, nativeNormalLoftLimit } from './cad-loft-compat.js'
import { V } from './math.js'
import { validSymmetryArgs } from './cad-nurbs-symmetry.js'
import { remapTransform, validRemapFrame } from './cad-transform-extra.js'
import { owned } from './model.js'
import { validIsoHistoryArgs } from './cad-surface-edit.js'
import { nativeSimpleObjects, planeReflection, validNativeSimpleArgs } from './cad-native-copy-extrusion.js'
import { validSliceHistoryArgs } from './cad-clipping.js'
const historyTable = 0x10000026,
  historyRecord = 0x2000807b,
  anon = 0x40008000
const classObject = 0x27ffa,
  classId = 0x2fffb,
  classData = 0x2fffc,
  classEnd = 0x80027fff,
  tableEnd = 0xffffffff
const className = 'ecd0fd2f-2088-49dc-9641-9cf7a28ffa6b'
const schemas = {
  ExtrudeCrv: { tag: guid('678fb7a1-76ae-45c5-abff-c79b053ca759'), version: 20240419 },
  Loft: { tag: guid('1dd68b44-f04a-49a5-9732-545396545ff5'), version: 20260820 },
  Symmetry: { tag: guid('a9cce4e3-9210-4934-b5d4-240184917505'), version: 20210501 },
  RemapCPlane: { tag: guid('ca81db8b-c4d8-4dcd-b190-9f616fd6b417'), version: 20060106 },
  ExtractIsoCurve: { tag: guid('5991aa27-381f-4ad1-b9ed-742724bad551'), version: 20160205 },
  ExtractClippingSlices: { tag: guid('6674a18d-8368-4880-bb9a-7bc3a8faeefc'), version: 20150226 },
}
const clippingPlaneType = 536870912
const sliceLocations = ['center', 'front', 'back']
const sliceFields = new Map([[0,9],[1,9],[3,2],[4,3],[5,1],[6,1]])
const unset = -1.23432101234321e308
const modes = ['none', 'position', 'smooth']
const isGuid = (id) =>
  typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
const sourceKey = 'tracacad.surface-history.v1',
  importedKey = 'tracacad.native-symmetry-history.v1'
import {
  view,
  uint,
  doubles,
  merge,
  guid,
  name,
  equal,
  nested,
  version,
  chunk,
  short,
  at,
} from './cad-nurbs-archive.js'
import {
  identity,
  inverse,
  multiply,
  readNativeFrame,
  transformHistoryPlane,
} from './cad-nurbs-native-frame.js'
const cl = guid(className)
function managedId(child, tag) {
  const id = guid(child)
  for (let i = 0; i < 16; i++) {
    const bits = i === 7 ? 15 : i === 8 ? 63 : 255
    id[i] ^= tag[i] & bits
  }
  return id
}
export const sliceHistoryId = child => name(managedId(child,schemas.ExtractClippingSlices.tag))
function objRef(parent, kind) {
  return chunk(anon, [
    ...version(3),
    guid(parent),
    uint(0),
    uint(-1),
    uint(typeof kind === 'number' ? kind : kind === 'curve' ? 4 : kind === 'surface' ? 16 : kind === 'brep' ? 8 : -1),
    doubles([unset, unset, unset]),
    uint(0),
    uint(0),
    uint(-1),
    doubles(Array(4).fill(unset)),
    uint(0),
    doubles(Array(6).fill(unset)),
    uint(0),
  ])
}
const uuidList = (...ids) => chunk(anon, [...version(), uint(ids.length), ...ids.map(guid)])
function sortedParents(ids) {
  // OpenNURBS sorts antecedents by the UUID's serialized bytes, independent
  // of the evaluation order carried in the object-reference field.
  const sorted = ids.map(guid).sort((a,b)=>{
    const first = a.findIndex((byte,i)=>byte!==b[i])
    return first<0 ? 0 : a[first]-b[first]
  })
  return chunk(anon,[...version(),uint(sorted.length),...sorted])
}
const val = (type, id, count, ...parts) =>
  nested(chunk(anon, [...version(), uint(type), uint(id), uint(count), ...parts]))
// Rhino 9.1 native Loft with open aligned profiles, no start/end point,
// no simplification, and default section parameters. Normal beyond two
// sections also requires matching non-rational NURBS profile bases.
function loftValues(ids,style) {
  const values = [0,0,0,0,unset,unset,0,1,style==='straight'?3:0,0,0,10,0.001,3,3,1,0,1,0,2,2]
  const types = [2,2,2,2,5,5,1,1,2,2,2,2,3,2,2,1,1,1,1,2,2]
  return [...values.map((n,i)=>val(types[i],i+1,1,types[i]===5 ? doubles([n,n,n])
    : types[i]===3 ? doubles([n]) : types[i]===1 ? Uint8Array.of(n) : uint(n))),
    val(9,100,ids.length,...ids.map(id=>nested(objRef(id,'curve')))),
    val(3,101,ids.length,doubles(ids.map(()=>0))),
    val(1,102,ids.length,new Uint8Array(ids.length))]
}
const loftFields = (ids,style)=>chunk(anon,[...version(),uint(24),...loftValues(ids,style)])
export const validNativeLoftArgs = (args,count)=>Array.isArray(args)&&args.length===1&&
  (args[0]==='normal'&&count>=2&&count<=nativeNormalLoftLimit||args[0]==='straight'&&count>=2&&count<=160)
export function loftHistoryInputs(model,ids,style) {
  try {
    if(ids.length<2||ids.length>160||new Set(ids).size!==ids.length||
      !ids.every(id=>!model.worksessionReferences?.has(id)&&
        model.withObject(id,g=>g instanceof model.r.Curve&&g.isValid&&!g.isClosed))) return false
    return style!=='normal'||ids.length===2||owned(t=>{
      const profiles=ids.map(id=>model.withObject(id,g=>t(g.toNurbsCurve())))
      return Boolean(readMatchingLoftProfiles(profiles,t))
    })
  } catch { return false }
}
function readLoftRecord(bytes,{child,parents,id,fields,managed}) {
  if (parents.length<2||parents.length>160) return null
  let row=fields.start+12, inputs=null
  const v=view(bytes)
  for(let i=0;i<24;i++) {
    const f=at(bytes,row)
    if(f?.t!==anon||f.end>fields.end-4||f.end-f.start<24) return null
    if(v.getUint32(f.start+12,true)===100) {
      if(v.getUint32(f.start+8,true)!==9||v.getUint32(f.start+16,true)!==parents.length) return null
      inputs=[]
      for(let j=f.start+20;j<f.end-4;) {
        const ref=at(bytes,j)
        if(ref?.t!==anon||ref.end>f.end-4||ref.end-ref.start<28) return null
        inputs.push(name(bytes.subarray(ref.start+8,ref.start+24)))
        j=ref.end
      }
    }
    row=f.end
  }
  if(!inputs||inputs.length!==parents.length||new Set(inputs).size!==inputs.length||
     !inputs.every(x=>parents.includes(x))) return null
  const style=['normal','straight'].find(value=>validNativeLoftArgs([value],inputs.length)&&
    equal(loftFields(inputs,value),bytes.subarray(fields.p,fields.end)))
  if(!style) return null
  return {record:{cmd:'Loft',output:child,inputs,args:[style],nativeId:id,nativeLoft:true,
    axes:{x:[1,0,0],y:[0,1,0],n:[0,0,1]}},managed}
}
function symmetryValues(model, r) {
  const [kind, side, mode, origin, n] = r.args
  const x = V.unit(V.cross(r.axes.n, n)),
    y = V.cross(n, x),
    p = r.inputs[0]
  return [
    val(9, 1, 1, nested(objRef(p, kind))),
    val(2, 2, 1, uint(kind === 'surface' ? side : -1)),
    val(2, 3, 1, uint(kind === 'curve' ? side : -1)),
    val(5, 4, 1, doubles(origin)),
    val(6, 5, 1, doubles(x)),
    val(6, 6, 1, doubles(y)),
    val(6, 7, 1, doubles(n)),
    val(3, 8, 4, doubles([...n, -V.dot(n, origin)])),
    val(2, 9, 1, uint(modes.indexOf(mode))),
    val(7, 10, 1, doubles(model.withObject(p, (g) => inverse(readNativeFrame(g))))),
  ]
}
function remapValues(model, r) {
  const matrix = owned(keep => {
    const t = remapTransform(model, r.axes, r.args[0], keep)
    return Array.from({ length: 16 }, (_, i) => t['m' + Math.floor(i / 4) + (i % 4)])
  })
  return [
    val(9, 1, 1, nested(objRef(r.inputs[0], 'object'))),
    val(7, 2, 1, doubles(matrix)),
  ]
}
function makeRecord(model, r) {
  const { tag, version: commandVersion } = schemas[r.cmd]
  const p = r.inputs[0], child = r.output
  const isSlice = r.cmd === 'ExtractClippingSlices'
  const values = r.cmd==='Loft' ? loftValues(r.inputs,r.args[0]) : isSlice ? sliceValues(model,r) : r.cmd === 'RemapCPlane' ? remapValues(model, r)
    : r.cmd === 'ExtractIsoCurve'
      ? [val(9,1,1,nested(objRef(p,'brep'))), val(3,2,1,doubles([r.args[1]])), val(2,3,1,uint(r.args[0]))]
      : symmetryValues(model, r)
  const content = chunk(anon, [
    ...version(2),
    r.nativeId ? guid(r.nativeId) : managedId(child, tag),
    uint(commandVersion),
    tag,
    nested(uuidList(...(r.sliceOutputs ?? [child]))),
    nested(isSlice || r.cmd==='Loft' ? sortedParents(r.inputs) : uuidList(p)),
    nested(chunk(anon, [...version(), uint(values.length), ...values])),
    uint(0),
    Uint8Array.of(0),
  ])
  const object = chunk(classObject, [
    nested(chunk(classId, [cl])),
    nested(chunk(classData, [nested(content)])),
    nested(short(classEnd)),
  ])
  return chunk(historyRecord, [nested(object)])
}
function sliceValues(model, r) {
  const [clip, ...sources] = r.inputs
  const [settings] = r.args
  const refs = sources.map(id=>nested(objRef(id,model.withObject(id,g=>g.objectType.value))))
  return [
    val(9,0,1,nested(objRef(clip,clippingPlaneType))),
    val(9,1,refs.length,...refs),
    val(2,3,1,uint(sliceLocations.indexOf(settings.useDepth ? 'front' : settings.location))),
    val(3,4,1,doubles([settings.thickness])),
    val(1,5,1,Uint8Array.of(Number(settings.useDepth))),
    val(1,6,1,Uint8Array.of(Number(settings.group ?? true))),
  ]
}
function tableInfo(bytes) {
  let history, eof
  for (let p = 32; p < bytes.length; ) {
    const h = at(bytes, p)
    if (!h) return null
    if (h.t === historyTable) history = h
    if (h.t === 0x7fff) eof = h
    p = h.end
  }
  return history && eof && eof.end === bytes.length && eof.end - eof.start === 8
    ? { history, eof }
    : null
}
function readUuidList(bytes, h, expected) {
  if (h?.t !== anon || h.end-h.start<32) return null
  const count = view(bytes).getUint32(h.start+8,true)
  if (!count || h.end-h.start!==16+16*count || (expected && count!==expected))
    return null
  return Array.from({length:count}, (_,i)=>name(bytes.subarray(h.start+12+16*i,h.start+28+16*i)))
}
function recordEnvelope(bytes, entry) {
  if (entry.t !== historyRecord) return null
  const cls = at(bytes, entry.start)
  if (cls?.t !== classObject) return null
  const c = at(bytes, cls.start)
  if (c?.t !== classId || !equal(bytes.subarray(c.start, c.start + 16), cl)) return null
  const data = at(bytes, c.end)
  if (data?.t !== classData) return null
  const inner = at(bytes, data.start)
  if (inner?.t !== anon || inner.start + 44 > inner.end || inner.end > data.end) return null
  const p = inner.start,
    v = view(bytes)
  if (v.getUint32(p, true) !== 1) return null
  return {inner,p,v,id:name(bytes.subarray(p+8,p+24))}
}
function recordInfo(bytes, entry) {
  const envelope = recordEnvelope(bytes,entry)
  if (!envelope || envelope.v.getUint32(envelope.p+4,true)!==2) return null
  const {inner,p,v}=envelope
  const cmd = Object.keys(schemas).find(key => {
    const schema = schemas[key]
    return v.getUint32(p + 24, true) === schema.version &&
      equal(bytes.subarray(p + 28, p + 44), schema.tag)
  })
  if (!cmd) return null
  const slice = cmd==='ExtractClippingSlices'
  const ch = at(bytes, p + 44),
    children = readUuidList(bytes, ch, slice ? undefined : 1),
    child = children?.[0]
  if (!child) return null
  const par = at(bytes, ch.end),
    parents = readUuidList(bytes, par, slice || cmd==='Loft' ? undefined : 1)
  if (!parents || new Set([...children,...parents]).size !== parents.length+children.length) return null
  const fields = at(bytes, par.end)
  if (fields?.t !== anon || fields.end > inner.end || fields.end - fields.start < 16) return null
  const id = bytes.subarray(p + 8, p + 24)
  return {cmd,child,children,parent:parents[0],parents,id:name(id),fields,
    managed:children.length===1 && (!slice || parents.length===2) && equal(id,managedId(child,schemas[cmd].tag))}
}
function readRemapRecord(bytes, { parent, child, id, fields, managed }) {
  const v = view(bytes), count = v.getUint32(fields.start + 8, true)
  if (count !== 2) return null
  let reference, matrix
  let position = fields.start + 12
  for (let i = 0; i < count; i++) {
    const h = at(bytes, position)
    if (h?.t !== anon || h.end > fields.end - 4 || h.end - h.start < 24) return null
    const type = v.getUint32(h.start + 8, true), key = v.getUint32(h.start + 12, true)
    const start = h.start + 20
    if (v.getUint32(h.start + 16, true) !== 1) return null
    if (!reference && type === 9 && key === 1) {
      const ref = at(bytes, start)
      if (ref?.t !== anon || ref.end !== h.end - 4 || ref.end - ref.start < 40 ||
          name(bytes.subarray(ref.start + 8, ref.start + 24)) !== parent) return null
      reference = ref
    } else if (!matrix && type === 7 && key === 2 && h.end - 4 - start === 128) {
      matrix = Array.from({ length: 16 }, (_, j) => v.getFloat64(start + j * 8, true))
    } else return null
    position = h.end
  }
  if (!reference || !matrix || position !== fields.end - 4 ||
      matrix.slice(12).some((entry, i) => entry !== (i === 3 ? 1 : 0))) return null
  // Rhino 8 encodes its unlinked, whole-object Mirror Copy in the
  // same record envelope as RemapCPlane. Reflections are never remaps
  // between right-handed CPlanes.
  if (!managed && planeReflection(matrix) &&
      equal(objRef(parent,-1),bytes.subarray(reference.p,reference.end))) {
    return {record:{cmd:'Mirror',output:child,inputs:[parent],args:[matrix],
      nativeId:id,nativeSimple:true,axes:worldAxes},managed:false}
  }
  const target = {
    x: [matrix[0], matrix[4], matrix[8]], y: [matrix[1], matrix[5], matrix[9]],
    n: [matrix[2], matrix[6], matrix[10]], origin: [matrix[3], matrix[7], matrix[11]],
  }
  if (!validRemapFrame(target)) return null
  return {
    record: { cmd: 'RemapCPlane', output: child, inputs: [parent], args: [target],
      axes: { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, nativeId: id, nativeRemap: true },
    managed,
  }
}
const worldAxes={x:[1,0,0],y:[0,1,0],n:[0,0,1]}
const nil='00000000-0000-0000-0000-000000000000'
function readExtrudeRecord(bytes,{child,parent,id,fields}) {
  // Measured Rhino 8.37: single retained horizontal profile, vertical direction,
  // default straight extrusion (uncapped or capped, one- or two-sided). Match
  // every field so additional or changed options stay opaque.
  const v=view(bytes)
  if (v.getUint32(fields.start+8,true)!==24) return null
  let row=fields.start+12, anchor,height,vertical
  for(let i=0;i<24;i++){
    const f=at(bytes,row)
    if(f?.t!==anon||f.end>fields.end-4||f.end-f.start<24) return null
    const type=v.getUint32(f.start+8,true),key=v.getUint32(f.start+12,true),start=f.start+20
    const length=f.end-4-start
    if(key===2&&type===5&&length===24) anchor=[0,8,16].map(k=>v.getFloat64(start+k,true))
    if(key===3&&type===6&&length===24) vertical=v.getFloat64(start+16,true)
    if(key===13&&type===3&&length===8) height=v.getFloat64(start,true)
    row=f.end
  }
  if(row!==fields.end-4||!anchor?.every(n=>Number.isFinite(n)&&Math.abs(n)<1e10)) return null
  if (vertical!==1 && vertical!==-1) return null
  const distance=height*vertical
  const r={cmd:'ExtrudeCrv',output:child,inputs:[parent],args:[distance],nativeId:id,nativeSimple:true,axes:worldAxes}
  if(!validNativeSimpleArgs(r)) return null
  const point=(key,a)=>val(5,key,1,doubles(a))
  const num=(key,a)=>val(3,key,1,doubles([a]))
  const bool=(key,a)=>val(1,key,1,Uint8Array.of(a))
  const ref=(key,guid,type)=>val(9,key,1,nested(objRef(guid,type)))
  const expected=(x,y,cap,both)=>chunk(anon,[...version(),uint(24),
    point(1,[unset,unset,unset]),point(2,anchor),val(6,3,1,doubles([x,y,vertical])),
    bool(5,0),num(6,unset),num(7,unset),bool(8,0),ref(9,nil,0),bool(10,0),
    ref(11,nil,0),bool(12,both),num(13,height),num(14,Math.PI/36),val(2,15,1,uint(1)),
    bool(16,cap),bool(17,0),ref(18,nil,0),bool(19,1),bool(20,1),bool(21,1),
    bool(22,0),bool(23,1),ref(100,parent,4),ref(101,nil,0)])
  // Serialized signed zeros can appear in the direction.
  const original=bytes.subarray(fields.p,fields.end)
  for (const [cap,both] of [[false,false],[true,false],[true,true],[false,true]]) {
    if ([0,-0].some(x=>[0,-0].some(y=>equal(expected(x,y,Number(cap),Number(both)),original)))) {
      if (cap || both) r.args=[distance,cap,both]
      return {record:r,managed:false}
    }
  }
  return null
}
function readIsoRecord(bytes, {parent,child,id,fields,managed}) {
  const v = view(bytes)
  if (v.getUint32(fields.start+8,true)!==3) return null
  let direction, fraction, reference = false, offset = fields.start+12
  for (let i=0;i<3;i++) {
    const h = at(bytes,offset)
    if (h?.t!==anon || h.end>fields.end-4 || h.end-h.start<24 || v.getUint32(h.start+16,true)!==1)
      return null
    const type = v.getUint32(h.start+8,true), key = v.getUint32(h.start+12,true), start = h.start+20
    const length = h.end-4-start
    if (key===1 && type===9 && !reference) {
      const ref = at(bytes,start)
      if (ref?.t!==anon || ref.end!==h.end-4 || ref.end-ref.start<40 ||
          name(bytes.subarray(ref.start+8,ref.start+24))!==parent ||
          ![8,16].includes(v.getUint32(ref.start+32,true))) return null
      reference = true
    } else if (key===2 && type===3 && length===8 && fraction===undefined) {
      fraction = v.getFloat64(start,true)
    } else if (key===3 && type===2 && length===4 && direction===undefined) {
      direction = v.getInt32(start,true)
    } else return null
    offset = h.end
  }
  const args = [direction,fraction]
  if (!reference || offset!==fields.end-4 || !validIsoHistoryArgs(args)) return null
  return {record:{
    cmd:'ExtractIsoCurve',output:child,inputs:[parent],args,nativeId:id,
    axes:{x:[1,0,0],y:[0,1,0],n:[0,0,1]},
  },managed}
}

function readSliceRecord(bytes, {child,children,parents,id,fields,managed}) {
  const v = view(bytes), values = new Map()
  if (v.getUint32(fields.start+8,true)!==sliceFields.size) return null
  let offset = fields.start+12
  for (let i=0;i<sliceFields.size;i++) {
    const h = at(bytes,offset)
    if (h?.t!==anon || h.end>fields.end-4 || h.end-h.start<24)
      return null
    const type = v.getUint32(h.start+8,true), key = v.getUint32(h.start+12,true), start = h.start+20
    const length = h.end-4-start
    const count = v.getUint32(h.start+16,true)
    if (type!==sliceFields.get(key) || values.has(key) || (key!==1 && count!==1)) return null
    let value
    if (type===9) {
      if (!count || length!==176*count) return null
      value = []
      for (let cursor=start;cursor<h.end-4;cursor+=176) {
        const ref = at(bytes,cursor)
        if (ref?.t!==anon || ref.end!==cursor+176 || v.getUint32(ref.start+24,true)!==0 ||
            v.getInt32(ref.start+28,true)!==-1) return null
        const objectType = v.getUint32(ref.start+32,true)
        if (key===0 ? objectType!==clippingPlaneType : !objectType || objectType===clippingPlaneType)
          return null
        value.push(name(bytes.subarray(ref.start+8,ref.start+24)))
      }
    } else if (type===2 && length===4) value = sliceLocations[v.getInt32(start,true)]
    else if (type===3 && length===8) value = v.getFloat64(start,true)
    else if (type===1 && length===1 && bytes[start]<=1) value = Boolean(bytes[start])
    else return null
    values.set(key,value)
    offset = h.end
  }
  const inputs = [...values.get(0),...values.get(1)]
  const args = [{location:values.get(3),thickness:values.get(4),useDepth:values.get(5),group:values.get(6)},0,1]
  if (offset!==fields.end-4 || inputs.length!==parents.length || new Set(inputs).size!==parents.length ||
      !inputs.every(input=>parents.includes(input)) || !validSliceHistoryArgs(args)) return null
  return {record:{
    cmd:'ExtractClippingSlices',output:child,inputs,args,nativeId:id,nativeSlice:true,
    ...(children.length!==1 || inputs.length!==2 ? {sliceOutputs:children} : {}),
    axes:{x:[1,0,0],y:[0,1,0],n:[0,0,1]},
  },managed}
}

function readRecord(bytes, info) {
  if (info.cmd === 'ExtrudeCrv') return readExtrudeRecord(bytes,info)
  if (info.cmd === 'Loft') return readLoftRecord(bytes,info)
  if (info.cmd === 'RemapCPlane') return readRemapRecord(bytes, info)
  if (info.cmd === 'ExtractIsoCurve') return readIsoRecord(bytes, info)
  if (info.cmd === 'ExtractClippingSlices') return readSliceRecord(bytes, info)
  const { parent, child, id, fields, managed } = info
  const v = view(bytes),
    count = v.getUint32(fields.start + 8, true),
    values = new Map()
  if (count !== 9 && count !== 10) return null
  let p = fields.start + 12
  for (let i = 0; i < count; i++) {
    const h = at(bytes, p)
    if (h?.t !== anon || h.end > fields.end - 4 || h.end - h.start < 24) return null
    const t = v.getUint32(h.start + 8, true),
      k = v.getUint32(h.start + 12, true),
      n = v.getUint32(h.start + 16, true),
      start = h.start + 20,
      len = h.end - 4 - start
    let value
    if (k === 1 && t === 9 && n === 1) {
      const ref = at(bytes, start)
      if (
        ref?.t !== anon ||
        ref.end !== h.end - 4 ||
        ref.end - ref.start < 40 ||
        name(bytes.subarray(ref.start + 8, ref.start + 24)) !== parent
      )
        return null
      value = v.getUint32(ref.start + 32, true)
    } else if ((k === 2 || k === 3 || k === 9) && t === 2 && n === 1 && len === 4)
      value = v.getInt32(start, true)
    else {
      const shape = {
        4: [5, 1, 3],
        5: [6, 1, 3],
        6: [6, 1, 3],
        7: [6, 1, 3],
        8: [3, 4, 4],
        10: [7, 1, 16],
      }[k]
      if (!shape || t !== shape[0] || n !== shape[1] || len !== shape[2] * 8) return null
      value = Array.from({ length: shape[2] }, (_, i) => v.getFloat64(start + i * 8, true))
      if (!value.every(Number.isFinite)) return null
    }
    if (values.has(k)) return null
    values.set(k, value)
    p = h.end
  }
  if (p !== fields.end - 4) return null
  const get = (k) => values.get(k),
    kind = get(1) === 4 ? 'curve' : get(1) === 16 ? 'surface' : null
  const side = kind === 'curve' ? get(3) : get(2),
    normal = get(7),
    origin = get(4)
  if (
    !kind ||
    !normal ||
    !origin ||
    !get(5) ||
    !get(6) ||
    !get(8) ||
    !get(8).every((n, i) => Math.abs(n - (i === 3 ? -V.dot(normal, origin) : normal[i])) < 1e-8)
  )
    return null
  if (V.dist(V.cross(get(5), get(6)), normal) > 1e-8 || Math.abs(V.dot(get(5), get(6))) > 1e-8)
    return null
  const args = [kind, side, modes[get(9)], origin, normal]
  if (!validSymmetryArgs(args)) return null
  return {
    record: {
      cmd: 'Symmetry',
      output: child,
      inputs: [parent],
      args,
      axes: { x: get(5), y: V.mul(normal, -1), n: get(6) },
      nativeId: id,
    },
    frame: get(10) || identity,
    managed,
  }
}
function rows(bytes, table) {
  const result = []
  let p = table.start
  while (p < table.end) {
    const row = at(bytes, p)
    if (!row || row.end > table.end) break
    if (row.t === tableEnd && row.end === table.end) return result
    result.push(row)
    p = row.end
  }
  throw Error('La taula d’historial 3DM està malmesa.')
}
function storedList(model, key) {
  const raw = model.documentText(key)
  if (!raw) return []
  try {
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
function archiveHistoryRows(bytes) {
  const info=tableInfo(bytes)
  if (!info) return null
  return rows(bytes,info.history).map(row=>{
    const envelope=recordEnvelope(bytes,row)
    return {row,id:envelope?.id,info:recordInfo(bytes,row),raw:bytes.subarray(row.p,row.end)}
  })
}

// Native records must have been adopted by the current model, not just decoded,
// before we promise they can recalculate. An empty native table can coexist
// with document-local Traça history, which Rhino does not run.
export function nativeHistoryStatus(model, bytes) {
  const native=archiveHistoryRows(bytes)
  if (!native) return {state:'unverified',recalculable:0,preservedOnly:0,protectedRecords:[]}
  const local=storedList(model, sourceKey)
  const active=new Set(local.map(r=>r?.nativeId ? 'id:'+r.nativeId : r?.cmd+':'+r?.output))
  let recalculable=0
  const protectedRecords=[]
  for(const entry of native){
    const value=entry.info&&readRecord(bytes,entry.info)
    const known=value&&(active.has('id:'+value.record.nativeId)||
      (value.managed&&active.has(value.record.cmd+':'+value.record.output)))
    // Another editor can remove a parent or child without altering the native
    // table or Traça's document text. Decoding the record alone cannot prove
    // replay still works: require every referenced object to exist and be valid.
    const complete=known&&(!value.record.nativeSimple || simpleObjects(model,value.record))&&[...value.record.inputs,...(value.record.sliceOutputs??[value.record.output])]
      .every(id=>{
        try { return model.withObject(id,g=>g.isValid) } catch { return false }
      })
    if(complete)recalculable++
    else protectedRecords.push({id:entry.id,raw:entry.raw.slice()})
  }
  return {state:native.length?'native':'geometry',recalculable,preservedOnly:protectedRecords.length,protectedRecords}
}

export function nativeHistoryMessage(report) {
  if(report.state==='unverified')return 'Historial natiu 3DM no verificable.'
  if(report.state==='geometry')return 'Sense historial natiu de Rhino. La geometria es conserva.'
  return [(report.recalculable>0?`Historial recalculable a Traça: ${report.recalculable}.`:''),
    (report.preservedOnly>0?`Registres per continuar a Rhino: ${report.preservedOnly}. Traça no els recalcula.`:'')].filter(Boolean).join(' ')
}

export function assertPreservedNativeHistory(report, bytes) {
  if(!report?.protectedRecords.length)return bytes
  const next=archiveHistoryRows(bytes)??[]
  const used=new Set()
  for(const expected of report.protectedRecords){
    // For opaque commands, demand an exact match; matching UUIDs alone
    // would not establish retention of the command's original parameters.
    const index=next.findIndex((entry,i)=>!used.has(i)&&entry.id===expected.id&&equal(entry.raw,expected.raw))
    if(index<0)throw Error('No es pot desar sense perdre o alterar registres d’historial de Rhino. Conserva el fitxer original i continua a Rhino per a aquestes operacions.')
    used.add(index)
  }
  return bytes
}

export function nativeNurbsRecords(bytes) {
  const info = tableInfo(bytes)
  if (!info) return []
  return rows(bytes, info.history)
    .map((e) => recordInfo(bytes, e))
    .filter(Boolean)
    .map((r) => readRecord(bytes, r))
    .filter(Boolean)
}
export function adoptNativeNurbsHistory(model, bytes) {
  const info = tableInfo(bytes)
  if (!info) return
  const decoded=nativeNurbsRecords(bytes),
    stored=storedList(model,sourceKey)
  const rejected=new Set(decoded.filter(({record:r})=>r.nativeSimple && !simpleObjects(model,r))
    .map(({record:r})=>r.nativeId))
  const incoming=decoded.filter(({record:r})=>!rejected.has(r.nativeId))
  const native = r => r?.nativeSimple || r?.cmd === 'Symmetry' || r?.cmd === 'ExtractIsoCurve' || r?.nativeRemap || r?.nativeSlice || r?.nativeLoft
  if (!incoming.length && !stored.some(native)) return
  const nativeChildren = new Set(incoming.flatMap(({record:r})=>r.sliceOutputs ?? [r.output]))
  // A second CAD application can transform a parent, or purge its history,
  // while preserving arbitrary application-specific document strings.
  const local = stored.filter(r=>r?.nativeSimple ? incoming.some(({record:v})=>
    v.nativeSimple && v.nativeId===r.nativeId && v.output===r.output) : !native(r) || nativeChildren.has(r.output))
  const adopted = new Set(storedList(model, importedKey))
  let changed = local.length !== stored.length
  for(const id of rejected) if(adopted.delete(id)) changed=true
  for (const { record: r, frame, managed } of incoming) {
    const i = local.findIndex(entry=>r.sliceOutputs ? entry?.nativeId===r.nativeId : entry?.output===r.output)
    if (i < 0 && adopted.has(r.nativeId)) continue
    try {
      if (r.nativeSimple) {
        // Preflighted, including the shape of the existing result.
      } else if (r.cmd === 'Loft') {
        if (!loftHistoryInputs(model,r.inputs,r.args[0])||!model.withObject(r.output,g=>g.isValid&&
            (g instanceof model.r.Surface||(g instanceof model.r.Brep&&(g.isSurface||r.args[0]==='straight'))))) continue
      } else if (r.cmd === 'RemapCPlane') {
        if (![r.output, r.inputs[0]].every(id => model.withObject(id, g => g.isValid))) continue
      } else if (r.cmd === 'ExtractIsoCurve') {
        if (!model.withObject(r.output,g=>g instanceof model.r.Curve && g.isValid) ||
            !model.withObject(r.inputs[0],g=>g.isValid && (g instanceof model.r.Surface ||
              (g instanceof model.r.Brep && g.isSurface)))) continue
      } else if (r.cmd === 'ExtractClippingSlices') {
        if (!sliceObjects(model,r)) continue
      } else {
        const appropriate = g => r.args[0] === 'curve'
          ? g instanceof model.r.Curve && !g.isClosed
          : g instanceof model.r.Surface || (g instanceof model.r.Brep && g.isSurface)
        if (!model.withObject(r.output, appropriate)) continue
        const effective = model.withObject(r.inputs[0], g =>
          appropriate(g) ? multiply(readNativeFrame(g), frame) : null)
        if (!effective) continue
        transformHistoryPlane(r, effective)
      }
    } catch {
      continue
    }
    if (!managed && !adopted.has(r.nativeId)) {
      adopted.add(r.nativeId)
      changed = true
    }
    if (managed) delete r.nativeId
    if (i < 0) {
      local.push(r)
      changed = true
      continue
    }
    const previous = local[i]
    if (previous.cmd !== r.cmd) continue
    if (r.nativeSimple || r.cmd === 'Loft' || r.cmd === 'RemapCPlane' || r.cmd === 'ExtractIsoCurve' || r.cmd === 'ExtractClippingSlices') {
      if (JSON.stringify(previous) !== JSON.stringify(r)) {
        local[i] = r
        changed = true
      }
      continue
    }
    if (
      validSymmetryArgs(previous.args) &&
      previous.inputs?.[0] === r.inputs[0] &&
      previous.args.slice(0, 3).every((value, key) => value === r.args[key]) &&
      V.dist(previous.args[3], r.args[3]) < 1e-12 &&
      V.dist(previous.args[4], r.args[4]) < 1e-12 &&
      previous.nativeId === r.nativeId
    )
      continue
    local[i] = r
    changed = true
  }
  if (changed) {
    model.documentText(sourceKey, JSON.stringify(local))
    if (adopted.size || rejected.size) model.documentText(importedKey, JSON.stringify([...adopted]))
  }
}
function simpleObjects(model,r) {
  try { return nativeSimpleObjects(model,r) } catch { return false }
}
function sliceObjects(model,r) {
  const r3 = model.r
  try {
    return model.withObject(r.inputs[0],g=>g.objectType.value===clippingPlaneType) &&
      [...r.inputs.slice(1),...(r.sliceOutputs ?? [r.output])].every(id=>model.withObject(id,g=>g.isValid &&
        (g instanceof r3.Brep || g instanceof r3.Mesh || g instanceof r3.Surface || g instanceof r3.Extrusion)))
  } catch {
    return false
  }
}
export function withNurbsHistory(model, bytes) {
  const raw = model.documentText(sourceKey)
  // An existing managed row may need removing after a direct child edit or HistoryPurge.
  const sections = tableInfo(bytes)
  if (!sections) {
    if (!raw) return bytes
    throw Error('No s’ha trobat la taula nativa d’historial del document 3DM.')
  }
  const { history, eof } = sections
  if (!raw && history.end - history.start === 12) return bytes
  let local = []
  if (raw) {
    try {
      local = JSON.parse(raw)
    } catch {
      return bytes
    }
  }
  const active = new Map(
    (Array.isArray(local) ? local : [])
      .filter(
        (r) =>
          (r?.nativeSimple ? isGuid(r.nativeId) && validNativeSimpleArgs(r) : r?.cmd!=='ExtrudeCrv' && Object.hasOwn(schemas,r?.cmd)) &&
          Array.isArray(r.inputs) &&
          (r.sliceOutputs ? r.cmd==='ExtractClippingSlices' && r.inputs.length>1 &&
            r.sliceOutputs.length>0 && r.sliceOutputs[0]===r.output && r.sliceOutputs.every(isGuid) && isGuid(r.nativeId)
            : r.cmd==='Loft' ? validNativeLoftArgs(r.args,r.inputs.length) : r.inputs.length === (r.cmd==='ExtractClippingSlices' ? 2 : 1)) &&
          [r.output, ...r.inputs].every(isGuid) &&
          (!r.nativeId || isGuid(r.nativeId)) &&
          (r.nativeSimple || (r.cmd === 'Loft' ? r.nativeLoft && loftHistoryInputs(model,r.inputs,r.args[0])
            : r.cmd === 'ExtractClippingSlices'
            ? validSliceHistoryArgs(r.args) && r.args[2]===1 && sliceObjects(model,r)
            : r.cmd === 'ExtractIsoCurve'
            ? validIsoHistoryArgs(r.args)
            : r.cmd === 'RemapCPlane'
            ? r.args?.length === 1 && validRemapFrame(r.axes) && validRemapFrame(r.args[0])
            : validSymmetryArgs(r.args) &&
              Array.isArray(r.axes?.n) && r.axes.n.length === 3 && r.axes.n.every(Number.isFinite) &&
              Math.hypot(...V.cross(r.axes.n, r.args[4])) > 1e-8)),
      )
      .map(r=>[r.sliceOutputs ? r.nativeId : r.output,r]),
  )
  const imported = new Set(storedList(model, importedKey)),
    kept = []
  let changed = false
  for (const row of rows(bytes, history)) {
    const info = recordInfo(bytes, row),
      key = info && (active.has(info.id) || info.children.length>1 || (info.cmd!=='Loft' && info.parents.length>2)) ? info.id : info?.child,
      old = bytes.subarray(row.p, row.end)
    // Preserve records with additional fields from another command revision.
    const stored = info && (active.has(info.id) || info.managed || imported.has(info.id)) && readRecord(bytes, info)
    if (!stored) {
      kept.push(old)
      continue
    }
    const r = active.get(key)
    if (r) {
      if (stored.record.nativeSimple || r.nativeSimple) {
        if (!stored.record.nativeSimple || !r.nativeSimple ||
            stored.record.cmd!==r.cmd || stored.record.nativeId!==r.nativeId ||
            stored.record.output!==r.output || stored.record.inputs[0]!==r.inputs[0] ||
            JSON.stringify(stored.record.args)!==JSON.stringify(r.args))
          throw Error('No es pot canviar el registre natiu original.')
        kept.push(old)
        active.delete(key)
        continue
      }
      const sameSlice = r.cmd==='ExtractClippingSlices' && stored.record.cmd===r.cmd &&
        r.inputs.length===stored.record.inputs.length && r.inputs.every((id,i)=>id===stored.record.inputs[i]) &&
        (r.sliceOutputs ?? [r.output]).join(',')===(stored.record.sliceOutputs ?? [stored.record.output]).join(',') &&
        (r.nativeId===stored.record.nativeId || (!r.nativeId && stored.managed)) &&
        ['location','thickness','useDepth','group'].every(key=>r.args[0][key]===stored.record.args[0][key])
      const fresh = sameSlice ? old : makeRecord(model, r)
      kept.push(fresh)
      if (!equal(fresh, old)) changed = true
      active.delete(key)
    } else changed = true
  }
  if (!changed && !active.size) return bytes
  for (const r of active.values()) {
    if (r.nativeSimple) throw Error('No s’ha trobat el registre natiu original.')
    kept.push(makeRecord(model,r))
  }
  const table = chunk(historyTable, [...kept, short(tableEnd)])
  const n = bytes.length + table.length - (history.end - history.p)
  const tail = bytes.slice(eof.p)
  view(tail).setUint32(12, n, true)
  view(tail).setUint32(16, 0, true)
  return merge([bytes.subarray(0, history.p), table, bytes.subarray(history.end, eof.p), tail])
}
