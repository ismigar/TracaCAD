import {drawingObject} from './cad-draw-order.js'
import { applyPrintDisplay, objectPlotStyle, printDisplayMode } from './cad-print-display.js'
import {gumballAxes} from './cad-gestures18.js'
import {backgrounds18,pictureInfo,drawBackground18} from './cad-images18.js'
import {drawGH2Point} from './gh2-display-style.js'
import {environmentMaterial} from './gh2-environment-map.js'
import {guideRows} from './cad-engine18.js'
import {hiddenInView} from './cad-view-visibility.js'
import {surfaceHit} from './sculpt-viewport.js'
import { rememberViewport } from './cad-viewport.js'
import { ViewportLayout } from './viewport-layout.js'
import { oneViewPlane } from './cad-viewlayout20.js'
import { referencePoint20 } from './cad-pointreference20.js'
import { renderView,displayNames } from './display-modes.js'
import { readSunLight } from './lighting.js'
import { readSafeFrame, updateViewportSafeFrame } from './cad-safe-frame.js'
import { viewportTextures } from './viewport-textures.js'
import { drawCameraWidgets, moveCameraWidget } from './viewport-camera-widget.js'
import { dragWalkCamera, isWalking, walkWheel } from './cad-walkabout.js'
import { readMaterial } from './render-scene.js'
import * as T from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, planes, rectangle } from './math.js'
import { geometryFor, scaleGeometryData } from './display.js'
import {displayedCurve} from './cad-archive19.js'
import { findObjectSnap, objectSnapData, snapModes } from './object-snaps.js'
import { OKABE_ITO_AXES } from './accessibility.js'

const axesColors = ['#bf5346', '#42825d', '#397cb6']
const viewNames = { Top: 'Superior', Perspective: 'Perspectiva', Front: 'Frontal', Right: 'Dreta' }
const directionNames = { ...viewNames, Bottom: 'Inferior', Back: 'Posterior', Left: 'Esquerra' }
const directions = {
  ...planes,
  Bottom: { x: [1,0,0], y: [0,-1,0], n: [0,0,-1] },
  Back: { x: [-1,0,0], y: [0,0,1], n: [0,1,0] },
  Left: { x: [0,-1,0], y: [0,0,1], n: [-1,0,0] },
}
const vec = (a) => new T.Vector3(...a)
const segmentDistance = (p, a, b) => {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy)
}
function release(group) {
  const materials = new Set()
  group.traverse((o) => {
    o.geometry?.dispose()
    if (o.material) materials.add(o.material)
    if (o.userData.baseMaterial) materials.add(o.userData.baseMaterial)
    for(const m of o.userData.displayMaterials?.values()||[])materials.add(m)
  })
  for (const m of materials) {if(m.userData?.tracaPicture)m.map?.dispose();m.dispose()}
  group.clear()
}
function geometry(points) {
  return new T.BufferGeometry().setFromPoints(points.map(vec))
}
function gridStep(units) {
  const power = 10 ** Math.floor(Math.log10(units)),
    ratio = units / power
  return (ratio < 1.6 ? 1 : ratio < 3.6 ? 2 : ratio < 7.5 ? 5 : 10) * power
}

