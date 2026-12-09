import { getGoldSolidKernel } from './gold-solid-kernel.js'
import { openCascadeBridge, withCascadeHandles } from './gold-occ-input.js'

// The triangulator meshes adjacent trimmed faces on a common edge discretization.
export function trimmedFaceMeshes(model,brep,deflection) {
  const o=getGoldSolidKernel(),k=model.subdKernel
  if(!o || !k)return null
  return withCascadeHandles(keep=>{
    const api=openCascadeBridge(o,keep)
    const native=keep(k.CommonObject.decode(brep.encode()))
    const tol=model.settings?.modelAbsoluteTolerance || .001
    const imported=api.importBody(model.r,k,native,tol)
    const mesh=keep(new o.BRepMesh_IncrementalMesh(imported.shape,deflection,false,.12,false))
    if(!mesh.IsDone())throw Error('No s’han pogut triangular les superfícies retallades.')
    return api.explore(imported.shape,o.TopAbs_ShapeEnum.TopAbs_FACE).map((shape,faceIndex)=>{
      const face=api.cast(shape,'Face'),location=keep(new o.TopLoc_Location())
      const tri=keep(o.BRep_Tool.Triangulation(face,location,0))
      if(!tri || !tri.NbTriangles())throw Error('Una cara retallada ha quedat sense superfície visible.')
      const xf=keep(location.Transformation()), count=tri.NbNodes(),position=[],index=[],uv=[]
      const reversed=face.Orientation()===o.TopAbs_Orientation.TopAbs_REVERSED
      for(let i=1;i<=count;i++){
        const pt=tri.Node(i)
        try {pt.Transform(xf);position.push(pt.X(),pt.Y(),pt.Z())}finally{pt.delete()}
        if(tri.HasUVNodes()){
          const p=tri.UVNode(i)
          try{uv.push(p.X(),p.Y())}finally{p.delete()}
        }
      }
      for(let i=1;i<=tri.NbTriangles();i++){
        const t=tri.Triangle(i)
        try{index.push(t.Value(1)-1,t.Value(reversed?3:2)-1,t.Value(reversed?2:3)-1)}finally{t.delete()}
      }
      if(uv.length){
        let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity
        for(let j=0;j<uv.length;j+=2){u0=Math.min(u0,uv[j]);u1=Math.max(u1,uv[j]);v0=Math.min(v0,uv[j+1]);v1=Math.max(v1,uv[j+1])}
        for(let j=0;j<uv.length;j+=2){uv[j]=(uv[j]-u0)/(u1-u0||1);uv[j+1]=(uv[j+1]-v0)/(v1-v0||1)}
      }
      return {faceIndex,position,index,uv:uv.length?uv:undefined}
    })
  })
}
export function closedFaceMesh(shape) {
  const {vertices,faces}=shape.args[0], edges=new Map()
  for(const face of faces) for(let i=0;i<face.length;i++){
    const a=face[i],b=face[(i+1)%face.length]
    if(a===b)continue
    const key=a<b?a+','+b:b+','+a
    edges.set(key,(edges.get(key)||0)+1)
  }
  return vertices.length>0 && edges.size>0 && [...edges.values()].every(n=>n===2)
}
