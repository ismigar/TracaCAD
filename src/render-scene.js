import {BufferAttribute,BufferGeometry,Matrix4,Vector3} from 'three'
import {materialTextures, collectTextureImages, embedMaterialImage, resolveNativeTextures, textureMappingChannels} from './render-textures.js'
import { physicalAlpha, physicalContent, storePhysicalContent } from './render-rdk.js'
import { readSceneLight, readSunLight } from './lighting.js'
import { owned } from './model.js'
import { documentBytesArchive } from './cad-native17.js'
import { hex, rgb } from './math.js'
import {curvedMappingUV,customPrimitiveProjection} from './native-texture-mapping.js'
import {getKernel} from './interop-3dm9.js'

const clamp = (x, fallback, min = 0, max = 1) =>
  Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fallback
const channels = (c, div = 1) => [c.r, c.g, c.b].map((x) => clamp(x / div, 0))
const fallbackMaterial = (color) => ({
  name: '',
  color: channels(rgb(color), 255),
  roughness: 0.43,
  metallic: 0,
  opacity: 1,
  ior: 1.45,
  emission: [0, 0, 0],
})
export function readMaterial(model, info) {
  return model.withObject(info.id, (_, attr, own) => {
    const layer = own(model.layers.findIndex(attr.layerIndex))
    const colorByObject=attr.colorSource?.value===model.r.ObjectColorSource.ColorFromObject.value
    const fallback=fallbackMaterial(info.color ?? (colorByObject||layer ? hex(colorByObject?attr.objectColor:layer.color) : '#c1c6c6'))
    const fromObject =
      attr.materialSource?.value === model.r.ObjectMaterialSource.MaterialFromObject.value
    const index = fromObject ? attr.materialIndex : layer?.renderMaterialIndex
    if (!Number.isInteger(index) || index < 0) return fallback
    const table = model.doc.materials()
    try {
      const m = own(table.findIndex(index))
      if (!m) return fallback
      const content = physicalContent(model,m,own)
      const textures = materialTextures(model,m,own,content)
      const b = own(m.physicallyBased())
      if (b?.supported)
        return {
          name: m.name, materialIndex: index, textures,
          ...(content ? {gamma:documentColorGamma(model,own)} : {}),
          color: channels(b.baseColor),
          metallic: clamp(b.metallic, 0),
          roughness: clamp(b.roughness, 0.43),
          opacity: clamp(b.opacity, 1),
          alpha: physicalAlpha(content,b),
          ior: clamp(b.opacityIOR, 1.45, 1, 4),
          emission: channels(b.emissionColor),
        }
      return {
        name: m.name, materialIndex: index, textures,
        color: channels(m.diffuseColor, 255),
        metallic: clamp(m.reflectivity, 0),
        roughness: 1 - Math.sqrt(clamp(m.shine / 255, 0)),
        opacity: 1 - clamp(m.transparency, 0),
        ior: clamp(m.indexOfRefraction, 1.45, 1, 4),
        emission: channels(m.emissionColor, 255),
      }
    } finally {
      model.doc.delete.call(table)
    }
  })
}
function documentColorGamma(model, own) {
  const settings=own(model.settings.renderSettings()), linear=own(settings.linearWorkflow)
  return linear.preProcessColorsOn || linear.preProcessTexturesOn ? linear.preProcessGamma : 1
}
export function assignMaterial(model, ids, index) {
  model.editable(ids)
  return model.change(() => owned(own => {
    const table=model.doc.materials()
    try {
      if (!own(table.findIndex(index))) throw Error('Aquest material ja no existeix.')
      for (const id of ids) model.withObject(id, (_, attr) => {
        attr.materialSource=model.r.ObjectMaterialSource.MaterialFromObject
        attr.materialIndex=index
      })
    } finally { model.doc.delete.call(table) }
  }))
}
export function applyMaterial(model, ids, properties) {
  model.editable(ids)
  const { color, roughness, metallic, opacity, ior, name } = properties
  if (
    !/^#[0-9a-f]{6}$/i.test(color) ||
    ![roughness, metallic, opacity].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
    !(ior >= 1 && ior <= 4)
  )
    throw Error('Revisa els valors del material.')
  return model.change(() =>
    owned((own) => {
      const m = own(new model.r.Material()),
        c = rgb(color)
      m.name = name || 'Material'
      m.diffuseColor = c
      m.toPhysicallyBased()
      let original=null, previousPath
      const b = own(m.physicallyBased())
      b.baseColor = { r: c.r / 255, g: c.g / 255, b: c.b / 255, a: 1 }
      b.metallic = metallic
      b.roughness = roughness
      b.opacity = opacity
      b.opacityIOR = ior
      if (Number.isInteger(properties.keepTexturesFrom)) {
        const source = model.doc.materials()
        try {
          const old = own(source.findIndex(properties.keepTexturesFrom))
          if (old) {
            original=physicalContent(model,old,own)
            for (const type of Object.values(model.r.TextureType.values)) {
              const isColor=type.value===model.r.TextureType.PBR_BaseColor.value
              if (isColor && (properties.image || properties.checker)) continue
              const texture=own(old.getTexture(type))
              if (texture?.fileName) {
                m.setTexture(texture)
                if (isColor) previousPath=texture.fileName
              }
            }
          }
        } finally { model.doc.delete.call(source) }
      }
      const imagePath=properties.image ? embedMaterialImage(model,m,properties.image,own) : null
      storePhysicalContent(model,m,original,properties,imagePath || (!original ? previousPath : null),own)
      const table = model.doc.materials()
      try {
        const index = table.add(m)
        if (index < 0) throw Error('No s’ha pogut afegir el material al document.')
        for (const id of ids)
          model.withObject(id, (_, attr) => {
            attr.materialSource = model.r.ObjectMaterialSource.MaterialFromObject
            attr.materialIndex = index
          })
      } finally {
        model.doc.delete.call(table)
      }
    }),
  )
}
export function usesProjection(texture,projection) {
  return texture?.projection===projection || texture?.arms?.some(arm=>usesProjection(arm.texture,projection))
}

