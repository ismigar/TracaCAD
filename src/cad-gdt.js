import {owned} from './model.js'
import {documentStyle} from './cad-style-data.js'
import {toEditorKernel} from './cad-kernel-bridge.js'
import {attachGdtMarker} from './cad-gdt-marker.js'
import {
  defaultGdtRow,displayGdt,encodeGdtRows,gdtCharacteristics,gdtDrawing,gdtFont,gdtKey,gdtModifiers,gdtZones,
  parseGdtAnnotation,validateGdtDetails,validateGdtRows,
} from './cad-gdt-data.js'

const name='Tolerància geomètrica'
const draftByModel=new WeakMap()
const point={type:'point',label:'Situa el quadre de tolerància'}
export const gdtCommands={
  GeometricTolerance:[name,'Cotes',[],0],
  PlaceGeometricTolerance:['Situa el quadre de tolerància','Cotes',[point],0],
  GeometricToleranceEdit:['Edita la tolerància geomètrica','Cotes',[],1],
}
const choice=rows=>rows.map(([id,label])=>[id,label])
const datumChoices=choice(gdtModifiers.filter(([code])=>['','mmc','lmc'].includes(code)))

function styleOf(m,g,keep) {
  const table=m.doc.dimstyles()
  keep({delete:()=>m.doc.delete.call(table)})
  return keep(table.findId(g.dimensionStyleId))
}

export function readGdt(m,g) {
  if(!(g instanceof m.r.Text))return null
  return owned(keep=>{
    const style=styleOf(m,g,keep),font=style&&keep(style.getFont())
    const tagged=g.getUserString(gdtKey)
    if(!tagged && ![font?.richTextFontName,font?.quartetName].some(value=>value?.startsWith('Y14.5')))return null
    const data=parseGdtAnnotation(g.plainText)
    return data ? {...data,plane:g.plane,height:(style&&g.getTextHeight(style))||2.5} : null
  })
}

export function gdtGeometry(m,g) {
  const data=readGdt(m,g)
  return data ? displayGdt(data.rows,data.plane,data.height,data.details) : null
}

function gdtStyle(m,keep) {
  const table=m.doc.dimstyles()
  keep({delete:()=>m.doc.delete.call(table)})
  for(let i=0;i<table.count;i++){
    const style=keep(table.get(i))
    if(style?.name==='Geometric Tolerance'&&keep(style.getFont())?.richTextFontName===gdtFont)
      return keep(m.subdKernel.CommonObject.decode(style.encode()))
  }
  const style=keep(new m.r.DimensionStyle())
  const existing=new Set()
  for(let i=0;i<table.count;i++)existing.add(keep(table.get(i))?.name)
  let label='Geometric Tolerance',suffix=1
  while(existing.has(label))label='Geometric Tolerance '+(++suffix)
  style.name=label
  style.textHeight=documentStyle(m,keep).textHeight||2.5
  style.setFont(keep(new m.r.Font(gdtFont)))
  table.add(style)
  const saved=keep(table.get(table.count-1))
  if(saved?.name!==label)throw Error('No s’ha pogut desar l’estil de tolerància.')
  return keep(m.subdKernel.CommonObject.decode(saved.encode()))
}

