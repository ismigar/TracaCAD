export async function divideSurfaceCreases(model, ids, options, bridge, stillCurrent) {
  model.editable(ids)
  const { r } = model
  const modes = Number(options.splitatkinks !== 'no') + 2 * Number(options.splitattangents === 'yes')
  const angle = model.settings.modelAngleToleranceRadians || Math.PI / 180
  const requests = ids.flatMap(id => model.withObject(id, geometry =>
    geometry instanceof r.Brep || geometry instanceof r.Surface || geometry instanceof r.Extrusion
      ? [{ id, geometry: geometry.encode() }] : [],
  ))
  if (!requests.length) throw Error('Selecciona superfícies o polisuperfícies.')
  if (!modes) return {changed:[], unsupported:0}
  const channel = globalThis.webkit?.messageHandlers?.geometryKernel
  if (!bridge && !channel) throw Error('Cal el nucli del Mac per dividir superfícies.')
  const document = model.doc, revision = model.revision, changes = []
  let unsupported = 0
  for (const { id, geometry } of requests) {
    const message = { operation:'divide-surface-creases', geometry, modes, angle }
    const result = await (bridge ? bridge(message) : channel.postMessage(message))
    if (!stillCurrent()) return {changed:[], unsupported:0}
    if (model.doc !== document || model.revision !== revision)
      throw Error('El document ha canviat durant la divisió.')
    if (result?.unsupported === true) unsupported++
    else if (result) changes.push({id,result})
  }
  if (!changes.length) return {changed:[], unsupported}
  const changed = model.change(() => changes.map(({id,result}) => model.withObject(id, (_, attributes, keep) => {
    const brep = keep(r.CommonObject.decode(result))
    if (!(brep instanceof r.Brep) || !brep.isValid) throw Error('La polisuperfície resultant és invàlida.')
    model.objects.delete(id)
    if (model.checkId(model.objects.add(brep, attributes)) !== id)
      throw Error('No s’ha conservat la identitat de la superfície.')
    return id
  })))
  return {changed, unsupported}
}
