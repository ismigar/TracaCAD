import { principalOptions } from './principal-options.js'
import { principalKeyHints } from './principal-shortcuts.js'
import shippedToolbars from './default-toolbars.json' with { type: 'json' }
import { icon, toolbarColor } from './icons.js'
import { commands } from './commands.js'
import { workspaceTabs, workspaceAlternates } from './public-workspace.js'
import { installRovingToolbar } from './accessibility.js'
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
  CancelModelDisplays: 'Cancel·la, amaga els punts i tanca les anàlisis',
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
      row.textContent=name;row.setAttribute('role','menuitem');row.tabIndex=-1
      if(cmd)row.onclick=()=>{close();submit(cmd)}
      else row.disabled=true
      menu.append(row)
    }
    menu.hidden=false
    const box=origin.getBoundingClientRect()
    menu.style.left=Math.max(3,Math.min(box.left,window.innerWidth-menu.offsetWidth-4))+'px'
    menu.style.top=Math.max(3,Math.min(box.bottom+1,window.innerHeight-menu.offsetHeight-3))+'px'
    menu.querySelector('button:not([disabled])')?.focus({preventScroll:true})
  }
  menu.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
    // Return the browser's sequential-navigation starting point to the launcher,
    // but leave the native Tab action intact so either direction can exit.
    if(e.key==='Tab'){e.stopPropagation();close(true);return}
    const rows=[...menu.querySelectorAll('button:not([disabled])')], index=rows.indexOf(document.activeElement)
    const next={ArrowDown:(index+1)%rows.length,ArrowUp:(index+rows.length-1)%rows.length,Home:0,End:rows.length-1}[e.key]
    if(next!==undefined){e.preventDefault();e.stopPropagation();rows[next]?.focus()}
  }
  menu.onfocusout=e=>{if(!menu.hidden&&e.relatedTarget&&!menu.contains(e.relatedTarget))close()}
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
    const variants=principalOptions[cmd]
    if(!alt&&!variants)continue
    if(alt)b.dataset.rightCmd=alt
    b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
    const pop=()=>open(b,label,[
      ...(variants||[cmd]).map(item=>typeof item==='string'
        ?[item,desc(item)]
        :[null,item.unavailable+' · no disponible a Traça']),
      ...(alt&&!(variants||[]).includes(alt)?[[alt,second+' · clic secundari']]:[]),
    ])
    b.oncontextmenu=e=>{e.preventDefault();if(alt){close();submit(alt)}else pop()}
    let held=false,timer
    const stop=()=>clearTimeout(timer)
    b.onpointerdown=e=>{stop();held=false;if(e.button===0)timer=setTimeout(()=>{held=true;pop()},450)}
    b.onpointerup=stop;b.onpointercancel=stop;b.onpointerleave=stop
    b.addEventListener('click',e=>{if(held){held=false;e.preventDefault();e.stopPropagation()}},true)
    b.onkeydown=e=>{
      if(alt&&e.shiftKey&&e.key==='Enter'){e.preventDefault();e.stopPropagation();close();submit(alt)}
      if(e.key==='ContextMenu'||e.altKey&&e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();pop()}
    }
    const tip=button('Accions del botó','rhino-flyout-trigger')
    tip.tabIndex=-1;tip.setAttribute('aria-label','Alternatives de '+label)
    tip.onclick=e=>{e.stopPropagation();pop()}
    cell.append(tip)
  }
  nav.replaceChildren(grid)
  const tabs=document.querySelector('#tool-tabs'), actions=document.querySelector('#ribbon-actions')
  const picker=document.querySelector('#toolbar-picker'), families=document.createElement('div')
  const stock=new Map(workspaceTabs.map(([,key,label,items])=>[key,{label,items}]))
  stock.set('Joieria',{label:'Joieria',items:groups.Joieria})
  let extra=new Map(), active='Estàndard', family=localStorage.getItem('traca.jewelryFamily')||'Totes'
  if(!Object.hasOwn(jewelryToolbars,family))family='Totes'
  families.id='jewelry-families';families.setAttribute('aria-label','Famílies de joieria')
  actions.parentElement.before(families)
  for(const name of Object.keys(jewelryToolbars)){
    const b=button(name,'');b.textContent=name;b.dataset.family=name
    b.onclick=()=>{family=name;localStorage.setItem('traca.jewelryFamily',name);activate('Joieria');b.focus()}
    families.append(b)
  }
  function ribbonButton(cmd,alt,label=desc(cmd),altLabel=alt&&desc(alt)) {
    const title=label+' · '+cmd+(alt?' · Clic secundari: '+altLabel:'')
    const cell=document.createElement('div'), b=button(title,'ribbon-tool')
    cell.className='rhino-toolbar-slot';cell.setAttribute('role','presentation')
    b.dataset.cmd=cmd;b.setAttribute('aria-label',title)
    const canvas=document.createElement('canvas')
    canvas.setAttribute('aria-hidden','true');icon(canvas,cmd,toolbarColor(cmd,'#387a9a'))
    b.append(canvas);cell.append(b)
    if(!alt)return cell
    b.dataset.rightCmd=alt;b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false')
    const pop=()=>open(b,label,[[cmd,label],[alt,altLabel+' · clic secundari']])
    b.oncontextmenu=e=>{e.preventDefault();close();submit(alt)}
    b.onkeydown=e=>{
      if(e.shiftKey&&e.key==='Enter'){e.preventDefault();e.stopPropagation();close();submit(alt)}
      if(e.key==='ContextMenu'||e.altKey&&e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();pop()}
    }
    const tip=button('Accions del botó','rhino-flyout-trigger')
    tip.tabIndex=-1;tip.setAttribute('aria-label','Alternatives de '+label)
    tip.onclick=e=>{e.stopPropagation();pop()}
    cell.append(tip)
    return cell
  }
  function activate(key){
    close()
    const own=stock.get(key), external=extra.get(key)
    if(!own&&!external)return
    active=key;localStorage.setItem('traca.toolbar',key)
    for(const b of tabs.children){
      const on=b.dataset.tab===key
      b.hidden=b.dataset.tab==='Joieria'&&!on
      b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1
    }
    picker.value=key==='Joieria'||external?key:''
    families.hidden=key!=='Joieria'
    for(const b of families.children)b.setAttribute('aria-pressed',String(b.dataset.family===family))
    actions.setAttribute('aria-label',(own||external).label)
    actions.replaceChildren()
    const items=key==='Joieria'&&family!=='Totes'?jewelryToolbars[family]:own?.items
    if(items)for(const cmd of items)actions.append(ribbonButton(cmd,key==='Joieria'?null:workspaceAlternates[cmd],labels[cmd]||jewelryTools[cmd]?.label||desc(cmd)))
    else for(const {left,right,leftLabel,rightLabel} of external.items)actions.append(ribbonButton(left,right,leftLabel,rightLabel))
    actions.scrollLeft=0
  }
  for(const [key,{label}] of stock){
    const b=button(label,'tool-tab');b.dataset.tab=key;b.textContent=label;b.id='ribbon-tab-'+tabs.children.length
    b.setAttribute('role','tab');b.setAttribute('aria-controls',actions.id)
    b.onclick=()=>{activate(key);b.scrollIntoView({block:'nearest',inline:'nearest'})}
    b.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
      e.preventDefault();e.stopPropagation()
      const visible=[...tabs.children].filter(t=>!t.hidden),i=visible.indexOf(b)
      const n=e.key==='Home'?0:e.key==='End'?visible.length-1:(i+(e.key==='ArrowRight'?1:-1)+visible.length)%visible.length
      visible[n].focus();visible[n].click()
    }
    tabs.append(b)
  }
  picker.onchange=()=>activate(picker.value||'Estàndard')
  function refresh(registry){
    const enabled=registry?.toolbars()||[], packages=new Set(enabled.map(bar=>bar.packageId))
    const standalone=(registry?.list()||[]).filter(p=>p.enabled&&p.commands&&!packages.has(p.id)).map(p=>({
      id:'commands',packageId:p.id,label:p.name,
      buttons:registry.commands().filter(c=>c.packageId===p.id).map(c=>({left:c.key})),
    }))
    extra=new Map([...enabled,...standalone].filter(p=>p.packageId!==shippedToolbars.manifest.id).map(bar=>{
      const items=bar.buttons.flatMap(slot=>{
        const left=slot.left&&registry.command(slot.left),right=slot.right&&registry.command(slot.right)
        return left||right?[{left:(left||right).key,right:left&&right?.key,leftLabel:(left||right).label,rightLabel:right?.label}]:[]
      })
      return [bar.packageId+':'+bar.id,{label:bar.label,items}]
    }).filter(([,bar])=>bar.items.length))
    picker.replaceChildren(new Option('Barres de Traça i connectors',''),new Option('Joieria','Joieria'))
    for(const [id,bar] of extra)picker.add(new Option(bar.label,id))
    const saved=localStorage.getItem('traca.toolbar')||active
    activate(stock.has(saved)||extra.has(saved)?saved:'Estàndard')
    if(!registry&&saved!==active)localStorage.setItem('traca.toolbar',saved)
  }
  refresh()
  installRovingToolbar(actions)
  return {close,refresh}
}
