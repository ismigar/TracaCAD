import { principalKeyLegend } from './principal-shortcuts.js'
import * as T from 'three'
import { rememberViewport } from './cad-viewport.js'
import { t } from './i18n.js'

const STORAGE_KEY = 'tracacad.a11y.v1'

export const UI_SCALES = [
  ['75', '75%'],
  ['90', '90%'],
  ['100', '100%'],
  ['110', '110%'],
  ['125', '125%'],
  ['150', '150%'],
  ['175', '175%'],
  ['200', '200%'],
]

export const SCALE_STEPS = [75, 90, 100, 110, 125, 150, 175, 200]

export const PICK_MULTIPLIERS = {
  normal: 1,
  large: 1.6,
  xlarge: 2.2,
}

// Okabe-Ito colorblind-safe palette for X, Y, Z axes
export const OKABE_ITO_AXES = ['#d55e00', '#0072b2', '#cc79a7']

export function defaultAccessibilityPrefs() {
  const sysReduced = Boolean(
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
  )
  return {
    uiScale: '100',
    density: 'compact',
    pickRadius: 'normal',
    colorblind: false,
    reducedMotion: sysReduced,
  }
}

export function loadAccessibilityPrefs(storage = globalThis.localStorage) {
  const base = defaultAccessibilityPrefs()
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw)
    if (SCALE_STEPS.includes(Number(parsed.uiScale))) base.uiScale = String(parsed.uiScale)
    if (parsed.density === 'compact' || parsed.density === 'comfortable')
      base.density = parsed.density
    if (Object.hasOwn(PICK_MULTIPLIERS, parsed.pickRadius)) base.pickRadius = parsed.pickRadius
    if (typeof parsed.colorblind === 'boolean') base.colorblind = parsed.colorblind
    if (typeof parsed.reducedMotion === 'boolean') base.reducedMotion = parsed.reducedMotion
  } catch {}
  return base
}

export function saveAccessibilityPrefs(prefs, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {}
}

export function stepUiScale(current, direction) {
  const cur = Number(current) || 100
  if (direction === 0) return '100'
  const idx = SCALE_STEPS.findIndex((s) => s >= cur)
  const pos = idx === -1 ? SCALE_STEPS.length - 1 : idx
  const next = Math.max(0, Math.min(SCALE_STEPS.length - 1, pos + (direction > 0 ? 1 : -1)))
  return String(SCALE_STEPS[next])
}

export function isReducedMotionActive(views) {
  return Boolean(
    views?.settings?.reducedMotion ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
  )
}

export function applyAccessibilityPreferences(
  prefs,
  { doc = globalThis.document, views = null, post = null, persist = true } = {},
) {
  const clean = { ...defaultAccessibilityPrefs(), ...prefs }
  const scaleNum = SCALE_STEPS.includes(Number(clean.uiScale)) ? Number(clean.uiScale) : 100
  clean.uiScale = String(scaleNum)
  if (!['compact', 'comfortable'].includes(clean.density)) clean.density = 'compact'
  if (!Object.hasOwn(PICK_MULTIPLIERS, clean.pickRadius)) clean.pickRadius = 'normal'
  clean.colorblind = Boolean(clean.colorblind)
  clean.reducedMotion = Boolean(clean.reducedMotion)

  if (persist) saveAccessibilityPrefs(clean)

  const usedNativeZoom = Boolean(post?.('uiZoom', { scale: scaleNum / 100 }))
  if (doc?.documentElement) {
    const root = doc.documentElement
    root.dataset.uiScale = clean.uiScale
    root.dataset.density = clean.density
    if (clean.colorblind) root.dataset.colorblind = 'true'
    else delete root.dataset.colorblind
    if (clean.reducedMotion) root.dataset.reducedMotion = 'true'
    else delete root.dataset.reducedMotion
    if (!usedNativeZoom && root.style) {
      root.style.zoom = scaleNum === 100 ? '' : scaleNum + '%'
    } else if (usedNativeZoom && root.style) {
      root.style.zoom = ''
    }
  }

  if (views?.settings) {
    views.settings.pickScale = PICK_MULTIPLIERS[clean.pickRadius] || 1
    views.settings.colorblind = clean.colorblind
    views.settings.reducedMotion = clean.reducedMotion
    views.draw?.()
  }

  return clean
}