// The stored channel transform follows edits to the object. Invert it before
// evaluating the original OCS frame at a point in the current world space.
export function worldUVFrame(kernel, object, box=false) {
  const [mapping,transform]=object.getTextureMapping(100000)
  if (!mapping) return null
  try {
    const matrix=new Matrix4().set(...Array.from({length:16},(_,i)=>transform['M'+(i>>2)+(i%4)]))
    if (!matrix.determinant()) throw Error('El sistema de coordenades de la textura és singular.')
    matrix.invert()
    if (box) {
      // openNURBS expresses the mapping primitive in [-1,1] along each axis.
      const primitive=mapping.primitiveTransform
      const local=new Matrix4().set(...Array.from({length:16},(_,i)=>primitive['M'+(i>>2)+(i%4)]))
      const unit=new Matrix4().makeScale(.5,.5,.5).setPosition(.5,.5,.5)
      const combined=unit.multiply(local).multiply(matrix).elements
      return [0,1,2].map(row=>[0,1,2,3].map(col=>combined[4*col+row]))
    }
    const samples=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]].map(point=>{
      const p=new Vector3(...point).applyMatrix4(matrix)
      const [side,uv]=mapping.evaluate(new kernel.Point3d(p.x,p.y,p.z),new kernel.Vector3d(0,0,1))
      if (!side || !Number.isFinite(uv.X) || !Number.isFinite(uv.Y)) throw Error('El canal OCS no es pot avaluar.')
      return [uv.X,uv.Y]
    })
    return [0,1].map(axis=>[...samples.slice(1).map(p=>p[axis]-samples[0][axis]),samples[0][axis]])
  } finally {mapping.delete()}
}

function matrixRows(xform) {
  return Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>xform['M'+r+c]))
}

