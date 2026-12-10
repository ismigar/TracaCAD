import { group } from './cad-geometry19.js'

const spec=group('Contenidors i disposició de la finestra')
const docked={
  ContainerRail:['Barra Principal de l’esquerra','#tools'],
  ContainerRight:['Panells del document','main > aside'],ContainerHistory:['Historial d’ordres','.commandhead'],
  ContainerTools:['Barres estàndard','.ribbon'],
  ContainerOsnap:['Referències a objectes','#snap-strip'],
}
const presetLabels={LayoutDefault:'Predeterminat',LayoutMac:'Clàssic (Mac)',LayoutWindows:'Clàssic (Windows)',LayoutDrafting:'Dibuix',LayoutRendering:'Renderització'}
const windows={ContainerFilters:'Filtres de selecció'}
const labels={...Object.fromEntries(Object.entries(docked).map(([k,v])=>[k,v[0]])),...windows}
export const containerCommands20=Object.fromEntries(Object.entries({...labels,...presetLabels,Containers:'Gestiona els contenidors',SaveWindowLayout:'Desa la disposició actual',WindowLayout:'Gestiona les disposicions desades',ToggleSnapCursor:'Mostra les referències sota el cursor',SmartTrackToggle:'Activa o desactiva SmartTrack'}).map(([k,v])=>[k,spec(v)]))
export const containerVariants20={'smarttrack toggle':'SmartTrackToggle','showosnap toggle':'ContainerOsnap',toggleleftsidebar:'ContainerRail',togglerightsidebar:'ContainerRight'}
const key='traca.window-layout.v2',savedKey=key+'.named'
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''})
const available=cmd=>Object.hasOwn(labels,cmd)

