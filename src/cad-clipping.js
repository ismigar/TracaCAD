import seed from './cad-clipping-seed.json' with { type: 'json' }
import { owned } from './model.js'
import { V } from './math.js'
import { analyticSectionGeometry, sectionGeometry } from './cad-cutting.js'
import { curveSegments } from './cad-intersections.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
import { executeObjectCommand } from './object-commands.js'
import { sectionRegions } from './section-hatch.js'
import { sectionBoundaryStyle } from './viewport-clipping.js'
import { ShapeUtils, Vector2 } from 'three'
import { clipPlanarSolid, polyData } from './cad-polyhedral.js'
import { curvedSolidSlice } from './cad-curved-slices.js'
import { torusSlice } from './cad-torus-slices.js'
import { brepSlabSlice } from './cad-brep-slices.js'
import { recordClippingSlices, recordSurfaces } from './surface-history.js'
import { invalidateModelTree } from './cad-spatial-query.js'
import { planeFromObject } from './cad-object-cplanes.js'
import { doubles, merge, uint } from './cad-nurbs-archive.js'
import { displaySectionViews, saveSectionViews } from './section-views.js'
const attrKey = 'tracacad.clip.v1',
  clipType = 536870912
const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', label, measure: 'height' }),
  txt = (label) => ({ type: 'text', label })
