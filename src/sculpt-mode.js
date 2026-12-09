import { getKernel } from './interop-3dm9.js'
import { SculptStroke, sculptBrushes, dragStyles, storedMaskPoints, duplicateSculptTarget, finishSculptMasks } from './sculpt-stroke.js'
import { sculptPressure, penSamples } from './sculpt-pen.js'
import { applySculptMask } from './sculpt-mask-extract.js'
import { maskedTransform, showMaskGumball } from './sculpt-mask-gumball.js'
import { sculptStyles } from './sculpt-styles.js'
import { contactDragStyle } from './sculpt-drag-remesh.js'
import {
  surfaceHit,
  brushViewPlane,
  radiusAtScreenDepth,
  mirrorFromThreePoints,
  circleAtPointer,
  showSculptPreview,
  sculptDisplayDefaults,
  sculptReference,
  makeBrushCursor,
  makeMaskDisplay,
} from './sculpt-viewport.js'
import {
  guideKinds,
  guideContact,
  guideCircle,
  placeSurfaceGuide,
  deleteSurfaceGuide,
} from './jewelry-surface-guides.js'

const skin = `
.traca-sculpt-panel {position:fixed;right:18px;bottom:78px;z-index:35;background:var(--paper,#f9faf7);color:var(--ink,#232929);border:1px solid var(--rule,#bcc1bb);border-radius:6px;box-shadow:0 5px 30px #16201e38;width:232px;max-width:calc(100vw - 36px);padding:12px;display:grid;grid-template-columns:minmax(0,1fr);gap:9px;font:12px/1.4 system-ui}
.traca-sculpt-panel header,.traca-sculpt-actions,.traca-sculpt-panel label {display:flex;gap:8px;align-items:center;justify-content:space-between}
.traca-sculpt-panel header {font-weight:650;font-size:14px}
.traca-sculpt-panel label {flex-wrap:nowrap}
.traca-sculpt-panel {max-height:calc(100dvh - 105px);overflow:auto}
.traca-sculpt-panel label span {white-space:nowrap}
.traca-sculpt-panel input[type=number],.traca-sculpt-panel select {width:110px;min-width:50px}
.traca-sculpt-panel input[type=range] {width:85px}
.traca-sculpt-panel button,.traca-sculpt-panel input,.traca-sculpt-panel select{font:inherit;color:inherit;border-radius:3px}
.traca-sculpt-panel button {background:transparent;border:1px solid var(--rule,#a3aaa6);padding:3px 8px}
.traca-sculpt-panel p {margin:0;font-size:11px;color:var(--muted,#50605b)}
.traca-mask-dots {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}
.traca-brush-cursor {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden}
`
const element = (tag, text) => {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  return e
}
const options = (select, items) => {
  for (const [value, label] of Object.entries(items)) {
    const o = element('option', label)
    o.value = value
    select.append(o)
  }
}
function makePanel(cmd, model, startRadius, actions) {
  const guide = guideKinds[cmd],
    panel = element('section')
  panel.className = 'traca-sculpt-panel'
  panel.setAttribute('aria-label', guide?.label || 'Escultura amb pinzell')
  const title = element('header'),
    close = element('button', 'Tanca')
  close.type = 'button'
  close.onclick = actions.close
  title.append(element('span', guide?.label || 'Escultura amb pinzell'), close)
  panel.append(title)
  function field(label, input) {
    const e = element('label')
    e.append(element('span', label), input)
    panel.append(e)
    return e
  }
  const mode = element('select')
  options(mode, guide ? { add: 'Col·loca', move: 'Mou', delete: 'Esborra' } : sculptBrushes)
  const modeRow = field(guide ? 'Acció' : 'Pinzell', mode)
  const style = !guide && element('select')
  const styleRow = style && field('Estil', style)
  const remember = new Map()
  const savedDragStyle = localStorage.getItem('traca.sculpt.dragStyle')
  if (Object.hasOwn(dragStyles, savedDragStyle)) remember.set('Drag', savedDragStyle)
  function setStyles() {
    if (!style) return
    style.replaceChildren()
    const styles = mode.value === 'Drag' ? dragStyles : sculptStyles[mode.value]
    if (styles) {
      options(style, styles)
      if (remember.has(mode.value)) style.value = remember.get(mode.value)
      modeRow.after(styleRow)
    } else styleRow.remove()
  }
  setStyles()
  const size = element('input')
  size.type = 'number'
  size.step = 'any'
  size.min = '0.000001'
  size.value = String(guide?.diameter ?? startRadius)
  const radiusRow=field((guide ? 'Diàmetre' : 'Radi') + ' (' + model.units + ')', size)
  let spacing, strength, invert, invertRow, mirror, radiusMode, pressureControl
  if (cmd === 'SurfaceGemGuide') {
    spacing = element('input')
    spacing.type = 'number'
    spacing.min = '0'
    spacing.step = 'any'
    spacing.value = String(guide.spacing)
    field('Separació (' + model.units + ')', spacing)
  }
  if (!guide) {
    radiusMode=element('select')
    options(radiusMode,{model:'Unitats del model',screen:'Píxels de pantalla'})
    field('Mida del pinzell',radiusMode)
    const sizes={model:startRadius,screen:45}
    let units='model'
    radiusMode.onchange=()=>{
      if (size.valueAsNumber>0) sizes[units]=size.valueAsNumber
      units=radiusMode.value
      size.value=String(sizes[units])
      radiusRow.firstChild.textContent='Radi ('+(units==='model'?model.units:'px')+')'
      actions.mode()
    }
    mirror = element('select')
    options(mirror, { none: 'Cap', x: 'Pla X = 0', y: 'Pla Y = 0', z: 'Pla Z = 0', cplane: 'Pla de treball actiu', custom:'Tres punts…' })
    field('Simetria', mirror)
    mirror.onchange = () => {actions.mode(); actions.mirror(mirror.value)}
    const strengthRow = element('span')
    strength = element('input')
    strength.type = 'range'
    strength.min = '0.01'
    strength.max = '1'
    strength.step = '.01'
    strength.value = '.35'
    const number = element('output', '35 %')
    strength.oninput = () => {
      number.textContent = Math.round(100 * Number(strength.value)) + ' %'
    }
    strengthRow.append(strength, number)
    field('Intensitat', strengthRow)
    invert = element('input')
    invert.type = 'checkbox'
    invertRow = field('Inverteix el pinzell', invert)
  }
  const hint = element('p')
  const describe = () => {
    if (invert) invert.disabled = mode.value === 'Remesh'
    if (invertRow) invertRow.style.display = mode.value === 'Drag' ? 'none' : ''
    const styleHelp = {
      elastic: 'Relaxa la zona amb molles i ancoratges. Les vores i els vèrtexs protegits queden fixos.',
      tangent: 'Redistribueix els vèrtexs sobre el pla tangent local i conserva les longituds amb molles.',
      soapFilm: 'Redueix l’àrea dels triangles sota el pinzell. Les vores de la zona i la màscara limiten el moviment.',
      onPlane: 'Porta els vèrtexs cap al pla de contacte amb molles que subjecten el contorn.',
      local: 'Suavitza cap a la mitjana dels vèrtexs veïns. Opció inclou els vèrtexs de la vora.',
      target: 'La mida objectiu de les arestes és un quart del radi per la intensitat. Només es remalla l’interior del contacte.',
      adaptive:
        'Equilibra les arestes del veïnat, corregeix les diagonals i relaxa els vèrtexs al pla tangent.',
      facets:
        'Equilibra la mida de les arestes i les diagonals. Els vèrtexs que es conserven mantenen la posició.',
      cone: 'Arrossega amunt o avall per estirar un con al llarg de la normal del contacte.',
      curvature:
        'Arrossega amunt o avall. El sentit del desplaçament prové de la curvatura mitjana del contacte.',
      directional: 'Arrossega seguint el moviment del cursor. La malla s’ajusta al llarg del traç.',
      contactRemesh: 'Remalla cada contacte i desplaça la superfície en la direcció que la separa del punter. Opció alterna les normals.',
      contactInflate: 'Remalla cada contacte i infla el veïnat seguint les normals dels vèrtexs. Opció alterna la direcció de contacte.',
      normal: 'Infla el pedaç seguint les normals dels vèrtexs. Opció alterna la direcció durant el traç.',
      mean: 'Aplana cap al pla mitjà local. Mantén Opció per fixar-lo durant el gest.',
      fixed: 'El primer contacte fixa el pla del traç.',
      project: 'Projecta els vèrtexs sobre el pla mitjà de la superfície. Els vèrtexs amb màscara completa queden al seu lloc.',
      projectFixed: 'Projecta els vèrtexs sobre el pla de cada contacte amb la normal del primer punt.',
      surfaceAxis: 'Arrossega els vèrtexs dins del cilindre orientat segons la normal del primer contacte.',
      uniform: 'Arrossega des del contacte. A una distància igual al radi, la mida torna a l’original.',
      normalAxis: 'Arrossega a un costat o l’altre del contacte per estirar la zona sobre la seva normal.',
    }
    if (!guide)
      hint.textContent =
        styleHelp[style.value] ||
        (mode.value === 'Remesh'
          ? 'Refina les cares sota el cursor segons el radi i la intensitat. Conserva la superfície i les zones amb màscara.'
          : mode.value === 'MoveInfinite'
            ? 'Arrossega al pla de la vista. Es mouen els vèrtexs de totes les profunditats dins del cercle inicial.'
            : mode.value === 'Drag'
              ? 'Arrossega la zona connectada de la superfície que recorre el cursor. Opció inverteix el gest.'
              : mode.value === 'Masking'
                ? 'Els punts violetes són els vèrtexs protegits. Opció esborra la màscara.'
                : 'Arrossega sobre la malla. Maj suavitza, Ctrl inicia una màscara i Opció inverteix. Esc cancel·la.')
    else
      hint.textContent =
        mode.value === 'move'
          ? 'Selecciona un cercle i després la nova posició sobre la superfície.'
          : mode.value === 'delete'
            ? 'Fes clic al contorn del cercle que vulguis esborrar.'
            : 'Fes clic sobre la superfície per afegir-hi cercles tangents. Retorn acaba.'
  }
  describe()
  if (style)
    style.onchange = () => {
      remember.set(mode.value, style.value)
      if (mode.value === 'Drag') localStorage.setItem('traca.sculpt.dragStyle', style.value)
      actions.mode()
      describe()
    }
  mode.onchange = () => {
    actions.mode()
    setStyles()
    describe()
  }
  panel.append(hint)
  const footer = element('div')
  footer.className = 'traca-sculpt-actions'
  footer.setAttribute('role', 'group')
  footer.setAttribute('aria-label', 'Historial del traç')
  for (const [label, redo] of [
    ['Desfés', false],
    ['Refés', true],
  ]) {
    const b = element('button', label)
    b.type = 'button'
    b.onclick = () => actions.history(redo)
    footer.append(b)
  }
  panel.append(footer)
  let fixMask
  if (!guide) {
    for (const variants of [
      [['clear', 'Neteja la màscara'], ['invert', 'Inverteix la màscara']],
      [['blur', 'Difumina la màscara'], ['sharpen', 'Accentua la màscara']],
    ]) {
      const row = element('div')
      row.className = 'traca-sculpt-actions'
      for (const [operation, label] of variants) {
        const button = element('button', label)
        button.type = 'button'
        button.onclick = () => actions.mask(operation)
        row.append(button)
      }
      panel.append(row)
    }
    const extraction = element('details')
    extraction.append(element('summary', 'Extreu la màscara'))
    const distanceLabel = element('label', 'Distància normal ')
    const distance = element('input')
    distance.type = 'number'
    distance.step = 'any'
    distance.value = '1'
    distanceLabel.append(distance)
    const offset = element('button', 'Desplaça la zona emmascarada')
    offset.type = 'button'
    offset.onclick = () => actions.maskGeometry('offset', distance.valueAsNumber)
    const extract = element('button', 'Extreu les cares emmascarades')
    extract.type = 'button'
    extract.onclick = () => actions.maskGeometry('extract')
    const transform = element('select')
    options(transform,{translate:'Mou', rotate:'Gira', scale:'Escala'})
    transform.setAttribute('aria-label', 'Transformació de la màscara')
    const gizmo = element('button','Activa el manipulador')
    gizmo.type='button'
    gizmo.onclick=()=>actions.maskGumball(transform.value)
    extraction.append(distanceLabel, offset, extract, transform, gizmo)
    panel.append(extraction)
    const pen = element('details')
    pen.append(element('summary','Entrada de llapis'))
    const pressureLabel=element('label','Modula la intensitat amb la pressió')
    pressureControl=element('input')
    pressureControl.type='checkbox'
    pressureLabel.append(pressureControl)
    pen.append(pressureLabel)
    panel.append(pen)
    fixMask = element('input')
    fixMask.type = 'checkbox'
    fixMask.disabled = true
    fixMask.onchange = actions.pin
    field('Fixa la màscara en acabar', fixMask)
    const duplicate = element('button', 'Duplica l’objecte')
    duplicate.type = 'button'
    duplicate.onclick = actions.duplicate
    panel.append(duplicate)
    const display = { ...sculptDisplayDefaults }, details = element('details')
    details.append(element('summary', 'Visualització'))
    for (const [key, label, maximum] of [
      ['wire', 'Filferro'], ['points', 'Només punts'], ['brightness', 'Brillantor', 300],
      ['transparency', 'Transparència', 100],
    ]) {
      const row = element('label'), input = element('input')
      input.dataset.sculptDisplay = key
      input.type = maximum ? 'range' : 'checkbox'
      if (maximum) {
        input.min = '0'; input.max = String(maximum); input.step = '1'
        input.value = String(display[key] * 100)
      } else input.checked = display[key]
      input.onchange = input.oninput = () => {
        const next = maximum ? input.valueAsNumber / 100 : input.checked
        if (display[key] === next) return
        display[key] = next
        actions.display(display)
      }
      row.append(element('span', label), input)
      details.append(row)
    }
    details.ontoggle = () => { if (details.open) actions.display(display) }
    panel.append(details)
  }
  return {
    panel,
    hint,
    mode,
    fixMask,
    read() {
      const r = size.valueAsNumber,
        s = spacing?.valueAsNumber ?? 0
      if (!(r > 0 && Number.isFinite(r) && s >= 0 && Number.isFinite(s)))
        throw Error('Revisa el radi, el diàmetre o la separació.')
      return {
        brush: mode.value,
        penPressure: Boolean(pressureControl?.checked),
        style: style?.value || undefined,
        styleChosen: remember.has(mode.value),
        mirror: mirror?.value || 'none',
        screenRadius: radiusMode?.value === 'screen' ? r : null,
        radius: r,
        diameter: r,
        spacing: s,
        strength: Number(strength?.value || 0.35),
        invert: mode.value !== 'Drag' && !!invert?.checked,
      }
    },
  }
}

