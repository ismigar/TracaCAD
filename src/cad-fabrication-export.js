import { toNewKernel } from './cad-kernel-bridge.js'
import { getKernel } from './interop-3dm9.js'
import { openCascadeBridge, withCascadeHandles } from './gold-occ-input.js'
import { loadGoldSolidKernel } from './gold-solid-kernel.js'

const encoder = new TextEncoder()
const millimeters = {
  Angstroms:1e-7, Nanometers:1e-6, Microns:.001, Millimeters:1, Centimeters:10, Decimeters:100,
  Meters:1000, Dekameters:1e4, Hectometers:1e5, Kilometers:1e6, Microinches:.0000254,
  Mils:.0254, Inches:25.4, Feet:304.8, Yards:914.4, Miles:1609344, NauticalMiles:1852000,
}
const limit = { dxf:20000, step:128 }
const unitScale = model => {
  const name = Object.keys(millimeters).find(key=>model.r.UnitSystem[key]?.value===model.settings.modelUnitSystem.value)
  if(!name)throw Error('Defineix unitats de longitud del document (per exemple, mil·límetres) abans d’exportar per fabricar.')
  return millimeters[name]
}
const selection = (ids,format)=>{
  if(!Array.isArray(ids)||!ids.length)throw Error('Tria almenys un objecte per exportar.')
  if(ids.length>limit[format])throw Error('La tria conté massa objectes. Exporta-la en grups més petits.')
  return [...new Set(ids)]
}

function number(value) {
  if(!Number.isFinite(value)||Math.abs(value)>1e13)throw Error('Les coordenades o les dimensions no són vàlides per al DXF.')
  return Math.abs(value)<1e-12 ? '0' : String(Number(value.toPrecision(14)))
}
function dxfLayer(raw) {
  return String(raw??'0').normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-zA-Z0-9._ -]/g,'_').trim().slice(0,200)||'0'
}
const diffAngle = (a,b) => ((b-a)%360+360)%360

