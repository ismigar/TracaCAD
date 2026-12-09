import {Model,owned} from './model.js'

function referencedBy(m,table,definitionId,target,seen,own) {
  if(definitionId===target)return true
  if(seen.has(definitionId))return false
  seen.add(definitionId)
  const def=own(table.findId(definitionId))
  if(!def)throw Error('Falta una definició de bloc a l’arbre de referències.')
  return def.getObjectIds().some(id=>m.withObject(id,g=>g instanceof m.r.InstanceReference && referencedBy(m,table,g.parentIdefId,target,seen,own)))
}
export function prepareBlockMembers20(m,instanceId,members) {
  if(!members.length || members.includes(instanceId))throw Error('Tria geometria diferent del bloc de destinació.')
  const ids=[...new Set(members)],r=m.r,temp=new Model(r)
  try {
    m.editable([instanceId,...ids])
    temp.load(m.bytes());temp.subdKernel=m.subdKernel
    return owned(t=>{
      const table=t(temp.doc.instanceDefinitions())
      return temp.withObject(instanceId,g=>{
        if(!(g instanceof r.InstanceReference))throw Error('Selecciona una instància de bloc incrustada.')
        const def=t(table.findId(g.parentIdefId)),xf=t(g.xform)
        if(!def || [r.InstanceDefinitionUpdateType.Linked.value,r.InstanceDefinitionUpdateType.LinkedAndEmbedded.value].includes(def.updateType.value))
          throw Error('No es poden afegir objectes a una definició vinculada.')
        if(!Number.isFinite(xf.determinant()) || xf.determinant()===0)throw Error('La transformació de la instància és singular.')
        const inverse=t(xf.tryGetInverse()),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
        if(!inverse)throw Error('No s’ha pogut invertir la transformació de la instància.')
        for(const id of ids)temp.withObject(id,(source,a,own)=>{
          if(source instanceof r.InstanceReference && referencedBy(temp,table,source.parentIdefId,def.id,new Set(),own))throw Error('El bloc no pot referenciar-se a si mateix.')
          const shape=own(source.duplicate())
          if(!shape?.transform(inverse))throw Error('No s’ha pogut transformar un objecte al sistema del bloc.')
          const box=own(shape.getBoundingBox(true))
          if(!box?.isValid)throw Error('No s’han pogut calcular els límits de la geometria afegida.')
          for(let i=0;i<3;i++){min[i]=Math.min(min[i],box.min[i]);max[i]=Math.max(max[i],box.max[i])}
          a.mode=r.ObjectMode.InstanceDefinitionObject
          temp.objects.delete(id)
          if(temp.objects.add(shape,a)!==id)throw Error('S’ha perdut la identitat d’un objecte del bloc.')
        })
        return {bytes:temp.bytes(),definition:def.id,members:ids,min,max}
      })
    })
  } finally {temp.dispose()}
}
function encode(bytes) {
  let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s)
}
export async function addBlockMembers20(m,instance,members,invoke) {
  const doc=m.doc,rev=m.revision,request=prepareBlockMembers20(m,instance,members)
  if(!invoke)throw Error('Aquesta operació necessita el nucli de blocs de macOS.')
  const bytes=await invoke({...request,bytes:encode(request.bytes)})
  if(m.revision!==rev || m.doc!==doc)throw Error('El document ha canviat mentre s’actualitzava el bloc.')
  const data=typeof bytes==='string'?Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)):bytes
  return m.change(()=>{
    const next=m.r.File3dm.fromByteArray(data)
    if(!next)throw Error('No s’ha pogut llegir la nova definició de bloc.')
    const layer=m.activeLayer;m.swap(next);m.activeLayer=layer
    owned(t=>{
      const def=t(t(m.doc.instanceDefinitions()).findId(request.definition))
      if(!def || !request.members.every(id=>def.isInstanceGeometryId(id) && m.withObject(id,(_g,a)=>a.mode.value===m.r.ObjectMode.InstanceDefinitionObject.value)))
        throw Error('L’arxiu 3DM no ha conservat els objectes com a membres del bloc.')
    })
    return [instance]
  })
}

function stageBlockMember(m,id,xform) {
  return m.withObject(id,(source,a,own)=>{
    const copy=own(source.duplicate())
    if(!copy || (xform && !copy.transform(xform)))throw Error('No s’ha pogut situar la geometria a la vista.')
    const oldMode=a.mode
    try {
      a.mode=m.r.ObjectMode.Normal
      return m.checkId(m.objects.add(copy,a))
    } finally { a.mode=oldMode }
  })
}

