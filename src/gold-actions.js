import { V } from './math.js'
import { goldLinks } from './gold-action-list.js'
import {
  flipObjects,
  exportRhino5,
  mirrorQuadrants,
  orientOnGoldSurface,
  meshGoldSurfaces,
} from './gold-geometry.js'
import { surfaceHit } from './sculpt-viewport.js'

const element = (tag, text) => {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  return node
}
export function openGoldAction(key, h) {
  const { model, views, studio, dialog, notice, changed, post, select, decode, openBytes } = h,
    axes = views.axes()
  const name = h.filename().replace(/\.3dm$/i, '')
  if (Object.hasOwn(goldLinks, key)) {
    if (!post('goldLink', { key })) window.open(goldLinks[key], '_blank', 'noopener,noreferrer')
    return
  }
  if (key === 'newGold') {
    if (!post('newGold') && (!model.dirty || window.confirm('Vols substituir el document actual?')))
      h.reset()
    return
  }
  if (key === 'captureHD')
    return studio.saveFile(decode(views.capturePNG(1920, 1080)), name + '-1920x1080.png', 'png')
  if (key === 'wireframe' || key.startsWith('display'))
    return views.setDisplayMode(key === 'wireframe' ? 'Wireframe' : 'GGOLD', key === 'displayAll')
  if (key === 'unloadGraph') {
    studio.unloadGraph()
    return
  }
  if (key === 'exportAll5')
    return studio.saveFile(
      exportRhino5(
        model,
        model.entries().map((it) => it.id),
      ),
      name + ' (v5).3dm',
      '3dm',
    )
  if (key === 'draftOff') {
    views.draft = null
    views.draw()
    return
  }
  if (key === 'snapMesh') return snapMesh(h)
  const shapes =
    key === 'meshHalf'
      ? ['Brep', 'Surface', 'Extrusion']
      : key === 'fastRevolve'
        ? ['Curve']
        : key === 'draft'
          ? ['Brep', 'Surface', 'Extrusion', 'SubD', 'Mesh']
          : null
  return goldSelection(h, shapes, (ids) => {
    switch (key) {
      case 'exportSelected5':
        return studio.saveFile(exportRhino5(model, ids), name + ' (selecció v5).3dm', '3dm')
      case 'fastRevolve': {
        const o = axes.origin ?? [0, 0, 0]
        return changed(
          model.change(() => model.surface('Revolve', ids, [o, V.add(o, axes.n), 360], axes)),
        )
      }
      case 'flip':
        return changed(model.change(() => flipObjects(model, ids)))
      case 'meshHalf':
        return changed(model.change(() => meshGoldSurfaces(model, ids)))
      case 'mirrorFour':
        return changed(model.change(() => mirrorQuadrants(model, ids, axes)))
      case 'orientCopy':
      case 'orientMove': {
        const doc = model.doc
        const root = views.root,
          scope = new AbortController(),
          stop = () => {
            scope.abort()
            if (views.stopGoldPick === stop) views.stopGoldPick = null
          }
        views.stopGoldPick?.()
        views.stopGoldPick = stop
        document.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Escape' || e.key === 'Enter') stop()
          },
          { capture: true, signal: scope.signal },
        )
        root.addEventListener(
          'pointerdown',
          (e) => {
            if (e.button !== 0 || e.target.closest('button')) return
            e.preventDefault()
            e.stopImmediatePropagation()
            if (model.doc !== doc) {
              stop()
              return
            }
            const v = views.views.find((v) => v.el.contains(e.target))
            if (!v) return
            const rect = v.el.getBoundingClientRect(),
              hit = surfaceHit(
                views,
                v,
                { x: e.clientX - rect.left, y: e.clientY - rect.top },
                (id, i) => !ids.includes(id) && ['Brep', 'Surface', 'Extrusion'].includes(i.kind),
              )
            if (!hit) {
              notice('Tria un punt sobre la superfície de destinació.')
              return
            }
            try {
              const out = model.change(() =>
                orientOnGoldSurface(model, ids, hit, axes, key === 'orientCopy'),
              )
              changed(out)
              if (key === 'orientMove') stop()
              else notice('Còpia orientada. Tria un altre punt o prem Retorn.')
            } catch (err) {
              notice(err.message, true)
            }
          },
          { capture: true, signal: scope.signal },
        )
        notice('Clica la posició sobre la superfície de destinació. Esc per acabar.')
        return
      }
      case 'draft':
        return draftDialog(h, ids)
      default:
        throw Error('Acció de joieria desconeguda.')
    }
  })
}

