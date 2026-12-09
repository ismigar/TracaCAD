import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import rhino from 'rhino3dm'
import {Model} from '../src/model.js'
import {getKernel} from '../src/interop-3dm9.js'
import {exportFabricationSTEP} from '../src/cad-fabrication-export.js'
import {importFabricationSTEP} from '../src/cad-step-import.js'
import {massProperties} from '../src/cad-mass.js'
import {loadGoldSolidKernel} from '../src/gold-solid-kernel.js'
import {withCascadeHandles} from '../src/gold-occ-input.js'

const r=await rhino()
const near=(actual,expected,tol=1e-6)=>assert.ok(Math.abs(actual-expected)<tol,`${actual} ≠ ${expected}`)
const out=process.env.TRACA_STEP_IMPORT_OUT
if(out)mkdirSync(out,{recursive:true})
const save=(name,bytes)=>{if(out)writeFileSync(join(out,name),bytes)}
const model=t=>{const m=new Model(r);t.after(()=>m.dispose());return m}
const encoder=new TextEncoder(), decoder=new TextDecoder()

function assertBrep(doc,id,min,max,faceCount){
  doc.withObject(id,(g,_,keep)=>{
    assert.ok(g instanceof r.Brep && g.isValid && g.isSolid && g.isManifold)
    assert.equal(keep(g.faces()).count,faceCount)
    const b=keep(g.getBoundingBox(true))
    for (let i=0;i<3;i++){near(b.min[i],min[i]);near(b.max[i],max[i])}
  })
}
async function ocStep(unit,shapes){
  const o=await loadGoldSolidKernel(), file='/step-test-'+crypto.randomUUID()+'.step'
  return withCascadeHandles(hold=>{
    const writer=hold(new o.STEPControl_Writer()), progress=hold(new o.Message_ProgressRange())
    const prior=o.Interface_Static.CVal('write.step.unit')
    try{
      assert.ok(o.Interface_Static.SetCVal('write.step.unit',unit))
      const mode=o.STEPControl_StepModelType
      for(const [shape,transfer] of shapes(o,hold))
        assert.equal(writer.Transfer(shape,mode[transfer],true,progress),o.IFSelect_ReturnStatus.IFSelect_RetDone)
      assert.equal(writer.Write(file),o.IFSelect_ReturnStatus.IFSelect_RetDone)
      return Uint8Array.from(o.FS.readFile(file))
    }finally{
      try{o.FS.unlink(file)}catch{}
      if(prior)o.Interface_Static.SetCVal('write.step.unit',prior)
    }
  })
}
const primitive=(o,hold,name,args)=>hold(hold(new o[name](...args)).Shape())
const solidMode='STEPControl_ManifoldSolidBrep'

test('Traça STEP round-trip: editable notched B-rep, multiple roots, millimetres and unchanged source',async t=>{
  const original=model(t), imported=model(t), axes={n:[0,0,1],x:[1,0,0],y:[0,1,0]}
  const profile=original.make('Polyline',[[0,0,0],[40,0,0],[40,20,0],[30,20,0],[30,30,0],[0,30,0],[0,0,0]])
  const [cut]=original.surface('ExtrudeCrv',[profile],[15],axes)
  const box=original.make('Box',[[100,50,5],[120,65,5],7])
  const source=await exportFabricationSTEP(original,[cut,box])
  const result=await importFabricationSTEP(r,source)
  assert.equal(result.count,2)
  assert.equal(result.units,'Millimeters')
  assert.equal(original.entries().length,3)
  assert.equal(decoder.decode(result.bytes.subarray(24,32)).trim(),'80')
  imported.load(result.bytes)
  imported.subdKernel=await getKernel()
  assert.equal(imported.settings.modelUnitSystem.value,r.UnitSystem.Millimeters.value)
  const [first,second]=imported.entries().map(row=>row.id)
  assertBrep(imported,first,[0,0,0],[40,30,15],8)
  assertBrep(imported,second,[100,50,5],[120,65,12],6)
  const main=massProperties(imported,[first],true)
  const other=massProperties(imported,[second],true)
  near(main.mass,16500)
  near(other.mass,2100)
  imported.change(()=>imported.modify('Move',[first],[[0,0,0],[2,3,4]],axes))
  assertBrep(imported,first,[2,3,4],[42,33,19],8)
  save('synthetic-multiple.step',source)
  save('synthetic-imported.3dm',result.bytes)
})

