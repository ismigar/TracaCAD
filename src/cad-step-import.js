import { getKernel } from './interop-3dm9.js'
import { loadGoldSolidKernel } from './gold-solid-kernel.js'
import { openCascadeBridge, withCascadeHandles } from './gold-occ-input.js'
import { exportBody } from './gold-occ-output.js'
import { owned } from './model.js'
import { exactStepCylinder } from './cad-step-cylinder.js'

const MAX_BYTES=16*1024*1024, MAX_ENTITIES=100000, MAX_SOLIDS=128, MAX_FACES=600
const units='Millimeters'

// Only local, self-contained Part 21 text. The OC kernel handles the STEP
// grammar and unit conversion; these limits guard the synchronous WASM path.
function validate(bytes) {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_BYTES)
    throw Error('El STEP és buit o supera el límit de 16 MiB.')
  const dec=new TextDecoder('utf-8',{fatal:true})
  const start=dec.decode(bytes.subarray(0,Math.min(128,bytes.length)),{stream:bytes.length>128})
  const end=new TextDecoder().decode(bytes.subarray(-128))
  if(!/^\s*ISO-10303-21;/i.test(start)||!/END-ISO-10303-21;\s*$/i.test(end)||bytes.includes(0))
    throw Error('No és un fitxer STEP Part 21 de text complet.')
}

