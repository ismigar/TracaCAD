import {owned} from './model.js'
import {createDrawingBlock} from './cad-blocks.js'
import {V} from './math.js'
import {preserveClipStyles} from './cad-clip-style-archive.js'

const nil='00000000-0000-0000-0000-000000000000'
const prefix='Traça CAD 3DM 1\n'
let latest=null
const text=label=>({type:'text',label}), point=label=>({type:'point',label})
const spec=(label,args=[],n=0)=>[label,'Porta-retalls',args,n]
export const clipboardCommands={
  CopyToClipboard:spec('Copia la selecció al porta-retalls',[],1),
  CopyToClipboardAt:spec('Copia amb un punt base',[point('Punt base')],1),
  Cut:spec('Retalla la selecció',[],1),CutAt:spec('Retalla amb un punt base',[point('Punt base')],1),
  Paste:spec('Enganxa els objectes'),PasteAt:spec('Enganxa en un punt',[point('Punt d’inserció')]),
  PasteAsBlock:spec('Enganxa com a bloc',[text('Nom únic del bloc')]),
  PasteCurrentLayer:spec('Enganxa a la capa actual'),
}
export const clipboardVariants={'selnone paste changetocurrentlayer':'PasteCurrentLayer'}
function tableOf(doc,name,t){
  const table=doc[name]()
  t({delete:()=>doc.delete.call(table)})
  return table
}
export function selectionArchive(m,ids,origin=null){
  if(!ids.length)throw Error('Cal seleccionar objectes per copiar.')
  const wanted=new Set(ids)
  return owned(t=>{
    const doc=t(m.r.File3dm.fromByteArray(m.bytes())),table=tableOf(doc,'objects',t)
    const erase=[]
    for(let i=0;i<table.count;i++)owned(k=>{
      const obj=k(table.get(i)),a=k(obj.attributes()),g=k(obj.geometry())
      if(a.isInstanceDefinitionObject)return
      if(wanted.has(a.id)){if(g instanceof m.r.Light)throw Error('El nucli del porta-retalls no pot transferir llums.');wanted.delete(a.id)}
      else {if(g instanceof m.r.Light)throw Error('Aquest arxiu conté llums que el nucli no pot excloure de la selecció.');erase.push(a.id)}
    })
    if(wanted.size)throw Error('Un objecte seleccionat ja no existeix.')
    erase.forEach(id=>table.delete(id))
    if(origin) {const settings=t(doc.settings());settings.modelBasePoint=origin}
    return preserveClipStyles(new Uint8Array(doc.toByteArray()),m.clipStyles)
  })
}
function base64(bytes){let binary='';for(let i=0;i<bytes.length;i+=24576)binary+=String.fromCharCode(...bytes.subarray(i,i+24576));return btoa(binary)}
function packageText(clip){return prefix+JSON.stringify({ids:clip.ids,origin:clip.origin,data:base64(clip.bytes)})}
function parseText(s){
  if(!s?.startsWith(prefix)||s.length>64e6)throw Error('El porta-retalls no conté geometria 3DM de Traça.')
  const v=JSON.parse(s.slice(prefix.length));if(!Array.isArray(v.ids)||!v.ids.length||!v.ids.every(s=>typeof s==='string')||!Array.isArray(v.origin)||v.origin.length!==3||!v.origin.every(Number.isFinite))throw Error('Porta-retalls 3DM malmès.')
  return {...v,bytes:Uint8Array.from(atob(v.data),c=>c.charCodeAt(0))}
}
function writeClipboard(value,h){
  const str=packageText(value)
  if(new TextEncoder().encode(str).length>64e6)throw Error('La selecció supera el límit del porta-retalls 3DM.')
  latest=value
  try{globalThis.localStorage?.setItem('traca.clipboard.3dm',str)}catch{}
  if(!h?.post?.('modelClipboard',{text:str}))globalThis.navigator?.clipboard?.writeText(str).catch(()=>{})
}
function readClipboard(){
  try{const s=globalThis.localStorage?.getItem('traca.clipboard.3dm'); if(s)return parseText(s)}catch{}
  if(!latest)throw Error('No hi ha objectes al porta-retalls de Traça.')
  return latest
}
function importDependencies(m,source,t){
  const layers=tableOf(source,'layers',t), materials=tableOf(source,'materials',t),
    groups=tableOf(source,'groups',t), dstMaterials=tableOf(m.doc,'materials',t),dstGroups=tableOf(m.doc,'groups',t),
    styles=tableOf(source,'dimstyles',t),dstStyles=tableOf(m.doc,'dimstyles',t),
    defs=tableOf(m.doc,'instanceDefinitions',t), cache=new Map()
  function layer(index){
    if(cache.has(index))return cache.get(index)
    const src=t(layers.findIndex(index));if(!src)throw Error('Capa d’origen absent.')
    const known=t(m.layers.findId(src.id));if(known){cache.set(index,known.index);return known.index}
    let parent=nil
    if(src.parentLayerId!==nil){const p=t(layers.findId(src.parentLayerId));if(!p)throw Error('Falta la capa superior.');parent=t(m.layers.findIndex(layer(p.index))).id}
    const same=m.layerList().find(l=>l.name===src.name&&(!l.parent&&parent===nil||l.parent===parent))
    if(same){cache.set(index,same.index);return same.index}
    src.parentLayerId=parent;const added=m.layers.add(src);if(added<0)throw Error('No s’ha pogut copiar la capa.');cache.set(index,added);return added
  }
  function material(a){
    if(a.materialIndex<0)return
    const src=t(materials.findIndex(a.materialIndex));if(!src)throw Error('Falta el material de l’objecte.')
    for(let i=0;i<dstMaterials.count;i++){const dst=t(dstMaterials.get(i));if(dst?.id===src.id){a.materialIndex=i;return}}
    const idx=dstMaterials.add(src);if(idx<0)throw Error('No s’ha pogut copiar el material.');a.materialIndex=idx
  }
  return (g,a,current)=>{
    if(g instanceof m.r.InstanceReference&&!t(defs.findId(g.parentIdefId)))throw Error('Importa primer la definició de bloc del 3DM d’origen.')
    if('dimensionStyleId' in g&&!t(dstStyles.findId(g.dimensionStyleId))){
      const style=t(styles.findId(g.dimensionStyleId));if(style)dstStyles.add(style)
    }
    a.layerIndex=current?m.activeLayer:layer(a.layerIndex);material(a)
    const indexes=a.getGroupList();a.removeFromAllGroups()
    for(const i of indexes){const group=t(groups.findIndex(i));if(!group)throw Error('Falta un grup del porta-retalls.')
      let g2=t(dstGroups.findName(group.name));if(!g2){dstGroups.add(group);g2=t(dstGroups.findName(group.name))}
      if(!g2)throw Error('No s’ha pogut copiar el grup.');a.addToGroup(g2.index)}
  }
}
export function pasteArchive(m,clip,target,asBlock,currentLayer=false){
  return owned(t=>{
    const source=t(m.r.File3dm.fromByteArray(clip.bytes));if(!source)throw Error('Fitxer del porta-retalls invàlid.')
    const table=tableOf(source,'objects',t), resolve=importDependencies(m,source,t), delta=V.sub(target??clip.origin,clip.origin)
    const srcUnit=t(source.settings()).modelUnitSystem
    if(srcUnit.value!==m.settings.modelUnitSystem.value)throw Error('Les unitats del porta-retalls i del document han de coincidir.')
    const ids=clip.ids.map(id=>{
      const obj=t(table.findId(id));if(!obj)throw Error('El porta-retalls no conté un objecte referenciat.')
      const g=t(obj.geometry()),a=t(obj.attributes());resolve(g,a,currentLayer)
      if(delta.some(n=>n!==0)&&!g.translate(delta))throw Error('La geometria del porta-retalls no es pot traslladar.')
      return m.checkId(m.objects.add(g,a))
    })
    return asBlock?[createDrawingBlock(m,asBlock,target??clip.origin,ids,t(m.attr(asBlock)),t)]:ids
  })
}
export function executeClipboard(m,cmd,ids,args,axes,opts,view,h){
  const ui=h.rui18?.()
  if(cmd.startsWith('Copy')||cmd.startsWith('Cut')){
    m.editable(ids)
    if(m.namedSectionStyles && ui?.copyNamedSectionObjects){
      const doc=m.doc, revision=m.revision, origin=args[0]??[0,0,0]
      ui.copyNamedSectionObjects(selectionArchive(m,ids),m.namedSectionStyles)
        .then(bytes=>{
          if(m.doc!==doc||m.revision!==revision)throw Error('El document ha canviat mentre es copiaven els objectes.')
          writeClipboard({bytes,ids:[...ids],origin},ui)
          if(cmd.startsWith('Cut')){m.change(()=>m.remove(ids));h.changed([])}
          else h.notice(ids.length+' objectes copiats.')
        }).catch(error=>h.notice(error.message,true))
      return {}
    }
    const clip={bytes:selectionArchive(m,ids),ids:[...ids],origin:args[0]??[0,0,0]}
    writeClipboard(clip,ui)
    if(cmd.startsWith('Cut'))m.remove(ids)
    return cmd.startsWith('Copy')?{message:ids.length+' objectes copiats.'}:[]
  }
  const apply=clip=>{
    const target=cmd==='PasteAt'?args[0]:null
    const from9=new TextDecoder().decode(clip.bytes.subarray(24,32)).trim()==='90'
    if(from9||m.namedSectionStyles){
      if(!ui?.pasteNamedSectionObjects)throw Error('Cal l’app de macOS per enganxar els estils de secció.')
      ui.pasteNamedSectionObjects(clip,target,cmd==='PasteCurrentLayer',cmd==='PasteAsBlock'?args[0]:null)
        .catch(error=>h.notice(error.message,true))
      return null
    }
    return m.change(()=>pasteArchive(m,clip,target,cmd==='PasteAsBlock'?args[0]:null,cmd==='PasteCurrentLayer'))
  }
  if(globalThis.window?.webkit && ui?.post){
    const token=crypto.randomUUID(),doc=m.doc,revision=m.revision
    globalThis.tracaModelClipboardText=(key,text)=>{
      if(key!==token)return
      delete globalThis.tracaModelClipboardText
      try{
        if(m.doc!==doc||m.revision!==revision)throw Error('El document ha canviat mentre es llegia el porta-retalls.')
        const pasted=apply(parseText(text))
        if(pasted)h.changed(pasted)
      }catch(error){h.notice(error.message,true)}
    }
    if(ui.post('readModelClipboard',{token}))return {}
    delete globalThis.tracaModelClipboardText
  }
  const pasted=apply(readClipboard())
  if(pasted)h.changed(pasted)
  return pasted?{ids:pasted}:{}
}
export {parseText as parseClipboardText}
