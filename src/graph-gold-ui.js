import { bakeGoldRequests } from './graph-gold-runtime.js'

function el(tag, text) {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  return element
}
const cssColour = (c) =>
  c && ['r', 'g', 'b'].every((k) => Number.isFinite(c[k])) ? 'rgb(' + [c.r, c.g, c.b].join(',') + ')' : ''
const safeImage = (path, files) => {
  const raw = String(path || '').replaceAll('\\', '/'),
    pos = raw.toLowerCase().indexOf('grasshopper gold/')
  if (pos < 0 || !Array.isArray(files)) return null
  const relative = raw.slice(pos).toLowerCase()
  return files.find(
    (f) => typeof f === 'string' && f.toLowerCase() === relative && /\.(png|jpe?g|gif|webp)$/i.test(f),
  )
}
const button = (text, fn) => {
  const b = el('button', text)
  b.type = 'button'
  b.onclick = fn
  return b
}
const splitPoints = (raw) =>
  String(raw)
    .trim()
    .split(/\s*;\s*|\n+/)
    .filter(Boolean)
    .map((line) => {
      const parts = line
        .trim()
        .replace(/^[({]|[)}]$/g, '')
        .split(/[\s,]+/)
        .map(Number)
      if (parts.length !== 3 || !parts.every(Number.isFinite))
        throw Error('Escriu cada punt com X,Y,Z. Separa els punts amb un punt i coma.')
      return { kind: 'point', p: parts }
    })
