import { V } from './math.js'
import { SculptStroke } from './sculpt-stroke.js'

export function applySculptMask(model, id, operation, distance = 0) {
  model.editable([id])
  if (!['extract', 'offset'].includes(operation)) throw Error('Operació de màscara desconeguda.')
  if (!Number.isFinite(distance)) throw Error('La distància ha de ser finita.')
  const {groups, mask, controlIds} = new SculptStroke(model, id).data
  if (controlIds) throw Error('Aquesta operació de màscara necessita una malla.')
  const weights = groups.map(g => mask[g])
  if (operation === 'offset') {
    if (!distance || !weights.some(w => w > 0)) return null
    return model.change(() => model.withObject(id, (mesh, _, own) => {
      const vertices = own(mesh.vertices()), normals = own(mesh.normals())
      normals.computeNormals()
      for (let i = 0; i < weights.length; i++) {
        if (!weights[i]) continue
        vertices.setPoint3dAt(i, V.add(vertices.get(i), V.mul(V.unit(normals.get(i)), distance * weights[i])))
      }
      mesh.destroyTopology()
      mesh.destroyTree()
      normals.computeNormals()
      if (!mesh.isValid) throw Error('El desplaçament ha produït una malla invàlida.')
      return id
    }))
  }
  const selected = model.withObject(id, (mesh, _, own) => {
    const faces = own(mesh.faces()), selected = []
    for (let i = 0; i < faces.count; i++) {
      const face = faces.get(i)
      if (face.every(v => weights[v] > .5)) selected.push(face[2] === face[3] ? face.slice(0,3) : face)
    }
    return selected
  })
  if (!selected.length) throw Error('Cap cara té tots els vèrtexs amb més del 50 % de màscara.')
  return model.change(() => model.withObject(id, (mesh, _, own) => {
    const patch = own(new model.r.Mesh()), vertices = own(patch.vertices()), faces = own(patch.faces())
    const from = own(mesh.vertices()), ids = new Map()
    for (const face of selected) {
      const indices = face.map(v => {
        if (!ids.has(v)) {
          ids.set(v, vertices.count)
          vertices.add(...from.get(v))
        }
        return ids.get(v)
      })
      if (indices.length === 3) faces.addTriFace(...indices)
      else faces.addQuadFace(...indices)
    }
    own(patch.normals()).computeNormals()
    if (!patch.isValid) throw Error('Les cares seleccionades no formen una malla vàlida.')
    return model.checkId(model.objects.add(patch, own(model.attr('Extracció de màscara'))))
  }))
}
