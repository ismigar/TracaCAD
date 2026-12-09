import { V } from './math.js'
import { group, P, N, O } from './cad-geometry19.js'
import { closestCurveLocation, curveLengthMap } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
import { modelTree, rayHits, closestTriangle } from './cad-spatial-query.js'
import { sampleCurve } from './display.js'

const ref=group('Referències durant la selecció d’un punt')
const origin=P('Punt de referència'),end=P('Segon punt de referència'), curve=O('Corba de referència')
const geometryTypes={OnCurve:'curve',OnSurface:'surface',OnPolysurface:'polysurface',OnMesh:'mesh'}
export const referenceCommands20={
  From:ref('Estableix un origen temporal',[origin]), Between:ref('Punt mig de dues referències',[origin,end]),
  AlongLine:ref('Segueix la recta entre dos punts',[origin,end]),
  AlongParallel:ref('Segueix una paral·lela pel punt indicat',[origin,end,P('Punt pel qual passa la paral·lela')]),
  PerpendicularFrom:ref('Segueix la perpendicular',[O('Corba o superfície de referència'),P('Punt de partida sobre l’objecte')]),
  TangentFrom:ref('Segueix la tangent',[curve,P('Punt de tangència')]),
  PercentageSnap:ref('Ajusta al percentatge de longitud d’una corba',[curve,N('Percentatge entre 0 i 100')]),
  ...Object.fromEntries(Object.entries(geometryTypes).flatMap(([name,type])=>{
    const label={curve:'corba',surface:'superfície',polysurface:'polisuperfície',mesh:'malla'}[type]
    return [[name,ref('Ajusta un punt a la '+label,[O('Tria la '+label)])],
      ['Persistent'+name,ref('Segueix la '+label+' fins al final de l’ordre',[O('Tria la '+label)])]]
  })),
}
export const referenceVariants20=Object.fromEntries(Object.keys(referenceCommands20).map(k=>[k.toLowerCase(),k]))
Object.assign(referenceVariants20,{oncrv:'OnCurve',onsrf:'OnSurface',onpolysrf:'OnPolysurface',
  persistentoncrv:'PersistentOnCurve',persistentonsrf:'PersistentOnSurface',persistentonpolysrf:'PersistentOnPolysurface'})

function checkType(m,g,kind) {
  const ok={curve:g instanceof m.r.Curve,surface:g instanceof m.r.Surface || g instanceof m.r.Brep && g.isSurface,
    polysurface:g instanceof m.r.Brep || g instanceof m.r.Extrusion,mesh:g instanceof m.r.Mesh}
  if (!ok[kind]) throw Error('Tria un objecte del tipus indicat.')
}
const lineConstraint=(origin,direction)=>{
  if (Math.hypot(...direction)<1e-12) throw Error('Els punts no defineixen una recta.')
  return {origin,direction:V.unit(direction)}
}

export function makeReference20(m,cmd,args,axes) {
  if (cmd==='From') return {base:args[0]}
  if (cmd==='Between') return {point:V.mul(V.add(args[0],args[1]),.5)}
  if (cmd==='AlongLine'||cmd==='AlongParallel') return lineConstraint(args[2]||args[0], V.sub(args[1],args[0]))
  const [id,p]=args
  if (cmd==='TangentFrom'||cmd==='PerpendicularFrom') return m.withObject(id,(g,_,t)=>{
    if (g instanceof m.r.Curve) {
      const [q,u]=closestCurveLocation(g,p),tan=g.tangentAt(u)
      return lineConstraint(q.p,cmd==='TangentFrom'?tan:V.cross(axes.n,tan))
    }
    if (cmd==='TangentFrom') throw Error('Selecciona una corba per seguir-ne la tangent.')
    if (g instanceof m.r.Surface || g instanceof m.r.Brep && g.isSurface) {
      const surface=g instanceof m.r.Surface?g:t(t(t(g.faces()).get(0)).duplicateSurface())
      const q=nearestSurface(surface,p)
      return lineConstraint(q.p,surface.normalAt(q.u,q.v))
    }
    throw Error('Selecciona una corba o una superfície.')
  })
  if (cmd==='PercentageSnap') {
    if (!(Number.isFinite(p) && p>0 && p<=100)) throw Error('El percentatge ha de ser superior a zero i com a màxim 100.')
    m.withObject(id,g=>checkType(m,g,'curve'))
    return {id,step:p/100,kind:'percent'}
  }
  const kind=geometryTypes[cmd.replace(/^Persistent/,'')]
  m.withObject(id,g=>checkType(m,g,kind))
  return {id,kind,persistent:cmd.startsWith('Persistent')}
}

function curveSeed(curve,p,ray) {
  if (!ray) return p
  // Intersect the pick ray in screen space first so an elevated curve remains pickable.
  let best=Infinity, seed=p
  for (const a of sampleCurve(curve)) {
    const t=Math.max(0,V.dot(V.sub(a,ray.origin),ray.direction))
    const onRay=V.add(ray.origin,V.mul(ray.direction,t)),d=V.dist(a,onRay)
    if (d<best) {best=d;seed=onRay}
  }
  return seed
}

export function referencePoint20(m, ref, p, ray) {
  if (!ref) return p
  if (ref.direction) return V.add(ref.origin,V.mul(ref.direction,V.dot(V.sub(p,ref.origin),ref.direction)))
  if (ref.base) {
    if (ref.radius != null) return V.add(ref.base,V.mul(V.unit(V.sub(p,ref.base)),ref.radius))
    return p
  }
  if (ref.kind==='curve'||ref.kind==='percent') return m.withObject(ref.id,g=>{
    const [q,t]=closestCurveLocation(g,curveSeed(g,p,ray))
    if (ref.kind==='curve') return q.p
    // Keep only numeric arc lengths between cursor updates. Native curve wrappers
    // belong to the withObject visit that produced them.
    const measure=curveLengthMap(g),step=ref.step*measure.total
    if (!(step>0)) throw Error('La corba no té longitud.')
    const n=Math.min(Math.floor(1/ref.step+1e-10),Math.max(1,Math.round(measure.lengthAt(t)/step)))
    return g.pointAt(measure.parameter(n*step))
  })
  const tree=modelTree(m,ref.id)
  const hit=ray && rayHits(tree,ray.origin,ray.direction)[0]
  const near=hit || closestTriangle(tree,p)
  if (ref.kind==='surface') return m.withObject(ref.id,(g,_,t)=>{
    const s=g instanceof m.r.Surface ? g : t(t(t(g.faces()).get(0)).duplicateSurface())
    const q=nearestSurface(s,near?.p ?? p)
    if (g instanceof m.r.Surface || !near || V.dist(q.p,near.p)<=m.settings.modelAbsoluteTolerance) return q.p
    return near.p
  })
  if (!near) throw Error('No s’ha trobat cap cara sobre la qual ajustar el punt.')
  return near.p
}

