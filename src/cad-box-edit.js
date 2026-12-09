import { V, planes } from './math.js'
import { owned } from './model.js'
import { remapTransform } from './cad-transform-extra.js'

export const worldBoxFrame = {...planes.Top,origin:[0,0,0]}
const axes = frame => [frame.x,frame.y,frame.n]
const coordinates = (frame,p) => axes(frame).map(axis=>V.dot(V.sub(p,frame.origin||[0,0,0]),axis))
const world = (frame,p) => axes(frame).reduce((sum,axis,i)=>V.add(sum,V.mul(axis,p[i])),frame.origin||[0,0,0])
const center = (a,b) => V.mul(V.add(a,b),.5)
const lengths = bounds => V.sub(bounds.max,bounds.min)
const union = (a,b) => ({
  min:a.min.map((v,i)=>Math.min(v,b.min[i])),max:a.max.map((v,i)=>Math.max(v,b.max[i])),
})
const unitMeters = {
  Nanometers:1e-9, Microns:1e-6, Millimeters:.001, Centimeters:.01, Decimeters:.1,
  Meters:1, Dekameters:10, Hectometers:100, Kilometers:1000, Megameters:1e6,
  Microinches:2.54e-8, Mils:.0000254, Inches:.0254, Feet:.3048, Yards:.9144, Miles:1609.344,
  Angstroms:1e-10, NauticalMiles:1852,
}
const suffixes = {nm:'Nanometers',um:'Microns','µm':'Microns',mm:'Millimeters',cm:'Centimeters',
  dm:'Decimeters',m:'Meters',km:'Kilometers',in:'Inches','"':'Inches',ft:'Feet',"'":'Feet',yd:'Yards',mi:'Miles'}

