import { V } from './math.js'
import { allTrims, joinTopology, readTopology, writeTopology } from './cad-brep-topology.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
import { brepSlabSlice } from './cad-brep-slices.js'

const turn = 2*Math.PI
const xyz = p => [p.X,p.Y,p.Z]

function ringTorus(m, g, t) {
  if (!(g instanceof m.r.Brep) || !g.isSolid || !m.subdKernel || t(g.faces()).count !== 1) return null
  const face = t(t(toNewKernel(m,g,t).faces).get(0))
  const [yes,torus] = face.tryGetTorus(m.settings.modelAbsoluteTolerance * 0.005)
  if (!yes || !(torus.MajorRadius > torus.MinorRadius && torus.MinorRadius > 0) ||
      !face.isClosed(0) || !face.isClosed(1)) return null
  const c = xyz(torus.Plane.Origin), n = V.unit(xyz(torus.Plane.ZAxis))
  const seam = V.sub(xyz(face.pointAt(face.domain(0).T0,face.domain(1).T0)),c)
  const radial = V.sub(seam,V.mul(n,V.dot(seam,n)))
  return {c,n,x:V.unit(radial), major:torus.MajorRadius, minor:torus.MinorRadius,
    seam:Math.atan2(V.dot(seam,n),Math.hypot(...radial)-torus.MajorRadius)}
}

function meridianIntervals(low, high, radius, seam) {
  const within = angle => (angle-seam+turn*2)%turn
  const cuts = [0,turn]
  for (const z of [low,high]) if (Math.abs(z)<radius) {
    const a = Math.asin(z/radius)
    cuts.push(within(a),within(Math.PI-a))
  }
  cuts.sort((a,b)=>a-b)
  return cuts.slice(1).flatMap((b,i)=>{
    const a=cuts[i], mid=radius*Math.sin(seam+(a+b)/2)
    return b-a>1e-10 && low<=mid && mid<=high ? [[a+seam,b+seam]] : []
  })
}

function wall(m, data, [a,b], t) {
  const {c,n,x,major,minor}=data, r=m.r
  const point=angle=>V.add(c,V.add(V.mul(x,major+minor*Math.cos(angle)),V.mul(n,minor*Math.sin(angle))))
  const middle=(a+b)/2
  const arc=t(r.Arc.createFromPoints(point(a),point(middle),point(b)))
  const profile=t(r.ArcCurve.createFromArc(arc)), axis=t(new r.Line(c,V.add(c,n)))
  const surface=t(r.RevSurface.create(profile,axis,0,turn)), brep=t(r.Brep.createFromRevSurface(surface,false,false))
  if (!brep?.isValid) throw Error('No s’ha pogut construir la paret toroidal del tall.')
  const f=t(t(brep.faces()).get(0)), u=f.domain(0), v=f.domain(1)
  const p=f.pointAt((u[0]+u[1])/2,(v[0]+v[1])/2), delta=V.sub(p,c)
  const radial=V.unit(V.sub(delta,V.mul(n,V.dot(delta,n))))
  const outward=V.sub(delta,V.mul(radial,major))
  const dataFace=readTopology(m,brep,t)
  if (V.dot(f.normalAt((u[0]+u[1])/2,(v[0]+v[1])/2),outward)*(f.orientationIsReversed?-1:1)<0)
    dataFace.faces[0].rev=!dataFace.faces[0].rev
  return dataFace
}