const def = (label, s = [], min = 0) => [label, 'Seccions', s, min]
const place = { type: 'polyline', minimum: 1, label: 'Punts de pas de les seccions · Retorn per acabar' }
export const clippingCommands = {
  ClippingPlane: def('Pla de retall', [p('Primer vèrtex del rectangle'), p('Vèrtex oposat')]),
  EnableClippingPlane: def('Activa els plans de retall', [], 1),
  DisableClippingPlane: def('Desactiva els plans de retall', [], 1),
  ClearClippingSections: def('Desactiva les seccions de la vista', [txt('Nom de la vista o All')], 1),
  SelClippingPlaneInViewport: def('Selecciona els plans que retallen la vista'),
  ExtractClippingSections: def('Extreu seccions', [], 1),
  ExtractClippingSlices: def('Extreu talls dels plans de retall', [], 1),
  ClippingPlaneProperties: def('Propietats del pla de retall', [{
    type: 'confirm', label: 'Depth, Participation, Objects o Layers · Retorn per aplicar', optional: true,
  }], 1),
  SaveClippingSectionViews: def('Desa les vistes de secció', [
    { type: 'confirm', label: 'Projecció, retall i pla de construcció · Retorn per desar', optional: true },
  ], 1),
  ViewClippingSections: def('Mostra les seccions', [{
    type: 'confirm', label: 'Tria una vista per a cada pla de retall',
  }], 1),
  SaveClippingSectionCPlanes: def('Desa els plans de construcció de secció', [], 1),
  ...Object.fromEntries(
    ['CPlane', 'X', 'Y', 'Custom', 'World'].map((dir) => [
      'ClippingSections' + dir,
      def(dir === 'World' ? 'Seccions paral·leles al pla XY mundial' : 'Seccions segons ' + dir, [
        ...(dir === 'Custom' ? [p('Origen de la direcció'), p('Final de la direcció')] : []),
        place,
      ]),
    ]),
  ),
}
export const clippingVariants = {
  clippingsections: 'ClippingSectionsCPlane',
  ...Object.fromEntries(
    ['X', 'Y', 'Custom', 'CPlane', 'World'].map((dir) => [
      'clippingsections pause dir=' + dir.toLowerCase(),
      'ClippingSections' + dir,
    ]),
  ),
}
const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export function clipOption(cmd, s) {
  if (!Object.hasOwn(clippingCommands, cmd) || !s.includes('=')) return null
  const [key, v] = s
    .toLowerCase()
    .split('=')
    .map((t) => t.replace(/^_/, ''))
  if (cmd === 'ClippingPlaneProperties') {
    if (key === 'depth' && /^(off|no|0)$/.test(v)) return { key, value: null }
    if (key === 'depth' && Number.isFinite(+v) && +v > 0) return { key, value: +v }
    if (key === 'participation' && ['all', 'include', 'exclude'].includes(v)) return { key, value: v }
    if (key === 'objects' || key === 'layers') {
      const ids = v === 'none' ? [] : [...new Set(v.split(','))]
      if (ids.every(id => guid.test(id))) return { key, value: ids }
    }
  }
  if (cmd === 'SaveClippingSectionViews') {
    if (key === 'projection' && ['parallel', 'perspective'].includes(v)) return { key, value: v }
    if (['clip', 'setcplane'].includes(key) && ['yes', 'no'].includes(v)) return { key, value: v }
  }
  if (cmd === 'ViewClippingSections' &&
      ['clip', 'clearothersections', 'setview', 'setcplane'].includes(key) && ['yes', 'no'].includes(v))
    return { key, value: v }
  if (cmd.startsWith('ClippingSections') && ['clip', 'flip'].includes(key) && ['yes', 'no'].includes(v))
    return { key, value: v }
  if (cmd.startsWith('ClippingSections') && key === 'depth' && v.trim() && Number.isFinite(+v) && +v > 0)
    return { key, value: +v }
  if (cmd.startsWith('ClippingSections') && key === 'name' && /^[\p{L}\p{N}_.-]{1,60}$/u.test(v))
    return { key, value: s.split('=')[1] }
  if (cmd === 'ExtractClippingSections' && /^(yes|no)$/.test(v)) {
    if (/^curves?$/.test(key)) return { key: 'curves', value: v }
    if (/^hatch(es)?$/.test(key)) return { key: 'hatches', value: v }
    if (key === 'group') return { key, value: v }
  }
  if (cmd === 'ExtractClippingSlices') {
    if (['useclippingplanedepth','group'].includes(key) && /^(yes|no)$/.test(v)) return {key,value:v}
    if (key === 'thickness' && v && Number.isFinite(+v) && +v >= 0) return {key,value:+v}
    if (key === 'location' && ['front','center','back'].includes(v)) return {key,value:v}
  }
  throw Error('Opció de secció no admesa «' + s + '».')
}
function settings(a) {
  try {
    return JSON.parse(a.getUserString(attrKey) || 'null')
  } catch {
    return null
  }
}
export function adoptNativeClippingSettings(model, report) {
  const viewports = report?.modelViewports || []
  const labels = {
    Top: ['top', 'superior'], Front: ['front', 'frontal'],
    Right: ['right', 'dreta', 'derecha'], Perspective: ['perspective', 'perspectiva'],
  }
  const mapped = new Map()
  for (const [view, names] of Object.entries(labels)) {
    const matches = viewports.filter(item => names.includes(item.name.trim().toLowerCase()))
    if (matches.length === 1) mapped.set(view, matches[0].id)
  }
  for (const view of Object.keys(labels)) {
    if (mapped.has(view)) continue
    const matches = viewports.filter(item => item.projection === view && ![...mapped.values()].includes(item.id))
    if (matches.length === 1) mapped.set(view, matches[0].id)
  }
  model.nativeClipViewports = mapped
  model.nativeSectionBoundaries = report?.sectionBoundaries || null
  model.nativeClipping = new Map(Object.entries(report?.clippingSettings || {}).map(([id, settings]) => {
    const viewportIds = new Set(report.clippingViewportIds?.[id])
    const views = [...mapped].filter(([, viewport]) => viewportIds.has(viewport)).map(([view]) => view)
    return [id, { ...settings, views, viewportIds }]
  }))
}
export function appliesClipping(clip, id, layerId) {
  if (clip.participation) {
    const { objects, layers, exclude } = clip.participation
    return (objects.includes(id) || layers.includes(layerId)) !== exclude
  }
  return !clip.targets || clip.targets.includes(id)
}
function state(model, id, g, a) {
  if (g.objectType.value !== clipType) return null
  const saved = settings(a) || { targets: null, depth: null, keepOpposite: true }
  const imported = model.nativeClipping.get(id)
  const native = saved.keepOpposite ? imported : undefined
  const [u, v] = [g.domain(0), g.domain(1)],
    origin = g.pointAt(u[0], v[0]),
    center = g.pointAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2),
    x = V.unit(V.sub(g.pointAt(u[1], v[0]), origin)),
    y = V.unit(V.sub(g.pointAt(u[0], v[1]), origin))
  return { id, origin, center, x, y, normal: V.unit(V.cross(x, y)), ...saved, ...native, ...saved.editedSettings,
    views: saved.views ?? native?.views ?? [], viewportIds: imported?.viewportIds }
}
export function isClippingWidget(m, id) {
  return !!id && m.withObject(id, (g) => g.objectType.value === clipType)
}
export function clipWidget(m, id) {
  return m.withObject(id, (g, a) => state(m, id, g, a))
}
export function needsClippingSliceKernel(m,ids,options) {
  const settings=sliceOptions(options)
  const targets=m.entries().filter(entry=>['Brep','Extrusion'].includes(entry.kind) && entry.visible)
  return ids.some(id=>{
    const widget=clipWidget(m,id)
    return widget && targets.some(entry=>appliesClipping(widget,entry.id,entry.layerId) &&
      m.withObject(entry.id,(g,_,t)=>{
        if(!g.isSolid || planarSliceData(m,g,t))return false
        const [lo,hi]=sliceInterval(widget,settings)
        return m.recordHistory || fastSlice(m,entry,g,widget,lo,hi,t)===null
      }))
  })
}
const cache = new WeakMap()
function writeClippingViews(model, id, views) {
  model.withObject(id, (_g, attrs) => {
    const old = settings(attrs) || { targets: null, depth: null, keepOpposite: true }
    attrs.setUserString(attrKey, JSON.stringify({ ...old, views }))
  })
}
export function setClippingViewport(model, id, viewport, enabled) {
  if (!model.entries().some((entry) => entry.id === id && entry.kind === 'ClipPlane')) return
  const { views } = clipWidget(model, id)
  if (views.includes(viewport) === enabled) return
  model.change(() => writeClippingViews(model, id,
    enabled ? [...views, viewport] : views.filter((name) => name !== viewport)))
}
export function restoreClippingSet(model, viewport, clipIds) {
  const wanted = new Set(clipIds)
  const changes = []
  for (const { id, kind } of model.entries()) {
    if (kind !== 'ClipPlane') continue
    const { views } = clipWidget(model, id)
    if (views.includes(viewport) === wanted.has(id)) continue
    changes.push([id, wanted.has(id) ? [...views, viewport] : views.filter(name => name !== viewport)])
  }
  if (changes.length) model.change(() => {
    for (const [id, views] of changes) writeClippingViews(model, id, views)
  })
}
export function updateClippingViewports(model, assignments) {
  const clips = model.entries().filter(entry => entry.kind === 'ClipPlane').map(({ id }) =>
    ({ id, original: clipWidget(model, id).views }))
  const changes = []
  for (const { id, original } of clips) {
    const views = new Set(original)
    for (const assignment of assignments) {
      if (assignment.id === id) {
        if (assignment.enable) views.add(assignment.viewport)
        else views.delete(assignment.viewport)
      } else if (assignment.clear) views.delete(assignment.viewport)
    }
    if (views.size !== original.length || original.some(name => !views.has(name)))
      changes.push([id, [...views]])
  }
  if (changes.length) model.change(() => {
    for (const [id, views] of changes) writeClippingViews(model, id, views)
  })
}
export function clippingState(m, view, nativeViewportIds = [], clipIds) {
  let c = cache.get(m)
  if (!c || c.doc !== m.doc || c.rev !== m.revision || c.native !== m.nativeClipping) {
    c = {
      doc: m.doc,
      rev: m.revision,
      native: m.nativeClipping,
      items: m
        .entries()
        .filter((e) => e.kind === 'ClipPlane')
        .map((e) => m.withObject(e.id, (g, a) => state(m, e.id, g, a)))
        .filter(Boolean),
    }
    cache.set(m, c)
  }
  if (clipIds !== undefined) return c.items.filter(w => clipIds.includes(w.id))
  return c.items.filter(w => w.views.includes(view) ||
    nativeViewportIds.some(id => w.viewportIds?.has(id)))
}
function frameXform(r, o, x, y, n, t) {
  const xf = t(r.Transform.identity())
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) xf['m' + j + i] = [x, y, n, o][i][j]
  return xf
}
function widget(m, origin, x, y, scope, o, view, name, t) {
  const a = t(m.attr(name)),
    g = t(m.r.CommonObject.decode(seed)),
    normal = V.unit(V.cross(x, y))
  if (!g || !g.transform(frameXform(m.r, origin, x, y, normal, t)))
    throw Error('El nucli no ha pogut transformar el pla de retall.')
  a.setUserString(
    attrKey,
    JSON.stringify({
      views: o.clip === 'no' ? [] : [view],
      targets: scope?.length ? [...scope] : null,
      depth: o.depth ?? null,
    }),
  )
  return m.checkId(m.objects.add(g, a))
}
function selected(m, ids) {
  return ids.map((id) =>
    m.withObject(id, (g, a) => {
      const value = state(m, id, g, a)
      if (!value) throw Error('Selecciona widgets de secció editables de Traça.')
      return value
    }),
  )
}
export function editClippingProperties(m, ids, o) {
  if (!Object.keys(o).length)
    throw Error('Indica Depth, Participation, Objects o Layers abans de prémer Retorn.')
  m.editable(ids)
  const widgets = selected(m, ids)
  if (Object.hasOwn(o, 'depth') && o.depth !== null && (!Number.isFinite(o.depth) || o.depth <= 0))
    throw Error('La profunditat ha de ser superior a zero.')
  const changesParticipation = o.participation !== undefined || o.objects !== undefined || o.layers !== undefined
  if (o.objects || o.layers) {
    const objectIds = new Set(m.entries().filter(entry => entry.kind !== 'ClipPlane').map(entry => entry.id))
    const layerIds = new Set(m.layerList().map(layer => layer.id))
    if (o.objects?.some(id => !objectIds.has(id)) || o.layers?.some(id => !layerIds.has(id)))
      throw Error('Els identificadors han de ser d’objectes i capes del model.')
  }
  for (const widget of widgets) m.withObject(widget.id, (_g, attrs) => {
    const previous = settings(attrs) || { views: widget.views, keepOpposite: true }
    const editedSettings = { ...previous.editedSettings }
    if (Object.hasOwn(o, 'depth')) editedSettings.depth = o.depth
    if (changesParticipation) {
      editedSettings.participation = o.participation === 'all' ? null : {
        exclude: o.participation ? o.participation === 'exclude' : widget.participation?.exclude || false,
        objects: o.objects ?? widget.participation?.objects ?? widget.targets ?? [],
        layers: o.layers ?? widget.participation?.layers ?? [],
      }
      previous.targets = null
    }
    attrs.setUserString(attrKey, JSON.stringify({ ...previous, editedSettings }))
  })
}
export function executeClipping(m, cmd, ids, args, ax, o, view, hooks, manifold) {
  if (cmd === 'SelClippingPlaneInViewport')
    return { ids: [...new Set([...ids, ...clippingState(m, view).map((w) => w.id)])] }
  if (cmd === 'ClippingPlane') {
    const [a, b] = args,
      d = V.sub(b, a),
      dx = V.dot(d, ax.x),
      dy = V.dot(d, ax.y)
    if (Math.min(Math.abs(dx), Math.abs(dy)) <= m.settings.modelAbsoluteTolerance)
      throw Error('El rectangle del pla necessita amplada i alçada.')
    const origin = V.add(a, V.add(V.mul(ax.x, Math.min(0, dx)), V.mul(ax.y, Math.min(0, dy))))
    return owned((t) => [
      widget(
        m,
        origin,
        V.mul(ax.x, Math.abs(dx)),
        V.mul(ax.y, Math.abs(dy)),
        null,
        {},
        view,
        'Pla de retall',
        t,
      ),
    ])
  }
  if (cmd.startsWith('ClippingSections')) {
    const mode = cmd.slice(16)
    let x = ax.x,
      y = ax.y
    if (mode === 'World') {
      x = o.flip === 'yes' ? [-1, 0, 0] : [1, 0, 0]
      y = [0, -1, 0]
    } else if (mode === 'X') y = ax.n
    else if (mode === 'Y') {
      x = ax.y
      y = ax.n
    } else if (mode === 'Custom') {
      const d = V.sub(args[1], args[0]),
        dir = V.sub(d, V.mul(ax.n, V.dot(d, ax.n)))
      if (Math.hypot(...dir) < 1e-9)
        throw Error('La direcció ha de tenir una projecció al pla de construcció.')
      x = V.unit(dir)
      y = ax.n
    }
    if (mode !== 'World' && o.flip === 'yes') y = V.mul(y, -1)
    const boxes = m
        .entries()
        .filter((e) => e.kind !== 'ClipPlane' && (!ids.length || ids.includes(e.id)))
        .map((e) =>
          m.withObject(e.id, (g, a, t) => {
            const b = t(g.getBoundingBox())
            return V.dist(b.min, b.max)
          }),
        ),
      size = Math.max(1, ...boxes) * 0.65,
      already = m.entries().filter((e) => e.kind === 'ClipPlane').length
    return owned((t) =>
      args
        .at(-1)
        .map((point, i) =>
          widget(
            m,
            mode === 'World' ? point : V.sub(point, V.mul(V.add(x, y), size / 2)),
            V.mul(x, size),
            V.mul(y, size),
            ids,
            o,
            view,
            (o.name || 'Secció') + '_' + String(already + i + 1).padStart(2, '0'),
            t,
          ),
        ),
    )
  }
  if (cmd === 'ClippingPlaneProperties') {
    editClippingProperties(m, ids, o)
    return { ids, message: 'Propietats de retall actualitzades.' }
  }
  const widgets = selected(m, ids)
  if (cmd === 'ViewClippingSections') {
    const views = hooks.rui18?.()?.views
    if (!views) throw Error('No hi ha una vista del model disponible.')
    const revision = m.revision
    displaySectionViews(m, views, widgets, args[0], o)
    if (m.revision !== revision) hooks.changed()
    return {}
  }
  if (cmd === 'SaveClippingSectionViews') {
    const screen = hooks?.viewDimensions?.(view) || [640, 480]
    const names = saveSectionViews(m, widgets, ax, o, screen)
    return { ids, message: 'Vistes de secció desades · ' + names.join(', ') }
  }
  if (['EnableClippingPlane', 'DisableClippingPlane', 'ClearClippingSections'].includes(cmd)) {
    for (const w of widgets) {
      const target = cmd === 'ClearClippingSections' ? args[0] : view
      if (!/^all$/i.test(target) && !['Top', 'Front', 'Right', 'Perspective', view].includes(target))
        throw Error('Tria una vista existent o All.')
      const views = new Set(w.views)
      if (cmd === 'EnableClippingPlane') views.add(view)
      else if (/^all$/i.test(target)) views.clear()
      else views.delete(target)
      writeClippingViews(m, w.id, [...views])
    }
    return ids
  }
  if (cmd === 'SaveClippingSectionCPlanes') {
    for (const w of widgets) {
      const name = m.withObject(w.id, (g, a) => a.name)
      planeFromObject(m, 'NamedCPlaneSave', [name], { origin: w.origin, x: w.x, y: w.y, n: w.normal })
    }
    return ids
  }
  if (cmd === 'ExtractClippingSlices') return extractSlices(m, widgets, o, manifold)
  return extractSections(m, widgets, o, hooks)
}

