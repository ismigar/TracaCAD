import { geometryFor } from './display.js'
import { owned } from './model.js'

export function toSolid(module, data) {
  if (data.partial || !data.meshes.length)
    throw Error('Cal seleccionar sòlids tancats amb totes les cares disponibles.')
  const verts = [],
    indexes = []
  for (const mesh of data.meshes) {
    const base = verts.length / 3
    for (const n of mesh.position) verts.push(n)
    for (const i of mesh.index) indexes.push(base + i)
  }
  const mesh = new module.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(verts),
    triVerts: new Uint32Array(indexes),
  })
  mesh.merge()
  const solid = module.Manifold.ofMesh(mesh)
  if (solid.status() !== 'NoError') {
    solid.delete()
    throw Error('La malla d’entrada no forma un sòlid tancat.')
  }
  return solid
}
export function meshFromManifold(model,c,t){
  const data = c.getMesh(),
      m = t(new model.r.Mesh()),
      verts = t(m.vertices()),
      faces = t(m.faces())
    for (let i = 0; i < data.vertProperties.length; i += data.numProp)
      verts.add(data.vertProperties[i], data.vertProperties[i + 1], data.vertProperties[i + 2])
    for (let i = 0; i < data.triVerts.length; i += 3)
      faces.addTriFace(data.triVerts[i], data.triVerts[i + 1], data.triVerts[i + 2])
    t(m.normals()).computeNormals()
    m.compact()
    return m
}

export function booleanMesh(model, module, ids, op) {
  model.editable(ids)
  if (ids.length !== 2) throw Error('Selecciona dos sòlids. El primer és el sòlid de partida.')
  return owned((t) => {
    const a = t(toSolid(module, geometryFor(model, ids[0]))),
      b = t(toSolid(module, geometryFor(model, ids[1])))
    const c = t(module.Manifold[op](a, b))
    if (c.status() !== 'NoError' || c.isEmpty())
      throw Error('L’operació dona un resultat buit o invàlid.')
    const m = meshFromManifold(model,c,t)
    const attr = t(
      model.attr(
        { union: 'Unió', difference: 'Diferència', intersection: 'Intersecció' }[op] + ' de malles',
      ),
    )
    const id = model.checkId(model.objects.addMesh(m, attr))
    model.remove(ids)
    return [id]
  })
}
