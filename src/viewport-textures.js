import * as T from 'three'
import { collectTextureImages } from './render-textures.js'
import { configureViewportMaterialTexture, usesMaterialShader } from './viewport-material-texture.js'
import { viewportMapping } from './viewport-mapping.js'

const slots={
  color:'map', emission:'emissiveMap', roughness:'roughnessMap',
  metallic:'metalnessMap', opacity:'alphaMap', bump:'bumpMap',
}
function mime(path) {
  const ext=path.split('.').at(-1)?.toLowerCase()
  if (ext==='jpg'||ext==='jpeg') return 'image/jpeg'
  if (ext==='tif'||ext==='tiff') return 'image/tiff'
  return ['bmp','webp'].includes(ext)?'image/'+ext:'image/png'
}

export function viewportTextures(read, redraw) {
  let document=null
  const files=new Map(), requests=new Map(), textures=new Map()
  const shaders=new WeakMap()
  const mapping=viewportMapping(redraw)
  function clear() {
    for (const texture of textures.values()) texture.dispose()
    textures.clear()
    files.clear()
    requests.clear()
  }
  function bindDocument(next) {
    mapping.reset()
    if (document===next) return
    clear()
    document=next
  }
  function decode(file,src) {
    if (!src) return
    const image=new Image()
    image.onload=()=>{
      if (files.get(file.key)!==file) return
      file.image=image
      redraw()
    }
    image.src=src
  }
  function receive(id,data) {
    const file=requests.get(id)
    requests.delete(id)
    if (file) decode(file,data?'data:image/png;base64,'+data:null)
  }
  function imageFor(model,spec) {
    const key=JSON.stringify([spec.path,spec.source])
    let file=files.get(key)
    if (!file) {
      file={key,image:null}
      files.set(key,file)
      const entry=collectTextureImages(model,[{textures:{image:spec}}])[spec.path]
      if (entry?.data) decode(file,'data:'+mime(spec.path)+';base64,'+entry.data)
      else if (entry?.local) {
        const id=crypto.randomUUID()
        requests.set(id,file)
        if (!read?.(id,entry.local)) requests.delete(id)
      }
    }
    return file.image
  }
  function textureFor(model,slot,spec) {
    if (!spec?.path || (slot!=='raw' && (spec.projection || spec.channel>1)) || spec.matrix?.length!==6 || !spec.matrix.every(Number.isFinite)) return null
    const image=imageFor(model,spec)
    if (!image) return null
    const srgb=slot==='color'||slot==='emission'
    const key=JSON.stringify([spec.path,spec.source,spec.matrix,spec.clampU,spec.clampV,spec.filter,srgb])
    if (textures.has(key)) return textures.get(key)
    const texture=new T.Texture(image)
    texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
    texture.wrapS=spec.clampU?T.ClampToEdgeWrapping:T.RepeatWrapping
    texture.wrapT=spec.clampV?T.ClampToEdgeWrapping:T.RepeatWrapping
    if (spec.filter===false) texture.magFilter=texture.minFilter=T.NearestFilter
    texture.matrixAutoUpdate=false
    texture.matrix.set(...spec.matrix,0,0,1)
    texture.needsUpdate=true
    textures.set(key,texture)
    return texture
  }
  function materialShader(model,material,finish,uv,id,geometry) {
    if (!shaders.has(material)) {
      try {
        const mapped=mapping.apply(model,finish,id,geometry)
        if (mapped) {
          const textures=mapped.textures || {}
          const specs=Object.fromEntries(Object.entries(textures).filter(([slot,spec])=>usesMaterialShader(slot,spec,mapped.channels)))
          if (!specs.color) useRenderedBaseColor(material,textures.color)
          const effect=configureViewportMaterialTexture(material,specs,uv,mapped.frames,finish.alpha,mapped.channels)
          shaders.set(material,{...effect,textures,channels:mapped.channels})
        }
      } catch(error) {
        console.warn('Projecció de textura no disponible:',error)
        shaders.set(material,null)
      }
    }
    return shaders.get(material)
  }
  function apply(model, material, finish, uv, id, geometry) {
    const shader=materialShader(model,material,finish,uv,id,geometry)
    const specs=shader?.textures ?? finish.textures
    for (const [slot,field] of Object.entries(slots)) {
      const spec=specs?.[slot]
      const map=uv && shader!==undefined && !usesMaterialShader(slot,spec,shader?.channels) ? textureFor(model,slot,spec) : null
      if (material[field]!==map) {
        material[field]=map
        material.needsUpdate=true
      }
    }
    // Dimensional UV bitmaps supply the slot value, independently of the untextured fallback.
    for (const binding of shader?.bitmaps ?? []) {
      binding.map.value=textureFor(model,'raw',binding.spec)
      binding.ready.value=binding.map.value ? 1 : 0
    }
    const colorSpec=specs?.color
    if (material.map && !colorSpec.rdk) material.color.set(0xffffff)
    else material.color.setRGB(...finish.color,T.SRGBColorSpace)
    material.roughness=material.roughnessMap?1:finish.roughness
    material.metalness=material.metalnessMap?1:finish.metallic
    material.opacity=material.alphaMap?1:finish.opacity
    const mappedOpacity=Boolean(material.alphaMap || shader?.roots.has('opacity') || shader?.roots.has('alpha') || (finish.alpha??1)<1)
    material.transparent=Boolean(material.userData.baseTransparency) || finish.opacity<1 || mappedOpacity
    material.depthWrite=finish.opacity>=1 && !mappedOpacity
    material.bumpScale=material.bumpMap ? 0.01*(finish.textures.bump.amount??1) : 1
    if (material.emissiveMap && !finish.textures.emission.rdk) material.emissive.set(0xffffff)
    else material.emissive.setRGB(...finish.emission,T.SRGBColorSpace)
  }
  return {apply, bindDocument, clear, receive}
}

export function useRenderedBaseColor(material,spec) {
  if (!spec?.rdk || !spec.path || spec.projection) return
  const properties={amount:{value:Math.max(0,Math.min(1,spec.amount??1))},alpha:{value:spec.alpha===false?0:1}}
  material.customProgramCacheKey=()=> 'traca-rendered-bitmap-color'
  material.onBeforeCompile=shader=>{
    shader.uniforms.tracaBitmapWeight=properties.amount
    shader.uniforms.tracaBitmapAlpha=properties.alpha
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_pars_fragment>','#include <map_pars_fragment>\n uniform float tracaBitmapWeight;\n uniform float tracaBitmapAlpha;')
      .replace('#include <map_fragment>',`
        #ifdef USE_MAP
        vec4 tracaTexel = texture2D(map, vMapUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, tracaTexel.rgb,
          tracaBitmapWeight * mix(1.0, tracaTexel.a, tracaBitmapAlpha));
        #endif
      `)
  }
}