function sectionOutputAttributes(m, name, color, t, layerIndex) {
  const attrs = t(layerIndex===undefined ? m.attr(name) : new m.r.ObjectAttributes())
  if (layerIndex!==undefined) {
    attrs.name=name
    attrs.layerIndex=layerIndex
  }
  const value = Number.parseInt(color.slice(1),16)
  attrs.colorSource = m.r.ObjectColorSource.ColorFromObject
  attrs.objectColor = { r: value >> 16, g: (value >> 8) & 255, b: value & 255, a: 255 }
  return attrs
}

function sliceRegions(m, shapes, w) {
  const curves = shapes.filter(shape => shape instanceof m.r.Curve && shape.isClosed)
  const rings = curves.map(curve => ({
    curve,
    points: curveSegments(curve, m.settings.modelAbsoluteTolerance).map(({p}) => {
      const delta = V.sub(p, w.origin)
      return new Vector2(V.dot(delta, w.x), V.dot(delta, w.y))
    }),
  }))
  return sectionRegions(rings)
}

function sectionFace(m, {outer,holes}, plane, t) {
  const k = m.subdKernel
  const outline = toNewKernel(m, outer.curve, t)
  let b
  if (holes.length) {
    const range = key => {
      const values = outer.points.map(p=>p[key])
      const pad = m.settings.modelAbsoluteTolerance
      return new k.Interval(Math.min(...values)-pad,Math.max(...values)+pad)
    }
    b = t(new k.Brep())
    const surface = t(new k.PlaneSurface(plane,range('x'),range('y')))
    const face = t(t(b.faces).add(b.addSurface(surface)))
    const loops = t(b.loops)
    if (!t(loops.addPlanarFaceLoop(face.faceIndex,k.BrepLoopType.Outer,[outline])))
      throw Error('No s’ha pogut preparar el contorn exterior de la trama.')
    for (const hole of holes) {
      const curve = toNewKernel(m, hole.curve, t)
      if (!t(loops.addPlanarFaceLoop(face.faceIndex,k.BrepLoopType.Inner,[curve])))
        throw Error('No s’ha pogut conservar un forat de la trama de secció.')
    }
    b.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
  } else {
    b = t(k.Brep.createTrimmedPlane(plane,outline))
  }
  if (!b?.isValid) throw Error('No s’ha pogut preparar el contorn de la trama de secció.')
  return b
}