export function writeGdt(m,rows,origin,axes,details={}) {
  const checked=validateGdtRows(rows),k=m.subdKernel
  if(!k)throw Error('El nucli d’anotacions encara no està disponible.')
  return owned(keep=>{
    const local=keep(new k.Plane(new k.Point3d(...origin),new k.Vector3d(...axes.x),new k.Vector3d(...axes.y)))
    const style=gdtStyle(m,keep)
    const source=keep(k.TextEntity.create(encodeGdtRows(checked,details,true),local,style,false,0,0))
    if(!source?.isValid)throw Error('No s’ha pogut crear el quadre de tolerància.')
    source.dimensionStyleId=style.id
    const text=toEditorKernel(m,source,keep,style)
    text.setUserString(gdtKey,JSON.stringify(checked))
    const attributes=keep(m.attr(name)),layer=attributes.layerIndex
    attributes.layerIndex=0
    const temporary=keep(new m.r.File3dm()),objects=temporary.objects()
    keep({delete:()=>temporary.delete.call(objects)})
    const id=m.checkId(objects.add(text,attributes))
    const marked=keep(m.r.File3dm.fromByteArray(attachGdtMarker(temporary.toByteArray())))
    if(!marked)throw Error('No s’ha pogut llegir el marcador de tolerància.')
    const markedObjects=marked.objects()
    keep({delete:()=>marked.delete.call(markedObjects)})
    const entry=keep(markedObjects.findId(id))
    if(!entry)throw Error('No s’han pogut recuperar els atributs de la tolerància.')
    const markedAttributes=keep(entry.attributes())
    markedAttributes.layerIndex=layer
    return m.checkId(m.objects.add(text,markedAttributes))
  })
}

export function editGdt(m,id,rows,details={}) {
  m.editable([id])
  return m.withObject(id,(g,_attrs,keep)=>{
    const original=readGdt(m,g)
    if(!original)throw Error('La selecció ha de ser un quadre de tolerància geomètrica.')
    const style=styleOf(m,g,keep)
    if(!style)throw Error('No s’ha trobat l’estil d’anotació del quadre.')
    const checked=validateGdtRows(rows)
    const text=encodeGdtRows(checked,details,original.rhinoFormat)
    g.setRichText(m.r.AnnotationBase.plainTextToRtf(text),style)
    if(!g.isValid||g.plainText.replace(/\r\n/g,'\n')!==text)
      throw Error('No s’ha pogut actualitzar el text del quadre.')
    if(g.getUserString(gdtKey))g.setUserString(gdtKey,JSON.stringify(checked))
    return id
  })
}

function input(label,value,choices=null) {
  const wrap=document.createElement('label')
  wrap.append(label)
  const control=document.createElement(choices?'select':'input')
  if(choices)for(const [id,title] of choices)control.add(new Option(title,id))
  control.value=value
  wrap.append(control)
  return {wrap,control}
}

