import { getKernel } from './interop-3dm9.js'
import { LinkedModels20, openLinkedSource20 } from './cad-linked-models20.js'

const maximumFiles=128, maximumBytes=256*1024*1024

export class Worksession {
  constructor(model,{read,linkedRead,changed,release}) {
    this.model=model
    this.read=read
    this.linkedRead=linkedRead
    this.changed=changed
    this.release=release
    this.files=new Map()
    this.pending=new Map()
    this.generation=0
    this.missing=[]
    this.activeStyle=null
    this.previousActiveStyle=null
    this.model.worksessionReferences=new Map()
  }
  dispose(record) {
    record.links.clear()
    record.source.model.dispose()
  }
  clear() {
    this.generation++
    for (const token of new Set([...this.files.keys(),...this.pending.keys()])) this.release(token)
    for (const record of this.files.values()) this.dispose(record)
    this.files.clear()
    this.pending.clear()
    this.missing=[]
    this.activeStyle=null
    this.previousActiveStyle=null
    this.model.worksessionReferences.clear()
  }
  list() {return [...this.files.values()]}
  async attach(files,missing=null) {
    const failures=[], generation=this.generation
    if (missing) this.missing=missing
    for (const file of files) {
      if (generation!==this.generation) {this.release(file.token);continue}
      try {await this.load(file)}
      catch(error){failures.push(file.name+' · '+error.message)}
    }
    return failures
  }
  async load(file,refresh=false) {
    const token=file.token, previous=this.files.get(token)
    if (this.pending.has(token) || (previous && !refresh)) return
    const ticket=Symbol(), generation=this.generation
    this.pending.set(token,ticket)
    const current=()=>this.pending.get(token)===ticket && generation===this.generation
    let source,links
    try {
      if (!previous && this.files.size>=maximumFiles) throw Error('S’ha superat el límit de models adjunts.')
      const {bytes}=await this.read(token)
      const used=this.list().reduce((sum,entry)=>sum+(entry===previous ? 0 : entry.size),0)
      if (used+bytes.length>maximumBytes) throw Error('Els models adjunts superen el límit de memòria.')
      const kernel=await getKernel()
      if (!current()) return
      source=await openLinkedSource20(this.model.r,kernel,bytes)
      links=new LinkedModels20(source.model,this.linkedRead)
      await links.refresh(token,bytes)
      if (!current()) return
      const oldIds=new Map(previous?.rows.map(ref=>[ref.sourceId,ref.id]))
      const overrides=file.layers?.map(({id,...style})=>[id.toLowerCase(),style])
      const record={...file,source,links,visible:previous?.visible ?? file.visible ?? true,
        locked:previous?.locked ?? file.locked ?? false,color:previous?.color ?? file.color,size:bytes.length,
        layers:new Map(previous?.layers ?? overrides)}
      const sourceLayers=source.model.layerList()
      const layersById=new Map(sourceLayers.map(layer=>[layer.id.toLowerCase(),layer]))
      const layersByIndex=new Map(sourceLayers.map(layer=>[layer.index,layer]))
      function layerChain(index) {
        const chain=new Map()
        for(let layer=layersByIndex.get(index);layer&&!chain.has(layer.id);layer=layersById.get(layer.parent.toLowerCase()))
          chain.set(layer.id,layer)
        return [...chain.values()]
      }
      record.rows=source.model.entries(null,{ignoreLayerVisibility:true}).filter(info=>info.visible&&info.kind!=='Light').map(info=>({
        id:oldIds.get(info.id) || crypto.randomUUID(),sourceId:info.id,info,source:source.model,
        layerChain:layerChain(info.layer),
        scale:()=>kernel.RhinoMath.unitScale(
          kernel.UnitSystem.values[record.source.model.settings.modelUnitSystem.value],
          kernel.UnitSystem.values[this.model.settings.modelUnitSystem.value],
        ),
      }))
      this.files.set(token,record)
      if (previous) this.dispose(previous)
      // Ownership has moved to the session. A cancelled load disposes its own source.
      source=null
      this.sync()
    } finally {
      if (source) {links?.clear();source.model.dispose()}
      if (this.pending.get(token)===ticket) {
        this.pending.delete(token)
        if (!this.files.has(token)) this.release(token)
      }
    }
  }
  async refresh(token) {
    const file=this.files.get(token)
    if (file) await this.load({token,name:file.name,path:file.path},true)
  }
  detach(token) {
    const file=this.files.get(token)
    if (!file) return
    this.pending.delete(token)
    this.files.delete(token)
    this.dispose(file)
    this.release(token)
    this.sync()
  }
  promote(token) {
    const file=this.files.get(token)
    if (!file) return
    this.previousActiveStyle=this.activeStyle
    this.activeStyle={visible:file.visible,locked:file.locked,color:file.color,layers:this.layerSettingsFor(file)}
    this.pending.delete(token)
    this.files.delete(token)
    this.dispose(file)
    this.sync()
  }
  async attachPreviousActive(files) {
    const style=this.previousActiveStyle
    this.previousActiveStyle=null
    return this.attach(files.map(file=>({...file,...style})))
  }
  sync() {
    const references=this.model.worksessionReferences
    references.clear()
    for (const file of this.files.values()) if (file.visible) {
      for (const ref of file.rows) {
        const layers=ref.layerChain.map(layer=>this.layerStyle(file,layer))
        if (layers.some(layer=>!layer.visible)) continue
        const locked=file.locked || ref.info.objectLocked || layers.some(layer=>layer.locked)
        const color=ref.info.colorByLayer ? layers[0]?.color ?? file.color ?? ref.info.color : ref.info.color
        references.set(ref.id,{...ref,info:{...ref.info,color,referenceLocked:locked}})
      }
    }
    this.changed()
  }
  layerStyle(file,layer) {
    const {visible,locked,color}=layer
    return {visible,locked,color,...file.layers.get(layer.id.toLowerCase())}
  }
  editLayer(file,layer,update) {
    const id=layer.id.toLowerCase()
    file.layers.set(id,{...file.layers.get(id),...update})
    this.sync()
  }
  layerSettingsFor(file) {
    return file.source.model.layerList().filter(layer=>file.layers.has(layer.id.toLowerCase())).map(layer=>({
      ...file.layers.get(layer.id.toLowerCase()),id:layer.id,
      baseVisible:layer.visible,baseLocked:layer.locked,baseColor:layer.color,
    }))
  }
  layerSettings() {
    return this.list().map(file=>({token:file.token,visible:file.visible,locked:file.locked,color:file.color,
      layers:this.layerSettingsFor(file)}))
  }
}

