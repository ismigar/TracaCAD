import { geometryData } from './display.js'
import { meshObject } from './mesh-files.js'

export const meshFromBrepCommands = {
  MeshFromBrep: ['Crea una malla aproximada d’una superfície', 'Malles', [], 1],
}

// Use the editor's existing tessellation, but never include a partially
// rendered face set. No source geometry is replaced or modified.
export function executeMeshFromBrep(model, cmd, ids) {
  const { r } = model
  return ids.map(id => model.withObject(id, (g, a, own) => {
    if (!(g instanceof r.Surface || g instanceof r.Brep || g instanceof r.Extrusion))
      throw Error('Selecciona superfícies, polisuperfícies o extrusions.')
    const { meshes, partial } = geometryData(model, g)
    if (partial || !meshes.length) throw Error('No es pot mallar tota la superfície amb el nucli actual.')
    const vertices=[], triangles=[], byPoint=new Map()
    for (const {position, index} of meshes) {
      if (!position.length || position.length%3 || !index.length || index.length%3 ||
          position.length>900000 || index.length>1800000 ||
          vertices.length+position.length/3>300000 || triangles.length+index.length/3>600000)
        throw Error('La malla supera el límit de triangulació o no és vàlida.')
      const indices=[]
      for(let i=0;i<position.length;i+=3){
        const point=[position[i],position[i+1],position[i+2]].map(Math.fround)
        if(!point.every(Number.isFinite)) throw Error('La malla conté coordenades no vàlides.')
        const key=point.join(',')
        if(!byPoint.has(key)) {byPoint.set(key,vertices.length);vertices.push(point)}
        indices.push(byPoint.get(key))
      }
      for(let i=0;i<index.length;i+=3){
        const face=[indices[index[i]],indices[index[i+1]],indices[index[i+2]]]
        if(face.some(x=>x===undefined)) throw Error('La malla conté un índex no vàlid.')
        // A collapsed pole needs only the neighbouring non-degenerate triangles.
        if(new Set(face).size===3)triangles.push(face)
      }
    }
    if(!triangles.length) throw Error('La superfície no ha produït cap triangle vàlid.')
    const attr=own(new r.ObjectAttributes())
    attr.layerIndex=a.layerIndex
    attr.name=a.name ? a.name+' · Malla' : 'Malla'
    return meshObject(model,{vertices,triangles},attr)
  }))
}
