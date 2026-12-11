import { group } from './cad-geometry19.js'
import { owned } from './model.js'
import { blockDefinitions } from './cad-blocks.js'
import { toggleSafeFrame } from './cad-safe-frame.js'
import { modelHatchScale, setHatchScale } from './hatch-scale.js'
import { openHatchPanel } from './hatch-panel.js'

const spec=group('Dades del document i enllaços')
export const documentCommands20={
  WebBrowser:spec('Obre el navegador web'),WebBrowserToggle:spec('Mostra o amaga el navegador web'),
  HatchScale:spec('Ajusta el factor de trama a l’espai del model',[{type:'number',measure:'factor',label:'Factor d’escala de trama'}]),
  HatchScaleToggle:spec('Alterna l’escala de trama del model'),
  HatchPatternAdd:spec('Afegeix patrons de trama al model'),
  Sun:spec('Edita el sol del document'),SunPanelToggle:spec('Mostra o amaga el panell solar'),
  ToggleSafeFrame:spec('Mostra o amaga el marc segur de renderitzat'),
  BlockManager:spec('Gestiona les definicions de bloc'),BlockContent:spec('Explora els símbols i les definicions de bloc'),DocumentUserText:spec('Edita el text d’usuari del document'),
  UpdateBlocks:spec('Actualitza tots els blocs vinculats'),
  HyperlinkDetach:spec('Esborra l’hipervincle dels objectes',[],1),HyperlinkOpen:spec('Obre un hipervincle de la selecció',[],1),
  HyperlinkList:spec('Consulta els vincles del model'),HyperlinkSelect:spec('Selecciona per adreça del vincle'),
  HighlightObjectLayers:spec('Ressalta les capes dels objectes seleccionats',[],1),
}
export const documentVariants20={
  'sun showpanel toggle enter':'SunPanelToggle','sun showpanel=toggle enter':'SunPanelToggle',
  'hatchpattern add':'HatchPatternAdd',
  'hatchscale scaling=toggle enter':'HatchScaleToggle','noecho ! hatchscale scaling=toggle enter':'HatchScaleToggle',
  'webbrowser visible toggle':'WebBrowserToggle','webbrowser visible=toggle':'WebBrowserToggle',
  'webbrowser visible toggle enter':'WebBrowserToggle','webbrowser visible=toggle enter':'WebBrowserToggle',
 'blockmanager visible toggle enter':'BlockManager','blockcontent':'BlockContent','blockcontent showpanel toggle enter':'BlockContent','documenttext toggle':'DocumentUserText','documenttext':'DocumentUserText',
 'blockmanager update all enter':'UpdateBlocks','blockmanager update all':'UpdateBlocks',
 'hyperlink detach':'HyperlinkDetach','hyperlink open':'HyperlinkOpen','hyperlink list':'HyperlinkList','hyperlink selectbyhyperlink':'HyperlinkSelect',
}
const reserved=key=>key.toLowerCase().startsWith('tracacad.')
function strings(m,fn){const table=m.doc.strings();try{return fn(table)}finally{m.doc.delete.call(table)}}
export function documentEntries20(m){
 return strings(m,table=>Array.from({length:table.count},(_,i)=>table.get(i)).filter(([key])=>!reserved(key)))
}
export function setEntry20(m,original,key,value){
 const next=key.trim()
 if(!next || reserved(next) || original && reserved(original))throw Error('Indica una clau d’usuari vàlida.')
 return m.change(()=>strings(m,table=>{
   if(next!==original && Array.from({length:table.count},(_,i)=>table.get(i)[0]).includes(next))throw Error('La clau ja existeix al document.')
   table.set(next,String(value))
   if(original && original!==next)table.delete(original)
 }))
}
export function blockRows20(m){
 const refs=new Map()
 for(const e of m.entries().filter(e=>e.kind==='InstanceReference'))m.withObject(e.id,g=>{
   if(!refs.has(g.parentIdefId))refs.set(g.parentIdefId,[])
   refs.get(g.parentIdefId).push(e.id)
 })
 return owned(t=>{
   const table=blockDefinitions(m,t),rows=[]
   for(let i=0;i<table.count;i++){
     const def=t(table.get(i))
     if(def)rows.push({id:def.id,name:def.name,description:def.description||'',members:def.getObjectIds(),instances:refs.get(def.id)||[],
       linked:[2,3].includes(def.updateType.value)})
   }
   return rows
 })
}
export function modelLinks20(m,ids){
 const filter=ids&&new Set(ids),links=new Map()
 for(const entry of m.entries()){
   if(filter&&!filter.has(entry.id))continue
   const url=m.withObject(entry.id,(_,a)=>a.url?.trim())
   if(!url)continue
   if(!links.has(url))links.set(url,[])
   links.get(url).push(entry.id)
 }
 return links
}
function nativeURL(ui,href){
 const url=new URL(href)
 if(!['https:','http:','mailto:'].includes(url.protocol))throw Error('Es pot obrir una adreça web o de correu.')
 if(!ui.post('openDocumentLink20',{url:url.href}))window.open(url.href,'_blank','noopener,noreferrer')
}
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''})
function option(list,label,value){list.add(new Option(label,value))}
function docText(m,ui){
 const data=documentEntries20(m),list=el('select'),key=el('input'),value=el('textarea'),form=el('form'),save=el('button','Desa'),remove=el('button','Suprimeix')
 form.className='formrow';option(list,'Nova clau','')
 data.forEach(([k])=>option(list,k,k))
 remove.type='button';key.required=true;key.setAttribute('aria-label','Clau');value.setAttribute('aria-label','Valor')
 function display(){key.value=list.value;value.value=data.find(([k])=>k===list.value)?.[1]||'';remove.disabled=!list.value}
 display();list.onchange=display;form.append(list,key,value,save,remove)
 form.onsubmit=e=>{e.preventDefault();try{setEntry20(m,list.value,key.value,value.value);ui.changed();docText(m,ui)}catch(err){key.setCustomValidity(err.message);key.reportValidity()}}
 key.oninput=()=>key.setCustomValidity('')
 remove.onclick=()=>{if(!list.value)return;m.change(()=>strings(m,t=>t.delete(list.value)));ui.changed();docText(m,ui)}
 ui.dialog('Text d’usuari del document',form)
}
function blocks(m,ui){
 const rows=blockRows20(m),body=el('div'),list=el('select'),stats=el('p'),select=el('button','Selecciona les instàncies'),insert=el('button','Insereix una instància')
 for(const b of rows)option(list,b.name,b.id)
 body.className='formrow';body.append(list,stats,select,insert)
 const dialog=ui.dialog('Definicions de bloc',body)
 if(rows.some(row=>row.linked)){
   const update=el('button','Actualitza els blocs vinculats')
   update.onclick=()=>{dialog.close();updateBlocks(ui)}
   body.append(update)
 }
 const chosen=()=>rows.find(b=>b.id===list.value)
 function show(){const b=chosen();stats.textContent=b?[b.description,b.members.length+' objectes',b.instances.length+' instàncies'].filter(Boolean).join(' · '):'El document no té definicions de bloc.';select.disabled=!b?.instances.length;insert.disabled=!b}
 list.onchange=show;show()
 select.onclick=()=>{const b=chosen();if(b){ui.select(b.instances);dialog.close()}}
 insert.onclick=()=>{const b=chosen();if(!b)return;dialog.close();const line=ui.line();line.start('Insert');line.feed(b.name)}
}
function updateBlocks(ui){
 ui.updateLinkedBlocks20().catch(error=>ui.notice('Actualització dels blocs · '+error.message,true))
}
export function executeDocument20(m,cmd,ids,args,axes,opts,view,h){
 const ui=h.rui18()
 if(cmd==='HighlightObjectLayers'){ui.highlightLayers(ids);return {}}
 if(cmd==='WebBrowser'||cmd==='WebBrowserToggle'){
   if(!ui.post('webPanel',{toggle:cmd==='WebBrowserToggle'}))throw Error('Cal obrir el navegador des de Traca CAD al Mac.')
   return {}
 }
 if(cmd==='HatchScale'||cmd==='HatchScaleToggle'){
   const patch=cmd==='HatchScale'?{scale:args[0]}:{enabled:!modelHatchScale(m).enabled}
   if(setHatchScale(m,patch))ui.changed()
   return {}
 }
 if(cmd==='HatchPatternAdd'){openHatchPanel(m,ui).catch(error=>ui.notice(error.message,true));return {}}
 if(cmd==='Sun'||cmd==='SunPanelToggle'){
   if(cmd==='Sun'||!ui.workspace.sunOpen)ui.windowLayouts.revealRight()
   ui.workspace.showSun(cmd==='SunPanelToggle');return {}
 }
 if(cmd==='ToggleSafeFrame'){toggleSafeFrame(m);ui.changed();return {}}
 if(cmd==='BlockManager'||cmd==='BlockContent'){blocks(m,ui);return {}}
 if(cmd==='UpdateBlocks'){updateBlocks(ui);return {}}
 if(cmd==='DocumentUserText'){docText(m,ui);return {}}
 if(cmd==='HyperlinkDetach'){
   if(modelLinks20(m,ids).size){m.change(()=>{for(const id of ids)m.withObject(id,(_,a)=>{a.url=''})});ui.changed(ids)}
   return {}
 }
 const links=modelLinks20(m,cmd==='HyperlinkOpen'?ids:null)
 if(!links.size)throw Error('No hi ha hipervincles als objectes indicats.')
 if(cmd==='HyperlinkOpen'&&links.size===1){nativeURL(ui,links.keys().next().value);return {}}
 const form=el('div'),list=el('select'),open=el('button','Obre'),select=el('button','Selecciona els objectes')
 for(const [url,objects] of links)option(list,url+' ('+objects.length+')',url)
 form.className='formrow';form.append(list)
 if(cmd!=='HyperlinkSelect')form.append(open)
 form.append(select)
 const dialog=ui.dialog('Hipervincles del model',form)
 open.onclick=()=>{try{nativeURL(ui,list.value)}catch(e){ui.notice(e.message,true)}}
 select.onclick=()=>{ui.select(links.get(list.value));dialog.close()}
 return {}
}