function extractHatches(m, shapes, w, style, t) {
  const regions = sliceRegions(m, shapes, w)
  if (!regions.length) return []
  const k = m.subdKernel
  if (!k) throw Error('Cal el nucli 3DM per extreure trames de secció.')
  const base = new k.Point3d(...w.origin)
  const plane = new k.Plane(base,new k.Vector3d(...w.x),new k.Vector3d(...w.y))
  const attrs = sectionOutputAttributes(m, 'Trama de secció', style.hatchColor, t)
  return regions.map(region => {
    const hatch = t(k.Hatch.createFromBrep(sectionFace(m, region, plane, t), 0, style.pattern, style.hatchRotation, style.hatchScale, base))
    if (!hatch?.isValid) throw Error('No s’ha pogut construir la trama de secció.')
    const editable = toEditorKernel(m, hatch, t)
    editable.patternIndex = style.pattern
    return m.checkId(m.objects.add(editable, attrs))
  })
}

function thinSlices(m,e,w,t,paths) {
  const regions = sliceRegions(m, paths, w)
  if (!regions.length) return []
  if (e.kind !== 'Mesh') {
    const k = m.subdKernel
    const plane = new k.Plane(new k.Point3d(...w.origin),new k.Vector3d(...w.x),new k.Vector3d(...w.y))
    return regions.map(region => toEditorKernel(m, sectionFace(m, region, plane, t), t))
  }
  return regions.map(({outer,holes}) => {
    const mesh = t(new m.r.Mesh()), verts = t(mesh.vertices()), faces = t(mesh.faces())
    const points = [outer, ...holes].map(ring=>ring.points.map(p=>p.clone()))
    const triangles = ShapeUtils.triangulateShape(points[0],points.slice(1))
    for (const p of points.flat()) verts.add(...V.add(w.origin,V.add(V.mul(w.x,p.x),V.mul(w.y,p.y))))
    for (const triangle of triangles) faces.addTriFace(...triangle)
    t(mesh.normals()).computeNormals()
    return mesh
  })
}

