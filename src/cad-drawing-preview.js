import { Model, owned } from './model.js'
import { sampleCurve } from './display.js'
import { primitiveCommands, createPrimitive } from './cad-primitives.js'
import { conicCommands, executeConic, previewHelix } from './cad-conics.js'
import { meshPrimitiveCommands, createMeshPrimitive } from './cad-mesh-primitives.js'
import { executeCurveEdit } from './cad-curve-edit.js'
import { executeSubD } from './cad-subd.js'
import { rectangle, V } from './math.js'

// The pointer and the final click must interpret numeric steps identically.
export function drawingNumberAt(spec, point, base, axes) {
  const d = V.sub(point, base)
  if (spec.measure === 'factor') throw Error('Introdueix el factor a la línia d’ordres.')
  if (spec.measure === 'height') {
    const z=V.dot(d,axes.n), y=V.dot(d,axes.y), x=V.dot(d,axes.x)
    return Math.abs(z)>1e-6 ? z : Math.abs(y)>=Math.abs(x) ? y : x
  }
  if (spec.measure === 'angle') return Math.atan2(V.dot(d,axes.y),V.dot(d,axes.x))*180/Math.PI
  return Math.hypot(...d)
}
const core=new Set(['Line','Arc','Sphere','Cylinder','Box','Curve'])
const simple=new Set(['Line','Circle','Rectangle','RectangleCenter','RectangleThreePoint',
  'Ellipse','EllipseDiameter','EllipseFoci','EllipseCorner','SquareInscribed','SquareCircumscribed','SquareByEdge',
  'Polygon','PolygonAround','PolygonEdge'])
const round=(o,rad,axes)=>Array.from({length:65},(_,i)=>{
  const t=i*Math.PI/32
  return V.add(o,V.add(V.mul(axes.x,rad*Math.cos(t)),V.mul(axes.y,rad*Math.sin(t))))
})
function surfacePaths(g) {
  const u=g.domain(0),v=g.domain(1), paths=[]
  for(const f of [0,.25,.5,.75,1]){
    paths.push(Array.from({length:33},(_,i)=>g.pointAt(u[0]+(u[1]-u[0])*i/32,v[0]+(v[1]-v[0])*f)))
    paths.push(Array.from({length:33},(_,i)=>g.pointAt(u[0]+(u[1]-u[0])*f,v[0]+(v[1]-v[0])*i/32)))
  }
  return paths
}
function wire(g,r){
  if(g instanceof r.Curve) return [sampleCurve(g)]
  if(g instanceof r.Extrusion) return owned(t=>wire(t(g.toBrep(true)),r))
  if(g instanceof r.Brep) return owned(t=>{
    const es=t(g.edges()), fs=t(g.faces()), paths=[]
    for(let i=0;i<es.count;i++) paths.push(...owned(k=>wire(k(es.get(i)),r)))
    for(let i=0;i<fs.count;i++) paths.push(...owned(k=>{
      const f=k(fs.get(i));return f.isPlanar(1e-8)?[]:surfacePaths(f)
    }))
    return paths
  })
  if(g instanceof r.Surface) return surfacePaths(g)
  if(r.SubD && g instanceof r.SubD) return owned(t=>wire(t(r.Mesh.createFromSubDControlNet(g,false)),r))
  if(g instanceof r.Mesh) return owned(t=>{
    const vs=t(g.vertices()), fs=t(g.faces()), paths=[]
    // Only the preview is coarsened. The actual command retains requested subdivisions.
    for(let i=0;i<fs.count;i++){
      const ids=fs.get(i), p=ids.map(j=>vs.get(j));paths.push([...p,p[0]])
    }
    return paths
  })
  return []
}
const limitedMeshOptions=opts=>Object.fromEntries(Object.entries(opts??{}).map(([k,v])=>[
  k,typeof v==='number'?Math.min(v,k==='aroundfaces'?24:12):v
]))

