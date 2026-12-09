import { executeObjectCommand } from './object-commands.js'
import { Model } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { arithmetic } from './graph-math.js'

const clean = (rows) => (rows || []).filter((v) => v !== null && v !== undefined)
const items = (t) => t?.branches.flatMap((b) => b.items) || []
const branch = (values, path = [0]) => ({ branches: [{ path, items: values }] })
const setOf = (xs) => (Array.isArray(xs) ? clean(xs) : xs == null ? [] : [xs])
const bool = (v) => (typeof v === 'string' ? !/^(false|0|off|no|)$/i.test(v.trim()) : Boolean(v))
const text = (v) => (v == null ? '' : String(v))
const hex = (v) =>
  v?.kind === 'colour'
    ? '#' + [v.r, v.g, v.b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
    : undefined
const isControl = (v) => v?.kind === 'goldControl'

export function newGoldRuntime(options = {}) {
  return {
    windows: new Map(),
    controls: new Map(),
    listeners: new Map(),
    bake: new Map(),
    replacements: new Map(),
    lifecycle: new Map(),
    inputs: options.inputs || {},
    pulse: options.pulse,
    files: options.files,
    resourcePath: options.resourcePath,
    settings: options.settings || new Map(),
  }
}
function control(p, kind, details, suffix = '') {
  const id = p.nodeId + (p.uiSlot ? '@' + p.uiSlot : '') + suffix,
    runtime = p.gold
  const c = { ...details, ...(runtime.settings.get(id) || {}), id, kind: 'goldControl', control: kind }
  const custom = runtime.inputs[id]
  if (custom !== undefined) c.selection = custom
  c.pulse = runtime.pulse === id
  runtime.controls.set(id, c)
  return c
}
function changeControl(c, patch, p) {
  if (!isControl(c)) throw Error('Falta el control de la definició.')
  if (
    patch.options &&
    (patch.options.length !== c.options?.length || patch.options.some((v, i) => v !== c.options[i]))
  )
    p.gold.contentsChanged = true
  Object.assign(c, patch)
  p.gold.settings.set(c.id, { ...p.gold.settings.get(c.id), ...patch })
}
function valuesFor(c) {
  if (!isControl(c)) throw Error('El receptor necessita un element Human UI.')
  const v = c.selection
  switch (c.control) {
    case 'slider':
      return [[v ?? c.value], [-1]]
    case 'toggle':
      return [[v ?? c.on], [-1]]
    case 'button':
    case 'command':
      return [[c.pulse], [-1]]
    case 'pick':
      return [setOf(v), [-1]]
    case 'list':
    case 'dropdown': {
      const index = v ?? c.index ?? 0
      return [c.options[index] === undefined ? [] : [c.options[index]], [index]]
    }
    case 'checklist': {
      const indices = v ?? c.checked ?? []
      return [indices.map((i) => c.options[i]).filter((s) => s !== undefined), indices]
    }
    case 'expander':
      return [[v ?? c.open], [-1]]
    case 'label':
      return [[c.label], [-1]]
    case 'tabs':
      return [[c.names[v ?? 0]], [v ?? 0]]
    default:
      throw Error('Aquest element de presentació no té valor interactiu.')
  }
}
export function readGoldFiles(files, folder, pattern, recursive, resourcePath) {
  if (!Array.isArray(files)) throw Error('Cal vincular el paquet original per llegir el directori.')
  const normal = (v) => text(v).replaceAll('\\', '/').replace(/\/+$/, '')
  const original = normal(folder),
    match = /(?:^|\/)(Grasshopper Gold)(?:\/|$)/i.exec(original)
  let base = (match ? original.slice(match.index).replace(/^\//, '') : original).toLowerCase()
  if (!match && resourcePath && !/^([a-z]:|\/)/i.test(base)) {
    const parts = normal(resourcePath).split('/').slice(0, -1)
    for (const entry of base.split('/')) {
      if (entry === '.' || entry === '') continue
      if (entry === '..') {
        if (parts.length <= 1) throw Error('La carpeta queda fora del paquet.')
        parts.pop()
      } else parts.push(entry)
    }
    base = parts.join('/').toLowerCase()
  }
  if (!base || base.includes('..')) throw Error('Carpeta de la definició no admesa.')
  const re = wildcard(pattern || '*')
  const prefix = base + '/'
  if (!files.some((f) => normal(f).toLowerCase() === base || normal(f).toLowerCase().startsWith(prefix)))
    throw Error('No s’ha trobat aquesta carpeta al paquet local: ' + original)
  const paths = files
    .filter((f) => {
      const n = normal(f).toLowerCase()
      return (
        n.startsWith(prefix) &&
        !n.endsWith('/') &&
        (recursive || !n.slice(prefix.length).includes('/')) &&
        re.test(n.split('/').at(-1))
      )
    })
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  return [
    paths.map((f) => original + '/' + normal(f).slice(prefix.length)),
    paths.map((f) =>
      f
        .split('/')
        .at(-1)
        .replace(/\.[^.]+$/, ''),
    ),
  ]
}
function wildcard(value, sensitive = false) {
  const pattern = String(value)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replaceAll('*', '.*')
    .replaceAll('?', '.')
  return new RegExp('^' + pattern + '$', sensitive ? '' : 'i')
}
const labels = {
  goldToggle: ['Toggle', 4, 1],
  goldListen: ['Receptor de valors', 2, 2],
  goldButton: ['Botó', 2, 1],
  goldCommand: ['Botó d’ordre', 3, 1],
  goldPick: ['Selecciona objectes', 6, 1],
  goldSlider: ['Control lliscant vinculat', 2, 1],
  goldStack: ['Grup de controls', 2, 1],
  goldWindow: ['Finestra', 5, 1],
  goldAdd: ['Afegeix controls', 2, 2],
  goldWindowProperties: ['Propietats de finestra', 7, 0],
  goldAppearance: ['Aspecte del control', 4, 0],
  goldPosition: ['Posició del control', 7, 0],
  goldVisibility: ['Visibilitat del control', 4, 0],
  goldStatus: ['Estat de finestra', 1, 1],
  goldTabs: ['Pestanyes', 4, 1],
  goldDropDown: ['Menú', 3, 1],
  goldDropdown: ['Menú de selecció', 3, 1],
  goldList: ['Llista', 3, 1],
  goldChecklist: ['Caselles', 3, 1],
  goldSetList: ['Canvia la llista', 3, 0],
  goldSetChecklist: ['Canvia les caselles', 3, 0],
  goldExpander: ['Secció desplegable', 3, 1],
  goldSetExpander: ['Desplega la secció', 3, 0],
  goldLabel: ['Etiqueta', 3, 1],
  goldSetLabel: ['Canvia el text', 2, 0],
  goldBake: ['Crea objectes al document', 4, 1],
  goldLayer: ['Defineix capa', 2, 1],
  goldAttributes: ['Atributs d’objecte', 6, 1],
  goldDirectory: ['Contingut de carpeta', 3, 2],
  goldReplace: ['Substitueix geometria', 3, 1],
  goldWindowScript: ['Estat de l’editor', 2, 0],
  goldCloseScript: ['Tanca la definició', 1, 1],
  goldMD: ['Control multidimensional', 0, 1],
  goldEvaluate: ['Avalua una expressió', 2, 1],
  goldGetGeometry: ['Geometria del document', 0, 1],
  goldGetPoint: ['Punts del document', 0, 1],
  goldGetNumber: ['Nombre del document', 1, 1],
}
export function registerGoldRuntime(def) {
  const impl = {
    goldMD: (_, p) => {
      const { domains, coord, mode } = p.md
      if (!coord || !domains || ![0, 1].includes(mode))
        throw Error('Mode de control multidimensional desconegut.')
      const pos = domains.map(([a, b], i) => a + (b - a) * coord[i])
      if (mode === 0) pos[2] = 0
      return [{ kind: 'point', p: pos }]
    },
    goldEvaluate: ([eq, x, ...rest], p) => {
      if (/^if\(\s*x\s*=\s*"([^"]+)"\s*,\s*true\s*,\s*false\s*\)$/i.test(String(eq)))
        return [String(x) === String(eq).match(/"([^"]+)"/)[1]]
      const variables = Object.fromEntries(
        [x, ...rest].map((v, i) => [
          (p.inputNames?.[i + 1] || 'x').split(' ').at(-1).toLowerCase(),
          Number(v),
        ]),
      )
      return [arithmetic(eq, variables)]
    },
    goldToggle: ([on, label, onLabel, offLabel], p) => [
      control(p, 'toggle', { label: text(label), on: bool(on), onLabel, offLabel }),
    ],
    goldButton: ([label, image], p) => [control(p, 'button', { label: text(label) || 'Executa', image })],
    goldPick: ([label, image, prompt, multiple, allowNone, filter], p) => [
      control(p, 'pick', {
        label: text(label || prompt) || 'Selecciona',
        image,
        prompt,
        multiple: bool(multiple),
        allowNone: bool(allowNone),
        filter,
      }),
    ],
    goldCommand: ([label, image, command], p) => [
      control(p, 'command', { label: text(label) || text(command), image, command }),
    ],
    goldSlider: ([values, snap], p) => {
      const sliders = p.sources(0),
        rows = clean(values)
      return [
        rows.map((value, i) => {
          const s = sliders[Math.min(i, sliders.length - 1)]?.params
          if (!s || !Number.isFinite(s.min) || !Number.isFinite(s.max))
            throw Error('El control lliscant necessita la referència al cursor original.')
          return control(
            p,
            'slider',
            {
              label: s.nickname || s.name,
              min: s.min,
              max: s.max,
              value,
              step: Number(snap[i] ?? snap[0]) || s.step,
            },
            rows.length > 1 ? ':' + i : '',
          )
        }),
      ]
    },
    goldStack: ([children, horizontal], p) => [
      control(p, 'stack', { children: clean(children), horizontal: bool(horizontal) }),
    ],
    goldTabs: ([names, size, icons, ...tabs], p) => [
      control(p, 'tabs', { names: clean(names), size, icons: clean(icons), tabs: tabs.map(clean) }),
    ],
    goldWindow: ([show, name, width, height, font], p) => {
      const w = control(p, 'window', {
        label: text(name),
        show: bool(show),
        width,
        height,
        font,
        children: [],
      })
      p.gold.windows.set(w.id, w)
      return [w]
    },
    goldAdd: ([w, children]) => {
      if (!isControl(w) || w.control !== 'window') throw Error('Falta la finestra que rep els controls.')
      const list = clean(children)
      w.children = list
      return [list, list.map((c) => c.label || c.control)]
    },
    goldStatus: ([w]) => [w?.show ? 'Visible' : 'Hidden'],
    goldWindowProperties: ([w, location, theme, accent, title, background, scale], p) => {
      changeControl(w, { location, theme, accent, title, background, scale }, p)
      return []
    },
    goldAppearance: ([c, fg, bg, size], p) => {
      changeControl(c, { fg, bg, size }, p)
      return []
    },
    goldPosition: ([c, margin, absolute, width, height, hAlign, vAlign], p) => {
      changeControl(c, { margin, absolute, width, height, hAlign, vAlign }, p)
      return []
    },
    goldVisibility: ([c, show, collapse, disable], p) => {
      changeControl(
        c,
        { visible: bool(show), collapse: bool(collapse), disabled: bool(disable) && !bool(show) },
        p,
      )
      return []
    },
    goldExpander: ([children, label, open], p) => [
      control(p, 'expander', { children: clean(children), label: text(label), open: bool(open) }),
    ],
    goldSetExpander: ([c, label, open], p) => {
      changeControl(
        c,
        { ...(label == null ? {} : { label: text(label) }), ...(open == null ? {} : { open: bool(open) }) },
        p,
      )
      return []
    },
    goldLabel: ([label, size, align], p) => [control(p, 'label', { label: text(label), size, align })],
    goldSetLabel: ([c, label], p) => {
      changeControl(c, { label: text(label) }, p)
      return []
    },
    goldDropdown: ([label, options, index], p) => [
      [control(p, 'dropdown', { label: text(label), options: clean(options), index: index ?? 0 })],
    ],
    goldList: ([options, index, height], p) => [
      control(p, 'list', { options: clean(options), index: index ?? 0, height }),
    ],
    goldChecklist: ([options, states, height], p) => [
      control(p, 'checklist', {
        options: clean(options),
        checked: clean(states).flatMap((s, i) => (bool(s) ? [i] : [])),
        height,
      }),
    ],
    goldSetList: ([c, options, index], p) => {
      changeControl(c, { options: clean(options), ...(index == null ? {} : { index }) }, p)
      return []
    },
    goldSetChecklist: ([c, options, states], p) => {
      changeControl(
        c,
        { options: clean(options), checked: clean(states).flatMap((s, i) => (bool(s) ? [i] : [])) },
        p,
      )
      return []
    },
    goldDirectory: ([path, filter, recursive], p) =>
      readGoldFiles(p.gold.files, path, filter, bool(recursive), p.gold.resourcePath),
    goldLayer: ([name, color]) => [{ kind: 'goldLayer', name: text(name), color }],
    goldAttributes: ([keys, values, name, layer, color, material]) => {
      keys = clean(keys)
      values = clean(values)
      if (keys.length !== values.length)
        throw Error('El nombre de claus i valors dels atributs ha de coincidir.')
      return [
        {
          kind: 'goldAttributes',
          name,
          layer,
          color,
          material,
          user: Object.fromEntries(keys.map((k, i) => [k, values[i]])),
        },
      ]
    },
    goldReplace: ([run, geometry, reference], p) => {
      const id =
        typeof reference === 'string'
          ? reference
          : reference?.op === 'Reference'
            ? reference.args[0]
            : undefined
      if (bool(run) && (!id || !geometry))
        throw Error('Falta l’identificador o la geometria del reemplaçament.')
      p.gold.replacements.set(p.nodeId + (p.uiSlot || ''), { active: bool(run), id, geometry })
      return [[]]
    },
    goldWindowScript: ([minimize, active], p) => {
      p.gold.lifecycle.set(p.nodeId, { minimize: bool(minimize), active: bool(active) })
      return []
    },
    goldCloseScript: ([close], p) => {
      p.gold.lifecycle.set(p.nodeId, { close: bool(close) })
      return [[]]
    },
  }
  const extras = {
    goldSlider: { listInputs: [0, 1], listOutputs: [0] },
    goldStack: { listInputs: [0] },
    goldTabs: { listInputs: Array.from({ length: 128 }, (_, i) => i).filter((i) => i !== 1) },
    goldAdd: { listInputs: [1], listOutputs: [0, 1] },
    goldExpander: { listInputs: [0] },
    goldDropdown: { listInputs: [1], listOutputs: [0] },
    goldList: { listInputs: [0] },
    goldChecklist: { listInputs: [0, 1] },
    goldSetChecklist: { listInputs: [1, 2] },
    goldSetList: { listInputs: [1] },
    goldDirectory: { listOutputs: [0, 1] },
    goldAttributes: { listInputs: [0, 1] },
    goldReplace: { listOutputs: [0] },
    goldCloseScript: { listOutputs: [0] },
    goldListen: {
      computeTree: (inputs, p) => {
        const filters = clean(items(inputs[1])).map(text),
          values = [],
          indices = []
        for (const b of inputs[0].branches)
          for (const [i, c] of b.items.entries()) {
            if (filters.length && !filters.some((f) => wildcard(f).test(c.label || c.control))) continue
            const [v, ind] = valuesFor(c),
              path = b.items.length > 1 ? [...b.path, i] : b.path
            values.push({ path, items: v })
            indices.push({ path, items: ind })
          }
        return [{ branches: values }, { branches: indices }]
      },
    },
    goldBake: {
      computeTree: (inputs, p) => {
        const geometries = items(inputs[0]),
          attrs = items(inputs[1]),
          name = items(inputs[2])[0],
          active = bool(items(inputs[3])[0])
        const rows = geometries.map((geometry, i) => ({
          geometry,
          attributes: attrs[Math.min(i, attrs.length - 1)] || {},
        }))
        p.gold.bake.set(p.nodeId, { name, active, rows })
        return [branch([active ? rows.length + ' objectes preparats' : 'En espera'])]
      },
    },
  }
  for (const kind of ['goldGetGeometry', 'goldGetPoint', 'goldGetNumber']) {
    extras[kind] = {
      optional: [0],
      computeTree: (inputs, p) => {
        if (kind === 'goldGetNumber' && p.sources?.(0).length) {
          return [
            {
              branches: inputs[0].branches.map((b) => ({
                path: b.path,
                items: b.items.map((v) => {
                  const number = Number(v)
                  if (!Number.isFinite(number))
                    throw Error('El valor connectat a Get Number no és un nombre.')
                  return number
                }),
              })),
            },
          ]
        }
        const c = control(p, 'input', {
          label: p.prompt?.label || p.nickname,
          inputType: kind,
          config: p.prompt,
        })
        const confirmed = c.selection?.confirmed
        const selected = confirmed ? [...confirmed] : setOf(c.selection)
        const live = kind === 'goldGetPoint' && p.prompt?.realtime && c.selection?.cursor
        if (live) selected.push(c.selection.cursor)
        if (selected.length < (p.prompt?.min ?? 1))
          throw Error('Cal indicar ' + c.label + ' al formulari del graf.')
        if (selected.length > (p.prompt?.max ?? 1)) throw Error('Massa valors per a ' + c.label + '.')
        return [branch(selected)]
      },
    }
  }
  for (const [type, [label, n, m]] of Object.entries(labels)) {
    if (!impl[type] && !extras[type]) continue
    def(
      type,
      label,
      'Controls de definició',
      Array(n).fill('Entrada'),
      Array(m).fill('Sortida'),
      [],
      impl[type],
      { gold: true, ...extras[type] },
    )
  }
}
export function bakeGoldRequests(model, requests, replacements = []) {
  const active = [...requests].filter((r) => r.active && r.rows.length)
  const edits = [...replacements].filter((e) => e.active)
  if (!active.length && !edits.length) return []
  return model.change(() => {
    const result = []
    for (const { id, geometry } of edits) {
      model.editable([id])
      const temporary = new Model(model.r)
      try {
        const newId = addGraphGeometry(temporary, geometry, model)
        temporary.withObject(newId, (newGeo) => {
          if (!(newGeo instanceof model.r.Curve || newGeo instanceof model.r.Brep))
            throw Error('El reemplaçament admet corbes i B-reps.')
          model.withObject(id, (_, attr) => {
            model.objects.delete(id)
            if (model.checkId(model.objects.add(newGeo, attr)) !== id)
              throw Error('No s’ha pogut conservar la identitat de l’objecte.')
          })
        })
        result.push(id)
      } finally {
        temporary.dispose()
      }
    }
    for (const { name, rows } of active) {
      if (name) {
        const previous = model
          .entries()
          .filter((o) =>
            model.withObject(o.id, (_, a) => a.getUserString('tracacad.gold.bake') === String(name)),
          )
        model.remove(previous.map((o) => o.id))
      }
      function add(geometry) {
        if (geometry?.kind !== 'goldGroup') return [addGraphGeometry(model, geometry, model)]
        const members = geometry.members.flatMap(add)
        if (members.length) executeObjectCommand(model, 'Group', members, [])
        return members
      }
      for (const { geometry, attributes: a } of rows) {
        if (a.material) throw Error('El material demanat pel graf encara no es pot aplicar.')
        const ids = add(geometry)
        const layer = typeof a.layer === 'string' ? { name: a.layer } : a.layer
        const index = layer?.name
          ? (model.layerList().find((l) => l.name === layer.name)?.index ??
            model.addLayer(layer.name, hex(layer.color) || '#777777'))
          : null
        for (const id of ids)
          model.withObject(id, (_, attr) => {
            if (a.name) attr.name = String(a.name)
            if (index !== null) attr.layerIndex = index
            if (a.color) {
              attr.objectColor = { r: a.color.r, g: a.color.g, b: a.color.b, a: a.color.a ?? 255 }
              attr.colorSource = model.r.ObjectColorSource.ColorFromObject
            }
            if (name) attr.setUserString('tracacad.gold.bake', String(name))
            for (const [k, v] of Object.entries(a.user || {})) attr.setUserString(k, String(v))
          })
        result.push(...ids)
      }
    }
    return result
  })
}
