import {boxEditPanel} from './box-edit-panel.js'
import { applyTranslations, t, tUnit } from './i18n.js'
import {
  applyAccessibilityPreferences,
  cameraKeyStep,
  cycleActiveViewport,
  cycleLandmarkRegion,
  installRovingToolbar,
  loadAccessibilityPrefs,
  moveKeyboardCursor,
  openShortcutsDialog,
  stepUiScale,
  syncKeyboardCursorWorld,
  toggleKeyboardCursor,
  viewportZoomStep,
} from './accessibility.js'
import { adoptNativeClippingSettings, clipWidget, editClippingProperties, nativeClipEditsPayload } from './cad-clipping.js'
import { assertPreservedNativeHistory, nativeHistoryMessage, nativeHistoryStatus, nativeNurbsRecords } from './cad-nurbs-history3dm.js'
import { nativeSectionViewPayload } from './section-views.js'
import { adoptImportedLayouts, nativeLayoutPayload, pages, savedLayoutRevision, setNativePages } from './cad-pages18.js'
import {CadComponents,mergeOverlays} from './cad-components.js'
import { setGH2Manifold } from './gh2-kernel17.js'
import {SelectionHistory,selectVisibleArea} from './visible-selection.js'
import {extraViewAction} from './cad-view-extra.js'
import {openGoldDetail,closeGoldDetail} from './gold-detail-tools.js'
import {openGoldAction} from './gold-actions.js'
import {LinkedModels20} from './cad-linked-models20.js'
import {
  addBlockEditObjects20,applyBlockEdit20,availableBlockEditObjects20,beginBlockEdit20,cancelBlockEdit20,
  extractBlockEditObjects20,
} from './cad-block-members20.js'
import {form18} from './cad-interface18.js'
import {Worksession,worksessionPanel} from './cad-worksession.js'
import { getKernel, readModel9, writeModel9, verifyEditable9, hasNamedSectionStyles,
  detachNamedSectionStyles, attachNamedSectionStyles, verifyNamedStyleEdit, sameNamedStyles } from './interop-3dm9.js'
import { preserveArchiveFileName, readArchiveFileName } from './cad-3dm-file-name.js'
import { clipStylesInArchive, preserveClipStyles } from './cad-clip-style-archive.js'
import {prepareHatchLines} from './hatch-patterns.js'
import { getGoldSolidKernel, loadGoldSolidKernel } from './gold-solid-kernel.js'
import { lightPanel } from './lighting.js'
import {pickGroupMembers} from './object-commands.js'
import manifoldFactory from 'manifold-3d'
import { Model, kindNames, owned } from './model.js'
import { createDrawingBlock } from './cad-blocks.js'
import {CadOverlay} from './cad-overlay.js'
import { CadSurfaceAnalysis } from './cad-surface-analysis.js'
import { Views } from './views.js'
import { layerBook } from './layer-book.js'
import { createSculptMode } from './sculpt-mode.js'
import { executeWalkAbout, walkKey } from './cad-walkabout.js'
import { workspaceControls } from './cad-workspace.js'
import { nudgeStroke } from './cad-nudge.js'
import { createCommandAlerter } from './cad-alerter.js'
import { curveControlFrame } from './cad-curve-edit.js'
import { V } from './math.js'
import { saveNamedView,restoreNamedView,viewNames,loadNamedViews,savedViewConstructionPlane } from './named-views.js'
import { executeViewport, rememberViewport, worldConstructionPlane } from './cad-viewport.js'
import { planeFromObject } from './cad-object-cplanes.js'
import { CommandLine, commands } from './commands.js'
import { icon } from './icons.js'
import { makeToolbars, toolbarCatalog } from './toolbars.js'
import { principalKeyCommand } from './principal-shortcuts.js'
import { makeWindowLayouts } from './cad-containers20.js'
import { renderPanel, materialPanel } from './render-panel.js'
import { Workbench } from './workbench.js'
import { panelIcon } from './mac-workspace-snaps.js'
import { standardDrawingLayers, layerControls } from './mac-workspace.js'

