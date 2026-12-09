import { Vector3, PerspectiveCamera, OrthographicCamera } from 'three'
import { V } from './math.js'
import { owned } from './model.js'
import { rememberViewport } from './cad-viewport.js'
import { restoreClippingSet, setClippingViewport } from './cad-clipping.js'

function table(model, fn) {
  const t = model.doc.namedViews()
  try {
    return owned((keep) => fn(t, keep))
  } finally {
    model.doc.delete.call(t)
  }
}
export function viewNames(model) {
  return table(model, (t, keep) => Array.from({ length: t.count }, (_, i) => keep(t.get(i)).name))
}
const clean = (n) => String(n || '').trim()
function indexOf(t, keep, n) {
  const match = clean(n).toLocaleLowerCase()
  for (let i = 0; i < t.count; i++) if (keep(t.get(i)).name.toLocaleLowerCase() === match) return i
  return -1
}
const key = 'tracacad.cameras.v1'
const loaded = new WeakMap()
const camerasOf = (model) => {
  try {
    const d = JSON.parse(model.documentText(key) || '{}')
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  } catch {
    return {}
  }
}
const cameraData = (name, vp) => ({
  name,
  position: vp.cameraLocation,
  x: vp.cameraX,
  y: vp.cameraY,
  n: vp.cameraZ,
  frustum: vp.getFrustum(),
  persp: vp.isPerspectiveProjection,
  distance: vp.targetDistance(true),
})
// The 8.x binding's getViewport points into ViewInfo. Decode imported views in a
// short-lived WASM instance so its borrowed views and their wrappers share one lifetime.
export async function loadNamedViews(model, kernelFactory, nativeReport) {
  const archive = table(model, (t, keep) => {
    if (!t.count) return null
    const subset = keep(new model.r.File3dm()),
      views = subset.namedViews()
    try {
      for (let i = 0; i < t.count; i++) views.add(keep(t.get(i)))
      return subset.toByteArray()
    } finally {
      subset.delete.call(views)
    }
  })
  const cache = new Map(), nativeViews = new Map()
  loaded.set(model, { cameras: cache, baseline: camerasOf(model), nativeViews })
  if (!archive) return
  const r = await kernelFactory(),
    doc = r.File3dm.fromByteArray(archive),
    views = doc.namedViews()
  try {
    for (let i = 0; i < views.count; i++) {
      const info = views.get(i),
        vp = info.getViewport()
      if (vp.isValidCamera && vp.isValidFrustum)
        cache.set(info.name.toLocaleLowerCase(), cameraData(info.name, vp))
      info.delete()
    }
  } finally {
    doc.delete.call(views)
    doc.delete()
  }
  const report = await nativeReport
  for (const view of report?.namedViewPlanes || []) {
    const ids = view.clippingPlanes
      .filter(clip => clip.enabled)
      .map(clip => report.clippingObjectIds?.[clip.id] || clip.id)
    nativeViews.set(view.name.toLocaleLowerCase(), { cplane: view.plane, clipIds: ids })
  }
}
function viewName(name) {
  const value = clean(name)
  if (!value || value.length > 128) throw Error('Indica un nom de vista d’entre 1 i 128 caràcters.')
  return value
}
export function saveNamedView(model, views, name) {
  const label = viewName(name)
  const view = views.views.find((v) => v.name === views.active)
  views.camera(view)
  const camera = view.camera
  const width = Math.max(1, view.width), height = Math.max(1, view.height)
  const halfHeight = camera.isPerspectiveCamera
    ? camera.near * Math.tan((camera.fov * Math.PI) / 360)
    : view.span / 2
  const halfWidth = halfHeight * (width / height)
  const offsetX = (view.frustumShift?.[0] || 0) * halfWidth
  const offsetY = (view.frustumShift?.[1] || 0) * halfHeight
  return writeNamedViewPose(model, label, {
    position: camera.position.toArray(),
    direction: camera.getWorldDirection(new Vector3()).toArray(),
    up: new Vector3().setFromMatrixColumn(camera.matrixWorld, 1).toArray(),
    target: view.center.toArray(),
    perspective: camera.isPerspectiveCamera,
    screenPort: [0, 0, width, height],
    frustum: {
      left: -halfWidth + offsetX, right: halfWidth + offsetX,
      bottom: -halfHeight + offsetY, top: halfHeight + offsetY,
      near: camera.near, far: camera.far,
    },
    cplane: view.axes,
  })
}