const sliceKinds = new Set(['Brep','Mesh','Surface','Extrusion'])
const sliceOffsets = {front:0,center:-0.5,back:-1}

function sliceOptions(options) {
  return {
    useDepth: options.useclippingplanedepth === 'yes',
    thickness: options.thickness ?? 1,
    location: options.location || 'center',
    group: options.group !== 'no',
  }
}

export function validSliceHistoryArgs(args) {
  if (!Array.isArray(args) || args.length!==3) return false
  const [settings,part,count]=args
  return settings && typeof settings.useDepth==='boolean' && Number.isFinite(settings.thickness) &&
    settings.thickness>=0 && Object.hasOwn(sliceOffsets,settings.location) &&
    (settings.group===undefined || typeof settings.group==='boolean') &&
    Number.isInteger(part) && Number.isInteger(count) && count>0 && part>=0 && part<count
}

function sliceInterval(w,settings) {
  const thickness=settings.useDepth ? w.depth || 0 : settings.thickness
  const lo=thickness*sliceOffsets[settings.useDepth ? 'front' : settings.location]
  return [lo,lo+thickness]
}

function planarSliceData(m,g,t) {
  try { return polyData(m,g,t) }
  catch { return null }
}

function fastSlice(m,e,g,w,lo,hi,t) {
  const torus=torusSlice(m,g,w,lo,hi,t)
  if(torus!==null)return torus
  if(lo!==hi)return curvedSolidSlice(m,g,w,lo,hi,t)
  const paths=analyticSectionGeometry(m,w.origin,w.normal,t,g)
  return paths===null ? null : thinSlices(m,e,w,t,paths)
}

