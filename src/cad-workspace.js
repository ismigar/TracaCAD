import { sunForm } from './cad-sun.js'
import { snapModes } from './object-snaps.js'
import { snapGlyph } from './mac-workspace-snaps.js'
import { pointText, V, hex } from './math.js'
import { kindNames } from './model.js'
import { presets } from './render-panel.js'
import { readMaterial, applyMaterial, assignMaterial } from './render-scene.js'
import { nudgeForm, nudgePreferences } from './cad-nudge.js'

const $ = (s) => document.querySelector(s)
const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text })
const swatchColor = (c) =>
  hex(Object.fromEntries(['r', 'g', 'b'].map((k, i) => [k, Math.round(c[i] * 255)])))
export function workspaceControls({ model, views, ids, dialog, changed, notice, update, panelState, panelChanged }) {
  if (!localStorage.getItem('traca.macPanel18')) {
    localStorage.setItem('traca.documentPanel','layers')
    localStorage.setItem('traca.macPanel18','1')
  }
  let panel = localStorage.getItem('traca.documentPanel') || 'layers',
    world = false,
    cursor = [0, 0, 0],
    cursorView = null
  let nudge=nudgePreferences(),
    savedAt = null,
    lastSavedText = '',
    materialChoice = '',
    libraryRevision = null,
    documentMaterials = []
  let sunOpen=panel==='sun' || localStorage.getItem('traca.sunPanel')==='1'
  let previousPanel='layers',sunDocument=null,sunRevision=null
  $('#sun-tab').hidden=!sunOpen
  function refreshSun() {
    if (panel!=='sun' || (sunDocument===model.doc && sunRevision===model.revision)) return
    sunDocument=model.doc;sunRevision=model.revision
    $('#sun-controls').replaceChildren(sunForm(model,()=>changed(ids())))
  }
  function showSun(toggle=false) {
    if (toggle && sunOpen) {
      sunOpen=false
      $('#sun-tab').hidden=true;localStorage.removeItem('traca.sunPanel')
      if (panel==='sun') pickPanel(previousPanel)
      panelState?.(false)
    } else pickPanel('sun')
  }
  $('#close-sun').onclick=()=>showSun(true)
  const preferences = 'traca.drafting.v1'
  const savedSettings = [
    'grid',
    'snap',
    'ortho',
    'planar',
    'osnap',
    'snapLocked',
    'project',
    'tracking',
    'autoPlane',
    'linkedViewports',
    'gumball',
    'record',
  ]
  try {
    const data = JSON.parse(localStorage.getItem(preferences) || '{}')
    nudge=nudgePreferences(data.nudge)
    for (const k of savedSettings) if (typeof data[k] === 'boolean') views.settings[k] = data[k]
    if (Number.isFinite(data.rotationIncrement) && data.rotationIncrement>0) views.rotationIncrement=data.rotationIncrement
    if (Array.isArray(data.modes)) views.snapModes = new Set(data.modes.filter((k) => k in snapModes))
    if (!localStorage.getItem('traca.macSnapDefaults18')) {
      const all = Object.keys(snapModes)
      if (data.snap === true && data.gumball === false && Array.isArray(data.modes) &&
          data.modes.length === all.length && all.every(k=>data.modes.includes(k))) {
        views.settings.snap = false
        views.settings.gumball = true
        views.snapModes = new Set(['end','center'])
        localStorage.setItem(preferences, JSON.stringify({...data,snap:false,gumball:true,modes:[...views.snapModes]}))
      }
      localStorage.setItem('traca.macSnapDefaults18','1')
    }
    world = data.world === true
  } catch {}
  function persist() {
    const settings = Object.fromEntries(savedSettings.map((k) => [k, views.settings[k]]))
    localStorage.setItem(
      preferences,
      JSON.stringify({ ...settings, world, modes: [...views.snapModes],rotationIncrement:views.rotationIncrement,nudge }),
    )
  }
  function coordinateAt(p, v) {
    cursor = p
    cursorView = v
    const axes = v?.axes,
      delta = V.sub(p, axes?.origin || [0, 0, 0])
    const position = world || !axes ? p : [axes.x, axes.y, axes.n].map(ax => V.dot(delta, ax))
    $('#coordinates').textContent = position.map((value,i)=>['x','y','z'][i]+' '+Number(value.toFixed(3))).join('    ')
    $('#coordinates').setAttribute('aria-label',pointText(position))
    $('#coord-frame').textContent = world ? 'Món' : 'Pla C'
  }
  $('#coord-frame').onclick = () => {
    world = !world
    coordinateAt(cursor, cursorView)
    persist()
  }
  function savedTime() {
    const mins = savedAt === null ? null : Math.max(0, Math.floor((Date.now() - savedAt) / 60000))
    const text =
      mins === null ? 'Sense desar' : mins === 0 ? 'Desat ara' : mins + ' min des del desament'
    if (text !== lastSavedText) {
      $('#saved-time').textContent = text
      lastSavedText = text
    }
  }
  setInterval(savedTime, 30000)
  function setSaved(time) {
    savedAt = Number.isFinite(time) && time > 0 ? time : null
    savedTime()
  }
  function snapChanged() {
    model.recordHistory = !!views.settings.record
    if (!views.settings.autoPlane) views.restoreAutoPlanes()
    else views.refreshSelectedAutoPlane()
    views.hoverSnap = null
    views.track = null
    views.trackingLine = null
    views.trackCandidate = null
    for (const i of $('#snap-strip').querySelectorAll('input')) {
      i.checked =
        i.value === 'disable'
          ? !views.settings.osnap
          : i.value === 'project'
            ? views.settings.project
            : views.snapModes.has(i.value)
    }
    $('#snap-strip').dataset.disabled = String(!views.settings.osnap)
    persist()
    update()
    views.draw()
  }
  for (const [k, label] of Object.entries({ ...snapModes, project: 'Projecta', disable: 'Desactiva' })) {
    const wrap = el('label'),
      box = el('input')
    box.type = 'checkbox'
    box.value = k
    box.setAttribute('aria-label', label)
    box.onchange = () => {
      if (k === 'disable') views.settings.osnap = !box.checked
      else if (k === 'project') views.settings.project = box.checked
      else if (box.checked) views.snapModes.add(k)
      else views.snapModes.delete(k)
      views.onceSnap = null
      snapChanged()
    }
    wrap.append(box, snapGlyph(k), document.createTextNode(label))
    $('#snap-strip').append(wrap)
  }
  function activeView() {
    const bar = $('#view-tabs')
    const byName = new Map([...bar.children].map(b => [b.dataset.viewport, b]))
    const defaultOrder = ['Perspective','Top','Front','Right']
    const ordered = [...defaultOrder.map(name=>views.views.find(v=>v.name===name)).filter(Boolean),
      ...views.views.filter(v=>!defaultOrder.includes(v.name))]
    for (const [i, {name, title}] of ordered.entries()) {
      let b = byName.get(name)
      if (!b) {
        b = el('button', title.textContent)
        b.dataset.viewport = name
        b.onclick = () => views.activateTab(name)
        b.ondblclick = () => views.maximize(name)
      }
      if (bar.children[i] !== b) bar.insertBefore(b, bar.children[i] || null)
      b.textContent = title.textContent
      b.setAttribute('aria-pressed', String(name === views.active))
      byName.delete(name)
    }
    for (const b of byName.values()) b.remove()
  }
  const layer = $('#current-layer')
  layer.onchange = () => {
    model.activeLayer = +layer.value
    changed(ids())
  }
  function layers(list) {
    layer.replaceChildren()
    for (const l of list) {
      const option = new Option(l.name, l.index)
      option.disabled = !l.visible || l.locked
      layer.add(option)
    }
    layer.value = String(model.activeLayer)
  }
  function pickPanel(name) {
    if (!['layers', 'objects', 'properties', 'materials','sun','box-edit'].includes(name)) name = 'layers'
    if (name==='sun') {
      if (panel!=='sun') previousPanel=panel
      sunOpen=true;$('#sun-tab').hidden=false;localStorage.setItem('traca.sunPanel','1')
    }
    panel = name
    localStorage.setItem('traca.documentPanel', name)
    for (const s of document.querySelectorAll('aside .panel')) s.hidden = !s.classList.contains(name)
    for (const b of document.querySelectorAll('[data-panel]'))
      b.setAttribute('aria-pressed', String(b.dataset.panel === name))
    if (name === 'materials') materials()
    if (name === 'sun') {refreshSun();panelState?.(true)}
    panelChanged?.(name)
  }
  document.querySelectorAll('[data-panel]').forEach((b) => {
    b.onclick = () => pickPanel(b.dataset.panel)
  })
  function materials() {
    if (panel !== 'materials') return
    const root = $('#material-library')
    root.replaceChildren()
    if (libraryRevision !== model.revision) {
      const byIndex = new Map()
      for (const o of model.entries()) {
        const mat = readMaterial(model, o)
        if (mat && Number.isInteger(mat.materialIndex)) byIndex.set(mat.materialIndex, mat)
      }
      documentMaterials = [...byIndex.values()]
      libraryRevision = model.revision
    }
    const picked = ids(),
      options = []
    const group = (title, items) => {
      if (!items.length) return
      const grid = el('div')
      grid.className = 'material-group'
      for (const m of items) {
        options.push(m)
        const b = el('button'),
          sw = el('i')
        sw.className = 'material-swatch'
        sw.style.setProperty('--swatch', m.color)
        b.dataset.material = m.key
        b.title = m.label
        b.setAttribute('aria-pressed', String(materialChoice === m.key))
        b.append(sw, el('span', m.label))
        b.onclick = () => {
          materialChoice = m.key
          materials()
        }
        grid.append(b)
      }
      root.append(el('h3', title), grid)
    }
    group(
      'Assignats al model',
      documentMaterials.map((m) => ({
        key: 'm' + m.materialIndex,
        label: m.name || 'Material ' + m.materialIndex,
        color: swatchColor(m.color),
        index: m.materialIndex,
      })),
    )
    group(
      'Biblioteca',
      Object.entries(presets).map(([label, values]) => ({
        key: label,
        label,
        color: values[0],
        values,
      })),
    )
    const m = options.find((v) => v.key === materialChoice),
      go = el('button', 'Aplica a la selecció')
    go.className = 'property-action'
    go.disabled = !m || !picked.length
    go.onclick = () => {
      try {
        if (m.index !== undefined) assignMaterial(model, picked, m.index)
        else {
          const [color, roughness, metallic, opacity, ior] = m.values
          applyMaterial(model, picked, { name: m.label, color, roughness, metallic, opacity, ior })
        }
        views.settings.materials = true
        changed(picked)
      } catch (e) {
        notice(e.message, true)
      }
    }
    root.append(go)
    if (!picked.length) {
      const msg = el('p', 'Selecciona objectes al model per aplicar-hi un material.')
      msg.className = 'readout'
      root.append(msg)
    }
  }
  function filterDialog(host) {
    const palette=host?.nodeType===1
    const form = el('div'),
      entries = Object.entries({ ...kindNames, Light: 'Llum' }),
      boxes = new Map()
    for (const [type, label] of entries) {
      const row = el('label'),
        box = el('input')
      row.className = 'status-option'
      box.type = 'checkbox'
      box.checked = views.selectionKinds.has(type)
      boxes.set(type, box)
      row.append(box, document.createTextNode(label))
      form.append(row)
    }
    const all = el('button', 'Tots els tipus'),
      go = el('button', 'Aplica')
    all.className = 'property-action'
    go.className = 'property-action'
    all.onclick = () => {
      for (const box of boxes.values()) box.checked = false
      go.click()
    }
    const d = palette ? null : dialog('Filtre de selecció', form)
    if(palette)host.append(form)
    function apply(){
      views.selectionKinds = new Set([...boxes].filter(([, box]) => box.checked).map(([k]) => k))
      $('#selection-filter').setAttribute('aria-pressed', String(!!views.selectionKinds.size))
      $('#selection-filter').classList.toggle('on', !!views.selectionKinds.size)
      d?.close()
    }
    go.onclick=apply
    if(palette)form.onchange=apply
    form.append(all)
    if(!palette)form.append(go)
  }
  $('#selection-filter').onclick = filterDialog
  function action(cmd) {
    if (cmd==='NudgeSettings') {
      nudgeForm(nudge,dialog,saved=>{nudge=saved;persist()})
      return true
    }
    if (cmd==='NudgeCPlane' || cmd==='NudgeUVN') {
      nudge.mode=cmd==='NudgeUVN' ? 'uvn' : 'cplane'
      persist()
      return true
    }
    const state=/^(Grid|SmartTrack|RecordHistory)(On|Off)$/.exec(cmd)
    if(state){
      views.settings[{Grid:'grid',SmartTrack:'tracking',RecordHistory:'record'}[state[1]]]=state[2]==='On'
      snapChanged()
      return true
    }
    if(cmd==='OsnapPanelShow'||cmd==='OsnapPanelHide'){
      $('#snap-strip').hidden=cmd==='OsnapPanelHide'
      return true
    }
    if(cmd==='OsnapSetMainEight'){
      views.snapModes=new Set(['end','point','mid','center','intersection','tan','perpendicular','quad'])
      views.onceSnap=null;views.settings.osnap=true;snapChanged()
      return true
    }
    const snap = /^Osnap(Set|Once)(\w+)$/.exec(cmd)
    if (snap) {
      const type = snap[2].toLowerCase()
      if (type !== 'none' && !(type in snapModes)) return false
      if (snap[1] === 'Once') views.onceSnap = type === 'none' ? '' : type
      else {
        views.snapModes = new Set(type === 'none' ? [] : [type])
        views.onceSnap = null
        views.settings.osnap = true
        snapChanged()
      }
      return true
    }
    const toggles = {
      ToggleLinkedViewports: 'linkedViewports',
      GridSnapToggle: 'snap',
      OsnapDisableToggle: 'osnap',
      OsnapProjectToggle: 'project',
      OrthoToggle: 'ortho',
      GumballToggle: 'gumball',
    }
    if (toggles[cmd]) {
      views.settings[toggles[cmd]] = !views.settings[toggles[cmd]]
      snapChanged()
      return true
    }
    return false
  }
  pickPanel(panel)
  activeView()
  coordinateAt(
    cursor,
    views.views.find((v) => v.name === views.active),
  )
  savedTime()
  return {
    snapChanged,
    coordinateAt,
    setSaved,
    layers,
    materials,
    pickPanel,showSun,refreshSun,
    get panel() {return panel},
    get nudge() {return nudge},
    get sunOpen() {return sunOpen},
    activeView,
    action,
    filterDialog,
    reset() {
      libraryRevision = null
      materialChoice = ''
      setSaved(null)
    },
  }
}