export function saveNamedViewPose(model, name, pose) {
  return writeNamedViewPose(model, viewName(name), pose)
}
function writeNamedViewPose(model, name, pose) {
  const { position, direction, up, target, perspective, screenPort, frustum, cplane, section } = pose
  return model.change(() =>
    table(model, (t, keep) => {
      const i = indexOf(t, keep, name)
      const info = keep(i >= 0 ? t.get(i) : new model.r.ViewInfo())
      const vp = keep(
        perspective ? model.r.ViewportInfo.defaultPerspective() : model.r.ViewportInfo.defaultTop(),
      )
      if (perspective && !vp.changeToPerspectiveProjection(V.dist(position, target), true, 50))
        throw Error('No s’ha pogut desar la projecció de perspectiva.')
      if (!vp.setCameraLocation(position))
        throw Error('El 3DM ha rebutjat la posició de la càmera.')
      // openNURBS can reject the intermediate frame while its previous up vector
      // is parallel to the new direction. Check the complete frame after both writes.
      vp.setCameraDirection(direction)
      if (!vp.setCameraUp(up) || !vp.isValidCamera ||
          V.dist(V.unit(vp.cameraDirection), V.unit(direction)) > 1e-8)
        throw Error('El 3DM ha rebutjat la càmera.')
      vp.targetPoint = target
      vp.screenPort = screenPort
      const { left, right, bottom, top, near, far } = frustum
      if (!vp.setFrustum(left, right, bottom, top, near, far))
        throw Error('No s’ha pogut desar la projecció.')
      info.name = name
      info.setViewport(vp)
      if (i < 0) t.add(info)
      else t.set(i, info)
      const cameras = camerasOf(model)
      Object.defineProperty(cameras, name.toLocaleLowerCase(), {
        value: { ...cameraData(name, vp), cplane: structuredClone(cplane), section: structuredClone(section) },
        enumerable: true,
        configurable: true,
        writable: true,
      })
      model.documentText(key, JSON.stringify(cameras))
      return name
    }),
  )
}
export function savedSectionViews(model) {
  return Object.values(camerasOf(model)).filter((camera) => camera?.section)
}
function namedCameraData(model,name) {
  const id = clean(name).toLocaleLowerCase()
  if (!viewNames(model).some((n) => n.toLocaleLowerCase() === id))
    throw Error('No hi ha cap vista desada amb aquest nom.')
  const saved = camerasOf(model)
  const imported = loaded.get(model),
    native = imported?.cameras.get(id)
  const sameAsImport = native && JSON.stringify(imported.baseline[id]) === JSON.stringify(saved[id])
  const authored = Object.hasOwn(saved, id) ? saved[id] : undefined
  const data = sameAsImport
    ? authored
      ? { ...native, cplane: authored.cplane, section: authored.section }
      : { ...native, nativeView: imported.nativeViews.get(id) }
    : authored || native
  if (
    !data ||
    ![data.position, data.n, data.x, data.y].every(
      (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite),
    ) ||
    !data.frustum
  )
    throw Error('La vista desada té una càmera invàlida.')
  const f = data.frustum
  const dist = Number.isFinite(data.distance) && data.distance > 0 ? data.distance : (f.near + f.far) / 2
  const span = (f.top - f.bottom) * (data.persp ? dist / f.near : 1)
  if (!Number.isFinite(span) || span <= 0) throw Error('L’enquadrament de la vista desada és invàlid.')
  return { data, f, dist, span }
}
export function savedViewConstructionPlane(model, name) {
  const id = clean(name).toLocaleLowerCase()
  if (!viewNames(model).some(value => value.toLocaleLowerCase() === id)) return undefined
  const cameras = camerasOf(model)
  return Object.hasOwn(cameras, id) ? cameras[id]?.cplane : undefined
}
export function namedRenderCamera(model,name) {
  const {data,f,dist,span}=namedCameraData(model,name)
  return {eye:data.position,target:V.sub(data.position,V.mul(data.n,dist)),up:data.y,
    perspective:data.persp,span,fov:data.persp?2*Math.atan((f.top-f.bottom)/(2*f.near))*180/Math.PI:0,
    shift:[(f.right+f.left)/(f.right-f.left),(f.top+f.bottom)/(f.top-f.bottom)]}
}
export function restoreNamedView(model, views, name) {
  const {data,f,dist,span}=namedCameraData(model,name)
  const v=views.views.find(v=>v.name===views.active)
  if (data.section) setClippingViewport(model, data.section.id, v.name, data.section.clip)
  else if (data.nativeView) restoreClippingSet(model, v.name, data.nativeView.clipIds)
  applyViewportPose(views, v, data, f, dist, span,
    data.section?.setCPlane ? data.cplane : data.nativeView?.cplane)
  return data.name
}

export function applyViewportPose(views, v, data, f, dist, span, cplane) {
  rememberViewport(views, v.name)
  v.center.fromArray(V.sub(data.position, V.mul(data.n, dist)))
  v.span = span
  v.camera = data.persp
    ? new PerspectiveCamera(
        (2 * Math.atan((f.top - f.bottom) / (2 * f.near)) * 180) / Math.PI,
        1,
        f.near,
        f.far,
      )
    : new OrthographicCamera()
  v.parallelDistance = data.persp ? undefined : dist
  v.cameraAxes = { x: data.x, y: data.y, n: data.n }
  v.az = Math.atan2(data.n[1], data.n[0])
  v.elev = Math.asin(Math.max(-1, Math.min(1, data.n[2])))
  v.fixedLook = true
  v.frustumShift = [(f.right + f.left) / (f.right - f.left), (f.top + f.bottom) / (f.top - f.bottom)]
  v.orientation = 'Named'
  if (cplane) {
    v.axes = structuredClone(cplane)
    v.gridKey = null
  }
  v.title.textContent = data.name
  views.setActive(v.name)
}
