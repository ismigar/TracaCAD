import { owned } from './model.js'
import { rgb, V } from './math.js'

const styles = {
  point: 'WorldPoint',
  spot: 'WorldSpot',
  sun: 'WorldDirectional',
  area: 'WorldRectangular',
}
export function addSceneLight(model, type, { position, target, intensity, color, width, angle }) {
  if (
    !styles[type] ||
    ![...position, ...target, intensity, width, angle].every(Number.isFinite) ||
    intensity <= 0 ||
    width <= 0 ||
    angle < 1 ||
    angle >= 179
  )
    throw Error('Revisa la posició, les mides i la intensitat del llum.')
  const direction = V.sub(target, position)
  if (type !== 'point' && Math.hypot(...direction) < 1e-9)
    throw Error('El punt de mira ha de ser diferent de la posició.')
  return model.change(() =>
    owned((t) => {
      const g = t(new model.r.Light()),
        r = model.r
      g.lightStyle = r.LightStyle[styles[type]]
      g.isEnabled = true
      g.location = position
      g.intensity = intensity
      g.diffuse = rgb(color)
      if (type !== 'point') g.direction = V.unit(direction)
      if (type === 'spot') g.spotAngleRadians = (angle * Math.PI) / 360
      if (type === 'area') {
        const n = V.unit(direction),
          x = V.unit(V.cross(Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], n))
        g.length = V.mul(x, width)
        g.width = V.mul(V.cross(n, x), width)
      }
      const label = {
        point: 'Llum puntual',
        spot: 'Focus',
        sun: 'Llum direccional',
        area: 'Llum d’àrea',
      }[type]
      g.name = label
      return model.checkId(model.objects.add(g, t(model.attr(label))))
    }),
  )
}
export function readSceneLight(model, id) {
  return model.withObject(id, g => g.isEnabled && g.intensity>0 ? lightRecord(model.r,g) : null)
}
export function readSunLight(model) {
  return owned(t => {
    const sun=t(t(model.settings.renderSettings()).sun)
    return sun.enableOn ? lightRecord(model.r,t(sun.light),'Sol') : null
  })
}
export function lightRecord(r,g,name) {
    const style = Object.keys(r.LightStyle).find((k) => r.LightStyle[k]?.value === g.lightStyle.value)
    const type = g.isPointLight
      ? 'POINT'
      : g.isDirectionalLight
        ? 'SUN'
        : g.isSpotLight
          ? 'SPOT'
          : g.isLinearLight || g.isRectangularLight
            ? 'AREA'
            : null
    if (!type) return null
    const color = g.diffuse
    return {
      type,
      name: name || g.name || 'Llum',
      cameraSpace: style?.startsWith('Camera'),
      location: g.location,
      direction: g.direction,
      color: [color.r, color.g, color.b].map((x) => x / 255),
      intensity: g.intensity,
      power: g.powerWatts,
      angle: 2 * g.spotAngleRadians,
      blend: 1 - g.hotSpot,
      length: g.length,
      width: g.width,
      shadow: g.shadowIntensity,
    }
}
export function lightPanel({ model, views, dialog, changed }) {
  const form = document.createElement('form')
  form.className = 'render-form'
  const select = document.createElement('select')
  for (const [k, v] of Object.entries({
    point: 'Puntual',
    spot: 'Focus',
    sun: 'Direccional',
    area: 'Àrea rectangular',
  }))
    select.add(new Option(v, k))
  function field(label, control) {
    const l = document.createElement('label'),
      s = document.createElement('span')
    s.textContent = label
    l.append(s, control)
    form.append(l)
    return control
  }
  const inp = (type, value) => Object.assign(document.createElement('input'), { type, value })
  const v = views.views.find((x) => x.name === views.active),
    center = v.center.toArray(),
    span = v.span
  field('Tipus', select)
  const tint = field('Color', inp('color', '#fff2dd')),
    equiv = field('Intensitat relativa', inp('number', 1))
  equiv.step = 'any'
  equiv.min = '.01'
  const coord = (p) => p.map((x) => +x.toFixed(4)).join(', ')
  const pos = field(
    'Posició XYZ',
    inp('text', coord(V.add(center, [span * 0.35, -span * 0.5, span * 0.8]))),
  )
  const aim = field('Punt de mira XYZ', inp('text', coord(center)))
  const size = field('Costat de l’àrea', inp('number', Math.max(0.01, +(span * 0.3).toFixed(2))))
  const aperture = field('Obertura del focus (°)', inp('number', 45))
  size.step = 'any'
  const msg = document.createElement('p'),
    b = document.createElement('button')
  b.textContent = 'Afegeix el llum'
  b.className = 'primary'
  form.append(msg, b)
  select.onchange = () => {
    aim.parentNode.hidden = select.value === 'point'
    size.parentNode.hidden = select.value !== 'area'
    aperture.parentNode.hidden = select.value !== 'spot'
  }
  select.onchange()
  const d = dialog('Llum del document', form)
  const point = (s) => {
    const tokens = s.split(',').map((v) => v.trim())
    if (tokens.length !== 3 || tokens.some((v) => !v))
      throw Error('Escriu tres coordenades separades per comes.')
    return tokens.map(Number)
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      const id = addSceneLight(model, select.value, {
        position: point(pos.value),
        target: point(aim.value),
        intensity: +equiv.value,
        color: tint.value,
        width: +size.value,
        angle: +aperture.value,
      })
      changed([id])
      d.close()
    } catch (err) {
      msg.textContent = err.message
    }
  }
}