import {LineSegments2} from 'three/addons/lines/LineSegments2.js'
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js'
import {LineMaterial} from 'three/addons/lines/LineMaterial.js'
import { sectionHatch } from './section-hatch.js'
import { modelHatchScale } from './hatch-scale.js'
import { planeFromAutoSelection } from './cad-object-cplanes.js'
import {viewportSections, objectPlanes, sectionSegment, sectionPolygon, sectionEdges, sectionBoundaryStyle, kept, visibleRayHit} from './viewport-clipping.js'
export class Views {
  sections(v) {
    const model = this.model
    if (!model) return []
    if (v.sectionDoc !== model.doc || v.sectionRevision !== model.revision || v.nativeClipping !== model.nativeClipping) {
      v.sectionDoc = model.doc
      v.sectionRevision = model.revision
      v.nativeClipping = model.nativeClipping
      v.sections = viewportSections(model, v.name)
      v.sectionObjects = new Map()
    }
    return v.sections
  }
  planesFor(v, id) {
    const sections = this.sections(v)
    if (!sections.length) return sections
    if (!v.sectionObjects.has(id)) {
      const info = this.items.get(id)?.info
      v.sectionObjects.set(id, objectPlanes(sections, id, info?.kind, info?.layerId))
    }
    return v.sectionObjects.get(id)
  }
  updateSectionEdges(v) {
    const sections = this.sections(v)
    const report = sections.length ? this.hooks.sectionBoundaries?.() : null
    if (v.edgeSections === sections && v.edgeStyleReport === report &&
        v.edgeGeometryRevision === this.displayGeometryRevision) {
      for (const edge of v.sectionEdges.children) {
        if (edge.userData.sectionFill) continue
        edge.material.color.set(this.selection.has(edge.userData.id) ? '#ac6817' : edge.userData.color)
      }
      return
    }
    v.edgeSections = sections
    v.edgeStyleReport = report
    v.edgeGeometryRevision = this.displayGeometryRevision
    release(v.sectionEdges)
    v.sectionEdgePaths = []
    if (!sections.length) return
    const tolerance = Math.max(1e-10, this.model.settings.modelAbsoluteTolerance * 0.02)
    const clips = report && new Map(this.model.entries().filter(entry => entry.kind === 'ClipPlane').map(entry => [entry.id,entry]))
    const layerColors = report && new Map(this.model.layerList().map(layer => [layer.id,layer.color]))
    for (const [id, item] of this.items) {
      const cuts = this.planesFor(v, id)
      if (!cuts.length || !item.data.meshes.length || v.hiddenObjects?.has(id)) continue
      for (const section of sections) {
        const {id:clipId,planes}=section
        if (!cuts.includes(planes[0])) continue
        const style = sectionBoundaryStyle(report, this.model.sectionStyleCopies, layerColors, item.info, clips && clips.get(clipId))
        const pattern=report?.patterns?.[style?.pattern]
        if (v.renderer && (pattern || style?.background)) this.addSectionHatch(v,item,section,cuts,style,pattern,tolerance)
        if (style?.visible === false) continue
        const segments = sectionEdges(item.data.meshes, cuts, item.bounds, tolerance, planes)
        if (!segments.length) continue
        const color = style?.color || item.info.color
        const width = style?.width ?? null
        v.sectionEdgePaths.push({ id, color, width, segments })
        if (!v.renderer) continue
        const lineColor = this.selection.has(id) ? '#ac6817' : color
        const edges = width === null
          ? new T.LineSegments(geometry(segments.flat()), new T.LineBasicMaterial({ color: lineColor, depthWrite: false }))
          : new LineSegments2(new LineSegmentsGeometry().setPositions(segments.flat(2)),
            new LineMaterial({ color: lineColor, linewidth: width, depthWrite: false, alphaToCoverage: true }))
        edges.userData.id = id
        edges.userData.color = color
        v.sectionEdges.add(edges)
      }
    }
  }
  addSectionHatch(v,item,section,cuts,style,pattern,tolerance) {
    if (style.solidOnly && !this.model.withObject(item.info.id,g=>g.isSolid===true || g.isClosed===true)) return
    const modelScale=modelHatchScale(this.model)
    const scale=style.hatchScale*(pattern?.unitScale ?? 1)*(modelScale.enabled && !pattern?.model ? modelScale.scale : 1)
    for (const plane of section.planes) {
      const edges=sectionEdges(item.data.meshes,[plane],item.bounds,tolerance)
      if (!edges.length) continue
      const hatch=sectionHatch(edges,section,plane,cuts.filter(other=>other!==plane),style,pattern,scale,tolerance*5)
      const shapes=[]
      if (hatch.triangles.length) {
        const geo=new T.BufferGeometry()
        geo.setAttribute('position',new T.Float32BufferAttribute(hatch.triangles,3))
        shapes.push(new T.Mesh(geo,new T.MeshBasicMaterial({
          color:hatch.color,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,
        })))
      }
      if (hatch.segments.length) shapes.push(new T.LineSegments(geometry(hatch.segments.flat()),
        new T.LineBasicMaterial({color:style.hatchColor,depthWrite:false})))
      if (hatch.dots.length) shapes.push(new T.Points(geometry(hatch.dots),
        new T.PointsMaterial({color:style.hatchColor,size:1,sizeAttenuation:false,depthWrite:false})))
      for (const shape of shapes) {
        shape.userData.id=item.info.id
        shape.userData.sectionFill=true
        v.sectionEdges.add(shape)
      }
    }
  }
  constructor(root, hooks) {
    this.root = root
    this.hooks = hooks
    this.active = 'Perspective'
    this.scene = new T.Scene()
    this.solids = new T.Group()
    this.preview = new T.Group()
    this.parametric = new T.Group()
    this.graphItems = []
    this.environmentTextures = new Map()
    this.viewportTextures = viewportTextures(hooks.readViewportTexture,()=>this.draw())
    this.scene.add(this.solids, this.preview, this.parametric)
    this.selection = new Set()
    this.items = new Map()
    this.displayGeometryRevision = 0
    this.activeView = null
    this.pointer = null
    this.settings = { grid: true, snap: false, ortho: false, osnap: true, gumball: true,
      linkedViewports: false, planar: false, project: false, tracking: false, autoPlane: false, record: false }
    this.snapModes = new Set(['end','center'])
    this.onceSnap = null
    this.selectionKinds = new Set()
    this.track = null
    this.scene.add(new T.HemisphereLight(0xf6fbff, 0x889498, 2.1))
    this.studioLight = new T.DirectionalLight(0xffffff, 2.1)
    this.studioLight.position.set(-60, -85, 130)
    this.documentSun = new T.DirectionalLight()
    this.documentSun.visible=false
    this.scene.add(this.studioLight,this.documentSun)
    this.views = Object.keys(viewNames).map((name) => this.createView(name))
    this.arrangement = new ViewportLayout(this)
    new ResizeObserver(() => this.draw()).observe(root)
    this.setActive(this.active)
  }
  createView(name, direction = name) {
    const el = document.createElement('section')
    el.className = 'viewport'
    el.dataset.view = name
    const title = document.createElement('button')
    title.className = 'vtitle'
    title.textContent = directionNames[direction] || name
    title.title = 'Doble clic per ampliar o restaurar la vista'
    title.onclick = () => this.setActive(name)
    title.ondblclick = () => this.maximize(name)
    const mode = document.createElement('button')
    mode.className = 'vmode'
    mode.title = 'Canvia entre filferro i ombrejat'
    const hud = document.createElement('canvas')
    hud.className = 'hud'
    const heading=document.createElement('div')
    heading.className='view-heading';heading.append(title,mode)
    const menu=document.createElement('div')
    menu.className='view-menu';menu.hidden=true;menu.setAttribute('role','menu')
    mode.setAttribute('aria-haspopup','menu');mode.setAttribute('aria-expanded','false')
    mode.setAttribute('aria-label','Mode de visualització de '+title.textContent)
    el.append(heading, menu, hud)
    this.root.append(el)
    let renderer = null
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
      renderer.localClippingEnabled = true
      renderer.setClearColor(0, 0)
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
      renderer.domElement.className = 'surface'
      el.prepend(renderer.domElement)
    } catch {}
    el.dataset.renderer = renderer ? 'webgl' : 'canvas'
    const persp = direction === 'Perspective'
    const v = {
      el,
      name, title, orientation: direction, axes: planes[direction] || planes.Top, cameraAxes: directions[direction] || planes.Top,
      hud,
      mode,
      renderer,
      grid: new T.Group(),
      sectionEdges: new T.Group(),
      camera: persp ? new T.PerspectiveCamera(36, 1, 0.01, 10000) : new T.OrthographicCamera(),
      center: new T.Vector3(),
      span: 100,
      az: -0.95,
      elev: 0.58,
      shade: persp && !!renderer,
      width: 0,
      height: 0,
      step: 5,
      gizmo: [],
    }
    this.scene.add(v.grid, v.sectionEdges)
    const closeMenu = () => { menu.hidden=true;mode.setAttribute('aria-expanded','false') }
    menu.onkeydown = e => {if(e.key==='Escape'){closeMenu();mode.focus();e.stopPropagation()}}
    menu.onfocusout = e => {if(!menu.contains(e.relatedTarget) && e.relatedTarget!==mode)closeMenu()}
    mode.onclick = () => {
      this.setActive(name)
      if (!menu.hidden) {closeMenu();return}
      menu.replaceChildren()
      for (const [key,label] of Object.entries(displayNames)) {
        const b=document.createElement('button')
        b.textContent=label;b.type='button';b.setAttribute('role','menuitemradio')
        b.setAttribute('aria-checked',String(v.displayMode===key || !v.displayMode && key===(v.shade?'Shaded':'Wireframe')))
        b.onclick=()=>{this.setDisplayMode(key,false,v);closeMenu();mode.focus()}
        menu.append(b)
      }
      const print=document.createElement('button')
      print.type='button';print.textContent='Vista d’impressió';print.setAttribute('role','menuitemcheckbox')
      print.setAttribute('aria-checked',String(printDisplayMode(this.model).on))
      print.onclick=()=>{applyPrintDisplay(this.model,[]);this.draw();closeMenu();mode.focus()}
      menu.append(print)
      mode.setAttribute('aria-expanded','true');menu.hidden=false;menu.firstElementChild?.focus()
    }
    this.bind(v)
    return v
  }
  disposeView(v) {
    v.ambientPass?.dispose()
    v.renderer?.dispose()
    v.renderer?.forceContextLoss()
    this.scene.remove(v.grid, v.sectionEdges)
    release(v.grid)
    release(v.sectionEdges)
    v.el.remove()
    this.views = this.views.filter(it => it !== v)
  }
  toggleShade(v = this.views.find((v) => v.name === this.active)) {
    if (!v.renderer) {
      this.hooks.notice('La vista utilitza el mode filferro per programari.')
      return
    }
    this.setDisplayMode(v.shade?'Wireframe':'Shaded',false,v)
  }
  setDisplayMode(mode,all=false,target=this.views.find(v=>v.name===this.active)) {
    if(!Object.hasOwn(displayNames,mode))throw Error('Mode de visualització desconegut.')
    if(!all && !target.renderer && mode!=='Wireframe' && mode!=='Raytraced')throw Error('Aquesta vista necessita WebGL per ombrejar.')
    if(all || this.solarAnimation?.view===target.name)delete this.solarAnimation
    for(const v of all?this.views:[target]){
      v.displayMode=v.renderer || mode==='Raytraced'?mode:'Wireframe';v.shade=v.displayMode!=='Wireframe'
      if(v.displayMode!=='Arctic'&&v.ambientPass){v.ambientPass.dispose();v.ambientPass=null}
    }
    this.draw()
  }
  fourDefault(extents=false){
    if (this.arrangement && (this.arrangement.custom || this.arrangement.floating.size)) this.arrangement.reset()
    const active=this.active
    delete this.root.dataset.threeViews;for(const it of this.views)it.el.hidden=false
    if(this.single)this.maximize(this.single)
    for(const v of this.views){
      this.active=v.name
      this.orient(v.name)
      v.axes=planes[v.name];v.manualAxes=null;v.selectedAutoPlane=null;v.autoPlaneContact=null;v.gridKey=null;v.parallelDistance=null
      v.fixedLook=false;v.frustumShift=null;v.az=-.95;v.elev=.58
    }
    this.setActive(active)
    if(extents)this.fit()
    this.draw()
  }
  maximize(name) {
    const floating = this.arrangement?.floating.get(name)
    if (floating) { floating.popup.focus(); return }
    this.setActive(name)
    this.single = this.single === name ? null : name
    if (this.arrangement?.custom || this.arrangement?.floating.size) this.arrangement.apply()
    else {
      this.root.classList.toggle('single', !!this.single)
      this.views.forEach((v) => (v.el.hidden = !!this.single && v.name !== name))
    }
    this.draw()
  }
  setActive(name) {
    this.active = name
    for (const v of this.views) v.el.classList.toggle('active', v.name === name)
    this.hooks.active?.(this.views.find((v) => v.name === name).title.textContent,name)
    this.refreshSelectedAutoPlane()
    this.draw()
  }
  displayGroup(info, data) {
    const group = new T.Group()
    group.userData.id = info.id
    const lineMat = new T.LineBasicMaterial({ color: info.color })
    const meshMat = info.kind==='Hatch' ? new T.MeshBasicMaterial({color:info.color,side:T.DoubleSide}) : new T.MeshPhongMaterial({
      color: 0xd6dddd,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      shininess: 30,
    })
    const pointMat = new T.PointsMaterial({ color: info.color, size: 5, sizeAttenuation: false })
    // Pack disconnected paths into one draw call.
    const segments = []
    for (const path of data.paths)
      for (let i = 1; i < path.length; i++) segments.push(...path[i - 1], ...path[i])
    if (segments.length) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(segments, 3))
      group.add(new T.LineSegments(g, lineMat))
    }
    if(data.pickFrame){
      const guide=geometry(data.pickFrame)
      guide.setIndex([0,1,2,0,2,3])
      group.add(new T.Mesh(guide,new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,opacity:0,depthWrite:false})))
    }
    if (data.points.length) group.add(new T.Points(geometry(data.points), pointMat))
    for (const mesh of data.meshes) {
      if (!mesh.position.length || !mesh.index.length) continue
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(mesh.position, 3))
      g.setIndex(new T.BufferAttribute(Uint32Array.from(mesh.index), 1))
      if (mesh.uv?.length*3===mesh.position.length*2) g.setAttribute('uv',new T.BufferAttribute(
        mesh.uv instanceof Float32Array ? mesh.uv : Float32Array.from(mesh.uv),2))
      if (mesh.color) {
        const stride = mesh.alpha ? 4 : 3,
          colors = new Float32Array((mesh.color.length / 3) * stride)
        const linear = new T.Color()
        for (let i = 0; i < mesh.color.length / 3; i++) {
          const k = i * 3
          linear
            .setRGB(mesh.color[k], mesh.color[k + 1], mesh.color[k + 2], T.SRGBColorSpace)
            .toArray(colors, i * stride)
          if (mesh.alpha) colors[i * stride + 3] = mesh.alpha[i]
        }
        g.setAttribute('color', new T.BufferAttribute(colors, stride))
      }
      g.computeVertexNormals()
      if (mesh.normal) g.setAttribute('tracaMappingNormal',new T.BufferAttribute(mesh.normal,3))
      const shaded = info.kind === 'Mesh' ? toCreasedNormals(g, Math.PI / 5) : g
      if (mesh.triangleFaces) shaded.userData.mappingTopology={indices:mesh.index,faces:mesh.triangleFaces}
      const material = mesh.color ? meshMat.clone() : meshMat
      if (mesh.color) {
        material.vertexColors = true
        material.transparent = Boolean(mesh.alpha)
        material.color.set(0xffffff)
      }
      const o = new T.Mesh(shaded, material)
      o.userData.face = true
      o.userData.faceIndex = mesh.faceIndex ?? null
      o.userData.triangleFaces = mesh.triangleFaces
      o.userData.blockMemberId = mesh.blockMemberId
      o.userData.planar = Boolean(mesh.planar || info.kind==='Mesh')
      group.add(o)
      if (!segments.length) group.add(new T.LineSegments(new T.EdgesGeometry(g, 26), lineMat))
      if (shaded !== g) g.dispose()
    }
    if (!segments.length && !data.meshes.length) lineMat.dispose()
    if (!group.children.some((obj) => obj.material === meshMat)) meshMat.dispose()
    if (!data.points.length) pointMat.dispose()
    return group
  }
  graphPreview(items) {
    release(this.parametric)
    this.graphItems = items.map(({ data, color, style, material, count = 1 }) => {
      const info = { color: color || '#397d63', kind: 'Preview' }
      const picture=info.kind==='Surface'?pictureInfo(model,info.id):null
      const group = this.displayGroup(info, info.kind==='Curve'?displayedCurve(model,info.id,data):data)
      if(picture && picture.data){
        const material=new T.MeshBasicMaterial({map:new T.TextureLoader().load(picture.data,()=>this.draw()),side:T.DoubleSide,transparent:true,polygonOffset:true,polygonOffsetFactor:-2})
        material.userData.tracaPicture=true;material.map.colorSpace=T.SRGBColorSpace
        const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(picture.points.flat(),3));q.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));q.setIndex([0,1,2,0,2,3]);const image=new T.Mesh(q,material);image.userData.picture=true;group.add(image)
      }
      for (const obj of group.children)
        if (obj.userData.face) {
          if(style?.environmentMap){
            obj.userData.baseMaterial=obj.material
            obj.material=environmentMaterial(style.environmentMap,this.environmentTextures,()=>this.draw())
            continue
          }
          if (color) obj.material.vertexColors = false
          obj.material.color.set(obj.material.vertexColors ? 0xffffff : info.color)
          obj.material.transparent = true
          obj.material.opacity = obj.material.vertexColors ? 0.95 : 0.57
          if (material) {
            const setColor = (target,c) => {
              if (c && [c.r,c.g,c.b].every(Number.isFinite))
                target.setRGB(c.r/255,c.g/255,c.b/255,T.SRGBColorSpace)
            }
            setColor(obj.material.specular,material.specular)
            setColor(obj.material.emissive,material.emission)
            if (Number.isFinite(material.shine)) obj.material.shininess = 128 * Math.max(0,Math.min(1,material.shine))
            if (Number.isFinite(material.transparency)) obj.material.opacity = 1 - Math.max(0,Math.min(1,material.transparency))
            obj.material.transparent = obj.material.opacity < 1
            obj.material.depthWrite = !obj.material.transparent
          }
        } else if(style?.environmentMap) obj.visible=false
      this.parametric.add(group)
      return { group, info, data, style, count, bounds: new T.Box3().setFromObject(group) }
    })
    this.draw()
  }
  sync(model) {
    this.model = model
    this.viewportTextures?.bindDocument(model.doc)
    this.sunLight = readSunLight(model)
    this.safeFrame = readSafeFrame(model)
    this.backgrounds18=backgrounds18(model)
    this.constructionGuides=guideRows(model);this.guidesAutoHide=model.documentText('tracacad.guides.auto')==='1'
    const entries=model.entries()
    const references=model.worksessionReferences
    for (const ref of references?.values() || []) entries.push({...ref.info,id:ref.id,locked:true,reference:true})
    for(const v of this.views)v.hiddenObjects=hiddenInView(model,v.name,entries)
    this.displayGeometryRevision++
    release(this.solids)
    this.items.clear()
    this.track = null
    this.hoverSnap = null
    for (const info of entries.sort((a,b) => a.drawOrder-b.drawOrder)) {
      if (!info.visible) continue
      const reference=references?.get(info.id)
      const source=reference?.source || model, sourceInfo=reference?.info || info
      let data,plotted
      try {
        const geometry=geometryFor(source,sourceInfo.id,{subdBox:this.subdBox === true})
        const plottedGeometry=info.kind==='Curve' ? displayedCurve(source,sourceInfo.id,geometry) : geometry
        const scale=reference?.scale() ?? 1
        data=scaleGeometryData(geometry,scale)
        plotted=geometry===plottedGeometry ? data : scaleGeometryData(plottedGeometry,scale)
      } catch {
        data=plotted={paths:[],points:[],meshes:[],partial:true}
      }
      const picture=!reference && info.kind==='Surface' ? pictureInfo(model,info.id) : null
      const group = this.displayGroup(info, plotted)
      if(picture && picture.data){
        const material=new T.MeshBasicMaterial({map:new T.TextureLoader().load(picture.data,()=>this.draw()),side:T.DoubleSide,transparent:true,polygonOffset:true,polygonOffsetFactor:-2})
        material.userData.tracaPicture=true;material.map.colorSpace=T.SRGBColorSpace
        const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(picture.points.flat(),3));q.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));q.setIndex([0,1,2,0,2,3]);const image=new T.Mesh(q,material);image.userData.picture=true;group.add(image)
      }
      this.solids.add(group)
      const bounds = new T.Box3().setFromObject(group)
      const overrides=source.withObject(sourceInfo.id,(g,a)=>Object.fromEntries(this.views.map(v=>[v.name,a.getUserString('tracacad.display.'+v.name)]).filter(row=>row[1])))
      this.items.set(info.id,{group,info,data,plotted,plot:objectPlotStyle(source,sourceInfo),bounds,overrides,reference})
    }
    this.select(this.selection)
  }
  select(ids) {
    this.selection = new Set(ids)
    this.refreshSelectedAutoPlane()
    for (const [id, item] of this.items) {
      const selected = this.selection.has(id)
      const finish = this.settings.materials ? (item.finish ||= readMaterial(item.reference?.source || this.model,item.reference?.info || item.info)) : null
      item.group.renderOrder = selected && drawingObject(item.info.kind) ? 2147483648 : item.info.drawOrder || 0
      item.group.traverse((o) => {
        if (!o.material) return
        if(o.userData.baseMaterial)o.material=o.userData.baseMaterial
        if (item.info.kind==='Hatch') o.material.color.set(selected ? '#b16b14' : item.info.color)
        else if (o.userData.face && o.material.vertexColors)
          o.material.color.set(selected ? '#ffe5a5' : '#ffffff')
        else if (o.userData.face && finish && !selected) {
          o.material.color.setRGB(...finish.color,T.SRGBColorSpace)
          o.material.shininess = 12 + 145*(1-finish.roughness)
        } else if (o.userData.face)
          o.material.color
            .set(selected ? '#efd897' : item.info.color)
            .lerp(new T.Color('#e0e7e8'), selected ? 0.15 : 0.73)
        else o.material.color.set(selected ? '#b16b14' : item.info.locked && !item.info.reference ? '#a2aaad' : item.info.color)
      })
    }
    this.draw()
  }
  axes(name = this.active) {
    return this.views.find((v) => v.name === name).axes
  }
  orient(direction, relative = false) {
    const v = this.views.find((v) => v.name === this.active)
    const basis = relative ? v.axes : planes.Top
    const vector = (p) => V.add(V.add(V.mul(basis.x,p[0]), V.mul(basis.y,p[1])), V.mul(basis.n,p[2]))
    const axes = directions[direction]
    if (!axes) throw Error('Orientació desconeguda.')
    rememberViewport(this,v.name)
    v.frustumShift=null
    v.twoPoint=false
    v.orientation = direction
    v.cameraAxes = { x: vector(axes.x), y: vector(axes.y), n: vector(axes.n) }
    if (!relative) {
      v.camera = direction === 'Perspective' ? new T.PerspectiveCamera(36,1,0.01,10000) : new T.OrthographicCamera()
      if (direction !== 'Perspective') {
        v.axes=v.cameraAxes
        v.manualAxes=null
        v.selectedAutoPlane=null
      }
    }
    v.gridKey = null
    v.fixedLook = relative && v.camera.isPerspectiveCamera
    if (v.fixedLook) {
      const n = v.cameraAxes.n
      v.az = Math.atan2(n[1],n[0]); v.elev=Math.asin(Math.max(-1,Math.min(1,n[2])))
    } else if (direction === 'Perspective') { v.az = -0.95; v.elev = 0.58 }
    v.title.textContent = directionNames[direction] + (relative ? ' · Pla C' : '')
    this.setActive(v.name)
  }
  syncLinkedViewports(source) {
    if (!this.settings.linkedViewports || !source?.camera.isOrthographicCamera) return
    const sourceHeight = source.el.clientHeight || source.height
    if (!(sourceHeight > 0)) return
    for (const view of this.views) {
      if (view === source || view.lockedProjection || !view.camera.isOrthographicCamera) continue
      const height = view.el.clientHeight || view.height
      if (!(height > 0)) continue
      view.span = source.span * height / sourceHeight
      view.center.copy(source.center)
    }
  }
  fit(activeOnly = false, selectedOnly = false) {
    const b = new T.Box3()
    for (const [id,item] of this.items) if (!selectedOnly || this.selection.has(id)) b.union(item.bounds)
    if (!selectedOnly) for (const item of this.graphItems) b.union(item.bounds)
    if (selectedOnly && b.isEmpty()) throw Error('Selecciona almenys un objecte visible.')
    const size = b.getSize(new T.Vector3()), center = b.getCenter(new T.Vector3())
    const extent = (axis) => axis.reduce((sum,a,i) => sum + Math.abs(a)*size.getComponent(i), 0)
    for (const v of this.views) {
      if (v.lockedProjection || (activeOnly && v.name !== this.active)) continue
      rememberViewport(this,v.name)
      v.center.copy(center)
      const aspect = (v.width || 1) / (v.height || 1)
      const worldSize = b.isEmpty() ? 85 : v.camera.isPerspectiveCamera ?
        size.length() / Math.min(1,aspect) : Math.max(extent(v.cameraAxes.y),extent(v.cameraAxes.x)/aspect)
      v.span = Math.max(2,worldSize * 1.3)
      if(activeOnly)this.syncLinkedViewports(v)
    }
    this.draw()
  }
  camera(v) {
    const c = v.camera,
      aspect = v.width / v.height
    if (c.isOrthographicCamera) {
      c.left = (-v.span * aspect) / 2
      c.right = -c.left
      c.top = v.span / 2
      c.bottom = -c.top
      c.near = 0.01
      c.far = Math.max(1e5, v.span * 1000,2*(v.parallelDistance||0))
      c.up.copy(vec(v.cameraAxes.y))
      c.position.copy(v.center).addScaledVector(vec(v.cameraAxes.n), v.parallelDistance ?? c.far * 0.45)
    } else {
      const distance = v.span / (2 * Math.tan((c.fov * Math.PI) / 360))
      c.aspect = aspect
      c.near = Math.max(0.00001, distance / 2000)
      c.far = Math.max(1000, distance * 1000)
      if(v.fixedLook) c.up.copy(vec(v.cameraAxes.y))
      else c.up.set(0, 0, 1)
      c.position
        .copy(v.center)
        .addScaledVector(
          new T.Vector3(
            Math.cos(v.az) * Math.cos(v.elev),
            Math.sin(v.az) * Math.cos(v.elev),
            Math.sin(v.elev),
          ),
          distance,
        )
    }
    c.lookAt(v.center)
    c.updateProjectionMatrix()
    if(v.frustumShift) {
      const [x,y]=v.frustumShift
      if(c.isPerspectiveCamera) { c.projectionMatrix.elements[8]+=x; c.projectionMatrix.elements[9]+=y }
      else { c.projectionMatrix.elements[12]-=x; c.projectionMatrix.elements[13]-=y }
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
    c.updateMatrixWorld()
    if (this.oneView?.name === v.name) {
      const d=new T.Vector3().setFromMatrixColumn(c.matrixWorld,2).toArray()
      const next=oneViewPlane(d,this.oneView.named)
      if (v.axes !== next) {v.axes=next;v.gridKey=null}
    }
  }
  updateGrid(v) {
    const ax = v.axes,
      adaptive = gridStep((v.span * 6) / v.height),
      step = v.gridSpacing ? v.gridSpacing * Math.max(1,Math.ceil(adaptive / v.gridSpacing)) : adaptive,
      range = Math.min(
        180,
        Math.ceil(
          ((Math.max(v.width / v.height, 1) * v.span) / step) * (v.camera.isPerspectiveCamera ? 1.5 : 0.65),
        ) + 3,
      )
    const origin = ax.origin || [0,0,0], offset = v.center.clone().sub(vec(origin))
    const cx = Math.round(offset.dot(vec(ax.x)) / step),
      cy = Math.round(offset.dot(vec(ax.y)) / step)
    const dark = document.documentElement.dataset.theme === 'dark'
    const major = '#868c92', minor = '#969ba1'
    const key = [step, range, cx, cy, ax.x, ax.y, origin, this.settings.grid, dark].join('/')
    v.step = v.snapSpacing || v.gridSpacing || gridStep(v.span * 24 / v.height)
    if (key === v.gridKey) return
    v.gridKey = key
    release(v.grid)
    v.gridLines = []
    const point = (a, b) => V.add(origin,V.add(V.mul(ax.x, a * step), V.mul(ax.y, b * step)))
    const groups = new Map()
    const add = (a, b, color) => {
      if (!groups.has(color)) groups.set(color, [])
      groups.get(color).push(...a, ...b)
      v.gridLines.push([a, b, color])
    }
    const colorOf = (dir) => axesColors[dir.findIndex((x) => Math.abs(x) > 0.5)]
    const gridLine = (index, low, high, vertical) => {
      const at = j => vertical ? point(index,j) : point(j,index)
      const color = index % 5 === 0 ? major : minor
      if (index !== 0 || high <= 0) return add(at(low),at(high),color)
      if (low < 0) add(at(low),at(0),color)
      add(at(Math.max(0,low)),at(high),colorOf(vertical ? ax.y : ax.x))
    }
    if (this.settings.grid) {
      for (let i = -range; i <= range; i++) {
        gridLine(cx+i,cy-range,cy+range,true)
        gridLine(cy+i,cx-range,cx+range,false)
      }
    }
    for (const [color, values] of groups) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(values, 3))
      const line = new T.LineSegments(g, new T.LineBasicMaterial({ color, depthWrite: false }))
      line.renderOrder = -2
      v.grid.add(line)
    }
  }
  draw() {
    if (!this.frame && !this.suspendRedraw)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.renderAll()
      })
  }
  prepareCamera(v) {
    const w=v.el.clientWidth,h=v.el.clientHeight
    if(w<1||h<1)return false
    if(v.width!==w||v.height!==h){
      v.width=w;v.height=h
      v.renderer?.setSize(w,h,false)
      const dpr=Math.min(v.el.ownerDocument.defaultView.devicePixelRatio||1,2)
      v.hud.width=Math.round(w*dpr);v.hud.height=Math.round(h*dpr)
    }
    this.camera(v)
    return true
  }
  renderAll() {
    for (const v of this.views) {
      if (v.el.hidden || !this.prepareCamera(v)) continue
      this.updateGrid(v)
      drawBackground18(this,v)
      renderView(this,v)
      this.overlay(v)
      if (this.namedPlanePicker) this.positionNamedPlaneMarkers(v)
      const resolution = this.renderResolution?.()
      updateViewportSafeFrame(v, v.name===this.active && this.safeFrame, resolution)
    }
    this.afterRender?.()
  }
  showNamedPlanePicker(records, choose) {
    const picker={records,choose}
    this.namedPlanePicker=picker
    this.draw()
    return ()=>{
      if (this.namedPlanePicker!==picker) return
      this.namedPlanePicker=null
      for (const v of this.views) {
        v.planeMarkers?.group.remove()
        v.planeMarkers=null
      }
      this.draw()
    }
  }
  positionNamedPlaneMarkers(v) {
    const picker=this.namedPlanePicker
    if (v.planeMarkers?.picker!==picker) {
      v.planeMarkers?.group.remove()
      const group=v.el.ownerDocument.createElement('div')
      group.className='named-plane-markers'
      const markers=picker.records.map(record=>{
        const button=group.ownerDocument.createElement('button')
        button.className='named-plane-marker'
        button.type='button'
        button.title=record.name
        const x=group.ownerDocument.createElement('span'), y=group.ownerDocument.createElement('span')
        x.className='named-plane-axis named-plane-x'
        y.className='named-plane-axis named-plane-y'
        x.ariaHidden=y.ariaHidden='true'
        button.append(x,y,record.name)
        button.onclick=()=>{
          this.setActive(v.name)
          picker.choose(record.name,v.name)
        }
        group.append(button)
        return {button,record,axes:[x,y]}
      })
      v.el.append(group)
      v.planeMarkers={group,markers,picker}
    }
    for (const {button,record,axes} of v.planeMarkers.markers) {
      const o=this.screen(v,record.origin)
      button.hidden=!Number.isFinite(o.x+o.y+o.z) || Math.abs(o.z)>1 ||
        o.x<0 || o.y<0 || o.x>v.width || o.y>v.height
      if (button.hidden) continue
      button.style.left=o.x+'px'
      button.style.top=o.y+'px'
      for (const [i,axis] of [record.x,record.y].entries()) {
        const q=this.screen(v,V.add(record.origin,V.mul(axis,v.span*0.02)))
        const dx=q.x-o.x,dy=q.y-o.y
        axes[i].hidden=!Number.isFinite(dx+dy)||Math.hypot(dx,dy)<0.3
        axes[i].style.transform='rotate('+Math.atan2(dy,dx)+'rad)'
      }
    }
  }
  screen(v, p) {
    const q = vec(p).project(v.camera)
    return { x: ((q.x + 1) * v.width) / 2, y: ((1 - q.y) * v.height) / 2, z: q.z }
  }
  viewProjection(name=this.active) {
    const v=this.views.find(v=>v.name===name) ?? this.views.find(v=>v.name===this.active)
    this.camera(v)
    const camera=v.camera, basis=i=>new T.Vector3().setFromMatrixColumn(camera.matrixWorld,i).normalize().toArray()
    return {x:basis(0),y:basis(1),n:basis(2),origin:v.center.toArray(),eye:camera.position.toArray(),
      distance:camera.position.distanceTo(v.center),perspective:Boolean(camera.isPerspectiveCamera)}
  }
  overlay(v) {
    const c = v.hud.getContext('2d'),
      dpr = v.hud.width / v.width
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, v.width, v.height)
    const line = (a, b, color, width = 1) => {
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(b.x, b.y)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
    drawCameraWidgets(this,v,c,line)
    if (this.boxEditPaths?.length) {
      c.save()
      c.setLineDash([5,4])
      for (const [a,b] of this.boxEditPaths) {
        const first=this.screen(v,a), last=this.screen(v,b)
        if (Math.abs(first.z)<=1 && Math.abs(last.z)<=1) line(first,last,'#b77924',1.25)
      }
      c.restore()
    }
    const walking=isWalking(v)
    v.el.toggleAttribute('data-walk-about',walking)
    if(walking){
      const x=v.width/2,y=v.height/2
      for(const [color,width] of [['#172f35',3],['#e1f4ef',1]]){
        line({x:x-8,y},{x:x+8,y},color,width)
        line({x,y:y-8},{x,y:y+8},color,width)
      }
    }
    if(!this.guidesAutoHide || this.hooks.drawing()){
      c.save();c.setLineDash([8,5]);for(const g of this.constructionGuides||[]){const mid=V.add(g.a,V.mul(g.d,V.dot(V.sub(v.center.toArray(),g.a),g.d)));line(this.screen(v,V.sub(mid,V.mul(g.d,3*v.span))),this.screen(v,V.add(mid,V.mul(g.d,3*v.span))),'#7c9c96',1)}c.restore()
    }
    const print=printDisplayMode(this.model)
    if(print.on){
      const kernel=this.model.subdKernel
      const unitSystem=kernel&&Object.values(kernel.UnitSystem).find(unit=>unit?.value===this.model.settings.modelUnitSystem.value)
      const units=unitSystem?kernel.RhinoMath.unitScale(kernel.UnitSystem.Millimeters,unitSystem):1
      for(const [id,item] of this.items){
        if(v.hiddenObjects?.has(id)||item.plot.width<0)continue
        const col=this.selection.has(id)?'#ac6817':print.color==='print'?item.plot.color:item.info.color
        const cuts=this.planesFor(v,id)
        const widthAt=p=>{
          if(item.plot.width===0)return 1
          const w=new T.Vector3(...p)
          const d=v.camera.isPerspectiveCamera?Math.max(v.camera.near,-w.applyMatrix4(v.camera.matrixWorldInverse).z):null
          const span=d===null?(v.camera.top-v.camera.bottom)/v.camera.zoom:2*d*Math.tan(v.camera.fov*Math.PI/360)/v.camera.zoom
          return Math.max(1,units*print.scale*item.plot.width*v.height/span)
        }
        const paths=[...item.plotted.paths]
        if(!paths.length)for(const child of item.group.children){
          if(!child.isLineSegments)continue
          const p=child.geometry.attributes.position
          for(let i=0;i+1<p.count;i+=2)paths.push([
            [p.getX(i),p.getY(i),p.getZ(i)],[p.getX(i+1),p.getY(i+1),p.getZ(i+1)]
          ])
        }
        for(const path of paths)for(let i=1;i<path.length;i++){
          const segment=sectionSegment(cuts,path[i-1],path[i])
          if(!segment)continue
          const [p,q]=segment.map(p=>this.screen(v,p))
          if(Math.abs(p.z)<=1&&Math.abs(q.z)<=1)line(p,q,col,widthAt(segment[0]))
        }
        c.fillStyle=col
        for(const p of item.data.points){
          if(!kept(cuts,p))continue
          const q=this.screen(v,p),size=Math.max(4,widthAt(p))
          if(Math.abs(q.z)<=1)c.fillRect(q.x-size/2,q.y-size/2,size,size)
        }
      }
    }
    if (!v.renderer) {
      for (const [a, b, col] of v.gridLines) line(this.screen(v, a), this.screen(v, b), col)
      for (const [id, item] of [...this.items, ...this.graphItems.map((it) => [null, it])]) {
        if(v.hiddenObjects?.has(id)||print.on&&id)continue
        const col = this.selection.has(id) ? '#ac6817' : item.info.color
        const cuts = this.planesFor(v,id)
        for (const path of item.style?.['Display·Dashes'] ? [] : item.data.paths) {
          for (let i = 1; i < path.length; i++) {
            const segment = sectionSegment(cuts, path[i-1],path[i])
            if (segment) line(this.screen(v,segment[0]),this.screen(v,segment[1]), col,1.4)
          }
        }
        for (const p of item.data.points) {
          if (!kept(cuts,p)) continue
          const q = this.screen(v, p)
          c.fillStyle = col
          c.fillRect(q.x - 2, q.y - 2, 4, 4)
        }
        if (!item.data.paths.length)
          for (const mesh of item.data.meshes)
            for (let i = 0; i < mesh.index.length; i += 3) {
              const world = Array.from(mesh.index.slice(i, i + 3), j => Array.from(mesh.position.slice(3*j,3*j+3)))
              const pts = sectionPolygon(cuts,world).map(p => this.screen(v,p))
              for (let j = 0; j < pts.length; j++) line(pts[j], pts[(j+1)%pts.length],col)
            }
      }
      for (const path of this.previewPaths || [])
        for (let i = 1; i < path.length; i++)
          line(this.screen(v, path[i - 1]), this.screen(v, path[i]), '#bf7724', 1.5)
      if (!print.on) for (const { id, color, width, segments } of v.sectionEdgePaths || []) {
        for (const [a,b] of segments)
          line(this.screen(v,a),this.screen(v,b),this.selection.has(id) ? '#ac6817' : color,width ?? 1.4)
      }
    }
    // WebGL line width is normally fixed at one pixel. Use a two-tone
    // screen-space outline for picked curves, regardless of layer colour.
    if (!print.on && this.selection.size) {
      c.save()
      c.lineJoin = c.lineCap = 'round'
      c.beginPath()
      for (const id of this.selection) {
        const item = this.items.get(id)
        if (!['Curve','Point','PointSet'].includes(item?.info.kind) || v.hiddenObjects?.has(id)) continue
        const cuts = this.planesFor(v, id), delta = item.group.position.toArray()
        for(const p of item.plotted.points){
          const world=V.add(p,delta), q=this.screen(v,world)
          if(!kept(cuts,world)||Math.abs(q.z)>1||!Number.isFinite(q.x+q.y))continue
          c.moveTo(q.x+5,q.y)
          c.arc(q.x,q.y,5,0,Math.PI*2)
        }
        for (const path of item.plotted.paths) {
          let previous
          for (let i = 1; i < path.length; i++) {
            const segment = sectionSegment(cuts, V.add(path[i-1], delta), V.add(path[i], delta))
            if (!segment) { previous = null; continue }
            const [a, b] = segment.map(p => this.screen(v, p))
            if (Math.abs(a.z) > 1 || Math.abs(b.z) > 1 ||
                !Number.isFinite(a.x + a.y + b.x + b.y)) { previous = null; continue }
            if (previous?.x !== a.x || previous?.y !== a.y) c.moveTo(a.x, a.y)
            c.lineTo(b.x, b.y)
            previous = b
          }
        }
      }
      c.strokeStyle = '#182522';c.lineWidth = 4;c.stroke()
      c.strokeStyle = '#ffdb55';c.lineWidth = 2;c.stroke()
      c.restore()
    }
    for (const item of [...this.items.values(), ...this.graphItems])
      for (const label of item.data.labels || []) {
        if (v.hiddenObjects?.has(item.info.id) || print.on&&item.plot?.width<0 || !kept(this.planesFor(v,item.info.id),label.p)) continue
        const o = this.screen(v, label.p)
        c.save()
        c.fillStyle = print.on&&print.color==='print'&&item.plot ? item.plot.color : label.color || item.info.color
        if (label.x && label.y && label.height > 0) {
          const x = this.screen(v, V.add(label.p, V.mul(label.x, label.height)))
          const y = this.screen(v, V.add(label.p, V.mul(label.y, label.height)))
          c.transform(
            (x.x - o.x) / 100,
            (x.y - o.y) / 100,
            (o.x - y.x) / 100,
            (o.y - y.y) / 100,
            o.x,
            o.y,
          )
          const justify = label.justification || 5
          if(label.gdt){
            c.scale(.1,.1)
            c.fill(label.path2d??=new Path2D(label.gdt.d),'evenodd')
            c.restore()
            continue
          }
          const family=label.font ? JSON.stringify(String(label.font).slice(0,160))+', sans-serif' : '-apple-system, sans-serif'
          c.font=(label.italic?'italic ':'')+(label.bold?'bold ':'')+'100px '+family
          c.textAlign = ['left', 'center', 'right'][(justify - 1) % 3]
          const lines=String(label.text).split(/\r?\n/), a=label.verticalAlign
          if(Number.isInteger(a)&&a>=0&&a<=6) {
            const metrics=c.measureText('Hg'), ascent=metrics.actualBoundingBoxAscent||75, descent=metrics.actualBoundingBoxDescent||20
            const span=(lines.length-1)*115, offset=[ascent,(ascent-descent)/2,0,(ascent-descent-span)/2,(ascent-descent)/2-span,-span,-span-descent][a]
            c.textBaseline='alphabetic'
            lines.forEach((text,i)=>c.fillText(text,0,offset+i*115))
          }else{
            c.textBaseline = ['bottom', 'middle', 'top'][Math.floor((justify - 1) / 3)]
            lines.forEach((text,i)=>c.fillText(text,0,i*115))
          }
        } else {
          c.font = '12px -apple-system, sans-serif'
          c.fillText(label.text, o.x + 3, o.y - 4)
        }
        c.restore()
      }
    const origin = this.screen(v, v.center.toArray()),
      anchor = { x: 36, y: v.height - 36 }
    c.font = '10px -apple-system, sans-serif'
    c.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const tip = v.center.clone()
      tip.setComponent(i, tip.getComponent(i) + v.span * 0.06)
      const q = this.screen(v, tip.toArray()),
        dx = q.x - origin.x,
        dy = q.y - origin.y,
        length = Math.hypot(dx, dy)
      if (length < 0.5) continue
      const end = { x: anchor.x + (dx / length) * 19, y: anchor.y + (dy / length) * 19 }
      const axisColor = this.settings.colorblind ? OKABE_ITO_AXES[i] : '#73777a'
      line(anchor, end, axisColor, this.settings.colorblind ? 1.8 : 0.8)
      c.fillStyle = this.settings.colorblind ? OKABE_ITO_AXES[i] : '#5e6367'
      c.fillText(this.settings.colorblind ? 'XYZ'[i] : 'xyz'[i], end.x + 2, end.y + 2)
    }
    if (this.trackingLine?.view === v.name && this.settings.tracking) {
      const [a,b] = this.trackingLine.points.map(p=>this.screen(v,p))
      c.save(); c.setLineDash([4,3]); line(a,b,'#156b78'); c.restore()
    }
    if (this.hoverSnap?.view === v.name && this.settings.snapCursor!==false && this.hooks.drawing()) {
      const h = this.hoverSnap, p = this.screen(v,h.point)
      c.save()
      c.strokeStyle = '#174f69'; c.lineWidth = 1.5
      c.strokeRect(p.x-4,p.y-4,8,8)
      c.font = '11px -apple-system,sans-serif'
      const label = snapModes[h.kind] || 'Alineat'
      c.fillStyle = '#f2f7f1'; c.fillRect(p.x+7,p.y-16,c.measureText(label).width+7,15)
      c.fillStyle = '#234c58'; c.fillText(label,p.x+10,p.y-5)
      c.restore()
    }
    for(const it of this.graphItems){
      if(it.style?.orderArrow) for(const path of it.data.paths) {
        if(path.length<2)continue
        const a=this.screen(v,path[0]),b=this.screen(v,path.at(-1)), f=it.style.orderArrow==='middle'?.6:1
        const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
        if(d<1||Math.abs(a.z)>1||Math.abs(b.z)>1)continue
        const ux=dx/d,uy=dy/d,tip={x:a.x+dx*f,y:a.y+dy*f},len=Math.min(9,d*.22)
        for(const sign of [-1,1])line(tip,{x:tip.x-len*(ux+sign*uy*.45),y:tip.y-len*(uy-sign*ux*.45)},it.info.color,1.5)
      }
      const width=it.style?.['Display·Stroke'], symbol=it.style?.['Display·Symbol']
      const dashes=it.style?.['Display·Dashes']
      if(Array.isArray(dashes) && dashes.length){
        const cuts=this.planesFor(v,null)
        c.save();c.setLineDash(dashes);c.strokeStyle=it.info.color;c.lineWidth=Math.min(64,Math.max(1,width||1))
        for(const path of it.data.paths){
          c.beginPath()
          let previous=null
          for(let i=1;i<path.length;i++){
            const clipped=sectionSegment(cuts,path[i-1],path[i])
            if(!clipped){previous=null;continue}
            const [a,b]=clipped.map(p=>this.screen(v,p))
            if(Math.abs(a.z)>1||Math.abs(b.z)>1){previous=null;continue}
            if(!previous || Math.hypot(a.x-previous.x,a.y-previous.y)>1e-4)c.moveTo(a.x,a.y)
            c.lineTo(b.x,b.y);previous=b
          }
          c.stroke()
        }
        c.restore()
      } else if(Number.isFinite(width)&&width>0) for(const path of it.data.paths)
        for(let i=1;i<path.length;i++){const a=this.screen(v,path[i-1]),b=this.screen(v,path[i]);if(Math.abs(a.z)<=1 && Math.abs(b.z)<=1)line(a,b,it.info.color,Math.min(width,64))}
      const size=it.style?.['Display·Size'], angle=it.style?.['Display·SymbolAngle']
      if(symbol!=null||size!=null||angle!=null) for(const p of it.data.points){
        const pos=this.screen(v,p)
        if(Math.abs(pos.z)<=1)drawGH2Point(c,pos,symbol??'square',it.info.color,size,angle?.radians??angle)
      }
    }
    v.analysisGrips = []
    const annotations = this.hooks.overlayGeometry?.()
    const continuity=this.edgeContinuity19
    const showEdges=continuity&&this.model?.doc===continuity.doc&&this.model.revision===continuity.revision
    for (const path of [...(annotations?.paths || []),...(showEdges?continuity.paths:[])]) {
      for (let i=1; i<path.points.length; i++) {
        const a=this.screen(v,path.points[i-1]), b=this.screen(v,path.points[i])
        if (a.z>=-1 && a.z<=1 && b.z>=-1 && b.z<=1) line(a,b,path.color,1.6)
      }
    }
    for (const marker of annotations?.points || []) {
      const actual=this.drag?.kind==='analysis' && this.drag.marker?.grip===marker.grip && this.drag.destination
      const p=this.screen(v,actual || marker.p)
      if (p.z < -1 || p.z > 1) continue
      c.fillStyle=marker.color; c.fillRect(p.x-3,p.y-3,6,6)
      if (marker.grip) v.analysisGrips.push({...p,...marker})
    }
    v.handles = []
    if (this.controls && !this.hooks.drawing()) {
      const screen = this.controls.points.map((p, i) =>
        this.screen(
          v,
          this.drag?.kind === 'control' && this.drag.index === i && this.drag.destination
            ? this.drag.destination
            : p,
        ),
      )
      c.save()
      c.setLineDash([4, 3])
      for (let i = 1; i < screen.length; i++) line(screen[i - 1], screen[i], '#906a44')
      c.restore()
      screen.forEach((p, i) => {
        c.fillStyle = i === this.controls.index ? '#c57626' : '#fbfbef'
        c.strokeStyle = '#936020'
        c.lineWidth = 1.5
        c.fillRect(p.x - 3.5, p.y - 3.5, 7, 7)
        c.strokeRect(p.x - 3.5, p.y - 3.5, 7, 7)
        v.handles.push({ ...p, index: i })
      })
    }
    v.gizmo = []
    if (this.settings.gumball && this.selection.size && !this.hooks.drawing()) {
      const b = new T.Box3()
      for (const id of this.selection) {
        const it = this.items.get(id)
        if (it) b.union(it.bounds)
      }
      if (!b.isEmpty()) {
        const center = this.gumball18?.origin?vec(this.gumball18.origin):b.getCenter(new T.Vector3())
        const directions=gumballAxes(this,v)
        if (this.drag?.kind === 'gizmo') center.add(vec(this.drag.delta || [0, 0, 0]))
        const from = this.screen(v, center.toArray())
        const gumballPalette = this.settings.colorblind ? OKABE_ITO_AXES : axesColors
        for (let i = 0; i < 3; i++) {
          const end = center.clone()
          end.addScaledVector(vec(directions[i]),v.span*.12)
          const to = this.screen(v, end.toArray())
          if (Math.hypot(from.x - to.x, from.y - to.y) < 5) continue
          line(from, to, gumballPalette[i], 2.5)
          c.fillStyle = gumballPalette[i]
          c.beginPath()
          c.arc(to.x, to.y, 4, 0, Math.PI * 2)
          c.fill()
          if (this.settings.colorblind) {
            c.save()
            c.font = 'bold 11px -apple-system, sans-serif'
            c.fillStyle = gumballPalette[i]
            c.fillText('XYZ'[i], to.x + 6, to.y + 4)
            c.restore()
          }
          v.gizmo.push({ i,dir:directions[i], from, to, unit: v.span * 0.12 })
        }
      }
    }
    if (this.keyboardCursor?.on && v.name === this.active) {
      const { x, y } = this.keyboardCursor
      c.save()
      c.strokeStyle = '#ffffff'
      c.lineWidth = 3
      c.beginPath()
      c.arc(x, y, 8, 0, Math.PI * 2)
      c.moveTo(x - 13, y); c.lineTo(x - 4, y)
      c.moveTo(x + 4, y); c.lineTo(x + 13, y)
      c.moveTo(x, y - 13); c.lineTo(x, y - 4)
      c.moveTo(x, y + 4); c.lineTo(x, y + 13)
      c.stroke()
      c.strokeStyle = '#0d5c94'
      c.lineWidth = 1.6
      c.stroke()
      c.restore()
    }
    const modeLabel = displayNames[v.displayMode || (v.shade ? 'Shaded' : 'Wireframe')] || 'Filferro'
    v.el.setAttribute(
      'aria-description',
      `${v.title.textContent} · ${modeLabel} · enquadrament ${Math.round(v.span * 100) / 100}`,
    )
    if (this.drag?.v === v && this.drag.kind === 'box' && this.drag.moved) {
      const { start, last } = this.drag
      c.strokeStyle = '#3d7d82'
      c.fillStyle = '#497e841d'
      c.lineWidth = 1
      c.fillRect(start.x, start.y, last.x - start.x, last.y - start.y)
      c.strokeRect(start.x, start.y, last.x - start.x, last.y - start.y)
    }
  }
  meshPoint(v,pos) {
    if(!this.meshConstraint || !this.items.has(this.meshConstraint.id)) return null
    const hit=surfaceHit(this,v,pos,id=>id===this.meshConstraint.id)
    if(!hit)return null
    const n=vec(hit.normal)
    if(n.dot(v.camera.getWorldDirection(new T.Vector3()))>0)n.negate()
    return vec(hit.point).addScaledVector(n,this.meshConstraint.offset)
  }
  world(v, pos, snap = true) {
    if(snap && this.meshConstraint && this.hooks.drawing()) {const onMesh=this.meshPoint(v,pos);if(onMesh)return onMesh}
    const c = v.camera,
      ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((pos.x / v.width) * 2 - 1, 1 - (pos.y / v.height) * 2), c)
    const reference=snap && this.hooks.pointReference?.()
    const constrain = q => reference && this.model
      ? q.fromArray(referencePoint20(this.model,reference,q.toArray(),{origin:ray.ray.origin.toArray(),direction:ray.ray.direction.toArray()}))
      : q
    if (snap && this.settings.autoPlane && !this.hooks.base() && !this.drag && v.camera.isPerspectiveCamera)
      this.autoPlane(v,ray)
    const ax = v.axes, origin = ax.origin || [0,0,0], n = vec(ax.n)
    const base = this.hooks.base()
    const elevation = this.settings.planar && base ? vec(base).dot(n) : vec(origin).dot(n)
    const plane = new T.Plane(n, -elevation), p = new T.Vector3()
    if (!ray.ray.intersectPlane(plane,p)) p.copy(v.center)
    if (!snap) return p
    this.hoverSnap = null
    this.trackingLine = null
    if ((this.onceSnap !== null || this.settings.osnap) && this.model) {
      const modes = this.onceSnap === null ? this.snapModes : new Set(this.onceSnap ? [this.onceSnap] : [])
      const nearby = []
      if (modes.size) for (const item of this.items.values()) {
        const locked=item.info.reference ? item.info.referenceLocked : item.info.locked
        if(v.hiddenObjects?.has(item.info.id)||(locked&&this.settings.snapLocked===false))continue
        const inBounds=this.inSnapAperture(v,item.bounds,pos)
        if (!inBounds && !(modes.has('center') && item.info.kind==='Curve')) continue
        if (!item.snaps) item.snaps=objectSnapData(this.model,item.info,item.data)
        const snapScale = this.settings.pickScale || 1
        if (inBounds || item.snaps.center.some(c=>{
          const q=this.screen(v,c);return Math.hypot(q.x-pos.x,q.y-pos.y)<10*snapScale
        })) {
          const cuts=this.planesFor(v,item.info.id)
          nearby.push(cuts.length ? {...item.snaps, accepts:p=>kept(cuts,p)} : item.snaps)
        }
      }
      const hit = findObjectSnap(nearby, modes, pos, q=>this.screen(v,q), base, ax, this.model.settings.modelAbsoluteTolerance || 1e-6)
      if (hit) {
        p.copy(vec(hit.point))
        if (this.settings.project) p.addScaledVector(n,elevation-p.dot(n))
        this.hoverSnap = {kind:hit.kind,point:p.toArray(),view:v.name}
        if (this.settings.tracking && hit.kind!=='near') {
          const now=performance.now()
          if(!this.trackCandidate || V.dist(this.trackCandidate.point,hit.point)>1e-7) {
            const candidate={point:hit.point,time:now}
            this.trackCandidate=candidate
            clearTimeout(this.trackTimer)
            this.trackTimer=setTimeout(()=>{
              if(this.settings.tracking && this.trackCandidate===candidate) { this.track=candidate.point; this.draw() }
            },235)
          }
          if(now-this.trackCandidate.time>=220) this.track=hit.point
        }
        return constrain(p)
      }
    }
    this.trackCandidate=null
    if(this.settings.tracking && this.track) {
      const ref=vec(this.track), d=p.clone().sub(ref)
      let nearest=null, distance=7
      for(const axis of [ax.x,ax.y]) {
        const q=ref.clone().addScaledVector(vec(axis),d.dot(vec(axis)))
        const screen=this.screen(v,q.toArray()), dist=Math.hypot(pos.x-screen.x,pos.y-screen.y)
        if(dist<distance){distance=dist;nearest=q}
      }
      if(nearest){this.trackingLine={view:v.name,points:[this.track,nearest.toArray()]};return constrain(nearest)}
    }
    if(snap&&this.settings.osnap&&this.hooks.drawing()){
      let best=9,pick;for(const g of this.constructionGuides||[]){const q=V.add(g.a,V.mul(g.d,V.dot(V.sub(p.toArray(),g.a),g.d))),pt=this.screen(v,q),d=Math.hypot(pt.x-pos.x,pt.y-pos.y);if(d<best){pick=q;best=d}}
      if(pick)return constrain(vec(pick))
    }
    if (this.settings.snap) {
      const from = p.clone().sub(vec(origin))
      p.copy(vec(origin))
        .addScaledVector(vec(ax.x),Math.round(from.dot(vec(ax.x))/v.step)*v.step)
        .addScaledVector(vec(ax.y),Math.round(from.dot(vec(ax.y))/v.step)*v.step)
        .addScaledVector(n,elevation-vec(origin).dot(n))
    }
    if (base && this.settings.ortho && this.hooks.usesOrtho?.() !== false) {
      const d = p.clone().sub(vec(base)),
        x = d.dot(vec(ax.x)),
        y = d.dot(vec(ax.y))
      const step=(this.settings.orthoAngle||90)*Math.PI/180,a=Math.round(Math.atan2(y,x)/step)*step
      const dir=vec(ax.x).multiplyScalar(Math.cos(a)).addScaledVector(vec(ax.y),Math.sin(a))
      p.copy(vec(base)).addScaledVector(dir,d.dot(dir))
    }
    return constrain(p)
  }
  restoreAutoPlanes() {
    for(const v of this.views) {
      v.selectedAutoPlane=null
      if(v.manualAxes) {v.axes=v.manualAxes;v.manualAxes=null;v.gridKey=null}
    }
    this.draw()
  }
  refreshSelectedAutoPlane() {
    if(!this.settings.autoPlane || !this.model || this.hooks.base?.()) return
    const v=this.views.find(view=>view.name===this.active)
    if(!v)return
    const id=this.selection.size===1?[...this.selection][0]:null
    for(const other of this.views) if(other!==v && other.selectedAutoPlane && other.selectedAutoPlane!==id){
      other.selectedAutoPlane=null
      if(other.manualAxes&&!this.settings.autoPlaneSticky){other.axes=other.manualAxes;other.manualAxes=null;other.gridKey=null}
    }
    const item=this.items.get(id)
    const basis=v.manualAxes||v.axes
    let fit=null
    if(item&&!item.reference&&!item.info.locked&&!v.hiddenObjects?.has(id)){
      // An unsupported, singular or otherwise invalid face must not block selection.
      try{ fit=planeFromAutoSelection(this.model,id,basis,v.autoPlaneContact) }catch{}
    }
    if(fit&&v.camera.isOrthographicCamera&&
      Math.abs(V.dot(fit.n,v.camera.getWorldDirection(new T.Vector3()).toArray()))<Math.sin(Math.PI/12))fit=null
    if(fit){
      const offset=V.dot(V.sub(fit.origin,basis.origin||[0,0,0]),basis.n)
      const same=Math.abs(V.dot(fit.n,basis.n))>1-1e-9 &&
        Math.abs(offset)<Math.max(1e-8,this.model.settings.modelAbsoluteTolerance)
      if(!same){
        v.manualAxes=basis;v.axes=fit;v.selectedAutoPlane=id;v.gridKey=null
        return
      }
    }
    if(v.selectedAutoPlane){
      v.selectedAutoPlane=null
      if(v.manualAxes&&!this.settings.autoPlaneSticky){v.axes=v.manualAxes;v.manualAxes=null;v.gridKey=null}
    }
  }
  autoPlane(v,ray) {
    if(v.selectedAutoPlane)return
    const candidates=[]
    for(const {info,group} of this.items.values()) if(!info.locked)
      for(const o of group.children) if(o.userData.planar)candidates.push(o)
    const hit=visibleRayHit(ray.intersectObjects(candidates,false),this,v)
    if(!hit) {
      if(this.settings.autoPlaneSticky)return
      if(v.manualAxes){v.axes=v.manualAxes;v.manualAxes=null;v.gridKey=null;this.draw()}
      return
    }
    const n=hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    if(n.dot(ray.ray.direction)>0)n.negate()
    const basis=v.manualAxes||v.axes
    if(!v.manualAxes)v.manualAxes=basis
    const x=vec(Math.abs(n.dot(vec(basis.x)))<.95?basis.x:basis.y).projectOnPlane(n).normalize()
    const origin=vec(basis.origin||[0,0,0])
    origin.addScaledVector(n,hit.point.clone().sub(origin).dot(n))
    if(V.dist(v.axes.n,n.toArray())<1e-8 && V.dist(v.axes.origin||[0,0,0],origin.toArray())<1e-7)return
    v.axes={x:x.toArray(),y:n.clone().cross(x).toArray(),n:n.toArray(),origin:origin.toArray()}
    v.gridKey=null;this.draw()
  }
  inSnapAperture(v,bounds,pos) {
    if(bounds.isEmpty()) return false
    const pad = 11 * (this.settings.pickScale || 1)
    const corners=[]
    for(let i=0;i<8;i++) corners.push(this.screen(v,['x','y','z'].map((k,j)=>i&(1<<j)?bounds.max[k]:bounds.min[k])))
    if(corners.some(p=>p.z< -1)) return true
    const x=corners.map(p=>p.x), y=corners.map(p=>p.y)
    return pos.x>=Math.min(...x)-pad && pos.x<=Math.max(...x)+pad && pos.y>=Math.min(...y)-pad && pos.y<=Math.max(...y)+pad
  }
  canPick(info) {
    const locked=info.reference ? info.referenceLocked : info.locked
    return !locked && (!this.selectionKinds.size || this.selectionKinds.has(info.kind))
  }
  activateTab(name) {
    const floating = this.arrangement?.floating.get(name)
    if (floating) {floating.popup.focus(); this.setActive(name); return}
    if (this.single && this.single!==name) this.maximize(name)
    else this.setActive(name)
  }
  focusPoints(points) {
    if (!points?.length) return
    const v=this.views.find(view=>view.name===this.active), b=new T.Box3().setFromPoints(points.map(vec))
    v.center.copy(b.getCenter(new T.Vector3()))
    v.span=Math.max(.02,b.getSize(new T.Vector3()).length()*1.25/Math.min(1,v.width/v.height))
    this.syncLinkedViewports(v)
    this.draw()
  }
  capturePNG(width,height) {
    this.renderAll()
    const v=this.views.find(item=>item.name===this.active)
    const pixelRatio=v.renderer?.getPixelRatio()
    const resize=Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0
    try {
    if (resize) {
      v.width=width;v.height=height;v.hud.width=width;v.hud.height=height
      v.renderer?.setPixelRatio(1);v.renderer?.setSize(width,height,false)
      this.camera(v);this.updateGrid(v);this.overlay(v)
    }
    const canvas=document.createElement('canvas')
    canvas.width=v.hud.width; canvas.height=v.hud.height
    const c=canvas.getContext('2d')
    c.fillStyle=getComputedStyle(v.el).backgroundColor
    c.fillRect(0,0,canvas.width,canvas.height)
    if(v.renderer) {
      renderView(this,v)
      c.drawImage(v.renderer.domElement,0,0,canvas.width,canvas.height)
    }
    c.drawImage(v.hud,0,0)
    return canvas.toDataURL('image/png').split(',')[1]
    } finally {
      if (resize) { v.width=0;v.gridKey=null;v.renderer?.setPixelRatio(pixelRatio);this.renderAll() }
    }
  }
  hit(v, pos, faceOnly=false, contact=false) {
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((pos.x / v.width) * 2 - 1, 1 - (pos.y / v.height) * 2), v.camera)
    const ps = this.settings.pickScale || 1
    ray.params.Line.threshold = (v.span / v.height) * 6 * ps
    ray.params.Points.threshold = (v.span / v.height) * 7 * ps
    const pick = []
    for (const it of this.items.values())
      if (!v.hiddenObjects?.has(it.info.id) && this.canPick(it.info))
        for (const o of it.group.children) {
          if (faceOnly ? Number.isInteger(o.userData.faceIndex) || o.userData.triangleFaces : !o.userData.face || v.shade || it.info.kind==='Hatch') pick.push(o)
        }
    const intersections = ray.intersectObjects(pick, false)
    if (!faceOnly && !contact) intersections.sort((a,b)=>b.object.parent.renderOrder-a.object.parent.renderOrder)
    const nearest=visibleRayHit(intersections,this,v),hit=nearest?.object
    return faceOnly || contact ? (hit && {id:hit.parent.userData.id,face:hit.userData.triangleFaces?.[nearest.faceIndex]??hit.userData.faceIndex,point:nearest.point.toArray()}) : hit?.parent.userData.id
  }
  bind(v) {
    const el = v.el
    const pos = (e) => {
      // Camera commands take effect immediately, including before the next animation frame.
      this.prepareCamera(v)
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const grabRay = p => {
      const ray=new T.Raycaster()
      ray.setFromCamera(new T.Vector2(2*p.x/v.width-1,1-2*p.y/v.height),v.camera)
      return {origin:ray.ray.origin.toArray(),direction:ray.ray.direction.toArray()}
    }
    el.oncontextmenu = (e) => e.preventDefault()
    el.addEventListener('dblclick',e=>{
      if(e.target.closest('button')||this.hooks.drawing())return
      const id=this.hit(v,pos(e))
      if(this.items.get(id)?.data.labels?.some(label=>label.gdt))this.hooks.editGeometricTolerance?.(id)
    })
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        if(v.lockedProjection)return
        const p = pos(e)
        if(isWalking(v)){
          const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?v.height:1)
          walkWheel(this,v,delta,e.shiftKey)
          return
        }
        const before = this.world(v, p, false)
        rememberViewport(this,v.name)
        v.span = T.MathUtils.clamp(
          v.span * Math.exp(Math.max(-180, Math.min(180, e.deltaY)) * 0.002),
          0.0001,
          1e10,
        )
        this.camera(v)
        const after = this.world(v, p, false)
        v.center.add(before.sub(after))
        this.syncLinkedViewports(v)
        this.draw()
      },
      { passive: false },
    )
    el.onpointerdown = (e) => {
      if (e.target.closest('button')) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      this.setActive(v.name)
      const p = pos(e),
        ps = this.settings.pickScale || 1,
        right = e.button === 2 || e.altKey,
        gizmo = !right && !e.button && v.gizmo.find((a) => segmentDistance(p, a.from, a.to) < 6 * ps)
      let kind = 'box'
      const handle = !right && !e.button && v.handles?.find((h) => Math.hypot(h.x - p.x, h.y - p.y) < 8 * ps)
      const marker = !right && !e.button && !this.hooks.drawing() && v.analysisGrips?.find(h=>Math.hypot(h.x-p.x,h.y-p.y)<7*ps)
      const cameraGrip=!right&&!e.button&&!this.hooks.drawing()&&v.cameraWidgetGrips
        ?.filter(g=>g.source.cameraWidget&&Math.hypot(g.x-p.x,g.y-p.y)<7*ps)
        .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0]
      if (marker) kind = 'analysis'
      else if (handle) kind = 'control'
      else if (gizmo) kind = 'gizmo'
      else if (cameraGrip) kind='cameraWidget'
      else if (right && isWalking(v)) {
        if(e.ctrlKey||e.metaKey)kind=e.shiftKey?'walkOrbit':'walkDolly'
        else kind=e.shiftKey?'pan':'walkLook'
      }
      else if (e.button === 1 || right)
        kind = right && v.camera.isPerspectiveCamera && !e.shiftKey ? 'orbit' : 'pan'
      else if (this.hooks.drawing()) kind = 'point'
      else if (e.button===0 && this.hooks.grabParticle?.('start',grabRay(p))) kind='particle'
      if(v.lockedProjection && (kind==='pan'||kind==='orbit'))return
      this.drag = {
        kind,
        v,
        start: p,
        last: p,
        gizmo,
        index: handle?.index,
        marker,
        cameraGrip,
        shift: e.shiftKey,
        moved: false,
      }
    }
    el.onpointermove = (e) => {
      const p = pos(e),
        d = this.drag,
        w = this.world(v, p)
      this.hooks.cursor(w.toArray(),v)
      if(this.hooks.drawing()) this.draw()
      if (!d || d.v !== v) {
        if (this.hooks.drawing()) {
          const face=this.hooks.previewOnFace?.() ? this.hit(v,p,true) : null
          this.hooks.preview(face?.point??w.toArray())
        }
        return
      }
      if (d.kind==='particle') {this.hooks.grabParticle?.('move',grabRay(p));return}
      const dx = p.x - d.last.x,
        dy = p.y - d.last.y
      if(d.kind.startsWith('walk')){
        if((e.buttons&3)===3)d.kind='walkOrbit'
        dragWalkCamera(this,v,d,dx,dy)
        d.last=p
        this.draw()
        return
      }
      if ((d.kind==='pan'||d.kind==='orbit') && !d.remembered && (dx||dy)) {
        rememberViewport(this,v.name);d.remembered=true
      }
      d.moved ||= Math.hypot(p.x - d.start.x, p.y - d.start.y) > 3
      if(d.kind==='cameraWidget'&&d.moved){
        const n=new T.Vector3().setFromMatrixColumn(v.camera.matrixWorld,2).toArray()
        const onDragPlane=mouse=>{
          const ray=grabRay(mouse), denominator=V.dot(ray.direction,n)
          if(Math.abs(denominator)<1e-10)return null
          const depth=V.dot(V.sub(d.cameraGrip.point,ray.origin),n)/denominator
          return V.add(ray.origin,V.mul(ray.direction,depth))
        }
        const before=onDragPlane(d.start), after=onDragPlane(p)
        if(before&&after)d.destination=V.add(d.cameraGrip.point,V.sub(after,before))
      }
      if (d.kind === 'orbit') {
        v.fixedLook = false
        v.az -= dx * 0.009
        if(v.twoPoint){v.frustumShift??=[0,0];v.frustumShift[1]-=2*dy/v.height}
        else v.elev = T.MathUtils.clamp(v.elev + dy * 0.009, -1.48, 1.48)
      }
      if (d.kind === 'pan') {
        const sx = new T.Vector3().setFromMatrixColumn(v.camera.matrixWorld, 0),
          sy = new T.Vector3().setFromMatrixColumn(v.camera.matrixWorld, 1)
        v.center
          .addScaledVector(sx, (-dx * v.span) / v.height)
          .addScaledVector(sy, (dy * v.span) / v.height)
        this.syncLinkedViewports(v)
      }
      if (d.moved && (d.kind === 'control' && this.controls || d.kind === 'analysis')) {
        const existing = vec(d.kind==='analysis'?d.marker.p:this.controls.points[d.index])
        const normal=d.kind==='analysis' && d.marker.grip.role==='cad17' && this.hooks.componentDragPlane?.(v.name)
        if(normal){
          const ray=new T.Raycaster(), target=new T.Vector3()
          ray.setFromCamera(new T.Vector2(2*p.x/v.width-1,1-2*p.y/v.height),v.camera)
          const plane=new T.Plane().setFromNormalAndCoplanarPoint(vec(normal),existing)
          if(ray.ray.intersectPlane(plane,target))d.destination=target.toArray()
        }else {
        const n=vec(v.axes.n)
        d.destination = w
          .clone()
          .addScaledVector(n, existing.dot(n) - w.dot(n))
          .toArray()
        }
      }
      if (d.kind === 'gizmo') {
        const { i, from, to, unit } = d.gizmo,
          ax = to.x - from.x,
          ay = to.y - from.y
        let distance = (((p.x - d.start.x) * ax + (p.y - d.start.y) * ay) / (ax * ax + ay * ay)) * unit
        if (this.settings.snap) distance = Math.round(distance / v.step) * v.step
        d.delta = V.mul(d.gizmo.dir,distance)
        for (const id of this.selection) this.items.get(id)?.group.position.fromArray(d.delta)
      }
      d.last = p
      this.draw()
    }
    el.onpointerup = (e) => {
      const d = this.drag
      if (!d || d.v !== v) return
      const p = pos(e)
      this.drag = null
      if (d.kind==='particle') {this.hooks.grabParticle?.('end');return}
      if (d.kind==='cameraWidget') {
        if(d.destination)moveCameraWidget(this,d.cameraGrip,V.sub(d.destination,d.cameraGrip.point))
      } else if (d.kind === 'analysis') {
        if (d.destination) this.hooks.moveOverlayGrip?.(d.marker.grip,d.destination)
        else if(d.marker.grip.role==='cad17') this.hooks.componentGripClick?.(d.marker.grip,e.shiftKey)
      } else if (d.kind === 'control') {
        this.hooks.control(d.index, d.destination)
      } else if (d.kind === 'gizmo') {
        for (const id of this.selection) this.items.get(id)?.group.position.set(0, 0, 0)
        if (d.delta?.some((x) => x !== 0)) {this.hooks.translate(d.delta);if(this.gumball18){if(this.settings.gumballReset)this.gumball18=null;else this.gumball18.origin=V.add(this.gumball18.origin,d.delta)}}
      } else if (d.kind === 'point' && !d.moved)
        {
          if(this.meshConstraint && this.items.has(this.meshConstraint.id) && !this.meshPoint(v,p)) {this.hooks.notice('Tria un punt sobre la malla de referència.');return}
          const point = this.world(v,p).toArray()
          this.onceSnap = null
          const face=this.hooks.faces?.() ? this.hit(v,p,true) : null
          this.hooks.point(face?.point??point,v.name,face?.id??this.hit(v,p),face?.face??null)
        }
      else if (d.kind === 'box' && !d.moved) {
        const force=e.shiftKey&&(e.metaKey||e.ctrlKey)
        if(force||this.hooks.componentFilter?.()){
          const hit=this.hit(v,p,false,true)
          if(hit&&this.hooks.componentPick?.(hit.id,hit.point,e.shiftKey,force))return
        }
        const picked=this.hit(v,p)
        const kind=this.items.get(picked)?.info.kind
        const surface=this.settings.autoPlane&&['Surface','Brep','Extrusion'].includes(kind)?this.hit(v,p,true):null
        v.autoPlaneContact=surface?.id===picked?surface:null
        this.hooks.pick(picked,e.shiftKey)
      }
      else if (d.kind === 'box') {
        const ids = [],
          minX = Math.min(p.x, d.start.x),
          maxX = Math.max(p.x, d.start.x),
          minY = Math.min(p.y, d.start.y),
          maxY = Math.max(p.y, d.start.y)
        for (const [id, it] of this.items)
          if (!v.hiddenObjects?.has(it.info.id) && this.canPick(it.info) && !it.bounds.isEmpty()) {
            const b = it.bounds,
              corner = []
            for (let i = 0; i < 8; i++)
              corner.push(
                this.screen(
                  v,
                  ['x', 'y', 'z'].map((k, j) => (i & (1 << j) ? b.max[k] : b.min[k])),
                ),
              )
            const xs = corner.map((q) => q.x),
              ys = corner.map((q) => q.y),
              left = Math.min(...xs),
              right = Math.max(...xs),
              top = Math.min(...ys),
              bottom = Math.max(...ys)
            if (
              d.start.x < p.x
                ? left >= minX && right <= maxX && top >= minY && bottom <= maxY
                : right >= minX && left <= maxX && bottom >= minY && top <= maxY
            )
              ids.push(id)
          }
        this.hooks.area(ids, e.shiftKey)
      }
      this.draw()
    }
    el.onpointerleave = () => {
      this.hoverSnap=null; this.trackingLine=null; this.trackCandidate=null; this.draw()
    }
    el.onlostpointercapture = () => {
      if(this.drag?.v===v && this.drag.kind==='particle'){this.drag=null;this.hooks.grabParticle?.('end')}
    }
    el.onpointercancel = () => {
      if(this.drag?.kind==='particle')this.hooks.grabParticle?.('end')
      this.drag = null
      for (const id of this.selection) this.items.get(id)?.group.position.set(0, 0, 0)
      this.draw()
    }
  }
  guide(paths) {
    release(this.preview)
    this.previewPaths = paths || []
    for (const path of this.previewPaths)
      if (path.length > 1)
        this.preview.add(
          new T.Line(geometry(path), new T.LineBasicMaterial({ color: '#c47723', depthTest: false })),
        )
    this.draw()
  }
}