// Exact 2D geometry on one plane parallel to XY. It is intentionally not a
// screen projection or an approximation of arbitrary curves or text.
export function exportFabricationDXF(model, ids) {
  const scale=unitScale(model)
  const entities=[],layers=new Map(),usedNames=new Set()
  let z
  const point=p=>{
    const v=p.map(x=>x*scale)
    v.forEach(number)
    z??=v[2]
    if(Math.abs(v[2]-z)>1e-6)throw Error('El DXF de fabricació necessita totes les corbes en una mateixa cota, paral·lela al pla XY.')
    return v
  }
  const layer=(index,name)=>{
    if(!layers.has(index)){
      const safe=dxfLayer(name)
      let value=safe, n=2
      while(usedNames.has(value.toUpperCase()))value=safe+'_'+n++
      usedNames.add(value.toUpperCase());layers.set(index,value)
    }
    return layers.get(index)
  }
  const names = new Map(model.layerList().map(item=>[item.index,item.name]))
  const header = (name,own)=>[0,name,100,'AcDbEntity',8,own]
  let vertices=0
  for(const id of selection(ids,'dxf')){
    model.withObject(id,(g,attrib,keep)=>{
      if(!(g instanceof model.r.Curve)||!g.isValid)
        throw Error('El DXF de fabricació només admet línies, polilínies, arcs i cercles plans. Separa els sòlids i el text.')
      const own=layer(attrib.layerIndex,names.get(attrib.layerIndex))
      const polyline=keep(g.tryGetPolyline())
      if(polyline?.isValid&&polyline.count>=2){
        if((vertices+=polyline.count)>500000)throw Error('El DXF supera el límit de vèrtexs. Exporta en grups més petits.')
        const ps=Array.from({length:polyline.count},(_,i)=>point(polyline.get(i)))
        if(ps.length===2){
          const [a,b]=ps
          if(Math.hypot(a[0]-b[0],a[1]-b[1])<=1e-9)throw Error('Una línia no té longitud al pla XY.')
          entities.push([...header('LINE',own),100,'AcDbLine',10,a[0],20,a[1],30,0,11,b[0],21,b[1],31,0])
        } else {
          const closed=Boolean(polyline.isClosed)
          if(closed)ps.pop()
          entities.push([...header('LWPOLYLINE',own),100,'AcDbPolyline',90,ps.length,70,closed?1:0,
            ...ps.flatMap(([x,y])=>[10,x,20,y])])
        }
        return
      }
      const circle=keep(g.tryGetCircle())
      const arc=circle?null:keep(g.tryGetArc())
      const geometry=circle||arc
      if(!geometry?.isValid||Math.abs(geometry.plane.zAxis[2])<1-1e-12)
        throw Error('Una corba no és una línia, polilínia o arc circular horitzontal exacte. No s’ha fet cap aproximació.')
      const c=point(geometry.center), radius=geometry.radius*scale
      if(!(radius>0))throw Error('El radi del DXF no és vàlid.')
      const circular=[...header(circle?'CIRCLE':'ARC',own),100,'AcDbCircle',10,c[0],20,c[1],30,0,40,radius]
      if(arc){
        const angle=p=>{
          const v=point(p)
          return (Math.atan2(v[1]-c[1],v[0]-c[0])*180/Math.PI+360)%360
        }
        let start=angle(arc.startPoint),end=angle(arc.endPoint)
        const middle=angle(arc.midPoint)
        if(diffAngle(start,middle)>diffAngle(start,end))[start,end]=[end,start]
        circular.push(100,'AcDbArc',50,start,51,end)
      }
      entities.push(circular)
    })
  }
  const layerNames=new Set(['0',...layers.values()])
  let nextHandle=0x100
  const hex=i=>i.toString(16).toUpperCase()
  const handle=()=>hex(nextHandle++)
  const tableId=handle()
  const layerTable=[0,'TABLE',2,'LAYER',5,tableId,330,'0',100,'AcDbSymbolTable',70,layerNames.size]
  for(const name of layerNames)
    layerTable.push(0,'LAYER',5,handle(),330,tableId,100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',2,name,70,0,62,7,6,'CONTINUOUS')
  const records = entities.flatMap(([zero,kind,...data])=>[zero,kind,5,handle(),...data])
  const rows = [
    0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,9,'$MEASUREMENT',70,1,9,'$HANDSEED',5,hex(nextHandle),0,'ENDSEC',
    0,'SECTION',2,'TABLES',...layerTable,0,'ENDTAB',0,'ENDSEC',
    0,'SECTION',2,'ENTITIES',...records,0,'ENDSEC',0,'EOF',
  ]
  return encoder.encode(rows.map(v=>typeof v==='number'?number(v):v).join('\r\n')+'\r\n')
}

export async function exportFabricationSTEP(model, ids) {
  const inputs=selection(ids,'step'), scale=unitScale(model), doc=model.doc, revision=model.revision
  const [o,k]=await Promise.all([loadGoldSolidKernel(),getKernel()])
  if(model.doc!==doc||model.revision!==revision)throw Error('El document ha canviat durant l’exportació STEP. Torna-ho a provar.')
  const context={r:model.r,subdKernel:k,checkId:id=>model.checkId(id)}
  const r=model.r, tol=Math.min(.01,Math.max(1e-6,model.settings.modelAbsoluteTolerance*scale || .001))
  const key='write.step.unit'
  return withCascadeHandles(hold=>{
    const writer=hold(new o.STEPControl_Writer())
    const previous=o.Interface_Static.CVal(key)
    const file='/traca-'+crypto.randomUUID()+'.step'
    const done=o.IFSelect_ReturnStatus.IFSelect_RetDone
    const mode=o.STEPControl_StepModelType.STEPControl_ManifoldSolidBrep
    if(!o.Interface_Static.SetCVal(key,'MM'))throw Error('El motor STEP no ha pogut fixar les unitats de sortida a mil·límetres.')
    try {
      for(const id of inputs)model.withObject(id,(geometry,_,keep)=>{
        const b=geometry instanceof r.Extrusion ? keep(geometry.toBrep(true))
          : geometry instanceof r.Brep ? keep(geometry.duplicate()) : null
        if(!b?.isSolid||!b.isValid)throw Error('El STEP només pot exportar sòlids B-rep o extrusions tancats i vàlids, no malles ni superfícies obertes.')
        if(scale!==1&&!b.transform(keep(r.Transform.scale([0,0,0],scale))))
          throw Error('No s’ha pogut convertir la geometria a mil·límetres.')
        // Release each temporary topology after transferring it to the writer.
        withCascadeHandles(local=>{
          const {shape}=openCascadeBridge(o,local).importBody(r,k,toNewKernel(context,b,keep),tol)
          if(shape.ShapeType()!==o.TopAbs_ShapeEnum.TopAbs_SOLID||!local(new o.BRepCheck_Analyzer(shape,true)).IsValid())
            throw Error('La conversió STEP no conserva un sòlid tancat vàlid.')
          writer.SetTolerance(tol)
          if(writer.Transfer(shape,mode,true,local(new o.Message_ProgressRange()))!==done)
            throw Error('El motor STEP no ha pogut transferir el sòlid. No s’ha escrit cap fitxer.')
        })
      })
      if(writer.Write(file)!==done)throw Error('No s’ha pogut escriure el STEP.')
      const bytes=Uint8Array.from(o.FS.readFile(file))
      const marker=new TextDecoder().decode(bytes.subarray(0,16))
      if(!marker.startsWith('ISO-10303-21;'))throw Error('El resultat no és un STEP vàlid.')
      return bytes
    } finally {
      try { o.FS.unlink(file) } catch {}
      if(previous)o.Interface_Static.SetCVal(key,previous)
    }
  })
}
