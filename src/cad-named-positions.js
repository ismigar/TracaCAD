import { group } from './cad-geometry19.js'
import { identity, inverse, multiply } from './cad-nurbs-native-frame.js'
import { objectPositions, writeObjectPositions } from './cad-named-position-archive.js'
import { owned } from './model.js'

const spec=group('Posicions amb nom')
export const namedPositionCommands={
  NamedPosition:spec('Gestiona les posicions amb nom'),
  NamedPositionSave:spec('Desa la posició dels objectes seleccionats',[{type:'text',label:'Nom de la posició'}]),
  NamedPositionRestore:spec('Restaura una posició',[{type:'text',label:'Nom de la posició'}]),
}
export const namedPositionVariants={
  'namedposition visible visible toggle enterend':'NamedPosition',
  'namedposition visible visible=toggle enter enter':'NamedPosition',
}
const normalized=text=>text.trim().normalize('NFC').toLocaleLowerCase()
function available(m) {
  if(m.namedPositions===null)throw Error('El 3DM conté una versió desconeguda de la taula de posicions.')
  return m.namedPositions
}
function position(m,id) {
  const found=available(m).find(row=>row.id===id)
  if(!found)throw Error('La posició ja no és al document.')
  return found
}
function positionName(m,value,except) {
  const label=value.trim()
  if(!label || label.length>128 || label.includes('\0'))throw Error('Indica un nom de fins a 128 caràcters.')
  if(available(m).some(row=>row.id!==except && normalized(row.name)===normalized(label)))
    throw Error('Ja existeix una posició amb aquest nom.')
  return label
}
function members(m,id) {
  return m.entries().flatMap(entry=>m.withObject(entry.id,g=>{
    const data=objectPositions(g)
    const saved=data?.saved.find(row=>row.id===id)
    return saved ? [{id:entry.id,current:data.current,saved}] : []
  }))
}
function modifyObject(m,id,edit) {
  m.withObject(id,(g,attrs,keep)=>{
    const data=objectPositions(g) || {current:identity,saved:[]}
    if(!edit(data))return
    const result=writeObjectPositions(m.r,g,data,keep)
    m.objects.delete(id)
    if(m.checkId(m.objects.add(result,attrs))!==id)
      throw Error('No s’ha pogut conservar l’identificador de l’objecte.')
  })
}
export function editNamedPosition(m,action,{id,name,ids=[]}={}) {
  if(action==='select') {
    position(m,id)
    const visible=new Set(m.entries().filter(entry=>entry.visible && !entry.locked).map(entry=>entry.id))
    return members(m,id).map(row=>row.id).filter(value=>visible.has(value))
  }
  return m.change(()=>{
    const rows=available(m)
    if(action==='save') {
      m.editable(ids)
      const saved={id:crypto.randomUUID(),name:positionName(m,name)}
      for(const value of ids)modifyObject(m,value,data=>{
        data.saved.push({id:saved.id,transform:data.current,flag:0})
        return true
      })
      m.namedPositions=[...rows,saved]
      return saved.id
    }
    const item=position(m,id)
    if(action==='rename') {
      const nextName=positionName(m,name,id)
      m.namedPositions=rows.map(row=>row===item ? {id,name:nextName} : row)
      return id
    }
    if(action==='up' || action==='down'){
      const from=rows.indexOf(item), to=from+(action==='up'?-1:1)
      if(to>=0 && to<rows.length){
        const order=[...rows]
        ;[order[from],order[to]]=[order[to],order[from]]
        m.namedPositions=order
      }
      return id
    }
    if(action==='append'){
      m.editable(ids)
      for(const value of ids)modifyObject(m,value,data=>{
        if(data.saved.some(row=>row.id===id))return false
        data.saved.push({id,transform:data.current,flag:0})
        return true
      })
      return id
    }
    const found=members(m,id)
    if(action==='delete' || action==='update'){
      for(const row of found)modifyObject(m,row.id,data=>{
        if(action==='delete')data.saved=data.saved.filter(saved=>saved.id!==id)
        else data.saved=data.saved.map(saved=>saved.id===id ? {...saved,transform:data.current} : saved)
        return true
      })
      if(action==='delete')m.namedPositions=rows.filter(row=>row!==item)
      return id
    }
    if(action==='restore')return owned(keep=>{
      const transforms=new Map(found.map(row=>{
        const matrix=multiply(row.saved.transform,inverse(row.current))
        const transform=keep(m.r.Transform.identity())
        matrix.forEach((value,i)=>{transform['m'+Math.floor(i/4)+(i%4)]=value})
        return [row.id,transform]
      }))
      return m.transformObjects([...transforms.keys()],value=>transforms.get(value),{requireValid:true})
    })
    throw Error('Acció de posicions desconeguda.')
  },false,'NamedPosition')
}