export function makeWindowLayouts(ui) {
  const openWindows=new Map()
  const q=s=>document.querySelector(s),nav=q('#tools'),history=q('.commandhead')
  let preset='LayoutDefault'
  function capture(){
    return {preset,principalOnly:true,hidden:Object.keys(docked).filter(k=>q(docked[k][1]).hidden),
      floating:[...openWindows.keys()],panel:q('#panel-tabs [aria-pressed=true]')?.dataset.panel,
      cursor:ui.views.settings.snapCursor!==false}
  }
  function persist(){localStorage.setItem(key,JSON.stringify(capture()))}
  function align(){
    const main=q('main')
    document.body.classList.toggle('hide-ribbon',q('.ribbon').hidden)
    main.classList.toggle('hide-tools',nav.hidden)
    main.classList.toggle('hide-right',q('main > aside').hidden)
  }
  function closePalette(name){
    const popup=openWindows.get(name)
    openWindows.delete(name)
    if(popup && !popup.closed)popup.close()
  }
  function fillPalette(name){
    const popup=openWindows.get(name)
    if(!popup || popup.closed)return
    const doc=popup.document
    doc.body.replaceChildren()
    ui.workspace.filterDialog(doc.body)
  }
  function showPalette(name){
    if(openWindows.has(name))return
    const popup=window.open('about:blank','_blank','popup,width=200,height=440')
    if(!popup)throw Error('El Mac no ha pogut obrir el contenidor.')
    const doc=popup.document
    openWindows.set(name,popup)
    doc.title=windows[name]+' — Traça CAD'
    for(const style of document.querySelectorAll('link[rel=stylesheet]')){
      const link=doc.createElement('link');link.rel='stylesheet';link.href=style.href;doc.head.append(link)
    }
    const style=doc.createElement('style')
    style.textContent='body{display:block!important;overflow:auto!important;height:auto;margin:0;padding:3px;background:var(--paper)}#tools{width:100%;height:auto}.tool-pair-group{align-self:start}.status-option{display:block}'
    doc.head.append(style)
    const theme=()=>{doc.documentElement.dataset.theme=document.documentElement.dataset.theme||''}
    theme();const observer=new MutationObserver(theme)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    popup.addEventListener('pagehide',()=>{
      observer.disconnect()
      if(openWindows.get(name)===popup){openWindows.delete(name);persist()}
    },{once:true})
    fillPalette(name)
  }
  function setDock(cmd,visible){
    q(docked[cmd][1]).hidden=!visible
    if((cmd==='ContainerRail'||cmd==='ContainerTools')&&!visible)ui.closeToolbarMenu()
    if(cmd==='ContainerHistory')history.classList.toggle('history-hidden',!visible)
    align()
  }
  function apply(data){
    if(!Object.hasOwn(presetLabels,data.preset))return
    preset=data.preset
    for(const name of Object.keys(docked))setDock(name,(name==='ContainerRail'&&!(data.principalOnly||data.principalRight))||!data.hidden?.includes(name))
    ui.views.settings.snapCursor=data.cursor!==false
    ui.workspace.pickPanel(data.panel||'layers')
    for(const name of [...openWindows.keys()])if(!data.floating?.includes(name))closePalette(name)
    for(const name of data.floating||[])if(Object.hasOwn(windows,name))showPalette(name)
    align();ui.views.draw()
  }
  function named(action){
    const saved=read(savedKey,[]), form=el('form')
    if(action==='SaveWindowLayout'){
      const name=el('input');name.required=true;name.maxLength=80;name.placeholder='Nom de la disposició'
      const label=el('label','Nom ');label.append(name)
      const save=el('button','Desa');save.type='submit';form.append(label,save)
      const d=ui.dialog('Desa la disposició de la finestra',form)
      form.onsubmit=e=>{e.preventDefault();const n=name.value.trim();if(!n)return
        const existing=saved.find(r=>r.name===n)
        if(existing && !confirm('Vols substituir la disposició «'+n+'»?'))return
        localStorage.setItem(savedKey,JSON.stringify([...saved.filter(r=>r.name!==n),{name:n,state:capture()}]))
        d.close()}
      name.focus();return
    }
    const list=el('select')
    for(const [id,label] of Object.entries(presetLabels))list.add(new Option(label,id))
    for(const [i,row] of saved.entries())list.add(new Option(row.name,'saved:'+i))
    const restore=el('button','Aplica'),remove=el('button','Suprimeix');remove.type='button'
    form.append(list,restore,remove)
    const d=ui.dialog('Disposicions de la finestra',form)
    list.onchange=()=>{remove.disabled=!list.value.startsWith('saved:')};list.onchange()
    form.onsubmit=e=>{e.preventDefault();if(list.value.startsWith('saved:'))apply(saved[Number(list.value.slice(6))].state);else choosePreset(list.value);persist();d.close()}
    remove.onclick=()=>{if(!list.value.startsWith('saved:'))return
      saved.splice(Number(list.value.slice(6)),1);localStorage.setItem(savedKey,JSON.stringify(saved));named(action)}
  }
  function choosePreset(id){
    const drafting=id==='LayoutDrafting',render=id==='LayoutRendering'
    apply({preset:id,panel:drafting||render?'properties':'layers'})
  }
  function toggle(cmd){
    if(Object.hasOwn(docked,cmd))setDock(cmd,q(docked[cmd][1]).hidden)
    else if(openWindows.has(cmd))closePalette(cmd)
    else showPalette(cmd)
    persist()
  }
  function run(cmd){
    if(available(cmd)){toggle(cmd);return}
    if(Object.hasOwn(presetLabels,cmd)){choosePreset(cmd);persist();return}
    if(cmd==='SmartTrackToggle'){ui.views.settings.tracking=!ui.views.settings.tracking;ui.workspace.snapChanged();return}
    if(cmd==='ToggleSnapCursor'){ui.views.settings.snapCursor=ui.views.settings.snapCursor===false;ui.views.draw();persist();return}
    if(cmd==='Containers'){
      const body=el('div')
      for(const [id,title] of Object.entries(labels)){
        const row=el('label'),box=el('input');row.className='status-option';box.type='checkbox'
        box.checked=Object.hasOwn(docked,id)?!q(docked[id][1]).hidden:openWindows.has(id)
        box.onchange=()=>{try{toggle(id)}catch(e){box.checked=false;ui.notice(e.message,true)}}
        row.append(box,document.createTextNode(title));body.append(row)
      }
      ui.dialog('Contenidors',body);return
    }
    named(cmd)
  }
  const saved=read(key,null)
  if(saved && Object.hasOwn(presetLabels,saved.preset))apply(saved)
  return {run,capture,showTools(){setDock('ContainerRail',true);persist()},revealRight(){if(q('main > aside').hidden){setDock('ContainerRight',true);persist()}},refresh:()=>{for(const name of openWindows.keys())fillPalette(name)}}
}

export function executeContainers20(m,cmd,ids,args,axes,opts,v,h){h.rui18().windowLayouts.run(cmd);return {}}

