import { principalKeyHints } from './principal-shortcuts.js'
import shippedToolbars from './default-toolbars.json' with { type: 'json' }
import { icon, toolbarColor } from './icons.js'
import { commands } from './commands.js'
import { jewelryTools } from './jewelry-tools.js'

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
const button = (label, cls) => Object.assign(document.createElement('button'), {
  title:label, type:'button', className:cls,
})
export function makeToolbars(submit) {
  const nav = document.querySelector('#tools')
  const grid = document.createElement('div')
  grid.className = 'tool-pair-group'
  const menu = document.createElement('div')
  menu.className='rhino-toolbar-menu'
  menu.setAttribute('role','menu')
  menu.hidden=true
  document.body.append(menu)
  let anchor=null
  function close(restore=false) {
    menu.hidden=true
    anchor?.setAttribute('aria-expanded','false')
    if(restore)anchor?.focus({preventScroll:true})
    anchor=null
  }
  function open(origin,label,choices) {
    close()
    anchor=origin
    anchor.setAttribute('aria-expanded','true')
    menu.replaceChildren()
    menu.setAttribute('aria-label',label)
    for(const [cmd,name] of choices) {
      const row=button(name,'rhino-toolbar-menu-item')
      row.textContent=name;row.setAttribute('role','menuitem')
      row.onclick=()=>{close();submit(cmd)}
      menu.append(row)
    }
    menu.hidden=false
    const box=origin.getBoundingClientRect()
    menu.style.left=Math.max(3,box.right-menu.offsetWidth)+'px'
    menu.style.top=Math.max(3,Math.min(box.bottom+1,window.innerHeight-menu.offsetHeight-3))+'px'
    menu.firstElementChild?.focus({preventScroll:true})
  }
  menu.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
    const rows=[...menu.children], index=rows.indexOf(document.activeElement)
    const next={ArrowDown:(index+1)%rows.length,ArrowUp:(index+rows.length-1)%rows.length,Home:0,End:rows.length-1}[e.key]
    if(next!==undefined){e.preventDefault();e.stopPropagation();rows[next]?.focus()}
  }
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!anchor?.parentElement.contains(e.target))close()})
  window.addEventListener('resize',()=>close())
  const ids=new Map(shippedToolbars.manifest.commands.map(({id,label})=>[id,label]))
  const desc=cmd=>labels[cmd]||commands[cmd]?.[0]||cmd
  for(const slot of shippedToolbars.manifest.toolbars[0].buttons){
    const cmd=ids.get(slot.left), alt=ids.get(slot.right)
    const label=desc(cmd), second=alt&&desc(alt)
    const title=label+' · '+cmd+(second?' · Clic secundari: '+second:'')
    const cell=document.createElement('div')
    cell.className='rhino-toolbar-slot'
    cell.setAttribute('role','presentation')
    const b=button(title,'tool')
    b.setAttribute('aria-label',title);b.dataset.cmd=cmd
    if(principalKeyHints[cmd])b.setAttribute('aria-keyshortcuts',principalKeyHints[cmd])
    const canvas=document.createElement('canvas')
    canvas.setAttribute('aria-hidden','true')
    icon(canvas,cmd,toolbarColor(cmd,'#387a9a'))
    b.append(canvas)
    cell.append(b);grid.append(cell)
    b.addEventListener('click',()=>close())
    if(!alt)continue
    b.dataset.rightCmd=alt
    b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
    const pop=()=>open(b,label,[[cmd,label],[alt,second+' · clic secundari']])
    b.oncontextmenu=e=>{e.preventDefault();close();submit(alt)}
    b.onkeydown=e=>{
      if(e.shiftKey&&e.key==='Enter'){e.preventDefault();e.stopPropagation();close();submit(alt)}
      if(e.key==='ContextMenu'||e.altKey&&e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();pop()}
    }
    const tip=button('Accions del botó','rhino-flyout-trigger')
    tip.tabIndex=-1;tip.setAttribute('aria-label','Alternatives de '+label)
    tip.onclick=e=>{e.stopPropagation();pop()}
    cell.append(tip)
  }
  nav.replaceChildren(grid)
  return close
}
