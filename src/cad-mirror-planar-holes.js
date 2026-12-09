import {V,planes} from './math.js'
import {nativePlane} from './model.js'
import {readTopology,writeTopology} from './cad-brep-topology.js'
import {toEditorKernel,toNewKernel} from './cad-kernel-bridge.js'
import {closestCurveLocation} from './graph-curves.js'
import {curveRelation} from './gh2-region-relations.js'
import {unit} from './cad-geometry19.js'

const xyz=p=>[p.X,p.Y,p.Z]
// Two matching rows of rational control points certify that a wall is a
// straight extrusion over its entire span, including curved profiles.
function spansCaps(wall,origin,normal,height,tol,t){
  if(!wall.isSurface)return false
  const surface=t(wall.toNurbsSurface()),points=t(surface.points)
  return [0,1].some(axis=>{
    const rows=axis===0?points.countU:points.countV
    if(rows!==2)return false
    const columns=axis===0?points.countV:points.countU
    let ratio,orientation
    for(let j=0;j<columns;j++){
      const coords=row=>axis===0?[row,j]:[j,row]
      const [okA,a]=points.getPoint(...coords(0)),[okB,b]=points.getPoint(...coords(1))
      if(!okA||!okB)return false
      const first=xyz(a),delta=V.sub(xyz(b),first)
      const z=V.dot(V.sub(first,origin),normal)
      orientation??=Math.abs(z)<tol?1:-1
      if(Math.abs(z-(orientation===1?0:height))>tol||V.dist(delta,V.mul(normal,height*orientation))>tol)return false
      const w=points.getWeight(...coords(1))/points.getWeight(...coords(0))
      if(!Number.isFinite(w)||w<=0)return false
      ratio??=w
      if(Math.abs(w-ratio)>1e-12*ratio)return false
    }
    return true
  })
}

function mirrorThroughHoles(m,g,raw,hits,start,end,copy,t){
  const tol=m.settings.modelAbsoluteTolerance,faces=t(raw.faces),caps=[]
  for(let i=0;i<faces.count;i++){
    const f=t(faces.get(i))
    if(t(f.loops).count>1 && t(f.underlyingSurface()) instanceof m.subdKernel.PlaneSurface)caps.push(f)
  }
  const editCavities=()=>{
    const [mouth]=[...caps].sort((a,b)=>t(b.loops).count-t(a.loops).count)
    return mirrorPrismCavities(m,g,raw,mouth.faceIndex,hits,start,end,copy,t)
  }
  if(raw.isSolid && caps.length===1)return editCavities()
  const unsupported=()=>Error('Cal un sòlid extrudit recte amb forats a la mateixa tapa plana.')
  if(!raw.isSolid||caps.length!==2)throw unsupported()
  const [base,top]=caps,origin=xyz(base.pointAt(0,0)),normal=unit(xyz(base.normalAt(0,0)))
  const height=V.dot(V.sub(xyz(top.pointAt(0,0)),origin),normal)
  if(Math.abs(height)<=tol||Math.abs(V.dot(normal,unit(xyz(top.normalAt(0,0)))))<1-1e-10)throw unsupported()
  for(let i=0;i<faces.count;i++){
    if(caps.some(f=>f.faceIndex===i))continue
    const wall=t(faces.get(i)),neighbours=wall.adjacentFaces()
    if(!caps.every(f=>neighbours.includes(f.faceIndex))||!spansCaps(wall,origin,normal,height,tol,t))return editCavities()
  }
  const z=p=>V.dot(V.sub(p,origin),normal)
  const level=Math.abs(z(hits[0].p))<Math.abs(z(hits[0].p)-height)?0:height
  if(hits.some(hit=>Math.abs(z(hit.p)-level)>4*tol))throw Error('Selecciona totes les vores en una mateixa tapa.')
  const sheet=toEditorKernel(m,t(base.duplicateFace(false)),t)
  const projected=hits.map(hit=>({...hit,p:V.sub(hit.p,V.mul(normal,level))}))
  const mirrored=mirrorPlanarHoles(m,sheet,projected,start,end,copy,t)
  const rail=t(new m.r.LineCurve(origin,V.add(origin,V.mul(normal,height))))
  const body=t(t(t(mirrored.faces()).get(0)).createExtrusion(rail,true))
  if(!body?.isSolid||!body.isValid)throw Error('No s’ha pogut tancar el sòlid reflectit.')
  return body
}
export function mirrorPlanarHoles(m,g,hits,start,end,copy,t){
  const k=m.subdKernel,tol=m.settings.modelAbsoluteTolerance
  const raw=toNewKernel(m,g,t),faces=t(raw.faces)
  if(faces.count!==1)return mirrorThroughHoles(m,g,raw,hits,start,end,copy,t)
  const f=t(faces.get(0)),surface=t(f.underlyingSurface())
  if(!(surface instanceof k.PlaneSurface))throw Error('La superfície de base ha de ser un pla.')
  const {faces:[face]}=readTopology(m,g,t),loops=t(f.loops)
  const curves=face.loops.map((_,i)=>toEditorKernel(m,t(t(loops.get(i)).to3dCurve()),t))
  const outer=face.loops.findIndex(l=>l.type.value===k.BrepLoopType.Outer.value)
  if(outer<0||face.loops.some((l,i)=>i!==outer&&l.type.value!==k.BrepLoopType.Inner.value))throw Error('El pla necessita un contorn exterior i contorns interiors tancats.')
  const chosen=pickProfiles(curves,outer,hits,tol)

  const data=planarReflection(m,surface,start,end)
  const {origin,u,v,n,axisNormal,reflect,mirror,uvMirror}=data
  const axes={x:unit(u),y:unit(v),n},flatten=t(m.r.Transform.planeToPlane(nativePlane(axes,origin),nativePlane(planes.Top)))
  const flat=curve=>{
    if(!curve.transform(flatten))throw Error('No es pot projectar el contorn.')
    return shape(curve)
  }
  const mirror8=t(m.r.Transform.mirror(start,axisNormal))
  const reflected=[...chosen].map(i=>{
    const cr=t(curves[i].duplicate())
    if(!cr.transform(mirror8))throw Error('No es pot reflectir el contorn.')
    return flat(cr)
  })
  curves.forEach(flat)
  verifyReflectedProfiles(m,tol,curves,outer,chosen,copy,reflected)
  const newLoops=[...chosen].map(i=>reflectMouth(face.loops[i],uvMirror,reflectionEdges(reflect,mirror,t),t))
  face.loops=face.loops.filter((_,i)=>copy||!chosen.has(i)).concat(newLoops)
  return writeTopology(m,[face],t,tol)
}