// The pinned WASM's FileUnits binding cannot instantiate its sequence
// argument. Validate declared 3D context references ourselves, then let
// STEPControl_Reader do the actual schema validation and physical conversion.
function requireLengthUnits(bytes) {
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const clean=text.replace(/'(?:[^']|'')*'|\/\*[\s\S]*?\*\//g,token=>token[0]==="'" ? "''" : ' ').toUpperCase()
  if(/\b(?:ANCHOR|REFERENCE|SIGNATURE)\s*;/.test(clean))
    throw Error('Aquest STEP conté referències externes o seccions no admeses.')
  const records=new Map()
  const nonSolid=/\b(?:FACETED_BREP(?:_SHAPE_REPRESENTATION)?|TESSELLATED_[A-Z_]+|MANIFOLD_SURFACE_SHAPE_REPRESENTATION|SHELL_BASED_SURFACE_MODEL|EDGE_BASED_WIREFRAME_(?:MODEL|SHAPE_REPRESENTATION)|GEOMETRICALLY_BOUNDED_(?:SURFACE|WIREFRAME)_SHAPE_REPRESENTATION|GEOMETRIC_CURVE_SET)\s*\(/
  for (const [,id,entity] of clean.matchAll(/#([0-9]+)\s*=\s*([^;]+);/g)){
    if(records.size>=MAX_ENTITIES||records.has(id))throw Error('El STEP té massa entitats o identificadors duplicats.')
    if(nonSolid.test(entity))throw Error('El STEP conté malles, superfícies obertes o filferro. No s’ha importat res.')
    records.set(id,entity)
  }
  const si=/\bSI_UNIT\s*\(\s*(?:\$|\.(?:EXA|PETA|TERA|GIGA|MEGA|KILO|HECTO|DECA|DECI|CENTI|MILLI|MICRO|NANO|PICO|FEMTO|ATTO)\.)\s*,\s*\.METRE\.\s*\)/
  const length=/\bLENGTH_UNIT\s*\(\s*\)/
  const direct=/\bLENGTH_MEASURE_WITH_UNIT\s*\(\s*([0-9.+E-]+)\s*,\s*#([0-9]+)\s*\)/
  const wrapped=/\b(?:LENGTH_)?MEASURE_WITH_UNIT\s*\(\s*LENGTH_MEASURE\s*\(\s*([0-9.+E-]+)\s*\)\s*,\s*#([0-9]+)\s*\)/
  const hasLength=entity=>{
    if(!entity||!length.test(entity))return false
    if(si.test(entity))return true
    const conversion=entity.match(/\bCONVERSION_BASED_UNIT\s*\(\s*''\s*,\s*#([0-9]+)\s*\)/)
    const definition=conversion && records.get(conversion[1])
    const measure=definition && (definition.match(direct)||definition.match(wrapped))
    return Boolean(measure && Number.isFinite(Number(measure[1]))&&Number(measure[1])>0 &&
      length.test(records.get(measure[2])||'')&&si.test(records.get(measure[2])||''))
  }
  let count=0
  for(const entity of records.values()){
    if(!/\bGEOMETRIC_REPRESENTATION_CONTEXT\s*\(\s*3\s*\)/.test(entity))continue
    count++
    const list=entity.match(/\bGLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\s*\(\s*(#[0-9]+(?:\s*,\s*#[0-9]+)*)\s*\)\s*\)/)
    if(!list||[...list[1].matchAll(/#([0-9]+)/g)].filter(([,id])=>hasLength(records.get(id))).length!==1)
      throw Error('El STEP no declara exactament una unitat de longitud admesa per context 3D.')
  }
  if(!count)throw Error('El STEP no declara cap context 3D amb unitats de longitud.')
}

function collect(o,shape,type,avoid,keep,limit) {
  const found=[], ex=keep(new o.TopExp_Explorer(shape,type,avoid))
  for(;ex.More();ex.Next()){
    if(found.length===limit)throw Error('El STEP supera el límit de complexitat d’importació.')
    found.push(keep(ex.Current()))
  }
  return found
}

/** Decode the complete file into editable closed solid B-reps in a fresh
 * 3DM v8 in millimetres. Does not read or modify the active document. */
export async function importFabricationSTEP(r, bytes) {
  validate(bytes)
  const snapshot=bytes.slice()
  requireLengthUnits(snapshot)
  const [o,k]=await Promise.all([loadGoldSolidKernel(),getKernel()])
  const filename='/step-import-'+crypto.randomUUID()+'.step'
  try {
    o.FS.writeFile(filename,snapshot)
    return withCascadeHandles(hold=>owned(keep=>{
      const reader=hold(new o.STEPControl_Reader()), progress=hold(new o.Message_ProgressRange())
      if(reader.ReadFile(filename)!==o.IFSelect_ReturnStatus.IFSelect_RetDone)throw Error('No es pot llegir aquest STEP.')
      const step=hold(reader.StepModel())
      if(step.NbEntities()>MAX_ENTITIES)throw Error('El STEP supera el límit de 100.000 entitats.')
      // Target length unit: 1 mm in OCCT's internal millimetres.
      reader.SetSystemLengthUnit(1)
      if(reader.SystemLengthUnit()!==1)throw Error('No s’han pogut fixar les unitats STEP en mil·límetres.')
      const roots=reader.NbRootsForTransfer()
      if(!roots||roots>MAX_SOLIDS)throw Error('El STEP no conté arrels sòlides admeses o en conté massa.')
      const T=o.TopAbs_ShapeEnum, exactShape=T.TopAbs_SOLID
      const solids=[]
      for(let i=1;i<=roots;i++){
        const previous=reader.NbShapes()
        if(!reader.TransferRoot(i,progress)||reader.NbShapes()!==previous+1)
          throw Error('No s’ha pogut transferir una de les arrels. No s’ha importat res.')
        const part=hold(reader.Shape(previous+1))
        if(part.IsNull())throw Error('El STEP conté una arrel buida.')
        if(part.ShapeType()===exactShape)solids.push(part)
        else {
          // A compound may contain independent solids. Do not silently drop
          // open shells, standalone geometry or construction points.
          const list=collect(o,part,exactShape,T.TopAbs_SHAPE,hold,MAX_SOLIDS)
          if(!list.length||[T.TopAbs_SHELL,T.TopAbs_FACE,T.TopAbs_EDGE,T.TopAbs_VERTEX].some(type=>{
            const x=hold(new o.TopExp_Explorer(part,type,exactShape))
            return x.More()
          }))throw Error('El STEP conté geometria no sòlida. No s’ha importat res.')
          solids.push(...list)
        }
        if(solids.length>MAX_SOLIDS)throw Error('El STEP conté més de 128 sòlids.')
      }
      const output=keep(new r.File3dm()), settings=keep(output.settings()), table=output.objects()
      settings.modelUnitSystem=r.UnitSystem.Millimeters
      keep({delete:()=>output.delete.call(table)})
      const tol=1e-6
      settings.modelAbsoluteTolerance=tol
      const attr=keep(new r.ObjectAttributes())
      let totalFaces=0
      for(const solid of solids) withCascadeHandles(local=>owned(own=>{
        const api=openCascadeBridge(o,local)
        const faces=collect(o,solid,T.TopAbs_FACE,T.TopAbs_SHAPE,local,MAX_FACES)
        totalFaces+=faces.length
        if(!faces.length||totalFaces>MAX_FACES)throw Error('El STEP supera el límit de 600 cares.')
        if(!local(new o.BRepCheck_Analyzer(solid,true)).IsValid())
          throw Error('El STEP conté un sòlid no vàlid.')
        const cylinder=exactStepCylinder(o,api,r,solid,faces,local,own)
        let b=cylinder
        if(!b) {
          const native=exportBody(o,api,solid,r,k,tol,local,1e-8,true)
          // The v8 bridge must still open as a real closed B-rep, never a mesh.
          b=own(r.CommonObject.decode(native.encode()))
        }
        if(!(b instanceof r.Brep)||!b.isValid||!b.isSolid||!b.isManifold||own(b.faces()).count!==faces.length)
          throw Error('No s’ha pogut conservar íntegrament el B-rep dins el 3DM.')
        const sourceBox=local(new o.Bnd_Box()), targetBox=own(cylinder ? b.getTightBoundingBox() : b.getBoundingBox(true))
        o.BRepBndLib.AddOptimal(solid,sourceBox,false,false)
        const source=[sourceBox.GetXMin(),sourceBox.GetYMin(),sourceBox.GetZMin(),
          sourceBox.GetXMax(),sourceBox.GetYMax(),sourceBox.GetZMax()]
        const target=[...targetBox.min,...targetBox.max]
        if(!source.every((v,i)=>Number.isFinite(v)&&Number.isFinite(target[i])&&
            Math.abs(v-target[i])<=tol+1e-12*Math.abs(v)))
          throw Error('La transferència STEP no ha conservat les dimensions exactes del sòlid.')
        attr.name='Sòlid STEP '+(table.count+1)
        if(!table.addBrep(b,attr)||table.count>solids.length)
          throw Error('No s’ha pogut desar un dels sòlids al 3DM temporal.')
      }))
      if(table.count!==solids.length)throw Error('La importació no ha conservat tots els sòlids.')
      return {bytes:output.toByteArray(),count:table.count,units}
    }))
  } finally {try {o.FS.unlink(filename)} catch {}}
}