export function createSculptMode({ model, views, selection, select, changed, notice, container }) {
  let session = null,
    stroke = null,
    preview = null,
    pointer = null,
    view = null,
    moving = null,
    lastPosition = null
  const current = () => Array.from(selection?.() || [])
  const note = (message, error = false) => notice?.(message, error)
  function clearIdle() {
    session?.idle?.close()
    if (session) session.idle = null
  }
  function makePreview(s) {
    if (!session.references.has(s.id)) session.references.set(s.id, sculptReference(s))
    return showSculptPreview(views, s, session.display, session.references.get(s.id))
  }
  function idleDisplay(id, force = false) {
    if (!session?.customDisplay || session.guide || stroke) return
    const it = views.items.get(id)
    if (!force && session.idle && session.idleItem === it) return
    clearIdle()
    if (!it || it.info.locked || !['Mesh','SubD'].includes(it.info.kind) || (it.info.kind === 'SubD' && !model.subdKernel)) return
    session.idleItem = it
    session.idle = makePreview(new SculptStroke(model, id))
  }
  function showStoredMask(id, force = false) {
    if (!session?.mask || (!force && session.maskId === id)) return
    session.maskId = id
    if (session.panel.fixMask) {
      const mesh = views.items.get(id)?.info.kind === 'Mesh'
      session.panel.fixMask.disabled = !mesh
      session.panel.fixMask.title = mesh
        ? 'Conserva el pes de la màscara al canal alfa dels colors de vèrtex del 3DM.'
        : 'Els SubD conserven la màscara de control. Els colors de vèrtex requereixen una malla.'
    }
    session.mask.show(id && views.items.has(id) ? storedMaskPoints(model, id) : [])
    idleDisplay(id, force)
  }
  function updateMask() {
    if (stroke?.options.brush === 'Masking' || stroke?.data.mask.some((v) => v > 0))
      session.mask.show(stroke.maskedPoints())
  }
  function undo(redo = false) {
    if (!session) return false
    cancelStroke()
    if (!model.undo(redo)) return false
    moving = null
    let restored = current()
    if (session.copyId) {
      const available = new Set(model.entries().map(object => object.id))
      let target = session.copyId
      while (!available.has(target) && session.copies.has(target)) target = session.copies.get(target)
      restored = available.has(target) ? [target] : session.selected.filter(id => available.has(id))
      session.allowed = new Set(restored)
      session.maskId = restored[0] || null
    }
    changed?.(restored)
    showStoredMask(session.maskId, true)
    note(redo ? 'Canvi refet.' : 'Canvi desfet.')
    return true
  }
  function releasePointer() {
    const id = pointer,
      v = view
    pointer = null
    view = null
    lastPosition = null
    if (id != null && v?.el.hasPointerCapture?.(id)) v.el.releasePointerCapture(id)
  }
  function cancelStroke() {
    const had = !!(stroke || session?.maskGumball)
    session?.maskGumball?.close()
    if (session) session.maskGumball=null
    clearIdle()
    releasePointer()
    stroke = null
    if (preview) {
      preview.close()
      preview = null
    }
    if (had) showStoredMask(session?.maskId, true)
    return had
  }
  function close(restore = true) {
    if (!session) return
    cancelStroke()
    clearIdle()
    const old = session
    if (restore && old.maskTargets.size) {
      try {
        if (finishSculptMasks(model, old.maskTargets, old.panel.fixMask?.checked)) changed?.(current())
      } catch (error) {
        note(error.message || String(error), true)
        return
      }
    }
    session = null
    moving = null
    old.listeners.abort()
    old.mask?.close()
    for (const c of old.cursors.values()) c.remove()
    old.panel.panel.remove()
    old.style.remove()
    if (restore) select?.((old.copyId ? [...old.allowed] : old.selected).filter(id => views.items.has(id)))
  }
  function report(fn) {
    try {
      return fn()
    } catch (e) {
      cancelStroke()
      note(e.message || String(e), true)
    }
  }
  function isTarget(id, info) {
    if (session.guide && session.surface) return id === session.surface
    if (session.allowed.size && !session.allowed.has(id)) return false
    return session.guide ? ['Brep', 'Surface', 'Extrusion', 'Mesh'].includes(info.kind) : ['Mesh','SubD'].includes(info.kind)
  }
  function location(v, e) {
    const box = v.el.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  function contact(v, e) {
    return surfaceHit(views, v, location(v, e), isTarget)
  }
  function cursor(v, hit, settings) {
    const guide = session.guide
    let target = hit
    if (guide && hit)
      try {
        target = guideContact(model, hit)
      } catch {
        target = null
      }
    const r = guide ? (moving ? moving.radius : settings.diameter / 2) :
      settings.screenRadius && hit ? radiusAtScreenDepth(views,v,hit.point,settings.screenRadius) : settings.radius
    session.cursors.get(v).paint(views, target, r, guide ? settings.spacing : 0)
  }
  function place(v, e, settings) {
    if (settings.brush === 'delete' || (settings.brush === 'move' && !moving)) {
      const id = circleAtPointer(model, views, v, location(v, e))
      if (!id) return note('Selecciona el contorn d’un cercle.')
      if (settings.brush === 'delete') {
        deleteSurfaceGuide(model, id)
        changed?.(current().filter((i) => i !== id))
        return
      }
      moving = guideCircle(model, id)
      session.panel.hint.textContent = 'Fes clic sobre la superfície per moure el cercle.'
      return
    }
    const hit = contact(v, e)
    if (!hit) return note('Fes clic sobre la superfície de suport.')
    const id = placeSurfaceGuide(model, session.cmd, hit, {
      diameter: settings.diameter,
      moveId: moving?.id,
      groupName: session.group,
    })
    session.surface = hit.id
    moving = null
    session.panel.hint.textContent =
      settings.brush === 'move'
        ? 'Selecciona el cercle següent que vulguis moure.'
        : 'Fes clic per col·locar-hi una altra guia.'
    changed?.(session.selected.length ? session.selected : [id])
  }
  function updatePreview() {
    if (preview.topologyVersion !== (stroke.remesher?.version ?? 0)) {
      preview.close()
      preview = makePreview(stroke)
    } else preview.update()
  }
  function sampleAt(v, e) {
    let hit = contact(v, e)
    const settings = session.panel.read()
    if (stroke?.planeGrab) {
      const p = stroke.planeGrab.strokePoint(location(v, e))
      hit = { id: stroke.id, ...p, normal: stroke.planeGrab.direction }
    }
    cursor(v, hit, settings)
    if (!stroke) {
      if (hit && !session.guide) showStoredMask(hit.id)
      return
    }
    const pressure = sculptPressure(e, settings.penPressure)
    if (!pressure || (lastPosition?.[0] === e.clientX && lastPosition?.[1] === e.clientY && lastPosition[2] === pressure)) return
    lastPosition = [e.clientX, e.clientY, pressure]
    if (!hit || hit.id !== stroke.id) {
      stroke.breakPath()
      return
    }
    if (settings.screenRadius && !stroke.planeGrab)
      stroke.options.radius=radiusAtScreenDepth(views,v,hit.point,settings.screenRadius)
    stroke.sample(hit, pressure, e.altKey, e.shiftKey)
    updatePreview()
    updateMask()
  }
  function endStroke() {
    if (!stroke) return
    const s = stroke
    releasePointer()
    stroke = null
    if (preview) {
      preview.close()
      preview = null
    }
    if(s.refineFaces?.size) {
      const opened=session,channel=globalThis.webkit?.messageHandlers?.geometryKernel
      opened.refining=true
      s.commitSubdivision(channel&&((msg)=>channel.postMessage(msg)),()=>session===opened)
        .then(done=>{if(done){changed?.(current());showStoredMask(s.id,true)}})
        .catch(e=>note(e.message,true)).finally(()=>{opened.refining=false})
      return
    }
    if (s.commit()) {
      session.maskTargets.add(s.id)
      changed?.(current())
    }
    else if (s.options.brush === 'Remesh')
      note('Les arestes sota el pinzell ja compleixen la mida indicada o queden protegides per la màscara.')
    showStoredMask(s.id, true)
  }
  function bind(v, signal) {
    const on = (event, fn) => v.el.addEventListener(event, fn, { capture: true, signal })
    const stop = (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const controls = (e) => Boolean(e.target?.closest?.('button,input,select,textarea,.traca-sculpt-panel,.traca-sculpt-transform'))
    on('wheel', () => session?.mask?.redraw())
    on('pointerdown', (e) => {
      if (
        pointer !== null || session?.refining || session?.maskGumball ||
        controls(e) ||
        e.button !== 0 ||
        (e.ctrlKey && session.guide) ||
        (e.pointerType === 'touch' && e.isPrimary === false)
      )
        return
      stop(e)
      report(() => {
        views.setActive(v.name)
        const settings = session.panel.read()
        if (session.guide) {
          place(v, e, settings)
          return
        }
        if (settings.mirror==='custom' && !session.mirrorPlane) {
          const point=surfaceHit(views,v,location(v,e))?.point ?? views.world(v,location(v,e)).toArray()
          const picks=session.mirrorPicks
          if (picks.length===2) {
            session.mirrorPlane=mirrorFromThreePoints([...picks,point])
            note('Pla de simetria definit. Ja pots esculpir.')
          } else {
            picks.push(point)
            note(picks.length===1 ? 'Tria el segon punt del mirall.' : 'Tria el tercer punt del mirall.')
          }
          return
        }
        if (e.ctrlKey) {
          settings.brush = 'Masking'
          settings.style = undefined
        }
        const hit = contact(v, e)
        if (!hit) {
          note('Fes clic sobre una malla o un SubD editable de la selecció.')
          return
        }
        if (!session.selected.length) select?.([hit.id])
        showStoredMask(hit.id)
        if (settings.brush === 'Remesh' && !model.subdKernel && session.kernelError)
          throw Error(session.kernelError)
        if (settings.brush === 'Drag' && !settings.styleChosen && contactDragStyle(settings.style) &&
            views.items.get(hit.id)?.info.kind === 'SubD') {
          settings.style = 'directional'
          session.panel.hint.textContent = 'La gàbia SubD es mou en la direcció del traç.'
        }
        if(settings.brush==='Remesh'&&views.items.get(hit.id)?.info.kind==='SubD'){
          settings.style='refine'
          const style=session.panel.panel.querySelectorAll('select')[1]
          if(style){style.value='refine';style.dispatchEvent(new Event('change'))}
          session.panel.hint.textContent='Les cares ressaltades es subdividiran quan deixis anar el pinzell.'
        }
        if(settings.mirror==='cplane') settings.mirrorPlane=views.axes(v.name)
        if(settings.mirror==='custom') settings.mirrorPlane=session.mirrorPlane
        if(settings.screenRadius) settings.radius=radiusAtScreenDepth(views,v,hit.point,settings.screenRadius)
        clearIdle()
        stroke = new SculptStroke(model, hit.id, settings)
        if ((settings.brush === 'Drag' && contactDragStyle(settings.style)) ||
            ['Twist', 'Scale', 'MoveInfinite'].includes(settings.brush) || (settings.brush === 'Move' && settings.style === 'cone')) {
          stroke.planeGrab = brushViewPlane(views, v, hit.point, settings.radius)
          hit.viewDirection = stroke.planeGrab.strokePoint(location(v, e)).viewDirection
          hit.screenUp = stroke.planeGrab.up
        }
        preview = makePreview(stroke)
        pointer = e.pointerId
        view = v
        lastPosition = [e.clientX, e.clientY, sculptPressure(e, settings.penPressure)]
        v.el.setPointerCapture?.(pointer)
        stroke.sample(hit, sculptPressure(e, settings.penPressure), e.altKey, e.shiftKey)
        updatePreview()
        updateMask()
        cursor(v, hit, settings)
      })
    })
    on('pointermove', (e) => {
      if (views.drag || e.buttons & (2 | 4)) session.mask?.redraw()
      if (controls(e) || e.buttons & (2 | 4) || views.drag || (e.ctrlKey && !stroke)) return
      if (pointer !== null && pointer !== e.pointerId) return
      if (stroke) stop(e)
      report(() => {
        if (!session.guide || !['delete', 'move'].includes(session.panel.mode.value) || moving) {
          for (const sample of stroke ? penSamples(e) : [e]) sampleAt(v, sample)
        }
        else session.cursors.get(v).paint(views, null)
      })
    })
    on('pointerup', (e) => {
      if (pointer !== e.pointerId || !stroke) return
      stop(e)
      report(() => {
        sampleAt(v, e)
        endStroke()
      })
    })
    on('pointercancel', (e) => {
      if (pointer === e.pointerId) {
        stop(e)
        cancelStroke()
      }
    })
    on('lostpointercapture', (e) => {
      if (pointer === e.pointerId) cancelStroke()
    })
    on('pointerleave', () => {
      session?.cursors.get(v)?.paint(views, null)
    })
  }
  function open(cmd = 'SculptBrush') {
    if (!guideKinds[cmd] && cmd !== 'SculptBrush') throw Error('Mode de joieria desconegut.')
    close()
    if (session) return
    const selected = current(),
      guide = guideKinds[cmd]
    const admissible = selected.filter((id) => {
      const info = views.items.get(id)?.info
      return (
        info &&
        !info.locked &&
        (guide ? ['Brep', 'Surface', 'Extrusion', 'Mesh'].includes(info.kind) : ['Mesh','SubD'].includes(info.kind))
      )
    })
    const it = admissible.length ? views.items.get(admissible[0]) : null,
      b = it?.bounds
    const span = b && !b.isEmpty() ? Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) : 10
    const radius = Number(Math.max(1e-5, span * 0.15).toPrecision(3))
    const style = element('style')
    style.textContent = skin
    document.head.append(style)
    const panel = makePanel(cmd, model, radius, {
        close,
        display: settings => report(() => {
          if (!session) return
          session.display = { ...settings }
          session.customDisplay = true
          if (preview) preview.configure(settings)
          else if (session.idle) session.idle.configure(settings)
          else idleDisplay(session.maskId || current()[0])
        }),
        mask: operation => report(()=>{
          const ids=current().filter(id=>['SubD','Mesh'].includes(views.items.get(id)?.info.kind))
          const id=session.maskId||ids[0]
          if(!id)throw Error('Selecciona la malla o el SubD que vols emmascarar.')
          cancelStroke()
          const dab=new SculptStroke(model,id,{brush:'Masking'})
          if(dab.changeMask(operation)){dab.commit();session.maskTargets.add(id);changed?.(current());showStoredMask(id,true)}
        }),
        maskGeometry: (operation, distance) => report(() => {
          const id = session.maskId || current().find(i => views.items.get(i)?.info.kind === 'Mesh')
          if (!id) throw Error('Selecciona una malla amb una màscara.')
          cancelStroke()
          const result = applySculptMask(model, id, operation, distance)
          if (result) {
            changed?.(current())
            showStoredMask(id, true)
            if (operation === 'extract') note('S’ha creat una malla amb les cares emmascarades.')
          }
        }),
        maskGumball: mode => report(()=>{
          const id=session.maskId || current().find(i=>views.items.get(i)?.info.kind==='Mesh')
          if (!id) throw Error('Selecciona una malla amb una màscara.')
          cancelStroke()
          clearIdle()
          const edit=maskedTransform(model,id), v=views.views.find(item=>item.name===views.active)
          const opened=session
          session.maskGumball=showMaskGumball(edit,views,v,mode,makePreview(edit.stroke),(done,error)=>{
            if (session!==opened) return
            opened.maskGumball=null
            if (done) changed?.(current())
            showStoredMask(id,true)
            if (error) note(error.message,true)
          })
          note('Arrossega un eix del manipulador. Esc cancel·la el gest.')
        }),
        pin: () => {
          if (session.maskId) session.maskTargets.add(session.maskId)
        },
        history: undo,
        duplicate: () => report(() => {
          const source = session.maskId || current().find(id => ['Mesh', 'SubD'].includes(views.items.get(id)?.info.kind))
          if (!source) throw Error('Selecciona la malla o el SubD que vols duplicar.')
          cancelStroke()
          const id = duplicateSculptTarget(model, source)
          session.copies.set(id, source)
          session.copyId = id
          // Both geometries coincide. Restrict picking to the new copy before the next contact.
          session.allowed = new Set([id])
          changed?.([id])
          showStoredMask(id, true)
          note('Còpia seleccionada per esculpir.')
        }),
        mirror: (kind) => {
          session.mirrorPicks=[]
          session.mirrorPlane=null
          if (kind==='custom') note('Tria tres punts per definir el pla de simetria.')
        },
        mode: () => {
          cancelStroke()
          moving = null
        },
      }),
      listeners = new AbortController()
    session = {
      cmd,
      guide,
      selected,
      allowed: new Set(admissible),
      copies: new Map(),
      maskTargets: new Set(),
      display: { ...sculptDisplayDefaults },
      references: new Map(),
      surface: null,
      panel,
      style,
      listeners,
      cursors: new Map(views.views.map((v) => [v, makeBrushCursor(v)])),
      group: (guide?.label || 'Escultura') + ' · ' + crypto.randomUUID(),
    }
    if (!guide) {
      const opened = session
      if (!model.subdKernel)
        getKernel()
          .then((kernel) => {
            model.subdKernel = kernel
          })
          .catch((e) => {
            opened.kernelError = 'No s’ha pogut preparar el remallat. ' + e.message
            if (session === opened && opened.panel.mode.value === 'Remesh') note(opened.kernelError, true)
          })
      session.mask = makeMaskDisplay(views)
      if (admissible.length) showStoredMask(admissible[0])
      window.addEventListener('resize', session.mask.redraw, { signal: listeners.signal })
    }
    ;(container || document.body).append(panel.panel)
    for (const v of views.views) bind(v, listeners.signal)
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopImmediatePropagation()
          if (!cancelStroke()) {
            if (moving) moving = null
            else close()
          }
        } else if (e.key === 'Enter' && session.guide && !e.target?.closest?.('.traca-sculpt-panel')) {
          if (e.target?.tagName === 'INPUT' && e.target.value) return
          e.preventDefault()
          e.stopImmediatePropagation()
          close()
        } else if (
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === 'z' &&
          !['INPUT', 'TEXTAREA'].includes(e.target?.tagName)
        ) {
          e.preventDefault()
          e.stopImmediatePropagation()
          report(() => undo(e.shiftKey))
        }
      },
      { capture: true, signal: listeners.signal },
    )
    return true
  }
  return {
    open,
    close,
    cancelStroke,
    undo,
    get active() {
      return Boolean(session)
    },
  }
}