function planarReflection(m,surface,start,end){
  const k=m.subdKernel
  const origin=xyz(surface.pointAt(0,0))
  const u=V.sub(xyz(surface.pointAt(1,0)),origin),v=V.sub(xyz(surface.pointAt(0,1)),origin)
  const n=unit(V.cross(u,v)),axisNormal=unit(V.cross(n,V.sub(end,start)))
  const reflect=p=>V.sub(p,V.mul(axisNormal,2*V.dot(V.sub(p,start),axisNormal)))
  const mirror=k.Transform.mirror(new k.Point3d(...start),new k.Vector3d(...axisNormal))
  const uv=p=>{
    const d=V.sub(reflect(p),origin)
    return [V.dot(d,u)/V.dot(u,u),V.dot(d,v)/V.dot(v,v)]
  }
  const a=uv(origin),b=uv(V.add(origin,u)),c=uv(V.add(origin,v))
  const uvMirror={...k.Transform.identity,M00:b[0]-a[0],M01:c[0]-a[0],M03:a[0],M10:b[1]-a[1],M11:c[1]-a[1],M13:a[1]}
  return {origin,u,v,n,axisNormal,reflect,mirror,uvMirror}
}
function reflectionEdges(reflect,mirror,t){
  const vertices=new Map(),edges=new Map()
  function vertex(v){
    if(!vertices.has(v))vertices.set(v,{p:reflect(v.p)})
    return vertices.get(v)
  }
  return e=>{
    if(!edges.has(e)){
      const c=t(e.c.duplicateCurve())
      if(!c.transform(mirror))throw Error('No es pot reflectir l’aresta.')
      edges.set(e,{a:vertex(e.a),b:vertex(e.b),c})
    }
    return edges.get(e)
  }
}
function reflectMouth(loop,uvMirror,edge,t){
  const trims=[...loop.trims].reverse().map(trim=>{
    const c=t(trim.c.duplicateCurve())
    if(!c.transform(uvMirror)||!c.reverse())throw Error('No es pot reflectir la retallada.')
    return {...trim,e:edge(trim.e),rev:!trim.rev,c}
  })
  return {...loop,trims}
}

