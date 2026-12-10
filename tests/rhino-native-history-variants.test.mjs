import test from 'node:test'
import assert from 'node:assert/strict'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { at, chunk, doubles, guid, merge, nested, short, uint, version, view } from '../src/cad-nurbs-archive.js'
import { nativeHistoryStatus, nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'

const k = await rhino()
const nil='00000000-0000-0000-0000-000000000000'
const historyId='c58b9b1d-7dc7-4e8e-983c-95917dd218a1'
const unset=-1.23432101234321e308, anon=0x40008000
const value=(type,key,...data)=>nested(chunk(anon,[...version(),uint(type),uint(key),uint(1),...data]))
const point=(key,a,type=5)=>value(type,key,doubles(a))
const num=(key,a)=>value(3,key,doubles([a]))
const bool=(key,a)=>value(1,key,Uint8Array.of(a))
const ref=(key,id,type)=>value(9,key,nested(chunk(anon,[
  ...version(3), guid(id), uint(0), uint(-1), uint(type), doubles(Array(3).fill(unset)),
  uint(0),uint(0),uint(-1),doubles(Array(4).fill(unset)),uint(0),doubles(Array(6).fill(unset)),uint(0),
])))
const uuidList=id=>nested(chunk(anon,[...version(),uint(1),guid(id)]))
const record=(versionNumber,tag,input,output,fields)=>chunk(0x2000807b,[
  nested(chunk(0x27ffa,[
    nested(chunk(0x2fffb,[guid('ecd0fd2f-2088-49dc-9641-9cf7a28ffa6b')])),
    nested(chunk(0x2fffc,[nested(chunk(anon,[
      ...version(2),guid(historyId),uint(versionNumber),guid(tag),uuidList(output),uuidList(input),
      nested(chunk(anon,[...version(),uint(fields.length),...fields])),uint(0),Uint8Array.of(0),
    ]))])),
    nested(short(0x80027fff)),
  ])),
])
function find(bytes,type){
  for(let offset=32;offset<bytes.length;){
    const c=at(bytes,offset)
    if(c.t===type) return c
    offset=c.end
  }
  throw Error('Missing 3DM table')
}
function appendRecord(bytes,row) {
  const h=find(bytes,0x10000026), eof=find(bytes,0x7fff)
  const table=chunk(h.t,[row,short(0xffffffff)]), tail=bytes.slice(eof.p)
  view(tail).setUint32(12,bytes.length+table.length-(h.end-h.p),true)
  return merge([bytes.subarray(0,h.p),table,bytes.subarray(h.end,eof.p),tail])
}
function rowBytes(bytes){
  const row=at(bytes,find(bytes,0x10000026).start)
  return bytes.subarray(row.p,row.end)
}
function extrudeFields(input,{height,both,cap,angle=Math.PI/36,direction=1}) {
  return [
    point(1,[unset,unset,unset]),point(2,[0,0,0]),point(3,[0,0,direction],6),bool(5,0),num(6,unset),num(7,unset),
    bool(8,0),ref(9,nil,0),bool(10,0),ref(11,nil,0),bool(12,both),num(13,height),num(14,angle),value(2,15,uint(1)),
    bool(16,cap),bool(17,0),ref(18,nil,0),bool(19,1),bool(20,1),bool(21,1),bool(22,0),bool(23,1),
    ref(100,input,4),ref(101,nil,0),
  ]
}
const axes={x:[1,0,0],y:[0,1,0],n:[0,0,1]}
const extrudeTag='678fb7a1-76ae-45c5-abff-c79b053ca759'
const mirrorTag='ca81db8b-c4d8-4dcd-b190-9f616fd6b417'
const reflect=[-1,0,0,6,0,1,0,0,0,0,1,0,0,0,0,1]
const profile=[[0,0,0],[4,0,0],[4,3,0],[0,3,0],[0,0,0]]
const caps=shape=>shape.capCount
const near=(actual,expected)=>actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-8))
function runRoundtrip(t,source,result,buildRecord,bounds,check){
  const model=new Model(k)
  t.after(()=>model.dispose())
  const a=new k.ObjectAttributes()
  let input,output
  try{
    input=model.checkId(model.objects.add(source,a))
    output=model.checkId(model.objects.add(result,a))
  }finally{a.delete();source.delete();result.delete()}
  const original=appendRecord(model.bytes(),buildRecord(input,output))
  model.load(original)
  const [before]=nativeNurbsRecords(original)
  assert.equal(before.record.nativeId,historyId)
  assert.equal(before.record.output,output)
  assert.deepEqual(before.record.inputs,[input])
  const testResult=shift=>model.withObject(output,(g,_,keep)=>{
    const box=keep(g.getBoundingBox(true))
    near([...box.min,...box.max],bounds.map((v,i)=>v+(i%3===2?shift:0)))
    check(g)
  })
  const step=()=>model.change(()=>model.modify('Move',[input],[[0,0,0],[0,0,2]],axes))
  assert.equal(nativeHistoryStatus(model,original).recalculable,1)
  testResult(0)
  step()
  testResult(2)
  const saved=model.bytes()
  assert.deepEqual(rowBytes(saved),rowBytes(original))
  model.load(saved)
  assert.equal(nativeHistoryStatus(model,saved).recalculable,1)
  assert.deepEqual(nativeNurbsRecords(saved)[0].record,before.record)
  step()
  testResult(4)
}
for (const [label,height,both,cap,closed,direction=1] of [
  ['negative capped extrusion',-4,false,true,true],
  ['reverse vertical direction',4,false,true,true,-1],
  ['two-sided uncapped open extrusion',4,true,false,false],
  ['two-sided uncapped closed extrusion',4,true,false,true],
]) {
  test(label+' recalculates through a single saved 3DM v8',t=>{
    const signedHeight=height*direction
    const distance=both?Math.abs(signedHeight):signedHeight
    const input=new k.PolylineCurve(closed?profile:profile.slice(0,-1))
    const result=k.Extrusion.create(input,both?2*distance:distance,cap)
    if (both) assert.ok(result.translate([0,0,-distance]))
    const bounds=[0,0,both?-distance:Math.min(signedHeight,0),4,3,both?distance:Math.max(signedHeight,0)]
    runRoundtrip(t,input,result,(a,b)=>record(20240419,extrudeTag,a,b,extrudeFields(a,{height,both,cap,direction})),
      bounds,g=>assert.equal(caps(g),cap?2:0))
  })
}
test('a closed polyline mirrors through a single saved 3DM v8',t=>{
  const input=new k.PolylineCurve(profile)
  const result=new k.PolylineCurve(profile.map(([x,y,z])=>[6-x,y,z]))
  runRoundtrip(t,input,result,(a,b)=>record(20060106,mirrorTag,a,b,[ref(1,a,-1),value(7,2,doubles(reflect))]),
    [2,0,0,6,3,0],g=>assert.ok(g.isClosed))
})
test('a circular curve mirrors as a rational curve in a single saved 3DM v8',t=>{
  const circle=new k.Circle(2)
  circle.center=[1,3,0]
  const input=k.ArcCurve.createFromCircle(circle)
  circle.delete()
  const result=input.duplicate(), xf=k.Transform.mirror([3,0,0],[1,0,0])
  try{assert.ok(result.transform(xf))}finally{xf.delete()}
  runRoundtrip(t,input,result,(a,b)=>record(20060106,mirrorTag,a,b,[ref(1,a,-1),value(7,2,doubles(reflect))]),
    [3,1,0,7,5,0],g=>assert.ok(g.isCompleteCircle))
})
test('a closed nonperiodic NURBS mirrors without periodicising the seam',t=>{
  const points=[[1,0,0],[4,0,0],[4,3,0],[0,3,0],[0,0,0],[1,0,0]]
  const input=k.NurbsCurve.create(false,3,points)
  const result=k.NurbsCurve.create(false,3,points.map(([x,y,z])=>[6-x,y,z]))
  assert.ok(input.isClosed && !input.isPeriodic)
  const box=result.getBoundingBox(true), bounds=[...box.min,...box.max]
  box.delete()
  runRoundtrip(t,input,result,(a,b)=>record(20060106,mirrorTag,a,b,[ref(1,a,-1),value(7,2,doubles(reflect))]),
    bounds,g=>assert.ok(g.isClosed && !g.isPeriodic))
})
for (const [label,physicalHeight,angle] of [
  ['unrecognised extrusion options',4,Math.PI/18],
  ['mismatched extrusion geometry',2,Math.PI/36],
]) test(label+' remains opaque and preserves its record',t=>{
  const model=new Model(k)
  t.after(()=>model.dispose())
  const a=new k.ObjectAttributes(), input=new k.PolylineCurve(profile), result=k.Extrusion.create(input,physicalHeight,true)
  let parent, output
  try{parent=model.objects.add(input,a);output=model.objects.add(result,a)}
  finally{a.delete();input.delete();result.delete()}
  const original=appendRecord(model.bytes(),record(20240419,extrudeTag,parent,output,
    extrudeFields(parent,{height:4,cap:true,both:false,angle})))
  model.load(original)
  assert.equal(nativeHistoryStatus(model,original).recalculable,0)
  assert.equal(nativeHistoryStatus(model,original).preservedOnly,1)
  assert.deepEqual(rowBytes(model.bytes()),rowBytes(original))
})
