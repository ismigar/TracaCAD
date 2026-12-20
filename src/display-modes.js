import {drawingObject} from './cad-draw-order.js'
import { printDisplayMode } from './cad-print-display.js'
import * as T from 'three'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { readMaterial } from './render-scene.js'

export const displayNames = {
  Wireframe: 'Filferro',
  Shaded: 'Ombrejat',
  Ghosted: 'Fantasma',
  XRay: 'Raigs X',
  Arctic: 'Àrtic',
  Monochrome: 'Monocrom',
  Rendered: 'Renderitzat', Raytraced:'Traçat de raigs',
  GGOLD: 'GGOLD',
  Technical:'Tècnic', Artistic:'Artístic',Pen:'Ploma',Concept:'Conceptual',
}
const backgrounds = {
  Technical:0xffffff, Artistic:0xe7dec7, Pen:0xffffff, Concept:0xf1f2f1,
  GGOLD: 0x9f9f9f,
  Arctic: 0xf4f3ef,
  Monochrome: 0xffffff,
  Rendered: 0xd3d1ca,
  XRay: 0x344955,
}
let environment
function studioEnvironment() {
  if (environment) return environment
  const w = 128,
    h = 64,
    pixels = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      const sky = 0.13 + 0.48 * Math.sin(Math.PI * v) ** 2
      const box =
        (u > 0.12 && u < 0.23 && v > 0.52 && v < 0.8 ? 2.8 : 0) +
        (u > 0.6 && u < 0.8 && v > 0.55 && v < 0.71 ? 1.6 : 0)
      pixels.set([sky + box, (sky + box) * 0.985, (sky + box) * 0.96, 1], 4 * (y * w + x))
    }
  environment = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType)
  environment.mapping = T.EquirectangularReflectionMapping
  environment.needsUpdate = true
  return environment
}
function variant(o, item, model, mode, selected) {
  const base = o.userData.baseMaterial,
    face = o.userData.face,
    edge = !!item.data.meshes.length
  if (mode === 'Wireframe' || mode === 'Shaded') {
    // Selected edges and points must remain visible even on an orange layer.
    if(selected && !face && base.color) base.color.set('#ffbf19')
    return base
  }
  const cache = (o.userData.displayMaterials ??= new Map()),
    key = mode + (selected ? '-selected' : '')
  if (cache.has(key)) return cache.get(key)
  const picked = '#edc971'
  let material
  if (!face) {
    material = base.clone()
    if (selected) material.color.set(picked)
    if (!selected && ((edge && mode === 'Ghosted') || mode === 'Monochrome'))
      material.color.set(0x232323)
    if(['Technical','Artistic','Pen','Concept'].includes(mode)){material.color.set(selected?picked:mode==='Artistic'?'#503d2c':mode==='Concept'?'#3a5466':'#181818')}
    if (mode === 'XRay') {
      material.depthTest = false
      material.depthWrite = false
      material.color.set(selected ? picked : 0xe2fbff)
    }
  } else if (['Technical','Pen','Artistic','Concept'].includes(mode)) {
    if(mode==='Technical'||mode==='Pen'){
      material=new T.MeshBasicMaterial({color:selected?picked:mode==='Technical'?'#ffffff':'#fffdf8',side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
    }else if(mode==='Concept'){
      material=new T.MeshToonMaterial({color:selected?picked:'#9ab5c3',side:T.DoubleSide,flatShading:true})
    }else{
      material=new T.MeshPhongMaterial({color:selected?picked:'#d8bd88',specular:0x38281c,shininess:3,side:T.DoubleSide})
      material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <dithering_fragment>','#include <dithering_fragment>\n float hatch = abs(fract((gl_FragCoord.x + 1.7*gl_FragCoord.y)/6.0) - .5); float dark = clamp(1.0-dot(gl_FragColor.rgb,vec3(.23,.62,.15)),0.0,1.0); gl_FragColor.rgb *= 1.0 - .32*dark*(1.0-smoothstep(.05,.2,hatch));')}
    }
  } else if (mode === 'GGOLD') {
    material = new T.MeshPhongMaterial({
      color: selected ? picked : 0x808080,
      specular: 0xffffff,
      shininess: 170.8500061035156,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  } else if (mode === 'Rendered') {
    const source=item.reference?.source || model, member=o.userData.blockMemberId
    const f=member
      ? (o.userData.blockFinish ??= readMaterial(source,{id:member}))
      : (item.finish ??= readMaterial(source,item.reference?.info || item.info))
    const color = new T.Color().setRGB(...f.color, T.SRGBColorSpace)
    material = new T.MeshPhysicalMaterial({
      color: selected ? picked : base.vertexColors ? 0xffffff : color,
      roughness: f.roughness,
      metalness: f.metallic,
      opacity: f.opacity,
      transparent: f.opacity < 1 || base.transparent,
      depthWrite: f.opacity >= 1,
      ior: f.ior,
      emissive: new T.Color().setRGB(...f.emission, T.SRGBColorSpace),
      vertexColors: base.vertexColors,
      side: T.DoubleSide,
    })
    material.userData.baseTransparency=base.transparent
  } else if (mode === 'Ghosted' || mode === 'XRay') {
    const xray = mode === 'XRay'
    material = new T.MeshPhongMaterial({
      color: selected ? picked : xray ? 0xa4d4eb : 0xc9cdd0,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: xray ? 0.17 : 0.4,
      shininess: xray ? 65 : 32,
    })
  } else {
    material = new T.MeshStandardMaterial({
      color: selected ? picked : mode === 'Arctic' ? 0xe6e6e2 : 0xf9f9f9,
      roughness: 1,
      metalness: 0,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  }
  cache.set(key, material)
  return material
}
function draftMaterial(object, analysis) {
  const cache = (object.userData.displayMaterials ??= new Map())
  let material = cache.get('Draft')
  if (!material) {
    material = new T.ShaderMaterial({
      side: T.DoubleSide,
      clipping: true,
      uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.clipping || {}), pull: { value: new T.Vector3() }, range: { value: new T.Vector2() } },
      vertexShader: `#include <clipping_planes_pars_vertex>
        varying vec3 surfaceNormal;
        void main(){surfaceNormal=normalMatrix*normal;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        varying vec3 surfaceNormal; uniform vec3 pull; uniform vec2 range;
        void main(){
          #include <clipping_planes_fragment>
          float a=degrees(asin(clamp(dot(normalize(surfaceNormal),normalize(mat3(viewMatrix)*pull)),-1.,1.)));
          vec3 red=vec3(1.,0.,0.), blue=vec3(0.,0.,1.), green=vec3(0.,1.,0.);
          vec3 col;
          if(range.x==range.y)col=a>range.y?red:blue;
          else if(a<=range.x)col=red;
          else if(a>=range.y)col=blue;
          else {float center=clamp(0.,range.x,range.y);
            col=a<center?mix(red,green,(a-range.x)/max(0.000001,center-range.x)):mix(green,blue,(a-center)/max(0.000001,range.y-center));}
          gl_FragColor=vec4(col,1.);
        }`,
    })
    cache.set('Draft', material)
  }
  material.uniforms.pull.value.fromArray(analysis.direction)
  material.uniforms.range.value.set(analysis.lo, analysis.hi)
  return material
}
export function renderView(views, v) {
  for (const other of views.views) other.grid.visible = other === v
  const study=views.solarAnimation?.document===views.model?.doc && views.solarAnimation?.view===v.name ? views.solarAnimation.frame : null
  const mode = study?'Rendered':v.displayMode || (v.shade ? 'Shaded' : 'Wireframe')
  const sun = study?.light || (mode==='Rendered' ? views.sunLight : null)
  if (views.documentSun) {
    views.studioLight.visible=!sun
    views.documentSun.visible=Boolean(sun)
    views.documentSun.castShadow=Boolean(study && study.altitude>0)
    if(v.renderer)v.renderer.shadowMap.enabled=views.documentSun.castShadow
    if (sun) {
      views.documentSun.target.position.set(0,0,0)
      views.documentSun.target.updateMatrixWorld()
      views.documentSun.position.fromArray(sun.direction).negate()
      views.documentSun.color.setRGB(...sun.color,T.SRGBColorSpace)
      views.documentSun.intensity=(study && study.altitude<=0)?0:sun.intensity * 3
      if (study && study.altitude>0) {
        const bounds=new T.Box3()
        for(const [id,item] of views.items)if(!v.hiddenObjects?.has(id))bounds.union(item.bounds)
        for(const item of views.graphItems)bounds.union(item.bounds)
        if(!bounds.isEmpty()){
          const center=bounds.getCenter(new T.Vector3()),radius=Math.max(.001,bounds.getSize(new T.Vector3()).length()/2)
          const light=views.documentSun
          light.position.multiplyScalar(2*radius).add(center)
          light.target.position.copy(center);light.target.updateMatrixWorld()
          const camera=light.shadow.camera,extent=radius*1.02
          Object.assign(camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:radius*.5,far:radius*3.5})
          camera.updateProjectionMatrix();light.shadow.bias=-.0001
        }
      }
    }
  }
  views.scene.environment = mode === 'Rendered' ? studioEnvironment() : null
  const background = backgrounds[mode]
  v.renderer?.setClearColor(background ?? 0, background === undefined ? 0 : 1)
  const print=printDisplayMode(views.model).on
  views.updateSectionEdges?.(v)
  for (const other of views.views) {
    if (other.sectionEdges) other.sectionEdges.visible = other === v && !print
  }
  for (const shape of v.sectionEdges?.children || []) {
    if (!shape.userData.sectionFill) continue
    const id=shape.userData.id
    const objectMode=views.items.get(id)?.overrides?.[v.name] || (v.shadeOnly&&!v.shadeOnly.has(id) ? 'Wireframe' : mode)
    shape.visible=objectMode!=='Wireframe'
  }
  for (const [id, item] of views.items) {
    item.group.visible=!v.hiddenObjects?.has(id) && !(print && item.plot?.width<0)
    if(!item.group.visible)continue
    const objectMode=item.overrides?.[v.name]||(v.shadeOnly&&!v.shadeOnly.has(id)?'Wireframe':mode)
    const selected = views.selection.has(id), sections = views.planesFor?.(v,id) || []
    for (const o of item.group.children) {
      if (!o.material) continue
      if (item.info.kind==='Hatch' && o.userData.face) {
        o.visible=!print
        o.material.depthTest=!(selected || item.info.drawOrder)
        o.material.depthWrite=o.material.depthTest
        o.material.clippingPlanes=sections
        continue
      }
      if(o.userData.face)o.castShadow=o.receiveShadow=Boolean(study)
      if(o.userData.picture){o.visible=true;o.material.color.set(0xffffff);o.material.clippingPlanes=sections;continue}
      o.userData.baseMaterial ??= o.material
      const inspection = o.userData.face && views.surfaceAnalysis?.materialFor(id, o)
      if (inspection) {
        o.material = inspection
        o.material.clippingPlanes = sections
        o.visible = true
        continue
      }
      const analyzed = !!o.userData.face && views.draft?.ids.has(id)
      o.material = analyzed
        ? draftMaterial(o, views.draft)
        : variant(o, item, views.model, objectMode, selected)
      if(o.userData.face&&'flatShading' in o.material && o.material.flatShading!==Boolean(v.flatShade)){o.material.flatShading=Boolean(v.flatShade);o.material.needsUpdate=true}
      if (v.renderer && views.viewportTextures && !item.reference && o.userData.face && !selected && !analyzed && objectMode==='Rendered')
        views.viewportTextures.apply(views.model,o.material,o.userData.blockFinish ?? item.finish,
          o.geometry.hasAttribute('uv'),o.userData.blockMemberId ?? id,o.geometry)
      o.material.clippingPlanes = sections
      if (!o.userData.face) {
        o.material.depthTest=!(selected && drawingObject(item.info.kind) || item.info.drawOrder || objectMode==='XRay')
        o.material.depthWrite=o.material.depthTest && !o.material.transparent
      }
      o.visible = o.userData.face
        ? objectMode!=='Wireframe' || analyzed
        : !print && !(item.data.meshes.length && !selected && ['Arctic', 'Rendered'].includes(mode) && o.isLine)
    }
  }
  for (const it of views.graphItems)
    for (const o of it.group.children) {
      if (o.material) o.material.clippingPlanes = views.planesFor?.(v,null) || []
      if(o.isLine && it.style?.['Display·Dashes']?.length)o.visible=false
      if (o.userData.face) {o.castShadow=o.receiveShadow=Boolean(study);o.visible = Boolean(study) || v.shade || Boolean(it.style?.environmentMap)}
    }
  v.mode.textContent = displayNames[mode]
  v.el.dataset.displayMode = mode
  if (!v.renderer) return
  v.renderer.render(views.scene, v.camera)
  if (mode === 'Arctic' && !views.sections?.(v)?.length) {
    const size = v.renderer.getDrawingBufferSize(new T.Vector2())
    if (!v.ambientPass || v.ambientPass.camera !== v.camera) {
      v.ambientPass?.dispose()
      v.ambientPass = new SSAOPass(views.scene, v.camera, size.x, size.y, 12)
      v.ambientPass.renderToScreen = true
      v.ambientPass.ssaoMaterial.defines.PERSPECTIVE_CAMERA = v.camera.isPerspectiveCamera ? 1 : 0
    }
    const pass = v.ambientPass,
      uniform = pass.ssaoMaterial.uniforms
    if (pass.width !== size.x || pass.height !== size.y) pass.setSize(size.x, size.y)
    uniform.cameraProjectionMatrix.value.copy(v.camera.projectionMatrix)
    uniform.cameraInverseProjectionMatrix.value.copy(v.camera.projectionMatrixInverse)
    uniform.cameraNear.value = v.camera.near
    uniform.cameraFar.value = v.camera.far
    pass.render(v.renderer, null, null)
  }
}