function slicePieces(m,e,g,w,settings,module,t) {
  if(e.kind==='Mesh' && !g.isClosed)return []
  const [lo,hi]=sliceInterval(w,settings)
  const fast=fastSlice(m,e,g,w,lo,hi,t)
  if(fast!==null)return fast.filter(piece=>piece?.isValid)
  const data=planarSliceData(m,g,t)
  if(!data && g.isSolid && e.kind!=='Mesh')return brepSlabSlice(m,g,w,lo,hi,t)
  if(lo===hi)return thinSlices(m,e,w,t,sectionGeometry(m,e.id,w.origin,w.normal,t,g))
  if(!data || !module || (!g.isSolid && e.kind!=='Mesh'))return null
  const distances=data.pts.map(p=>V.dot(w.normal,V.sub(p,w.origin)))
  if(!distances.some(d=>d>lo) || !distances.some(d=>d<hi))return []
  return clipPlanarSolid(m,module,data,w.normal,w.origin,lo,hi,t).filter(piece=>piece?.isValid)
}

export function regenerateClippingSlice(m, {inputs:[clip,source],args:[settings,index,count],output}) {
  const w=clipWidget(m,clip), entry=m.entries().find(e=>e.id===source)
  if (!w || !entry || !sliceKinds.has(entry.kind) || !appliesClipping(w,source,entry.layerId)) return
  invalidateModelTree(m,source)
  return m.withObject(source,(g,_,t)=>{
    let pieces
    try { pieces=slicePieces(m,entry,g,w,settings,m.manifold,t) }
    catch { return }
    // Keep the last valid result if replay is empty or the pieces cannot be mapped to the saved outputs.
    if (pieces?.length!==count) return
    return m.withObject(output,(_,attrs)=>{
      m.objects.delete(output)
      const id=m.checkId(m.objects.add(pieces[index],attrs))
      if (id!==output) throw Error('No s’ha pogut conservar la identitat del tall.')
      return id
    })
  })
}