export function goldSelection(h, kinds, callback) {
  const entries = h.model
    .entries()
    .filter((e) => !e.locked && e.visible && (!kinds || kinds.includes(e.kind)))
  const current = h.ids().filter((id) => entries.some((e) => e.id === id))
  if (current.length) return callback(current)
  if (!entries.length) throw Error('El document no conté cap objecte del tipus necessari.')
  const form = element('form'),
    list = element('select'),
    apply = element('button', 'Aplica')
  list.multiple = true
  list.size = Math.min(12, Math.max(3, entries.length))
  list.required = true
  list.setAttribute('aria-label', 'Objectes')
  for (const e of entries) list.add(new Option(e.name || e.kind, e.id))
  form.className = 'formrow'
  form.append(list, apply)
  const d = h.dialog('Tria els objectes', form)
  form.onsubmit = (e) => {
    e.preventDefault()
    const ids = [...list.selectedOptions].map((o) => o.value)
    if (!ids.length) return
    d.close()
    h.select(ids)
    try {
      callback(ids)
    } catch (err) {
      h.notice(err.message, true)
    }
  }
}
function snapMesh(h) {
  const meshes = h.model.entries().filter((e) => e.visible && !e.locked && e.kind === 'Mesh')
  if (!meshes.length && !h.views.meshConstraint) throw Error('El document no conté cap malla visible.')
  const form = element('form'),
    list = element('select'),
    offset = element('input'),
    label = element('label', 'Desplaçament de la cara'),
    apply = element('button', 'Aplica')
  form.className = 'formrow'
  list.add(new Option('Sense restricció', ''))
  for (const m of meshes) list.add(new Option(m.name || 'Malla', m.id))
  list.value = meshes.find((m) => h.ids().includes(m.id))?.id ?? ''
  list.setAttribute('aria-label', 'Malla de referència')
  offset.type = 'number'
  offset.step = 'any'
  offset.value = String(h.views.meshConstraint?.offset ?? 0)
  label.append(offset)
  form.append(list, label, apply)
  const d = h.dialog('Ajusta el cursor a una malla', form)
  form.onsubmit = (e) => {
    e.preventDefault()
    h.views.meshConstraint = list.value ? { id: list.value, offset: Number(offset.value) } : null
    d.close()
    h.notice(
      list.value
        ? 'Els punts es prendran sobre la malla escollida.'
        : 'Restricció de malla desactivada.',
    )
  }
}
function draftDialog(h, ids) {
  const form = element('form'),
    fields = []
  form.className = 'formrow'
  const axes = h.views.axes()
  for (const [label, initial] of [
    ['Angle inferior (vermell)', -5],
    ['Angle superior (blau)', 5],
    ['Direcció X', axes.n[0]],
    ['Direcció Y', axes.n[1]],
    ['Direcció Z', axes.n[2]],
  ]) {
    const row = element('label', label),
      input = element('input')
    input.type = 'number'
    input.step = 'any'
    input.required = true
    input.value = String(initial)
    row.append(input)
    form.append(row)
    fields.push(input)
  }
  const warning = element('small'),
    apply = element('button', 'Mostra els angles')
  form.append(apply, warning)
  const d = h.dialog('Anàlisi de l’angle de desemmotllament', form)
  form.onsubmit = (e) => {
    e.preventDefault()
    const [lo, hi, ...dir] = fields.map((f) => Number(f.value))
    if (lo > hi || lo < -90 || hi > 90 || Math.hypot(...dir) < 1e-12) {
      warning.textContent = 'Cal un interval ordenat entre −90° i 90° i una direcció vàlida.'
      return
    }
    h.views.draft = { ids: new Set(ids), lo, hi, direction: V.unit(dir) }
    h.views.draw()
    d.close()
  }
}
