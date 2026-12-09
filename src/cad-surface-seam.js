import { nearestSurface } from './cad-curve-edit.js'

function withSurface(model, id, callback) {
  return model.withObject(id, (original, attributes, keep) => {
    const { r } = model
    const geometry = original instanceof r.Extrusion ? keep(original.toBrep(false)) : original
    let surface = geometry
    if (geometry instanceof r.Brep) {
      if (!geometry.isSurface) throw Error('Cal una sola cara amb els contorns naturals de la superfície.')
      surface = keep(keep(geometry.faces()).get(0))
    }
    if (!(surface instanceof r.Surface)) throw Error('Selecciona una superfície tancada.')
    const nurbs = keep(surface.toNurbsSurface())
    if (!nurbs) throw Error('No s’ha pogut llegir la superfície NURBS.')
    const closed = Number(nurbs.isClosed(0)) + 2 * Number(nurbs.isClosed(1))
    if (!closed) throw Error('La superfície ha de ser tancada en almenys una direcció.')
    return callback(nurbs, closed, geometry)
  })
}

export function inspectSurfaceSeam(model, id, directions) {
  return withSurface(model, id, (surface, closed) => {
    const domains = [surface.domain(0), surface.domain(1)]
    const mode = directions ?? closed
    if ((mode & closed) !== mode) throw Error('La superfície és oberta en aquesta direcció.')
    const guides = []
    for (let d = 0; d < 2; d++) {
      if (!(mode & (1 << d))) continue
      const [a,b] = domains[1-d]
      guides.push(Array.from({length:65}, (_, i) => {
        const t = a + (b-a)*i/64
        return d === 0 ? surface.pointAt(domains[0][0],t) : surface.pointAt(t,domains[1][0])
      }))
    }
    return { closed, mode, guides }
  })
}

export async function changeSurfaceSeam(model, id, point, mode, bridge, stillCurrent) {
  model.editable([id])
  const request = withSurface(model,id,(surface,closed,geometry) => {
    if ((closed & mode) !== mode) throw Error('La superfície és oberta en aquesta direcció.')
    const {u,v} = nearestSurface(surface, point)
    const uv = [u,v]
    let directions = mode
    for (let d=0; d<2; d++) {
      const [a,b] = surface.domain(d)
      if (Math.min(Math.abs(uv[d]-a),Math.abs(uv[d]-b)) <= (b-a)*1e-10)
        directions &= ~(1 << d)
    }
    return directions ? {operation:'surface-seam', geometry:geometry.encode(), uv, directions} : null
  })
  if (!request) return false
  const channel = globalThis.webkit?.messageHandlers?.geometryKernel
  if (!bridge && !channel) throw Error('Cal el nucli del Mac per moure la costura.')
  const document = model.doc, revision = model.revision
  const encoded = await (bridge ? bridge(request) : channel.postMessage(request))
  if (!stillCurrent()) return false
  if (model.doc !== document || model.revision !== revision)
    throw Error('El document ha canviat durant l’ajust de la costura.')
  model.change(() => model.withObject(id, (_, attributes, keep) => {
    const result = keep(model.r.CommonObject.decode(encoded))
    if (!result?.isValid) throw Error('La superfície resultant és invàlida.')
    model.objects.delete(id)
    if (model.checkId(model.objects.add(result,attributes)) !== id)
      throw Error('No s’ha conservat la identitat de la superfície.')
  }))
  return true
}
