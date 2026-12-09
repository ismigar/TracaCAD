import { owned } from './model.js'
import { addImportedLayer, unitFactor } from './cad-dxf-import.js'

// Consume the validated neutral STEP engine result. Only the geometry is
// merged: no metadata, files, views, settings or archive history is adopted.
export function insertFabricationSTEP(m,result,name='Model.step'){
  const {bytes,count,units}=result,r=m.r
  if(!(bytes instanceof Uint8Array)||!Number.isInteger(count)||count<1||count>128||units!=='Millimeters')
    throw Error('Resultat STEP incomplet.')
  const scale=unitFactor(m,units)
  return owned(keep=>{
    const source=keep(r.File3dm.fromByteArray(bytes))
    if(!source)throw Error('No s’ha pogut llegir el resultat STEP.')
    const settings=keep(source.settings()), table=source.objects()
    keep({delete:()=>source.delete.call(table)})
    if(settings.modelUnitSystem.value!==r.UnitSystem.Millimeters.value||table.count!==count)
      throw Error('El recompte o les unitats STEP no coincideixen amb la geometria.')
    const base=String(name).replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\/\\:]/g,'_').trim().slice(0,75)||'Model'
    return m.change(()=>{
      const index=addImportedLayer(m,'STEP · '+base)
      return Array.from({length:count},(_,i)=>owned(k=>{
        const item=k(table.get(i)),g=k(item.geometry())
        if(!(g instanceof r.Brep)||!g.isSolid||!g.isValid)throw Error('El STEP conté geometria que no és un sòlid B-rep tancat.')
        if(scale!==1&&(!g.transform(k(r.Transform.scale([0,0,0],scale)))||!g.isValid||!g.isSolid))
          throw Error('No s’ha pogut convertir la geometria STEP a les unitats del document.')
        const box=k(g.getBoundingBox(true))
        if(![...box.min,...box.max].every(n=>Number.isFinite(n)&&Math.abs(n)<1e13))
          throw Error('Geometria STEP fora del rang de treball.')
        const a=k(new r.ObjectAttributes());a.layerIndex=index;a.name='STEP · '+(i+1)
        return m.checkId(m.objects.addBrep(g,a))
      }))
    },false,'ModelImport')
  })
}
