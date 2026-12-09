import { V } from './math.js'
import { appliesClipping, clipWidget, updateClippingViewports } from './cad-clipping.js'
import { applyViewportPose, saveNamedViewPose, savedSectionViews, viewNames } from './named-views.js'

function dimensions(model, widget, candidates) {
  const basis = [widget.x, widget.y, widget.normal]
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
  const included = candidates.filter((entry) => entry.kind !== 'ClipPlane' &&
    entry.visible && appliesClipping(widget, entry.id, entry.layerId))
  for (const { id } of included.length ? included : [widget]) {
    model.withObject(id, (geometry, _attrs, keep) => {
      const bounds = keep(geometry.getBoundingBox())
      if (![...bounds.min, ...bounds.max].every(Number.isFinite)) return
      for (let corner = 0; corner < 8; corner++) {
        const point = bounds.min.map((min, axis) => corner & (1 << axis) ? bounds.max[axis] : min)
        const offset = V.sub(point, widget.origin)
        for (let axis = 0; axis < 3; axis++) {
          const value = V.dot(offset, basis[axis])
          low[axis] = Math.min(low[axis], value)
          high[axis] = Math.max(high[axis], value)
        }
      }
    })
  }
  if (!low.every(Number.isFinite)) throw Error('No s’ha pogut enquadrar la secció.')
  return { low, high }
}

function frame(widget) {
  return { origin: widget.origin, x: widget.x, y: widget.y, n: widget.normal }
}

function sectionPose(model, widget, section, candidates) {
  const { low, high } = dimensions(model, widget, candidates)
  const { x, y, n, origin } = frame(widget)
  const center = V.add(origin, V.add(V.mul(x, (low[0] + high[0]) / 2), V.mul(y, (low[1] + high[1]) / 2)))
  const [width, height] = section.screen
  const aspect = width / height
  const minimum = model.settings.modelAbsoluteTolerance || 0.001
  const span = 1.1 * Math.max(high[1] - low[1], (high[0] - low[0]) / aspect, minimum * 10)
  const depthBeforePlane = Math.max(0, -low[2]), depthBeyondPlane = Math.max(0, high[2])
  const distance = depthBeforePlane + span * (section.perspective ? 1 / (2 * Math.tan(Math.PI / 10)) : 1)
  const near = Math.max(minimum / 10, (distance - depthBeforePlane) / 4)
  const far = distance + depthBeyondPlane + span
  const halfHeight = span / 2 * (section.perspective ? near / (distance - depthBeforePlane) : 1)
  const halfWidth = halfHeight * aspect
  const cplane = section.setCPlane ? { origin: center, x, y, n } : section.activeCPlane
  return {
    position: V.sub(center, V.mul(n, distance)),
    direction: n,
    up: V.mul(y, -1),
    target: center,
    perspective: section.perspective,
    screenPort: [0, 0, width, height],
    frustum: { left: -halfWidth, right: halfWidth, bottom: -halfHeight, top: halfHeight, near, far },
    cplane,
    section: { ...section, frame: frame(widget) },
  }
}

export function saveSectionViews(model, widgets, axes, options, screen) {
  const candidates = model.entries()
  const previous = savedSectionViews(model)
  const names = new Map(previous.map((view) => [view.name.toLocaleLowerCase(), view.section.id]))
  return widgets.map((widget) => {
    const base = model.withObject(widget.id, (_g, attrs) => attrs.name?.trim()) || 'Secció'
    let name = previous.find((item) => item.section.id === widget.id)?.name || base
    for (let suffix = 2; names.has(name.toLocaleLowerCase()) && names.get(name.toLocaleLowerCase()) !== widget.id; suffix++)
      name = base.slice(0, 120) + ' ' + suffix
    names.set(name.toLocaleLowerCase(), widget.id)
    return saveNamedViewPose(model, name, sectionPose(model, widget, {
      id: widget.id,
      screen: screen.map((value) => Math.max(1, Math.round(value))),
      perspective: options.projection !== 'parallel',
      clip: options.clip !== 'no',
      setCPlane: options.setcplane !== 'no',
      activeCPlane: options.setcplane === 'no' ? axes : undefined,
    }, candidates))
  })
}