export function viewportZoomStep(views, factor) {
  const v = views?.views?.find((it) => it.name === views.active)
  if (!v || v.lockedProjection || !(factor > 0)) return null
  rememberViewport(views, v.name)
  v.span = Math.min(1e12, Math.max(0.00001, v.span * factor))
  views.syncLinkedViewports?.(v)
  views.draw?.()
  return v.span
}

export function cameraKeyStep(views, key, { panOnly = false, fine = false } = {}) {
  const v = views?.views?.find((it) => it.name === views.active)
  if (!v || v.lockedProjection) return false
  const stepMap = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  const dir = stepMap[key]
  if (!dir) return false
  views.prepareCamera?.(v)
  rememberViewport(views, v.name)
  const [ix, iy] = dir
  const mult = fine ? 0.25 : 1
  if (!panOnly && v.camera?.isPerspectiveCamera) {
    const angle = 0.08 * mult
    v.fixedLook = false
    v.az -= ix * angle
    if (v.twoPoint) {
      v.frustumShift ??= [0, 0]
      v.frustumShift[1] -= iy * 0.06 * mult
    } else {
      v.elev = T.MathUtils.clamp(v.elev + iy * angle, -1.48, 1.48)
    }
  } else {
    const panFraction = 0.08 * mult
    const sx = new T.Vector3().setFromMatrixColumn(v.camera.matrixWorld, 0)
    const sy = new T.Vector3().setFromMatrixColumn(v.camera.matrixWorld, 1)
    v.center
      .addScaledVector(sx, ix * v.span * panFraction)
      .addScaledVector(sy, -iy * v.span * panFraction)
    views.syncLinkedViewports?.(v)
  }
  views.draw?.()
  return true
}

export function cycleActiveViewport(views, stepOrIndex = 1, byIndex = false) {
  const visible = (views?.views || []).filter((v) => !v.el?.hidden)
  if (!visible.length) return null
  let target
  if (byIndex) {
    target = visible[Math.max(0, Math.min(visible.length - 1, stepOrIndex))]
  } else {
    const cur = visible.findIndex((v) => v.name === views.active)
    const next = ((cur === -1 ? 0 : cur) + stepOrIndex + visible.length) % visible.length
    target = visible[next]
  }
  if (!target) return null
  if (views.activateTab) views.activateTab(target.name)
  else views.setActive?.(target.name)
  return target.name
}

export function ensureKeyboardCursor(views) {
  const v = views?.views?.find((it) => it.name === views.active)
  if (!v) return null
  const w = v.width > 0 ? v.width : 400
  const h = v.height > 0 ? v.height : 300
  if (!views.keyboardCursor) {
    views.keyboardCursor = { on: false, x: Math.round(w / 2), y: Math.round(h / 2), view: v.name }
  } else if (views.keyboardCursor.view !== v.name) {
    views.keyboardCursor.view = v.name
    views.keyboardCursor.x = Math.round(w / 2)
    views.keyboardCursor.y = Math.round(h / 2)
  }
  return views.keyboardCursor
}

export function toggleKeyboardCursor(views, force) {
  const cur = ensureKeyboardCursor(views)
  if (!cur) return false
  cur.on = typeof force === 'boolean' ? force : !cur.on
  if (cur.on) syncKeyboardCursorWorld(views)
  views.draw?.()
  return cur.on
}

export function syncKeyboardCursorWorld(views) {
  const v = views?.views?.find((it) => it.name === views.active)
  const cur = views?.keyboardCursor
  if (!v || !cur?.on) return null
  views.prepareCamera?.(v)
  const pos = { x: cur.x, y: cur.y }
  const worldVec = views.world(v, pos, true)
  const pt = worldVec.toArray()
  cur.world = pt
  views.hooks?.cursor?.(pt, v)
  if (views.hooks?.drawing?.()) {
    const face = views.hooks.previewOnFace?.() ? views.hit(v, pos, true) : null
    views.hooks.preview?.(face?.point ?? pt)
  }
  return pt
}

export function moveKeyboardCursor(views, key, { fast = false, fine = false } = {}) {
  const cur = ensureKeyboardCursor(views)
  const v = views?.views?.find((it) => it.name === views.active)
  if (!cur?.on || !v) return null
  const map = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  const delta = map[key]
  if (!delta) return null
  const step = fine ? 3 : fast ? 56 : 16
  const w = v.width > 0 ? v.width : 400
  const h = v.height > 0 ? v.height : 300
  cur.x = Math.max(4, Math.min(w - 4, cur.x + delta[0] * step))
  cur.y = Math.max(4, Math.min(h - 4, cur.y + delta[1] * step))
  const pt = syncKeyboardCursorWorld(views)
  views.draw?.()
  return pt
}