export function worksessionPanel({session,title,dialog,attach,open,save,activate,notice}) {
  const form=document.createElement('section')
  const button=(text,run)=>{
    const element=document.createElement('button')
    element.type='button'
    element.textContent=text
    element.onclick=async()=>{
      element.disabled=true
      try {await run()}
      catch(error){notice(error.message,true)}
      finally {if(element.isConnected)element.disabled=false}
    }
    return element
  }
  const active=document.createElement('p')
  active.textContent='Model actiu · '+title
  form.append(active,button('Adjunta models 3DM…',attach),button('Obre sessió RWS…',open),button('Desa sessió RWS…',save))
  const list=document.createElement('div')
  list.id='worksession-models'
  form.append(list)
  function visibility(text,value,change) {
    const label=document.createElement('label')
    const input=document.createElement('input')
    input.type='checkbox'
    input.checked=value
    input.onchange=()=>change(input.checked)
    label.append(input,document.createTextNode(text))
    return label
  }
  function colorControl(name,value,change) {
    const input=document.createElement('input')
    input.type='color'
    input.value=value
    input.setAttribute('aria-label',name)
    input.onchange=()=>change(input.value)
    return input
  }
  const rebuild=()=>{
    const expanded=new Set([...list.querySelectorAll('details[open]')].map(element=>element.dataset.token))
    list.replaceChildren()
    for (const path of session.missing) {
      const entry=document.createElement('p')
      entry.textContent='Model no trobat · '+path
      list.append(entry)
    }
    for (const file of session.list()) {
      const group=document.createElement('fieldset')
      const legend=document.createElement('legend')
      legend.textContent=file.name
      const path=document.createElement('p')
      path.textContent=file.path
      group.append(legend,path,visibility('Mostra el model',file.visible,visible=>{
        file.visible=visible;session.sync()
      }),visibility('Bloca el model',file.locked,locked=>{
        file.locked=locked;session.sync()
      }),colorControl('Color del model '+file.name,file.color ?? '#000000',color=>{
        file.color=color;session.sync()
      }),button('Fes-lo actiu…',()=>activate(file.token)),button('Actualitza',()=>session.refresh(file.token)),
        button('Desadjunta',()=>session.detach(file.token)))
      const layers=document.createElement('details'), summary=document.createElement('summary')
      layers.dataset.token=file.token
      layers.open=expanded.has(file.token)
      summary.textContent='Capes'
      layers.append(summary)
      for (const layer of file.source.model.layerList()) {
        const row=document.createElement('div')
        const style=session.layerStyle(file,layer)
        row.append(visibility(layer.name,style.visible,visible=>session.editLayer(file,layer,{visible})),
          visibility('Bloca '+layer.name,style.locked,locked=>session.editLayer(file,layer,{locked})),
          colorControl('Color de la capa '+layer.name,style.color,color=>session.editLayer(file,layer,{color})))
        layers.append(row)
      }
      group.append(layers)
      list.append(group)
    }
  }
  rebuild()
  dialog('Models de referència',form)
  return ()=>{if(form.isConnected)rebuild()}
}