export function prepareRenderMapping(model) {
  if (model.subdKernel) return
  const materials=model.doc.materials()
  let hasMaterials
  try {hasMaterials=materials.count>0} finally {model.doc.delete.call(materials)}
  if (hasMaterials) return getKernel().then(kernel=>{model.subdKernel=kernel})
}

function renderMappingChannels(kernel, object, material, meshes) {
  const custom={}, layers=new Map()
  if (!meshes.length) return {custom,layers}
  return owned(keep=>{
    let original
    for (const [channel,textures] of textureMappingChannels(material.textures)) {
      const [mapping,transform]=object.getTextureMapping(channel)
      if (!keep(mapping)) continue
      const type=mapping.mappingType.value
      const projection=customPrimitiveProjection(type,mapping.projection.value)
      if (projection) {
        custom[channel]={id:mapping.id, object:matrixRows(transform), primitive:matrixRows(mapping.primitiveTransform),
          uvw:matrixRows(mapping.uvwTransform),
          ...(projection==='ray' ? {normal:matrixRows(mapping.normalTransform)} : {})}
      } else if ([2,3,4,5].includes(type)) {
        original ??= keep(object.geometry)
        const values=meshes.map(mesh=>{
          const geometry=new BufferGeometry()
          geometry.setAttribute('position',new BufferAttribute(Float32Array.from(mesh.position),3))
          geometry.setIndex(new BufferAttribute(Uint32Array.from(mesh.index),1))
          if (mesh.triangleFaces) geometry.userData.mappingTopology={indices:mesh.index,faces:mesh.triangleFaces}
          try {return curvedMappingUV(kernel,mapping,transform,geometry,original instanceof kernel.Mesh ? original : null)}
          finally {geometry.dispose()}
        })
        if (values.some(value=>!value)) continue
        meshes.forEach((mesh,i)=>{
          if (!layers.has(mesh)) layers.set(mesh,{})
          layers.get(mesh)[channel]=Array.from(values[i])
        })
      } else continue
      for (const texture of textures) texture.uvLayer='Channel '+channel
    }
    return {custom,layers}
  })
}

