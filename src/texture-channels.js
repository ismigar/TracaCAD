import {documentBytesArchive} from './cad-native17.js'

export async function editTextureChannels(model, operation, ids, channel, bridge, stillCurrent, frame, source) {
  if (!Number.isInteger(channel) || channel < (operation==='match-mapping'?0:1) || channel > 2147483647)
    throw Error('El canal de textura ha de ser un enter positiu.')
  if (operation==='apply-custom-mapping') {
    if (channel===100000) throw Error('El canal 100000 està reservat al marc OCS.')
    if (!source || ids.includes(source)) throw Error('Tria una malla diferent dels objectes seleccionats.')
    model.withObject(source,g=>{
      const r=model.r
      if (g instanceof r.Brep || g instanceof r.Surface || g instanceof r.Extrusion) return
      if (!(g instanceof r.Mesh)) throw Error('Cal una superfície o una malla amb coordenades UV.')
      const uv=g.textureCoordinates(),vertices=g.vertices()
      try {
        if (!uv.count || uv.count!==vertices.count) throw Error('Cal una coordenada UV per vèrtex de la malla de projecció.')
      } finally {uv.delete();vertices.delete()}
    })
  }
  const native=globalThis.webkit?.messageHandlers?.geometryKernel
  if (!bridge && !native) throw Error('Cal el nucli del Mac per editar els canals de textura.')
  const original=model.doc, revision=model.revision
  const request={operation, channel, ids, ...(operation==='extract-custom-mapping' ? {layer:model.activeLayer} : {}), ...(frame ? {frame} : {}), ...(source ? {source} : {}), geometry:documentBytesArchive(model.bytes())}
  const encoded=await (bridge ? bridge(request) : native.postMessage(request))
  if (!stillCurrent() || encoded==='') return false
  if (model.doc!==original || model.revision!==revision) throw Error('El document ha canviat mentre s’editava la projecció.')
  const result=model.r.File3dm.fromByteArray(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)))
  if (!result) throw Error('No es pot llegir el model amb la projecció de textura.')
  return model.change(()=>{
    const layer=model.activeLayer
    model.swap(result)
    model.activeLayer=layer
    return true
  })
}
