import {applyRenderContent, bitmapLeaves} from './render-rdk.js'

// OpenNURBS stores the material slots separately from the document's embedded images.
export const textureSlots = {
  color: 'PBR_BaseColor', roughness: 'PBR_Roughness', metallic: 'PBR_Metallic',
  opacity: 'Opacity', alpha: 'PBR_Alpha', bump: 'Bump', emission: 'PBR_Emission',
}
const freshImages = new WeakMap()
const leaf = path => path.split(/[\\/]/).pop()

export function resolveNativeTextures(kernel,archive,finish) {
  const textures={...finish.textures}
  const materials=archive.materials
  try {
    const material=materials.findIndex(finish.materialIndex??-1)
    try {
      for (const [slot,spec] of Object.entries(textures)) {
        if (spec.rdk || !spec.path || !material) continue
        const type=kernel.TextureType[textureSlots[slot]]
        const bitmap=type===undefined ? null : material.getTexture(type)
        try {
          if (bitmap?.wcsBoxProjected) textures[slot]={...spec,projection:'world-box'}
          else if (bitmap?.wcsProjected) textures[slot]={...spec,projection:'world'}
          else if (bitmap?.mappingChannelId>1) textures[slot]={...spec,channel:bitmap.mappingChannelId}
        } finally {bitmap?.delete()}
      }
    } finally {material?.delete()}
  } finally {archive.delete.call(materials)}
  return textures
}

export function textureMappingChannels(textures) {
  const channels=new Map()
  function collect(texture,root) {
    if (!texture.projection && texture.kind!=='unavailable' && (root || texture.channel)) {
      const channel=texture.channel || 1
      if (!channels.has(channel)) channels.set(channel,[])
      channels.get(channel).push(texture)
    }
    for (const arm of texture.arms ?? []) if (arm.texture) collect(arm.texture,false)
  }
  for (const texture of Object.values(textures)) collect(texture,true)
  return channels
}

export function materialTextures(model, material, keep, content) {
  const result = {}
  for (const [slot, name] of Object.entries(textureSlots)) {
    const type = model.r.TextureType[name]
    if (!type) continue
    const texture = keep(material.getTexture(type))
    if (!texture?.enabled) continue
    const ref = keep(texture.fileReference()), path = ref?.relativePath || texture.fileName || ref?.fullPath
    if (!path) continue
    const xf = keep(texture.uvwTransform)
    result[slot] = { path, source: texture.fileName || path,
      matrix: [xf.m00,xf.m01,xf.m03,xf.m10,xf.m11,xf.m13],
      clampU: (texture.wrapU?.value ?? texture.wrapU) === model.r.TextureUvwWrapping.Clamp.value,
      clampV: (texture.wrapV?.value ?? texture.wrapV) === model.r.TextureUvwWrapping.Clamp.value }
  }
  applyRenderContent(content,result,keep)
  return result
}
export function embedMaterialImage(model, material, image, keep) {
  const bytes = image?.bytes
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 24 * 1024 * 1024)
    throw Error('Tria una imatge de fins a 24 MiB.')
  const suffix = bytes[0]===137 && bytes[1]===80 && bytes[2]===78 && bytes[3]===71 ? 'png'
    : bytes[0]===255 && bytes[1]===216 && bytes[2]===255 ? 'jpg' : ''
  if (!suffix) throw Error('La textura ha de ser una imatge PNG o JPEG.')
  const name = 'traca-' + crypto.randomUUID() + '.' + suffix
  const file = keep(model.r.EmbeddedFile.fromByteArray(bytes))
  file.fileName = name
  const table = model.doc.embeddedFiles()
  try { table.add(file) } finally { model.doc.delete.call(table) }
  material.setBitmapTextureFilename(name)
  if (keep(material.getBitmapTexture())?.fileName!==name) throw Error('El 3DM ha rebutjat la textura.')
  let cache = freshImages.get(model.doc)
  if (!cache) freshImages.set(model.doc, cache = new Map())
  let data=''
  for (let i=0;i<bytes.length;i+=8192) data+=String.fromCharCode(...bytes.subarray(i,i+8192))
  cache.set(name, btoa(data))
  return name
}
export function collectTextureImages(model, materials) {
  const images = Object.create(null), paths = model.doc.embeddedFilePaths(), pending = freshImages.get(model.doc)
  for (const material of materials) for (const root of Object.values(material.textures || {})) bitmapLeaves(root, texture=>{
    if (Object.hasOwn(images,texture.path)) return
    let found = [texture.path,texture.source].find(p=>paths.includes(p))
    if (!found) {
      const matches = paths.filter(p=>leaf(p).toLowerCase()===leaf(texture.path).toLowerCase())
      if (matches.length===1) found=matches[0]
    }
    const data = pending?.get(texture.path) || (found && model.doc.getEmbeddedFileAsBase64Strict(found,true))
    images[texture.path] = data ? { data } : { local: texture.path }
  })
  return images
}