export function installRovingToolbar(bar, { vertical = false, gridCols = 0 } = {}) {
  if (!bar || bar.dataset?.rovingInstalled === 'true') return
  if (bar.dataset) bar.dataset.rovingInstalled = 'true'
  if ('focusGroup' in (globalThis.HTMLElement?.prototype || {})) {
    bar.setAttribute('focusgroup', vertical ? 'toolbar wrap block' : 'toolbar wrap')
    return
  }
  const items = () =>
    [...bar.querySelectorAll('button, [role="button"], input, select')].filter(
      (el) =>
        !el.hidden &&
        !el.disabled &&
        el.tabIndex !== -2 &&
        !el.classList.contains('rhino-flyout-trigger'),
    )
  const sync = (preferred = null) => {
    const list = items()
    if (!list.length) return
    const active =
      (preferred && list.includes(preferred) && preferred) ||
      list.find((el) => el.tabIndex === 0) ||
      list[0]
    for (const el of list) el.tabIndex = el === active ? 0 : -1
  }
  sync()
  bar.addEventListener('focusin', (e) => {
    const list = items()
    if (list.includes(e.target)) {
      for (const el of list) el.tabIndex = el === e.target ? 0 : -1
    }
  })
  bar.addEventListener('keydown', (e) => {
    const list = items()
    if (list.length < 2) return
    const pos = list.indexOf(bar.ownerDocument.activeElement)
    if (pos === -1) return
    let next = -1
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = list.length - 1
    else if (gridCols > 0) {
      if (e.key === 'ArrowRight') next = (pos + 1) % list.length
      else if (e.key === 'ArrowLeft') next = (pos - 1 + list.length) % list.length
      else if (e.key === 'ArrowDown') next = Math.min(list.length - 1, pos + gridCols)
      else if (e.key === 'ArrowUp') next = Math.max(0, pos - gridCols)
    } else if (vertical) {
      if (e.key === 'ArrowDown') next = (pos + 1) % list.length
      else if (e.key === 'ArrowUp') next = (pos - 1 + list.length) % list.length
    } else {
      if (e.key === 'ArrowRight') next = (pos + 1) % list.length
      else if (e.key === 'ArrowLeft') next = (pos - 1 + list.length) % list.length
    }
    if (next !== -1) {
      e.preventDefault()
      e.stopPropagation()
      for (const el of list) el.tabIndex = el === list[next] ? 0 : -1
      list[next].focus()
    }
  })
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => sync()).observe(bar, { childList: true, subtree: true })
  }
}

export function cycleLandmarkRegion(doc = globalThis.document, reverse = false) {
  if (!doc) return null
  const candidates = [
    ['command', () => doc.querySelector('#command')],
    ['ribbon', () => doc.querySelector('#ribbon-actions button[tabindex="0"], #ribbon-actions button:not([disabled])')],
    ['tools', () => doc.querySelector('#tools button[tabindex="0"], #tools button:not([disabled])')],
    ['viewport', () => doc.querySelector('.viewport.active .vtitle, .viewport .vtitle')],
    ['graph', () => {
      const wb = doc.querySelector('#graph-workbench')
      return wb && !wb.hidden ? wb.querySelector('.ge-board') : null
    }],
    ['panel', () => {
      const aside = doc.querySelector('main > aside')
      if (!aside || aside.hidden) return null
      return aside.querySelector('.panel:not([hidden]) input, .panel:not([hidden]) button:not([disabled]), #panel-tabs button:not([hidden])')
    }],
    ['status', () => doc.querySelector('footer .status-row button, footer select')],
  ]
  const activeRegions = candidates
    .map(([id, resolve]) => [id, resolve()])
    .filter(([, el]) => el && !el.hidden && !el.closest('[hidden]'))
  if (!activeRegions.length) return null

  const focused = doc.activeElement
  const containers = {
    command: '.commandbar',
    ribbon: '.ribbon',
    tools: '#tools',
    viewport: '#views',
    graph: '#graph-workbench',
    panel: 'main > aside',
    status: 'footer',
  }
  const curIdx = activeRegions.findIndex(([id]) => {
    const sel = containers[id]
    return sel && focused?.closest?.(sel)
  })
  const step = reverse ? -1 : 1
  const nextIdx =
    curIdx === -1 ? 0 : (curIdx + step + activeRegions.length) % activeRegions.length
  const [nextId, nextEl] = activeRegions[nextIdx]
  nextEl.focus()
  return nextId
}

