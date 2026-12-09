import * as T from 'three'

export function normalMapPixels(size=512) {
  const pixels=new Uint8Array(size*size*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    let x=(i+.5)*2/size-1, y=(j+.5)*2/size-1
    const d=Math.hypot(x,y),z=Math.sqrt(Math.max(0,1-d*d))
    if(d>1){x/=d;y/=d}
    const offset=4*(j*size+i)
    for(const [k,v] of [x,y,z].entries())pixels[offset+k]=Math.round((v*.5+.5)*255)
    pixels[offset+3]=255
  }
  return pixels
}
const decodedMaps = new Map()
const loadingMaps = new Map()

export async function prepareEnvironmentMap(name) {
  if (!name || name === 'normal map.png' || typeof document === 'undefined' || decodedMaps.has(name)) return
  const source = globalThis.tracaEnvironmentMaps?.[name]
  if (!source) return
  if (!loadingMaps.has(name)) {
    const job = (async () => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
      decodedMaps.set(name, {data: new Uint8Array(pixels.data.buffer), width: pixels.width, height: pixels.height})
    })()
    loadingMaps.set(name, job)
    try { await job } finally { loadingMaps.delete(name) }
  } else await loadingMaps.get(name)
}

export function environmentMaterial(name, cache, draw) {
  let texture = cache.get(name)
  if (!texture) {
    const decoded = decodedMaps.get(name)
    if (decoded) {
      texture = new T.DataTexture(decoded.data, decoded.width, decoded.height)
      texture.flipY = true
    } else {
      texture = new T.DataTexture(normalMapPixels(), 512, 512)
      if (name !== 'normal map.png') {
        if (!globalThis.tracaEnvironmentMaps?.[name]) throw Error('Falta el mapa d’entorn '+name+'.')
        prepareEnvironmentMap(name).then(() => {
          texture.image = decodedMaps.get(name)
          texture.flipY = true
          texture.needsUpdate = true
          draw()
        }).catch(error => console.error('Mapa d’entorn', name, error))
      }
    }
    texture.magFilter = texture.minFilter = T.LinearFilter
    texture.colorSpace = T.SRGBColorSpace
    texture.needsUpdate = true
    cache.set(name, texture)
  }
  return new T.MeshMatcapMaterial({matcap: texture, side: T.DoubleSide})
}
