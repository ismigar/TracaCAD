import { viewNames, restoreNamedView } from './named-views.js'

const key = 'tracacad.layerbook.v1'
const header = (l) => l.name.trimEnd().endsWith('>')
const addition = (l) => l.name.trimEnd().endsWith('+')
const read = (model) => {
  try {
    return JSON.parse(model.documentText(key)) || {}
  } catch {
    return {}
  }
}
export function layerSlide(layers, number) {
  if (!Number.isInteger(number) || number === 0) throw Error('Numera les capes a partir d’1.')
  const start = Math.min(layers.length - 1, Math.max(0, number > 0 ? number - 1 : layers.length + number))
  let index = layers.findIndex((l, i) => i >= start && !header(l))
  if (index < 0) index = layers.findLastIndex((l) => !header(l))
  if (index < 0) throw Error('Cal almenys una capa de contingut per a la presentació.')
  const visible = new Set()
  const byId = new Map(layers.map((l) => [l.id, l]))
  for (let i = index; i >= 0; i--) {
    const l = layers[i]
    if (header(l)) continue
    for (let ancestor = l; ancestor && !visible.has(ancestor.id); ancestor = byId.get(ancestor.parent))
      visible.add(ancestor.id)
    if (!addition(l)) break
  }
  return { layer: layers[index], index, visible }
}
export function showLayerSlide(model, number, prepare = false) {
  const layers = model.layerList(),
    slide = layerSlide(layers, number),
    book = read(model)
  model.change(() => {
    model.activeLayer = slide.layer.index
    for (const l of layers)
      if (l.visible !== slide.visible.has(l.id))
        model.editLayer(l.index, { visible: slide.visible.has(l.id) })
    if (prepare)
      for (const item of model.entries())
        if (item.kind === 'Text' || item.kind === 'TextDot' || item.kind === 'Annotation')
          model.withObject(item.id, (_, a) => {
            a.displayOrder = 2147483647
          })
    model.documentText(key, JSON.stringify({ ...book, current: slide.layer.id }))
  })
  return { ...slide, view: book.views?.[slide.layer.id] }
}
export function layerBook({ model, views, changed, dialog, notice }) {
  let bar, slideLabel
  const element = (tag, text) => {
    const el = document.createElement(tag)
    if (text != null) el.textContent = text
    return el
  }
  const layers = () => model.layerList()
  const position = () =>
    Math.max(
      0,
      layers().findIndex((l) => l.index === model.activeLayer),
    )
  function visit(number, prepare = false) {
    const slide = showLayerSlide(model, number, prepare)
    if (slide.view && viewNames(model).includes(slide.view)) restoreNamedView(model, views, slide.view)
    if (slideLabel)
      slideLabel.textContent = slide.index + 1 + ' / ' + layers().length + ' · ' + slide.layer.name
    changed([])
    return slide
  }
  function stop() {
    bar?.remove()
    bar = null
    slideLabel = null
  }
  function step(direction) {
    const all = layers(),
      start = position()
    let i = start + direction
    while (i >= 0 && i < all.length && header(all[i])) i += direction
    return visit(i < 0 || i >= all.length ? start + 1 : i + 1)
  }
  function start() {
    if (bar) return
    bar = element('div')
    bar.className = 'layerbook-controls'
    bar.setAttribute('aria-label', 'Presentació de capes')
    const button = (text, fn) => {
      const b = element('button', text)
      b.onclick = fn
      return b
    }
    slideLabel = element('span')
    const number = element('input')
    number.type = 'number'
    number.title = 'Ves al número de capa'
    number.setAttribute('aria-label', number.title)
    number.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.stopPropagation()
        const n = Number(number.value)
        if (Number.isInteger(n) && n) visit(n)
      }
    }
    bar.append(
      button('Anterior', () => step(-1)),
      slideLabel,
      button('Següent', () => step(1)),
      number,
      button('Atura', stop),
    )
    document.querySelector('#views').append(bar)
    visit(position() + 1)
  }
  function assignView() {
    const form = element('form')
    form.className = 'formrow'
    const select = element('select'),
      scope = element('select'),
      go = element('button', 'Aplica')
    const choices = viewNames(model)
    select.add(new Option('Sense vista inicial', ''))
    for (const n of choices) select.add(new Option(n, n))
    const all = layers(),
      i = position(),
      book = read(model)
    select.value = book.views?.[all[i].id] || ''
    for (const [v, t] of [
      ['current', 'Capa actual'],
      ['after', 'Des de l’actual fins al final'],
      ['all', 'Totes les capes'],
    ])
      scope.add(new Option(t, v))
    for (const [label, control] of [
      ['Vista amb nom', select],
      ['Capes', scope],
    ]) {
      const wrap = element('label', label)
      wrap.className = 'field'
      wrap.append(control)
      form.append(wrap)
    }
    form.append(go)
    const d = dialog('Vistes inicials de la presentació', form)
    form.onsubmit = (e) => {
      e.preventDefault()
      const map = { ...book.views }
      for (const layer of scope.value === 'all' ? all : scope.value === 'after' ? all.slice(i) : [all[i]]) {
        if (select.value) map[layer.id] = select.value
        else delete map[layer.id]
      }
      model.change(() => model.documentText(key, JSON.stringify({ ...book, views: map })))
      changed()
      d.close()
    }
  }
  function action(cmd) {
    if (!cmd.startsWith('LayerBook')) return false
    switch (cmd) {
      case 'LayerBookOpen':
        start()
        break
      case 'LayerBookStop':
        stop()
        break
      case 'LayerBookPrevious':
        step(-1)
        stop()
        break
      case 'LayerBookNext':
        step(1)
        stop()
        break
      case 'LayerBookFirst':
        visit(1)
        stop()
        break
      case 'LayerBookViews':
        assignView()
        break
      case 'LayerBookPrepare':
        visit(1, true)
        stop()
        notice('Presentació a punt per desar.')
        break
      case 'LayerBookPrint': {
        const book = read(model),
          summary = element(
            'pre',
            layers()
              .map((l, i) => i + 1 + '. ' + l.name + (book.views?.[l.id] ? ' · ' + book.views[l.id] : ''))
              .join('\n'),
          )
        dialog('Capes i vistes inicials', summary)
        break
      }
      default:
        return false
    }
    return true
  }
  return { action, stop }
}