export function regenerateClippingSlices(m,{output,inputs:[clip,...sources],args:[settings],sliceOutputs=[output]}) {
  const widget=clipWidget(m,clip)
  if (!widget) return
  const candidates=m.entries().filter(entry=>sources.includes(entry.id)).reverse()
  return owned(keep=>{
    const pieces=[]
    for (const entry of candidates) {
      invalidateModelTree(m,entry.id)
      const current=m.withObject(entry.id,(g,_,t)=>{
        try {
          return slicePieces(m,entry,g,widget,settings,m.manifold,t)?.map(shape=>keep(shape.duplicate()))
        } catch { return }
      })
      if (!current) return
      pieces.push(...current.map(shape=>({shape,color:entry.color})))
    }
    if (!pieces.length) return
    const {groups,layer}=m.withObject(sliceOutputs[0],(_,attrs)=>({groups:attrs.getGroupList(),layer:attrs.layerIndex}))
    const updated=pieces.map(({shape,color},index)=>{
      const id=sliceOutputs[index]
      if (id) return m.withObject(id,(_,attrs)=>{
        m.objects.delete(id)
        const next=m.checkId(m.objects.add(shape,attrs))
        if (next!==id) throw Error('No s’ha pogut conservar la identitat del tall.')
        return next
      })
      const attrs=sectionOutputAttributes(m,'Tall de secció',color,keep,layer)
      for (const group of groups) attrs.addToGroup(group)
      return m.checkId(m.objects.add(shape,attrs))
    })
    for (const old of sliceOutputs.slice(pieces.length)) m.objects.delete(old)
    if (settings.group && !groups.length && updated.length>1) executeObjectCommand(m,'Group',updated)
    return updated
  })
}

function extractSlices(m, widgets, options, module) {
  const targets = m.entries().filter(e => e.visible && sliceKinds.has(e.kind))
  const settings = sliceOptions(options)
  const results = []
  let unsupported = 0
  for (const w of widgets) {
    const section = [], sources=[], recorded=[]
    const ordered = m.recordHistory ? [...targets].reverse() : targets
    for (const e of ordered) {
      if (!appliesClipping(w,e.id,e.layerId)) continue
      m.withObject(e.id, (g, _a, t) => {
        const pieces=slicePieces(m,e,g,w,settings,module,t)
        if (pieces===null) {unsupported++;return}
        const attrs = sectionOutputAttributes(m, 'Tall de secció', e.color, t)
        const outputs=pieces.map(piece=>m.checkId(m.objects.add(piece,attrs)))
        section.push(...outputs)
        if (m.recordHistory && !m.worksessionReferences?.has(w.id) && !m.worksessionReferences?.has(e.id)) {
          sources.push(e.id)
          recorded.push(...outputs)
        }
      })
    }
    const historySettings=settings.useDepth
      ? {...settings,thickness:w.depth || 0,location:'front'} : settings
    const axes={x:w.x,y:w.y,n:w.normal}
    if (recorded.length===1 && sources.length===1)
      recordSurfaces(m,'ExtractClippingSlices',[w.id,sources[0]],[historySettings,0,1],axes,recorded)
    else if (recorded.length)
      recordClippingSlices(m,[w.id,...sources],historySettings,axes,recorded)
    if (options.group !== 'no' && section.length > 1) executeObjectCommand(m, 'Group', section)
    results.push(...section)
  }
  if (!results.length && !unsupported) throw Error('Els plans no generen cap tall tancat.')
  return {ids:results,message:results.length+' talls extrets.'+
    (unsupported ? ' Geometries que encara no es poden tallar: '+unsupported+'.' : '')}
}

