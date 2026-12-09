import { meshData, meshShape } from './gh2-mesh-data.js'
import { goldMeshValue } from './graph-gold-mesh.js'
import { gh2Manifold } from './gh2-kernel17.js'

// Splitting meshes retains only triangles descended from the source surface.
// Faces introduced to close a Boolean volume belong to the cutter.
export function splitGoldMesh([value,cutters],p) {
  if(value==null)return [[]]
  cutters=(cutters||[]).filter(v=>v!=null)
  if(!cutters.length)return [[value]]
  const lib=p.model?.manifold || gh2Manifold(), objects=[]
  const keep=o=>{objects.push(o);return o}
  const convert=g=>{
    const {vertices,faces}=meshData(goldMeshValue(g,p,false),p),tri=[]
    for(const [a,b,c,d] of faces){tri.push(a,b,c);if(d!=null&&d!==c)tri.push(a,c,d)}
    const m=new lib.Mesh({numProp:3,vertProperties:new Float32Array(vertices.flat()),triVerts:new Uint32Array(tri)})
    m.merge()
    const solid=keep(new lib.Manifold(m))
    if(solid.status()!=='NoError')throw Error('El tall no planar necessita una malla orientada i tancada.')
    return keep(solid.asOriginal())
  }
  try {
    const target=convert(value), id=target.originalID()
    let fragments=[target]
    for(const tool of cutters){
      const cutter=convert(tool)
      fragments=fragments.flatMap(part=>part.split(cutter).map(keep).filter(v=>!v.isEmpty()))
    }
    const answer=[]
    for(const volume of fragments)for(const piece of volume.decompose().map(keep)){
      const mesh=piece.getMesh(),vertices=[],faces=[],byPosition=new Map()
      for(let i=0;i<mesh.runOriginalID.length;i++)if(mesh.runOriginalID[i]===id){
        for(let j=mesh.runIndex[i];j<mesh.runIndex[i+1];j+=3) {
          const f=[]
          for(const vi of mesh.triVerts.slice(j,j+3)){
            const at=vi*mesh.numProp,coord=Array.from(mesh.vertProperties.slice(at,at+3)),key=coord.join(',')
            if(!byPosition.has(key)){byPosition.set(key,vertices.length);vertices.push(coord)}
            f.push(byPosition.get(key))
          }
          if(new Set(f).size===3)faces.push(f)
        }
      }
      if(faces.length)answer.push(meshShape({vertices,faces}))
    }
    return [answer]
  } finally {for(const o of objects.reverse())o.delete()}
}
