import { owned } from './model.js'
import { memberBlockFields20, fieldsOfBlockText20, writeMissingBlockFields20 } from './cad-block-fields20.js'
import { executeBlocks } from './cad-blocks.js'
import { addBlockMembers20 } from './cad-block-members20.js'
import { optionFields20,readRhinoOptions20,exportRhinoOptions20,applyRhinoOptions20 } from './cad-options20.js'
import { group } from './cad-geometry19.js'
import { form18 } from './cad-interface18.js'
import { documentBytesArchive } from './cad-native17.js'

const cmd = group('Fitxers i atributs de bloc')
export const workflowCommands20 = {
  IncrementalSave:cmd('Desa una còpia 3DM numerada'),
  AutoSave:cmd('Escriu una còpia de recuperació'),
  Revert:cmd('Recupera la versió desada del document'),
  SetWorkingFolder:cmd('Tria la carpeta de treball per obrir i desar models'),
  OptionsExport:cmd('Exporta les preferències de modelatge per al Mac'),
  OptionsImport:cmd('Importa preferències de modelatge del Mac'),
  OptionsMigrate:cmd('Migra les preferències des d’un perfil de Rhino anterior'),
  Reset:cmd('Restableix les preferències de modelatge per defecte'),
  RefreshShade:cmd('Reconstrueix les malles d’ombrejat de la vista'),
  ClearAnalysisMeshes:cmd('Suprimeix les malles d’anàlisi del document'),
  ClearAllMeshes:cmd('Suprimeix les malles de render i anàlisi del document'),
  Purge:cmd('Elimina recursos sense ús'),
  AddObjectsToBlock:cmd('Afegeix objectes a la definició de bloc',[{type:'object',label:'Tria una instància del bloc'},{type:'objects',label:'Tria els objectes que vols afegir i prem Retorn'}]),
  BlockEdit:cmd('Edita la geometria de la definició del bloc',[],1),
  ExportLinkedBlocks:cmd('Desa els fitxers dels blocs enllaçats en un ZIP'),
  ExportBlockAttributes:cmd('Exporta les propietats i els atributs del bloc',[],1),
  AddMissingBlockAttributeKeys:cmd('Restaura les claus de text dels blocs',[],1),
  ConvertTextToBlockAttribute:cmd('Converteix textos en atributs de bloc',[],1),
}
export const workflowVariants20 = Object.fromEntries(Object.keys(workflowCommands20).map(c=>[c.toLowerCase(),c]))

export function promptBlockInsertion20(m,cmd,ids,args,axes,opts,ui) {
  if (!ui?.dialog) return false
  const members=cmd==='Block'?ids:owned(t=>{
    const table=t(m.doc.instanceDefinitions())
    for(let i=0;i<table.count;i++) {
      const def=t(table.get(i))
      if(def && def.name.toLowerCase()===args[0].trim().toLowerCase()) return def.getObjectIds()
    }
    return []
  })
  const items=memberBlockFields20(m,members)
  if(!items.length) return false
  const revision=m.revision, document=m.doc
  form18(ui,'Atributs de la instància',items.map(f=>[f.prompt || f.key,'text',f.value]),(...values)=>{
    if (m.revision!==revision || m.doc!==document) throw Error('El model ha canviat. Torna a inserir el bloc.')
    const result=m.change(()=>{
      const added=executeBlocks(m,cmd,ids,args,axes,opts)
      for(const id of added)m.withObject(id,(_g,attrs)=>items.forEach(({key},i)=>attrs.setUserString(key,values[i])))
      return added
    })
    ui.changed(result)
  })
  return true
}