export function beginBlockEdit20(m, instance) {
  m.editable([instance])
  const original=m.snapshot(), undo=[...m.undoStack], redo=[...m.redoStack], saved=m.savedRevision
  const outside=m.entries().filter(row=>row.id!==instance)
  const ids=new Set([instance,...outside.map(row=>row.id)])
  const stage=m.change(()=>owned(keep=>{
    const r=m.r, table=keep(m.doc.instanceDefinitions())
    return m.withObject(instance,(geometry,attrs)=>{
      if(!(geometry instanceof r.InstanceReference))throw Error('Selecciona una instància de bloc incrustada.')
      const def=keep(table.findId(geometry.parentIdefId)), xform=keep(geometry.xform)
      if(!def || [r.InstanceDefinitionUpdateType.Linked.value,r.InstanceDefinitionUpdateType.LinkedAndEmbedded.value].includes(def.updateType.value))
        throw Error('Obre el 3DM d’origen per editar un bloc vinculat.')
      if(!Number.isFinite(xform.determinant())||xform.determinant()===0)throw Error('La transformació de la instància és singular.')
      const memberIds=def.getObjectIds()
      if(!memberIds.length)throw Error('El bloc no conté geometria editable.')
      const members=new Map()
      for (const id of memberIds) {
        const clone=stageBlockMember(m,id,xform)
        if(ids.has(clone)||members.has(clone))throw Error('No s’ha pogut crear una còpia editable independent.')
        members.set(clone,id)
      }
      for(const row of outside) if(row.visible&&!row.locked)
        m.withObject(row.id,(_g,a)=>{a.mode=r.ObjectMode.Locked})
      attrs.mode=r.ObjectMode.Hidden
      return {instance, definition:def.id, name:def.name, members, ids, original, undo, redo, saved,
        outside:outside.filter(row=>row.visible&&!row.locked), added:new Map(), extractedKey:'tracacad.block-edit.'+crypto.randomUUID()}
    })
  }))
  m.undoStack=[]
  m.redoStack=[]
  return stage
}

export function availableBlockEditObjects20(m, session) {
  const live=new Set(m.entries().map(row=>row.id))
  const added=new Set([...session.added].filter(([copy])=>live.has(copy)).map(([,id])=>id))
  return owned(keep=>{
    const table=keep(m.doc.instanceDefinitions())
    return session.outside.filter(row=>live.has(row.id)&&!added.has(row.id)&&
      m.withObject(row.id,geometry=>!(geometry instanceof m.r.InstanceReference)||
        !referencedBy(m,table,geometry.parentIdefId,session.definition,new Set(),keep)))
  })
}

export function addBlockEditObjects20(m, session, ids) {
  const available=new Set(availableBlockEditObjects20(m,session).map(row=>row.id))
  if(!ids.length||ids.some(id=>!available.has(id)))throw Error('Tria almenys un objecte disponible del model.')
  const added=m.change(()=>ids.map(id=>{
    const copy=stageBlockMember(m,id)
    m.withObject(id,(_g,attrs)=>{attrs.mode=m.r.ObjectMode.Hidden})
    return [copy,id]
  }))
  for(const [copy,id] of added)session.added.set(copy,id)
  return added.map(([copy])=>copy)
}

export function extractBlockEditObjects20(m, session, ids) {
  const selected=ids.filter(id=>!session.ids.has(id))
  if(!selected.length)throw Error('Selecciona els objectes del bloc que vols separar.')
  m.change(()=>{
    for(const id of selected)m.withObject(id,(_g,attrs)=>attrs.setUserString(session.extractedKey,'1'))
  })
  return selected
}

export function cancelBlockEdit20(m, session) {
  m.restore(session.original)
  m.undoStack=session.undo
  m.redoStack=session.redo
  m.savedRevision=session.saved
}

