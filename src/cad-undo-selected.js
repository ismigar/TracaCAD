import {owned} from './model.js'
import {equal} from './cad-nurbs-archive.js'
import {readLightTable,replaceLightRecords} from './cad-light-archive.js'

export const scriptedUndoSelected = token => /^_?-_?UndoSelected$/i.test(token)

function readSnapshot(model, snapshot, read) {
  const doc = model.r.File3dm.fromByteArray(snapshot.bytes)
  if (!doc) throw Error('No s’ha pogut llegir el registre de desfer.')
  try { return read(doc) } finally { doc.delete() }
}

function selectedObjects(doc, ids, read) {
  const table = doc.objects()
  try {
    return new Map(ids.map(id => [id, owned(keep => {
      const object = keep(table.findId(id))
      return object ? read(keep(object.geometry()),keep(object.attributes()),keep) : null
    })]))
  } finally { doc.delete.call(table) }
}

function signatures(doc, ids) {
  return selectedObjects(doc, ids, (geometry, attributes) => ({
    geometry:geometry.encode().data, attributes:attributes.encode().data,
  }))
}

export function selectedUndoHistory(model, ids) {
  const doc = model.doc, revision = model.revision
  const objects = [...new Set(ids)]
  if (!objects.length) throw Error('Selecciona almenys un objecte del document.')
  if (objects.some(id => model.worksessionReferences?.has(id)))
    throw Error('La selecció conté objectes d’una referència de només lectura.')
  const names = selectedObjects(doc,objects,(_,a) => a.name || 'Objecte '+a.id.slice(0,8))
  const lightIds = objects.filter(id=>!names.get(id))
  const mainIds = objects.filter(id=>names.get(id))
  const currentLights = lightIds.length ? readLightTable(model.bytes()).lights : new Map()
  for (const id of lightIds) {
    if (!currentLights.has(id)) throw Error('Cal seleccionar objectes editables.')
    names.set(id,model.withObject(id,(_,a)=>a.name || 'Llum '+id.slice(0,8)))
  }
  let after = signatures(doc,mainIds), afterLights=currentLights
  const records = []
  for (const snapshot of [...model.undoStack].reverse()) {
    const before = readSnapshot(model,snapshot,d => signatures(d,mainIds))
    const beforeLights = lightIds.length ? readLightTable(snapshot.bytes).lights : currentLights
    const changed = objects.filter(id => {
      if (currentLights.has(id))
        return !equal(afterLights.get(id) ?? [],beforeLights.get(id) ?? [])
      const a = after.get(id), b = before.get(id)
      return a?.geometry !== b?.geometry || a?.attributes !== b?.attributes
    })
    if (changed.length) records.push({
      snapshot, ids:changed, label:snapshot.command || changed.map(id => names.get(id)).join(', '),
    })
    after = before
    afterLights = beforeLights
  }
  return {doc,revision,records,lightIds:new Set(lightIds)}
}

function mapComponent(source, target, type, index, keep) {
  if (index < 0) return index
  const oldTable = source[type](), newTable = target[type]()
  try {
    const old = keep(oldTable.findIndex(index))
    if (old) for (let i=0; i<newTable.count; i++) {
      const current = keep(newTable.get(i))
      if (old.id === current?.id) return current.index
    }
    throw Error('Un component del document necessari per desfer ja no és disponible.')
  } finally {
    source.delete.call(oldTable)
    target.delete.call(newTable)
  }
}

function restoreObject(model, source, id, geometry, attributes, keep) {
  const target = model.doc
  attributes.layerIndex = mapComponent(source,target,'layers',attributes.layerIndex,keep)
  attributes.materialIndex = mapComponent(source,target,'materials',attributes.materialIndex,keep)
  const groups = attributes.getGroupList().map(i => mapComponent(source,target,'groups',i,keep))
  attributes.removeFromAllGroups()
  for (const i of groups) attributes.addToGroup(i)
  if (geometry instanceof model.r.InstanceReference) {
    const definitions = target.instanceDefinitions()
    try {
      if (!keep(definitions.findId(geometry.parentIdefId))) throw Error('La definició de bloc ja no és disponible.')
    } finally { target.delete.call(definitions) }
  }
  model.objects.delete(id)
  const result = model.objects.add(geometry,attributes)
  if (result !== id) throw Error('No s’ha pogut restaurar l’objecte seleccionat.')
  return result
}