// Generate an isolated geometric candidate using the same factories as Finish.
// Nothing is added to the open file, selection, history or undo stack.
export function exactDrawingPreview(model,c,point,axes,base){
  const cmd=c.cmd, spec=c.cfg?.[2]?.[c.args.length] ?? (['Curve','InterpCrv'].includes(cmd)&&c.args.length>=2?{type:'point'}:null)
  if(!model.r || !spec || simple.has(cmd) || !['point','number','pointOrNumber'].includes(spec.type)) return null
  const conic=Object.hasOwn(conicCommands,cmd), primitive=Object.hasOwn(primitiveCommands,cmd)||cmd==='Box'
  const mesh=Object.hasOwn(meshPrimitiveCommands,cmd), subd=cmd==='SubDBox'
  const curveEdit=['InterpCrv','InterpolatedLine'].includes(cmd)
  if(!conic&&!primitive&&!mesh&&!subd&&!curveEdit&&!core.has(cmd))return null
  if (spec.type==='number' && spec.measure==='factor') return null
  const value=spec.type==='number'?drawingNumberAt(spec,point,base??[0,0,0],axes):point
  const args=[...c.args,value], rest=c.cfg?.[2]?.slice(args.length)??[]
  // Preview unbounded construction profiles before the remaining dimensions are known.
  if(rest.some(s=>!s.optional)){
    if(args.length===2 && ['Cylinder','Cone','TruncatedCone','Tube','Torus','MeshCylinder','MeshCone','MeshTruncatedCone','MeshTorus'].includes(cmd))
      return [round(args[0],value,axes)]
    if(args.length===3&&cmd==='Tube')return [round(args[0],args[1],axes),round(args[0],args[2],axes)]
    if(args.length===2&&['Box','BoxCenter','MeshBox','MeshPlane','Plane'].includes(cmd)){
      const [a,b]=args
      return [rectangle(cmd==='BoxCenter'?V.sub(a,V.sub(b,a)):a,b,axes)]
    }
    if(args.length===2&&['BoxThreePoint','PlaneThreePoint','PlaneVertical'].includes(cmd))return [[args[0],point]]
    if(args.length===3&&['BoxThreePoint','Ellipsoid','EllipsoidFoci','EllipsoidDiameter','MeshEllipsoid'].includes(cmd)){
      return null // Handled below by the lightweight planar guide.
    }
    if(args.length===2&&cmd.startsWith('RectangleRounded'))return [rectangle(args[0],args[1],axes)]
    if(args.length===3&&['TruncatedCone','MeshTruncatedCone'].includes(cmd)){
      const [a,r,h]=args
      return [round(a,r,axes),...[axes.x,axes.y,V.mul(axes.x,-1),V.mul(axes.y,-1)].map(d=>[
        V.add(a,V.mul(d,r)),V.add(a,V.mul(axes.n,h))])]
    }
    return null
  }
  if(cmd==='Helix'||cmd==='HelixVertical')return [previewHelix(args,axes,cmd==='HelixVertical',c.advancedOptions)]
  const scratch=new Model(model.r)
  try {
    scratch.settings.modelAbsoluteTolerance=model.settings.modelAbsoluteTolerance
    // Conics may read a reference curve from the document; never write to it.
    const read=scratch.withObject.bind(scratch)
    scratch.withObject=(id,fn)=>c.args.includes(id)?model.withObject(id,fn):read(id,fn)
    const ids=conic?executeConic(scratch,cmd,[],args,axes,c.advancedOptions??{}):
      mesh?createMeshPrimitive(scratch,cmd,args,axes,limitedMeshOptions(c.meshOptions)):
      subd?executeSubD(scratch,cmd,[],args,axes,c.subdFaces):
      curveEdit?executeCurveEdit(scratch,cmd,[],args,axes,c.curveOptions??{}):
      primitive?[createPrimitive(scratch,cmd,args,axes,c.sides)]:[scratch.make(cmd,args,axes)]
    const paths=ids.flatMap(id=>scratch.withObject(id,g=>wire(g,model.r)))
    return paths.length?paths:null
  }finally{scratch.dispose()}
}
