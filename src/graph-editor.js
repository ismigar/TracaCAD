import { canRecoverGraphOriginal } from './graph-original.js'
import { locales as formatLocales } from './release-intl.js'
import { parseGraphJSON, stringifyGraph } from './graph-json.js'
import {recoverListPortIds} from './gh-files.js'
import {allowsListPort,editListPort,listMatchMode,pairedListPorts,replaceNullGuid} from './gh-list-layout.js'
import {editVariablePort,updateEntwineLayout} from './gh-variable-ports.js'
import { hasSequenceNode, prepareSequenceCatalog, sequenceCatalogReady } from './gh2-oeis.js'
import { installGoldPanel } from './graph-gold-ui.js'
import { viewElement } from './gh2-views.js'
import { graphChartElement } from './graph-charts.js'
import {
  blankGraph,
  exampleGraph,
  components,
  componentFor,
  solveGraph,
  treeItems,
  outputGeometry,
  validateGraph,
  valueText,
} from './graph.js'

const element = (tag, cls = '', text = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
const button = (label, title, fn) => {
  const b = element('button', '', label)
  b.type = 'button'
  b.title = title
  b.onclick = fn
  return b
}
const uniqueId = () =>
  globalThis.crypto?.randomUUID?.() ||
  'n' + Date.now().toString(36) + Math.random().toString(36).slice(2)
const field = (label, control) => {
  const l = element('label', 'ge-field')
  l.append(document.createTextNode(label), control)
  return l
}
const cleanName = (s) =>
  String(s ?? '')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 150)

