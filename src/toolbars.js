import { principalKeyHints } from './principal-shortcuts.js'
import shippedToolbars from './default-toolbars.json' with { type: 'json' }
const goldLayout = { id: null, empty: [], icons: {}, bars: {} }
import { icon, toolbarGlyph, toolbarColor } from './icons.js'
import { artColumns, artRows, firstCommand, macTabs, mainBar, mainOne, mainTwo, nativeTile, projectToolbar } from './rhino-mac-toolbar.js'
import { commands } from './commands.js'
import { jewelryToolbars, jewelryTools } from './jewelry-tools.js'

const labels = {
  ViewCaptureToFile: 'Desa la vista en PNG',
  MaterialsPanel: 'Materials del document',
  Export3dm9: 'Exporta 3DM v9',
  SceneLight: 'Afegeix un llum',
  ThemeDark: 'Tema fosc',
  ThemeLight: 'Tema clar',
  ThemeSystem: 'Aspecte del Mac',
  PreviewMaterials: 'Materials a la vista',
  ZoomIn: 'Apropa',
  PanBetween: 'Desplaça la vista entre dos punts',
  RotateView: 'Orbita la vista',
  ZoomWindow: 'Encaixa una finestra',
  LayersPanel:'Capes',
  ZoomOut: 'Allunya',
  New: 'Nou',
  Open: 'Obre',
  Save: 'Desa',
  SaveAs: 'Desa com a',
  Undo: 'Desfés',
  Redo: 'Refés',
  Select: 'Selecciona',
  CancelAndDeselect: 'Cancel·la l’ordre i buida la selecció',
  Import: 'Importa',
  Export: 'Exporta malla',
  Help: 'Catàleg',
  History: 'Historial',
  SelAll: 'Selecciona-ho tot',
  SelNone: 'Buida la selecció',
  Invert: 'Inverteix la selecció',
  SelPt: 'Punts',
  SelCrv: 'Corbes',
  SelLine: 'Línies',
  SelClosedCrv: 'Corbes tancades',
  SelOpenCrv: 'Corbes obertes',
  SelMesh: 'Malles',
  SelSrf: 'Superfícies',
  SelExtrusion: 'Extrusions',
  SelPolySrf: 'Polisuperfícies',
  SelClosedMesh: 'Malles tancades',
  SelSubD: 'SubD',
  MaxViewport: 'Amplia la vista',
  '4View': 'Quatre vistes',
  ZoomExtents: 'Encaixa-ho tot',
  ZoomActiveExtents: 'Encaixa la vista',
  ZoomSelected: 'Encaixa la selecció',
  Shaded: 'Ombrejat',
  Wireframe: 'Filferro',
  ShadedAll: 'Ombreja les quatre vistes',
  WireframeAll: 'Filferro a les quatre vistes',
  Grasshopper: 'Graf paramètric',
  Connectors: 'Connectors',
  Render: 'Renderitza',
  RenderMaterial: 'Material',
  OpenGraph: 'Obre un graf',
  NewLayer: 'Crea una capa',
  PointsOn: 'Edita punts',
  PointsOff: 'Amaga punts',
}
const directions = {
  Top: 'Superior',
  Bottom: 'Inferior',
  Front: 'Frontal',
  Back: 'Posterior',
  Right: 'Dreta',
  Left: 'Esquerra',
  Perspective: 'Perspectiva',
}
for (const [id, name] of Object.entries(directions)) {
  labels['ViewWorld' + id] = name
  if (id !== 'Perspective') labels['ViewCPlane' + id] = name + ' del pla C'
}
const byGroup = (s) => Object.keys(commands).filter((id) => commands[id][1] === s)
const selectTypes = [
  'SelAll',
  'SelNone',
  'Invert',
  'SelPt',
  'SelLine',
  'SelCrv',
  'SelClosedCrv',
  'SelOpenCrv',
  'SelSrf',
  'SelPolySrf',
  'SelExtrusion',
  'SelMesh',
  'SelClosedMesh',
  'SelSubD',
]
const groups = {
  Estàndard: [
    'New',
    'Open',
    'Save',
    'Import',
    'Export',
    'Export3dm9',
    'Undo',
    'Redo',
    'Select',
    'SelAll',
    'Delete',
    'MaxViewport',
    '4View',
    'ZoomExtents',
    'Shaded',
    'Wireframe',
    'NewLayer',
    'PointsOn',
    'RenderMaterial',
    'Render',
    'Grasshopper',
    'Help',
  ],
  Vistes: [
    'MaxViewport',
    '4View',
    'ZoomIn',
    'ZoomOut',
    'ZoomExtents',
    'ZoomActiveExtents',
    'ZoomSelected',
    ...Object.keys(directions).map((d) => 'ViewWorld' + d),
    'Shaded',
    'Wireframe',
    'ShadedAll',
    'WireframeAll',
    'ThemeDark',
    'ThemeLight',
    'ThemeSystem',
  ],
  'Plans C': Object.keys(directions)
    .filter((d) => d !== 'Perspective')
    .map((d) => 'ViewCPlane' + d),
  Selecció: selectTypes,
  Corbes: [...byGroup('Dibuix'), ...byGroup('Corbes'), 'PointsOn', 'PointsOff'],
  Superfícies: byGroup('Superfícies'),
  Sòlids: byGroup('Sòlids'),
  Malles: byGroup('Malles'),
  SubD: ['SelSubD', ...byGroup('SubD')],
  Anotació: byGroup('Anotació'),
  Transforma: byGroup('Transformació'),
  Edició: [...byGroup('Edició'), 'NewLayer', 'Undo', 'Redo'],
  Anàlisi: byGroup('Anàlisi'),
  Renderitzat: [
    'Render',
    'RenderMaterial',
    'SceneLight',
    'MaterialsPanel',
    'ViewCaptureToFile',
    'PreviewMaterials',
    'ViewWorldPerspective',
    'ZoomActiveExtents',
    'Shaded',
    'Wireframe',
  ],
  Joieria: [...Object.keys(jewelryTools), 'RenderMaterial', 'Render'],
}
export function toolbarCatalog() {
  return Object.entries(groups).flatMap(([name, items]) =>
    items.map((id) => [id, labels[id] || jewelryTools[id]?.label || commands[id]?.[0] || id, name]),
  )
}
const el = (tag, cls = '') => Object.assign(document.createElement(tag), { className: cls })
const officialId = shippedToolbars.manifest.id
const publicCommands = new Map(shippedToolbars.manifest.commands.map(c => [c.id,c.label]))
const tabInfo = new Map(macTabs.map(t => [t.key,t]))
const sideLayouts = {
  auto: 'Barra de la pestanya', main: 'Principal', first: 'Principal 1 · Main1',
  second: 'Principal 2 · Main2', pair: 'Main1 i Main2', 'public-main-traca': 'Principal de Traça (anterior)',
}
const customSides = new Set(shippedToolbars.manifest.toolbars.filter(b=>/Sidebar$|^Curve Drawing$/.test(b.label)).map(b=>b.id))
const legacyTabs = { Inici:'Estàndard', 'Defineix la vista':'Vistes', Edició:'Estàndard', Anotació:'Dibuix', Renderització:'Renderitzat', Anàlisi:'Corbes' }
const extensionKey = b => b.packageId + ':' + b.id
const titleFor = (label,key) => key && jewelryTools[key] ? jewelryTools[key].tooltip : label