export function prepareBlockEdit20(m, session) {
  const stageRows=m.entries().filter(row=>!session.ids.has(row.id))
  if(!stageRows.length)throw Error('El bloc ha de tenir almenys un objecte.')
  const r=m.r, temp=new Model(r)
  try {
    temp.load(session.original.bytes)
    const savedLayers=new Map(temp.layerList().map(layer=>[layer.id,layer.index]))
    return owned(t=>{
      const table=t(temp.doc.instanceDefinitions())
      const definition=t(table.findId(session.definition))
      const memberIds=definition.getObjectIds()
      const removed=new Set(memberIds)
      for(let i=0;i<table.count;i++){
        const other=t(table.get(i))
        if(other?.id!==definition.id && other?.getObjectIds().some(id=>removed.has(id)))
          throw Error('El fitxer comparteix membres entre definicions de bloc.')
      }
      const xf=temp.withObject(session.instance,g=>t(g.xform))
      const inverse=t(xf.tryGetInverse())
      if(!inverse)throw Error('No s’ha pogut invertir la transformació de la instància.')
      const ids=[], replacementIds=[], extracted=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
      for(const id of memberIds) {
        temp.objects.delete(id)
        if(t(temp.objects.findId(id)))throw Error('No s’ha pogut preparar la definició.')
      }
      for(const row of stageRows){
        const layer=savedLayers.get(row.layerId)
        if(layer===undefined)throw Error('Assigna l’objecte a una capa que ja existís abans d’editar el bloc.')
        m.withObject(row.id,(source,a,own)=>{
          const toModel=a.getUserString(session.extractedKey)==='1'
          if(!toModel && source instanceof r.InstanceReference && referencedBy(temp,table,source.parentIdefId,definition.id,new Set(),own))
            throw Error('El bloc no pot referenciar-se a si mateix.')
          const shape=own(source.duplicate())
          if(!shape || (!toModel&&!shape.transform(inverse)))throw Error('No s’ha pogut transformar un membre del bloc.')
          if(!toModel){
            const box=own(shape.getBoundingBox(true))
            if(!box?.isValid)throw Error('No s’han pogut calcular els límits del bloc.')
            for(let i=0;i<3;i++){min[i]=Math.min(min[i],box.min[i]);max[i]=Math.max(max[i],box.max[i])}
          }
          const origin=session.added.get(row.id)
          if(origin)temp.objects.delete(origin)
          const oldLayer=a.layerIndex, oldMode=a.mode
          try {
            a.layerIndex=layer
            a.mode=toModel ? r.ObjectMode.Normal : r.ObjectMode.InstanceDefinitionObject
            if(toModel)a.setUserString(session.extractedKey,'')
            const id=temp.checkId(temp.objects.add(shape,a))
            const replacement=session.members.get(row.id) ?? origin ?? row.id
            if(toModel)extracted.push([id,replacement])
            else {
              ids.push(id)
              replacementIds.push(replacement)
            }
          } finally {
            a.layerIndex=oldLayer; a.mode=oldMode
            if(toModel)a.setUserString(session.extractedKey,'1')
          }
        })
      }
      if(!ids.length)throw Error('El bloc ha de tenir almenys un objecte.')
      return {bytes:temp.bytes(),definition:session.definition,members:ids,replacementIds,extracted,min,max,replace:true}
    })
  } finally {temp.dispose()}
}

export async function applyBlockEdit20(m, session, invoke) {
  const doc=m.doc, rev=m.revision, request=prepareBlockEdit20(m,session)
  const result=await invoke({...request,bytes:encode(request.bytes)})
  if(m.doc!==doc||m.revision!==rev)throw Error('El bloc ha canviat mentre s’aplicava l’edició.')
  const data=typeof result==='string'?Uint8Array.from(atob(result),c=>c.charCodeAt(0)):result
  const next=m.r.File3dm.fromByteArray(data)
  if(!next)throw Error('No s’ha pogut llegir la definició editada.')
  let editing
  try {
    owned(keep=>{
      const definition=keep(keep(next.instanceDefinitions()).findId(session.definition))
      const actual=definition?.getObjectIds()
      if(actual?.length!==request.members.length || !request.replacementIds.every((id,index)=>id===actual[index]))
        throw Error('El 3DM no ha conservat els membres de la definició.')
    })
    editing={snapshot:m.snapshot(),undo:m.undoStack,redo:m.redoStack,saved:m.savedRevision}
    cancelBlockEdit20(m,session)
    return m.change(()=>{
      m.swap(next)
      m.activeLayer=session.original.layer
      return [session.instance]
    })
  } catch(error) {
    if(!next.isDeleted())next.delete()
    if(editing){
      m.restore(editing.snapshot)
      m.undoStack=editing.undo
      m.redoStack=editing.redo
      m.savedRevision=editing.saved
    }
    throw error
  }
}
