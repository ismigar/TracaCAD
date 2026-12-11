import { refreshSectionViews } from './section-views.js'
import {transformNurbsHistory} from './cad-nurbs-symmetry.js'
import {withNurbsHistory,adoptNativeNurbsHistory} from './cad-nurbs-history3dm.js'
import {snapshotReflections,updateReflections,subDControls,changeSubDControl} from './cad-symmetry-edit.js'
import {updateCages} from './cad-cages19.js'
import { snapshotSurfaceHistory, recordSurfaces, replaySurfaces, noteSymmetryTransform, historyOutputs } from './surface-history.js'
import { V, planes, rectangle, rgb, hex } from './math.js'
import { preserveArchiveFileName, readArchiveFileName } from './cad-3dm-file-name.js'
import { clipStylesInArchive, preserveClipStyles } from './cad-clip-style-archive.js'
import { namedPositionTable, withNamedPositions } from './cad-named-position-archive.js'

const nilId = '00000000-0000-0000-0000-000000000000'
export const kindNames = {
  Point: 'Punt',
  Curve: 'Corba',
  Brep: 'Polisuperfície',
  Surface: 'Superfície',
  Extrusion: 'Extrusió',
  Mesh: 'Malla',
  InstanceReference: 'Bloc',
  PointSet: 'Núvol de punts',
  Annotation: 'Anotació',
  TextDot: 'Text',
  SubD: 'SubD',
}
export const nativePlane = (axes, origin = [0, 0, 0]) => ({
  origin,
  xAxis: axes.x,
  yAxis: axes.y,
  zAxis: axes.n,
})
export function owned(fn) {
  const list = []
  try {
    return fn((ref) => {
      if (ref && typeof ref.delete === 'function') list.push(ref)
      return ref
    })
  } finally {
    for (const ref of list.reverse()) ref.delete()
  }
}
function positive(x, label) {
  if (!Number.isFinite(x) || x <= 1e-8) throw Error(label + ' ha de ser més gran que zero.')
  return x
}
function nonzero(x) {
  if (!Number.isFinite(x) || Math.abs(x) < 1e-8) throw Error('Cal una alçada diferent de zero.')
  return x
}