function annulus(m, data, height, reverse, outer, inner, t) {
  const {c,n,x,major,minor}=data, k=m.subdKernel
  const y=V.mul(V.cross(n,x),reverse?-1:1)
  const plane=new k.Plane(new k.Point3d(...V.add(c,V.mul(n,height))),new k.Vector3d(...x),new k.Vector3d(...y))
  const range=new k.Interval(-major-minor,major+minor), cap=t(new k.Brep())
  const face=t(t(cap.faces).add(cap.addSurface(t(new k.PlaneSurface(plane,range,range)))))
  const loops=t(cap.loops)
  if (!t(loops.addPlanarFaceLoop(face.faceIndex,k.BrepLoopType.Outer,[outer])) ||
      !t(loops.addPlanarFaceLoop(face.faceIndex,k.BrepLoopType.Inner,[inner])))
    throw Error('No s’ha pogut construir la tapa anular del tall.')
  cap.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
  if (!cap.isValid) throw Error('La tapa anular resultant és invàlida.')
  return toEditorKernel(m,cap,t)
}

function nakedEdges(data) {
  const counts=new Map()
  for (const trim of allTrims(data)) counts.set(trim.e,(counts.get(trim.e)||0)+1)
  return data.es.filter(e=>counts.get(e)===1)
}

function planeSlice(m, torus, height, t) {
  const {c,n,x,major,minor}=torus, r=m.r
  if (Math.abs(height)>=minor) return []
  const width=Math.sqrt(minor*minor-height*height)
  const center=V.add(c,V.mul(n,height))
  const circles=[major+width,major-width].map(radius=>{
    const circle=t(new r.Circle(center,radius))
    circle.plane={origin:center,xAxis:x,yAxis:V.cross(n,x),zAxis:n}
    return toNewKernel(m,t(r.NurbsCurve.createFromCircle(circle)),t)
  })
  return [annulus(m,torus,height,false,...circles,t)]
}

// null means the source is not an unsplit ring torus or the solid kernel is unavailable.
export function torusSlice(m, g, w, lo, hi, t) {
  const data=ringTorus(m,g,t)
  if (!data) return null
  if (Math.hypot(...V.cross(w.normal,data.n))>1e-10) return brepSlabSlice(m,g,w,lo,hi,t)
  const same=V.dot(w.normal,data.n)>0, offset=V.dot(V.sub(w.origin,data.c),data.n)
  const low=Math.max(-data.minor,offset+(same?lo:-hi)), high=Math.min(data.minor,offset+(same?hi:-lo))
  if (lo===hi) return planeSlice(m,data,offset+(same?lo:-lo),t)
  if (low>=high) return []
  if (low===-data.minor && high===data.minor) return [g]
  const parts=meridianIntervals(low,high,data.minor,data.seam).map(span=>wall(m,data,span,t))
  const joined={faces:parts.flatMap(q=>q.faces),es:parts.flatMap(q=>q.es)}
  const tol=m.settings.modelAbsoluteTolerance*0.01
  const height=e=>V.dot(V.sub(e.a.p,data.c),data.n)
  const radius=e=>Math.hypot(...V.sub(V.sub(e.a.p,data.c),V.mul(data.n,height(e))))
  for (const [level,bottom] of [[low,true],[high,false]]) {
    if (Math.abs(level)>=data.minor) continue
    const boundaries=nakedEdges(joined).filter(e=>Math.abs(height(e)-level)<tol).sort((a,b)=>radius(b)-radius(a))
    if (boundaries.length!==2) throw Error('El tall toroidal no té dos contorns circulars per tapa.')
    const cap=readTopology(m,annulus(m,data,level,bottom,boundaries[0].c,boundaries[1].c,t),t)
    const capEdges=nakedEdges(cap).sort((a,b)=>radius(b)-radius(a))
    joined.faces.push(...cap.faces); joined.es.push(...cap.es)
    for (let i=0;i<2;i++) joinTopology(joined,boundaries[i],capEdges[i],tol)
  }
  const seam=nakedEdges(joined)
  if (seam.length===2) joinTopology(joined,seam[0],seam[1],tol)
  else if (seam.length) throw Error('Queden costures obertes al tall toroidal.')
  const solid=writeTopology(m,joined.faces,t,tol)
  if (!solid.isSolid) throw Error('No s’ha pogut tancar el tall toroidal.')
  return [solid]
}