function extractSections(m, widgets, options, hooks) {
  const curves = options.curves !== 'no', hatches = options.hatches === 'yes'
  if (!curves && !hatches) throw Error('Activa l’extracció de corbes o de trames.')
  const entries = m.entries()
  const targets = entries.filter(e => e.visible && ['Brep','Mesh','Surface','Extrusion','Curve','SubD'].includes(e.kind))
  const report = hooks?.sectionBoundaries?.() || m.nativeSectionBoundaries
  const layerColors = new Map(m.layerList().map(layer => [layer.id,layer.color]))
  const results = []
  for (const w of widgets) {
    const cutter = entries.find(e => e.id === w.id)
    const section = []
    for (const e of targets) {
      if (!appliesClipping(w,e.id,e.layerId)) continue
      m.withObject(e.id, (g, _a, t) => {
        const style = sectionBoundaryStyle(report, m.sectionStyleCopies, layerColors, e, cutter)
        const pattern = report?.patterns?.[style?.pattern]
        const fill = hatches && pattern && (!style.solidOnly || g.isSolid === true || g.isClosed === true)
        if (!curves && !fill) return
        const shapes = sectionGeometry(m, e.id, w.origin, w.normal, t, g)
        if (curves && shapes.length) {
          const attrs = sectionOutputAttributes(m, 'Contorn de secció', style?.color || e.color, t)
          for (const shape of shapes) section.push(m.checkId(m.objects.add(shape, attrs)))
        }
        if (fill) section.push(...extractHatches(m, shapes, w, style, t))
      })
    }
    if (options.group !== 'no' && section.length > 1) executeObjectCommand(m, 'Group', section)
    results.push(...section)
  }
  if (!results.length) throw Error(hatches && !curves
    ? 'Els plans no generen cap contorn tancat amb trama de secció.'
    : 'Els plans no intersequen cap objecte.')
  return results
}

export function nativeClipEditsPayload(model, assignedClips = new Set()) {
  const records = []
  const encoder = new TextEncoder()
  for (const { id, kind } of model.entries()) {
    if (kind !== 'ClipPlane') continue
    const saved = model.withObject(id, (_g, attrs) => settings(attrs))
    if (!saved) continue
    const authored = assignedClips.has(id) && !saved.keepOpposite
    const edit = authored ? {
      depth: saved.depth ?? null,
      participation: saved.targets ? { objects: saved.targets, layers: [], exclude: false } : null,
      ...saved.editedSettings,
    } : saved.editedSettings || {}
    const enabled = [], disabled = []
    if (saved.views && saved.keepOpposite && model.nativeClipping.has(id)) {
      for (const [name, viewport] of model.nativeClipViewports)
        (saved.views.includes(name) ? enabled : disabled).push(viewport)
    }
    const changedViews = enabled.length || disabled.length
    const fields = Number(Object.hasOwn(edit, 'depth')) + 2 * Number(Object.hasOwn(edit, 'participation')) +
      (changedViews ? 4 : 0) + (authored ? 8 : 0)
    if (!fields) continue
    const scope = edit.participation
    const objects = scope?.objects || [], layers = scope?.layers || []
    if (![id, ...objects, ...layers, ...enabled, ...disabled].every(value => guid.test(value)) ||
        objects.length > 150000 || layers.length > 150000)
      throw Error('Els identificadors del retall són invàlids.')
    const record = [encoder.encode(id), uint(fields), doubles([edit.depth ?? 0]),
      uint(scope ? (scope.exclude ? 2 : 1) : 0),
      uint(objects.length), ...objects.map(value => encoder.encode(value)),
      uint(layers.length), ...layers.map(value => encoder.encode(value))]
    if (changedViews) record.push(uint(enabled.length), ...enabled.map(value => encoder.encode(value)),
      uint(disabled.length), ...disabled.map(value => encoder.encode(value)))
    records.push(merge(record))
  }
  if (!records.length) return null
  if (records.length > 8192 || records.reduce((sum, record) => sum + record.length, 0) > 8388608)
    throw Error('Les modificacions de retall superen el límit del 3DM.')
  return { count: records.length, bytes: merge(records) }
}
