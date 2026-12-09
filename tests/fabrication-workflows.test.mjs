import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { CommandLine } from '../src/commands.js'
import { exportFabricationDXF, exportFabricationSTEP } from '../src/cad-fabrication-export.js'
import { nativeHistoryStatus, nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'
import { loadGoldSolidKernel } from '../src/gold-solid-kernel.js'
import { openCascadeBridge, withCascadeHandles } from '../src/gold-occ-input.js'
import { newLoft, axes, midpoint } from './helpers/loft-3dm.mjs'

const r = await rhino()
const out=process.env.TRACA_FABRICATION_OUT
if(out)mkdirSync(out,{recursive:true})
const save=(name,bytes)=>{if(out)writeFileSync(join(out,name),bytes)}
const near=(x,y,tol=1e-7)=>assert.ok(Math.abs(x-y)<tol,'Expected '+y+', got '+x)
const model=t=>{const m=new Model(r);t.after(()=>m.dispose());return m}
function simpleExtrude(m,profile,height){
  let selected=[profile]
  const line=new CommandLine(m,null,{view:()=> 'Top',ids:()=>selected,select(v){selected=v},
    changed(v){selected=v},update(){},guide(){},log(){},notice(){}})
  line.input('ExtrudeCrv '+height)
  assert.equal(selected.length,1)
  assert.notEqual(selected[0],profile)
  return selected[0]
}
function parseDxf(bytes){
  const words=new TextDecoder('ascii',{fatal:true}).decode(bytes).trimEnd().split(/\r?\n/)
  assert.equal(words.length%2,0)
  const rows=[]
  for(let i=0;i<words.length;i+=2)rows.push([Number(words[i]),words[i+1]])
  const unit=rows.findIndex(([c,v])=>c===9&&v==='$INSUNITS')
  assert.deepEqual(rows[unit+1],[70,'4'])
  const start=rows.findIndex(([c,v])=>c===2&&v==='ENTITIES')
  assert.ok(start>0)
  const entities=[]
  for(let i=start+1;i<rows.length;i++){
    const [code,value]=rows[i]
    if(code===0&&value==='ENDSEC')break
    if(code===0)entities.push({type:value,fields:[]})
    else entities.at(-1).fields.push(rows[i])
  }
  return entities
}
const val=(entity,code)=>entity.fields.find(([k])=>k===code)?.[1]
const xy=(entity,i)=>[Number(val(entity,i)),Number(val(entity,i+10))]

test('wooden L gate: 150 × 110 mm, closed cut outline, 1 mm marks from the inside corner, engraving layer separate',t=>{
  const m=model(t), z=18
  m.activeLayer=m.addLayer('Tall','#aa0000')
  const cut=m.make('Polyline',[[0,0,z],[150,0,z],[150,25,z],[25,25,z],[25,110,z],[0,110,z],[0,0,z]])
  m.activeLayer=m.addLayer('Gravát','#cccccc')
  const engraving=[]
  for(let i=0;i<=100;i++)engraving.push(m.make('Line',[[25+i,25,z],[25+i,25-(i%10===0?8:4),z]]))
  for(let i=0;i<=80;i++)engraving.push(m.make('Line',[[25,25+i,z],[25-(i%10===0?8:4),25+i,z]]))
  const originalCount=m.entries().length
  const files=exportFabricationDXF(m,[cut,...engraving])
  const entities=parseDxf(files)
  assert.equal(entities.length,183)
  assert.equal(entities[0].type,'LWPOLYLINE')
  assert.equal(val(entities[0],70),'1')
  assert.equal(val(entities[0],8),'Tall')
  const coords=code=>entities[0].fields.filter(([k])=>k===code).map(([,v])=>Number(v))
  assert.deepEqual(coords(10),[0,150,150,25,25,0])
  assert.deepEqual(coords(20),[0,0,25,25,110,110])
  const marks=entities.slice(1)
  assert.ok(marks.every(e=>e.type==='LINE'&&val(e,8)==='Gravat'&&val(e,30)==='0'&&val(e,31)==='0'))
  assert.deepEqual(marks.slice(0,101).map(e=>xy(e,10)),Array.from({length:101},(_,i)=>[25+i,25]))
  assert.deepEqual(marks.slice(101).map(e=>xy(e,10)),Array.from({length:81},(_,i)=>[25,25+i]))
  const engraveOnly=exportFabricationDXF(m,engraving)
  assert.ok(parseDxf(engraveOnly).every(e=>val(e,8)==='Gravat'))
  assert.equal(m.entries().length,originalCount)
  save('Regle-L-sintetic.dxf',files)
  save('Regle-L-nomes-gravat.dxf',engraveOnly)
})

test('DXF scales inch dimensions and exports exact horizontal ARC/CIRCLE; refuses unsupported or mixed-plane geometry',t=>{
  const m=model(t)
  m.settings.modelUnitSystem=r.UnitSystem.Inches
  const id=m.make('Line',[[0,0,0],[1,0,0]])
  const arc=m.make('Arc',[[0,0,0],[2,2,0],[4,0,0]])
  const circle=m.make('Circle',[[9,8,0],3])
  const entities=parseDxf(exportFabricationDXF(m,[id,arc,circle]))
  assert.deepEqual(xy(entities[0],11),[25.4,0])
  assert.deepEqual(entities.map(e=>e.type),['LINE','ARC','CIRCLE'])
  near(Number(val(entities[1],40)),50.8)
  near(Number(val(entities[1],50)),0)
  near(Number(val(entities[1],51)),180)
  near(Number(val(entities[2],40)),76.2)
  const inclined=m.make('Line',[[1,2,0],[1,4,1]])
  const loose=m.make('Curve',[[0,0,0],[1,2,0],[2,3,0],[3,0,0]])
  const box=m.make('Box',[[0,0,0],[1,2,0],1])
  assert.throws(()=>exportFabricationDXF(m,[id,inclined]),/mateixa cota/)
  assert.throws(()=>exportFabricationDXF(m,[id,loose]),/cap aproximació/)
  assert.throws(()=>exportFabricationDXF(m,[box]),/només admet/)
  m.settings.modelUnitSystem=r.UnitSystem.None
  assert.throws(()=>exportFabricationDXF(m,[id]),/unitats/)
})

async function reopenStep(bytes,max,objects=1) {
  const o=await loadGoldSolidKernel()
  const file='/roundtrip-'+crypto.randomUUID()+'.step'
  o.FS.writeFile(file,bytes)
  try {
    return withCascadeHandles(keep=>{
      const reader=keep(new o.STEPControl_Reader()), progress=keep(new o.Message_ProgressRange())
      assert.equal(reader.ReadFile(file),o.IFSelect_ReturnStatus.IFSelect_RetDone)
      assert.equal(reader.TransferRoots(progress),objects)
      const shape=keep(reader.OneShape()), api=openCascadeBridge(o,keep)
      const solids=api.explore(shape,o.TopAbs_ShapeEnum.TopAbs_SOLID)
      assert.equal(solids.length,objects)
      const check=keep(new o.BRepCheck_Analyzer(shape,true))
      assert.ok(check.IsValid())
      const box=keep(new o.Bnd_Box())
      o.BRepBndLib.AddOptimal(shape,box,false,false)
      const min=[box.GetXMin(),box.GetYMin(),box.GetZMin()]
      const hi=[box.GetXMax(),box.GetYMax(),box.GetZMax()]
      min.forEach(x=>near(x,0,1e-5))
      hi.forEach((v,i)=>near(v,max[i],1e-5))
      const props=keep(new o.GProp_GProps())
      // Do not infer mass from visual meshes. Compute volume from the re-imported B-rep.
      o.BRepGProp.VolumeProperties(shape,props,true,false,false)
      return props.Mass()
    })
  } finally { o.FS.unlink(file) }
}

test('spacer gate: exact 15 mm notched solid comes back from STEP as one valid 16,500 mm³ B-rep',async t=>{
  const m=model(t)
  const profile=m.make('Polyline',[[0,0,0],[40,0,0],[40,20,0],[30,20,0],[30,30,0],[0,30,0],[0,0,0]])
  const solid=simpleExtrude(m,profile,15)
  const bytes=await exportFabricationSTEP(m,[solid])
  const text=new TextDecoder().decode(bytes)
  assert.match(text,/MANIFOLD_SOLID_BREP/)
  assert.match(text,/SI_UNIT\(\.MILLI\.,\.METRE\.\)/)
  assert.doesNotMatch(text,/TESSELLATED_SHAPE_REPRESENTATION|FACETED_BREP/)
  near(await reopenStep(bytes,[40,30,15]),16500)
  assert.equal(m.entries().length,2)
  await assert.rejects(exportFabricationSTEP(m,[solid,profile]),/tancats i vàlids/)
  save('Alca-15mm-sintetica.step',bytes)
})

test('STEP scales inches into millimetres and rejects undefined length units',async t=>{
  const m=model(t)
  m.settings.modelUnitSystem=r.UnitSystem.Inches
  const solid=m.make('Box',[[0,0,0],[1,1,0],1])
  const bytes=await exportFabricationSTEP(m,[solid])
  near(await reopenStep(bytes,[25.4,25.4,25.4]),25.4**3)
  m.settings.modelUnitSystem=r.UnitSystem.None
  await assert.rejects(exportFabricationSTEP(m,[solid]),/unitats/)
})

test('Rhino 8 exchange gate: one v8 3DM contains the surface model history without a sidecar',t=>{
  const proof=newLoft(r)
  t.after(()=>proof.model.dispose())
  const m=model(t), initial=proof.model.bytes()
  assert.match(new TextDecoder().decode(initial.subarray(0,32)),/^3D Geometry File Format\s+80$/)
  const [record]=nativeNurbsRecords(initial)
  m.load(initial)
  assert.equal(nativeHistoryStatus(m,initial).recalculable,1)
  const before=midpoint(m,proof.output)
  m.change(()=>m.modify('Move',[proof.inputs[1]],[[0,0,0],[0,0,3]],axes))
  const final=m.bytes(), after=midpoint(m,proof.output)
  assert.ok(after[2]>before[2]+2)
  assert.deepEqual(nativeNurbsRecords(final),[record])
  m.load(final)
  assert.deepEqual(midpoint(m,proof.output),after)
  save('Rhino8-Loft-unic.3dm',final)
})