function editor(ui,title,initial,details,commit) {
  const form=document.createElement('form')
  form.className='formrow gdt-editor'
  const sections=document.createElement('div'),preview=document.createElement('div')
  preview.className='gdt-preview'
  const add=document.createElement('button'), submit=document.createElement('button')
  add.type='button';add.textContent='Afegeix una fila'
  submit.textContent='Aplica'
  const supplemental=document.createElement('fieldset')
  const projection=input('Alçada de projecció',details.projection??'')
  projection.control.inputMode='decimal'
  projection.control.name='gdt-projection'
  const identifier=input('Identificador de la referència',details.identifier??'')
  identifier.control.name='gdt-identifier'
  identifier.control.maxLength=3
  supplemental.append(projection.wrap,identifier.wrap)
  form.append(sections,add,supplemental,preview,submit)
  const rows=[]
  const readDetails=()=>validateGdtDetails({projection:projection.control.value,identifier:identifier.control.value})
  function refresh() {
    add.disabled=rows.length>=3
    for(const row of rows)row.remove.disabled=rows.length===1
    try {
      const drawing=gdtDrawing(validateGdtRows(rows.map(row=>row.read())),readDetails())
      preview.innerHTML=`<svg role="img" aria-label="Previsualització de la tolerància geomètrica" viewBox="-80 ${drawing.top-80} ${drawing.width+160} ${drawing.bottom-drawing.top+160}"><path fill="currentColor" fill-rule="evenodd" d="${drawing.d}"/></svg>`
    } catch {preview.textContent='Completa els camps per veure el quadre.'}
  }
  function addRow(value) {
    const row=document.createElement('fieldset')
    const kind=input('Característica',value.kind,[['','Sense símbol'],...choice(gdtCharacteristics)])
    const limit=input('Primera tolerància',value.value)
    limit.control.required=true
    limit.control.inputMode='decimal'
    const zone=input('Zona',value.zone,choice(gdtZones)),modifier=input('Condició',value.modifier,choice(gdtModifiers))
    row.append(kind.wrap,zone.wrap,limit.wrap,modifier.wrap)
    const second=document.createElement('fieldset')
    second.className='gdt-secondary'
    const legend=document.createElement('legend')
    legend.textContent='Segona tolerància'
    const secondValue=input('Valor opcional',value.secondary?.value??'')
    secondValue.control.name='gdt-secondary-value'
    secondValue.control.inputMode='decimal'
    const secondZone=input('Zona',value.secondary?.zone??'',choice(gdtZones))
    const secondModifier=input('Condició',value.secondary?.modifier??'',choice(gdtModifiers))
    second.append(legend,secondValue.wrap,secondZone.wrap,secondModifier.wrap)
    row.append(second)
    const datums=Array.from({length:3},(_,i)=>{
      const val=value.datums[i]
      const entry=input('Referència '+(i+1),val?.name??''),condition=input('Condició de la referència '+(i+1),val?.modifier??'',datumChoices)
      entry.control.maxLength=7
      row.append(entry.wrap,condition.wrap)
      return [entry.control,condition.control]
    })
    const remove=document.createElement('button')
    remove.type='button';remove.textContent='Treu la fila'
    row.append(remove)
    const record={remove,read:()=>{
      const secondary={value:secondValue.control.value,zone:secondZone.control.value,modifier:secondModifier.control.value}
      return {kind:kind.control.value,value:limit.control.value,zone:zone.control.value,modifier:modifier.control.value,
        secondary:secondary.value.trim()||secondary.zone||secondary.modifier?secondary:undefined,
        datums:datums.map(([name,modifier])=>({name:name.value,modifier:modifier.value}))}
    }}
    remove.onclick=()=>{rows.splice(rows.indexOf(record),1);row.remove();refresh()}
    rows.push(record);sections.append(row);refresh()
  }
  for(const row of initial)addRow(row)
  add.onclick=()=>addRow(defaultGdtRow())
  form.oninput=refresh
  const dialog=ui.dialog(title,form)
  form.onsubmit=event=>{
    event.preventDefault()
    try {commit(validateGdtRows(rows.map(record=>record.read())),readDetails());dialog.close()}
    catch(error){ui.notice(error.message,true)}
  }
}

export function executeGdt(m,cmd,ids,args,axes,_options,_view,h) {
  const ui=h.rui18()
  if(!m.subdKernel)throw Error('El nucli d’anotacions encara no està disponible.')
  if(cmd==='PlaceGeometricTolerance'){
    const draft=draftByModel.get(m)
    if(!draft||draft.doc!==m.doc)throw Error('Executa GeometricTolerance per definir el quadre.')
    const result=m.change(()=>writeGdt(m,draft.rows,args[0],axes,draft.details))
    draftByModel.delete(m)
    ui.changed([result])
    return {}
  }
  if(cmd==='GeometricTolerance'){
    const doc=m.doc
    editor(ui,name,[defaultGdtRow()],{},(rows,details)=>{
      if(doc!==m.doc)throw Error('El document ha canviat.')
      draftByModel.set(m,{doc,rows,details})
      queueMicrotask(()=>ui.line().input('PlaceGeometricTolerance'))
    })
    return {}
  }
  if(ids.length!==1)throw Error('Selecciona un sol quadre de tolerància.')
  const [id]=ids,doc=m.doc,rev=m.revision,data=m.withObject(id,g=>readGdt(m,g))
  if(!data)throw Error('La selecció ha de ser un quadre de tolerància geomètrica.')
  editor(ui,'Edita la tolerància geomètrica',data.rows,data.details,(rows,details)=>{
    if(doc!==m.doc||rev!==m.revision)throw Error('El quadre ha canviat mentre s’editava.')
    m.change(()=>editGdt(m,id,rows,details))
    ui.changed([id])
  })
  return {}
}
