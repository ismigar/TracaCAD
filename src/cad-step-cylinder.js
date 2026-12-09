import { V } from './math.js'

const tau=2*Math.PI
const xyz=p=>[p.X(),p.Y(),p.Z()]
const close=(a,b,tol)=>Math.abs(a-b)<=tol
const circular='GeomAbs_Circle', line='GeomAbs_Line'

/** One full finite cylindrical face, two plane disks and a single seam.
 * Return null before changing anything if any topology is different. */
export function exactStepCylinder(o,api,r,solid,faces,keep,own) {
  const T=o.TopAbs_ShapeEnum
  if (faces.length!==3 || api.explore(solid,T.TopAbs_SHELL).length!==1) return null
  const info=faces.map(raw=>{
    const f=api.cast(raw,'Face'), surface=keep(new o.BRepAdaptor_Surface(f,true))
    return {f,surface,type:surface.GetType()}
  })
  const walls=info.filter(f=>f.type==='GeomAbs_Cylinder'), caps=info.filter(f=>f.type==='GeomAbs_Plane')
  if(walls.length!==1||caps.length!==2)return null
  const {f:wall,surface}=walls[0]
  const [u0,u1,v0,v1]=[surface.FirstUParameter(),surface.LastUParameter(),
    surface.FirstVParameter(),surface.LastVParameter()]
  if(![u0,u1,v0,v1].every(Number.isFinite)||!close(u1-u0,tau,1e-10)||!(v1>v0))return null
  const cylinder=keep(surface.Cylinder()), radius=cylinder.Radius(), height=v1-v0
  if(!Number.isFinite(radius)||radius<=1e-7||height<=1e-7)return null
  const origin=xyz(keep(cylinder.Location())), axis=xyz(keep(keep(cylinder.Axis()).Direction()))
  const bottom=V.add(origin,V.mul(axis,v0)), top=V.add(origin,V.mul(axis,v1))
  const tol=1e-7+1e-10*Math.max(radius,height)
  const wires=face=>{
    const all=api.explore(face,T.TopAbs_WIRE)
    return all.length===1 ? api.explore(all[0],T.TopAbs_EDGE).map(e=>api.cast(e,'Edge')) : []
  }
  const wallEdges=wires(wall)
  if(wallEdges.length!==4)return null
  const circles=[], seams=[]
  const classifyCircle=(curve,edge)=>{
    const circle=keep(curve.Circle()), center=xyz(keep(circle.Location())),
      normal=xyz(keep(keep(circle.Axis()).Direction()))
    if(!close(curve.LastParameter()-curve.FirstParameter(),tau,1e-10)||
       !close(circle.Radius(),radius,tol)||!close(Math.abs(V.dot(normal,axis)),1,1e-10))return null
    if(V.dist(center,bottom)<=tol)return {edge,side:0}
    if(V.dist(center,top)<=tol)return {edge,side:1}
    return null
  }
  for(const edge of wallEdges){
    const c=keep(new o.BRepAdaptor_Curve(edge)), type=c.GetType()
    if(type===circular) {
      const row=classifyCircle(c,edge)
      if(!row)return null
      circles.push(row)
    } else if(type===line && o.BRep_Tool.IsClosed(edge,wall)) seams.push(edge)
    else return null
  }
  if(seams.length!==2||!seams[0].IsSame(seams[1])||
     circles.length!==2||circles[0].side===circles[1].side)return null
  const covered=new Set()
  for(const {f} of caps) {
    const edges=wires(f)
    if(edges.length!==1)return null
    const c=keep(new o.BRepAdaptor_Curve(edges[0]))
    const row=c.GetType()===circular&&classifyCircle(c,edges[0])
    if(!row||covered.has(row.side)||!circles.some(e=>e.side===row.side&&e.edge.IsSame(row.edge)))return null
    covered.add(row.side)
  }
  const expected=Math.PI*radius*radius*height, props=keep(new o.GProp_GProps())
  o.BRepGProp.VolumeProperties(solid,props,true,false,false)
  if(!Number.isFinite(expected)||!close(props.Mass(),expected,1e-8*expected+1e-12))return null
  // Rebuild the same analytic primitive from the proven radius, height
  // and axis. The first U parameter locates the original seam.
  const firstSeam=xyz(keep(surface.Value(u0,v0))), lastSeam=xyz(keep(surface.Value(u0,v1)))
  const seam=keep(new o.BRepAdaptor_Curve(seams[0])),
    seamStart=xyz(keep(seam.Value(seam.FirstParameter()))),
    seamEnd=xyz(keep(seam.Value(seam.LastParameter())))
  if(!((V.dist(firstSeam,seamStart)<=tol&&V.dist(lastSeam,seamEnd)<=tol) ||
       (V.dist(firstSeam,seamEnd)<=tol&&V.dist(lastSeam,seamStart)<=tol)))return null
  const radial=V.sub(firstSeam,bottom), x=V.unit(radial)
  if(!close(Math.hypot(...radial),radius,tol)||!close(V.dot(x,axis),0,1e-10))return null
  const circle=own(new r.Circle(bottom,radius))
  circle.plane={origin:bottom,xAxis:x,yAxis:V.cross(axis,x),zAxis:axis}
  const out=own(own(new r.Cylinder(circle,height)).toBrep(true,true))
  if(!out?.isValid||!out.isSolid||!out.isManifold||own(out.faces()).count!==3)return null
  return out
}
