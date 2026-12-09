import {XMLParser} from 'fast-xml-parser'
import {documentBytesArchive} from './cad-native17.js'

const reader = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: '', preserveOrder: true,
  trimValues: false, parseTagValue: false, processEntities: false,
})

// Attribute order may change after openNURBS serializes a cloned texture tree.
// A slot name identifies where a child is used. An instance ID identifies only its copy.
function appearance(element) {
  const tag = Object.keys(element).find(key => key !== ':@')
  if (tag === '#text') return [tag, element[tag]]
  const content = ['material','texture','environment'].includes(tag)
  const attributes = Object.entries(element[':@'] || {})
    .filter(([key]) => !content || !['instance-id','instance-name'].includes(key))
    .sort(([a],[b]) => a.localeCompare(b))
  const children = element[tag].filter(node => !Object.hasOwn(node,'#text') || node['#text'].trim()).map(appearance)
  if (tag === 'parameters' || tag === 'parameters-v8')
    children.sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  return [tag, attributes, children]
}

export function duplicateRenderMaterials(document, sameNameOnly) {
  const table = document.renderContent(), known = new Map(), duplicates = new Map()
  try {
    for (let i=0; i<table.count; i++) {
      const item = table.get(i)
      try {
        if (item.kind !== 'material') continue
        const root = reader.parse(item.getXML(true)).find(node => node.material)
        if (!root) throw Error('No es pot comparar el contingut del material.')
        const signature = JSON.stringify([sameNameOnly ? item.name : null, appearance(root)])
        const existing = known.get(signature)
        if (existing) duplicates.set(item.id,existing)
        else known.set(signature,{id:item.id,name:item.name})
      } finally { item.delete() }
    }
  } finally { document.delete.call(table) }
  return duplicates
}

export async function removeNativeRenderContents(bytes, ids, bridge) {
  const channel=globalThis.webkit?.messageHandlers?.geometryKernel
  if (!bridge && !channel) throw Error('Cal el nucli del Mac per fusionar materials.')
  const request={operation:'remove-render-contents',geometry:documentBytesArchive(bytes),ids}
  const encoded=await (bridge ? bridge(request) : channel.postMessage(request))
  return Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
}

export async function mergeRenderMaterials(model, sameNameOnly, removeContents, stillCurrent=()=>true) {
  const current=model.doc, revision=model.revision
  const duplicates=duplicateRenderMaterials(current,sameNameOnly)
  if (!duplicates.size) return 0
  const temporary=model.r.File3dm.fromByteArray(model.bytes())
  if (!temporary) throw Error('No es pot llegir la còpia de treball del model.')
  let input
  try {
    const materials=temporary.materials(), mergedMaterials=new Set()
    try {
      // Geometry, layers, and members of block definitions share this table.
      // Retain each material index so every assignment still resolves after the merge.
      for (let i=0;i<materials.count;i++) {
        const material=materials.get(i)
        try {
          const survivor=duplicates.get(material.renderMaterialInstanceId)
          if (survivor) {
            material.renderMaterialInstanceId=survivor.id
            material.name=survivor.name
            mergedMaterials.add(material.id)
          }
        } finally { material.delete() }
      }
      const objects=temporary.objects(), layers=temporary.layers()
      try {
        for (let i=0;i<objects.count;i++) {
          const object=objects.get(i), attr=object.attributes()
          try {
            if (attr.materialSource.value !== model.r.ObjectMaterialSource.MaterialFromLayer.value) continue
            const layer=layers.findIndex(attr.layerIndex)
            if (!layer) continue
            try {
              if (layer.renderMaterialIndex < 0) continue
              const assigned=materials.findIndex(layer.renderMaterialIndex)
              if (!assigned) continue
              const merged=mergedMaterials.has(assigned.id)
              assigned.delete()
              if (!merged) continue
              attr.materialIndex=layer.renderMaterialIndex
              attr.materialSource=model.r.ObjectMaterialSource.MaterialFromObject
            } finally { layer.delete() }
          } finally { attr.delete(); object.delete() }
        }
      } finally { temporary.delete.call(objects); temporary.delete.call(layers) }
      input=temporary.toByteArray()
    } finally { temporary.delete.call(materials) }
  } finally { temporary.delete() }
  const bytes=await removeContents(input,[...duplicates.keys()])
  if (!stillCurrent()) return 0
  if (model.doc!==current || model.revision!==revision) throw Error('El document ha canviat durant la fusió dels materials.')
  const next=model.r.File3dm.fromByteArray(bytes)
  if (!next) throw Error('El nucli no ha retornat un model vàlid.')
  try {
    const table=next.renderContent()
    try {
      for (const [removed,survivor] of duplicates) {
        const old=table.findId(removed), kept=table.findId(survivor.id)
        try {
          if (old || !kept || kept.kind !== 'material')
            throw Error('El model retornat pel nucli no conté la fusió dels materials.')
        } finally { old?.delete(); kept?.delete() }
      }
    } finally { next.delete.call(table) }
  } catch (error) { next.delete(); throw error }
  return model.change(()=>{
    const layer=model.activeLayer
    model.swap(next)
    model.activeLayer=layer
    return duplicates.size
  })
}