export function makeRenderScene(model, views, settings, viewName=views.active, solarOverride) {
  const v = views.views.find((v) => v.name === viewName)
  views.prepareCamera?.(v) // Use the current viewport even when the next animation frame has not run.
  const c = v.camera
  const objects = [],
    lights = [],
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  let points = 0
  const ingest = (p) => {
    for (let i = 0; i < 3; i++) {
      const k = p[i]
      if (!Number.isFinite(k)) throw Error('Coordenada no vàlida.')
      lo[i] = Math.min(lo[i], k)
      hi[i] = Math.max(hi[i], k)
    }
  }
  function add(data, material, name, cornerLayers) {
    const needsNormals=Object.values(material.customMeshChannels || {}).some(channel=>channel.normal)
    const meshes = data.meshes
      .filter((m) => m.index.length && m.position.length)
      .map((m) => ({
        position: Array.from(m.position),
        index: Array.from(m.index),
        ...(needsNormals && m.normal ? { mappingNormals: Array.from(m.normal) } : {}),
        ...(m.uv ? { uv: Array.from(m.uv) } : {}),
        ...(cornerLayers?.has(m) ? { cornerUV: cornerLayers.get(m) } : {}),
        ...(m.color ? { color: Array.from(m.color) } : {}),
        ...(m.alpha ? { alpha: Array.from(m.alpha) } : {}),
      }))
    const paths = meshes.length ? [] : data.paths.map((path) => path.map((p) => Array.from(p))),
      dots = data.points.map((p) => Array.from(p))
    for (const m of meshes) {
      points += m.position.length / 3
      for (let k = 0; k < m.position.length; k += 3) ingest(m.position.slice(k, k + 3))
    }
    for (const path of paths) {
      points += path.length
      path.forEach(ingest)
    }
    points += dots.length
    dots.forEach(ingest)
    if (points > 2000000) throw Error('L’escena supera els dos milions de vèrtexs per renderització.')
    if (meshes.length || paths.length || dots.length)
      objects.push({ name, material, meshes, paths, points: dots })
  }
  let archive, table, archiveBytes, customMappingDocument
  try {
    for (const {data,info,reference} of views.items.values()) {
      if (reference) {
        const material=readMaterial(reference.source,reference.info)
        add(data,{...material,textures:{}},info.name)
        continue
      }
      if (info.kind==='Light') {
        const light=readSceneLight(model,info.id)
        if (light) lights.push(light)
        continue
      }
      const material=readMaterial(model,info)
      const byMember = new Map(), common = []
      for (const mesh of data.meshes) {
        const id=mesh.blockMemberId
        if (!id) {common.push(mesh);continue}
        if (!byMember.has(id)) byMember.set(id,[])
        byMember.get(id).push(mesh)
      }
      for (const [member,meshes] of byMember) {
        const finish=readMaterial(model,{id:member})
        add({meshes,paths:[],points:[]},finish,info.name)
      }
      const root=byMember.size ? {...data,meshes:common,paths:[]} : data
      const textures=Object.values(material.textures || {})
      const world=textures.some(t=>usesProjection(t,'world') || usesProjection(t,'world-box'))
      let corners
      if (world || (textures.length && model.subdKernel)) {
        const kernel=model.subdKernel
        if (!kernel) throw Error('Cal el lector de projeccions del 3DM per renderitzar una textura WCS.')
        archive ??= kernel.File3dm.fromByteArray(archiveBytes ??= model.bytes())
        table ??= archive.objects
        const object=table.findId(info.id)
        if (object) {
          try {
            material.textures=resolveNativeTextures(kernel,archive,material)
            const projected=renderMappingChannels(kernel,object,material,root.meshes.filter(m=>m.index.length && m.position.length))
            corners=projected.layers
            if (Object.keys(projected.custom).length) {
              material.customMeshChannels=projected.custom
              customMappingDocument ??= documentBytesArchive(archiveBytes).data
            }
            const resolved=Object.values(material.textures)
            if (resolved.some(t=>usesProjection(t,'world'))) material.worldUVFrame=worldUVFrame(kernel,object)
            if (resolved.some(t=>usesProjection(t,'world-box'))) material.worldUVWFrame=worldUVFrame(kernel,object,true)
          }
          finally {object.delete()}
        }
      }
      add(root,material,info.name,corners)
    }
  } finally {if (table) archive.delete.call(table);archive?.delete()}
  const sun=solarOverride ?? readSunLight(model)
  if (sun) lights.push(sun)
  if (settings.lighting === 'model' && !lights.length)
    throw Error('Afegeix un llum actiu al document per utilitzar aquesta il·luminació.')
  if (settings.preview)
    for (const { data, info } of views.graphItems) add(data, fallbackMaterial(info.color), 'Graf')
  if (!objects.length)
    throw Error('Afegeix geometria visible al model o activa la previsualització del graf.')
  const size = Math.max(...hi.map((q, i) => q - lo[i])) || 1
  const up = c.matrixWorld.elements.slice(4, 7)
  const target = v.center.toArray(),
    eye = c.position.toArray()
  if (c.isOrthographicCamera) {
    const dist = Math.hypot(...eye.map((x, i) => x - target[i]))
    for (let i = 0; i < 3; i++) eye[i] = target[i] + ((eye[i] - target[i]) / dist) * (size * 3 + v.span)
  }
  const metersPerUnit = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048, µm: 1e-6 }[model.units] || 1
  return {
    objects,
    ...(customMappingDocument ? {customMappingDocument} : {}),
    textures: collectTextureImages(model,objects.map(o=>o.material)),
    lights,
    metersPerUnit,
    center: lo.map((x, i) => (x + hi[i]) / 2),
    size,
    groundZ: lo[2],
    camera: { eye, target, up, fov: c.fov || 0, span: v.span, shift: v.frustumShift || [0,0], perspective: !!c.isPerspectiveCamera },
    settings,
  }
}