export const SHORTCUT_SECTIONS = [
  ['Barra esquerra i modelatge', [
    ...principalKeyLegend,
    ['Esc', 'Cancel·la l’ordre i buida la selecció al visor'],
    ['⌥/Alt + Fletxa avall', 'Mostra les alternatives del botó enfocat'],
    ['⇧ + Retorn', 'Executa l’acció de clic secundari del botó enfocat'],
  ]],
  [
    'Zoom i Vistes 3D',
    [
      ['⌘/Ctrl + =  o  Re Pàg', 'Apropa la vista activa (⇧ per a pas fi)'],
      ['⌘/Ctrl + -  o  Av Pàg', 'Allunya la vista activa (⇧ per a pas fi)'],
      ['⌘/Ctrl + ⇧ + 0', 'Encaixa la selecció (ZoomSelected)'],
      ['⌥/Alt + Fletxes', 'Orbita en perspectiva o desplaça (pan) en vista ortogonal'],
      ['⇧ + ⌥/Alt + Fletxes', 'Desplaça (pan) la càmera en qualsevol vista'],
      ['⌘/Ctrl + 1..4', 'Activa la vista 1..4 (Superior, Perspectiva, Frontal, Dreta)'],
    ],
  ],
  [
    'Escala de la Interfície i Regions',
    [
      ['⌘/Ctrl + ⌥/Alt + =', 'Amplia l’escala de la interfície (75% – 200%)'],
      ['⌘/Ctrl + ⌥/Alt + -', 'Redueix l’escala de la interfície'],
      ['⌘/Ctrl + ⌥/Alt + 0', 'Restableix l’escala de la interfície al 100%'],
      ['F6 / ⇧ + F6', 'Salta entre regions (Ordres → Eines → Visor → Panells → Estat)'],
      ['⌘/Ctrl + /  o  ?', 'Mostra aquest quadre de dreceres de teclat'],
    ],
  ],
  [
    'Cursor 3D i Grasshopper sense ratolí',
    [
      ['F4', 'Activa o desactiva el Cursor 3D per teclat al visor actiu'],
      ['Fletxes (amb Cursor 3D)', 'Mou el cursor pel Pla C (⇧ ràpid, ⌥ fi)'],
      ['Retorn / Espai (amb Cursor 3D)', 'Retorn pica coordenada amb Osnap; Espai selecciona objecte'],
      ['+ / - / 0 / F (a Grasshopper)', 'Apropa, allunya, escala 100% o encaixa tots els components'],
      ['Fletxes (a Grasshopper)', 'Mou el node seleccionat o desplaça el llenç'],
      ['Retorn / ⌥ + Supr (a Ports GH)', 'Connecta cables entre ports o desconnecta l’entrada'],
      ['F2 (sobre una capa)', 'Edita el nom i color de la capa enfocada'],
    ],
  ],
]

export function openShortcutsDialog({ dialog, doc = globalThis.document }) {
  const wrap = doc.createElement('div')
  wrap.className = 'shortcuts-dialog'
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'catalog-search'
  search.placeholder = t('search')
  search.setAttribute('aria-label', t('search'))
  const body = doc.createElement('div')
  body.className = 'catalog shortcuts-list'
  const render = () => {
    body.replaceChildren()
    const q = search.value.trim().toLowerCase()
    for (const [group, rows] of SHORTCUT_SECTIONS) {
      const matched = rows.filter(
        ([keys, desc]) => !q || (keys + ' ' + desc + ' ' + group).toLowerCase().includes(q),
      )
      if (!matched.length) continue
      const h3 = doc.createElement('h3')
      h3.textContent = group
      body.append(h3)
      for (const [keys, desc] of matched) {
        const row = doc.createElement('div')
        row.className = 'shortcut-row'
        const kbd = doc.createElement('kbd')
        kbd.textContent = keys
        const span = doc.createElement('span')
        span.textContent = desc
        row.append(kbd, span)
        body.append(row)
      }
    }
  }
  render()
  search.oninput = render
  wrap.append(search, body)
  const d = dialog(t('shortcutsTitle'), wrap)
  search.focus()
  return d
}
