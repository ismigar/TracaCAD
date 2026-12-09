import { PerspectiveCamera, Vector3 } from 'three'
import { addSceneLight } from './lighting.js'
import { rememberViewport } from './cad-viewport.js'
import { goldSelection } from './gold-actions.js'

const variants = {
  selectionfilternone: 'SelectionFilterNone',
  viewcapturetoclipboard: 'ViewCaptureToClipboard',
  'viewportproperties projection twopointperspective enter': 'TwoPointPerspective',
  viewportproperties: 'ViewportProperties',
  'setspotlighttoview newspotlight': 'NewSpotlightFromView',
  setspotlighttoview: 'SpotlightFromView',
  'propertiespage pause edgesoftening': 'GoldEdgeProperties',
}
export const viewExtraNames = [...new Set(Object.values(variants))]
export const viewExtraMacro = (words) => variants[words.join(' ')]
function formInput(form, label, type, value) {
  const row = document.createElement('label'),
    input = document.createElement('input')
  row.textContent = label
  input.type = type
  input.value = value
  if (type === 'number') input.step = 'any'
  row.append(input)
  form.append(row)
  return input
}
function viewProperties(h, v) {
  const form = document.createElement('form')
  form.className = 'formrow'
  const title = formInput(form, 'Nom de la vista', 'text', v.title.textContent),
    span = formInput(form, 'Alçada del camp de visió', 'number', v.span)
  const lens = v.camera.isPerspectiveCamera
    ? formInput(form, 'Distància focal (mm)', 'number', v.camera.getFocalLength())
    : null
  const label = document.createElement('p')
  label.textContent = v.camera.isPerspectiveCamera ? 'Projecció en perspectiva' : 'Projecció paral·lela'
  form.prepend(label)
  const b = document.createElement('button')
  b.textContent = 'Aplica'
  form.append(b)
  const d = h.dialog('Propietats de la vista', form)
  form.onsubmit = (e) => {
    e.preventDefault()
    if (!(Number(span.value) > 0) || (lens && !(Number(lens.value) > 0)) || !title.value.trim()) return
    rememberViewport(h.views, v.name)
    v.span = Number(span.value)
    if (lens) v.camera.setFocalLength(Number(lens.value))
    v.title.textContent = title.value.trim()
    h.views.setActive(v.name)
    h.views.draw()
    d.close()
  }
}
export function twoPoint(views, v) {
  rememberViewport(views, v.name)
  const target = v.center.clone()
  if (!v.camera.isPerspectiveCamera) {
    views.orient('Perspective')
    v.camera = new PerspectiveCamera(36, 1, 0.01, 10000)
  }
  views.camera(v)
  const old = v.camera.position.clone()
  if (Math.hypot(old.x - target.x, old.y - target.y) < 1e-7) return
  v.center.z = old.z
  v.elev = 0
  v.fixedLook = false
  v.twoPoint = true
  v.frustumShift = null
  v.span = 2 * Math.tan((v.camera.fov * Math.PI) / 360) * Math.hypot(old.x - target.x, old.y - target.y)
  views.camera(v)
  v.frustumShift = [0, target.project(v.camera).y]
  v.title.textContent = 'Perspectiva de dos punts'
  views.setActive(v.name)
  views.draw()
}
export function extraViewAction(key, h) {
  if (!viewExtraNames.includes(key)) return false
  const { views, model } = h,
    v = views.views.find((i) => i.name === views.active)
  if (key === 'SelectionFilterNone') {
    views.selectionKinds = new Set(['none'])
    const button = document.getElementById('selection-filter')
    button.setAttribute('aria-pressed', 'true')
    button.classList.add('on')
    h.notice('Filtre de selecció sense tipus actius.')
    return true
  }
  if (key === 'GoldEdgeProperties') {
    h.goldAction('GoldEdgeSoftening')
    return true
  }
  if (key === 'ViewportProperties') {
    viewProperties(h, v)
    return true
  }
  if (key === 'TwoPointPerspective') {
    twoPoint(views, v)
    return true
  }
  if (key === 'ViewCaptureToClipboard') {
    const png = views.capturePNG()
    if (!h.post('imageClipboard', { bytes: png })) {
      const image = new Blob([h.decode(png)], { type: 'image/png' })
      navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]).then(
        () => h.notice('Vista copiada.'),
        (e) => h.notice(e.message, true),
      )
    }
    return true
  }
  views.camera(v)
  const position = v.camera.position.toArray(),
    target = v.center.toArray(),
    direction = v.camera.getWorldDirection(new Vector3()).toArray(),
    angle = v.camera.isPerspectiveCamera ? v.camera.fov : 36
  if (key === 'NewSpotlightFromView') {
    const id = addSceneLight(model, 'spot', {
      position,
      target,
      intensity: 100,
      color: '#ffffff',
      width: 1,
      angle,
    })
    h.changed([id])
    return true
  }
  goldSelection(h, ['Light'], (ids) => {
    model.change(() => {
      for (const id of ids)
        model.withObject(id, (g) => {
          if (!g.isSpotLight) throw Error('Selecciona un focus.')
          g.location = position
          g.direction = direction
          g.spotAngleRadians = (angle * Math.PI) / 360
        })
    })
    h.changed(ids)
  })
  return true
}