const $ = (s) => document.querySelector(s)
const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)')
function updateTheme() {
  const saved = localStorage.getItem('traca.theme')
  const explicit = saved === 'light' || saved === 'dark'
  document.documentElement.dataset.theme = explicit ? saved : systemAppearance.matches ? 'dark' : 'light'
  return explicit ? saved : 'system'
}
updateTheme()
const node = (tag, cls = '', text = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
const post = (action, data = {}) => {
  const channel = window.webkit?.messageHandlers?.documentAction
  if (!channel) return window.tracaDesktop?.post(action, data) ?? false
  channel.postMessage({ action, ...data })
  return true
}
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
function encode(bytes) {
  let str = ''
  for (let i = 0; i < bytes.length; i += 16384)
    str += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(str)
}
const nameOf = (path) =>
  String(path || 'Sense títol.3dm')
    .split(/[\\/]/)
    .at(-1)
document.querySelectorAll('canvas[data-icon]').forEach((c) => icon(c, c.dataset.icon))

async function boot() {
  const rhinoWasm=decode(window.kernelFiles.rhino)
  const archiveKernel=()=>window.rhino3dm({wasmBinary:rhinoWasm})
  let namedRead, openedNativeHistory
  const [r, manifold] = await Promise.all([
    archiveKernel(),
    manifoldFactory({ wasmBinary: decode(window.kernelFiles.manifold) }),
  ])
  window.kernelFiles = null
  manifold.setup()
  setGH2Manifold(manifold)
  const model = new Model(r),
    selected = new Set(),
    history = [],
    inputHistory = []
  standardDrawingLayers(model)
  let layerUI, blockEditor, boxEdit, precedingBoxPanel='properties'
  let workspace, line,
    studio,
    message = '',
    error = false,
    filename = 'Sense títol.3dm',
    historyIndex = 0,
    lastInputError = null,
    controlId = null,
    controlIndex = 0
  const log = (s) => {
    history.push(s)
    if (history.length > 250) history.shift()
    const transcript = $('#command-transcript')
    transcript.textContent = history.slice(-30,-1).join('\n')
    transcript.scrollTop = transcript.scrollHeight
  }
  const notice = (s, isError = false) => {
    message = String(s)
    error = isError
    log(message)
    update()
  }
  const alerter=createCommandAlerter({
    context:()=>model.doc,
    idle:()=>!line?.current,
    notice,
    play:kind=>post('alerterPlaySound',{kind}),
    run:script=>studio.menuScript(script),
  })
  const safely = (fn) => {
    lastInputError = null
    try {
      return fn()
    } catch (e) {
      lastInputError = String(e.message || e)
      notice(lastInputError, true)
      return false
    }
  }
  const overlay = new CadOverlay(model)
  const edges17=new CadComponents(model,{draw:()=>views.draw()})
  let previousIds=[],changedIds=[],changeRevision=model.revision
  const selectionHistory=new SelectionHistory()
  let cancelVisibleSelection=null
  const select = (ids,remember=true) => {
    const previous=[...selected]
    selected.clear()
    for (const id of ids) {
      const it = views.items.get(id)
      if (it && !(it.info.reference ? it.info.referenceLocked : it.info.locked)) selected.add(id)
    }
    if (previous.length!==selected.size || previous.some(id=>!selected.has(id))) {
      previousIds=previous
      if(remember)selectionHistory.record(previous)
    }
    views.select(selected)
    renderSide()
    update()
  }
  const pick = (id, add) => {
    const s = add ? new Set(selected) : new Set()
    if (id) {
      const remove = add && s.has(id)
      for (const member of model.worksessionReferences?.has(id) ? [id] : pickGroupMembers(model,id)) {
        if (remove) s.delete(member)
        else s.add(member)
      }
    }
    select([...s])
  }
  const views = new Views($('#views'), {
    active: (s) => { $('#activeview').textContent = s; workspace?.activeView(); boxEdit?.refresh() },
    sectionBoundaries: () => sectionBoundaries(),
    drawing: () => !!line?.current,
    editGeometricTolerance: id=>{select([id]);submit('GeometricToleranceEdit')},
    grabParticle: (phase,ray)=>studio?.editor.grabParticle(phase,ray),
    faces: () => !!line?.facePicking?.(),
    base: () => line?.base(),
    usesOrtho: () => line?.usesOrtho(),
    pointReference: () => line?.current?.pointReference,
    overlayGeometry:()=>mergeOverlays(overlay.geometry(),edges17.geometry()),
    componentFilter:()=>Boolean(edges17.filter),
    componentDragPlane:(v)=>edges17.dragPlane(views.views.find(item=>item.name===v)?.axes,views.viewProjection(v)),
    componentPick:(id,p,add,force)=>edges17.pick(id,p,add,force),
    componentGripClick:(grip,add)=>edges17.clickGrip(grip,add),
    moveOverlayGrip:(grip,point)=>safely(()=>changed(grip.role==='cad17'?edges17.moveGrip(grip,point):overlay.moveGrip(grip,point))),
    cursor: (p,v) => workspace?.coordinateAt(p,v),
    notice,
    preview: (p) => line?.preview(p),
    previewOnFace:()=>line?.current?.cmd==='OrientCrvToEdge' && line.current.args.length===2,
    readViewportTexture: (id,path)=>post('viewportTexture',{id,path}),
    point: (p, v, id, face) => safely(() => line.click(p, v, id, face)),
    pick,
    area: (ids, add) => select(add ? [...selected, ...ids] : ids),
    control: (index, coords) => {
      controlIndex = index
      if (coords && controlId) edit(() => model.setControl(controlId, index, coords))
      else {
        renderSide()
        views.draw()
      }
    },
    translate: (d) =>
      safely(() => {
        const list = edges17.moveBy(d) || model.change(() => model.modify('Move', [...selected], [[0, 0, 0], d]))
        changed(list)
      }),
  })
  views.surfaceAnalysis = new CadSurfaceAnalysis(model)
  boxEdit=boxEditPanel({root:$('#box-edit-controls'),model,views,selection:()=>[...selected],changed,notice})
  function showBoxEdit(mode) {
    if (mode==='hide' || mode==='toggle' && workspace.panel==='box-edit') {
      if (workspace.panel==='box-edit') workspace.pickPanel(precedingBoxPanel)
      return
    }
    if (workspace.panel!=='box-edit') precedingBoxPanel=workspace.panel
    workspace.pickPanel('box-edit')
  }
  const sculpt = createSculptMode({model,views,selection:()=>[...selected],select,changed,notice,container:document.body})
  const book=layerBook({model,views,changed,dialog,notice})
  let subdLoading
  function prepareSubD(force=false) {
    if (model.subdKernel || !force && ![...views.items.values()].some(item=>['SubD','Brep','Surface','Extrusion'].includes(item.info.kind))) return
    if (!subdLoading) subdLoading = getKernel().then(kernel=>{model.subdKernel=kernel}).catch(()=>{}).finally(()=>{subdLoading=null})
    return subdLoading
  }
  let pendingDisplayMeshes
  function prepareDisplayMeshes() {
    const hasTrimmedFaces = [...views.items.values()].some(i => i.data.partial && ['Brep','Extrusion','InstanceReference'].includes(i.info.kind))
    const hatches=[...views.items.values()].some(i=>i.info.kind==='Hatch' && i.data.partial)
    if (!hatches && (!hasTrimmedFaces || model.subdKernel && getGoldSolidKernel())) return prepareSubD()
    if (!pendingDisplayMeshes) pendingDisplayMeshes = Promise.all([prepareSubD(true),hasTrimmedFaces?loadGoldSolidKernel():null])
      .then(async()=>{if(hatches && model.subdKernel)await prepareHatchLines(model);views.sync(model)})
      .catch(e => notice(e.message, true))
      .finally(() => { pendingDisplayMeshes = undefined })
    return pendingDisplayMeshes
  }
  function changed(ids = [...selected]) {
    if(changeRevision!==model.revision){changedIds=[...ids];changeRevision=model.revision}
    views.sync(model)
    prepareDisplayMeshes()
    select(ids)
    studio?.reload()
    nativeState()
  }
  function update() {
    if (!line) return
    alerter.flush()
    const c = line.current
    $('#command-label').textContent = c ? c.cmd : 'Ordre'
    $('#prompt').textContent =
      error && message ? message : c ? line.prompt() : message || ''
    $('#prompt').classList.toggle('error', error)
    $('#command').placeholder = c ? line.prompt() : 'Escriu una ordre'
    document.title = (model.dirty ? '• ' : '') + filename + ' — Traca CAD'
    $('#unit').textContent = tUnit(model.units)
    workspace?.activeView()
    if(workspace)namedTabs()
    document.querySelector('#render-shortcuts [data-cmd=PreviewMaterials]').setAttribute('aria-pressed',String(!!views.settings.materials))
    document
      .querySelectorAll('.tool')
      .forEach((el) => el.classList.toggle('active', el.dataset.cmd === (c?.cmd || 'Select')))
    document
      .querySelectorAll('.viewport')
      .forEach((el) => el.classList.toggle('drawing', !!c && !c.collect))
    document.querySelectorAll('[data-cmd="Undo"]').forEach((b) => (b.disabled = !model.undoStack.length))
    document.querySelectorAll('[data-cmd="Redo"]').forEach((b) => (b.disabled = !model.redoStack.length))
    document.querySelectorAll('[data-toggle]').forEach((b) => {
      b.classList.toggle('on', !!views.settings[b.dataset.toggle])
      b.setAttribute('aria-pressed', String(!!views.settings[b.dataset.toggle]))
    })
  }
  function nativeState(sunPanel=workspace?.sunOpen??false) {
    post('state', { dirty: model.dirty, name: filename, safeFrame: Boolean(views.safeFrame?.enabled), sunPanel })
  }
  function edit(cb) {
    safely(() => {
      model.change(cb)
      changed()
    })
  }
  function iconButton(name, title, fn, on = true) {
    const b = node('button', 'layer-action' + (on ? '' : ' off'))
    b.type = 'button'
    b.title = title
    b.setAttribute('aria-label', title)
    b.append(panelIcon(name))
    b.onclick = fn
    return b
  }
  function field(label, control) {
    const f = node('label', 'field', label)
    f.append(control)
    return f
  }
  function renderSide() {
    const ls = $('#layerlist'),
      os = $('#objectlist'),
      prop = $('#inspector')
    ls.replaceChildren()
    os.replaceChildren()
    prop.replaceChildren()
    const layers = model.layerList(),
      entries = model.entries()
    workspace?.layers(layers)
    workspace?.materials()
    workspace?.refreshSun()
    boxEdit?.refresh()
    for (const l of layers) {
      if (layerUI && !layerUI.matches(l)) continue
      const row = node(
        'div',
        'layer' + (l.index === model.activeLayer ? ' current' : '') + (!l.visible ? ' hiddenlayer' : ''),
      )
      const color = node('input', 'color')
      const highlighted=Boolean(layerUI?.isHighlighted(l.index))
      row.classList.toggle('highlighted',highlighted)
      color.type = 'color'
      color.value = l.color
      color.title = 'Color de ' + l.name
      color.setAttribute('aria-label', color.title)
      color.onchange = () => edit(() => model.editLayer(l.index, { color: color.value }))
      const name = node('button', 'layername', l.name)
      name.setAttribute('aria-pressed',String(highlighted))
      if (l.index === model.activeLayer) name.setAttribute('aria-current', 'true')
      name.title = 'Fes activa la capa ' + l.name
      name.onclick = () => {
        layerUI?.clearHighlight()
        model.activeLayer = l.index
        renderSide()
      }
      name.ondblclick = () => layerForm(l)
      name.onkeydown = (e) => {
        if (e.key === 'F2' || (e.altKey && e.key === 'Enter')) {
          e.preventDefault()
          layerForm(l)
        }
      }
      const vis = iconButton(
        l.visible ? 'layer-on' : 'layer-off',
        (l.visible ? 'Amaga la capa ' : 'Mostra la capa ') + l.name,
        () => edit(() => model.editLayer(l.index, { visible: !l.visible })),
        l.visible,
      )
      const lock = iconButton(
        l.locked ? 'layer-lock' : 'layer-unlock',
        (l.locked ? 'Desbloqueja la capa ' : 'Bloca la capa ') + l.name,
        () => edit(() => model.editLayer(l.index, { locked: !l.locked })),
        l.locked,
      )
      row.dataset.index = String(l.index)
      name.classList.toggle('sub-layer', layers.some(p=>p.id===l.parent))
      if (l.index===model.activeLayer) name.append(panelIcon('layer-current'))
      vis.classList.add('layer-visible')
      lock.classList.add('layer-lock')
      const material = node('button','layer-material')
      material.title = 'Material de ' + l.name
      material.setAttribute('aria-label',material.title)
      material.classList.toggle('assigned',Number.isInteger(l.material) && l.material >= 0)
      material.onclick = () => layerUI?.material(l)
      row.append(name, vis, lock, color, material)
      ls.append(row)
    }
    layerUI?.refresh(layers)
    $('#layer-summary').textContent = ls.children.length === layers.length
      ? layers.length + (layers.length===1 ? ' capa' : ' capes') : ls.children.length+' de '+layers.length+' capes'
    $('#status-layer-color').style.background = layers.find(l=>l.index===model.activeLayer)?.color || 'transparent'
    $('#count').textContent = String(entries.length)
    if (!entries.length) os.append(node('p', 'empty', 'El model és buit.'))
    for (const it of entries) {
      const row = node('button', 'item' + (selected.has(it.id) ? ' chosen' : ''))
      row.setAttribute('aria-pressed', String(selected.has(it.id)))
      row.disabled = !it.visible || it.locked
      const dot = node('i')
      dot.style.setProperty('--object-color', it.color)
      row.append(dot, node('span', 'iname', it.name))
      if (!it.visible) row.append(node('small', '', 'ocult'))
      else if (it.locked) row.append(node('small', '', 'blocat'))
      row.onclick = (e) => {
        pick(it.id, line.current?.collect || e.shiftKey || e.metaKey)
      }
      os.append(row)
    }
    if (!controlId || selected.size !== 1 || !selected.has(controlId)) {
      controlId = null
      views.controls = null
    }
    if (!selected.size) {
      prop.append(node('p', 'empty', 'Selecciona un objecte per veure’n les propietats.'))
      return
    }
    const subset = entries.filter((x) => selected.has(x.id)),
      first = subset[0]
    if (!first) {
      const count=[...selected].filter(id=>model.worksessionReferences?.has(id)).length
      if (count) prop.append(node('p','readout',count===1 ? 'Objecte de referència' : count+' objectes de referència'))
      return
    }
    prop.append(
      node(
        'div',
        'readout',
        subset.length === 1 ? kindNames[first.kind] || first.kind : subset.length + ' objectes',
      ),
    )
    if (subset.length === 1) {
      const name = node('input')
      name.value = first.name
      name.onchange = () => edit(() => model.properties([...selected], { name: name.value }))
      name.onkeydown = (e) => {
        if (e.key === 'Enter') name.blur()
      }
      prop.append(field('Nom', name))
    }
    const layer = node('select')
    if (new Set(subset.map((x) => x.layer)).size > 1)
      layer.add(new Option('Diverses capes', '', true, true))
    for (const l of layers) {
      const option = new Option(l.name, l.index)
      option.disabled = l.locked || !l.visible
      layer.add(option)
    }
    if (new Set(subset.map((x) => x.layer)).size === 1) layer.value = String(first.layer)
    layer.onchange = () =>
      edit(() => model.properties([...selected], { layerIndex: Number(layer.value) }))
    prop.append(field('Capa', layer))
    if (subset.length === 1 && ['Curve', 'Point'].includes(first.kind)) {
      const pts = model.controlPoints(first.id)
      if (pts.length) {
        const on = controlId === first.id
        const show = node(
          'button',
          'controltoggle',
          on ? 'Amaga els punts de control' : 'Mostra els punts de control',
        )
        show.onclick = () => {
          controlId = on ? null : first.id
          controlIndex = 0
          renderSide()
          views.draw()
        }
        prop.append(show)
        if (on) {
          controlIndex = Math.min(controlIndex, pts.length - 1)
          views.controls = { id: first.id, points: pts, index: controlIndex }
          const which = node('select')
          for (let i = 0; i < pts.length; i++) which.add(new Option(String(i + 1), i))
          which.value = String(controlIndex)
          which.onchange = () => {
            controlIndex = Number(which.value)
            renderSide()
            views.draw()
          }
          prop.append(field('Punt de control', which))
          const coord = node('input')
          coord.value = pts[controlIndex].join(', ')
          coord.onchange = () => {
            const fields = coord.value.split(',').map((s) => s.trim())
            edit(() =>
              model.setControl(
                first.id,
                controlIndex,
                fields.map((s) => (s === '' ? NaN : Number(s))),
              ),
            )
          }
          coord.onkeydown = (e) => {
            if (e.key === 'Enter') coord.blur()
          }
          prop.append(field('X, Y, Z', coord))
        }
      }
    }
    if (subset.length === 1 && first.kind === 'ClipPlane') {
      const clip = node('button', 'property-action', 'Ajusta el retall…')
      clip.id = 'edit-clipping'
      clip.disabled = first.locked || !first.visible
      clip.onclick = () => safely(() => clippingForm(first.id))
      prop.append(clip)
    }
    if (subset.length === 1 && views.items.get(first.id)?.data.labels?.some((label) => label.gdt)) {
      const gdtBtn = node('button', 'property-action', 'Edita la tolerància geomètrica…')
      gdtBtn.type = 'button'
      gdtBtn.disabled = first.locked || !first.visible
      gdtBtn.dataset.cmd = 'GeometricToleranceEdit'
      prop.append(gdtBtn)
    }
    if (subset.length) {
      const material = node('button','property-action','Material de render…')
      material.dataset.cmd = 'RenderMaterial'
      prop.append(material)
    }
    if (subset.some((i) => views.items.get(i.id)?.data.partial))
      prop.append(
        node(
          'p',
          'readout partial',
          'Visualització parcial. La geometria original es conserva al document.',
        ),
      )
  }
  function dialog(title, content) {
    const d = $('#dialog')
    delete d.dataset.menuPanel
    $('#dialogtitle').textContent = title
    $('#dialogbody').replaceChildren(content)
    if (!d.open) d.showModal()
    return d
  }
  function clippingForm(id) {
    const clip = clipWidget(model, id)
    const initialDepth = clip.depth > 0 ? clip.depth : null
    const originalScope = clip.participation
    const initialMode = originalScope || clip.targets ? (originalScope?.exclude ? 'exclude' : 'include') : 'all'
    const form = node('form', 'clipping-form')
    form.id = 'clipping-form'
    const limit = node('input')
    limit.type = 'checkbox'
    limit.id = 'clipping-limit'
    limit.checked = initialDepth !== null
    const depth = node('input')
    depth.type = 'number'
    depth.step = 'any'
    depth.min = '0'
    depth.required = true
    depth.id = 'clipping-depth'
    depth.value = initialDepth ?? ''
    const depthField = field('Profunditat (' + $('#unit').textContent.toLowerCase() + ')', depth)
    const mode = node('select')
    mode.id = 'clipping-mode'
    mode.add(new Option('Tot el model', 'all'))
    mode.add(new Option('Només la tria', 'include'))
    mode.add(new Option('Tot el model excepte la tria', 'exclude'))
    mode.value = initialMode
    const scope = node('div', 'clipping-scope')
    function choices(key, title, entries, initial) {
      const chosen = new Set(initial)
      const group = node('fieldset')
      group.id = 'clipping-' + key
      group.append(node('legend', '', title))
      const list = node('div', 'clipping-checklist')
      for (const { id, name } of entries) {
        const check = node('input')
        check.type = 'checkbox'
        check.value = id
        check.checked = chosen.has(id)
        const row = node('label', 'clipping-check')
        row.append(check, node('span', '', name))
        list.append(row)
      }
      if (!entries.length) list.append(node('span', 'help', 'Cap element disponible'))
      group.append(list)
      scope.append(group)
      return () => {
        const checks = [...list.querySelectorAll('input')]
        if (checks.every(check => check.checked === chosen.has(check.value))) return undefined
        return checks.filter(check => check.checked).map(check => check.value)
      }
    }
    const layers = model.layerList()
    const objects = model.entries().filter(entry => entry.kind !== 'ClipPlane')
    const layerNames = new Map(layers.map(layer => [layer.id, layer.name]))
    const getObjects = choices('objects', 'Objectes', objects.map(entry => ({
      id: entry.id,
      name: entry.name + (layerNames.has(entry.layerId) ? ' · ' + layerNames.get(entry.layerId) : ''),
    })), originalScope?.objects ?? clip.targets)
    const getLayers = choices('layers', 'Capes', layers, originalScope?.layers)
    const refresh = () => {
      depth.disabled = !limit.checked
      scope.hidden = mode.value === 'all'
    }
    limit.onchange = refresh
    mode.onchange = refresh
    refresh()
    const save = node('button', 'primary', 'Aplica')
    save.type = 'submit'
    const feedback = node('p', 'help')
    feedback.setAttribute('role', 'alert')
    feedback.hidden = true
    const depthToggle = node('label', 'clipping-check')
    depthToggle.append(limit, node('span', '', 'Limita la profunditat'))
    form.append(depthToggle, depthField, field('Elements afectats', mode), scope, feedback, save)
    const editor = dialog('Ajusta el retall', form)
    limit.focus()
    form.onsubmit = (event) => {
      event.preventDefault()
      const nextDepth = limit.checked ? depth.valueAsNumber : null
      const options = {}
      if (nextDepth !== initialDepth) options.depth = nextDepth
      if (mode.value !== initialMode) options.participation = mode.value
      if (mode.value !== 'all') {
        const objects = getObjects(), layers = getLayers()
        if (objects) options.objects = objects
        if (layers) options.layers = layers
      }
      if (Object.keys(options).length && !safely(() => {
        model.change(() => editClippingProperties(model, [id], options))
        changed()
        notice('Propietats de retall actualitzades.')
        return true
      })) {
        feedback.textContent = lastInputError
        feedback.hidden = false
        return
      }
      editor.close()
    }
  }
  function layerForm(existing = null, parent = null) {
    const el = node('form', 'formrow'),
      name = node('input')
    name.required = true
    name.value = existing?.name || 'Capa ' + (model.layers.count + 1)
    const color = node('input', 'color')
    color.type = 'color'
    color.value = existing?.color || ['#416c8a', '#ae694c', '#5b805c', '#805e92'][model.layers.count % 4]
    const b = node('button', 'primary', existing ? 'Desa' : 'Crea la capa')
    b.type = 'submit'
    el.append(field('Nom', name), field('Color', color), b)
    const d = dialog(existing ? 'Edita la capa' : 'Crea una capa', el)
    el.onsubmit = (e) => {
      e.preventDefault()
      const ok = safely(() => {
        model.change(() => {
          if (existing) {
            if (
              !name.value.trim() ||
              model
                .layerList()
                .some(
                  (l) =>
                    l.index !== existing.index &&
                    l.name.toLowerCase() === name.value.trim().toLowerCase(),
                )
            )
              throw Error('El nom ha de ser únic.')
            model.editLayer(existing.index, { name: name.value.trim(), color: color.value })
          } else {
            model.activeLayer = model.addLayer(name.value, color.value)
            if (parent) model.editLayer(model.activeLayer,{parentLayerId:parent.id})
          }
        })
        changed()
        return true
      })
      if (ok) d.close()
      else name.setCustomValidity(lastInputError || 'Revisa el nom.')
      name.reportValidity()
    }
    name.oninput = () => name.setCustomValidity('')
    name.focus()
    name.select()
  }
  function catalog() {
    const wrap = node('div'),
      search = node('input', 'catalog-search'),
      list = node('div', 'catalog'),
      help = node(
        'p',
        'help',
        'Clica o escriu x,y,z. Retorn acaba una polilínia. Esc cancel·la. Roda per fer zoom, botó central per desplaçar i botó dret per orbitar la perspectiva. Maj afegeix a la selecció.',
      )
    search.type = 'search'
    search.placeholder = 'Cerca una eina o ordre'
    search.setAttribute('aria-label', search.placeholder)
    wrap.append(search, list, help)
    const d = dialog('Eines de modelatge', wrap)
    const render = () => {
      list.replaceChildren()
      let group = ''
      const entries = new Map(Object.entries(commands))
      for(const [id,label,section] of toolbarCatalog()) if(!entries.has(id)) entries.set(id,[label,section])
      for(const c of studio.registry.commands()) entries.set(c.key,[c.label,c.packageId])
      for (const [id, [label, section]] of [...entries].sort((a,b)=>a[1][1].localeCompare(b[1][1],'ca')||a[1][0].localeCompare(b[1][0],'ca'))) {
        if (![id, label, section].join(' ').toLowerCase().includes(search.value.toLowerCase())) continue
        if (section !== group) {
          list.append(node('h3', '', section))
          group = section
        }
        const b = node('button', '', label)
        b.append(node('code', '', id))
        b.onclick = () => {
          d.close()
          submit(id)
          $('#command').focus()
        }
        list.append(b)
      }
    }
    render()
    search.oninput = render
    search.focus()
  }
  function historyDialog() {
    const list = node('ol', 'hist')
    for (const msg of history.slice(-80)) list.append(node('li', '', msg))
    dialog('Historial d’ordres', list)
  }
  let namedTabsOn=localStorage.getItem('traca.namedViewTabs')!=='off', namedRevision=null
  function namedTabs(force=false){
    if(!force && namedRevision===model.revision)return
    const bar=$('#named-view-tabs');bar.replaceChildren();bar.hidden=!namedTabsOn
    namedRevision=model.revision
    if(namedTabsOn)for(const name of viewNames(model)){
      const b=node('button','',name);b.title='Restaura '+name
      b.onclick=()=>safely(()=>restoreSavedView(name));bar.append(b)
    }
  }
  function restoreSavedView(name) {
    const revision = model.revision
    restoreNamedView(model, views, name)
    if (model.revision !== revision) changed()
    else update()
  }
  function namedAction(cmd,args=[]){
    if(cmd==='NamedViewSave'){
      const saved=saveNamedView(model,views,args[0]);namedTabs(true);nativeState();notice('Vista desada · '+saved);return true
    }
    if(cmd==='NamedViewRestore'){restoreSavedView(args[0]);return true}
    if(cmd==='NamedViewTabsToggle'){
      namedTabsOn=!namedTabsOn;localStorage.setItem('traca.namedViewTabs',namedTabsOn?'on':'off');namedTabs(true);return true
    }
    if(cmd!=='NamedViewsPanel')return false
    const form=node('form','formrow'), name=node('input'), names=node('select')
    name.maxLength=128;name.required=true
    for(const n of viewNames(model))names.add(new Option(n,n))
    const go=node('button','primary','Desa la vista activa'),restore=node('button','property-action','Restaura la vista')
    restore.type='button';restore.disabled=!names.length
    form.append(field('Nom',name),go,field('Vistes del document',names),restore)
    const d=dialog('Vistes amb nom',form)
    const msg=node('p','readout');form.append(msg)
    const run=(cmd,n)=>{try{namedAction(cmd,[n]);d.close()}catch(e){msg.textContent=e.message}}
    form.onsubmit=e=>{e.preventDefault();run('NamedViewSave',name.value)}
    restore.onclick=()=>run('NamedViewRestore',names.value)
    name.focus();return true
  }
  async function readLinked20(container,{absolute,relative}) {
    const bridge=globalThis.webkit?.messageHandlers?.linkedModel20
    if(!bridge || !container)return null
    const file=await bridge.postMessage({container,absolute,relative})
    return file?{...file,bytes:decode(file.bytes)}:null
  }
  const linkedModels20=new LinkedModels20(model,readLinked20)
  let refreshWorksession
  const chooseWorksession=()=>{if(!post('worksessionAttach'))throw Error('Obre Traca CAD al Mac per adjuntar models.')}
  const worksession=new Worksession(model,{
    read:async token=>{
      const file=await globalThis.webkit.messageHandlers.linkedModel20.postMessage({container:token,root:true})
      if (!file) throw Error('No s’ha trobat el model adjunt.')
      return {bytes:decode(file.bytes)}
    },
    linkedRead:readLinked20,
    changed:()=>{changed();refreshWorksession?.()},
    release:token=>post('worksessionRelease',{token}),
  })
  let linkedReady20=Promise.resolve(), linkedToken20=null
  function clearLinked20(promotedToken=null) {
    linkedModels20.clear();linkedReady20=Promise.resolve();linkedToken20=null
    if(promotedToken)worksession.promote(promotedToken)
    else worksession.clear()
    refreshWorksession=null
  }
  async function resolveLinked20(token,bytes) {
    linkedToken20=token
    const report=await linkedModels20.refresh(token,bytes)
    if(report.superseded||!report.definitions)return
    changed()
    await prepareDisplayMeshes()
    views.fit()
    if(report.warnings.length)notice(report.warnings.map(w=>w.name+' · '+w.message+' '+w.path).join(' '),true)
  }
  let source9
  let pendingSavePromotion
  const layoutBridge=globalThis.webkit?.messageHandlers?.geometryKernel
  const portableLayouts=!layoutBridge && globalThis.tracaDesktop?.layout
  const layoutRequest = layoutBridge?.postMessage.bind(layoutBridge) ?? portableLayouts
  const portableNamedStyles=!layoutBridge && globalThis.tracaDesktop?.namedStyles
  const namedStyleRequest=layoutBridge?.postMessage.bind(layoutBridge)??portableNamedStyles
  let portableReadFailure
  const layoutArchiveVersion=bytes=>Number(new TextDecoder().decode(bytes.subarray(24,32)).trim())||8
  const layoutArchive=bytes=>({
    archive3dm:layoutArchiveVersion(bytes),
    opennurbs:0,data:encode(bytes),
  })
  async function updateLinkedBlocks20() {
    if(blockEditor)throw Error('Aplica o cancel·la l’edició del bloc abans d’actualitzar els vincles.')
    const doc=model.doc,revision=model.revision
    await linkedReady20
    if(model.doc!==doc||model.revision!==revision)throw Error('El document ha canviat abans d’actualitzar els blocs.')
    if(!linkedToken20)throw Error('Obre el document 3DM des del Mac per resoldre els fitxers vinculats.')
    if(!layoutBridge)throw Error('L’actualització dels blocs necessita Traca CAD al Mac.')
    const pending=linkedModels20.refresh(linkedToken20,undefined,{
      replaceEmbedded:async (target,definition,nodes)=>{
        const [root,...children]=nodes
        const result=await layoutBridge.postMessage({
          operation:'refresh-embedded-block',geometry:layoutArchive(target),definition,
          source:encode(root.file.bytes),sourceLink:root.file.token,rootChildren:root.children,
          nestedSources:children.map(({file,children})=>({source:encode(file.bytes),token:file.token,children})),
        })
        return result?decode(result):null
      },
    })
    linkedReady20=pending.catch(()=>{})
    const report=await pending
    if(report.superseded)throw Error('El document ha canviat mentre s’actualitzaven els blocs.')
    if(!report.definitions){notice('El document no conté blocs vinculats.');return}
    changed()
    if(report.warnings.length)
      notice(report.warnings.map(w=>w.name+' · '+w.message+' '+w.path).join(' '),true)
    else notice('Blocs vinculats actualitzats · '+report.definitions)
  }
  const nativeLayoutSignatures=namedStyleRequest?(bytes=>namedStyleRequest({
    operation:'layout-signatures',geometry:layoutArchive(bytes),
  })):undefined
  const readNativeLayouts=(bytes,namedSectionStyles=false)=>
    (layoutArchiveVersion(bytes)===90?namedStyleRequest:layoutRequest)({
      operation:'layout-read',geometry:layoutArchive(bytes),namedSectionStyles,
    })
  const namedBoundaryReports=new WeakMap()
  const styleOnlyRevisions=new WeakMap()
  function loadNamedBoundaryReport(source) {
    if (!namedBoundaryReports.has(source)) {
      const report={value:null}
      report.ready=readNativeLayouts(source,true).then(({sectionBoundaries})=>{
        report.value=sectionBoundaries
        if (model.namedSectionStyles===source) views.draw()
      }).catch(e=>{if(model.namedSectionStyles===source)notice('No s’han pogut llegir els estils de vora. '+e.message,true)})
      namedBoundaryReports.set(source,report)
    }
    return namedBoundaryReports.get(source)
  }
  function sectionBoundaries() {
    const source=model.namedSectionStyles
    return (source && namedStyleRequest && loadNamedBoundaryReport(source).value) || model.nativeSectionBoundaries
  }
  const transferSectionStyles = async (mode, bytes, original, copies) => {
    if (!namedStyleRequest) throw Error('Aquesta edició no pot editar els estils de secció amb nom del 3DM v9.')
    return decode(await namedStyleRequest({
      operation:'section-styles-'+mode, geometry:layoutArchive(bytes),
      ...(original ? { source:encode(original) } : {}),
      ...(copies?.size ? { copies:[...copies].map(([copy,source])=>source+copy).join('') } : {}),
    }))
  }
  async function namedStyleReport(source) {
    return namedStyleRequest({operation:'section-styles-read',geometry:layoutArchive(source)})
  }
  async function namedStyles() {
    if (documentVersion()!==9 || !namedStyleRequest)
      throw Error('Obre o desa com a 3DM v9 en una edició compatible amb els estils de secció amb nom.')
    const source=model.namedSectionStyles
    return source?(await namedStyleReport(source)).styles:[]
  }
  async function mutateNamedStyle(action, values) {
    if (documentVersion()!==9 || !namedStyleRequest) throw Error('Cal un document 3DM v9.')
    const source=model.namedSectionStyles,doc=model.doc,revision=model.revision
    const unchanged=()=>doc===model.doc && revision===model.revision && source===model.namedSectionStyles
    // Unlike a simple property edit, assignment must see any newly drawn objects
    // or layers, including duplicates with inherited native section resources.
    const original=await documentBytes()
    if (!unchanged()) throw Error('El document ha canviat mentre es preparava l’estil.')
    const before=await namedStyleReport(original)
    const id=action==='create'?crypto.randomUUID():values.id
    if (action==='assign' && !before.styles.some(row=>row.id.toLowerCase()===id.toLowerCase()))
      throw Error('L’estil ja no és al document.')
    const bytes=decodeLayoutArchive(await namedStyleRequest({
      operation:'section-styles-edit',geometry:layoutArchive(original),action,...values,id,
    }),original)
    await verifyNamedStyleEdit(original,bytes,nativeLayoutSignatures,action==='create'?1:0)
    const after=await namedStyleReport(bytes)
    const canonical=row=>[row[0],row[1].toLowerCase(),row[2].toLowerCase(),row[3]]
    const links=new Map(before.links.map(item=>{const row=canonical(item);return [row[0]+row[1],row]}))
    if (action==='create') {
      const row=after.styles.find(style=>style.id.toLowerCase()===id)
      if (!row || row.name!==values.name || row.style.width!==values.width || row.style.color!==values.color ||
          !sameNamedStyles(before.styles,after.styles.filter(style=>style!==row)))
        throw Error('No s’ha pogut verificar l’estil nou i els estils existents.')
    } else {
      if (!sameNamedStyles(before.styles,after.styles)) throw Error('L’assignació ha canviat la taula d’estils.')
      for (const uuid of values.targets) {
        const key=uuid.toLowerCase()
        links.set(values.target+key,[values.target,key,id.toLowerCase(),values.target==='O'?1:0])
      }
    }
    const expected=[...links.values()].map(row=>JSON.stringify(row)).sort()
    const observed=after.links.map(row=>JSON.stringify(canonical(row))).sort()
    if (JSON.stringify(expected)!==JSON.stringify(observed))
      throw Error('No s’han pogut verificar totes les referències dels estils de secció.')
    if (!unchanged()) throw Error('El document ha canviat mentre es desava l’estil.')
    model.change(()=>{ model.namedSectionStyles=bytes; model.sectionStyleCopies.clear() })
    styleOnlyRevisions.set(bytes,model.revision)
    changed()
    await loadNamedBoundaryReport(bytes).ready
    return id
  }
  const createNamedStyle = (name,width,color) => mutateNamedStyle('create',{name,width,color})
  const assignNamedStyle = (id,target,targets) => mutateNamedStyle('assign',{id,target,targets})
  async function changeNamedStyle(id,width,color) {
    const source=model.namedSectionStyles, doc=model.doc, revision=model.revision
    const styles=await namedStyles()
    const previous=styles.find(row=>row.id===id)
    if (!previous) throw Error('L’estil ja no és al document.')
    if (previous.style.width===width && (color===null || previous.style.color===color)) return
    const bytes=decodeLayoutArchive(await namedStyleRequest({
      operation:'section-styles-edit',geometry:layoutArchive(source),id,width,color,
    }),source)
    await verifyNamedStyleEdit(source,bytes,nativeLayoutSignatures)
    const expected=styles.map(row=>row.id===id?{...row,style:{...row.style,width,color:color??row.style.color}}:row)
    const current=(await namedStyleReport(bytes)).styles
    if (!sameNamedStyles(expected,current))
      throw Error('L’edició no ha conservat tots els estils de secció.')
    if (doc!==model.doc || revision!==model.revision || source!==model.namedSectionStyles)
      throw Error('El document ha canviat mentre s’editava l’estil.')
    const styleOnly=source9 && (revision===source9.revision || styleOnlyRevisions.get(source)===revision)
    model.change(()=>{ model.namedSectionStyles=bytes })
    if(styleOnly) styleOnlyRevisions.set(bytes,model.revision)
    changed()
    await loadNamedBoundaryReport(bytes).ready
  }
  async function writeDocument9(bytes, namedStyleSource, copies=new Map(model.sectionStyleCopies)) {
    const edited = await writeModel9(bytes,nativeLayoutSignatures)
    return namedStyleSource ? attachNamedSectionStyles(edited,namedStyleSource,transferSectionStyles,copies) : edited
  }
  async function pasteNamedSectionObjects(clip,target,currentLayer,blockName) {
    const doc=model.doc,revision=model.revision
    const previous=pages(model)
    const destination=await writeDocument9(await bytesWithNativeViews(),model.namedSectionStyles)
    const incoming=layoutArchiveVersion(clip.bytes)===90?clip.bytes:await writeModel9(clip.bytes,nativeLayoutSignatures)
    const ids=clip.ids.map(()=>crypto.randomUUID())
    const layer=currentLayer?model.layerList().find(item=>item.index===model.activeLayer)?.id:null
    if(currentLayer&&!layer)throw Error('La capa activa ja no existeix.')
    const offset=(target??clip.origin).map((value,index)=>value-clip.origin[index])
    const result=await layoutBridge.postMessage({
      operation:'paste-named-section-objects',geometry:layoutArchive(destination),count:ids.length,
      source:encode(incoming),layer:layer??'00000000-0000-0000-0000-000000000000',
      offset,objects:clip.ids.map((id,i)=>id+ids[i]).join(''),
    })
    const pasted=decodeLayoutArchive(result,destination)
    let named=hasNamedSectionStyles(pasted)?pasted:null
    const working=named?await detachNamedSectionStyles(pasted,transferSectionStyles,nativeLayoutSignatures):pasted
    let {bytes}=await readModel9(working,nativeLayoutSignatures)
    let selectedIds=ids
    if(blockName!==null){
      const activeId=model.layerList().find(item=>item.index===model.activeLayer)?.id
      const staged=new Model(model.r)
      try{
        staged.load(bytes)
        const active=staged.layerList().find(item=>item.id===activeId)
        if(!active)throw Error('La capa activa ja no existeix.')
        staged.activeLayer=active.index
        staged.namedSectionStyles=named
        const ref=owned(t=>createDrawingBlock(staged,blockName,target??clip.origin,ids,t(staged.attr(blockName)),t))
        bytes=staged.bytes()
        if(named)named=await writeDocument9(bytes,named,staged.sectionStyleCopies)
        selectedIds=[ref]
      }finally{staged.dispose()}
    }
    const report=await readNativeLayouts(bytes)
    if(doc!==model.doc||revision!==model.revision)throw Error('El document ha canviat mentre s’enganxaven els objectes.')
    commitLayoutDocument(bytes,previous,report,previous.active,selectedIds,named)
  }
  async function purgeArchive(request) {
    const namedStyleSource=model.namedSectionStyles
    if (!namedStyleSource) return layoutBridge.postMessage(request)
    const document=await writeDocument9(await bytesWithNativeViews(),namedStyleSource)
    const encoded=await layoutBridge.postMessage({...request,geometry:layoutArchive(document)})
    if (!encoded) return encoded
    const original=decodeLayoutArchive(encoded,document)
    const working=await detachNamedSectionStyles(original,transferSectionStyles,nativeLayoutSignatures)
    const {bytes}=await readModel9(working,nativeLayoutSignatures)
    return {bytes,namedSectionStyles:original}
  }
  const decodeLayoutArchive = (data, source) => preserveArchiveFileName(
    preserveClipStyles(decode(data), clipStylesInArchive(source)), readArchiveFileName(source),
  )
  function bytesWithNativeViews() {
    if (portableLayouts) return bytesWithPortableLayouts()
    const bytes=model.bytes()
    if (!layoutBridge) return bytes
    const layouts = nativeLayoutPayload(model)
    const sections = nativeSectionViewPayload(model)
    const clips = nativeClipEditsPayload(model, layouts?.assignedClips)
    if (!layouts && !sections && !clips) return bytes
    const write = (source, operation, payload) => layoutBridge.postMessage({
      operation, geometry: layoutArchive(source), count: payload.count, payload: encode(payload.bytes),
    }).then(data => data ? decodeLayoutArchive(data, source) : source)
    const withLayouts = layouts ? write(bytes, 'layout-write', layouts) : Promise.resolve(bytes)
    const withSections = sections ? withLayouts.then(source => write(source, 'section-views-write', sections)) : withLayouts
    return clips ? withSections.then(source => write(source, 'section-clip-write', clips)) : withSections
  }
  async function bytesWithPortableLayouts() {
    const doc=model.doc
    await nativeLayoutsReady
    if(model.doc!==doc)throw Error('El model ha canviat mentre es llegien els plànols.')
    if(portableReadFailure===doc)throw Error('No es pot garantir la conservació dels plànols: l’original no s’ha modificat.')
    const bytes=model.bytes()
    const layouts=nativeLayoutPayload(model)
    const sections=nativeSectionViewPayload(model)
    const clips=nativeClipEditsPayload(model,layouts?.assignedClips)
    if(!layouts&&!sections&&!clips)return bytes
    if(source9)throw Error('Els canvis de plànols i seccions en aquesta edició només es desen en 3DM v8.')
    let saved=bytes
    for(const [operation,packet] of [['layout-write',layouts],['section-views-write',sections],['section-clip-write',clips]]){
      if(!packet)continue
      const result=await portableLayouts({operation,geometry:layoutArchive(saved),count:packet.count,payload:encode(packet.bytes)})
      saved=decodeLayoutArchive(result,saved)
    }
    return saved
  }
  async function readLayoutTemplate(bytes) {
    if (!layoutRequest) throw Error('La importació de plànols necessita l’ajudant natiu de l’app.')
    if (portableLayouts && layoutArchiveVersion(bytes)!==80) throw Error('La plantilla ha de ser un 3DM v8.')
    let namedStyleSource
    if (layoutArchiveVersion(bytes)===90) {
      namedStyleSource=hasNamedSectionStyles(bytes)?bytes:null
      const working=namedStyleSource
        ? await detachNamedSectionStyles(bytes,transferSectionStyles,nativeLayoutSignatures) : bytes
      bytes=(await readModel9(working,nativeLayoutSignatures)).bytes
    }
    const report=await readNativeLayouts(bytes)
    if (!report.pages.length) throw Error('El fitxer no conté cap plànol llegible.')
    return {bytes,namedStyleSource,pages:report.pages}
  }
  function commitLayoutDocument(bytes, previous, report, active, selectedIds, namedStyleSource=model.namedSectionStyles) {
    const next=model.r.File3dm.fromByteArray(bytes)
    if (!next) throw Error('No s’ha pogut obrir el document actualitzat.')
    const activeId=owned(t=>t(model.layers.get(model.activeLayer))?.id)
    const layers=next.layers()
    let activeIndex
    try { activeIndex=activeId&&owned(t=>t(layers.findId(activeId))?.index) }
    finally { next.delete.call(layers) }
    if (activeIndex===undefined) {
      next.delete()
      throw Error('El 3DM actualitzat no ha conservat la capa activa.')
    }
    model.change(()=>{
      model.swap(next)
      model.activeLayer=activeIndex
      if (model.namedSectionStyles!==namedStyleSource) model.sectionStyleCopies.clear()
      model.namedSectionStyles=namedStyleSource
      adoptImportedLayouts(model,previous,active)
    })
    setNativePages(model,report.pages)
    adoptNativeClippingSettings(model,report)
    nativeLayoutsReady=Promise.resolve(report)
    changed(selectedIds)
  }
  async function importLayouts(template,chosen) {
    if (portableLayouts && source9) throw Error('El document de destinació ha de ser un 3DM v8.')
    if (!chosen.length || chosen.length>128) throw Error('Selecciona entre 1 i 128 plànols.')
    const doc=model.doc, revision=model.revision
    await nativeLayoutsReady
    if (doc!==model.doc||revision!==model.revision) throw Error('El document ha canviat.')
    const previous=pages(model), destination=await bytesWithNativeViews()
    const before=await readNativeLayouts(destination)
    const keepNamed=model.namedSectionStyles||template.namedStyleSource
    const target=keepNamed?await writeDocument9(destination,model.namedSectionStyles):destination
    const imported=decodeLayoutArchive(await layoutRequest({
      operation:'layout-import',geometry:layoutArchive(target),count:chosen.length,
      payload:encode(new TextEncoder().encode(chosen.join(''))),source:encode(template.namedStyleSource||template.bytes),
    }),target)
    const namedStyleSource=keepNamed&&hasNamedSectionStyles(imported)?imported:null
    const result=keepNamed?(await readModel9(namedStyleSource
      ? await detachNamedSectionStyles(imported,transferSectionStyles,nativeLayoutSignatures) : imported,
    nativeLayoutSignatures)).bytes:imported
    const report=await readNativeLayouts(result)
    const known=new Set(before.pages.map(page=>page.id))
    const appended=report.pages.filter(page=>!known.has(page.id))
    // Dictionaries from the WebKit bridge can arrive in a different key order.
    const serialized=rows=>JSON.stringify(rows,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value)
    if (appended.length!==chosen.length||report.skipped!==before.skipped||
        serialized(report.pages.filter(page=>known.has(page.id)))!==serialized(before.pages))
      throw Error('El 3DM importat no conserva totes les pàgines o detalls.')
    if (source9||namedStyleSource) await writeDocument9(result,namedStyleSource,new Map())
    if (doc!==model.doc||revision!==model.revision) throw Error('El document ha canviat.')
    commitLayoutDocument(result,previous,report,appended[0].id,undefined,namedStyleSource)
  }
  async function changeLayoutSpace(page,detail,ids,toPaper,copy) {
    if (!layoutRequest) throw Error('Canvia d’espai necessita l’ajudant natiu de l’app.')
    if (portableLayouts && source9) throw Error('El document ha de ser un 3DM v8.')
    if (!ids.length||ids.length>1024) throw Error('Selecciona entre 1 i 1.024 objectes.')
    if (toPaper) model.editable(ids)
    const doc=model.doc, revision=model.revision
    const previous=pages(model), destination=await bytesWithNativeViews()
    const activePage=previous.pages.find(item=>item.id===page)
    if (activePage) activePage.active=detail
    const newIds=copy?ids.map(()=>crypto.randomUUID()):ids
    const packet=(toPaper?'P':'M')+page+detail+ids.map((id,i)=>id+newIds[i]).join('')
    const result=decodeLayoutArchive(await layoutRequest({
      operation:'layout-change-space',geometry:layoutArchive(destination),count:ids.length,
      payload:encode(new TextEncoder().encode(packet)),
    }),destination)
    const report=await readNativeLayouts(result)
    if (!report.pages.some(item=>item.id===page)) throw Error('El 3DM actualitzat ha perdut el plànol.')
    if (source9) await writeModel9(result,nativeLayoutSignatures)
    if (doc!==model.doc||revision!==model.revision) throw Error('El document ha canviat.')
    commitLayoutDocument(result,previous,report,page,toPaper?[]:newIds)
  }
  async function exportLayouts(chosen,version,separate) {
    if (!layoutRequest) throw Error('L’exportació de plànols necessita l’ajudant natiu de l’app.')
    if (portableLayouts && (source9 || version!=='8' || separate))
      throw Error('En aquesta edició s’exporten els plànols en un únic fitxer 3DM v8.')
    if (!chosen.length || chosen.length>128) throw Error('Selecciona entre 1 i 128 plànols.')
    const namedStyleSource=model.namedSectionStyles
    if (namedStyleSource && version!=='9') throw Error('Tria 3DM v9 per exportar els estils de secció amb nom.')
    const doc=model.doc, baseName=filename.replace(/\.3dm$/i,'')+' - Plànols'
    const safe=name=>Array.from(name.replace(/[/:\p{Cc}]/gu,'_').trim()).slice(0,58).join('')||'Plànol'
    const source=await bytesWithNativeViews()
    const geometry=layoutArchive(source), names=new Set(), files=[]
    let total=0
    for (const batch of separate?chosen.map(page=>[page]):[chosen]) {
      const text=batch.map(page=>page.id).join('')
      const data=await layoutRequest({
        operation:'layout-export',geometry,count:batch.length,payload:encode(new TextEncoder().encode(text)),
      })
      if (doc!==model.doc) throw Error('El document ha canviat.')
      let bytes=decodeLayoutArchive(data,source)
      if (version==='9') {
        const converted=await writeDocument9(bytes,namedStyleSource)
        const [before,after]=await Promise.all([readNativeLayouts(bytes),readNativeLayouts(converted)])
        const visibility=data=>JSON.stringify(data.pages.map(page=>page.details.map(detail=>[detail.id,detail.hidden,detail.layerIds])))
        if (visibility(before)!==visibility(after))
          throw Error('La conversió canviaria la visibilitat d’algun detall. Tria el format 3DM v8.')
        bytes=converted
      }
      total+=bytes.length
      if (total>128*1024*1024) throw Error('L’exportació supera els 128 MiB. Exporta menys plànols per operació.')
      const stem=safe(separate?batch[0].name:baseName)
      let name=stem
      for (let suffix=2;names.has(name.normalize('NFC').toLowerCase());suffix++) name=stem+' ('+suffix+')'
      names.add(name.normalize('NFC').toLowerCase())
      files.push({name:name+'.3dm',bytes})
    }
    if (doc!==model.doc) throw Error('El document ha canviat.')
    if (files.length===1) studio.saveFile(files[0].bytes,files[0].name,'3dm')
    else post('exportLayouts',{folder:safe(baseName),files:files.map(file=>({...file,bytes:encode(file.bytes)}))})
  }
  let nativeLayoutsReady=Promise.resolve()
  function loadNativeLayouts(bytes){
    setNativePages(model,[])
    const doc=model.doc
    if(portableLayouts){
      portableReadFailure=null
      if(layoutArchiveVersion(bytes)!==80 && !portableNamedStyles)return Promise.resolve()
      if(bytes.byteLength>128*1024*1024){portableReadFailure=doc;return Promise.resolve()}
    }else if(!layoutBridge || bytes.byteLength>128*1024*1024)return Promise.resolve()
    return readNativeLayouts(bytes)
      .then(result=>{
        if(model.doc!==doc)return
        setNativePages(model,result.pages)
        adoptNativeClippingSettings(model, result)
        views.draw()
        if(result.skipped){
          if(portableLayouts)portableReadFailure=doc
          notice('Detalls o pàgines amb dades de vista no interpretables: '+result.skipped)
        }
        return result
      })
      .catch(e=>{if(model.doc===doc){
        if(portableLayouts)portableReadFailure=doc
        notice('No s’han pogut llegir les disposicions del 3DM. '+String(e.message||e),true)
      }})
  }
  let desktopDocumentGeneration = 0
  function openBytes(bytes, name, nativeBytes=bytes, promotedToken=null) {
    sculpt.close(false)
    book.stop()
    model.load(bytes)
    desktopDocumentGeneration++
    openedNativeHistory=nativeHistoryStatus(model,nativeBytes)
    closeBlockEditor()
    nativeLayoutsReady=loadNativeLayouts(nativeBytes)
    clearLinked20(promotedToken)
    source9 = undefined
    pendingSavePromotion = undefined
    namedRead=loadNamedViews(model,archiveKernel,nativeLayoutsReady).catch(e=>notice(e.message,true))
    closeGoldDetail(views);views.stopGoldPick?.();views.meshConstraint=null
    edges17.reset();overlay.modes.clear();overlay.edgeIds=[];overlay.invalidate();views.draft=null;selected.clear();changedIds=[];previousIds=[];selectionHistory.clear();cancelVisibleSelection?.();cancelVisibleSelection=null
    views.surfaceAnalysis = new CadSurfaceAnalysis(model)
    workspace?.reset()
    namedRevision=null
    renderUI.reset()
    $('#dialog').close()
    line.cancel()
    filename = nameOf(name)
    notice('Model obert. ' + nativeHistoryMessage(openedNativeHistory))
    changed([])
    views.fit()
    if (model.graphText() && studio) {
      studio.fitOnPreview = true
      studio.editor.show(true)
      requestAnimationFrame(() => studio.editor.fit())
    }
    const partial = [...views.items.values()].filter((it) => it.data.partial).length
    if (partial) notice('Visualització parcial de ' + partial + ' objecte(s). La geometria es conserva.')
    return true
  }
  async function importModel(bytes,name,modified,rootToken=null,preserveWorksession=false) {
    const promotedToken=preserveWorksession ? rootToken : null
    const finishLinked=async()=>{
      linkedReady20=resolveLinked20(rootToken,bytes).catch(e=>notice(e.message,true))
      await linkedReady20
    }
    const header = new TextDecoder().decode(bytes.subarray(0,32))
    const sliceKernel = async()=>{
      const records=nativeNurbsRecords(bytes)
      if (records.some(({record})=>record.cmd==='ExtractClippingSlices'))
        await Promise.all([prepareSubD(true),loadGoldSolidKernel().catch(()=>{})])
      else if(records.some(({record})=>record.cmd==='Loft'&&record.args[0]==='straight'&&record.inputs.length>2))
        await prepareSubD(true)
    }
    if (/^3D Geometry File Format\s+90$/.test(header)) {
      const previousDocument=model.doc, previousRevision=model.revision
      const namedStyleSource = hasNamedSectionStyles(bytes) ? bytes : null
      const working = namedStyleSource
        ? await detachNamedSectionStyles(bytes,transferSectionStyles,nativeLayoutSignatures) : bytes
      const converted = await readModel9(working,nativeLayoutSignatures)
      await sliceKernel()
      if(model.doc!==previousDocument||model.revision!==previousRevision)
        throw Error('El model actiu ha canviat mentre s’obria el 3DM. Torna-ho a provar.')
      openBytes(converted.bytes,name,working,promotedToken)
      try {
        await verifyEditable9(working,model.bytes(),nativeLayoutSignatures)
        source9 = { bytes, revision:model.revision }
        model.namedSectionStyles = namedStyleSource
        if (namedStyleSource) await loadNamedBoundaryReport(namedStyleSource).ready
        workspace?.setSaved(modified)
        notice(['Model 3DM 9 obert.',nativeHistoryMessage(openedNativeHistory),...converted.warnings].join(' '))
      } catch {
        filename = nameOf(name).replace(/\.3dm$/i,'') + ' (v8).3dm'
        nativeState()
        notice(['Còpia editable en 3DM v8. L’original conserva totes les dades.',...converted.warnings].join(' '))
      }
      await Promise.all([prepareDisplayMeshes(),namedRead,studio?.preparedGraph])
      await finishLinked()
      return source9 ? 'document' : 'copy'
    }
    const previousDocument=model.doc, previousRevision=model.revision
    await sliceKernel()
    if (model.doc!==previousDocument || model.revision!==previousRevision)
      throw Error('El model actiu ha canviat mentre s’obria el 3DM. Torna-ho a provar.')
    openBytes(bytes,name,bytes,promotedToken)
    workspace?.setSaved(modified)
    await Promise.all([prepareDisplayMeshes(),namedRead,studio?.preparedGraph])
    await finishLinked()
    return 'document'
  }
  async function exportModel9() {
    try {
      const doc=model.doc, name=filename
      const report=openedNativeHistory
      const bytes=assertPreservedNativeHistory(report,await writeDocument9(await bytesWithNativeViews(),model.namedSectionStyles))
      if (doc===model.doc) studio.saveFile(bytes,name.replace(/\.3dm$/i,'')+'-v9.3dm','3dm')
    } catch(e) { notice(e.message,true) }
  }
  function reset() {
    closeBlockEditor()
    clearLinked20()
    source9 = undefined
    pendingSavePromotion = undefined
    openedNativeHistory=undefined
    sculpt.close(false)
    book.stop()
    line.cancel()
    model.newDocument()
    portableReadFailure=null
    if(portableLayouts)nativeLayoutsReady=Promise.resolve()
    desktopDocumentGeneration++
    setNativePages(model,[])
    standardDrawingLayers(model)
    closeGoldDetail(views);views.stopGoldPick?.();views.meshConstraint=null
    edges17.reset();overlay.modes.clear();overlay.edgeIds=[];overlay.invalidate();views.draft=null;selected.clear();changedIds=[];previousIds=[];selectionHistory.clear();cancelVisibleSelection?.();cancelVisibleSelection=null
    views.surfaceAnalysis = new CadSurfaceAnalysis(model)
    workspace?.reset()
    namedRevision=null
    renderUI.reset()
    $('#dialog').close()
    filename = 'Sense títol.3dm'
    message = ''
    error = false
    changed([])
    views.fit()
    return true
  }
  function documentBytes() {
    if(blockEditor)throw Error('Aplica o cancel·la l’edició del bloc abans de desar el document.')
    if (source9 && model.revision===source9.revision) return source9.bytes
    const styleSource=model.namedSectionStyles
    if (styleSource && styleOnlyRevisions.get(styleSource)===model.revision)
      return assertPreservedNativeHistory(openedNativeHistory,styleSource)
    const bytes=bytesWithNativeViews()
    const namedStyleSource=model.namedSectionStyles
    const copies=new Map(model.sectionStyleCopies)
    const report=openedNativeHistory
    const verify=data=>assertPreservedNativeHistory(report,data)
    if(source9 || namedStyleSource) return Promise.resolve(bytes).then(data=>writeDocument9(data,namedStyleSource,copies)).then(verify)
    return bytes instanceof Promise?bytes.then(verify):verify(bytes)
  }
  const documentVersion = () => source9 || model.namedSectionStyles ? 9 : 8
  function saveAsDialog() {
    const opened=model.doc, generation=desktopDocumentGeneration, current=documentVersion()
    const form=node('form','formrow'), label=node('label','','Format del model')
    const select=node('select'), help=node('p'), submit=node('button','primary','Continua…')
    select.id='save-as-format'
    help.id='save-as-format-help'
    help.setAttribute('role','status')
    select.setAttribute('aria-describedby',help.id)
    select.add(new Option('3DM v8 (Rhino 8 o posterior)','8'))
    select.add(new Option('3DM v9 (Rhino 9)','9'))
    select.options[0].disabled=current===9
    select.value=String(current)
    const describe=()=>{
      help.textContent=current===9
        ? 'El model actiu és v9. No es pot desar en v8 sense arriscar la pèrdua de dades exclusives de v9.'
        : select.value==='9'
          ? 'Desa en un fitxer nou. Els desaments següents mantindran la versió v9; Rhino 8 no el podrà obrir.'
          : 'El fitxer nou mantindrà el format v8.'
    }
    label.append(select)
    form.append(label,help,submit)
    const panel=dialog('Desa com a…',form)
    select.onchange=describe
    describe()
    select.focus()
    form.onsubmit=event=>{
      event.preventDefault()
      const version=Number(select.value)
      if(![8,9].includes(version) || (version===8 && documentVersion()===9)){
        help.textContent='Tria una versió compatible. No s’ha desat cap fitxer.'
        return
      }
      panel.close()
      if(opened!==model.doc || generation!==desktopDocumentGeneration || current!==documentVersion()){
        notice('El model actiu ha canviat. No s’ha desat cap fitxer.',true)
        return
      }
      void save(true,version)
    }
  }
  async function save(as, version=documentVersion()) {
    const revision = model.revision, opened = model.doc, generation = desktopDocumentGeneration
    const promote = version===9 && documentVersion()===8
    const protectedHistory=openedNativeHistory
    const saveName=promote ? filename.replace(/\.3dm$/i,'')+'-v9.3dm' : filename
    let data
    try {
      if (version===8 && documentVersion()===9)
        throw Error('No es pot desar aquest model v9 com a 3DM v8.')
      data = await documentBytes()
      if (promote) data=assertPreservedNativeHistory(protectedHistory,await writeDocument9(data,null,new Map()))
      if (layoutArchiveVersion(data)!==version*10)
        throw Error('La versió del fitxer no coincideix amb la triada. No s’ha desat cap fitxer.')
    } catch (e) { notice(e.message,true); return }
    if (opened!==model.doc || generation!==desktopDocumentGeneration || (promote && revision!==model.revision)) {
      notice('El model ha canviat durant la preparació. No s’ha desat cap fitxer.',true)
      return
    }
    if (promote) pendingSavePromotion={data,revision,generation}
    if (post('save', { bytes: encode(data), name: saveName, saveAs: as, revision, generation, promote })) return
    const a = node('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
    a.download = saveName
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    saved(saveName, revision, promote)
  }
  function saved(name, revision, promote=false) {
    if (promote && pendingSavePromotion?.revision===revision &&
        pendingSavePromotion.generation===desktopDocumentGeneration) {
      source9={bytes:pendingSavePromotion.data,revision}
      pendingSavePromotion=undefined
    }
    filename = nameOf(name)
    model.savedRevision = revision
    workspace?.setSaved(Date.now())
    notice('Model desat.')
    nativeState()
    return !model.dirty
  }
  function closeBlockEditor() {
    blockEditor?.bar.remove()
    blockEditor=null
  }
  function openBlockEditor(id) {
    if(blockEditor)throw Error('Aplica o cancel·la l’edició del bloc actual.')
    const bridge=globalThis.webkit?.messageHandlers?.workflowModel20
    if(!bridge)throw Error('L’edició de blocs necessita el nucli de macOS.')
    const session=beginBlockEdit20(model,id)
    const bar=node('section')
    bar.id='block-editor'
    bar.setAttribute('aria-label','Edició del bloc')
    const apply=node('button','primary','Aplica al bloc'), cancel=node('button','','Cancel·la')
    const add=node('button','','Afegeix del model…'), extract=node('button','','Separa la selecció')
    const buttons=[add,extract,apply,cancel]
    for(const button of buttons)button.type='button'
    bar.append(node('span','','Bloc · '+session.name),...buttons)
    blockEditor={session,bar}
    $('.commandbar').after(bar)
    changed([])
    $('#command').focus()
    add.onclick=()=>safely(()=>{
      const available=availableBlockEditObjects20(model,session)
      if(!available.length)throw Error('No hi ha objectes del model disponibles.')
      const layerNames=new Map(model.layerList().map(layer=>[layer.id,layer.name]))
      form18({dialog,notice},'Afegeix objectes al bloc',available.map(row=>[
        row.name+' · '+(layerNames.get(row.layerId) ?? row.kind),'checkbox',false,
      ]),(...checked)=>changed(addBlockEditObjects20(model,session,available.filter((_,index)=>checked[index]).map(row=>row.id))))
    })
    extract.onclick=()=>safely(()=>{
      changed(extractBlockEditObjects20(model,session,[...selected]))
      notice('La selecció quedarà al model quan apliquis l’edició.')
    })
    cancel.onclick=()=>safely(()=>{
      cancelBlockEdit20(model,session)
      closeBlockEditor()
      changed([id])
    })
    apply.onclick=async()=>{
      for(const button of buttons)button.disabled=true
      try {
        const selection=await applyBlockEdit20(model,session,request=>bridge.postMessage(request))
        closeBlockEditor()
        changed(selection)
        notice('Definició de bloc actualitzada.')
      } catch(error) {
        notice(error.message,true)
      } finally {for(const button of buttons)button.disabled=false}
    }
  }
  function goldAction(key) {
    const h={model,views,studio,dialog,notice,changed,post,select,decode,openBytes,reset,ids:()=>[...selected],filename:()=>filename}
    closeGoldDetail(views);views.stopGoldPick?.()
    return openGoldDetail(key,h) || openGoldAction(key,h)
  }
  function action(cmd) {
    if(extraViewAction(cmd,{views,model,select,ids:()=>[...selected],changed,dialog,post,decode,notice,goldAction}))return
    if(cmd==='DraftAngleAnalysis'||cmd==='DraftAngleAnalysisOff')return goldAction(cmd.endsWith('Off')?'draftOff':'draft')
    if (['SculptBrush','SurfaceGemGuide','SurfaceProngGuide'].includes(cmd)) return sculpt.open(cmd)
    if (workspace?.action(cmd) || namedAction(cmd) || book.action(cmd)) return
    const display = /^(Wireframe|Shaded|Ghosted|XRay|Arctic|Monochrome|Rendered|Raytraced)(All)?$/.exec(cmd)
    if (display) return views.setDisplayMode(display[1],Boolean(display[2]))
    if (cmd==='FourDefaultViews'||cmd==='FourDefaultViewsExtents') return views.fourDefault(cmd==='FourDefaultViewsExtents')
    const panels = {LayersPanel:'layers',ObjectsPanel:'objects',PropertiesPanel:'properties',MaterialsPanel:'materials'}
    if (panels[cmd]) return workspace.pickPanel(panels[cmd])
    if (cmd==='SelectionFilterPanel') return workspace.filterDialog()
    if (cmd==='ViewCaptureToFile') {
      const bytes=decode(views.capturePNG())
      return studio.saveFile(bytes,filename.replace(/\.3dm$/i,'')+'-vista.png','png')
    }
    const direction = /^View(World|CPlane)(Top|Bottom|Front|Back|Right|Left|Perspective)$/.exec(cmd)
    if (direction) return views.orient(direction[2],direction[1]==='CPlane')
    switch (cmd) {
      case 'ThemeDark':
      case 'ThemeLight':
      case 'ThemeSystem': {
        if (cmd === 'ThemeSystem') localStorage.removeItem('traca.theme')
        else localStorage.setItem('traca.theme',cmd === 'ThemeDark' ? 'dark' : 'light')
        applyTheme()
        return
      }
      case 'Export3dm9': return exportModel9()
      case 'SceneLight': return lightPanel({model,views,dialog,changed})
      case 'PreviewMaterials':
        views.settings.materials = !views.settings.materials
        if(views.settings.materials && !views.views.find(v=>v.name===views.active).shade) views.setDisplayMode('Shaded')
        views.select(selected)
        return
      case 'ZoomIn':
      case 'ZoomOut': {
        viewportZoomStep(views, cmd === 'ZoomIn' ? 0.75 : 1 / 0.75)
        return
      }
      case 'UIZoomIn':
      case 'UIZoomOut':
      case 'UIZoomReset': {
        const cur = loadAccessibilityPrefs()
        const uiScale = stepUiScale(
          cur.uiScale,
          cmd === 'UIZoomIn' ? 1 : cmd === 'UIZoomOut' ? -1 : 0,
        )
        applyAccessibilityPreferences({ ...cur, uiScale }, { doc: document, views, post })
        notice(t('uiScale') + ' · ' + uiScale + '%')
        return
      }
      case 'KeyboardCursor': {
        const on = toggleKeyboardCursor(views)
        notice(t(on ? 'kbdCursorOn' : 'kbdCursorOff'))
        return
      }
      case 'KeyboardShortcuts': {
        openShortcutsDialog({ dialog, doc: document })
        return
      }
      case 'ZoomActiveExtents': return views.fit(true)
      case 'ZoomSelected': return views.fit(true,true)
      case 'ZoomAllSelected': return views.fit(false,true)
      case 'Render': return renderUI.open()
      case 'Alerter': return alerter.show(dialog,()=>post('alerterChooseSound'))
      case 'Worksession': return refreshWorksession=worksessionPanel({
        session:worksession,title:filename,dialog,attach:chooseWorksession,notice,
        open:()=>post('worksessionOpen'),
        save:()=>post('worksessionSave',{entries:worksession.layerSettings()}),
        activate:token=>post('worksessionActivate',{token}),
      })
      case 'WorksessionAttach': return chooseWorksession()
      case 'WorksessionOpen': return post('worksessionOpen')
      case 'WorksessionSave': return post('worksessionSave',{entries:worksession.layerSettings()})
      case 'RenderMaterial': return materialPanel({model,ids:[...selected],dialog,changed})
      case 'NewLayer': return layerForm()
      case 'OpenGraph': return studio.pick('graph')
      case 'Grasshopper2':
        if (!studio.editor.visible) studio.reload()
        studio.editor.show(true)
        return

      case 'Grasshopper':
        if(!studio.editor.visible)studio.reload()
        studio.editor.show(!studio.editor.visible)
        return
      case 'Connectors':
        studio.manager()
        return
      case 'Import':
        studio.pick('all')
        return
      case 'Export':
        studio.exportDialog()
        return
      case 'Select':
        select([])
        return
      case 'PointsOn': {
        const ids = [...selected]
        if (ids.length !== 1) throw Error('Selecciona un objecte amb punts de control.')
        if (!model.controlPoints(ids[0]).length) {
          if (!edges17.showSurfaceControls(ids[0])) throw Error('Selecciona un objecte amb punts de control.')
          controlId=null
          views.controls=null
          views.draw()
          return
        }
        controlId = ids[0]
        controlIndex = 0
        renderSide()
        views.draw()
        return
      }
      case 'PointsOff':
        edges17.entries.clear();edges17.invalidate()
        overlay.clearGrips()
        controlId = null
        views.controls = null
        renderSide()
        views.draw()
        return
      case 'SelAll':
        select(
          model
            .entries()
            .filter((i) => i.visible && !i.locked)
            .map((i) => i.id),
        )
        return
      case 'SelNone':
        select([])
        return
      case 'Undo':
      case 'Redo':
        if (sculpt.active) return sculpt.undo(cmd==='Redo')
        const layoutRevision=savedLayoutRevision(model)
        if (model.undo(cmd === 'Redo')) {
          if (layoutRevision!==savedLayoutRevision(model)) nativeLayoutsReady=loadNativeLayouts(model.bytes())
          message = cmd === 'Undo' ? 'Canvi desfet.' : 'Canvi refet.'
          changed([])
        }
        return
      case 'ZoomExtents':
        views.fit()
        return
      case 'MaxViewport':
        views.maximize(views.active)
        return
      case '4View':
        if (views.arrangement.custom || views.arrangement.floating.size) {
          views.fourDefault()
          return
        }
        if (views.single) views.maximize(views.single)
        return
      case 'New':
        if (!post('new') && (!model.dirty || window.confirm('Descarta els canvis del document actual?')))
          reset()
        return
      case 'Open':
        if (
          !post('open') &&
          (!model.dirty || window.confirm('Descarta els canvis del document actual?'))
        )
          $('#filepick').click()
        return
      case 'Save': return void save(false)
      case 'SaveAs': return saveAsDialog()
      case 'Help':
        catalog()
        return
      case 'History':
        historyDialog()
        return
    }
  }
  line = new CommandLine(model, manifold, {
    sectionBoundaries,
    rui18: () => ({
      views, workspace, studio, dialog, notice, changed, select, action, post, decode, openBytes, catalog, renderUI, windowLayouts,
      openBlockEditor, showBoxEdit,
      loadLayouts:()=>nativeLayoutsReady,
      readLayoutTemplate:layoutRequest?readLayoutTemplate:undefined,importLayouts:layoutRequest?importLayouts:undefined,
      copyNamedSectionObjects:layoutBridge?writeDocument9:undefined,
      pasteNamedSectionObjects:layoutBridge?pasteNamedSectionObjects:undefined,
      purgeArchive:layoutBridge?purgeArchive:undefined,
      changeLayoutSpace:layoutRequest?changeLayoutSpace:undefined,
      namedStyles:namedStyleRequest?namedStyles:undefined,changeNamedStyle:namedStyleRequest?changeNamedStyle:undefined,
      createNamedStyle:namedStyleRequest?createNamedStyle:undefined,assignNamedStyle:namedStyleRequest?assignNamedStyle:undefined,
      exportLayouts:layoutRequest?exportLayouts:undefined,portableLayoutExport:!!portableLayouts,
      layoutExportVersion:()=>source9||model.namedSectionStyles?'9':'8',
      reloadNamedViews:async()=>{namedRead=loadNamedViews(model,archiveKernel,nativeLayoutsReady);await namedRead;namedTabs(true)},
      highlightLayers:ids=>{workspace.pickPanel('layers');layerUI.highlightObjects(ids)},
      linkedBlocks20:async()=>{await linkedReady20;return linkedModels20},
      updateLinkedBlocks20,
      filename: () => filename, documentBytes, line: () => line, history: () => [...history],
    }),
    ids: () => [...selected],
    select,
    pick,
    view: () => views.active,
    axes: (name) => views.axes(name),
    namedPlanePicker(mode, records, pickPlane) {
      const choose=(name, view)=>safely(()=>pickPlane(name,view))
      if (mode==='selectinviewport') return views.showNamedPlanePicker(records,choose)
      const form=node('form','formrow'), list=node('select')
      list.setAttribute('aria-label','Pla de construcció desat')
      for (const {name} of records) list.add(new Option(name,name))
      form.append(list,node('button','','Selecciona'))
      const panel=dialog('Plans de construcció desats',form)
      form.onsubmit=event=>{
        event.preventDefault()
        panel.close()
        choose(list.value)
      }
      list.focus()
      return ()=>{if (panel.open && panel.contains(form)) panel.close()}
    },
    remapTarget(mode, name) {
      const world = worldConstructionPlane(name)
      if (mode === 'cplane') {
        if (world) return world
        const read = () => planeFromObject(model, 'NamedCPlaneRestore', [name], views.axes())
        return model.subdKernel ? read() : Promise.resolve(prepareSubD(true)).then(read)
      }
      const key = name.toLocaleLowerCase()
      const view = views.views.find(v => [v.name, v.title.textContent].some(
        value => value?.toLocaleLowerCase() === key,
      ))
      if (view) return view.axes
      if (world) return world
      const saved = savedViewConstructionPlane(model, name)
      if (saved) return saved
      if (!layoutBridge) throw Error('La lectura del pla de la vista desada necessita l’app de macOS.')
      return readNativeLayouts(model.bytes()).then(report => {
        const found = report.namedViewPlanes?.find(item => item.name.toLocaleLowerCase() === key)
        if (!found) throw Error('No hi ha cap vista llegible amb aquest nom.')
        return found.plane
      })
    },
    viewProjection: (name) => views.viewProjection(name),
    viewDimensions: (name) => {
      const v = views.views.find((candidate) => candidate.name === name)
      return [v?.width || 640, v?.height || 480]
    },
    screenPoint:(name,p)=>{const v=views.views.find(it=>it.name===(name||views.active));const q=views.screen(v,p);return [q.x,q.y]},
    lastChangedIds:()=>[...changedIds],
    previousSelection:()=>[...previousIds],
    componentSelection:(cmd,ids,args,opts,v)=>edges17.apply(cmd,ids,args,opts,v),
    selectionCommand: cmd=>{
      if(cmd==='ClearUndoSelection'){selectionHistory.clear();return true}
      if(cmd==='SelVisible'){
        cancelVisibleSelection?.()
        notice('Arrossega una finestra sobre les superfícies visibles.')
        cancelVisibleSelection=selectVisibleArea(views,ids=>{cancelVisibleSelection=null;if(ids)select([...selected,...ids])},msg=>notice(msg,true))
      }else {
        const ids=selectionHistory.restore(cmd==='RedoSelection',selected)
        if(ids)select(ids,false)
      }
      return true
    },
    surfaceAnalysis: (cmd, ids, args, options) => {
      const result = views.surfaceAnalysis.apply(cmd, ids, args, options)
      views.draw()
      return result
    },
    cadOverlay:(cmd,ids,args,opts)=>{
      const revision=model.revision,result=overlay.apply(cmd,ids,args,opts)
      if(model.revision!==revision)changed(ids)
      views.focusPoints(result.focus);views.draw();return result.handled
    },

    viewport: (cmd,args) => {
      if (cmd==='GridSpacing' || cmd==='SnapSizeAll' || cmd==='ViewRotateIncrement') {
        const value=Number(args[0])
        if(!Number.isFinite(value)||value<=0) throw Error('Cal un valor positiu.')
        if(cmd==='ViewRotateIncrement') views.rotationIncrement=360/value
        else if(cmd==='SnapSizeAll') {
          for(const view of views.views) view.snapSpacing=value
          views.draw()
        }
        else {
          const v=views.views.find(v=>v.name===views.active)
          v.gridSpacing=value;v.gridKey=null;views.draw()
        }
        return true
      }
      return namedAction(cmd,args) || executeWalkAbout(views,cmd,args) || executeViewport(views,cmd,args)
    },
    warmKernel: () => prepareSubD(true),
    alerter,
    screenNormal: name => {
      const v=views.views.find(view=>view.name===name)
      return v?.camera.isOrthographicCamera ? v.camera.getWorldDirection(v.center.clone()).toArray() : null
    },
    notice,
    log,
    update,
    guide: (p) => views.guide(p),
    changed,
    action,
  })
  function submit(text) {
    message = ''
    error = false
    if(cancelVisibleSelection){cancelVisibleSelection();cancelVisibleSelection=null}
    if(text.trim() && !['Undo','Redo','Save','SaveAs'].includes(text.trim())) {
      closeGoldDetail(views)
      views.stopGoldPick?.()
      if(sculpt.active)sculpt.close()
    }
    if (text.trim()) {
      inputHistory.push(text)
      historyIndex = inputHistory.length
    }
    return safely(() => {
      if (['CancelAndDeselect','CancelModelDisplays'].includes(text.trim())) {
        line.cancel(true,false)
        if(text.trim()==='CancelModelDisplays'){
          action('PointsOff')
          for(const cmd of ['CurvatureGraphOff','ShowDirOff','ShowEndsOff','ShowEdgesOff'])overlay.apply(cmd)
          for(const cmd of ['ZebraOff','EMapOff','CurvatureAnalysisOff','ThicknessAnalysisOff'])views.surfaceAnalysis.apply(cmd)
          views.draw()
        }
        select([])
      }
      else if (['NamedViewsPanel','NamedViewTabsToggle','LayersPanel','ObjectsPanel','PropertiesPanel','MaterialsPanel','SelectionFilterPanel','ViewCaptureToFile','NewLayer','OpenGraph','RenderMaterial','Export3dm9','SceneLight','PreviewMaterials','ThemeDark','ThemeLight','ThemeSystem','ZoomIn','ZoomOut','ZoomActiveExtents','ZoomSelected','ZoomAllSelected','UIZoomIn','UIZoomOut','UIZoomReset','KeyboardCursor','KeyboardShortcuts'].includes(text.trim())) action(text.trim())
      else if (!studio?.command(text.trim())) line.input(text)
      update()
      return true
    })
  }
  workspace=workspaceControls({model,views,ids:()=>[...selected],dialog,changed,notice,update,panelState:nativeState,panelChanged:()=>boxEdit.refresh()})
  workspace.snapChanged()
  const toolbars = makeToolbars(submit)
  const windowLayouts = makeWindowLayouts({closeToolbarMenu:toolbars.close,workspace,views,dialog,notice})
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]')
    if (b) {
      submit(b.dataset.cmd)
      if (!$('#dialog').open && b.dataset.cmd !== 'Grasshopper')
        $('#command').focus({ preventScroll: true })
    }
    const toggle = e.target.closest('[data-toggle]')
    if (toggle) {
      const k = toggle.dataset.toggle
      views.settings[k] = !views.settings[k]
      workspace.snapChanged()
    }
  })
  $('#console').onsubmit = (e) => {
    e.preventDefault()
    const s = $('#command').value
    $('#command').value = ''
    submit(s)
  }
  function keyboardNudge(e) {
    if (line.current || $('#dialog').open) return null
    const target=e.target
    if (target.closest?.('#graph-workbench,[contenteditable=true]')) return null
    if (target.matches?.('input,select,textarea') && (target!==$('#command') || target.value)) return null
    return nudgeStroke(workspace.nudge,e,views.views.find(view=>view.name===views.active))
  }
  function applyNudge({axis,amount,axes,local}) {
    const components=edges17.nudge(axis,amount,axes,local)
    if (components) changed(components)
    else if (controlId) {
      const position=model.controlPoints(controlId)[controlIndex]
      const direction=local ? model.withObject(controlId,(g,_,keep)=>{
        if (!(g instanceof model.r.Curve)) return axes[axis]
        return curveControlFrame(keep(g.toNurbsCurve()),controlIndex,axes.n)[axis]
      }) : axes[axis]
      model.change(()=>model.setControl(controlId,controlIndex,V.add(position,V.mul(direction,amount))))
      changed()
    } else {
      model.change(()=>model.modify('Move',[...selected],[[0,0,0],V.mul(axes[axis],amount)],axes))
      changed()
    }
    notice('Desplaçament · '+amount+' '+model.units)
  }
  const keyboardWalk = e => !e.defaultPrevented && !e.altKey && !e.metaKey && !e.ctrlKey &&
    !e.shiftKey && !line.current && !$('#dialog').open && walkKey(views,e.key)
  $('#command').onkeydown = (e) => {
    if (!e.target.value && keyboardWalk(e)) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (!e.target.value && e.key === '?' && !line.current && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      e.stopPropagation()
      action('KeyboardShortcuts')
      return
    }
    if (!e.target.value && views.keyboardCursor?.on && !e.altKey && !e.metaKey) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        moveKeyboardCursor(views, e.key, { fast: e.shiftKey, fine: e.ctrlKey })
        return
      }
      if (e.key === 'Enter' && line.current && !line.current.collect) {
        const pt = syncKeyboardCursorWorld(views)
        if (pt) {
          e.preventDefault()
          e.stopPropagation()
          submit(pt.join(','))
          return
        }
      }
      if (e.key === ' ' && (!line.current || line.current.collect)) {
        const v = views.views.find((it) => it.name === views.active)
        if (v) {
          e.preventDefault()
          e.stopPropagation()
          views.prepareCamera(v)
          const id = views.hit(v, { x: views.keyboardCursor.x, y: views.keyboardCursor.y })
          if (id) pick(id, Boolean(line.current?.collect || e.shiftKey))
          else if (!e.shiftKey && !line.current?.collect) select([])
          return
        }
      }
    }
    if ((selected.size || edges17.hasSelectedControls()) && keyboardNudge(e)) return
    if (!e.altKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      historyIndex = Math.max(
        0,
        Math.min(inputHistory.length, historyIndex + (e.key === 'ArrowUp' ? -1 : 1)),
      )
      e.target.value = inputHistory[historyIndex] || ''
    }
  }
  document.addEventListener('keydown', (e) => {
    if ($('#dialog').open) return
    if (e.key === 'F6') {
      e.preventDefault()
      cycleLandmarkRegion(document, e.shiftKey)
      return
    }
    if (e.key === 'F4') {
      e.preventDefault()
      action('KeyboardCursor')
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.altKey) {
      if (e.key === '=' || e.key === '+') { e.preventDefault(); action('UIZoomIn'); return }
      if (e.key === '-' || e.key === '_') { e.preventDefault(); action('UIZoomOut'); return }
      if (e.key === '0') { e.preventDefault(); action('UIZoomReset'); return }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '/') {
      e.preventDefault()
      action('KeyboardShortcuts')
      return
    }
    if (e.target.closest('#graph-workbench') && !e.metaKey && !e.ctrlKey) return
    const editTarget = e.target.matches('input,select,textarea') || e.target.isContentEditable
    const emptyCommand = e.target === $('#command') && !e.target.value
    if ((!editTarget || emptyCommand) && !e.target.closest('#graph-workbench') && !e.target.closest('[role=menu]')) {
      const shortcut=principalKeyCommand(e)
      if(shortcut){e.preventDefault();submit(shortcut);return}
    }
    if (!editTarget && !e.target.isContentEditable && keyboardWalk(e)) { e.preventDefault();return }
    if (
      e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      (!editTarget || emptyCommand) &&
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
    ) {
      if (cameraKeyStep(views, e.key, { panOnly: e.shiftKey })) {
        e.preventDefault()
        return
      }
    }
    if ((!editTarget || emptyCommand) && !e.altKey && !e.metaKey && !e.ctrlKey) {
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        const factor = e.key === 'PageUp' ? (e.shiftKey ? 0.92 : 0.8) : e.shiftKey ? 1 / 0.92 : 1.25
        if (viewportZoomStep(views, factor) !== null) {
          e.preventDefault()
          return
        }
      }
    }
    if (views.keyboardCursor?.on && (!editTarget || emptyCommand) && !e.altKey && !e.metaKey) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault()
        moveKeyboardCursor(views, e.key, { fast: e.shiftKey, fine: e.ctrlKey })
        return
      }
      if (e.key === ' ' && !editTarget && (!line.current || line.current.collect)) {
        const v = views.views.find((it) => it.name === views.active)
        if (v) {
          e.preventDefault()
          views.prepareCamera(v)
          const id = views.hit(v, { x: views.keyboardCursor.x, y: views.keyboardCursor.y })
          if (id) pick(id, Boolean(line.current?.collect || e.shiftKey))
          else if (!e.shiftKey && !line.current?.collect) select([])
          return
        }
      }
    }
    const movement=keyboardNudge(e)
    if (movement && (selected.size || edges17.hasSelectedControls())) {
      e.preventDefault()
      safely(()=>applyNudge(movement))
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (views.keyboardCursor?.on && !line.current) {
        toggleKeyboardCursor(views, false)
        notice(t('kbdCursorOff'))
        return
      }
      book.stop()
      if (!editTarget || emptyCommand) { line.cancel(true,false); select([]) }
      else line.cancel(true)
      $('#command').value = ''
      return
    }
    if (e.metaKey || e.ctrlKey) {
      if (e.key === '=' || e.key === '+') {
        e.preventDefault()
        viewportZoomStep(views, e.shiftKey ? 0.92 : 0.75)
        return
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        viewportZoomStep(views, e.shiftKey ? 1 / 0.92 : 1 / 0.75)
        return
      }
      if ((e.key === '0' || e.key === ')' || e.code === 'Digit0') && e.shiftKey && !e.altKey) {
        e.preventDefault()
        submit('ZoomSelected')
        return
      }
      if (!editTarget || emptyCommand) {
        if (['1', '2', '3', '4'].includes(e.key) && !e.shiftKey) {
          e.preventDefault()
          cycleActiveViewport(views, Number(e.key) - 1, true)
          update()
          return
        }
      }
      if (editTarget && e.target !== $('#command')) return
      const map = {
          s: e.shiftKey ? 'SaveAs' : 'Save',
          o: 'Open',
          n: 'New',
          z: e.shiftKey ? 'Redo' : 'Undo',
          a: 'SelAll',
        },
        cmd = map[e.key.toLowerCase()]
      if (cmd) {
        e.preventDefault()
        submit(cmd)
      }
      return
    }
    if (editTarget || e.target.closest('.named-plane-marker') && ['Enter',' '].includes(e.key)) return
    if (e.key === '?' && !line.current) {
      e.preventDefault()
      action('KeyboardShortcuts')
      return
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault()
      if (selected.size) submit('Delete')
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      submit('')
      return
    }
    if (e.key.length === 1 && !e.altKey) {
      e.preventDefault()
      $('#command').focus()
      $('#command').value = e.key
    }
  })
  $('#command').addEventListener('keydown', (e) => {
    if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      !e.target.value &&
      selected.size &&
      !line.current
    ) {
      e.preventDefault()
      submit('Delete')
    }
  })
  $('#filepick').onchange = async (e) => {
    const item = e.target.files[0]
    try {
      if (item) await importModel(new Uint8Array(await item.arrayBuffer()), item.name, item.lastModified)
    } catch (err) {
      notice(err.message, true)
    } finally {
      e.target.value = ''
    }
  }
  const extraPanels=$('#panel-extras'), morePanels=$('#panel-more')
  function closePanels() {
    extraPanels.hidden = true
    morePanels.setAttribute('aria-expanded','false')
  }
  morePanels.onclick = () => {
    extraPanels.hidden = !extraPanels.hidden
    morePanels.setAttribute('aria-expanded', String(!extraPanels.hidden))
    if (!extraPanels.hidden) extraPanels.querySelector('button').focus()
  }
  extraPanels.onclick = closePanels
  document.addEventListener('pointerdown', e=>{
    if (!extraPanels.contains(e.target) && !morePanels.contains(e.target)) closePanels()
  })
  extraPanels.onkeydown=e=>{if (e.key==='Escape') {closePanels();morePanels.focus()}}
  $('#panel-display').onclick = () => document.querySelector('.viewport.active .vmode')?.click()
  $('#addlayer').onclick = () => layerForm()
  layerUI=layerControls({model,edit,select,render:renderSide,form:layerForm,dialog,safely})
  $('#close-dialog').onclick = () => $('#dialog').close()
  $('#command').disabled = false
  const renderUI = renderPanel({ model, views, dialog, post, notice, alerter, filename: () => filename })
  studio = new Workbench({
    refreshTools:registry=>{toolbars.refresh(registry);windowLayouts.refresh()},
    goldAction,
    model,
    views,
    post,
    encode,
    dialog,
    notice,
    changed,
    ids: () => [...selected],
    filename: () => filename,
    openModel: async (bytes, name) => Boolean(await importModel(bytes,name)),
    submit,
    run: (step) => line.input(step),
    cancel: () => line.cancel(),
  })
  window.traca = {
    macMenuScript: script => safely(() => studio.menuScript(script)),
    macMenuToggle20:cmd=>{
      const modal=$('#dialog')
      if(modal.open && modal.dataset.menuPanel===cmd){modal.close();return true}
      const result=submit(cmd)
      if(modal.open)modal.dataset.menuPanel=cmd
      return result
    },
    macModelShortcut: cmd => {
      const field=document.activeElement
      const edit=field?.matches('input,select,textarea')||field?.isContentEditable
      if ($('#dialog').open || field?.closest('#graph-workbench, [role=menu]') ||
          (edit && (field!==$('#command') || field.value))) return false
      return submit(cmd)
    },
    macMenuCommand: cmd => {
      const textActions = {SelAll:'selectAll',Cut:'cut',CopyToClipboard:'copy',Paste:'paste',Undo:'undo',Redo:'redo',Delete:'delete'}
      if (textActions[cmd] && document.activeElement?.matches('textarea,input:not([type]),input[type=text],input[type=search],input[type=url],[contenteditable=true]'))
        return document.execCommand(textActions[cmd])
      return submit(cmd)
    },
    renderEvent: renderUI.event,
    alerterSoundSelected: alerter.soundSelected,
    worksessionFiles:async (files,missing=null)=>{
      const failures=await worksession.attach(files,missing)
      if(missing?.length)failures.push('Models no trobats: '+missing.join(', '))
      if(failures.length)notice(failures.join('\n'),true)
      return failures.length===0
    },
    worksessionFormerActive:async files=>{
      const failures=await worksession.attachPreviousActive(files)
      if(failures.length)notice(failures.join('\n'),true)
      return failures.length===0
    },
    worksessionActiveBytes:async ()=>{
      const revision=model.revision, opened=model.doc
      const bytes=await documentBytes()
      if(model.doc!==opened||model.revision!==revision)throw Error('El model ha canviat mentre es desava.')
      return {bytes:encode(bytes),revision}
    },
    raytraceEvent: renderUI.rayEvent,
    viewportTextureEvent: views.viewportTextures.receive,
    viewportTextureRootChanged: ()=>{views.viewportTextures.clear();views.draw()},
    openNativeFile: (s,name,modified,token=null,preserveWorksession=false) => importModel(decode(s),name,modified,token,preserveWorksession),
    relocateLinkedBlocks20: token => {
      if(linkedToken20!==token)linkedReady20=resolveLinked20(token).catch(e=>notice(e.message,true))
    },
    openAux: async (s, name) => {
      try {
        return await studio.importFile(decode(s), name)
      } catch (e) {
        notice(String(e.message || e), true)
        return false
      }
    },
    restoreExtensions: (s) => safely(() => studio.restore(s)),
    graphState: () => ({
      graph: studio.editor.graph,
      errors: Object.fromEntries(studio.editor.solved.errors),
      values: [...studio.editor.solved.results].map(([id, outputs]) => ({ id, outputs })),
      preview: views.graphItems.reduce((n, item) => n + item.count, 0),
      registry: studio.registry.list(),
    }),
    exportMesh: (f, scope) => encode(studio.downloadMesh(f, scope)),
    exportFabrication: async (f, scope) => encode(await studio.downloadFabrication(f, scope)),
    command: submit,
    openBase64: (s, n) => safely(() => openBytes(decode(s), n)),
    openIndependentCopy:async(bytes,name)=>{
      try{await importModel(decode(bytes),name);filename=nameOf(name);model.savedRevision=-1;nativeState();return true}
      catch(e){notice(e.message,true);return false}
    },
    documentRenamed:(name)=>{filename=nameOf(name);nativeState()},
    newDocument: reset,
    newGoldDocument: reset,
    saved,
    notify: (s) => notice(s),
    reportError: (s) => notice(s, true),
    desktopDocumentGeneration: () => desktopDocumentGeneration,
    copyDocumentBytes: async () => encode(await documentBytes()),
    bytes: () => encode(model.bytes()),
    state: () => ({
      archiveVersion: documentVersion(),
      name: filename,
      dirty: model.dirty,
      revision: model.revision,
      units: model.units,
      items: model.entries(),
      references: [...model.worksessionReferences.values()].map(({id,info})=>({
        id,name:info.name,kind:info.kind,color:info.color,locked:info.referenceLocked,
      })),
      layers: model.layerList(),
      selection: [...selected],
      command: line.current?.cmd || null,
      error: lastInputError,
      partial: [...views.items.values()].filter((i) => i.data.partial).length,
      faces: [...views.items.values()].reduce((n, it) => n + it.data.meshes.length, 0),
      view: views.active,
    }),
    selectById: (ids) => select(ids),
  }
  changed([])
  function applyTheme() {
    post('appearance',{theme:updateTheme()})
    views.draw()
  }
  systemAppearance.addEventListener('change', applyTheme)
  window.addEventListener('storage', e => { if (e.key === 'traca.theme' || e.key === null) applyTheme() })
  applyTheme()
  applyTranslations(document)
  applyAccessibilityPreferences(loadAccessibilityPrefs(), {
    doc: document,
    views,
    post,
    persist: false,
  })
  installRovingToolbar($('#tools'), { gridCols: 2 })
  installRovingToolbar($('#layer-tools'), { gridCols: 9 })
  installRovingToolbar($('#render-shortcuts'))
  post('ready')
  document.documentElement.dataset.ready = 'true'
  requestAnimationFrame(()=>prepareSubD(true))
}
boot().catch((err) => {
  const text = 'Error en carregar el motor · ' + String(err.message || err)
  $('#prompt').textContent = text
  $('#prompt').classList.add('error')
  window.bootFailure = text
  post('failure', { message: text })
  console.error(err)
})