function mirrorPrismCavities(m,g,raw,index,hits,start,end,copy,t){
  const k=m.subdKernel,tol=m.settings.modelAbsoluteTolerance
  const nativeFaces=t(raw.faces)
  const {faces}=readTopology(m,g,t),mouth=faces[index]
  const unsupported=()=>Error('Cal un sòlid extrudit recte amb forats perpendiculars de secció constant.')
  const {origin,u,v,n,axisNormal,reflect,mirror,uvMirror}=planarReflection(m,mouth.s,start,end)
  const outer=mouth.loops.findIndex(loop=>loop.type.value===k.BrepLoopType.Outer.value)
  if(outer<0 || mouth.loops.some((loop,i)=>i!==outer && loop.type.value!==k.BrepLoopType.Inner.value))
    throw unsupported()
  const inner=loop=>loop.type.value===k.BrepLoopType.Inner.value
  const loopEdges=loop=>new Set(loop.trims.map(trim=>trim.e).filter(Boolean))
  const faceEdges=new Map(faces.map(face=>[face,new Set(face.loops.flatMap(loop=>[...loopEdges(loop)]))]))
  const ribs=face=>faceEdges.get(face)
  const shared=(a,b)=>[...a].some(e=>b.has(e))
  const walls=(loop,skip)=>{
    const boundary=loopEdges(loop)
    return faces.filter(f=>f!==skip && shared(boundary,ribs(f)))
  }
  const sides=walls(mouth.loops[outer],mouth)
  const heightOf=f=>{
    if(!(f.s instanceof k.PlaneSurface))return NaN
    if(Math.abs(V.dot(n,unit(xyz(f.s.normalAt(0,0)))))<1-1e-10)return NaN
    return V.dot(n,V.sub(xyz(f.s.pointAt(0,0)),origin))
  }
  function span(f,from,to){
    return spansCaps(t(nativeFaces.get(faces.indexOf(f))),V.add(origin,V.mul(n,from)),n,to-from,tol,t)
  }
  const limit=faces.find(f=>f!==mouth && Math.abs(heightOf(f))>tol &&
    sides.every(wall=>shared(ribs(f),ribs(wall)) && span(wall,0,heightOf(f))))
  if(!sides.length || !limit)throw unsupported()
  const height=heightOf(limit),accounted=new Set([mouth,limit,...sides])
  const limitOuter=limit.loops.findIndex(loop=>loop.type.value===k.BrepLoopType.Outer.value)
  if(limitOuter<0 || limit.loops.some((loop,i)=>i!==limitOuter&&!inner(loop)))throw unsupported()
  const ends=[{face:mouth,outer,level:0,uvMirror},{face:limit,outer:limitOuter,level:height,
    uvMirror:planarReflection(m,limit.s,start,end).uvMirror}]
  const cavities=new Set(),openingByLoop=new Map()
  for(const [index,cap] of ends.entries()){
    const opposite=ends[1-index]
    for(const loop of cap.face.loops.filter(inner)){
      if(openingByLoop.has(loop))continue
      const side=walls(loop,cap.face)
      if(!side.length || side.some(wall=>accounted.has(wall)))throw unsupported()
      const exit=opposite.face.loops.filter(inner).find(endLoop=>!openingByLoop.has(endLoop) &&
        side.every(wall=>shared(loopEdges(endLoop),ribs(wall)) && span(wall,cap.level,opposite.level)))
      const floor=exit?null:faces.find(f=>f.loops.length===1 && !accounted.has(f) &&
        heightOf(f)/height>tol/Math.abs(height) && heightOf(f)/height<1-tol/Math.abs(height) &&
        side.every(wall=>shared(ribs(f),ribs(wall)) && span(wall,cap.level,heightOf(f))))
      if(!exit && !floor)throw unsupported()
      const openings=[{cap,loop}]
      if(exit)openings.push({cap:opposite,loop:exit})
      const group=floor?[floor,...side]:side
      const boundaries=new Set(openings.flatMap(entry=>[...loopEdges(entry.loop)]))
      if(group.some(f=>[...ribs(f)].some(e=>!boundaries.has(e) &&
        faces.some(other=>!group.includes(other)&&ribs(other).has(e)))))throw unsupported()
      group.forEach(f=>accounted.add(f))
      const last=floor?heightOf(floor):opposite.level
      const cavity={group,openings,low:Math.min(cap.level,last),high:Math.max(cap.level,last)}
      openings.forEach(entry=>openingByLoop.set(entry.loop,cavity))
      cavities.add(cavity)
    }
  }
  if(accounted.size!==faces.length)throw unsupported()
  function capCurves(face){
    const loops=t(t(nativeFaces.get(faces.indexOf(face))).loops)
    return face.loops.map((_,i)=>toEditorKernel(m,t(t(loops.get(i)).to3dCurve()),t))
  }
  const z=p=>V.dot(n,V.sub(p,origin))
  const picked=Math.abs(z(hits[0].p))<Math.abs(z(hits[0].p)-height)?ends[0]:ends[1]
  if(hits.some(({p})=>Math.abs(z(p)-picked.level)>4*tol))
    throw Error('Selecciona totes les vores en una mateixa tapa.')
  const curves=new Map(ends.map(({face})=>[face,capCurves(face)]))
  const chosen=new Set(Array.from(pickProfiles(curves.get(picked.face),picked.outer,hits,tol),
    i=>openingByLoop.get(picked.face.loops[i])))
  const flatten=t(m.r.Transform.planeToPlane(nativePlane({x:unit(u),y:unit(v),n},origin),nativePlane(planes.Top)))
  const mirror8=t(m.r.Transform.mirror(start,axisNormal))
  // Collapse the axial coordinate only for planar containment checks.
  const project=t(m.r.Transform.identity())
  project.m22=0
  function profile(curve,mirrored){
    const c=t(curve.duplicate())
    if((mirrored&&!c.transform(mirror8))||!c.transform(flatten)||!c.transform(project))throw unsupported()
    return shape(c)
  }
  const outline=profile(curves.get(mouth)[outer],false)
  function cavityProfile(cavity,mirrored){
    const {cap,loop}=cavity.openings[0]
    return {...cavity,profile:profile(curves.get(cap.face)[cap.face.loops.indexOf(loop)],mirrored)}
  }
  const occupied=Array.from(cavities).filter(c=>copy||!chosen.has(c)).map(c=>cavityProfile(c,false))
  const context={kernel:m.r,model:{r:m.r,tolerance:tol}}
  for(const cavity of chosen){
    const candidate=cavityProfile(cavity,true)
    if(curveRelation([outline,candidate.profile],context)[0]!==2 ||
      occupied.some(other=>candidate.low<=other.high+tol && other.low<=candidate.high+tol &&
        curveRelation([other.profile,candidate.profile],context)[0]!==0))
      throw Error('El forat reflectit surt de la cara o se superposa amb un altre forat.')
    occupied.push(candidate)
  }

  const additional=[], replaced=new Set()
  for(const {group,openings} of chosen){
    const edge=reflectionEdges(reflect,mirror,t)
    for(const {cap,loop} of openings){
      cap.face.loops.push(reflectMouth(loop,cap.uvMirror,edge,t))
      if(!copy)replaced.add(loop)
    }
    for(const f of group){
      const s=t(f.s.duplicate())
      if(!s.transform(mirror))throw unsupported()
      const U=f.s.domain(0),Vd=f.s.domain(1)
      for(const a of [.17,.53,.86])for(const b of [.19,.67]){
        const u=U.T0+a*(U.T1-U.T0),v=Vd.T0+b*(Vd.T1-Vd.T0)
        if(V.dist(xyz(s.pointAt(u,v)),reflect(xyz(f.s.pointAt(u,v))))>tol)throw unsupported()
      }
      additional.push({s,rev:!f.rev,loops:f.loops.map(loop=>({
        ...loop,trims:loop.trims.map(tr=>({...tr,e:edge(tr.e)}))
      }))})
      if(!copy)replaced.add(f)
    }
  }
  mouth.loops=mouth.loops.filter(l=>!replaced.has(l))
  limit.loops=limit.loops.filter(l=>!replaced.has(l))
  const result=writeTopology(m,faces.filter(f=>!replaced.has(f)).concat(additional),t,tol)
  if(!result.isSolid)throw Error('El resultat ha de conservar el sòlid tancat.')
  return result
}
const shape=curve=>({kind:'shape',op:'Native',args:[curve.encode()]})

