import { nativePlane, owned } from './model.js'
import { V, planes } from './math.js'
import { asBoundary } from './cad-intersections.js'
import { closestCurveLocation } from './graph-curves.js'
import { clipWidget } from './cad-clipping.js'
import { planeFromObject } from './cad-object-cplanes.js'

const point = label => ({ type: 'point', label })
const hit = { type: 'hit', label: 'Selecciona un objecte pla', facePick: true }
export const infinitePlaneCommand = ['Pla infinit', 'Superfícies', [hit]]
export const infinitePlaneModes = {
  '3point': [point('Primer punt'), point('Punt de l’eix X'), point('Punt cap a l’eix Y')],
  vertical: [point('Inici del pla vertical'), point('Final del pla vertical')],
  throughpoint: [point('Punt del pla paral·lel')],
  aroundcurve: [{ type: 'hit', label: 'Selecciona una corba' }, point('Punt sobre la corba')],
  namedcplane: [{ type: 'text', label: 'Nom del pla de construcció desat' }],
  cplanexy: [], cplaneyz: [], cplanezx: [],
  worldxy: [], worldyz: [], worldzx: [],
}
const axisOrder = { xy: ['x', 'y', 'n'], yz: ['y', 'n', 'x'], zx: ['n', 'x', 'y'] }

function axesFrom(origin,x,up) {
  x=V.unit(x)
  const n=V.unit(V.cross(x,V.unit(up)))
  if (!Math.hypot(...x) || !Math.hypot(...n)) throw Error('Calen direccions de pla diferents.')
  return {origin,x,y:V.cross(n,x),n}
}

function objectFrame(model,picked,axes) {
  const clip=clipWidget(model,picked.id)
  if (clip) return {origin:clip.origin,x:clip.x,y:clip.y,n:clip.normal}
  return model.withObject(picked.id,(g,_,keep)=>{
    const tolerance=model.settings.modelAbsoluteTolerance
    if (g instanceof model.r.Curve) {
      if (!g.isPlanar(tolerance)) throw Error('Selecciona una corba plana.')
      return planeFromObject(model,'CPlaneObject',[picked],axes)
    }
    if (g instanceof model.r.Mesh) return planeFromObject(model,'CPlaneObject',[picked],axes)
    const b=asBoundary(model,g,keep)
    const faces=b && keep(b.faces())
    if (!faces || faces.count!==1 && !Number.isInteger(picked.face))
      throw Error('Selecciona una cara plana.')
    const face=keep(faces.get(picked.face??0))
    if (!face?.isPlanar(tolerance)) throw Error('Selecciona una cara plana.')
    const [valid,plane]=face.frameAt(0,0)
    if (!valid) throw Error('No es pot llegir el pla de la cara.')
    return {origin:plane.origin,x:plane.xAxis,y:plane.yAxis,n:plane.zAxis}
  })
}

function frame(model,mode,args,axes) {
  const [a,b,c]=args
  if (mode==='3point') return axesFrom(a,V.sub(b,a),V.sub(c,a))
  if (mode==='vertical') return axesFrom(a,V.sub(b,a),axes.n)
  if (mode==='throughpoint') return {...axes,origin:a}
  if (mode==='namedcplane') return planeFromObject(model,'NamedCPlaneRestore',[a],axes)
  if (mode==='aroundcurve') return model.withObject(a.id,g=>{
    if (!(g instanceof model.r.Curve)) throw Error('Selecciona una corba.')
    const [near,u]=closestCurveLocation(g,b)
    const n=V.unit(g.tangentAt(u))
    const first=Math.abs(n[2])<0.999 ? V.cross([0,0,1],n) : V.cross([0,1,0],n)
    return axesFrom(near.p,first,V.cross(n,first))
  })
  if (!mode) return objectFrame(model,a,axes)
  const source=mode.startsWith('world') ? planes.Top : axes
  const [x,y,n]=axisOrder[mode.slice(-2)].map(key=>source[key])
  return {origin:source.origin||[0,0,0],x,y,n}
}

function visibleBounds(model) {
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity]
  for (const e of model.entries()) if (e.visible) model.withObject(e.id,(g,_,keep)=>{
    const box=keep(g.getBoundingBox(true))
    if (!box?.isValid) return
    const a=box.min,b=box.max
    if (![...a,...b].every(Number.isFinite)) return
    for (let i=0;i<3;i++) {
      lo[i]=Math.min(lo[i],a[i])
      hi[i]=Math.max(hi[i],b[i])
    }
  })
  return Number.isFinite(lo[0]) ? [lo,hi] : null
}

function projection(bounds,origin,axis,tolerance) {
  const [a,b]=bounds||[origin,origin]
  const low=a.map((value,i)=>axis[i]<0 ? b[i] : value)
  const high=b.map((value,i)=>axis[i]<0 ? a[i] : value)
  const start=V.dot(V.sub(low,origin),axis)
  const end=V.dot(V.sub(high,origin),axis)
  const pad=(end-start)*0.01+tolerance
  return [start-pad,end+pad]
}

export function infinitePlane(model,mode,args,axes) {
  const orientation=frame(model,mode,args,axes)
  const origin=orientation.origin||[0,0,0],{x,y,n}=orientation
  const bounds=visibleBounds(model),tol=model.settings.modelAbsoluteTolerance
  const [u0,u1]=projection(bounds,origin,x,tol),[v0,v1]=projection(bounds,origin,y,tol)
  const pt=(u,v)=>V.add(origin,V.add(V.mul(x,u),V.mul(y,v)))
  const corners=[pt(u0,v0),pt(u1,v0),pt(u1,v1),pt(u0,v1)]
  return {origin,x,y,n,corners}
}

export function executeInfinitePlane(model,plane) {
  const {origin,corners}=plane
  return owned(keep=>{
    const outline=keep(new model.r.PolylineCurve([...corners,corners[0]]))
    const brep=keep(model.r.Brep.createTrimmedPlane(nativePlane(plane,origin),outline))
    if (!brep?.isValid) throw Error('No s’ha pogut crear el pla infinit.')
    return [model.checkId(model.objects.addBrep(brep,keep(model.attr('Pla infinit'))))]
  })
}