export class Model {
  constructor(r) {
    this.r = r
    this.types = new Map(
      Object.keys(r.ObjectType)
        .filter((k) => r.ObjectType[k]?.value !== undefined)
        .map((k) => [r.ObjectType[k].value, k]),
    )
    this.newDocument()
  }
  dispose() {
    if (this.doc) {
      // The table APIs shadow Embind's destructor with their delete-by-UUID operation.
      const dispose = this.doc.delete
      for (const handle of [this.settings, this.layers, this.objects, this.doc]) dispose.call(handle)
    }
    this.doc = null
  }
  swap(doc) {
    this.dispose()
    this.doc = doc
    this.objects = doc.objects()
    this.layers = doc.layers()
    this.settings = doc.settings()
  }
  graphText(value) { return this.documentText('tracacad.parametric.v1',value) }
  documentText(key,value) {
    const strings = this.doc.strings()
    try {
      if (value === undefined) return strings.getvalue(key) || ''
      strings.set(key, value)
    } finally {
      this.doc.delete.call(strings)
    }
  }
  newDocument() {
    this.savedArchiveName = null
    this.namedPositions = []
    this.namedSectionStyles = null
    this.sectionStyleCopies = new Map()
    this.clipStyles = new Map()
    this.nativeClipping = new Map()
    this.nativeClipViewports = new Map()
    this.nativeSectionBoundaries = null
    this.swap(new this.r.File3dm())
    this.doc.applicationName = 'Traca CAD'
    this.settings.modelUnitSystem = this.r.UnitSystem.Millimeters
    this.settings.modelAbsoluteTolerance = 0.01
    this.activeLayer = this.addLayer('Predeterminada', '#386b86')
    this.clearHistory()
  }
  clearHistory() {
    this.undoStack = []
    this.redoStack = []
    this.serial = 0
    this.revision = 0
    this.savedRevision = 0
  }
  get dirty() {
    return this.revision !== this.savedRevision
  }
  get units() {
    const key = Object.keys(this.r.UnitSystem).find(
      (k) => this.r.UnitSystem[k]?.value === this.settings.modelUnitSystem.value,
    )
    return (
      {
        Millimeters: 'mm',
        Centimeters: 'cm',
        Meters: 'm',
        Inches: 'in',
        Feet: 'ft',
        Microns: 'µm',
        None: 'u',
      }[key] ||
      key ||
      'u'
    )
  }
  bytes() {
    const bytes = this.doc.toByteArray()
    if (!bytes?.length) throw Error('No s’ha pogut escriure el document.')
    const styled = preserveClipStyles(bytes, this.clipStyles)
    return preserveArchiveFileName(withNamedPositions(withNurbsHistory(this,styled),this.namedPositions),this.savedArchiveName)
  }
  load(bytes) {
    if (bytes.length < 32 || new TextDecoder().decode(bytes.slice(0, 24)) !== '3D Geometry File Format ')
      throw Error('El fitxer no té una capçalera 3DM vàlida.')
    const major = Number(new TextDecoder().decode(bytes.slice(24, 32)).trim())
    if (!Number.isInteger(major) || major < 1 || major > 80)
      throw Error(
        'Aquest lector admet arxius 3DM fins a la versió 8. Desa una còpia en format 8 des del programa d’origen.',
      )
    const sourceName = readArchiveFileName(bytes)
    const doc = this.r.File3dm.fromByteArray(bytes)
    if (!doc) throw Error('No s’ha pogut llegir el model 3DM.')
    this.swap(doc)
    this.savedArchiveName = sourceName
    this.namedPositions = namedPositionTable(bytes)
    this.namedSectionStyles = null
    this.sectionStyleCopies = new Map()
    this.clipStyles = clipStylesInArchive(bytes)
    this.nativeClipping = new Map()
    this.nativeClipViewports = new Map()
    this.nativeSectionBoundaries = null
    adoptNativeNurbsHistory(this,bytes)
    if (!this.layers.count) this.addLayer('Predeterminada', '#386b86')
    const entries = this.layerList()
    this.activeLayer = (entries.find((l) => l.visible && !l.locked) || entries[0]).index
    this.clearHistory()
  }
  snapshot() {
    return { bytes: this.bytes(), layer: this.activeLayer, revision: this.revision,
      namedSectionStyles: this.namedSectionStyles, sectionStyleCopies: new Map(this.sectionStyleCopies) }
  }
  restore(s) {
    const doc = this.r.File3dm.fromByteArray(s.bytes)
    if (!doc) throw Error('No s’ha pogut restaurar el document.')
    this.swap(doc)
    this.savedArchiveName = readArchiveFileName(s.bytes)
    this.namedPositions = namedPositionTable(s.bytes)
    this.namedSectionStyles = s.namedSectionStyles
    this.sectionStyleCopies = new Map(s.sectionStyleCopies)
    this.clipStyles = clipStylesInArchive(s.bytes)
    this.activeLayer = s.layer
    this.revision = s.revision
  }
  push(stack, snapshot) {
    stack.push(snapshot)
    const size = () => stack.reduce((n, s) => n + s.bytes.length, 0) +
      [...new Set(stack.map(s => s.namedSectionStyles))].reduce((n, source) => n + (source?.length ?? 0), 0)
    while (stack.length > 1 && (stack.length > 32 || size() > 64000000)) stack.shift()
  }
  change(fn, group = false, command = null) {
    if (this.inTransaction) {
      const value = fn()
      this.groupTouched = true
      return value
    }
    const before = { ...this.snapshot(), command }
    this.inTransaction = true
    this.groupTouched = false
    try {
      const reflections=snapshotReflections(this,before.bytes)
      this.removedReflections=new Set()
      this.transformedSubDs=new Set()
      this.historyState = snapshotSurfaceHistory(this)
      const checkNew = this.documentText('tracacad.validate-new') === '1'
      const previousIds = checkNew ? new Set(this.entries().map(o => o.id)) : null
      const value = fn()
      if (checkNew) for (const o of this.entries()) {
        if (!previousIds.has(o.id) && !this.withObject(o.id, g => g.isValid))
          throw Error('La geometria nova no és vàlida: ' + o.name)
      }
      if (group && !this.groupTouched) return value
      updateCages(this)
      updateReflections(this,reflections)
      replaySurfaces(this,this.historyState)
      refreshSectionViews(this)
      this.push(this.undoStack, before)
      this.redoStack = []
      this.revision = ++this.serial
      return value
    } catch (err) {
      this.restore(before)
      throw err
    } finally {
      this.transformedSubDs=null
      this.removedReflections=null
      this.historyState = null
      this.inTransaction = false
    }
  }
  undo(redo = false) {
    const from = redo ? this.redoStack : this.undoStack,
      to = redo ? this.undoStack : this.redoStack
    if (!from.length) return false
    const snapshot = from.at(-1)
    this.push(to, { ...this.snapshot(), command: snapshot.command })
    this.restore(from.pop())
    return true
  }
  layerList() {
    const result = []
    for (let i = 0; i < this.layers.count; i++)
      owned((t) => {
        const l = t(this.layers.get(i))
        if (!l) return
        result.push({
          index: l.index,
          id: l.id,
          parent: l.parentLayerId,
          name: l.name,
          color: hex(l.color),
          visible: l.visible,
          locked: l.locked,
          material: l.renderMaterialIndex,
        })
      })
    return result
  }
  addLayer(name, color) {
    if (!name?.trim()) throw Error('Cal un nom de capa.')
    if (this.layerList().some((l) => l.name.toLowerCase() === name.trim().toLowerCase()))
      throw Error('Ja hi ha una capa amb aquest nom.')
    return owned((t) => {
      const l = t(new this.r.Layer())
      l.name = name.trim()
      l.color = rgb(color)
      const index = this.layers.add(l)
      if (index < 0) throw Error('No s’ha pogut crear la capa.')
      return index
    })
  }
  editLayer(index, values) {
    return owned((t) => {
      const l = t(this.layers.findIndex(index))
      if (!l) throw Error('Capa desconeguda.')
      for (const [k, v] of Object.entries(values)) l[k] = k === 'color' ? rgb(v) : v
    })
  }
  effectiveLayer(index, entries = this.layerList()) {
    const own = entries.find((l) => l.index === index)
    if (!own) return { name: 'Capa', color: '#5e6c77', visible: true, locked: false }
    let parent = own,
      visible = true,
      locked = false
    const seen = new Set()
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id)
      visible &&= parent.visible
      locked ||= parent.locked
      parent = entries.find((l) => l.id === parent.parent)
    }
    return { ...own, visible, locked }
  }
  info(ob, layers, pageId=null, ignoreLayerVisibility=false) {
    return owned((t) => {
      const g = t(ob.geometry()),
        a = t(ob.attributes())
      if (!g || !a || a.isInstanceDefinitionObject || g.objectType?.value===this.r.ObjectType.Detail?.value ||
          (g instanceof this.r.Light && a.getUserString('tracacad.removed-light') === '1')) return null
      const onPaper=a.activeSpace?.value===this.r.ActiveSpace.PageSpace.value
      if(pageId?(!onPaper||a.viewportId!==pageId):onPaper)return null
      const layer = this.effectiveLayer(a.layerIndex, layers),
        kind = this.types.get(g.objectType.value) || 'Object'
      const byObject = a.colorSource?.value === this.r.ObjectColorSource.ColorFromObject?.value
      const objectLocked = a.mode?.value === this.r.ObjectMode.Locked?.value
      return {
        id: a.id,
        name: a.name || kindNames[kind] || kind,
        kind,
        layer: a.layerIndex,
        layerId: layer.id,
        drawOrder: a.displayOrder,
        color: byObject ? hex(a.objectColor) : layer.color,
        visible: a.visible && (ignoreLayerVisibility || layer.visible) && a.mode?.value !== this.r.ObjectMode.Hidden?.value,
        locked: layer.locked || objectLocked,
        ...(ignoreLayerVisibility ? {
          objectLocked,
          colorByLayer: !a.colorSource || a.colorSource.value === this.r.ObjectColorSource.ColorFromLayer?.value,
        } : {}),
      }
    })
  }
  entries(pageId=null, {ignoreLayerVisibility=false}={}) {
    const all = [],
      layers = this.layerList()
    for (let i = 0; i < this.objects.count; i++)
      owned((t) => {
        const ob = t(this.objects.get(i))
        if (ob) {
          const info = this.info(ob, layers,pageId,ignoreLayerVisibility)
          if (info) all.push(info)
        }
      })
    return all
  }
  withObject(id, fn) {
    const reference=this.worksessionReferences?.get(id)
    if (reference) return reference.source.withObject(reference.sourceId,(geometry,attributes,keep)=>{
      const copy=keep(geometry.duplicate()), scale=reference.scale()
      if (scale!==1 && !copy.transform(keep(this.r.Transform.scale([0,0,0],scale))))
        throw Error('No s’han pogut convertir les unitats de la referència.')
      const readOnlyAttributes=keep(new this.r.ObjectAttributes())
      readOnlyAttributes.name=attributes.name || reference.info.name
      readOnlyAttributes.layerIndex=this.activeLayer
      readOnlyAttributes.objectColor=attributes.objectColor
      return fn(copy,readOnlyAttributes,keep)
    })
    return owned((t) => {
      let ob = t(this.objects.findId(id))
      // openNURBS indexes render lights in a different component table. By-index object
      // iteration includes these objects even when FindId only searches model geometry.
      if (!ob) for (let i=0; i<this.objects.count; i++) {
        const match = owned(own => {
          const item = own(this.objects.get(i))
          return item && own(item.attributes()).id === id
        })
        if (match) { ob=t(this.objects.get(i)); break }
      }
      if (!ob) throw Error('Objecte desconegut.')
      return fn(t(ob.geometry()), t(ob.attributes()), t)
    })
  }
  editable(ids, { ignoreHistoryLock = false, pageId = null } = {}) {
    const e = new Map(this.entries(pageId).map((i) => [i.id, i]))
    if (!ids.length) throw Error('Selecciona almenys un objecte.')
    if (!ignoreHistoryLock && this.documentText('tracacad.history-lock') === '1') {
      const children = new Set(JSON.parse(this.documentText('tracacad.surface-history.v1') || '[]').flatMap(historyOutputs))
      if (ids.some(id => children.has(id))) throw Error('El resultat està blocat per l’historial de construcció.')
    }
    if (ids.some((id) => !e.has(id) || e.get(id).locked || !e.get(id).visible))
      throw Error('La selecció conté un objecte ocult o blocat.')
  }
  attr(name) {
    const l = this.effectiveLayer(this.activeLayer)
    if (l.locked || !l.visible) throw Error('Tria una capa visible i desbloquejada.')
    const a = new this.r.ObjectAttributes()
    a.name = name
    a.layerIndex = this.activeLayer
    return a
  }
  checkId(id) {
    if (!id || id === nilId) throw Error('No s’ha pogut construir la geometria amb aquestes dades.')
    return id
  }
  make(type, p, axes = planes.Top) {
    const r = this.r,
      o = this.objects
    return owned((t) => {
      const a = t(
        this.attr(
          {
            Point: 'Punt',
            Line: 'Línia',
            Polyline: 'Polilínia',
            Rectangle: 'Rectangle',
            Circle: 'Cercle',
            Arc: 'Arc',
            Curve: 'Corba',
            Box: 'Caixa',
            Sphere: 'Esfera',
            Cylinder: 'Cilindre',
          }[type],
        ),
      )
      const [x, y, z] = p
      let id
      switch (type) {
        case 'Point':
          id = o.addPoint(x, a)
          break
        case 'Line':
          positive(V.dist(x, y), 'La longitud')
          id = o.addLine(x, y, a)
          break
        case 'Rectangle':
          id = o.addPolyline(rectangle(x, y, axes), a)
          break
        case 'Polyline':
        case 'Curve': {
          if (p.length < (type === 'Curve' ? 3 : 2) || p.some((v, i) => i && V.dist(v, p[i - 1]) < 1e-9))
            throw Error('Indica punts de control diferents.')
          if (type === 'Curve') {
            const curve = t(r.NurbsCurve.create(false, Math.min(3, p.length - 1), p))
            id = curve && o.addCurve(curve, a)
          } else id = o.addPolyline(p, a)
          break
        }
        case 'Arc': {
          const arc = t(r.Arc.createFromPoints(x, y, z))
          if (!arc?.isValid) throw Error('Els tres punts de l’arc han de ser diferents i no alineats.')
          id = o.addArc(arc, a)
          break
        }
        case 'Circle':
        case 'Cylinder': {
          const circle = t(new r.Circle(x, positive(y, 'El radi')))
          circle.plane = nativePlane(axes, x)
          if (type === 'Circle') id = o.addCircle(circle, a)
          else {
            const cyl = t(new r.Cylinder(circle, nonzero(z)))
            const b = t(cyl.toBrep(true, true))
            id = b && o.addBrep(b, a)
          }
          break
        }
        case 'Sphere': {
          const s = t(new r.Sphere(x, positive(y, 'El radi')))
          id = o.addBrep(t(s.toBrep()), a)
          break
        }
        case 'Box': {
          const base = rectangle(x, y, axes),
            c = V.add(base[2], V.mul(axes.n, nonzero(z)))
          const min = x.map((v, i) => Math.min(v, c[i])),
            max = x.map((v, i) => Math.max(v, c[i]))
          id = o.addBrep(t(r.Brep.createFromBoundingBox(t(new r.BoundingBox(min, max)))), a)
          break
        }
        default:
          throw Error('Eina desconeguda.')
      }
      return this.checkId(id)
    })
  }
  surface(command, ids, args, axes, replacing = null) {
    const active=ids.filter(id=>!this.worksessionReferences?.has(id))
    if (!replacing && (active.length || !ids.length)) this.editable(active)
    const r = this.r
    const outputs = owned((t) => {
      const curves = ids.map(id=>this.withObject(id,g=>{
        if (this.types.get(g.objectType.value) !== 'Curve')
          throw Error('Selecciona corbes per a aquesta operació.')
        return t(g.duplicate())
      }))
      const add = (shape) => {
        if (!shape?.isValid) throw Error('No s’ha pogut construir una superfície vàlida.')
        if (replacing) return this.withObject(replacing, (_, attr) => {
          this.objects.delete(replacing)
          const id = this.checkId(this.objects.add(shape, attr))
          if(id!==replacing)throw Error('No s’ha pogut conservar la identitat de la superfície.')
          return id
        })
        const attr = t(this.attr({ExtrudeCrv:'Extrusió',Loft:'Superfície reglada',Revolve:'Revolució'}[command]))
        return this.checkId(this.objects.add(shape,attr))
      }
      if (command === 'Loft') {
        if (curves.length !== 2) throw Error('Selecciona exactament dues corbes.')
        const s = t(r.NurbsSurface.createRuledSurface(...curves))
        return [add(s)]
      }
      return curves.map((c) => {
        if (command === 'Revolve') {
          const [from, to, degrees] = args
          positive(V.dist(from, to), 'La longitud de l’eix')
          if (!Number.isFinite(degrees) || Math.abs(degrees) < 1e-8 || Math.abs(degrees) > 360)
            throw Error('Indica un angle entre −360° i 360°.')
          const axis = t(new r.Line(from, to)),
            s = t(
              r.RevSurface.create(
                c,
                axis,
                (Math.min(0, degrees) * Math.PI) / 180,
                (Math.max(0, degrees) * Math.PI) / 180,
              ),
            )
          const b = s && t(r.Brep.createFromRevSurface(s, true, true))
          return add(b)
        }
        const h = nonzero(args[0])
        const box = t(c.getBoundingBox(true)),
          axis = axes.n.findIndex((x) => Math.abs(x) > 0.5)
        const parallel = Math.abs(box.max[axis] - box.min[axis]) < 1e-9
        const ex = t(
          parallel
            ? r.Extrusion.createWithPlane(c, nativePlane(axes, c.pointAtStart), h, c.isClosed)
            : r.Extrusion.create(c, h, c.isClosed),
        )
        if (!ex) throw Error('Cal una corba plana per construir l’extrusió.')
        return add(ex)
      })
    })
    if (this.recordHistory && !replacing && active.length===ids.length) recordSurfaces(this,command,ids,args,axes,outputs)
    return outputs
  }
  modify(command, ids, args, axes) {
    const active=command==='Copy' ? ids.filter(id=>!this.worksessionReferences?.has(id)) : ids
    if (active.length || !ids.length) this.editable(active)
    const r = this.r
    return owned((t) => {
      let xf
      if (command === 'Move' || command === 'Copy')
        xf = t(r.Transform.translationVector(V.sub(args[1], args[0])))
      if (command === 'Rotate') {
        const rad = (args[1] * Math.PI) / 180
        xf = t(r.Transform.rotation(rad, axes.n, args[0]))
      }
      if (command === 'Scale') xf = t(r.Transform.scale(args[0], positive(args[1], 'El factor')))
      if (command === 'Mirror') {
        const normal = V.cross(V.sub(args[1], args[0]), axes.n)
        positive(Math.hypot(...normal), 'La longitud de l’eix')
        xf = t(r.Transform.mirror(args[0], V.unit(normal)))
      }
      return this.transformObjects(ids, () => xf, {copy:command==='Copy', together:true})
    })
  }
  transformObjects(ids, transformFor, {copy=false, together=false, requireValid=false}={}) {
    const results=ids.map((id) =>
      this.withObject(id, (g, a, own) => {
        const xf = transformFor(id)
        if (copy) {
          if (this.worksessionReferences?.has(id) && g instanceof this.r.InstanceReference)
            throw Error('La definició d’un bloc adjunt s’ha d’importar abans de copiar-ne la instància.')
          const geometry = own(g.duplicate())
          if (!geometry.transform(xf) || requireValid && !geometry.isValid)
            throw Error('No s’ha pogut copiar la geometria.')
          const attrs=this.worksessionReferences?.has(id) ? own(this.attr(a.name)) : a
          const newId = this.checkId(this.objects.add(geometry, attrs))
          if (newId === id) throw Error('No s’ha pogut assignar una identitat a la còpia.')
          const style = this.clipStyles.get(id)
          if (style) this.clipStyles.set(newId, style)
          if (this.namedSectionStyles) this.sectionStyleCopies.set(newId,this.sectionStyleCopies.get(id) || id)
          return newId
        }
        if (!g.transform(xf) || requireValid && !g.isValid) throw Error('No s’ha pogut transformar l’objecte.')
        if(g instanceof this.r.SubD)this.transformedSubDs?.add(id)
        transformNurbsHistory(this,id,xf)
        return id
      }),
    )
    if (!copy && together) noteSymmetryTransform(this,ids)
    return results
  }

  controlPoints(id) {
    return this.withObject(id, (g, _, t) => {
      if(g instanceof this.r.SubD)return this.subdKernel?subDControls(this,g,t).map(v=>v.p):[]
      if (g instanceof this.r.NurbsCurve) {
        const pts = t(g.points())
        return Array.from({ length: pts.count }, (_, i) => {
          const [x, y, z, w] = pts.get(i)
          return [x / w, y / w, z / w]
        })
      }
      if (g instanceof this.r.PolylineCurve)
        return Array.from({ length: g.pointCount }, (_, i) => g.point(i))
      if (g instanceof this.r.LineCurve) return [g.pointAtStart, g.pointAtEnd]
      if (g instanceof this.r.Point) return [g.location]
      return []
    })
  }
  setControl(id, index, position) {
    this.editable([id])
    const points = this.controlPoints(id)
    if (!points[index] || position.length !== 3 || !position.every(Number.isFinite))
      throw Error('Cal un punt de control i tres coordenades finites.')
    this.withObject(id, (g, attr, t) => {
      if(g instanceof this.r.SubD)return changeSubDControl(this,id,g,attr,t,index,position)
      const indices = [index]
      // Keep the joined endpoints of a closed control polygon coincident.
      if (points.length > 2 && V.dist(points[0], points.at(-1)) < 1e-10) {
        if (index === 0) indices.push(points.length - 1)
        else if (index === points.length - 1) indices.push(0)
      }
      if (g instanceof this.r.NurbsCurve) {
        const pts = t(g.points())
        for (const i of indices) {
          const w = pts.get(i)[3]
          pts.set(i, [...position.map((x) => x * w), w])
        }
      } else if (g instanceof this.r.PolylineCurve) {
        for (const i of indices) g.setPoint(i, position)
      } else if (g instanceof this.r.LineCurve) {
        const pts = points.slice()
        pts[index] = position
        g.line = t(new this.r.Line(...pts))
      } else g.location = position
      if (!g.isValid) throw Error('Les coordenades produeixen geometria invàlida.')
    })
  }
  remove(ids) {
    this.editable(ids)
    for (const id of ids) {
      const light = this.withObject(id,(g,a)=>{
        if (!(g instanceof this.r.Light)) return false
        // File3dmObjectTable.delete addresses model geometry only. Keep the light
        // disabled in the native light table and hide it from the editable model.
        g.isEnabled=false
        a.visible=false
        a.setUserString('tracacad.removed-light','1')
        return true
      })
      if (!light) {
        this.objects.delete(id)
        this.sectionStyleCopies.delete(id)
      }
    }
  }
  properties(ids, changes) {
    this.editable(ids)
    for (const id of ids)
      this.withObject(id, (_, a) => {
        for (const [key, val] of Object.entries(changes)) a[key] = val
      })
  }
}