export function boxEditNumber(model, value, lengthsAllowed) {
  const match = /^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)\s*([a-zµ'"]*)$/i.exec(value.trim())
  if (!match) throw Error('Introdueix un nombre vàlid.')
  const number=Number(match[1].replace(',','.'))
  if (!Number.isFinite(number)) throw Error('La coordenada o el factor ha de ser finit.')
  const suffix=match[2].toLowerCase()
  if (!suffix) return number
  if (!lengthsAllowed || !suffixes[suffix]) throw Error('La unitat indicada no és compatible amb aquest camp.')
  const current=Object.keys(unitMeters).find(name=>model.r.UnitSystem[name]?.value===model.settings.modelUnitSystem.value)
  if (!current) throw Error('Defineix les unitats del document abans de convertir la mida.')
  return number*unitMeters[suffixes[suffix]]/unitMeters[current]
}

function geometryBounds(model, id, local) {
  const {r}=model
  function visit(g, xf, seen, keep) {
    if (g instanceof r.InstanceReference) {
      const key=g.parentIdefId
      if (seen.has(key)) throw Error('La definició de bloc conté una referència circular.')
      const definition=keep(keep(model.doc.instanceDefinitions()).findId(key))
      if (!definition) throw Error('Falta la definició del bloc seleccionat.')
      const combined=keep(r.Transform.multiply(xf,keep(g.xform)))
      const nested=new Set([...seen,key])
      const members=definition.getObjectIds().map(member=>
        model.withObject(member,(shape,_,retain)=>visit(shape,combined,nested,retain)))
      if (!members.length) throw Error('El bloc seleccionat és buit.')
      return members.reduce(union)
    }
    const copy=keep(g.duplicate())
    if (!copy || !copy.transform(xf)) throw Error('No es pot mesurar aquest objecte en el pla indicat.')
    const box=keep(copy.getBoundingBox(true))
    if (!box?.isValid) throw Error('L’objecte no té una caixa envolupant vàlida.')
    return {min:[...box.min],max:[...box.max]}
  }
  return model.withObject(id,(g,_,keep)=>{
    const instance=g instanceof r.InstanceReference ? keep(g.xform) : null
    return {id,bounds:visit(g,local,new Set(),keep),
      insertion:instance ? [instance.m03,instance.m13,instance.m23] : null}
  })
}

export function inspectBoxEdit(model, ids, frame, options) {
  if (!ids.length) return null
  model.editable(ids)
  return owned(keep=>{
    const local=remapTransform(model,frame,worldBoxFrame,keep)
    const objects=ids.map(id=>geometryBounds(model,id,local))
    const bounds=objects.map(o=>o.bounds).reduce(union)
    const individual=options.individual || options.pivot==='block'
    const groups=individual ? objects.map(o=>({...o,ids:[o.id]})) : [{bounds,ids}]
    function pivot(box, insertion) {
      if (options.pivot==='gumball' && options.gumball) return coordinates(frame,options.gumball)
      if (options.pivot==='block' && insertion) return coordinates(frame,insertion)
      const mid=center(box.min,box.max)
      return options.anchor.map((mode,i)=>mode==='min'?box.min[i]:mode==='max'?box.max[i]:mid[i])
    }
    return {
      frame, bounds, groups:groups.map(g=>({...g,pivot:pivot(g.bounds,g.insertion)})),
      size:lengths(bounds), position:pivot(bounds), individual,
    }
  })
}

function projectBox(box, transform) {
  const pts=Array.from({length:8},(_,i)=>transform([0,1,2].map(d=>(i & (1<<d)?box.max:box.min)[d])))
  return [0,1,2].flatMap(d=>pts.flatMap((p,i)=>i & (1<<d) ? [] : [[p,pts[i|(1<<d)]]]))
}

function boxTransforms(model, info, values, keep) {
  const {frame,groups}=info, {r}=model
  return groups.map(({bounds,pivot,ids})=>{
    const size = lengths(bounds)
    const uniformAxis=values.uniformSizeAxis
    const scales = size.map((extent,d)=>{
      if (uniformAxis!==undefined) {
        const base=size[uniformAxis], target=values.size[uniformAxis]
        if (!(base>0 && target>0)) throw Error('Tria un eix amb mida positiva per escalar uniformement.')
        return target/base
      }
      const factor = values.scale[d]
      const target = values.size[d]
      if (target!==null) {
        if (target<0 || (target===0)!==(extent===0))
          throw Error('Una dimensió nul·la ha de continuar sent nul·la.')
        return extent===0 ? 1 : target/extent
      }
      return factor??1
    })
    if (scales.some(s=>!Number.isFinite(s) || s===0)) throw Error('Els factors d’escala han de ser diferents de zero.')
    const basis=axes(frame)
    const origin=world(frame,pivot)
    const destination=world(frame,pivot.map((x,i)=>values.position[i]??x))
    const transform=keep(r.Transform.identity())
    let rotated=basis
    for (let d=0;d<3;d++) {
      const angle=(values.rotation[d]??0)*Math.PI/180
      if (!angle) continue
      const axis=basis[d], sin=Math.sin(angle), cos=Math.cos(angle)
      rotated=rotated.map(v=>V.add(V.add(V.mul(v,cos),V.mul(V.cross(axis,v),sin)),V.mul(axis,V.dot(axis,v)*(1-cos))))
    }
    const output=rotated.map((a,i)=>V.mul(a,scales[i]))
    for (let i=0;i<3;i++) {
      let off=destination[i]
      for (let j=0;j<3;j++) {
        const rate=basis.reduce((s,axis,d)=>s+output[d][i]*axis[j],0)
        transform['m'+i+j]=rate
        off-=rate*origin[j]
      }
      transform['m'+i+'3']=off
    }
    const paths=projectBox(bounds,p=>output.reduce((v,axis,i)=>V.add(v,V.mul(axis,p[i]-pivot[i])),destination))
    const changed=scales.some(s=>Math.abs(s-1)>1e-14) || values.rotation.some(n=>n%360) ||
      V.dist(origin,destination)>Math.max(1e-12,Number.EPSILON*Math.hypot(...origin))
    return {ids,transform,paths,changed}
  })
}

export function boxEditPreview(model, info, values) {
  return info ? owned(keep=>boxTransforms(model,info,values,keep).flatMap(g=>g.paths)) : []
}

export function applyBoxEdit(model, info, values, copy) {
  return owned(keep=>{
    const groups=boxTransforms(model,info,values,keep)
    const transforms=new Map(groups.filter(row=>copy||row.changed).flatMap(g=>g.ids.map(id=>[id,g.transform])))
    if (!transforms.size) return null
    const ids=[...transforms.keys()]
    model.editable(ids)
    return model.change(()=>model.transformObjects(ids,id=>transforms.get(id),{copy,together:groups.length===1,requireValid:true}))
  })
}