function useInstances(m,ids,fn) {
  return owned(own=>{
    const table=own(m.doc.instanceDefinitions())
    return ids.map(id=>m.withObject(id,(g,a,t)=>{
      if (!(g instanceof m.r.InstanceReference)) throw Error('Selecciona només instàncies de bloc.')
      const d=t(table.findId(g.parentIdefId))
      if (!d) throw Error('La definició del bloc no és al model.')
      return fn(id,d,a)
    }))
  })
}
export function tableOfBlockAttributes20(m,ids) {
  const properties=['Block definition','Description','Object ID','Instance name','Layer','Source archive']
  const keys=new Map(),layers=m.layerList()
  const rows=useInstances(m,ids,(id,def,attr)=>{
    const row=[def.name,def.description,id,attr.name,layers.find(l=>l.index===attr.layerIndex)?.name??'',def.sourceArchive]
    const text=new Map()
    for (const [key,value] of attr.getUserStrings()) {
      const folded=key.toLowerCase()
      if (!keys.has(folded)) keys.set(folded,key)
      text.set(folded,value)
    }
    return {row,text}
  })
  const users=[...keys].sort((a,b)=>a[1].localeCompare(b[1]))
  const columns=[...properties,...users.map(([,key])=>key)]
  return {columns, properties:properties.length, rows:rows.map(r=>[...r.row,...users.map(([key])=>r.text.get(key)??'')])}
}
export function blockAttributeCSV20(table,selected) {
  if (!selected.length || selected.some(i=>!Number.isInteger(i)||i<0||i>=table.columns.length))
    throw Error('Tria almenys una propietat o un atribut vàlid.')
  const escape = s => '"'+String(s??'').replaceAll('"','""')+'"'
  const rows=[table.columns,...table.rows]
  return new TextEncoder().encode('\ufeff'+rows.map(row=>selected.map(i=>escape(row[i])).join(',')).join('\r\n')+'\r\n')
}
function textKey(m,id) {
  return m.withObject(id,g=>{
    if (!(g instanceof m.r.Text)) throw Error('Selecciona només objectes de text del model.')
    const text=String(g.plainTextWithFields??'').trim()
    if (!text || text.includes('%<') || /[\u0000-\u001f]/.test(text)) throw Error('La clau necessita text literal en una sola línia.')
    return text
  })
}
export function convertBlockText20(m,records) {
  m.editable(records.map(r=>r.id))
  for (const {id,key,prompt,value} of records) {
    if(textKey(m,id)!==key) throw Error('El text ha canviat abans de confirmar.')
    if (![key,prompt,value].every(v=>typeof v==='string' && !/[\u0000-\u001f]/.test(v) && !v.includes('>%')))
      throw Error('La clau, la pregunta i el valor han de tenir una sola línia.')
    const raw='%<UserText('+['block',key,prompt,value].map(v=>JSON.stringify(v)).join(',')+')>%'
    m.withObject(id,(g,_a,t)=>{
      if(!m.subdKernel)throw Error('Cal carregar el nucli de text 3DM.')
      const styles=m.doc.dimstyles();t({delete:()=>m.doc.delete.call(styles)})
      const style=t(styles.findId(g.dimensionStyleId)) || t(new m.r.DimensionStyle())
      g.setRichText(m.subdKernel.AnnotationBase.plainTextToRtf(raw),style)
      if (!fieldsOfBlockText20(g.plainTextWithFields).some(f=>f.key===key && f.value===value)) throw Error('El nucli 3DM no ha conservat el camp de text del bloc.')
    })
  }
}
export function restoreBlockKeys20(m,ids) {
  m.editable(ids)
  return useInstances(m,ids,(_id,definition,attributes)=>writeMissingBlockFields20(m,definition,attributes).length).reduce((a,b)=>a+b,0)
}
function toBase64(bytes) {
  let s=''
  for (let i=0;i<bytes.length;i+=32768) s+=String.fromCharCode(...bytes.subarray(i,i+32768))
  return btoa(s)
}
function withoutMeshes20(kernel,bytes,version,includeRender) {
  return owned(t=>{
    const d=t(kernel.File3dm.fromByteArray(bytes)),o=t(new kernel.File3dmWriteOptions())
    if (!d) throw Error('No s’ha pogut llegir el 3DM per a la còpia incremental.')
    o.version=version
    o.saveUserData=true
    for (const name of ['Surface','Brep','Extrusion','SubD']) {
      o.enableRenderMeshes(kernel.ObjectType[name],!includeRender)
      o.enableAnalysisMeshes(kernel.ObjectType[name],false)
    }
    return new Uint8Array(d.toByteArray(o))
  })
}
export const incrementalBytes20=(kernel,bytes)=>withoutMeshes20(kernel,bytes,9,true)
export function clearMeshCaches20(m,all) {
  if(!m.subdKernel)throw Error('Cal carregar el nucli 3DM per actualitzar les malles.')
  const bytes=withoutMeshes20(m.subdKernel,m.bytes(),8,all)
  const doc=m.r.File3dm.fromByteArray(bytes)
  if(!doc)throw Error('No s’ha pogut verificar el model amb les malles actualitzades.')
  const active=m.activeLayer
  m.swap(doc)
  m.activeLayer=active
}
export async function purgeUnusedModelComponents(m, categories, invoke) {
  const document=m.doc, revision=m.revision, activeIndex=m.activeLayer
  const active=m.layerList().find(layer=>layer.index===activeIndex)?.id
  if (!active || !invoke) throw Error('Cal un document i el nucli de macOS per eliminar recursos sense ús.')
  const result=await invoke({
    operation:'purge-unused', geometry:documentBytesArchive(m.bytes()), categories, active,
  })
  if (m.doc!==document || m.revision!==revision || m.activeLayer!==activeIndex)
    throw Error('El document o la capa activa ha canviat durant l’operació.')
  if (result==='') return false
  const bytes=typeof result==='string' ? Uint8Array.from(atob(result),c=>c.charCodeAt(0)) : result.bytes
  const next=m.r.File3dm.fromByteArray(bytes)
  if (!next) throw Error('No s’ha pogut llegir el document netejat.')
  const layers=next.layers()
  let layerIndex
  try {
    layerIndex=owned(t=>t(layers.findId(active))?.index)
  } finally { next.delete.call(layers) }
  if (layerIndex===undefined) {
    next.delete()
    throw Error('La neteja no ha conservat la capa activa.')
  }
  try {
    return m.change(()=>{
      m.swap(next)
      m.activeLayer=layerIndex
      if (typeof result!=='string') {
        m.namedSectionStyles=result.namedSectionStyles
        m.sectionStyleCopies.clear()
      }
      return true
    })
  } catch (error) {
    if (!next.isDeleted()) next.delete()
    throw error
  }
}
export function executeWorkflow20(m,cmd,ids,args,axes,options,view,h) {
  const ui=h.rui18(), change=fn=>{const out=m.change(fn);ui.changed?.(ids);return out}
  if (cmd==='BlockEdit') {
    if(ids.length!==1)throw Error('Selecciona una sola instància de bloc.')
    ui.openBlockEditor(ids[0])
    return {}
  }
  if (cmd==='Purge') {
    const channel=globalThis.webkit?.messageHandlers?.geometryKernel
    return form18(ui,'Recursos sense ús',[
      ['Definicions de bloc','checkbox',true],['Capes','checkbox',true],
      ['Grups','checkbox',true],['Patrons de trama','checkbox',true],
      ['Tipus de línia','checkbox',true],['Estils d’anotació','checkbox',true],
      ['Materials','checkbox',true],['Textures','checkbox',true],['Entorns','checkbox',true],
    ],(...selected)=>{
      const categories=selected.reduce((mask,checked,index)=>checked ? mask | (1 << index) : mask,0)
      if (!categories) throw Error('Tria almenys un tipus de recurs.')
      purgeUnusedModelComponents(m,categories,ui.purgeArchive || h.geometryKernel || channel?.postMessage.bind(channel))
        .then(changed=>{
          if (changed) ui.changed?.(ids)
          ui.notice(changed ? 'S’han eliminat els recursos sense ús.' : 'No s’ha eliminat cap recurs.')
        },error=>ui.notice(error.message,true))
    })
  }
  if(cmd==='OptionsExport'){
    ui.studio.saveFile(exportRhinoOptions20(ui.views),'Opcions de modelatge.rhsettings','rhsettings')
    return {}
  }
  if(cmd==='Reset'){
    const defaults={snapSpacing:1,gridSpacing:1,gridLineCount:70,gridThickFrequency:5,showGrid:true,showGridAxes:true,showWorldAxes:true,orthoAngle:90,planar:false,osnapMask:0x3f}
    applyRhinoOptions20(ui.views,defaults,Object.keys(defaults).filter(k=>Object.hasOwn(optionFields20,k)))
    ui.workspace?.snapChanged?.()
    ui.notice?.('Preferències de modelatge restablertes als valors per defecte.')
    return {}
  }
  if(cmd==='OptionsImport'||cmd==='OptionsMigrate'){
    const picker=document.createElement('input');picker.type='file';picker.accept='.rhsettings,.rhs,.plist'
    picker.onchange=async()=>{try{
      const file=picker.files[0];if(!file)return
      if(file.size>64*1024*1024)throw Error('El contenidor d’opcions supera 64 MiB.')
      const {values,other,unknownSnapBits}=readRhinoOptions20(new Uint8Array(await file.arrayBuffer()),file.name),keys=Object.keys(values)
      if(other || unknownSnapBits) ui.notice('Preferències compatibles: '+keys.length+'. Altres claus del perfil: '+other+(unknownSnapBits?'. Inclou referències Osnap addicionals.':'.'))
      form18(ui,'Preferències de modelatge',keys.map(key=>[optionFields20[key].label,'checkbox',true]),(...chosen)=>{
        applyRhinoOptions20(ui.views,values,keys.filter((_key,i)=>chosen[i]));ui.workspace.snapChanged()
      })
    }catch(error){ui.notice(error.message,true)}}
    picker.click();return {}
  }
  if (cmd==='AddObjectsToBlock') {
    const bridge=globalThis.webkit?.messageHandlers?.workflowModel20
    addBlockMembers20(m,args[0],args[1],bridge?.postMessage.bind(bridge)).then(result=>ui.changed(result),error=>ui.notice(error.message,true))
    return {}
  }
  if (cmd==='ClearAnalysisMeshes'||cmd==='ClearAllMeshes'||cmd==='RefreshShade') {
    const all=cmd==='ClearAllMeshes'
    m.change(()=>clearMeshCaches20(m,all||cmd==='RefreshShade'))
    if(ui.views.surfaceAnalysis){ui.views.surfaceAnalysis.items.clear();ui.views.surfaceAnalysis.version++;ui.views.surfaceAnalysis.cache=new WeakMap()}
    if(all)ui.views.setDisplayMode('Wireframe',true)
    ui.changed?.(ids)
    return {}
  }
  if (cmd==='Revert' || cmd==='SetWorkingFolder') {
    if (!ui.post('workflowFile20',{operation:cmd==='Revert'?'revert':'workingFolder'}))
      throw Error('Aquesta ordre necessita el selector de fitxers de la finestra macOS.')
    return {}
  }
  if (cmd==='AutoSave'||cmd==='IncrementalSave') {
    const source=m.doc, name=ui.filename()
    const revision=m.revision
    const run=async()=>{
      const bytes=await (ui.documentBytes?.()??m.bytes())
      if (source!==m.doc || revision!==m.revision) throw Error('El document ha canviat durant la còpia. Torna a executar-la.')
      const small=cmd==='IncrementalSave'
      if (small && !m.subdKernel) throw Error('Cal carregar el nucli 3DM actual per a la còpia incremental.')
      const result=small ? incrementalBytes20(m.subdKernel,bytes) : bytes
      if (!ui.post('workflowFile20',{operation:small?'incremental':'autosave',name,bytes:toBase64(result)}))
        throw Error('La còpia necessita l’accés als fitxers de la finestra macOS.')
    }
    run().catch(e=>ui.notice(e.message,true))
    return {}
  }
  if (cmd==='ExportLinkedBlocks') {
    const exportZip=async()=>{
      const manager=await ui.linkedBlocks20()
      const result=await manager.exportZip()
      ui.studio.saveFile(result.bytes,ui.filename().replace(/\.3dm$/i,'')+'-blocs.zip','zip')
      if(result.warnings.length)ui.notice(result.warnings.map(w=>w.name+' · '+w.message).join(' '),true)
    }
    exportZip().catch(e=>ui.notice(e.message,true))
    return {}
  }
  if (cmd==='ExportBlockAttributes') {
    const table=tableOfBlockAttributes20(m,ids)
    return form18(ui,'Exporta atributs de bloc',table.columns.map((c,i)=>[(i<table.properties?'Propietat · ':'Atribut · ')+c,'checkbox',true]),(...values)=>{
      ui.studio.saveFile(blockAttributeCSV20(table,values.flatMap((v,i)=>v?[i]:[])),'Atributs de bloc.csv','csv')
    })
  }
  if (cmd==='AddMissingBlockAttributeKeys') {
    const restored=change(()=>restoreBlockKeys20(m,ids))
    return {message:restored+' claus d’atribut restaurades.',ids}
  }
  if (cmd==='ConvertTextToBlockAttribute') {
    const texts=ids.map(id=>({id,key:textKey(m,id)}))
    return form18(ui,'Converteix text en atributs de bloc',texts.flatMap(({key})=>[['Pregunta · '+key,'text',''],['Valor inicial · '+key,'text','']]),(...values)=>{
      change(()=>convertBlockText20(m,texts.map((t,i)=>({...t,prompt:values[2*i],value:values[2*i+1]}))))
    })
  }
  throw Error('Ordre de document desconeguda.')
}