export function makeToolbars(submit) {
  const nav = document.querySelector('#tools'), tabs = document.querySelector('#tool-tabs')
  const actions = document.querySelector('#ribbon-actions'), picker = document.querySelector('#toolbar-picker')
  if (localStorage.getItem('traca.macToolbar18') !== '1') {
    localStorage.setItem('traca.toolbar','Estàndard')
    localStorage.setItem('traca.macToolbar18','1')
  }
  let active = 'Estàndard', extra = [], byKey = new Map(), official = new Map(), registry, menuAnchor
  let sidebar = localStorage.getItem('traca.railLayout') || 'auto'
  if (!Object.hasOwn(sideLayouts,sidebar) && !customSides.has(sidebar)) sidebar='auto'
  let family = localStorage.getItem('traca.jewelryFamily') || 'Totes'
  if (!jewelryToolbars[family]) family = 'Totes'

  const familyTabs = el('div'), menu = el('div','rhino-toolbar-menu')
  familyTabs.id = 'jewelry-families'
  familyTabs.setAttribute('aria-label','Famílies de joieria')
  actions.parentElement.before(familyTabs)
  menu.setAttribute('role','menu')
  menu.hidden = true
  document.body.append(menu)
  function closeMenu(restoreFocus=false) {
    if (menu.hidden) return
    menu.hidden=true
    menuAnchor?.setAttribute('aria-expanded','false')
    if (restoreFocus) menuAnchor?.focus({preventScroll:true})
    menuAnchor=null
  }
  function openMenu(anchor,label,items) {
    closeMenu()
    if (!items.length) return
    menuAnchor=anchor
    anchor.ownerDocument.body.append(menu)
    anchor.setAttribute('aria-expanded','true')
    menu.setAttribute('aria-label',label)
    menu.replaceChildren(...items)
    menu.hidden=false
    const box=anchor.getBoundingClientRect()
    const viewport=anchor.ownerDocument.defaultView
    const left=Math.max(3,Math.min(box.left,viewport.innerWidth-menu.offsetWidth-4))
    const top=box.bottom+menu.offsetHeight+4 < viewport.innerHeight ? box.bottom+1 : Math.max(3,box.top-menu.offsetHeight-1)
    Object.assign(menu.style,{left:left+'px',top:top+'px'})
    menu.querySelector('button:not([disabled])')?.focus({preventScroll:true})
  }
  function menuItem(label,fn,selected) {
    const b=el('button','rhino-toolbar-menu-item')
    b.type='button'; b.textContent=label; b.disabled=!fn
    b.setAttribute('role',selected === undefined?'menuitem':'menuitemradio')
    if (selected !== undefined) b.setAttribute('aria-checked',String(selected))
    b.onclick=e=>{e.stopPropagation();closeMenu();fn?.()}
    return b
  }
  menu.addEventListener('keydown',e=>{
    if (e.key==='Escape') { e.preventDefault(); closeMenu(true); return }
    if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
    e.preventDefault()
    const list=[...menu.querySelectorAll('button:not([disabled])')], pos=list.indexOf(document.activeElement)
    const target=e.key==='Home'?0:e.key==='End'?list.length-1:(pos+(e.key==='ArrowDown'?1:-1)+list.length)%list.length
    list[target]?.focus()
  })
  document.addEventListener('pointerdown',e=>{
    if (!menu.hidden && !menu.contains(e.target) && !menuAnchor?.contains(e.target)) closeMenu()
  })
  window.addEventListener('resize',()=>closeMenu())
  for (const name of ['Totes',...Object.keys(jewelryToolbars)]) {
    const b=el('button')
    b.type='button';b.textContent=name;b.dataset.family=name
    b.onclick=()=>{family=name;localStorage.setItem('traca.jewelryFamily',name);activate('Joieria')}
    familyTabs.append(b)
  }
  function artFor(tile,name,color,goldTile) {
    if (Number.isInteger(tile)) return toolbarGlyph(tile,artColumns,artRows)
    const direct=nativeTile(name)
    if (direct!==null) return toolbarGlyph(direct,artColumns,artRows)
    const c=el('canvas');icon(c,name,toolbarColor(name,color));c.setAttribute('aria-hidden','true');return c
  }
  function getButton(bar,i) {
    const p=projectToolbar(bar,i,registry,officialId)
    const text=k=>bar.layout?.labels[k]
    const l=p.left?.label || text(p.expected?.left)
    const r=p.right?.label || text(p.expected?.right)
    const leftKey=p.left?.key, rightKey=p.right?.key
    const names={
      'm-9f9a135a-9d95-484b-9e9b-473d4a8eedad':'Ordre de dibuix',
      'm-292429ce-6dd3-42d0-9a99-3756efccecf0':'Isomètrica',
    }
    const label=names[p.expected?.left] || l || r || 'Acció pendent'
    let title=label
    if (!leftKey && p.link && !rightKey) title+=' · Obre '+(linkedLabel(p.link)||label)
    else if (!leftKey && p.expected?.left) title+=' · '+(bar.layout===goldLayout && goldLayout.empty.includes(p.expected.left)?'Sense ordre al paquet original':label==='KeyShot 10'?'Requereix el connector de KeyShot 10':'Acció esquerra pendent')
    if (rightKey && rightKey!==leftKey) title+=' · Clic secundari: '+r
    else if (!rightKey && p.expected?.right) title+=' · '+(bar.layout===goldLayout&&goldLayout.empty.includes(p.expected.right)?'Sense ordre secundària al paquet original':'Acció secundària pendent: '+r)
    if (p.left?.action==='GoldMeshProngGuides'||p.right?.action==='GoldMeshProngGuides') title+=' · Grapes sobre malla · definició original G Gold R7.'
    return {...p,label,leftLabel:l,rightLabel:r,leftKey,rightKey,title,primaryName:firstCommand(p.left),goldTile:
      bar.layout===goldLayout?(goldLayout.icons[p.expected?.left]??goldLayout.icons[p.expected?.right]):null}
  }
  function createButton(info,compact,more) {
    const cell=el('div','rhino-toolbar-slot'), b=el('button',compact?'tool':'ribbon-tool')
    const {leftKey,rightKey,leftLabel,rightLabel,label,title,primaryName,link}=info
    cell.setAttribute('role','presentation')
    b.type='button';b.title=title;b.setAttribute('aria-label',title)
    if (compact && principalKeyHints[leftKey]) b.setAttribute('aria-keyshortcuts',principalKeyHints[leftKey])
    if (leftKey) { b.dataset.cmd=leftKey; b.dataset.nativeCommand=primaryName }
    if (rightKey) { b.dataset.rightCmd=rightKey; b.dataset.rightNativeCommand=firstCommand(info.right) }
    if (!leftKey&&!rightKey&&!link) b.disabled=true
    if (!leftKey) b.classList.add('rhino-left-unavailable')
    if (info.expected?.left) b.dataset.macro=info.expected.left
    b.append(artFor(info.tile,primaryName || label,'#387a9a',info.goldTile))
    cell.append(b)
    if (rightKey || link || info.expected?.right) {
      b.setAttribute('aria-haspopup','menu')
      b.setAttribute('aria-expanded','false')
      let timer,held=false
      const options = () => {
        const controls=[]
        if (leftLabel && (leftKey || !link)) controls.push(menuItem(leftLabel+(leftKey?'':' · pendent'),leftKey?()=>submit(leftKey):null))
        if (rightLabel && rightKey!==leftKey) controls.push(menuItem(rightLabel+(rightKey?' · clic secundari':' · pendent'),rightKey?()=>submit(rightKey):null))
        const linked=link && official.get(link)
        if (linked) {
          const header=el('div','rhino-menu-heading');header.textContent=linked.label;controls.push(header)
          const grid=el('div','rhino-menu-grid')
          linked.buttons.forEach((_slot,i)=>{
            const entry=getButton(linked,i)
            if (!entry.windowsOnly && (entry.expected?.left || entry.expected?.right || entry.left || entry.right)) grid.append(createButton(entry,false,false))
          })
          controls.push(grid)
        }
        return controls
      }
      const pop = () => openMenu(b,label,options())
      if (more && link && !leftKey) b.onclick=pop
      b.oncontextmenu=e=>{
        e.preventDefault();e.stopPropagation()
        if (rightKey) { closeMenu(); submit(rightKey) } else if (more) pop()
      }
      b.onkeydown=e=>{
        if (e.shiftKey && e.key==='Enter' && rightKey) {e.preventDefault();closeMenu();submit(rightKey);return}
        if (more && (e.key==='ContextMenu' || (e.altKey && e.key==='ArrowDown'))) {e.preventDefault();pop()}
      }
      if (more) {
        const tip=el('button','rhino-flyout-trigger'+(link?' linked':''))
        tip.type='button';tip.tabIndex=-1
        tip.setAttribute('aria-label','Alternatives de '+label)
        tip.title=linkedLabel(link) || 'Accions del botó'
        tip.onclick=e=>{e.stopPropagation();pop()}
        cell.append(tip)
        const clear=()=>clearTimeout(timer)
        b.onpointerdown=e=>{clear();held=false;if(e.button===0)timer=setTimeout(()=>{held=true;pop()},450)}
        b.onpointerup=clear;b.onpointercancel=clear;b.onpointerleave=clear
        b.addEventListener('click',e=>{if(held){held=false;e.preventDefault();e.stopPropagation()}},true)
      }
    }
    if (!more) b.addEventListener('click',()=>closeMenu())
    return cell
  }
  const linkedLabel=id=>id && official.get(id)?.label
  function stockButton(slot,compact){
    const cmd=publicCommands.get(slot?.left)
    if(!cmd)return null
    const rightKey=slot?.right&&publicCommands.get(slot.right)
    const label=labels[cmd]||commands[cmd]?.[0]||cmd
    const rightLabel=rightKey&&(labels[rightKey]||commands[rightKey]?.[0]||rightKey)
    const title=label+' · '+cmd+(rightLabel?' · Clic secundari: '+rightLabel:'')
    return createButton({leftKey:cmd,rightKey,rightLabel,right:rightKey?{steps:[rightKey]}:null,label,leftLabel:label,primaryName:cmd,title},compact,Boolean(rightKey))
  }
  function barButtons(parent,bar,compact=false) {
    if (!bar) return
    if (bar.directButtons) {
      for(const slot of bar.directButtons){
        const button=stockButton(slot,compact)
        if(button)parent.append(button)
      }
      return
    }
    bar.buttons.forEach((_entry,i)=>{
      const b=getButton(bar,i)
      if (b.windowsOnly) return
      if (!b.left&&!b.right&&!b.expected?.left&&!b.expected?.right&&!b.link) {
        const spacer=el('i','ribbon-spacer');spacer.setAttribute('aria-hidden','true');parent.append(spacer);return
      }
      parent.append(createButton(b,compact,true))
    })
  }
  function drawRail(nativeTab) {
    const handle=el('button','rhino-sidebar-handle')
    handle.type='button';handle.title='Barra d’eines lateral';handle.setAttribute('aria-label',handle.title)
    handle.setAttribute('aria-haspopup','menu');handle.dataset.sidebarPicker=''
    handle.onclick=()=>openMenu(handle,handle.title,Object.entries(sideLayouts).map(([k,label])=>menuItem(label,()=>{
      sidebar=k;localStorage.setItem('traca.railLayout',k);drawRail(nativeTab)
    },sidebar===k)))
    const grid=el('div','tool-pair-group')
    nav.replaceChildren(handle,grid)
    if (sidebar==='pair') {
      const a=official.get(mainOne),b=official.get(mainTwo)
      for(let i=0;i<Math.max(a?.buttons.length||0,b?.buttons.length||0);i++)for(const bar of [a,b])if(bar?.buttons[i]){ if(bar.directButtons){const button=stockButton(bar.directButtons[i],true);if(button)grid.append(button)}else grid.append(createButton(getButton(bar,i),true,true)) }
      nav.dataset.sidebar='Main1+Main2'
    } else {
      const ids={auto:nativeTab?.side || mainBar,main:mainBar,first:mainOne,second:mainTwo}
      const bar=official.get(ids[sidebar] || sidebar)
      grid.classList.toggle('single',sidebar==='first'||sidebar==='second')
      nav.dataset.sidebar=bar?.label || 'Main'
      barButtons(grid,bar,true)
    }
  }
  function activate(id,persist=true) {
    closeMenu()
    active=id
    if(persist)localStorage.setItem('traca.toolbar',id)
    actions.replaceChildren()
    const tab=tabInfo.get(id), bar=tab?official.get(tab.id):byKey.get(id)
    const gold=bar?.packageId===goldLayout.id, jewelry=id==='Joieria'
    familyTabs.hidden=!jewelry&&!gold
    for(const b of familyTabs.children)b.setAttribute('aria-pressed',String(gold?b.dataset.packageBar===id:b.dataset.family===family))
    if(jewelry)for(const cmd of family==='Totes'?groups.Joieria:jewelryToolbars[family]){
      const label=labels[cmd]||jewelryTools[cmd]?.label||commands[cmd]?.[0]||cmd
      const title=label+' · '+cmd+(jewelryTools[cmd]?' · '+titleFor(label,cmd):'')
      actions.append(createButton({leftKey:cmd,label,leftLabel:label,primaryName:cmd,title},false,false))
    } else barButtons(actions,bar)
    actions.dataset.bar=bar?.label || 'Joieria'
    actions.setAttribute('aria-label',tab?.label || bar?.label || id)
    actions.scrollLeft=0
    drawRail(tab || (bar && macTabs.find(t=>t.id===bar.id)))
    for(const b of tabs.children){
      const chosen=b.dataset.tab===id || gold && b.dataset.tab==='Joieria'
      if (b.dataset.tab==='Joieria') b.hidden=!jewelry && !gold
      b.setAttribute('aria-selected',String(chosen));b.tabIndex=chosen?0:-1
    }
    const current=tabs.querySelector('[aria-selected=true]')
    if(persist&&current){
      const a=current.getBoundingClientRect(), b=tabs.getBoundingClientRect()
      if(a.left<b.left)tabs.scrollLeft+=a.left-b.left
      if(a.right>b.right)tabs.scrollLeft+=a.right-b.right
    }
    picker.value=tab||jewelry?'':id
  }
  for(const tab of [...macTabs,{key:'Joieria',label:'Joieria'}]){
    const b=el('button','tool-tab')
    b.type='button';b.dataset.tab=tab.key;b.setAttribute('role','tab');b.setAttribute('aria-label',tab.label);b.title=tab.label
    if(tab.id)b.dataset.ruiBar=tab.id
    if(tab.iconOnly&&Number.isInteger(tab.tile))b.append(toolbarGlyph(tab.tile,artColumns,artRows))
    else b.textContent=tab.label
    b.onclick=()=>activate(tab.key)
    b.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
      e.preventDefault();e.stopPropagation()
      const all=[...tabs.children].filter(t=>!t.hidden),i=all.indexOf(b)
      const next=e.key==='Home'?0:e.key==='End'?all.length-1:(i+(e.key==='ArrowRight'?1:-1)+all.length)%all.length
      all[next].focus();all[next].click()
    }
    tabs.append(b)
  }
  picker.title='Barres de Traça i connectors'
  picker.onchange=()=>activate(picker.value || 'Estàndard')
  function refresh(next) {
    registry=next
    const enabled=registry?.toolbars() || [],packages=new Set(enabled.map(b=>b.packageId))
    const standalone=(registry?.list()||[]).filter(p=>p.enabled&&p.commands&&!packages.has(p.id)).map(p=>({
      id:'commands',packageId:p.id,label:p.name,
      buttons:registry.commands().filter(c=>c.packageId===p.id).map(c=>({left:c.key,right:null})),
    }))
    const decorate=b=>{
      const layout=b.packageId===officialId?shippedToolbars.layout:b.packageId===goldLayout.id?goldLayout:null
      const slots=layout?.bars[b.id]
      return {...b,key:extensionKey(b),layout,original:slots?.length===b.buttons.length?slots:null}
    }
    extra=[...enabled,...standalone].map(decorate).filter(b=>b.original||b.buttons.some(v=>v.left||v.right))
    byKey=new Map(extra.map(b=>[b.key,b]))
    // Retain the source geometry of an unavailable or temporarily disabled stock toolbar.
    // A disabled package exports no commands to the dispatcher.
    official=new Map(shippedToolbars.manifest.toolbars.map(b=>{
      const shape={...b,packageId:officialId,unavailable:true,directButtons:b.buttons}
      return [b.id,decorate(shape)]
    }))
    familyTabs.querySelectorAll('[data-package-bar]').forEach(b=>b.remove())
    for(const bar of extra.filter(b=>b.packageId===goldLayout.id)){
      const b=el('button');b.type='button';b.dataset.packageBar=bar.key;b.textContent=bar.label;b.title='G Gold · '+bar.label
      b.onclick=()=>activate(bar.key);familyTabs.append(b)
    }
    picker.replaceChildren(new Option('Barres de Traça i connectors',''),new Option('Joieria','Joieria'))
    for(const b of extra) picker.add(new Option(b.label+' · '+b.buttons.filter(v=>v.left||v.right).length+'/'+b.buttons.length,b.key))
    picker.hidden=false
    const saved=localStorage.getItem('traca.toolbar') || active, preferred=legacyTabs[saved] || saved
    activate(tabInfo.has(preferred)||preferred==='Joieria'||byKey.has(preferred)?preferred:'Estàndard',false)
    if(legacyTabs[saved])localStorage.setItem('traca.toolbar',preferred)
  }
  refresh()
  refresh.drawPalette=(element,id)=>barButtons(element,official.get(id),true)
  refresh.railLayout=()=>sidebar
  refresh.choose=(id,side)=>{
    sidebar=Object.hasOwn(sideLayouts,side)||customSides.has(side)?side:'auto'
    localStorage.setItem('traca.railLayout',sidebar)
    activate(tabInfo.has(id)||id==='Joieria'||byKey.has(id)?id:'Estàndard')
  }
  return refresh
}
