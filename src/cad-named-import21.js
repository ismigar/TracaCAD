import { group } from './cad-geometry19.js'
import { planeFromObject } from './cad-object-cplanes.js'
import { executeViewport } from './cad-viewport.js'

const spec = group('Plans i vistes amb nom')
export const namedCommands21 = {
  ImportNamedCPlanes:spec('Importa plans de construcció des d’un 3DM'),
  ImportNamedViews:spec('Importa vistes amb nom des d’un 3DM'),
  NamedCPlanePanel:spec('Plans de construcció amb nom'),
}
export const namedVariants21 = {
  'namedcplane import browse enter':'ImportNamedCPlanes',
  'namedview import browse enter':'ImportNamedViews',
  'namedcplane visible visible=toggle enter enter':'NamedCPlanePanel',
  'namedcplane visible toggle enter':'NamedCPlanePanel',
  'namedcplane':'NamedCPlanePanel',
}
const normalize = name => name.trim().normalize('NFC').toLocaleLowerCase()
const tableKey = kind => kind==='planes' ? 'allNamedConstructionPlanes' : 'allNamedViews'
function readTable(kernel, bytes, kind, action) {
  const doc=kernel.File3dm.fromByteArray(bytes)
  if (!doc) throw Error('El fitxer no conté un document 3DM vàlid.')
  const table=doc[tableKey(kind)]
  try {return action(table,doc)} finally {doc.delete.call(table);doc.delete()}
}
function names(table) {
  return Array.from({length:table.count},(_,index)=>{
    const record=table.get(index)
    try {return record.name} finally {record.delete()}
  })
}
export function namedRecords21(kernel,bytes,kind) {
  return readTable(kernel,bytes,kind,names)
}
function changeTable(model,kind,action) {
  const kernel=model.subdKernel
  return model.change(()=>readTable(kernel,model.bytes(),kind,(table,doc)=>{
    const result=action(table)
    const opts=new kernel.File3dmWriteOptions()
    try {
      opts.version=8;opts.saveUserData=true
      const changed=model.r.File3dm.fromByteArray(doc.toByteArray(opts))
      if (!changed) throw Error('El nucli 3DM no ha pogut desar la taula.')
      model.swap(changed)
    } finally {opts.delete()}
    return result
  }))
}
function freeName(label,existing) {
  let name=label
  for(let n=2;existing.has(normalize(name));n++){
    const suffix=' ('+n+')'
    name=label.slice(0,128-suffix.length)+suffix
  }
  return name
}
export function importNamedRecords21(model,bytes,kind,indices,conflict='rename') {
  if(!['rename','skip','replace'].includes(conflict))throw Error('Opció de nom duplicat desconeguda.')
  const picks=[...new Set(indices)]
  if(!picks.length)return []
  return readTable(model.subdKernel,bytes,kind,source=>{
    const labels=names(source)
    if(picks.some(i=>!Number.isInteger(i)||i<0||i>=labels.length))throw Error('La selecció no figura al fitxer.')
    const taken=new Set(namedRecords21(model.subdKernel,model.bytes(),kind).map(normalize))
    const plan=[]
    for(const i of picks){
      const label=labels[i],key=normalize(label)
      if(!key || (conflict==='skip' && taken.has(key)))continue
      const name=conflict==='rename' ? freeName(label,taken) : label
      taken.add(normalize(name));plan.push({i,name})
    }
    if(!plan.length)return []
    return changeTable(model,kind,target=>{
      for(const {i,name} of plan){
        if(conflict==='replace'){
          const at=names(target).findIndex(n=>normalize(n)===normalize(name))
          if(at>=0 && !target.delete(at))throw Error('No s’ha pogut substituir el nom existent.')
        }
        const record=source.get(i)
        try {record.name=name;target.add(record)}finally{record.delete()}
      }
      return plan.map(v=>v.name)
    })
  })
}
export function editNamedPlane21(model,from,to) {
  const name=to?.trim()
  if(to!==null && (!name || name.length>128))throw Error('Indica un nom d’entre 1 i 128 caràcters.')
  return changeTable(model,'planes',target=>{
    const labels=names(target),at=labels.findIndex(n=>n===from)
    if(at<0)throw Error('No hi ha cap pla amb aquest nom.')
    if(name && labels.some((n,i)=>i!==at && normalize(n)===normalize(name)))throw Error('Ja hi ha un pla amb aquest nom.')
    const record=target.get(at)
    try {
      if(!target.delete(at))throw Error('El nucli ha rebutjat el canvi.')
      if(name){record.name=name;target.add(record)}
    }finally{record.delete()}
    return name
  })
}
function el(tag,label=''){const node=document.createElement(tag);node.textContent=label;return node}
function addOption(list,text,value){const option=el('option',text);option.value=value;list.append(option);return option}
function chooseFile(model,ui,kind){
  const sourceDocument=model.doc,input=el('input')
  input.type='file';input.accept='.3dm'
  input.onchange=async()=>{
    try{
      const file=input.files?.[0]
      if(!file)return
      const bytes=new Uint8Array(await file.arrayBuffer()),items=namedRecords21(model.subdKernel,bytes,kind)
      if(model.doc!==sourceDocument)throw Error('El document actiu ha canviat. Torna a triar el fitxer.')
      if(!items.length)throw Error(kind==='planes'?'El fitxer no té plans amb nom.':'El fitxer no té vistes amb nom.')
      const form=el('form'),list=el('select'),conflict=el('select'),caption=el('label','Si el nom ja existeix'),go=el('button','Importa')
      form.className='formrow';list.multiple=true;list.size=Math.min(8,items.length)
      list.setAttribute('aria-label',kind==='planes'?'Plans del fitxer':'Vistes del fitxer')
      items.forEach((n,i)=>{addOption(list,n,String(i)).selected=true})
      addOption(conflict,'Conserva tots dos','rename');addOption(conflict,'Omet la còpia','skip');addOption(conflict,'Substitueix','replace')
      caption.append(conflict);form.append(list,caption,go)
      const d=ui.dialog(kind==='planes'?'Importa plans amb nom':'Importa vistes amb nom',form)
      form.onsubmit=async e=>{
        e.preventDefault()
        try{
          if(model.doc!==sourceDocument)throw Error('El document actiu ha canviat.')
          const added=importNamedRecords21(model,bytes,kind,[...list.selectedOptions].map(o=>Number(o.value)),conflict.value)
          if(added.length){if(kind==='views')await ui.reloadNamedViews();ui.changed()}
          d.close();ui.notice('Elements importats · '+added.length)
        }catch(err){ui.notice(err.message,true)}
      }
    }catch(err){ui.notice(err.message,true)}
  }
  input.click()
}
function panel(model,ui) {
  const items=namedRecords21(model.subdKernel,model.bytes(),'planes')
  const form=el('form'),list=el('select'),name=el('input'),save=el('button','Desa el pla actual'),restore=el('button','Restaura'),rename=el('button','Canvia el nom'),del=el('button','Suprimeix'),load=el('button','Importa…')
  form.className='formrow';list.size=Math.min(8,Math.max(2,items.length));list.setAttribute('aria-label','Plans amb nom')
  for(const s of items)addOption(list,s,s)
  for(const b of [restore,rename,del,load])b.type='button'
  for(const b of [restore,rename,del])b.disabled=!items.length
  name.setAttribute('aria-label','Nom del pla');name.placeholder='Nom del pla'
  form.append(list,name,save,restore,rename,del,load)
  const d=ui.dialog('Plans de construcció amb nom',form), active=()=>ui.views.views.find(v=>v.name===ui.views.active)
  const run=fn=>{try{fn()}catch(e){ui.notice(e.message,true)}}
  list.onchange=()=>{name.value=list.value}
  form.onsubmit=e=>{e.preventDefault();run(()=>{const label=name.value.trim()
    if(items.some(n=>normalize(n)===normalize(label)))throw Error('El nom ja existeix. Tria un altre nom.')
    planeFromObject(model,'NamedCPlaneSave',[label],active().axes);ui.changed();panel(model,ui)})}
  list.ondblclick=restore.onclick=()=>run(()=>{executeViewport(ui.views,'NamedCPlaneRestore',[list.value]);d.close();ui.changed()})
  rename.onclick=()=>run(()=>{editNamedPlane21(model,list.value,name.value);ui.changed();panel(model,ui)})
  del.onclick=()=>run(()=>{editNamedPlane21(model,list.value,null);ui.changed();panel(model,ui)})
  load.onclick=()=>{d.close();chooseFile(model,ui,'planes')}
}
export function executeNamed21(model,cmd,ids,args,axes,options,view,h) {
  const ui=h.rui18()
  if(cmd==='NamedCPlanePanel')panel(model,ui)
  else chooseFile(model,ui,cmd==='ImportNamedCPlanes'?'planes':'views')
  return {}
}

