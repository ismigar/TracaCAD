import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import {
  OKABE_ITO_AXES,
  PICK_MULTIPLIERS,
  applyAccessibilityPreferences,
  cameraKeyStep,
  cycleActiveViewport,
  loadAccessibilityPrefs,
  moveKeyboardCursor,
  stepUiScale,
  toggleKeyboardCursor,
  viewportZoomStep,
} from '../src/accessibility.js'
import { LANGUAGES, getLanguage, setLanguage } from '../src/i18n.js'
import { isKnownCommand } from '../src/commands.js'
import { executeInterface } from '../src/cad-interface18.js'

const relLum = (hex) => {
  const clean = hex.replace('#', '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6)
  const num = Number.parseInt(full, 16)
  const [r, g, b] = [(num >> 16) & 255, (num >> 8) & 255, num & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (fg, bg) => {
  const [hi, lo] = [relLum(fg), relLum(bg)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

function makeFakeViews() {
  const mkCam = (persp) => {
    const c = persp ? new T.PerspectiveCamera(36, 1, 0.01, 10000) : new T.OrthographicCamera()
    c.updateMatrixWorld(true)
    return c
  }
  const synced = []
  let draws = 0
  const views = {
    active: 'Perspective',
    settings: { pickScale: 1, colorblind: false, reducedMotion: false },
    views: [
      {
        name: 'Top',
        span: 100,
        width: 400,
        height: 300,
        center: new T.Vector3(0, 0, 0),
        camera: mkCam(false),
        el: { hidden: false },
      },
      {
        name: 'Perspective',
        span: 100,
        az: -0.95,
        elev: 0.58,
        width: 400,
        height: 300,
        center: new T.Vector3(0, 0, 0),
        camera: mkCam(true),
        el: { hidden: false },
      },
      {
        name: 'Front',
        span: 100,
        width: 400,
        height: 300,
        center: new T.Vector3(0, 0, 0),
        camera: mkCam(false),
        el: { hidden: false },
      },
      {
        name: 'Right',
        span: 100,
        width: 400,
        height: 300,
        center: new T.Vector3(0, 0, 0),
        camera: mkCam(false),
        el: { hidden: false },
      },
    ],
    syncLinkedViewports(v) {
      synced.push(v.name)
    },
    activateTab(name) {
      this.active = name
    },
    prepareCamera() {},
    world(_v, pos) {
      return new T.Vector3(pos.x * 0.5, pos.y * -0.5, 0)
    },
    hit(_v, pos) {
      return pos.x > 220 ? 'obj-1' : null
    },
    draw() {
      draws++
    },
    hooks: {
      drawing: () => true,
      cursor(pt) {
        views.lastCursor = pt
      },
      preview(pt) {
        views.lastPreview = pt
      },
    },
    get draws() {
      return draws
    },
    synced,
  }
  return views
}

test('3D keyboard zoom updates span, syncs linked viewports, and respects lockedProjection', () => {
  const views = makeFakeViews()
  const next = viewportZoomStep(views, 0.75)
  assert.equal(next, 75)
  assert.deepEqual(views.synced, ['Perspective'])

  const fine = viewportZoomStep(views, 1 / 0.75)
  assert.ok(Math.abs(fine - 100) < 1e-9)

  const persp = views.views.find((v) => v.name === 'Perspective')
  persp.lockedProjection = true
  assert.equal(viewportZoomStep(views, 0.75), null)
  assert.equal(persp.span, 100)
})

test('3D keyboard camera orbit, pan, viewport cycling, and virtual 3D keyboard cursor work without mouse', () => {
  const views = makeFakeViews()
  const persp = views.views.find((v) => v.name === 'Perspective')
  const az0 = persp.az
  const elev0 = persp.elev

  assert.equal(cameraKeyStep(views, 'ArrowRight'), true)
  assert.ok(persp.az < az0)
  assert.equal(cameraKeyStep(views, 'ArrowUp'), true)
  assert.ok(persp.elev < elev0)

  // Shift+Alt forces pan even in perspective
  assert.equal(cameraKeyStep(views, 'ArrowRight', { panOnly: true }), true)
  assert.notEqual(persp.center.x, 0)

  // Switch to Top orthographic view via index and verify ArrowLeft pans
  assert.equal(cycleActiveViewport(views, 0, true), 'Top')
  assert.equal(views.active, 'Top')
  const top = views.views[0]
  assert.equal(cameraKeyStep(views, 'ArrowLeft'), true)
  assert.ok(top.center.x < 0)

  // Virtual 3D keyboard cursor (F4)
  assert.equal(toggleKeyboardCursor(views), true)
  assert.equal(views.keyboardCursor.on, true)
  assert.equal(views.keyboardCursor.x, 200)
  assert.equal(views.keyboardCursor.y, 150)

  const pt = moveKeyboardCursor(views, 'ArrowRight', { fast: true })
  assert.equal(views.keyboardCursor.x, 256)
  assert.deepEqual(pt, [128, -75, 0])
  assert.deepEqual(views.lastCursor, [128, -75, 0])
  assert.deepEqual(views.lastPreview, [128, -75, 0])
  assert.equal(views.hit(top, views.keyboardCursor), 'obj-1')
  assert.equal(toggleKeyboardCursor(views), false)
})

test('UI scale stepping, preferences persistence, native WebKit bridge vs CSS zoom, and reduced-motion TurnTable', () => {
  assert.equal(stepUiScale('100', 1), '110')
  assert.equal(stepUiScale('110', 1), '125')
  assert.equal(stepUiScale('200', 1), '200')
  assert.equal(stepUiScale('100', -1), '90')
  assert.equal(stepUiScale('75', -1), '75')
  assert.equal(stepUiScale('175', 0), '100')

  const store = new Map()
  const fakeStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  }
  const fakeDoc = { documentElement: { dataset: {}, style: {} } }
  const views = makeFakeViews()

  // Portable fallback (no native WebKit bridge) sets CSS root zoom
  const applied = applyAccessibilityPreferences(
    {
      uiScale: '150',
      density: 'comfortable',
      pickRadius: 'xlarge',
      colorblind: true,
      reducedMotion: true,
    },
    { doc: fakeDoc, views, post: () => false, persist: false },
  )
  assert.equal(applied.uiScale, '150')
  assert.equal(fakeDoc.documentElement.style.zoom, '150%')
  assert.equal(fakeDoc.documentElement.dataset.density, 'comfortable')
  assert.equal(fakeDoc.documentElement.dataset.colorblind, 'true')
  assert.equal(views.settings.pickScale, PICK_MULTIPLIERS.xlarge)
  assert.equal(views.settings.colorblind, true)
  assert.equal(views.settings.reducedMotion, true)
  assert.equal(OKABE_ITO_AXES.length, 3)

  // Native macOS WKWebView bridge clears CSS zoom and delegates to pageZoom
  let nativeZoomArg = null
  applyAccessibilityPreferences(
    { uiScale: '125' },
    {
      doc: fakeDoc,
      views,
      post: (action, payload) => {
        if (action === 'uiZoom') {
          nativeZoomArg = payload.scale
          return true
        }
        return false
      },
      persist: false,
    },
  )
  assert.equal(nativeZoomArg, 1.25)
  assert.equal(fakeDoc.documentElement.style.zoom, '')

  // Save/load round-trip
  store.set(
    'tracacad.a11y.v1',
    JSON.stringify({ uiScale: '125', density: 'comfortable', pickRadius: 'large', colorblind: true, reducedMotion: true }),
  )
  const loaded = loadAccessibilityPrefs(fakeStorage)
  assert.equal(loaded.uiScale, '125')
  assert.equal(loaded.density, 'comfortable')
  assert.equal(loaded.pickRadius, 'large')

  // Reduced-motion TurnTable performs a single discrete 45-degree step without continuous animation
  views.active = 'Perspective'
  views.settings.reducedMotion = true
  const persp = views.views.find((v) => v.name === 'Perspective')
  const beforeAz = persp.az
  executeInterface({}, 'TurnTable', [], [], null, {}, 'Perspective', {
    rui18: () => ({ views }),
    changed() {},
  })
  assert.ok(Math.abs(persp.az - (beforeAz + Math.PI / 4)) < 1e-9)
  assert.equal(views.stopTurn18, undefined)

  // Commands registered
  for (const cmd of ['UIZoomIn', 'UIZoomOut', 'UIZoomReset', 'KeyboardCursor', 'KeyboardShortcuts']) {
    assert.equal(isKnownCommand(cmd), true, `${cmd} should be a known command`)
  }
})

test('Multilingual ARIA labels, WCAG 2.5.3 Label-in-Name, and HTML/CSS WCAG 2.2 AA invariants hold', async () => {
  const prev = getLanguage()
  try {
    const els = new Map()
    const mk = (sel) => {
      if (!els.has(sel)) {
        els.set(sel, {
          textContent: '',
          attrs: {},
          setAttribute(k, v) {
            this.attrs[k] = v
          },
        })
      }
      return els.get(sel)
    }
    const fakeDoc = {
      documentElement: { lang: 'ca' },
      querySelector: (sel) => mk(sel),
      querySelectorAll: () => Array.from({ length: 5 }, () => ({ textContent: '' })),
    }
    for (const [code] of LANGUAGES) {
      setLanguage(code, fakeDoc)
      assert.equal(fakeDoc.documentElement.lang, code)
      // WCAG 2.5.3 Label in Name: accessible name must include visible text
      assert.equal(els.get('#add-view').attrs['aria-label'], els.get('#add-view').textContent)
      assert.equal(
        els.get('.view-row [data-cmd="Layouts"]').attrs['aria-label'],
        els.get('.view-row [data-cmd="Layouts"]').textContent,
      )
      assert.ok(els.get('#command').attrs['aria-label'].length > 0)
      assert.ok(els.get('#addlayer').attrs['aria-label'].length > 0)
      assert.ok(els.get('#skip-to-command').textContent.length > 0)
    }
  } finally {
    setLanguage(prev, null)
  }

  const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8')
  assert.match(html, /<dialog id="dialog" aria-labelledby="dialogtitle">/)
  assert.match(html, /id="skip-to-command" class="skip-link"/)
  assert.match(html, /id="command-transcript" role="log"/)
  assert.ok(!html.includes('<header'), 'must not introduce <header> (preserves Mac layout smoke checks)')

  const styleCss = await readFile(new URL('../src/style.css', import.meta.url), 'utf8')
  const macCss = await readFile(new URL('../src/mac-workspace.css', import.meta.url), 'utf8')

  // Focus indicator on Grasshopper board must use :focus-visible, not unconditional outline: none
  assert.doesNotMatch(styleCss, /\.ge-board:focus\s*\{\s*outline:\s*none/)
  assert.match(styleCss, /\.ge-board:focus-visible/)
  assert.match(styleCss, /prefers-reduced-motion:\s*reduce/)
  assert.match(styleCss, /prefers-contrast:\s*more/)
  assert.match(styleCss, /forced-colors:\s*active/)

  // Verify previously failing contrast pairs now pass WCAG 2.2 AA
  assert.ok(contrast('#9e6c00', '#ffffff') >= 4.5, 'light mode layer-visible icon >= 4.5:1')
  assert.ok(contrast('#6bc2f5', '#323232') >= 4.5, 'dark mode --teal accent on --paper >= 4.5:1')
  assert.ok(contrast('#768781', '#ffffff') >= 3.0, 'light mode input border >= 3.0:1 (WCAG 1.4.11)')
  assert.ok(contrast('#566661', '#fafbf8') >= 4.5, 'light mode command placeholder >= 4.5:1')
  assert.ok(contrast('#ffffff', '#595959') >= 4.5, 'dark mode inactive viewport header >= 4.5:1')
  assert.ok(contrast('#0b5cab', '#ececec') >= 4.5, 'light mode active view-tab >= 4.5:1')
  assert.match(macCss, /#view-tabs button\[aria-pressed=true\]\{[^}]*box-shadow:inset 0 -2px/)
})