export class GraphEditor {
  constructor(root, hooks) {
    this.root = root
    this.h = hooks
    this.graph = blankGraph()
    this.solved = { results: new Map(), errors: new Map(), previews: new Map() }
    this.nodes = new Map()
    this.selected = null
    this.scale = 0.85
    this.pan = { x: 22, y: 30 }
    this.wire = null
    this.visible = false
    this.toolbar = element('div', 'ge-toolbar')
    const title = element('b', 'ge-title', 'Graf paramètric')
    this.palette = element('select', 'ge-palette')
    this.palette.setAttribute('aria-label', 'Afegeix component')
    this.palette.onchange = () => {
      if (this.palette.value) this.add(this.palette.value)
      this.palette.value = ''
    }
    this.status = button('', 'Mostra els resultats i els avisos', () => this.diagnostics())
    this.status.className = 'ge-status'
    const more = element('select', 'ge-menu')
    more.setAttribute('aria-label', 'Opcions de la definició')
    for (const [value, label] of [
      ['', 'Definició…'],
      ['open', 'Importa GH, GHX, GHZ o graf…'],
      ['save', 'Exporta el graf de Traça…'],
      ['original', 'Desa una còpia del fitxer original…'],
      ['ghz', 'Exporta per a Grasshopper 2 (GHZ)…'],
      ['gh', 'Exporta per a Grasshopper (GH)…'],
      ['ghx', 'Exporta per a Grasshopper (GHX)…'],
      ['example', 'Carrega una demostració'],
      ['new', 'Graf buit'],
      ['fit', 'Encaixa els components'],
      ['detail', 'Resultats i avisos'],
    ])
      more.add(new Option(label, value))
    this.ghBinaryOption = more.querySelector('option[value="gh"]')
    this.ghBinaryOption.disabled = true
    this.originalOption = more.querySelector('option[value="original"]')
    this.originalOption.disabled = true
    more.onchange = () => {
      const v = more.value
      more.value = ''
      if (v === 'open') this.h.open('graph')
      if (v === 'save') this.h.save(this.graph)
      if (v === 'original') this.h.saveOriginal(this.graph)
      if (v === 'ghz') this.h.saveGHZ(this.graph)
      if (v === 'gh') this.h.saveGH(this.graph)
      if (v === 'ghx') this.h.saveGHX(this.graph)
      if (v === 'example') this.replace(exampleGraph(), true)
      if (v === 'new') this.replace(blankGraph(), true)
      if (v === 'fit') this.fit()
      if (v === 'detail') this.diagnostics()
    }
    this.bake = button('Converteix en objectes', 'Afegeix la geometria calculada a la capa activa', () =>
      this.bakeGeometry(),
    )
    this.bake.className = 'ge-bake'
    const zoomGroup = element('div', 'ge-zoom')
    zoomGroup.setAttribute('role', 'group')
    zoomGroup.setAttribute('aria-label', 'Zoom del llenç')
    this.zoomOutBtn = button('−', 'Allunya el graf (-)', () => this.zoomBy(0.8))
    this.zoomResetBtn = button('85%', 'Restableix l’escala del graf al 100% (0)', () => this.zoomTo(1))
    this.zoomInBtn = button('+', 'Apropa el graf (+)', () => this.zoomBy(1.25))
    this.zoomFitBtn = button('⊡', 'Encaixa els components (F)', () => this.fit())
    zoomGroup.append(this.zoomOutBtn, this.zoomResetBtn, this.zoomInBtn, this.zoomFitBtn)
    this.toolbar.append(
      title,
      this.palette,
      more,
      zoomGroup,
      this.status,
      this.bake,
      button('×', 'Tanca el graf', () => this.show(false)),
    )
    this.board = element('div', 'ge-board')
    this.board.tabIndex = 0
    this.board.setAttribute('aria-label', 'Editor de nodes paramètrics')
    this.edges = element('canvas', 'ge-edges')
    this.world = element('div', 'ge-world')
    this.hint = element('div', 'ge-hint')
    this.board.append(this.edges, this.world, this.hint)
    root.append(this.toolbar, this.board)
    this.goldPanel = installGoldPanel(this)
    this.board.addEventListener('pointerdown', (e) => {
      if (e.target !== this.board && e.target !== this.world && e.target !== this.edges) return
      this.select(null)
      const start = [e.clientX, e.clientY],
        pan = { ...this.pan }
      this.board.setPointerCapture(e.pointerId)
      this.drag = { mode: 'pan', start, pan }
    })
    this.board.addEventListener('pointermove', (e) => {
      if (this.drag) {
        const dx = e.clientX - this.drag.start[0],
          dy = e.clientY - this.drag.start[1]
        if (this.drag.mode === 'pan') {
          this.pan = { x: this.drag.pan.x + dx, y: this.drag.pan.y + dy }
          this.placeWorld()
        } else {
          const { n, pos } = this.drag
          n.x = pos[0] + dx / this.scale
          n.y = pos[1] + dy / this.scale
          this.position(n)
          this.drag.moved = true
        }
      }
      if (this.wire || this.drag) {
        const box = this.board.getBoundingClientRect()
        this.pointer = [e.clientX - box.x, e.clientY - box.y]
        this.drawWires()
      }
    })
    this.board.addEventListener('pointerup', () => {
      if (this.drag?.mode === 'node' && this.drag.moved) this.commit(false)
      this.drag = null
    })
    this.board.addEventListener('pointercancel', () => {
      if (this.drag?.mode === 'node') {
        const { n, pos } = this.drag
        n.x = pos[0]
        n.y = pos[1]
        this.position(n)
      }
      this.drag = null
      this.drawWires()
    })
    this.board.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        if (e.ctrlKey || e.metaKey) {
          const r = this.board.getBoundingClientRect(),
            x = e.clientX - r.left,
            y = e.clientY - r.top,
            old = this.scale
          this.scale = Math.max(0.12, Math.min(2, this.scale * Math.exp(-e.deltaY * 0.01)))
          this.pan = {
            x: x - ((x - this.pan.x) * this.scale) / old,
            y: y - ((y - this.pan.y) * this.scale) / old,
          }
        } else {
          this.pan.x -= e.deltaX
          this.pan.y -= e.deltaY
        }
        this.placeWorld()
      },
      { passive: false },
    )
    this.root.addEventListener('keydown', (e) => {
      if (e.target.matches('input,select,textarea')) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.altKey) return
      if (e.key === 'Escape') {
        this.wire = null
        this.select(null)
        this.renderHint()
        e.stopPropagation()
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected && !e.altKey) {
        e.preventDefault()
        e.stopPropagation()
        this.removeSelected()
        return
      }
      if (
        e.key === '+' ||
        e.key === '=' ||
        e.key === 'PageUp'
      ) {
        e.preventDefault()
        e.stopPropagation()
        this.zoomBy(e.shiftKey && e.key === 'PageUp' ? 1.08 : 1.25)
        return
      }
      if (
        e.key === '-' ||
        e.key === '_' ||
        e.key === 'PageDown'
      ) {
        e.preventDefault()
        e.stopPropagation()
        this.zoomBy(e.shiftKey && e.key === 'PageDown' ? 1 / 1.08 : 0.8)
        return
      }
      if (e.key === '0' || (e.key === ')' && e.shiftKey)) {
        e.preventDefault()
        e.stopPropagation()
        if (e.shiftKey) this.fit()
        else this.zoomTo(1)
        return
      }
      if (!mod && !e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        e.stopPropagation()
        this.fit()
        return
      }
      const arrows = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }
      if (!mod && Object.hasOwn(arrows, e.key)) {
        e.preventDefault()
        e.stopPropagation()
        const [dx, dy] = arrows[e.key]
        if (!e.altKey && this.selected) {
          const n = this.graph.nodes.find((it) => it.id === this.selected)
          if (n) {
            const step = e.shiftKey ? 48 : 12
            n.x += dx * step
            n.y += dy * step
            this.position(n)
            this.drawWires()
            this.commit(false)
            return
          }
        }
        const panStep = e.shiftKey ? 96 : 32
        this.pan.x -= dx * panStep
        this.pan.y -= dy * panStep
        this.placeWorld()
      }
    })
    new ResizeObserver(() => this.drawWires()).observe(this.board)
    this.refreshPalette()
  }
  refreshPalette() {
    const all = [
      ...Object.values(components).filter(
        (c) => !['input', 'output', 'group', 'scribble'].includes(c.type),
      ),
      ...this.h
        .registry()
        .components()
        .map((c) => ({ ...c, type: c.key, category: 'Connectors' })),
    ]
    this.palette.replaceChildren(new Option('+ Component', ''))
    const groups = new Map()
    for (const c of all) {
      if (!groups.has(c.category)) {
        const g = document.createElement('optgroup')
        g.label = c.category
        this.palette.append(g)
        groups.set(c.category, g)
      }
      groups.get(c.category).append(new Option(c.label, c.type))
    }
  }
  show(on = true) {
    if (!on && this.grabGesture) this.grabParticle('end')
    this.visible = on
    this.root.hidden = !on
    document.querySelector('#workspace').classList.toggle('graph-open', on)
    document.querySelector('[data-cmd="Grasshopper"]')?.setAttribute('aria-pressed', String(on))
    if (on) {
      this.render()
      if (!this.fitted) {
        requestAnimationFrame(() => this.fit())
        this.fitted = true
      }
    } else {
      for (const {pulse} of this.nodes.values()) if (pulse?.getAttribute('aria-pressed')==='true') {pulse.setAttribute('aria-pressed','false');this.solve()}
      this.h.preview([])
    }
  }
  load(text) {
    if (text === this.lastText) return
    this.grabGesture=null
    this.lastText = text
    try {
      this.graph = text ? validateGraph(parseGraphJSON(text)) : blankGraph()
      this.selected = null
      this.wire = null
      if (this.visible) this.render()
      else this.h.preview([])
    } catch (e) {
      this.graph = blankGraph()
      this.graph.warnings = [e.message]
      this.render()
    }
  }
  replace(graph, fit = false) {
    this.h.framePreview?.()
    this.grabGesture=null
    this.graph = structuredClone(validateGraph(graph))
    this.selected = null
    this.wire = null
    this.commit()
    this.show(true)
    if (fit) requestAnimationFrame(() => this.fit())
  }
  commit(render = true) {
    const text = stringifyGraph(this.graph)
    if (text !== this.lastText) {
      this.lastText = text
      this.h.commit(text)
    }
    if (render) this.render()
  }
  add(type) {
    const id = uniqueId(),
      n = {
        id,
        type,
        x: (this.board.clientWidth * 0.45 - this.pan.x) / this.scale,
        y: (this.board.clientHeight * 0.38 - this.pan.y) / this.scale,
        params: {},
      }
    const preset = this.h
      .registry()
      .component(type)
      ?.graph.nodes.find((node) => node.id === 'ghuser-preset')
    if (preset) {
      n.type = preset.type
      n.params = structuredClone(preset.params)
    }
    const spec = componentFor(n, this.h.registry())
    if (!preset && spec.editable === 'slider') n.params = { value: 5, min: 0, max: 10, step: 0.1 }
    if (!preset && spec.editable === 'text') n.params.value = ''
    if (!preset && spec.editable === 'expression') n.params.expression = 'x'
    if (n.type === 'valueList' && !n.params.options)
      n.params = { listMode: 1, options: [{ name: 'Valor', value: 1, selected: true }] }
    this.graph.nodes.push(n)
    this.selected = id
    this.commit()
  }
  position(n) {
    const dom = this.nodes.get(n.id)
    if (dom) {
      dom.el.style.left = n.x + 'px'
      dom.el.style.top = n.y + 'px'
    }
  }
  placeWorld() {
    this.world.style.transform =
      'translate(' + this.pan.x + 'px,' + this.pan.y + 'px) scale(' + this.scale + ')'
    if (this.zoomResetBtn) this.zoomResetBtn.textContent = Math.round(this.scale * 100) + '%'
    this.drawWires()
  }
  zoomTo(targetScale) {
    const old = this.scale
    const next = Math.max(0.12, Math.min(2, targetScale))
    const cx = (this.board.clientWidth || 400) / 2
    const cy = (this.board.clientHeight || 240) / 2
    this.scale = next
    this.pan = {
      x: cx - ((cx - this.pan.x) * next) / old,
      y: cy - ((cy - this.pan.y) * next) / old,
    }
    this.placeWorld()
    return this.scale
  }
  zoomBy(factor) {
    return this.zoomTo(this.scale * factor)
  }
  fit() {
    if (!this.visible || !this.graph.nodes.length) return
    const ns = this.graph.nodes.filter((n) => n.type !== 'group'),
      use = ns.length ? ns : this.graph.nodes
    const minX = Math.min(...use.map((n) => n.x)),
      minY = Math.min(...use.map((n) => n.y)),
      maxX = Math.max(
        ...use.map(
          (n) => n.x + (this.nodes.get(n.id)?.el.offsetWidth || n.params?.drawing?.bounds[2] || 180),
        ),
      ),
      maxY = Math.max(
        ...use.map(
          (n) => n.y + (this.nodes.get(n.id)?.el.offsetHeight || n.params?.drawing?.bounds[3] || 90),
        ),
      )
    this.scale = Math.max(
      0.12,
      Math.min(
        1.1,
        (this.board.clientWidth - 34) / Math.max(30, maxX - minX),
        (this.board.clientHeight - 28) / Math.max(30, maxY - minY),
      ),
    )
    this.pan = {
      x: (this.board.clientWidth - (maxX - minX) * this.scale) / 2 - minX * this.scale,
      y: (this.board.clientHeight - (maxY - minY) * this.scale) / 2 - minY * this.scale,
    }
    this.placeWorld()
  }
  select(id, preview = true) {
    this.selected = id
    for (const [key, { el }] of this.nodes) el.classList.toggle('chosen', key === id)
    if (preview) this.updatePreview()
    this.renderHint()
  }
  removeSelected() {
    const id = this.selected
    this.graph.nodes = this.graph.nodes.filter((n) => n.id !== id)
    this.graph.links = this.graph.links.filter((l) => l.from !== id && l.to !== id)
    this.selected = null
    this.wire = null
    this.commit()
  }
  port(n, index, output, label) {
    const b = button(
      cleanName(label) || String(index + 1),
      output ? 'Tria aquesta sortida' : 'Connecta la sortida triada. Opció + clic desconnecta.',
      (e) => {
        e.stopPropagation()
        if (output) {
          this.wire = { from: n.id, out: index }
          this.renderHint()
          this.drawWires()
          return
        }
        if (e.altKey) {
          this.disconnect(n.id, index)
          return
        }
        if (!this.wire) {
          this.select(n.id)
          this.h.notice('Tria primer un port de sortida, a la dreta d’un component.')
          return
        }
        const l = { ...this.wire, to: n.id, input: index }
        this.wire = null
        if (l.from === l.to) {
          this.h.notice('Un component no es pot connectar a si mateix.')
          return
        }
        const next = e.shiftKey
          ? [...this.graph.links]
          : this.graph.links.filter((x) => x.to !== n.id || x.input !== index)
        if (
          !next.some((x) => x.from === l.from && x.to === l.to && x.out === l.out && x.input === l.input)
        )
          next.push(l)
        this.graph.links = next
        this.select(n.id, false)
        this.commit()
      },
    )
    b.className = output ? 'ge-port out' : 'ge-port in'
    b.dataset.index = index
    b.setAttribute('aria-label', (output ? 'Sortida ' : 'Entrada ') + label)
    if (!output) {
      b.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'Backspace' || e.key === 'Delete')) {
          e.preventDefault()
          e.stopPropagation()
          this.disconnect(n.id, index)
        }
      })
    }
    return b
  }
  disconnect(id, port) {
    this.graph.links = this.graph.links.filter((l) => l.to !== id || l.input !== port)
    this.wire = null
    this.commit()
  }
  render() {
    this.ghBinaryOption.disabled = !this.graph.ghPortArchive
    this.originalOption.disabled = !canRecoverGraphOriginal(this.graph)
    this.world.replaceChildren()
    this.nodes.clear()
    this.refreshPalette()
    document.querySelector('#graph-title')?.remove()
    for (const n of this.graph.nodes) {
      const spec = componentFor(n, this.h.registry()),
        ann = ['scribble', 'group'].includes(n.type),
        p = n.params || {}
      const el = element(
        'article',
        'ge-node' +
          (ann ? ' annotation' : '') +
          (n.type === 'group' ? ' ge-group' : '') +
          (n.type === 'slider' ? ' ge-slider' : ''),
      )
      if (n.type === 'gh2Scratch' && p.drawing) {
        const drawing = viewElement(p.drawing, document, n.id)
        drawing.dataset.id = n.id
        drawing.style.position = 'absolute'
        drawing.style.overflow = 'visible'
        this.world.append(drawing)
        this.nodes.set(n.id, { el: drawing, ins: [], outs: [] })
        this.position(n)
        continue
      }
      el.dataset.id = n.id
      el.dataset.type = n.type
      el.tabIndex = 0
      const header = element('div', 'ge-nodehead'),
        caption = element(
          'b',
          '',
          cleanName(
            n.type === 'group' ? p.value || 'Grup' : n.type === 'scribble' ? 'Nota' : spec.label,
          ),
        )
      el.setAttribute('aria-label', caption.textContent)
      el.addEventListener('focus', () => {
        if (this.selected !== n.id) this.select(n.id, false)
      })
      el.addEventListener('keydown', (e) => {
        if (e.target === el && (e.key === 'Enter' || e.key === 'F2')) {
          e.preventDefault()
          e.stopPropagation()
          this.properties(n)
        }
      })
      const records=Object.entries(p.inputRecords||{}).flatMap(([idx,items])=>
        items.map(row=>(spec.inputs[idx]||'Entrada')+' {'+row.path.join(';')+'}['+row.index+'] = '+row.text))
      caption.title = [String(p.name || spec.label),...records].join('\n')
      header.append(caption)
      el.append(header)
      this.world.append(el)
      const row = { el, ins: [], outs: [] }
      this.nodes.set(n.id, row)
      this.position(n)
      el.onclick = (e) => {
        if (!e.target.closest('button,input,select,textarea')) this.select(n.id)
      }
      header.onpointerdown = (e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        this.board.focus()
        this.select(n.id)
        header.setPointerCapture(e.pointerId)
        this.drag = { mode: 'node', n, pos: [n.x, n.y], start: [e.clientX, e.clientY], moved: false }
      }
      header.ondblclick = (e) => {
        e.stopPropagation()
        this.properties(n)
      }
      if (ann) {
        if (n.type === 'scribble') {
          const note = element('div', 'ge-note', String(p.value || ''))
          el.append(note)
        }
        continue
      }
      const portbox = element('div', 'ge-ports'),
        left = element('div'),
        right = element('div')
      const links = this.graph.links
      const inCount = Math.max(
        spec.inputs.length,
        ...links.filter((l) => l.to === n.id).map((l) => l.input + 1),
      )
      const outCount = Math.max(
        spec.outputs.length,
        ...links.filter((l) => l.from === n.id).map((l) => l.out + 1),
      )
      for (let i = 0; i < inCount; i++) {
        const b = this.port(n, i, false, spec.inputs[i] || 'Entrada ' + (i + 1))
        left.append(b)
        row.ins.push(b)
      }
      for (let i = 0; i < outCount; i++) {
        const b = this.port(n, i, true, spec.outputs[i] || 'Sortida ' + (i + 1))
        right.append(b)
        row.outs.push(b)
      }
      portbox.append(left, right)
      el.append(portbox)
      if (n.type === 'ghButton') {
        const pulse = element('button','ge-pulse',p.nickname || spec.label)
        pulse.type = 'button'
        pulse.setAttribute('aria-pressed','false')
        const set = down => {
          if (pulse.getAttribute('aria-pressed') === String(down)) return
          pulse.setAttribute('aria-pressed',String(down))
          this.solve()
        }
        pulse.onpointerdown = e => {
          if (e.button !== 0 || !e.isPrimary) return
          e.stopPropagation()
          pulse.setPointerCapture(e.pointerId)
          set(true)
        }
        pulse.onpointerup = pulse.onpointercancel = pulse.onlostpointercapture = pulse.onblur = () => set(false)
        pulse.onkeydown = e => {
          if (e.key === ' ' || e.key === 'Enter') {e.preventDefault();set(true)}
        }
        pulse.onkeyup = e => {
          if (e.key === ' ' || e.key === 'Enter') {e.preventDefault();set(false)}
        }
        pulse.onclick = e => {
          if (e.detail === 0 && pulse.getAttribute('aria-pressed') === 'false') {set(true);set(false)}
        }
        row.pulse=pulse
        el.append(pulse)
      }
      if (n.type === 'slider') {
        const slider = element('input', 'ge-range')
        slider.type = 'range'
        slider.min = p.min ?? 0
        slider.max = p.max ?? 10
        slider.step = p.step ?? 0.1
        slider.value = p.value ?? 5
        slider.setAttribute('aria-label', spec.label)
        slider.oninput = () => {
          n.params.value = Number(slider.value)
          this.solve()
        }
        slider.onchange = () => this.commit(false)
        el.append(slider)
      }
      if (n.type === 'valueList') {
        const choices = element('select', 'ge-choices')
        choices.multiple = p.listMode === 0
        for (const [i, o] of (p.options || []).entries())
          choices.add(new Option(cleanName(o.name), String(i), o.selected, o.selected))
        choices.onchange = () => {
          const chosen = new Set([...choices.selectedOptions].map((o) => Number(o.value)))
          p.options.forEach((o, i) => (o.selected = chosen.has(i)))
          this.commit()
        }
        el.append(choices)
      }
      if (n.type === 'gh2TreeViewer') {
        row.treeView = element('div', 'ge-tree-view')
        el.append(row.treeView)
      }
      row.value = element('output', 'ge-value')
      el.append(row.value)
      if (['barGraph', 'quickGraph'].includes(n.type)) {
        row.chart = element('div', 'ge-chart')
        el.append(row.chart)
      }
      const menu = button('···', 'Edita els valors i les connexions', (e) => {
        e.stopPropagation()
        this.select(n.id)
        this.properties(n)
      })
      menu.className = 'ge-more'
      header.append(menu)
    }
    this.select(this.selected, false)
    this.solve()
    this.placeWorld()
  }
  grabParticle(phase,line) {
    if (phase==='start') {
      if (!this.visible || !this.graph.nodes.some(n=>n.type==='k2Grab')) return false
      this.grabSerial=(this.grabSerial || 0)+1
      this.grabGesture={serial:this.grabSerial,line,selected:new Map()}
      this.solve()
      if (!this.grabGesture.selected.size) {this.grabGesture=null;return false}
    } else {
      if (!this.grabGesture) return false
      if (phase==='end') this.grabGesture=null
      else this.grabGesture.line=line
      this.solve()
    }
    return true
  }
  solve() {
    if (!sequenceCatalogReady() && hasSequenceNode(this.graph) && this.pendingSequences !== this.graph) {
      const graph = this.graph
      this.pendingSequences = graph
      prepareSequenceCatalog().then(() => {
        if (this.graph === graph && this.visible) this.solve()
      }).catch(error => this.h.notice(error.message))
    }
    try {
      this.solved = solveGraph(this.graph, this.h.registry(), {
        grabGesture:this.grabGesture,
        pressedButtons: new Set([...this.nodes].filter(([,row])=>row.pulse?.getAttribute('aria-pressed')==='true').map(([id])=>id)),
        duplicateDebugInputs: localStorage.getItem('traca.gh2.duplicateInputs')==='true',
        resolveReference: this.h.resolveReference,
        kernel: this.h.kernel,
        model: this.h.model,
        gold:{inputs:this.graph.goldInputs, files:this.h.goldFiles?.(), pulse:this.goldPulse, resourcePath:this.graph.goldResourcePath},
      })
    } catch (e) {
      this.h.notice(e.message)
      return
    }
    for (const [id, row] of this.nodes) {
      if (row.chart) {
        const chart = this.solved.charts?.get(id)
        row.chart.replaceChildren(...(chart ? [graphChartElement(chart, document)] : []))
      }
      const err = this.solved.errors.get(id)
      row.el.classList.toggle('ge-error', !!err)
      if (!row.value) continue
      const tree = this.solved.results.get(id)?.[0],
        items = treeItems(tree)
      if (row.treeView)
        row.treeView.replaceChildren(
          ...(items[0]?.kind === 'gh2TreeView' ? [viewElement(items[0], document)] : []),
        )
      row.value.textContent =
        err ||
        items.slice(0, 3).map(valueText).join(' · ') +
          (items.length > 3 ? ' … (' + items.length + ')' : '')
      row.value.title = err || items.slice(0, 12).map(valueText).join('\n')
    }
    this.goldPanel.update()
    const failures = this.solved.errors.size,
      warnings = this.importWarnings().length + (this.solved.warnings?.size || 0)
    this.status.textContent =
      failures || warnings
        ? failures + ' pendents' + (warnings ? ' · ' + warnings + ' avisos' : '')
        : this.graph.nodes.filter((n) => !['group', 'scribble'].includes(n.type)).length + ' components'
    const notes = this.graph.importNotes?.length || 0
    if (notes) this.status.textContent += ' · ' + notes + (notes === 1 ? ' nota' : ' notes')
    this.status.classList.toggle('issues', !!(failures || warnings))
    this.updatePreview()
    this.renderHint()
    this.drawWires()
  }
  importWarnings() {
    const resolved = new Set(
      this.graph.nodes
        .filter((n) => n.type === 'unsupported' && !componentFor(n, this.h.registry()).unsupported)
        .map((n) => n.params?.componentGuid?.toLowerCase()),
    )
    return (this.graph.warnings || []).filter((w) => {
      const match = /^Component sense implementar: .*\(([a-f0-9-]{36})\)\.$/i.exec(w)
      return !match || !resolved.has(match[1].toLowerCase())
    })
  }
  geometry() {
    const ids =
      this.selected &&
      !['group', 'scribble'].includes(this.graph.nodes.find((n) => n.id === this.selected)?.type)
        ? this.selected
        : null
    const selected = ids ? outputGeometry(this.graph, this.solved, ids) : []
    return selected.length ? selected : outputGeometry(this.graph, this.solved)
  }
  updatePreview() {
    const gs = this.geometry()
    this.bake.disabled = !gs.length
    if (this.visible) this.h.preview(gs)
  }
  bakeGeometry() {
    if (
      this.solved.errors.size &&
      (!this.selected || !outputGeometry(this.graph, this.solved, this.selected).length)
    ) {
      this.h.notice(
        'Hi ha components pendents. Selecciona una sortida geomètrica resolta per convertir-la.',
      )
      return
    }
    const gs = this.geometry()
    if (gs.length) this.h.bake(gs)
  }
  renderHint() {
    this.hint.replaceChildren()
    if (this.wire) {
      this.hint.textContent = 'Clica l’entrada de destinació. Maj conserva les connexions anteriors.'
      return
    }
    if (!this.graph.nodes.length) {
      this.hint.append(
        element('span', '', 'Afegeix un component o '),
        button('obre la demostració', 'Carrega un graf de cercles', () =>
          this.replace(exampleGraph(), true),
        ),
      )
      return
    }
    if (this.selected) {
      this.hint.append(
        button('Propietats', 'Edita el component', () =>
          this.properties(this.graph.nodes.find((n) => n.id === this.selected)),
        ),
        button('Elimina', 'Elimina el component seleccionat', () => this.removeSelected()),
      )
    }
  }
  drawWires() {
    if (!this.visible || !this.board.clientWidth) return
    const canvas = this.edges,
      r = this.board.getBoundingClientRect(),
      d = Math.min(devicePixelRatio || 1, 2)
    const w = Math.round(r.width * d),
      h = Math.round(r.height * d)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const ctx = canvas.getContext('2d')
    ctx.setTransform(d, 0, 0, d, 0, 0)
    ctx.clearRect(0, 0, r.width, r.height)
    const pos = (el, out) => {
      const p = el.getBoundingClientRect()
      return [
        (out ? p.right - 3 * this.scale : p.left + 3 * this.scale) - r.left,
        p.y + p.height / 2 - r.top,
      ]
    }
    const line = (a, b, color) => {
      const bend = Math.max(20, Math.min(180, Math.abs(b[0] - a[0]) * 0.5))
      ctx.beginPath()
      ctx.moveTo(...a)
      ctx.bezierCurveTo(a[0] + bend, a[1], b[0] - bend, b[1], ...b)
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1.2, this.scale * 2)
      ctx.stroke()
    }
    for (const l of this.graph.links) {
      const a = this.nodes.get(l.from)?.outs[l.out],
        b = this.nodes.get(l.to)?.ins[l.input]
      if (a && b)
        line(
          pos(a, true),
          pos(b, false),
          this.solved.errors.has(l.from)
            ? '#b47b4e'
            : this.selected === l.from || this.selected === l.to
              ? '#2b7466'
              : '#738782',
        )
    }
    if (this.wire && this.pointer) {
      const a = this.nodes.get(this.wire.from)?.outs[this.wire.out]
      if (a) line(pos(a, true), this.pointer, '#ad7025')
    }
  }
  properties(n) {
    if (!n) return
    const spec = componentFor(n, this.h.registry()),
      p = n.params || {},
      form = element('form', 'ge-props'),
      getters = []
    const input = (label, value, fn, type = 'text') => {
      const i = element('input')
      i.type = type
      if (type === 'number') i.step = 'any'
      i.value = value ?? ''
      form.append(field(label, i))
      getters.push(() => fn(type === 'number' ? i.valueAsNumber : i.value))
      return i
    }
    const draft = structuredClone(p)
    input('Nom', p.nickname || spec.label, (v) => (draft.nickname = v))
    if (spec.randomIntegers) {
      const integers=element('input')
      integers.type='checkbox'
      integers.dataset.randomIntegers=''
      integers.checked=p.ghRandomIntegers===true
      form.append(field('Només enters',integers))
      getters.push(()=>{draft.ghRandomIntegers=integers.checked})
    }
    if (spec.ghCalendars) {
      const selector=element('select')
      for (const {id,name} of spec.ghCalendars) selector.append(new Option(name,String(id)))
      const selectedCalendar=String(p.ghCalendar ?? 0)
      if (![...selector.options].some(option=>option.value===selectedCalendar))
        selector.append(new Option('Calendari no verificat · '+selectedCalendar,selectedCalendar))
      selector.value=selectedCalendar
      form.append(field('Calendari',selector))
      getters.push(()=>{draft.ghCalendar=Number(selector.value)})
    }
    if (spec.editable === 'slider') {
      for (const [k, label] of [
        ['min', 'Mínim'],
        ['max', 'Màxim'],
        ['step', 'Increment'],
        ['value', 'Valor'],
      ])
        input(
          label,
          p[k] ?? { min: 0, max: 10, step: 0.1, value: 5 }[k],
          (v) => (draft[k] = v),
          'number',
        )
    } else if (spec.editable) {
      const k = spec.editable === 'expression' ? 'expression' : 'value'
      input(
        k === 'expression' ? 'Expressió' : 'Valor',
        p[k] ?? (k === 'expression' ? 'x' : ''),
        (v) => (draft[k] = v),
      )
    }
    if (['pointParam', 'curveParam', 'lineParam','goldData','goldGeometry','goldBrep'].includes(n.type)) {
      const bind = button(
        'Pren la selecció del model',
        'Fes servir els objectes seleccionats del model',
        () => {
          try {
            const ids=n.type.startsWith('gold') ? this.h.goldSelection?.() : this.h.references(n.type)
            if(!ids?.length)throw Error('Selecciona primer geometria al model.')
            n.params.references = ids
            this.commit()
            document.querySelector('#dialog').close()
          } catch (e) {
            this.h.notice(e.message)
          }
        },
      )
      form.append(bind)
    }
    let portChange
    if (spec.variableInputs && !p.variablePortError) {
      const variable=spec.variableInputs
      portChange=element('select')
      portChange.append(new Option('Conserva els ports',''))
      for (let i=variable.expressionBase??variable.formatBase??(variable.legacy?variable.min:variable.pattern?1:0);i<=spec.inputs.length;i++) {
        if(spec.inputs.length<2048)portChange.append(new Option(
          i===spec.inputs.length?'Afegeix al final':'Insereix abans de '+spec.inputs[i], 'insert:'+i))
        if(i<spec.inputs.length && spec.inputs.length>variable.min)
          portChange.append(new Option('Elimina '+spec.inputs[i],'remove:'+i))
      }
      form.append(field('Ports d’entrada',portChange))
      if(variable.expressionBase===0) {
        const expression=p.ghExpression??'Format("{0}, {1}", x, y)'
        input('Expressió',expression,v=>{if(v!==expression)draft.ghExpression=v}).dataset.expressionSource='stored'
      }
      if(variable.op==='concat')input('Separador',p.joinSeparator??'',v=>{draft.joinSeparator=v})
      if(variable.op==='entwine'||variable.op==='weave') {
        const entwine=variable.op==='entwine', flag=element('input')
        flag.type='checkbox'
        flag.checked=entwine?p.flattenInputs!==false:p.nullGaps===true
        form.append(field(entwine?'Aplana cada entrada':'Insereix nuls als buits',flag))
        getters.push(()=>{draft[entwine?'flattenInputs':'nullGaps']=flag.checked})
      }
    }
    if (spec.variableListPorts && !p.compiledListIssue) {
      const profile=spec.variableListPorts, count=spec.outputs.length
      portChange=element('select')
      portChange.dataset.variableListPorts=profile
      portChange.append(new Option('Conserva els ports',''))
      for (let i=0;i<=count;i++) {
        for (const action of ['insert','remove']) {
          if (!allowsListPort(profile,count,p.baseOutputIndex??0,i,action)) continue
          const label=action==='remove'?'Elimina '+spec.outputs[i]:
            i===count?'Afegeix al final':'Insereix abans de '+spec.outputs[i]
          portChange.append(new Option(label,action+':'+i))
        }
      }
      form.append(field(pairedListPorts(profile)?'Parells d’entrada i sortida':'Ports de sortida',portChange))
    }
    const componentGuid=p.componentGuid||n.type.split(':gh-')[1]
    if (componentGuid===replaceNullGuid) {
      const flag=element('input')
      flag.type='checkbox'
      flag.checked=p.replaceInvalids===true
      flag.dataset.replaceInvalids=''
      form.append(field('Substitueix també els valors invàlids',flag))
      getters.push(()=>{draft.replaceInvalids=flag.checked})
    }
    const matching=listMatchMode(componentGuid)
    if (matching) {
      const menu=element('select')
      menu.dataset.listMatchMode=''
      matching.labels.forEach((label,i)=>menu.append(new Option(label,String(i))))
      menu.value=String(p.listMatchMode??matching.defaultMode)
      form.append(field('Aparellament de llistes',menu))
      getters.push(()=>{draft.listMatchMode=Number(menu.value)})
    }
    const disconnect = []
    spec.inputs.forEach((label, i) => {
      const connected = this.graph.links.some((l) => l.to === n.id && l.input === i)
      if (connected) {
        const check = element('input')
        check.type = 'checkbox'
        form.append(field('Desconnecta ' + label, check))
        disconnect.push([i, check])
        return
      }
      const base = p.defaults?.[i] ?? spec.defaults?.[i]
      if (spec.variableInputs?.expressionBase===1 && i===0 && (base==null || typeof base==='string')) {
        input(label,base,v=>{
          if(v!==(base??''))(draft.defaults||={})[i]=v
        }).dataset.expressionSource='parameter'
        return
      }
      const formatBase=spec.variableInputs?.formatBase
      if (formatBase) {
        const branch = base?.branches?.length===1 && base.branches[0].items.length<=1 ? base.branches[0] : null
        const scalar = branch ? branch.items[0] : base
        const store = value => {
          if (Object.is(value,scalar) || scalar==null && value==='') return
          ;(draft.defaults ||= {})[i] = branch ? {branches:[{...branch,items:[value]}]} : value
        }
        if (formatBase===2 && i===1 && typeof scalar==='number') {
          const menu=element('select')
          menu.dataset.formatInput=i
          for (const [id,locale] of Object.entries(formatLocales).sort((a,b)=>a[1].localeCompare(b[1])))
            menu.append(new Option(locale||'Cultura invariant',id))
          if (!Object.hasOwn(formatLocales,scalar)) menu.append(new Option('Cultura no verificada · '+scalar,String(scalar)))
          menu.value=String(scalar)
          form.append(field(label,menu))
          getters.push(()=>{if(menu.value)store(Number(menu.value))})
          return
        }
        if (scalar==null || ['string','number','boolean'].includes(typeof scalar)) {
          const type=typeof scalar==='number'?'number':'text'
          const control=input(label,scalar,v=>store(typeof scalar==='boolean'?v.toLowerCase()==='true':v),type)
          control.dataset.formatInput=i
          return
        }
      }
      if (['and','or'].includes(spec.variableInputs?.op) && (base==null || typeof base==='boolean')) {
        const data=element('select')
        data.dataset.variableBoolean=i
        data.append(new Option('Sense dada',''),new Option('Cert','true'),new Option('Fals','false'))
        data.value=base==null?'':String(base)
        form.append(field(label,data))
        getters.push(()=>{
          if(data.value) (draft.defaults||={})[i]=data.value==='true'
          else if(draft.defaults)delete draft.defaults[i]
        })
      } else if (typeof base === 'number' || typeof base === 'string' || typeof base === 'boolean') {
        input(
          label,
          base,
          (v) => {
            ;(draft.defaults ||= {})[i] =
              typeof base === 'boolean' ? String(v).toLowerCase() === 'true' : v
          },
          typeof base === 'number' ? 'number' : 'text',
        )
      } else if (base?.kind === 'point' || base?.kind === 'vector') {
        input(label, (base.p || base.v).join(', '), (v) => {
          const a = v.split(',').map((s) => (s.trim() ? Number(s) : NaN))
          if (a.length !== 3 || !a.every(Number.isFinite)) throw Error('Calen tres coordenades.')
          ;(draft.defaults ||= {})[i] = { kind: base.kind, [base.p ? 'p' : 'v']: a }
        })
      }
    })
    const pending = this.solved.errors.get(n.id)
    if (pending) form.append(element('p', 'ge-warning', pending))
    const save = element('button', 'primary', 'Aplica')
    save.type = 'submit'
    form.append(save)
    const d = this.h.dialog(cleanName(spec.label), form)
    form.onsubmit = async (e) => {
      e.preventDefault()
      try {
        getters.forEach((f) => f())
        if (
          spec.editable === 'slider' &&
          (![draft.min, draft.max, draft.step, draft.value].every(Number.isFinite) ||
            draft.min >= draft.max ||
            draft.step <= 0 ||
            draft.value < draft.min ||
            draft.value > draft.max)
        )
          throw Error('Revisa el rang, el pas i el valor del control.')
        const removed = new Set(disconnect.filter(([,ck])=>ck.checked).map(([i])=>i))
        const staged = {links:this.graph.links.filter(l=>l.to!==n.id || !removed.has(l.input))}
        const updated = {...n,params:draft}
        if(portChange?.value) {
          const [action,index]=portChange.value.split(':')
          if(this.graph.ghPortArchive && !updated.params.ghVariablePorts && (spec.variableListPorts || spec.variableInputs?.operand || spec.variableInputs?.legacy || spec.variableInputs?.formatBase || spec.variableInputs?.op==='expression')) {
            save.disabled=true
            await recoverListPortIds(this.graph,updated)
          }
          if(spec.variableListPorts) editListPort(staged,updated,Number(index),action)
          else editVariablePort(staged,updated,Number(index),action)
        }
        if(spec.variableInputs?.op==='entwine')updateEntwineLayout(updated)
        n.params = updated.params
        this.graph.links = staged.links
        this.commit()
        d.close()
      } catch (err) {
        save.disabled=false
        let msg = form.querySelector('.ge-warning')
        if (!msg) {
          msg = element('p', 'ge-warning')
          form.append(msg)
        }
        msg.textContent = err.message
      }
    }
  }
  diagnostics() {
    const wrap = element('div', 'ge-diagnostics')
    if(this.graph.nodes.some(n=>n.params.debugComponent)){
      const box=element('input')
      box.type='checkbox'
      box.checked=localStorage.getItem('traca.gh2.duplicateInputs')==='true'
      box.onchange=()=>{
        localStorage.setItem('traca.gh2.duplicateInputs',String(box.checked))
        this.solve()
        this.diagnostics()
        document.querySelector('.ge-diagnostics input[type=checkbox]')?.focus()
      }
      wrap.append(field('Duplica les dades d’entrada dels components de depuració',box))
    }
    wrap.append(
      element(
        'p',
        '',
        this.graph.name +
          ' · ' +
          this.graph.nodes.length +
          ' nodes · ' +
          this.graph.links.length +
          ' connexions',
      ),
    )
    const compatibility = this.h.importCoverage(this.graph)
    if (compatibility.unsupported.length) {
      wrap.append(element('p', 'ge-warning', compatibility.unsupported.length +
        ' blocs sense executor a Traça. Per executar-los, obre el fitxer original a Rhino/Grasshopper amb els connectors necessaris.'))
    }
    if (compatibility.original) {
      wrap.append(button('Desa l’original sense canvis…', 'Recupera el fitxer original, sense incorporar les edicions de Traça',
        () => this.h.saveOriginal(this.graph)))
    }
    const unsupported = new Set(compatibility.unsupported.map(n => n.id))
    for (const n of this.graph.nodes) {
      if (['group', 'scribble'].includes(n.type)) continue
      const spec = componentFor(n, this.h.registry()),
        err = this.solved.errors.get(n.id),
        out = this.solved.results.get(n.id) || []
      const notes = this.solved.warnings?.get(n.id) || []
      const row = element('details', err || notes.size ? 'ge-warning' : '')
      row.append(element('summary', '', cleanName(spec.label) + (unsupported.has(n.id) ? ' · requereix Rhino/Grasshopper' : err ? ' · pendent' : notes.size ? ' · avís' : '')))
      for (const note of notes) row.append(element('p', '', note))
      if(n.params.debugComponent)row.append(element('p','', 'Component de prova de Grasshopper 2 per observar els canvis a les dades compartides.'))
      for(const note of this.solved.debugMessages?.get(n.id)||[])row.append(element('p','',note))
      if (err) row.append(element('p', '', err))
      else
        out.forEach((t, i) => {
          for (const b of t.branches.slice(0, 30))
            row.append(
              element(
                'div',
                'ge-data',
                String(spec.outputs[i] || i) +
                  ' {' +
                  b.path.join(';') +
                  '} ' +
                  b.items.slice(0, 30).map(valueText).join(' · ') +
                  (b.items.length > 30 ? ' …' : ''),
              ),
            )
        })
      wrap.append(row)
    }
    const warnings = this.importWarnings()
    if (warnings.length) {
      const details = element('details')
      details.append(element('summary', '', warnings.length + ' avisos d’importació'))
      for (const s of warnings) details.append(element('p', '', s))
      wrap.append(details)
    }
    const notes = this.graph.importNotes || []
    if (notes.length) {
      const details = element('details')
      const label = notes.length === 1 ? '1 nota sobre el fitxer original' : notes.length + ' notes sobre el fitxer original'
      details.append(element('summary', '', label))
      for (const note of notes) details.append(element('p', '', note))
      wrap.append(details)
    }
    this.h.dialog('Resultats del graf', wrap)
  }
}
