import { V } from './math.js'
import { surfaceHit, brushViewPlane } from './sculpt-viewport.js'
import { tangentAxes } from './jewelry-surface-guides.js'
import { GoldCage } from './gold-detail-cage.js'
import { goldCageGeometry } from './gold-detail-nurbs.js'
import { goldMeshResource, goldMeshContact, goldMeshSize, bakeGoldPlayerProngs, bakeGoldMeshItems } from './gold-detail-gem.js'
import { goldEdgeSettings, setGoldEdges, goldEdgeDisplay } from './gold-detail-edges.js'

export const goldDetailActions = Object.freeze([
  'GoldMeshGems',
  'GoldMeshProngGuides',
  'GoldCage2',
  'GoldCage4',
  'GoldEdgeSoftening',
])
const sessions = new WeakMap()
const el = (tag, text) => {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  return e
}
const num = (value, min, max, step = 'any') => {
  const x = el('input')
  x.type = 'number'
  x.value = value
  x.step = step
  if (min != null) x.min = min
  if (max != null) x.max = max
  return x
}
function line(panel, label, input) {
  const l = el('label')
  l.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px'
  l.append(el('span', label), input)
  panel.append(l)
  return input
}
function button(label, fn) {
  const b = el('button', label)
  b.type = 'button'
  b.onclick = fn
  return b
}
function pointer(v, e) {
  const r = v.el.getBoundingClientRect()
  return { x: e.clientX - r.x, y: e.clientY - r.y }
}
const stop = (e) => {
  e.preventDefault()
  e.stopImmediatePropagation()
}
export function closeGoldDetail(views) {
  sessions.get(views)?.close()
}
function session(h, title) {
  const { model, views } = h,
    doc = model.doc,
    panel = el('section'),
    closer = new AbortController()
  panel.className = 'traca-gold-detail'
  panel.setAttribute('aria-label', title)
  panel.style.cssText =
    'position:fixed;right:18px;bottom:76px;z-index:35;display:grid;gap:7px;width:245px;max-height:75vh;overflow:auto;background:var(--paper,#fbfbfa);color:var(--ink,#273b3a);border:1px solid var(--rule,#999);border-radius:6px;padding:12px;font:12px system-ui'
  const header = el('header')
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between'
  header.append(
    el('strong', title),
    button('Tanca', () => s.close()),
  )
  panel.append(header)
  document.body.append(panel)
  const overlays = views.views.map((v) => {
    const canvas = el('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4'
    v.el.append(canvas)
    return { v, canvas }
  })
  let observer, frame
  const s = {
    panel,
    active: true,
    signal: closer.signal,
    overlays,
    close() {
      if (!s.active) return
      s.active = false
      closer.abort()
      observer?.disconnect()
      cancelAnimationFrame(frame)
      panel.remove()
      for (const o of overlays) o.canvas.remove()
      if (sessions.get(views) === s) sessions.delete(views)
    },
    redraw() {
      if (!s.active) return
      if (model.doc !== doc) {
        s.close()
        return
      }
      for (const { v, canvas } of overlays) {
        const w = v.el.clientWidth,
          hg = v.el.clientHeight,
          dpr = window.devicePixelRatio || 1
        if (!w || !hg) continue
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hg * dpr)) {
          canvas.width = Math.round(w * dpr)
          canvas.height = Math.round(hg * dpr)
        }
        const ctx = canvas.getContext('2d')
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, hg)
        try {
          s.paint?.(v, ctx)
        } catch (e) {
          s.close()
          h.notice?.(e.message || String(e), true)
          return
        }
      }
    },
    run(fn) {
      try {
        return fn()
      } catch (e) {
        h.notice?.(e.message || String(e), true)
      }
    },
  }
  const schedule = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(s.redraw)
  }
  observer = new ResizeObserver(schedule)
  for (const { v } of overlays) {
    observer.observe(v.el)
    for (const ev of ['wheel', 'pointermove', 'pointerup'])
      v.el.addEventListener(ev, schedule, { signal: s.signal })
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        stop(e)
        s.close()
      }
    },
    { capture: true, signal: s.signal },
  )
  sessions.set(views, s)
  return s
}
function cageTool(h, ids, count) {
  let cage = new GoldCage(h.model, ids, count),
    held = null,
    index = 0
  const s = session(h, 'Gàbia G Gold · ' + cage.dims.join(' × ')),
    pick = el('select')
  for (let i = 0; i < cage.total; i++) {
    const d = cage.dims
    pick.add(
      new Option(
        [i % d[0], Math.floor(i / d[0]) % d[1], Math.floor(i / (d[0] * d[1]))].map((v) => v + 1).join(', '),
        i,
      ),
    )
  }
  line(s.panel, 'Punt de control', pick)
  pick.onchange = () => {
    index = Number(pick.value)
    s.redraw()
  }
  const moves = ['X', 'Y', 'Z'].map((n) => line(s.panel, 'Desplaçament ' + n, num(0)))
  const text = el(
    'p',
    'Arrossega un control en qualsevol vista o introdueix el desplaçament. Cada moviment es pot desfer.',
  )
  s.panel.append(
    button('Mou el control', () => s.run(() => move(moves.map((n) => n.valueAsNumber)))),
    text,
  )
  const update = () => {
    if (cage.revision !== h.model.revision || cage.doc !== h.model.doc)
      cage = new GoldCage(h.model, ids, count)
  }
  function move(delta) {
    update()
    if (cage.move(index, delta)) {
      if (cage.lastDeviation) {
        const { max, samples } = cage.lastDeviation
        text.textContent =
          'La NURBS conserva els pesos, nusos i graus. La diferència màxima en ' +
          samples +
          ' punts és de ' +
          Number(max.toPrecision(3)) +
          ' ' +
          h.model.units +
          '.'
      }
      h.changed?.(ids)
      s.redraw()
    }
  }
  const at = (i) => (held && i === index ? held.current : cage.handle(i))
  s.paint = (v, ctx) => {
    update()
    const pts = Array.from({ length: cage.total }, (_, i) => h.views.screen(v, at(i)))
    ctx.strokeStyle = '#278ca9'
    ctx.lineWidth = 1
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      if (a.z < -1 || a.z > 1) continue
      let stride = 1
      for (const n of cage.dims) {
        if (Math.floor(i / stride) % n < n - 1) {
          const b = pts[i + stride]
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
        stride *= n
      }
      ctx.beginPath()
      ctx.arc(a.x, a.y, i === index ? 5 : 3, 0, 2 * Math.PI)
      ctx.fillStyle = i === index ? '#e97522' : '#278ca9'
      ctx.fill()
    }
  }
  for (const { v } of s.overlays) {
    v.el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 || e.target.closest('button,input')) return
        s.run(() => {
          update()
          const p = pointer(v, e)
          let nearest = null,
            best = 10
          for (let i = 0; i < cage.total; i++) {
            const q = h.views.screen(v, cage.handle(i)),
              d = Math.hypot(q.x - p.x, q.y - p.y)
            if (q.z >= -1 && q.z <= 1 && d < best) {
              nearest = i
              best = d
            }
          }
          if (nearest == null) return
          stop(e)
          index = nearest
          pick.value = String(index)
          const original = cage.handle(index),
            base = brushViewPlane(h.views, v, original, 1)
          held = { pointer: e.pointerId, base, at: base.point(p), original, current: original }
          v.el.setPointerCapture?.(e.pointerId)
          s.redraw()
        })
      },
      { capture: true, signal: s.signal },
    )
    v.el.addEventListener(
      'pointermove',
      (e) => {
        if (held?.pointer !== e.pointerId) return
        stop(e)
        const q = held.base.point(pointer(v, e))
        if (q && held.at) {
          held.current = V.add(held.original, V.sub(q, held.at))
          s.redraw()
        }
      },
      { capture: true, signal: s.signal },
    )
    v.el.addEventListener(
      'pointerup',
      (e) => {
        if (held?.pointer !== e.pointerId) return
        stop(e)
        const prior = held
        held = null
        const q = prior.base.point(pointer(v, e))
        if (q && prior.at) s.run(() => move(V.sub(q, prior.at)))
        if (v.el.hasPointerCapture?.(e.pointerId)) v.el.releasePointerCapture(e.pointerId)
        s.redraw()
      },
      { capture: true, signal: s.signal },
    )
    for (const ev of ['pointercancel', 'lostpointercapture'])
      v.el.addEventListener(
        ev,
        (e) => {
          if (held?.pointer === e.pointerId) {
            held = null
            s.redraw()
          }
        },
        { capture: true, signal: s.signal },
      )
  }
  s.redraw()
  return s
}
async function gemTool(h, ids, prong) {
  const s = session(h, prong ? 'Grapes sobre malla' : 'Gemmes sobre malla')
  try {
    if (prong) await h.studio.ensureGoldAssets()
    const resource = await goldMeshResource(prong, h.readGoldGraph)
    if (!s.active) return
    if (ids.length !== 1) throw Error('Selecciona una única malla per col·locar-hi les joies.')
    const id = ids[0],
      contact = goldMeshContact(h.model, id),
      rev = h.model.revision
    const size = resource.sliders.SIZE,
      diameter = line(
        s.panel,
        'Diàmetre (' + h.model.units + ')',
        num(size.value, size.min, size.max, size.step),
      )
    const gap = prong ? null : line(s.panel, 'Separació de guia', num(0.15, 0, 1, 0.01)),
      height = prong ? null : line(s.panel, 'Alçada sobre la malla', num(0, -1, 1, 0.1))
    let profile, z, drop, rounding, type
    if (prong) {
      profile = el('select')
      profile.add(new Option('Grapa de G Gold R7', 'player'))
      profile.add(new Option('Grapa arrodonida de Traça', 'round'))
      profile.add(new Option('Cercle de la definició R7', 'guide'))
      line(s.panel, 'Sortida', profile)
      z = line(s.panel, 'Alçada sobre malla', num(resource.sliders.HEIGHT.value, 0.1, 1.1, 0.01))
      drop = line(s.panel, 'Enfonsament', num(resource.sliders.DROP.value, 0, 1, 0.1))
      rounding = line(s.panel, 'Alçada del cap', num(resource.sliders.FILLET.value, 0.01, 2, 0.01))
      const shape = resource.sliders.TYPE
      type = line(s.panel, 'Tipus de grapa R7', num(shape.value, shape.min, shape.max, shape.step))
      profile.onchange = () => {
        type.parentElement.style.display = profile.value === 'player' ? 'flex' : 'none'
        for (const e of [z, drop, rounding])
          e.parentElement.style.display = profile.value !== 'guide' ? 'flex' : 'none'
      }
    }
    const note = el(
      'p',
      prong
        ? 'Marca un punt per grapa i prem Crea. G Gold R7 calcula la forma amb els tres escombrats de la definició.'
        : 'Marca punts sobre la malla i prem Crea per afegir els cossos i els contorns a la capa Gem.',
    )
    const status = el('output', '0 punts'),
      contacts = []
    let hover
    const check = () => {
      if (h.model.revision !== rev) throw Error('La malla ha canviat. Torna a obrir l’eina.')
    }
    function create() {
      check()
      const settings = {
        type: type?.valueAsNumber,
        size: diameter.valueAsNumber,
        depth: height?.valueAsNumber ?? 0,
        prongOutput: profile?.value,
        height: z?.valueAsNumber,
        drop: drop?.valueAsNumber,
        rounding: rounding?.valueAsNumber,
      }
      const out = profile?.value === 'player'
        ? bakeGoldPlayerProngs(h.model, resource, id, contacts, settings, h.studio.goldFiles())
        : bakeGoldMeshItems(h.model, resource, contacts, settings)
      s.close()
      h.changed?.(out)
    }
    s.panel.append(
      note,
      status,
      button(prong ? 'Crea les grapes o guies' : 'Crea les gemmes', () => s.run(create)),
      button('Retira l’últim punt', () => {
        contacts.pop()
        status.textContent = contacts.length === 1 ? '1 punt' : contacts.length + ' punts'
        s.redraw()
      }),
    )
    const circle = (v, ctx, c, r, col) => {
      const axes = tangentAxes(c.normal)
      ctx.beginPath()
      for (let i = 0; i <= 48; i++) {
        const a = (i * 2 * Math.PI) / 48,
          world = V.add(c.point, V.add(V.mul(axes.x, r * Math.cos(a)), V.mul(axes.y, r * Math.sin(a)))),
          p = h.views.screen(v, world)
        if (!i) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      ctx.strokeStyle = col
      ctx.stroke()
    }
    s.paint = (v, ctx) => {
      const size = diameter.valueAsNumber
      if (!Number.isFinite(size)) return
      const r =
        goldMeshSize(Math.min(resource.sliders.SIZE.max, Math.max(resource.sliders.SIZE.min, size)), prong) /
        2
      for (const c of hover ? [...contacts, hover] : contacts) {
        circle(v, ctx, c, r, '#ee634e')
        if (gap?.valueAsNumber > 0) circle(v, ctx, c, r + gap.valueAsNumber, '#b864b7')
      }
    }
    for (const input of [diameter, gap, height].filter(Boolean)) input.oninput = s.redraw
    for (const { v } of s.overlays) {
      const hit = (e) => {
        const p = surfaceHit(h.views, v, pointer(v, e), (o) => o === id)
        return p ? contact(p.point) : null
      }
      v.el.addEventListener(
        'pointermove',
        (e) => {
          if (e.buttons) return
          s.run(() => {
            hover = hit(e)
            s.redraw()
          })
        },
        { signal: s.signal },
      )
      v.el.addEventListener(
        'pointerleave',
        () => {
          hover = null
          s.redraw()
        },
        { signal: s.signal },
      )
      v.el.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button !== 0 || e.target.closest('button,input')) return
          stop(e)
          s.run(() => {
            check()
            const c = hit(e)
            if (!c) throw Error('Clica sobre la malla seleccionada.')
            contacts.push(c)
            status.textContent = contacts.length === 1 ? '1 punt' : contacts.length + ' punts'
            s.redraw()
          })
        },
        { capture: true, signal: s.signal },
      )
    }
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' && !e.target.closest('input')) {
          stop(e)
          s.run(create)
        }
      },
      { capture: true, signal: s.signal },
    )
  } catch (e) {
    s.close()
    h.notice?.(e.message || String(e), true)
  }
}
function edgeTool(h, ids) {
  const val = h.model.withObject(ids[0], (_g, a, t) => goldEdgeSettings(a, t)) || {
    on: true,
    radius: 0.1,
    chamfer: false,
    faceted: false,
    threshold: 5,
    force: false,
  }
  const form = el('form')
  form.className = 'formrow'
  const check = (title, value) => {
    const input = el('input')
    input.type = 'checkbox'
    input.checked = !!value
    return line(form, title, input)
  }
  const on = check('Activa el modificador', val.on),
    radius = line(form, 'Radi (' + h.model.units + ')', num(val.radius, 0.000001)),
    angle = line(form, 'Llindar angular (°)', num(val.threshold, 0, 180))
  const chamfer = check('Xamfrà pla', val.chamfer),
    faceted = check('Ombrejat facetat', val.faceted),
    force = check('Força el suavitzat', val.force)
  form.append(
    el(
      'p',
      'La previsualització local admet caixes rectangulars. El 3DM desa els paràmetres de vores també en altres superfícies i malles.',
    ),
    el('button', 'Aplica'),
  )
  const d = h.dialog('Suavitza les vores', form)
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      const result = setGoldEdges(h.model, ids, {
        on: on.checked,
        radius: radius.valueAsNumber,
        chamfer: chamfer.checked,
        faceted: faceted.checked,
        threshold: angle.valueAsNumber,
        force: force.checked,
      })
      d.close()
      h.changed?.(result)
      const shown = result.filter((id) =>
        h.model.withObject(id, (g, a, t) => Boolean(goldEdgeDisplay(h.model, g, a, t))),
      ).length
      h.notice?.(
        'S’ha desat el modificador en ' +
          result.length +
          (result.length === 1 ? ' objecte' : ' objectes') +
          ' i se’n mostren ' +
          shown +
          ' amb les vores modificades.',
      )
    } catch (err) {
      h.notice?.(err.message || String(err), true)
    }
  }
}
export function openGoldDetail(action, h) {
  if (!goldDetailActions.includes(action)) return false
  closeGoldDetail(h.views)
  const cage = action === 'GoldCage2' || action === 'GoldCage4',
    edge = action === 'GoldEdgeSoftening'
  const kinds = cage
    ? ['Mesh', 'Point', 'Curve', 'Surface', 'Brep']
    : edge
      ? ['Brep', 'Surface', 'Mesh', 'Extrusion']
      : ['Mesh']
  const entries = h.model
    .entries()
    .filter(
      (o) => !o.locked && o.visible && kinds.includes(o.kind) && (!cage || goldCageGeometry(h.model, o.id)),
    )
  const wanted = Array.from((typeof h.ids === 'function' ? h.ids() : h.ids) || []),
    ids = wanted.filter((id) => entries.some((o) => o.id === id))
  const run = (sel) =>
    cage
      ? cageTool(h, sel, action === 'GoldCage2' ? 2 : 4)
      : edge
        ? edgeTool(h, sel)
        : gemTool(h, sel, action === 'GoldMeshProngGuides')
  if (ids.length) run(ids)
  else {
    if (!entries.length) throw Error('El document no conté cap objecte editable del tipus necessari.')
    const form = el('form')
    form.className = 'formrow'
    const sel = el('select')
    sel.required = true
    sel.multiple = cage || edge
    sel.size = Math.min(8, entries.length)
    for (const e of entries) sel.add(new Option(e.name || e.kind, e.id))
    sel.selectedIndex = 0
    form.append(sel, el('button', 'Continua'))
    const d = h.dialog('Tria la geometria', form)
    form.onsubmit = (e) => {
      e.preventDefault()
      const selected = [...sel.selectedOptions].map((x) => x.value)
      d.close()
      try {
        run(selected)
      } catch (err) {
        h.notice?.(err.message, true)
      }
    }
  }
  return true
}