function pointInput(ctrl, points) {
  return ctrl.config?.realtime && points.length ? { confirmed: points, cursor: points.at(-1) } : points
}
function selectedValues(editor, ctrl, forcePoints) {
  const ids = editor.h.goldSelection?.() || [],
    model = editor.h.model
  if (!ids.length && !ctrl.allowNone) throw Error('Selecciona primer els objectes a la vista del model.')
  if (ctrl.control === 'pick' && !ctrl.multiple && ids.length > 1)
    throw Error('Aquest control admet un únic objecte.')
  const filter = Number(ctrl.config?.filter ?? ctrl.filter ?? 0)
  const values = ids.map((id) =>
    model.withObject(id, (geo) => {
      const native = geo.objectType.value
      if (forcePoints) {
        if (!(geo instanceof model.r.Point))
          throw Error('Selecciona punts del document o escriu-ne les coordenades.')
        return { kind: 'point', p: geo.location }
      }
      if (Number.isInteger(filter) && filter > 0 && !(filter & native))
        throw Error('El tipus d’objecte seleccionat no correspon al filtre ' + filter + '.')
      return geo instanceof model.r.Point
        ? { kind: 'point', p: geo.location }
        : { kind: 'shape', op: 'Reference', args: [id] }
    }),
  )
  return forcePoints ? pointInput(ctrl, values) : values
}
export function installGoldPanel(editor) {
  const panel = el('aside')
  panel.setAttribute('aria-label', 'Controls de la definició')
  panel.hidden = true
  Object.assign(panel.style, {
    position: 'absolute',
    right: '8px',
    top: '42px',
    bottom: '12px',
    zIndex: '6',
    width: 'min(330px, 92%)',
    overflow: 'auto',
    background: 'var(--panel, #f3f4f4)',
    color: 'var(--ink,#253333)',
    padding: '12px',
    border: '1px solid #788e89',
    borderRadius: '6px',
    boxShadow: '0 4px 18px #0003',
    boxSizing: 'border-box',
  })
  const open = button('Controls', () => {
    panel.hidden = !panel.hidden
    open.setAttribute('aria-expanded', String(!panel.hidden))
    if (!panel.hidden) draw()
  })
  open.setAttribute('aria-label', 'Controls interactius de la definició')
  open.hidden = true
  open.setAttribute('aria-expanded', 'false')
  editor.toolbar.insertBefore(open, editor.bake)
  editor.root.appendChild(panel)
  const tabs = new Map(),
    imageUrls = new Set()
  function refresh(modelChanged) {
    editor.graph.goldInputs ||= {}
    if (modelChanged) editor.commit(false)
    editor.solve()
  }
  function set(ctrl, value) {
    editor.graph.goldInputs ||= {}
    editor.graph.goldInputs[ctrl.id] = value
    refresh(true)
  }
  function click(ctrl) {
    try {
      editor.goldPulse = ctrl.id
      editor.solve()
      const ids = bakeGoldRequests(
        editor.h.model,
        editor.solved.gold.bake.values(),
        editor.solved.gold.replacements.values(),
      )
      if (ids.length) {
        editor.h.goldChanged?.(ids)
        editor.h.notice(ids.length + ' objectes creats per la definició.')
      }
      const close = [...editor.solved.gold.lifecycle.values()].some((v) => v.close)
      if (close) {
        panel.hidden = true
        editor.show(false)
      }
    } catch (e) {
      editor.h.notice(e.message, true)
    } finally {
      editor.goldPulse = null
      if (editor.visible) editor.solve()
    }
  }
  function draw() {
    for (const u of imageUrls) URL.revokeObjectURL(u)
    imageUrls.clear()
    const runtime = editor.solved?.gold,
      files = editor.h.goldFiles?.()
    panel.replaceChildren()
    const top = el('div')
    Object.assign(top.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '8px',
      marginBottom: '8px',
    })
    const windows = [...(runtime?.windows.values() || [])],
      title = el('strong', windows[0]?.label || editor.graph.name)
    top.append(
      title,
      button('×', () => {
        panel.hidden = true
        open.setAttribute('aria-expanded', 'false')
      }),
    )
    panel.append(top)
    const seen = new Set()
    function render(ctrl, depth = 0) {
      if (ctrl?.kind !== 'goldControl' || seen.has(ctrl.id) || depth > 20) return null
      seen.add(ctrl.id)
      const wrap = el('div')
      wrap.dataset.goldControl = ctrl.id
      Object.assign(wrap.style, { display: 'grid', gap: '3px', margin: '4px 0' })
      if (ctrl.visible === false && !ctrl.disabled) {
        if (ctrl.collapse) wrap.hidden = true
        else wrap.style.visibility = 'hidden'
      }
      const makeField = (field) => {
        const label = el('label')
        if (ctrl.label) label.append(el('span', ctrl.label))
        label.append(field)
        Object.assign(label.style, { display: 'grid', gap: '3px' })
        wrap.append(label)
      }
      const safe = (fn) => {
        try {
          fn()
        } catch (e) {
          editor.h.notice(e.message, true)
        }
      }
      if (ctrl.control === 'slider') {
        const input = el('input'),
          out = el('output', String(ctrl.selection ?? ctrl.value))
        input.type = 'range'
        input.min = ctrl.min
        input.max = ctrl.max
        input.step = ctrl.step || 'any'
        input.value = ctrl.selection ?? ctrl.value
        input.oninput = () => {
          out.value = input.value
        }
        input.onchange = () => safe(() => set(ctrl, Number(input.value)))
        makeField(input)
        wrap.append(out)
      } else if (ctrl.control === 'toggle') {
        const box = el('input')
        box.type = 'checkbox'
        box.checked = ctrl.selection ?? ctrl.on
        box.onchange = () => safe(() => set(ctrl, box.checked))
        const label = el('label')
        label.append(
          box,
          document.createTextNode(ctrl.label || (box.checked ? ctrl.onLabel : ctrl.offLabel) || 'Activa'),
        )
        wrap.append(label)
      } else if (ctrl.control === 'button') {
        wrap.append(button(ctrl.label, () => click(ctrl)))
      } else if (ctrl.control === 'command') {
        const match =
          /^_?Run\s+"?(https:\/\/(?:youtu\.be\/|(?:www\.)?youtube\.com\/watch\?v=)[A-Za-z\d_-]+)"?\s*$/i.exec(
            String(ctrl.command).trim(),
          )
        if (match) {
          const link = el('a', ctrl.label || 'Vídeo')
          link.href = match[1]
          link.target = '_blank'
          link.rel = 'noopener noreferrer'
          wrap.append(link)
        } else {
          const b = el('button', ctrl.label || 'Ordre de Rhino')
          b.disabled = true
          b.title = 'Ordre externa pendent: ' + ctrl.command
          wrap.append(b)
        }
      } else if (ctrl.control === 'pick' || ctrl.control === 'input') {
        const isPoints = ctrl.inputType === 'goldGetPoint'
        if (ctrl.control === 'input' && ctrl.inputType === 'goldGetNumber') {
          const input = el('input')
          input.type = 'number'
          input.step = 'any'
          input.value = ctrl.selection?.[0] ?? ''
          input.onchange = () =>
            safe(() => {
              if (input.value && !Number.isFinite(Number(input.value))) throw Error('Nombre incorrecte.')
              set(ctrl, input.value ? [Number(input.value)] : [])
            })
          makeField(input)
        } else {
          if (isPoints) {
            const input = el('input')
            input.placeholder = 'X,Y,Z; X,Y,Z'
            input.value = (ctrl.selection?.confirmed || ctrl.selection || [])
              .map((p) => p.p.join(','))
              .join('; ')
            input.onchange = () => safe(() => set(ctrl, pointInput(ctrl, splitPoints(input.value))))
            makeField(input)
          }
          const b = button(
            ctrl.control === 'pick' ? ctrl.label : 'Utilitza la selecció · ' + ctrl.label,
            () => safe(() => set(ctrl, selectedValues(editor, ctrl, isPoints))),
          )
          b.title = ctrl.prompt || ctrl.label
          wrap.append(b)
          const selected = ctrl.selection?.confirmed ?? ctrl.selection
          if (selected?.length)
            wrap.append(el('small', selected.length + ' ' + (isPoints ? 'punts' : 'objectes')))
        }
      } else if (['dropdown', 'list', 'checklist'].includes(ctrl.control)) {
        const field = el('select')
        field.multiple = ctrl.control === 'checklist'
        if (ctrl.control !== 'dropdown') field.size = Math.min(7, Math.max(2, ctrl.options.length))
        ctrl.options.forEach((value, i) => {
          const opt = el('option', String(value))
          opt.value = i
          opt.selected = field.multiple
            ? (ctrl.selection ?? ctrl.checked ?? []).includes(i)
            : i === (ctrl.selection ?? ctrl.index ?? 0)
          field.append(opt)
        })
        field.onchange = () =>
          safe(() =>
            set(
              ctrl,
              field.multiple ? [...field.selectedOptions].map((o) => Number(o.value)) : Number(field.value),
            ),
          )
        makeField(field)
      } else if (ctrl.control === 'label') {
        wrap.textContent = ctrl.label
      } else if (ctrl.control === 'tabs') {
        const bar = el('div'),
          contents = el('div'),
          current = tabs.get(ctrl.id) ?? 0
        Object.assign(bar.style, { display: 'flex', gap: '3px', flexWrap: 'wrap' })
        ctrl.tabs.forEach((rows, i) => {
          const b = button(String(ctrl.names[i] ?? i + 1), () => {
            tabs.set(ctrl.id, i)
            draw()
          })
          b.setAttribute('aria-pressed', String(i === current))
          bar.append(b)
        })
        for (const c of ctrl.tabs[current] || []) {
          const child = render(c, depth + 1)
          if (child) contents.append(child)
        }
        wrap.append(bar, contents)
      } else if (ctrl.control === 'expander') {
        const det = el('details')
        det.open = ctrl.selection ?? ctrl.open
        det.append(el('summary', ctrl.label))
        det.ontoggle = () => {
          if (det.open !== (ctrl.selection ?? ctrl.open)) set(ctrl, det.open)
        }
        for (const c of ctrl.children) {
          const child = render(c, depth + 1)
          if (child) det.append(child)
        }
        wrap.append(det)
      } else {
        if (ctrl.horizontal)
          Object.assign(wrap.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'start', gap: '5px' })
        for (const c of ctrl.children || []) {
          const child = render(c, depth + 1)
          if (child) wrap.append(child)
        }
      }
      if (ctrl.disabled) wrap.querySelectorAll('input,button,select').forEach((c) => (c.disabled = true))
      if (cssColour(ctrl.fg)) wrap.style.color = cssColour(ctrl.fg)
      if (cssColour(ctrl.bg)) wrap.style.backgroundColor = cssColour(ctrl.bg)
      if (Number.isFinite(ctrl.size) && ctrl.size > 0) wrap.style.fontSize = Math.min(36, ctrl.size) + 'px'
      const imgPath = safeImage(ctrl.image, files)
      if (imgPath && editor.h.readGoldAsset) {
        const img = el('img')
        img.alt = ''
        img.style.maxWidth = '72px'
        wrap.append(img)
        Promise.resolve(editor.h.readGoldAsset(imgPath))
          .then((bytes) => {
            if (!img.isConnected || !bytes) return
            const u = URL.createObjectURL(new Blob([bytes]))
            imageUrls.add(u)
            img.src = u
          })
          .catch(() => img.remove())
      }
      return wrap
    }
    for (const c of runtime?.controls.values() || [])
      if (c.control === 'input') {
        const view = render(c)
        if (view) panel.append(view)
      }
    if (windows.some((w) => w.children?.length)) {
      for (const w of windows) {
        const view = render(w)
        if (view) panel.append(view)
      }
    } else
      for (const c of runtime?.controls.values() || [])
        if (
          ['slider', 'toggle', 'button', 'command', 'pick', 'list', 'dropdown', 'checklist'].includes(
            c.control,
          )
        ) {
          const v = render(c)
          if (v) panel.append(v)
        }
  }
  return {
    update() {
      const count = editor.solved?.gold?.controls.size || 0
      open.hidden = !count
      if (!count) panel.hidden = true
      if (!panel.hidden) draw()
    },
  }
}
