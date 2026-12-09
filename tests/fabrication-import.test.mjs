import test from 'node:test'
import assert from 'node:assert/strict'
import rhino from 'rhino3dm'
import { Model, owned } from '../src/model.js'
import { exportFabricationDXF } from '../src/cad-fabrication-export.js'
import { insertFabricationDXF, readFabricationDXF } from '../src/cad-dxf-import.js'
import { insertFabricationSTEP } from '../src/cad-step-merge.js'

const k=await rhino()
const dxf=(rows,unit=4)=>new TextEncoder().encode([
  0,'SECTION',2,'HEADER',...(unit===null?[]:[9,'$INSUNITS',70,unit]),0,'ENDSEC',
  0,'SECTION',2,'ENTITIES',...rows,0,'ENDSEC',0,'EOF',
].join('\r\n')+'\r\n')
const point=[0,'POINT',8,'Fites',10,3,20,4,30,7]
const line=[0,'LINE',8,'Tall',10,0,20,0,30,2,11,30,21,0,31,2]
const circle=[0,'CIRCLE',8,'Forats',10,1,20,2,30,3,40,4]
const bbox=(m,id)=>m.withObject(id,(g,_,keep)=>{
  const box=keep(g.getBoundingBox(true)); return [box.min,box.max]
})

test('imports exact DXF points, lines, circles and arc, preserving layers and elevation',t=>{
  const m=new Model(k);t.after(()=>m.dispose())
  const rows=[...line,...point,...circle,0,'ARC',8,'Tall',10,0,20,0,30,5,40,4,50,350,51,80]
  const ids=insertFabricationDXF(m,readFabricationDXF(dxf(rows)))
  assert.equal(ids.length,4)
  assert.deepEqual(bbox(m,ids[0]),[[0,0,2],[30,0,2]])
  assert.deepEqual(bbox(m,ids[1]),[[3,4,7],[3,4,7]])
  m.withObject(ids[2],(g,_,keep)=>{const c=keep(g.tryGetCircle());assert.deepEqual(c.center,[1,2,3]);assert.equal(c.radius,4)})
  m.withObject(ids[3],(g,_,keep)=>{const a=keep(g.tryGetArc());assert.equal(a.center[2],5);assert.ok(Math.abs(a.radius-4)<1e-8);assert.ok(Math.abs(a.angleDegrees-90)<1e-7)})
  assert.deepEqual(m.layerList().slice(1).map(l=>l.name),['DXF · Tall','DXF · Fites','DXF · Forats'])
  assert.ok(m.undo());assert.equal(m.entries().length,0)
})

test('converts source units, requires explicit choice when unspecified and respects OCS circles',t=>{
  const m=new Model(k);t.after(()=>m.dispose())
  const c=[...circle,210,0,220,1,230,0]
  const parsed=readFabricationDXF(dxf(c,null))
  assert.equal(parsed.units,null)
  assert.throws(()=>insertFabricationDXF(m,parsed),/unitats/)
  const [id]=insertFabricationDXF(m,parsed,'Inches')
  const near=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-7,JSON.stringify([a,b])))
  m.withObject(id,(g,_,keep)=>{
    const circle=keep(g.tryGetCircle())
    near(circle.center,[-25.4,76.2,50.8])
    near(circle.plane.zAxis,[0,1,0])
    assert.ok(Math.abs(circle.radius-101.6)<1e-7)
  })
})

test('keeps bulge as an exact semicircle and recognises classic 2D DXF polylines',t=>{
  const m=new Model(k);t.after(()=>m.dispose())
  const lw=[0,'LWPOLYLINE',8,'Arc',90,3,70,0,38,7,10,0,20,0,42,1,10,10,20,0,10,10,20,4]
  const classic=[0,'POLYLINE',8,'Línies',70,1,10,0,20,0,30,3,0,'VERTEX',10,0,20,0,0,'VERTEX',10,10,20,0,0,'VERTEX',10,10,20,10,0,'SEQEND']
  const ids=insertFabricationDXF(m,readFabricationDXF(dxf([...lw,...classic])))
  m.withObject(ids[0],(g,_,keep)=>{
    assert.ok(g instanceof k.PolyCurve)
    const seg=keep(g.segmentCurve(0)),a=keep(seg.tryGetArc())
    assert.ok(Math.abs(a.radius-5)<1e-7);assert.ok(Math.abs(a.angleDegrees-180)<1e-7)
    assert.ok(a.midPoint[1]<-4.999&&a.midPoint[2]===7)
  })
  assert.ok(m.withObject(ids[1],g=>g.isClosed))
})

test('a malformed or unsupported import changes nothing; failed geometry rolls back active document',t=>{
  const m=new Model(k);t.after(()=>m.dispose())
  m.change(()=>m.make('Point',[[5,5,5]]))
  const state=()=>({ids:m.entries().map(e=>[e.id,bbox(m,e.id)]),layers:m.layerList(),revision:m.revision,undo:m.undoStack.length})
  const before=state()
  assert.throws(()=>readFabricationDXF(dxf([...line,0,'INSERT',2,'SomeBlock'])),/INSERT/)
  assert.throws(()=>readFabricationDXF(dxf([...line,39,2])),/gruix/)
  assert.throws(()=>readFabricationDXF(dxf([0,'LWPOLYLINE',90,3,10,0,20,0])),/recompte/)
  const degenerate=[0,'LINE',8,'Invàlid',10,0,20,0,11,0,21,0]
  assert.throws(()=>insertFabricationDXF(m,readFabricationDXF(dxf([...line,...degenerate]))),/longitud nul/)
  assert.deepEqual(state(),before)
})

test('Traça fabrication DXF round trip and STEP merge use document units without changing source',t=>{
  const a=new Model(k),b=new Model(k);t.after(()=>{a.dispose();b.dispose()})
  const line=a.change(()=>a.make('Line',[[0,0,0],[25.4,0,0]]))
  b.settings.modelUnitSystem=k.UnitSystem.Inches
  const [one]=insertFabricationDXF(b,readFabricationDXF(exportFabricationDXF(a,[line])))
  assert.ok(Math.abs(bbox(b,one)[1][0]-1)<1e-10)
  const stepModel=new Model(k);t.after(()=>stepModel.dispose())
  stepModel.change(()=>stepModel.make('Box',[[0,0,0],[25.4,50.8,0],25.4],{x:[1,0,0],y:[0,1,0],n:[0,0,1]}))
  const bytes=new Uint8Array(stepModel.bytes()),before=Buffer.from(bytes)
  const [cube]=insertFabricationSTEP(b,{bytes,count:1,units:'Millimeters'},'peca.step')
  bbox(b,cube).flat().forEach((value,i)=>assert.ok(Math.abs(value-[0,0,0,1,2,1][i])<1e-10))
  assert.ok(b.withObject(cube,g=>g.isSolid&&g.isValid))
  assert.deepEqual(Buffer.from(bytes),before)
  assert.throws(()=>insertFabricationSTEP(b,{bytes,count:2,units:'Millimeters'}),/recompte/)
})