test('Independent OCCT inch STEP with analytic planes imports as actual millimetres and preserves volume',async t=>{
  const data=await ocStep('INCH',(o,keep)=>[[primitive(o,keep,'BRepPrimAPI_MakeBox',[25.4,50.8,76.2]),solidMode]])
  assert.match(decoder.decode(data),/CONVERSION_BASED_UNIT\(\x27INCH\x27/i)

  const result=await importFabricationSTEP(r,data)
  const doc=model(t)
  doc.load(result.bytes);doc.subdKernel=await getKernel()
  const id=doc.entries()[0].id
  assertBrep(doc,id,[0,0,0],[25.4,50.8,76.2],6)
  near(massProperties(doc,[id],true).mass,25.4*50.8*76.2,1e-5)
  save('synthetic-analytic-inch.step',data)
})

for(const [name,direction,min,max,centroid] of [
  ['standard',[0,0,1],[8,5,7],[16,13,17],[12,9,12]],
  ['tilted',[0,.6,.8],[8,5.8,4.6],[16,18.2,17.4],[12,12,11]],
])test('Exact '+name+' analytic STEP cylinder retains volume and orientation',async t=>{
  const radius=4,height=10, center=[12,9,7]
  const data=await ocStep('MM',(o,keep)=>{
    const axes=keep(new o.gp_Ax2(keep(new o.gp_Pnt(...center)),keep(new o.gp_Dir(...direction))))
    return [[primitive(o,keep,'BRepPrimAPI_MakeCylinder',[axes,radius,height]),solidMode]]
  })
  assert.match(decoder.decode(data),/CYLINDRICAL_SURFACE/)
  const result=await importFabricationSTEP(r,data)
  const doc=model(t)
  doc.load(result.bytes);doc.subdKernel=await getKernel()
  const id=doc.entries()[0].id
  doc.withObject(id,(g,_,keep)=>{
    assert.ok(g instanceof r.Brep && g.isValid && g.isSolid && g.isManifold)
    const b=keep(g.getTightBoundingBox())
    for(let i=0;i<3;i++){near(b.min[i],min[i]);near(b.max[i],max[i])}
    const faces=keep(g.faces())
    assert.equal(faces.count,3)
    let cylinders=0, planes=0
    for(let i=0;i<faces.count;i++) {
      const face=keep(faces.get(i))
      if(face.isCylinder(1e-9))cylinders++
      if(face.isPlanar(1e-9))planes++
    }
    assert.equal(cylinders,1)
    assert.equal(planes,2)
  })
  const measure=massProperties(doc,[id],true)
  near(measure.mass,Math.PI*radius*radius*height,1e-2)
  measure.centroid.forEach((v,i)=>near(v,centroid[i],1e-3))
  save('synthetic-'+name+'-analytic-cylinder.step',data)
  save('synthetic-'+name+'-analytic-cylinder.3dm',result.bytes)
})

test('STEP rejects a truncated file, missing units, and a valid but unsupported curved analytic solid atomically',async t=>{
  await assert.rejects(importFabricationSTEP(r,encoder.encode('ISO-10303-21;')),/Part 21/)
  const doc=model(t), box=doc.make('Box',[[0,0,0],[3,4,0],5])
  const valid=decoder.decode(await exportFabricationSTEP(doc,[box]))
  await assert.rejects(importFabricationSTEP(r,encoder.encode(valid.replace('GLOBAL_UNIT_ASSIGNED_CONTEXT','UNDECLARED_CONTEXT'))),/unitat de longitud/)
  const mixed=await ocStep('MM',(o,keep)=>[
    [primitive(o,keep,'BRepPrimAPI_MakeBox',[3,4,5]),solidMode],
    [primitive(o,keep,'BRepPrimAPI_MakeCylinder',[2,5,Math.PI]),solidMode],
  ])
  await assert.rejects(importFabricationSTEP(r,mixed),/no transferible sense aproximar/)
  assert.equal(doc.entries().length,1)
  assert.equal((await importFabricationSTEP(r,encoder.encode(valid))).count,1)
})