function validateLightReferences(model, source, ids) {
  const objects=source.objects()
  const pending=new Set(ids)
  try {
    for (let i=0;i<objects.count && pending.size;i++) owned(keep=>{
      const object=keep(objects.get(i))
      const attributes=object && keep(object.attributes())
      if (!attributes || !pending.delete(attributes.id)) return
      const references=[
        ['layers',attributes.layerIndex],
        ['materials',attributes.materialIndex],
        ...attributes.getGroupList().map(index=>['groups',index]),
      ]
      if (references.some(([type,index])=>mapComponent(source,model.doc,type,index,keep)!==index))
        throw Error('Han canviat les referències de la taula de llums del document.')
    })
  } finally {source.delete.call(objects)}
  if (pending.size) throw Error('No s’han pogut comprovar els atributs del llum.')
}

export function applySelectedUndo(model, history, count) {
  const {doc,revision,records,lightIds} = history
  if (doc !== model.doc || revision !== model.revision || records.some(r => !model.undoStack.includes(r.snapshot)))
    throw Error('L’historial ha canviat. Torna a executar l’ordre.')
  if (!Number.isInteger(count) || count < 1 || count > records.length)
    throw Error('Tria una de les operacions de la llista.')
  const chosen = records.slice(0,count)
  const oldest = new Map()
  for (const row of chosen) for (const id of row.ids) oldest.set(id,row.snapshot)
  return model.change(() => {
    const restored = [], lights = new Map()
    for (const {snapshot,ids} of chosen) {
      const affected = ids.filter(id => oldest.get(id) === snapshot)
      if (!affected.length) continue
      readSnapshot(model,snapshot,source => {
        const lightChanges=affected.filter(id=>lightIds.has(id))
        if (lightChanges.length) {
          const {lights:original}=readLightTable(snapshot.bytes)
          validateLightReferences(model,source,lightChanges.filter(id=>original.has(id)))
          for (const id of lightChanges) lights.set(id,original.get(id))
        }
        const states = selectedObjects(source,affected.filter(id=>!lightIds.has(id)),(g,a,keep) => restoreObject(model,source,a.id,g,a,keep))
        for (const [id,state] of states) {
          if (state) restored.push(id)
          else {
            model.objects.delete(id)
            model.sectionStyleCopies.delete(id)
            model.clipStyles.delete(id)
          }
        }
      })
    }
    if (lights.size) {
      const updated=replaceLightRecords(model.bytes(),lights)
      const document=model.r.File3dm.fromByteArray(updated)
      if (!document) throw Error('No s’ha pogut restaurar la taula de llums.')
      model.swap(document)
      for (const [id,record] of lights) if (record) restored.push(id)
    }
    return restored
  },false,'UndoSelected')
}

export function undoSelected(model, ids, ui, h, count, history=selectedUndoHistory(model,ids)) {
  if (!history.records.length) return {message:'La selecció no té canvis a l’historial.'}
  const run = n => {
    applySelectedUndo(model,history,n)
    const presentLights = history.lightIds.size ? readLightTable(model.bytes()).lights : new Map()
    const presentObjects = selectedObjects(model.doc,ids,(_,a)=>a.id)
    h.changed(ids.filter(id=>presentLights.has(id) || presentObjects.get(id)))
  }
  if (count!==undefined) {
    run(count)
    return {}
  }
  if (!ui.dialog) throw Error('La llista d’operacions de desfer no està disponible.')
  const form=document.createElement('form')
  const label=document.createElement('label')
  const list=document.createElement('select')
  list.size=Math.min(8,Math.max(2,history.records.length))
  list.id='undo-selected-operations'
  label.htmlFor=list.id
  label.textContent='Desfés fins a l’operació seleccionada'
  history.records.forEach((row,index) => {
    const option=document.createElement('option')
    option.value=String(index+1)
    option.textContent=(index+1)+'. '+row.label
    list.append(option)
  })
  list.selectedIndex=0
  const submit=document.createElement('button')
  submit.textContent='Desfés'
  form.className='undo-selected-form'
  form.append(label,list,submit)
  const dialog=ui.dialog('Desfés canvis de la selecció',form)
  list.focus()
  form.onsubmit=event=>{
    event.preventDefault()
    try {
      run(Number(list.value))
      dialog.close()
    } catch (error) {
      dialog.close()
      h.notice(error.message,true)
    }
  }
  return {}
}
