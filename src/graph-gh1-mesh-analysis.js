import { withNative } from './graph-curves.js'
import { fromNative, geometricMeshNormals, lineValue, pointValue, polylineValue, topology, vectorValue } from './gh2-mesh-data.js'
import { owned } from './model.js'

function withMesh(shape,params,fn){
  return withNative(shape,params,(mesh,r)=>{
    if (!(mesh instanceof r.Mesh)) throw Error('Cal una malla.')
    return fn(mesh,r)
  })
}
function meshEdges(mesh) {
  const data = fromNative(mesh)
  // The topology kernel indexes single-precision locations, while GH emits
  // endpoints from the double-precision mesh vertices.
  const key = p => p.map(Math.fround).join(',')
  const topo = topology({ ...data, vertices: data.vertices.map(p => p.map(Math.fround)) })
  const vertexIds = new Map(topo.locations.map((point, i) => [key(point), i]))
  const incidence = new Map(topo.edges.map(edge => [edge.a + ',' + edge.b, edge]))
  return owned(keep => {
    const edges = keep(mesh.topologyEdges())
    const result = [[], [], []]
    for (let i = 0; i < edges.count; i++) {
      const line = edges.edgeLine(i)
      try {
        const x = vertexIds.get(key(line.from)), y = vertexIds.get(key(line.to))
        const edge = incidence.get(Math.min(x, y) + ',' + Math.max(x, y))
        if (!edge) throw Error('Aresta de topologia sense cares identificables.')
        const [a, b] = edge.pairs[0].map(index => data.vertices[index])
        result[Math.min(3, edge.faces.length) - 1].push(x < y ? lineValue(a, b) : lineValue(b, a))
      } finally { line.delete() }
    }
    return result
  })
}
export function registerGH1MeshAnalysis(def) {
  def('ghMeshFaceBoundariesLegacy','Contorns de les cares','Malles',['Malla'],['Contorns'],[],
    ([shape],p)=>withMesh(shape,p,mesh=>{
      const {vertices,faces}=fromNative(mesh)
      return [faces.map(face=>polylineValue([...face,face[0]].map(i=>vertices[i])))]
    }),{listOutputs:[0]})
  def('ghMeshParts','Descompon una malla','Malles',['Malla'],['Vèrtexs','Cares','Colors','Normals'],[],
    ([shape],p)=>withMesh(shape,p,(mesh,r)=>{
      const data=fromNative(mesh)
      return [data.vertices.map(pointValue),data.faces.map(indices=>({kind:'meshFace',indices})),
        data.colours,geometricMeshNormals(data,r).map(vectorValue)]
    }),{listOutputs:[0,1,2,3]})
  def('ghMeshEdges','Arestes de la malla','Malles',['Malla'],['Lliures','Interiors','No varietat'],[],
    ([shape],p)=>withMesh(shape,p,meshEdges),{listOutputs:[0,1,2]})
}