function panel(m,h) {
  const ui=h.rui18(), source=m.doc
  const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el}
  const form=node('form'),list=node('select'),name=node('input'),sort=node('select')
  form.className='formrow'
  list.setAttribute('aria-label','Posicions desades')
  name.setAttribute('aria-label','Nom de la posició')
  name.placeholder='Nom de la posició'
  name.maxLength=128
  sort.setAttribute('aria-label','Ordre de les posicions')
  for(const [key,label] of [['custom','Ordre manual'],['ascending','Nom A–Z'],['descending','Nom Z–A']])
    sort.add(new Option(label,key))
  const buttons={}
  for(const [action,label] of [['save','Desa la selecció'],['restore','Restaura'],['update','Actualitza'],['append','Afegeix la selecció'],
    ['select','Selecciona els objectes'],['rename','Canvia el nom'],['delete','Suprimeix'],['up','Puja'],['down','Baixa']]) {
    const button=node('button',label)
    button.type=action==='save'?'submit':'button'
    buttons[action]=button
  }
  function redraw(active=list.value){
    const items=[...available(m)]
    if(sort.value!=='custom')items.sort((a,b)=>a.name.localeCompare(b.name)*(sort.value==='ascending'?1:-1))
    list.replaceChildren(...items.map(row=>new Option(row.name,row.id)))
    list.size=Math.max(2,Math.min(8,items.length))
    if(items.some(row=>row.id===active))list.value=active
    const index=items.findIndex(row=>row.id===list.value)
    for(const [key,b] of Object.entries(buttons))b.disabled=key!=='save' && index<0
    buttons.up.disabled=sort.value!=='custom' || index<=0
    buttons.down.disabled=sort.value!=='custom' || index<0 || index===items.length-1
  }
  form.append(sort,list,name,...Object.values(buttons))
  redraw()
  list.onchange=()=>{name.value=list.selectedOptions[0]?.textContent||'';redraw()}
  sort.onchange=()=>redraw()
  const dialog=ui.dialog('Posicions amb nom',form)
  function run(action) {
    try {
      if(m.doc!==source)throw Error('El document actiu ha canviat.')
      const value=editNamedPosition(m,action,{id:list.value,name:name.value,ids:h.ids()})
      if(action==='select')ui.select(value)
      else ui.changed(action==='restore'?value:undefined)
      if(action==='select'||action==='restore')dialog.close()
      else redraw(value)
    } catch(error) {ui.notice(error.message,true)}
  }
  form.onsubmit=e=>{e.preventDefault();run('save')}
  list.ondblclick=()=>{if(list.value)run('restore')}
  for(const [key,button] of Object.entries(buttons))if(key!=='save')button.onclick=()=>run(key)
  name.focus()
}

export function executeNamedPosition(m,cmd,ids,args,axes,options,view,h) {
  if(cmd==='NamedPosition')panel(m,h)
  else if(cmd==='NamedPositionSave')editNamedPosition(m,'save',{name:args[0],ids})
  else {
    const found=available(m).find(row=>normalized(row.name)===normalized(args[0]))
    if(!found)throw Error('No s’ha trobat la posició amb nom.')
    h.changed(editNamedPosition(m,'restore',{id:found.id}))
  }
  return {}
}