export function displaySectionViews(model, views, widgets, destinations, options) {
  const entries = model.entries()
  const assignments = widgets.map((widget, index) => {
    const view = views.views.find(item => item.name === destinations[index] && !item.el.hidden)
    if (!view) throw Error('Tria una vista del model que estigui oberta.')
    const section = {
      perspective: Boolean(view.camera.isPerspectiveCamera),
      screen: [Math.max(1, view.width || 640), Math.max(1, view.height || 480)],
      setCPlane: options.setcplane === 'yes',
    }
    return { widget, view, pose: options.setview === 'yes' && sectionPose(model, widget, section, entries) }
  })
  updateClippingViewports(model, assignments.map(({ widget, view }) => ({
    id: widget.id, viewport: view.name, enable: options.clip !== 'no', clear: options.clearothersections !== 'no',
  })))
  for (const { widget, view, pose } of assignments) {
    const cplane = options.setcplane === 'yes' ? {
      origin: widget.center, x: widget.x, y: V.mul(widget.y, -1), n: V.mul(widget.normal, -1),
    } : undefined
    if (pose) {
      const { position, direction, up, perspective, frustum } = pose
      const name = model.withObject(widget.id, (_g, attrs) => attrs.name?.trim()) || 'Secció'
      const distance = V.dist(position, pose.target)
      const span = (frustum.top - frustum.bottom) * (perspective ? distance / frustum.near : 1)
      applyViewportPose(views, view, {
        name, position, x: V.cross(direction, up), y: up, n: V.mul(direction, -1), persp: perspective,
      }, frustum, distance, span, cplane)
    } else {
      if (cplane) {
        view.axes = cplane
        view.gridKey = null
      }
      views.setActive(view.name)
    }
  }
}

export function refreshSectionViews(model) {
  const saved = savedSectionViews(model)
  if (!saved.length) return
  const candidates = model.entries()
  const clips = new Set(candidates.filter(({ kind }) => kind === 'ClipPlane').map(({ id }) => id))
  for (const { name, section } of saved) {
    if (!clips.has(section.id)) continue
    const widget = clipWidget(model, section.id)
    const current = frame(widget)
    if (['origin', 'x', 'y', 'n'].some((key) => V.dist(current[key], section.frame[key]) > 1e-8))
      saveNamedViewPose(model, name, sectionPose(model, widget, section, candidates))
  }
}

export function nativeSectionViewPayload(model) {
  const saved = new Map(savedSectionViews(model).map((view) => [view.name.toLocaleLowerCase(), view]))
  if (!saved.size) return null
  const indices = viewNames(model)
  const records = indices.flatMap((name, index) => {
    const view = saved.get(name.toLocaleLowerCase())
    return view ? [{ index, ...view }] : []
  })
  if (!records.length) return null
  if (records.length > 8192) throw Error('El 3DM conté massa vistes de secció.')
  const clips = new Set(model.entries().filter(({ kind }) => kind === 'ClipPlane').map(({ id }) => id))
  const bytes = new Uint8Array(113 * records.length)
  const writer = new DataView(bytes.buffer)
  const encoder = new TextEncoder()
  for (const [i, record] of records.entries()) {
    const offset = i * 113
    const { cplane, section, index } = record
    const numbers = [...(cplane?.origin || [0, 0, 0]), ...(cplane?.x || [1, 0, 0]), ...(cplane?.y || [0, 1, 0])]
    if (numbers.length !== 9 || !numbers.every(Number.isFinite))
      throw Error('El 3DM conté un pla de secció invàlid.')
    const enabled = section.clip && clips.has(section.id)
    const id = enabled ? section.id : '00000000-0000-0000-0000-000000000000'
    writer.setUint32(offset, index, true)
    writer.setUint8(offset + 4, Number(enabled))
    bytes.set(encoder.encode(id), offset + 5)
    numbers.forEach((value, j) => writer.setFloat64(offset + 41 + j * 8, value, true))
  }
  return { count: records.length, bytes }
}
