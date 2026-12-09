import { V } from './math.js'
import { asBoundary } from './cad-intersections.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
import { getGoldSolidKernel } from './gold-solid-kernel.js'
import { openCascadeBridge, withCascadeHandles } from './gold-occ-input.js'
import { exportBody } from './gold-occ-output.js'
const xyz=p=>[p.X,p.Y,p.Z]

function cylindricalShell(m,topology,tol,t) {
  const {r,subdKernel:k}=m, faces=t(topology.faces)
  if(faces.count!==4)return null
  const walls=[], caps=[]
  for(const f of faces) {
    t(f)
    if(f.isClosed(0) || f.isClosed(1)) {
      const [yes,c]=f.tryGetFiniteCylinder(tol*.05)
      if(!yes || !k.Cylinder.isFinite(c) || t(f.loops).count!==1)return null
      walls.push({radius:c.Radius,n:xyz(k.Cylinder.axis(c)),x:xyz(c.BasePlane.XAxis),
        origin:xyz(k.Circle.center(k.Cylinder.circleAt(c,c.Height1)))})
    } else {
      const [yes,p]=f.tryGetPlane(tol*.05)
      const loops=t(f.loops)
      if(!yes || loops.count!==2)return null
      const rings=[]
      for(const loop of loops) {
        const trims=t(t(loop).trims)
        if(trims.count!==1)return null
        const edge=t(t(trims.get(0)).edge)
        if(!edge)return null
        const [circular,circle]=edge.tryGetCircle(tol*.05)
        if(!circular)return null
        rings.push({radius:circle.Radius,center:xyz(k.Circle.center(circle))})
      }
      caps.push({origin:xyz(p.Origin),n:xyz(p.ZAxis),rings:rings.sort((a,b)=>b.radius-a.radius)})
    }
  }
  if(walls.length!==2 || caps.length!==2)return null
  const [outside,inside]=walls.sort((a,b)=>b.radius-a.radius), {n,x,origin}=outside
  if(inside.radius<=tol || outside.radius<=inside.radius+tol ||
     Math.hypot(...V.cross(n,inside.n))>1e-8 ||
     Math.hypot(...V.cross(n,V.sub(inside.origin,origin)))>tol ||
     caps.some(cap=>Math.hypot(...V.cross(n,cap.n))>1e-8 ||
       cap.rings.some((ring,i)=>Math.abs(ring.radius-walls[i].radius)>tol*.05 ||
         Math.hypot(...V.cross(n,V.sub(ring.center,origin)))>tol*.05)))return null
  const [low,high]=caps.map(cap=>V.dot(V.sub(cap.origin,origin),n)).sort((a,b)=>a-b)
  if(high-low<=tol)return null
  function solid(radius,from,to) {
    const base=V.add(origin,V.mul(n,from)),circle=t(new r.Circle(base,radius))
    circle.plane={origin:base,xAxis:x,yAxis:V.cross(n,x),zAxis:n}
    return t(t(new r.Cylinder(circle,to-from)).toBrep(true,true))
  }
  return [solid(outside.radius,low,high),solid(inside.radius,low-4*tol,high+4*tol)]
}

// Intersect a closed NURBS boundary with a plane or two parallel caps.
export function brepSlabSlice(m,g,w,lo,hi,t) {
  const o=getGoldSolidKernel(), {r,subdKernel:k}=m
  if (!o || !k) return null
  const brep=asBoundary(m,g,t)
  if (!brep?.isSolid || !brep.isValid) return null
  const box=t(brep.getBoundingBox())
  const center=V.mul(V.add(box.min,box.max),.5)
  const half=V.mul(V.sub(box.max,box.min),.5)
  const radius=half.reduce((sum,size,i)=>sum+size*Math.abs(w.normal[i]),0)
  const offset=V.dot(V.sub(center,w.origin),w.normal)
  const tol=Math.min(.001,m.settings.modelAbsoluteTolerance)
  if (lo>offset+radius+tol || hi<offset-radius-tol) return []
  const planar=lo===hi
  if (!planar && lo<=offset-radius && hi>=offset+radius) return [brep]
  // The widget position in its own plane must not limit the cutting tool.
  const mid=V.add(center,V.mul(w.normal,-offset))
  const reach=2*Math.hypot(...half)+tol
  return withCascadeHandles(keep=>{
    const api=openCascadeBridge(o,keep)
    const topology=toNewKernel(m,brep,t)
    let source
    try { source=api.importBody(r,k,topology,tol*.5,true).shape }
    catch {
      const tube=cylindricalShell(m,topology,tol,t)
      if(!tube)source=api.importBody(r,k,topology,tol,true).shape
      else {
        const [outside,bore]=tube.map(solid=>api.importBody(r,k,toNewKernel(m,solid,t),tol*.5).shape)
        const subtract=keep(new o.BRepAlgoAPI_Cut(outside,bore))
        subtract.Build()
        if(!subtract.IsDone())throw Error('No s’ha pogut conservar el forat del cilindre.')
        source=keep(subtract.Shape())
      }
    }
    let tool
    if (planar) {
      const point=V.add(mid,V.mul(w.normal,lo))
      const plane=new k.Plane(new k.Point3d(...point),new k.Vector3d(...w.x),new k.Vector3d(...w.y))
      const range=new k.Interval(-reach,reach)
      tool=keep(k.Brep.createFromSurface(keep(new k.PlaneSurface(plane,range,range))))
    } else {
      const block=t(r.Brep.createFromBoundingBox(t(new r.BoundingBox([-reach,-reach,lo],[reach,reach,hi]))))
      const frame={origin:mid,xAxis:w.x,yAxis:w.y,zAxis:w.normal}
      if (!block.transform(t(r.Transform.planeToPlane(r.Plane.worldXY(),frame))))
        throw Error('No s’ha pogut situar el volum del tall.')
      tool=toNewKernel(m,block,t)
    }
    const clip=api.importBody(r,k,tool,tol*.5).shape
    const op=keep(new o.BRepAlgoAPI_Common(source,clip))
    op.Build()
    if (!op.IsDone()) throw Error('No s’ha pogut intersecar el sòlid amb el tall.')
    const types=o.TopAbs_ShapeEnum, result=keep(op.Shape())
    return api.explore(result,planar ? types.TopAbs_FACE : types.TopAbs_SOLID).map(shape=>{
      if (!keep(new o.BRepCheck_Analyzer(shape,true)).IsValid())
        throw Error('El tall de la polisuperfície no és vàlid.')
      return toEditorKernel(m,keep(exportBody(o,api,shape,r,k,tol,keep,tol)),t)
    })
  })
}