function pickProfiles(curves,outer,hits,tol){
  const chosen=new Set()
  for(const hit of hits){
    let index=-1,best=Infinity
    curves.forEach((c,i)=>{
      if(i===outer)return
      const distance=closestCurveLocation(c,hit.p)[2]
      if(distance<best){index=i;best=distance}
    })
    if(best>4*tol)throw Error('Tria la vora d’un forat de la cara plana.')
    chosen.add(index)
  }
  return chosen
}
function verifyReflectedProfiles(m,tol,profiles,outer,chosen,copy,reflected){
  const original=profiles.map(shape),occupied=original.filter((_,i)=>i!==outer&&(copy||!chosen.has(i)))
  const context={kernel:m.r,model:{r:m.r,tolerance:tol}}
  for(const candidate of reflected){
    if(curveRelation([original[outer],candidate],context)[0]!==2||
       occupied.some(other=>curveRelation([other,candidate],context)[0]!==0))
      throw Error('El forat reflectit surt de la cara o se superposa amb un altre contorn.')
    occupied.push(candidate)
  }
}

export function mirrorExtrusionHoles(m,source,hits,start,end,copy,t){
  if(!source.isSolid || source.profileCount<2)
    throw Error('Cal una extrusió recta i tancada amb forats passants.')
  const r=m.r, tol=m.settings.modelAbsoluteTolerance
  const origin=source.pathStart, endPoint=source.pathEnd
  const normal=unit(V.sub(endPoint,origin))
  const caps=[0,1].map(i=>{
    const a=t(source.getProfileTransformation(i))
    const u=[a.m00,a.m10,a.m20], v=[a.m01,a.m11,a.m21]
    return {i,origin:[a.m03,a.m13,a.m23],u,v,n:unit(V.cross(u,v))}
  })
  const y=unit(V.sub(caps[0].v,V.mul(normal,V.dot(caps[0].v,normal))))
  const x=unit(V.cross(y,normal))
  const distance=(cap,p)=>Math.abs(V.dot(cap.n,V.sub(p,cap.origin)))
  const cap=distance(caps[0],hits[0].p)<distance(caps[1],hits[0].p)?caps[0]:caps[1]
  if(hits.some(({p})=>distance(cap,p)>4*tol))
    throw Error('Selecciona totes les vores en una mateixa tapa.')

  const curves=Array.from({length:source.profileCount},(_,i)=>t(source.profile3d(i,cap.i)))
  const chosen=pickProfiles(curves,0,hits,tol)
  // Project the symmetry axis onto the picked cap. Transform the reflected
  // borders back along the extrusion direction to the XY profile plane.
  const axis=V.sub(end,start)
  const mirrorNormal=unit(V.cross(cap.n,axis))
  const mirror=t(r.Transform.mirror(start,mirrorNormal))
  const flatten=t(r.Transform.planeToPlane(nativePlane({x,y,n:normal},origin),nativePlane(planes.Top)))
  const project=t(r.Transform.identity())
  project.m22=0
  function profile(curve){
    if(!curve.transform(flatten) || !curve.transform(project))
      throw Error('No es pot projectar el perfil de l’extrusió.')
    return curve
  }
  const reflected=[...chosen].map(i=>{
    const curve=t(curves[i].duplicate())
    if(!curve.transform(mirror) || !curve.reverse())throw Error('No es pot reflectir el perfil.')
    return profile(curve)
  })
  const profiles=curves.map(profile)
  verifyReflectedProfiles(m,tol,profiles,0,chosen,copy,reflected.map(shape))
  const extrusion=t(new r.Extrusion())
  if(!extrusion.setPathAndUp(origin,endPoint,y) || !extrusion.setOuterProfile(profiles[0],true))
    throw Error('No es pot reconstruir l’extrusió.')
  const holes=profiles.slice(1).filter((_,i)=>copy||!chosen.has(i+1)).concat(reflected)
  for(const hole of holes)if(!extrusion.addInnerProfile(hole))
    throw Error('No es pot afegir el perfil del forat.')
  if(source.isMiteredAtStart)extrusion.miterPlaneNormalAtStart=source.miterPlaneNormalAtStart
  if(source.isMiteredAtEnd)extrusion.miterPlaneNormalAtEnd=source.miterPlaneNormalAtEnd
  if(!extrusion.isValid || !extrusion.isSolid)throw Error('L’extrusió reflectida no tanca el sòlid.')
  for(const [key,value] of source.getUserStrings())extrusion.setUserString(key,value)
  return extrusion
}
