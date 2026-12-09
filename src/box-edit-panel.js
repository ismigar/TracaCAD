import {applyBoxEdit,boxEditNumber,boxEditPreview,inspectBoxEdit,worldBoxFrame} from './cad-box-edit.js'

const labels = {size:'Mida',scale:'Escala',position:'Posició',rotation:'Rotació'}
const steps = {size:1,scale:.1,position:1,rotation:5}
const dimensions = ['X','Y','Z']
const blank = ()=>[null,null,null]
const node = (tag,text='') => Object.assign(document.createElement(tag),{textContent:text})

export function boxEditPanel({root,model,views,selection,changed,notice}) {
  const count=node('p'), hint=node('p'), form=node('form'), tools=node('div')
  const rows={}, uniform={}, edits={}, master={}
  let info, analysisKey, active=false
  const settings={individual:false,pivot:'bounds',anchor:['center','center','center']}
  form.noValidate=true
  form.className='box-edit-form'
  count.setAttribute('aria-live','polite')
  hint.className='empty'

  const field = (label,input) => {const wrapper=node('label',label);wrapper.append(input);return wrapper}
  function select(label,choices) {
    const input=node('select')
    for (const [value,name] of choices) input.add(new Option(name,value))
    return {input,wrapper:field(label,input)}
  }
  function check(label,checked=false) {
    const input=node('input');input.type='checkbox';input.checked=checked
    return {input,wrapper:field(label,input)}
  }
  for (const [key,label] of Object.entries(labels)) {
    edits[key]=blank()
    const row=node('fieldset');row.append(node('legend',label))
    const offsets=node('div');offsets.className='box-edit-axes'
    const step=node('input');step.type='number';step.min='0';step.step='any';step.value=steps[key]
    uniform[key]=check('Uniforme')
    uniform[key].input.onchange=()=>{fill();preview()}
    rows[key]=dimensions.map((axis,i)=>{
      const input=node('input')
      input.type='text';input.inputMode='decimal';input.autocomplete='off'
      input.dataset.boxField=key+i
      input.setAttribute('aria-label',label+' '+axis)
      input.oninput=()=>{
        master[key]=i
        edits[key][i]=input.value.trim()||null
        if (key==='size'||key==='scale') {
          const other=key==='size'?'scale':'size'
          if (uniform[key].input.checked || uniform[other].input.checked) edits[other]=blank()
          else edits[other][i]=null
          for (let d=0;d<3;d++) if (edits[other][d]===null) rows[other][d].value=fieldDefault(other,d)
        }
        preview()
      }
      input.onkeydown=e=>{
        if (!['ArrowUp','ArrowDown'].includes(e.key)) return
        const increment=Number(step.value)
        if (!(increment>0)) return
        try {
          const value=boxEditNumber(model,input.value,key==='size'||key==='position')
          const advanced=value+(e.key==='ArrowUp'?increment:-increment)
          input.value=format(advanced)
          input.oninput()
          e.preventDefault()
        } catch { /* Leave the value available for correction. */ }
      }
      offsets.append(field(axis,input))
      return input
    })
    row.append(offsets,uniform[key].wrapper,field('Pas',step));form.append(row)
  }

  const options=node('details')
  options.append(node('summary','Opcions'))
  const frame=select('Coordenades',[['world','Món'],['current','Pla de construcció']])
  const pivot=select('Pivot',[['bounds','Caixa envolupant'],['gumball','Gumball'],['block','Inserció del bloc']])
  const anchorControls=dimensions.map((axis,i)=>{
    const choice=select(axis,[['min','Mínim'],['center','Centre'],['max','Màxim']])
    choice.input.value=settings.anchor[i]
    return choice
  })
  const individual=check('Transforma per objecte')
  const outline=check('Mostra la caixa',true)
  const copy=check('Crea còpies')
  const selectCopy=check('Selecciona les còpies',true)
  selectCopy.input.disabled=true
  options.append(frame.wrapper,pivot.wrapper,...anchorControls.map(c=>c.wrapper),
    individual.wrapper,outline.wrapper,copy.wrapper,selectCopy.wrapper)
  form.append(options)
  const apply=node('button','Aplica'), reset=node('button','Restableix')
  apply.type='submit';reset.type='button'
  reset.onclick=()=>{clear();fill();preview()}
  copy.input.onchange=()=>{selectCopy.input.disabled=!copy.input.checked}
  outline.input.onchange=preview
  tools.className='box-edit-actions';tools.append(apply,reset)
  form.append(tools)
  root.replaceChildren(count,hint,form)
  for(const control of [frame,pivot,individual,...anchorControls]) control.input.onchange=()=>refresh(true)
  function format(n) { return Number.isFinite(n) ? String(Number(n.toPrecision(10))) : '' }
  function baseValue(key,d) {return key==='size'?info?.size[d]:key==='position'?info?.position[d]:key==='scale'?1:0}
  function differsByObject(key) {return info?.individual && info.groups.length>1 && ['size','position'].includes(key)}
  function fieldDefault(key,d) {return differsByObject(key)?'':format(baseValue(key,d))}
  function fill() {
    for(const key of Object.keys(labels)) for(let d=0;d<3;d++) {
      rows[key][d].placeholder=differsByObject(key)?'Per objecte':format(baseValue(key,d))
      rows[key][d].value=edits[key][d]??fieldDefault(key,d)
    }
  }
  function clear() {
    for (const key of Object.keys(labels)) {edits[key]=blank();delete master[key]}
  }
  function values() {
    const data={}
    for (const key of Object.keys(labels)) {
      const row=edits[key].map(value=>value===null?null:boxEditNumber(model,value,key==='size'||key==='position'))
      const axis=master[key]
      data[key]=uniform[key].input.checked && axis!==undefined && key!=='size' ? row.map(()=>row[axis]) : row
    }
    if (uniform.size.input.checked && master.size!==undefined && data.size[master.size]!==null)
      data.uniformSizeAxis=master.size
    return data
  }
  function preview() {
    let paths=[]
    if (active && info && outline.input.checked) {
      try { paths=boxEditPreview(model,info,values()) } catch { /* Updating a partly typed value. */ }
    }
    if (paths.length || views.boxEditPaths?.length) {
      views.boxEditPaths=paths
      views.draw()
    }
  }
  function refresh(force=false) {
    active=!root.closest('.panel').hidden
    if (!active) {analysisKey=null;preview();return}
    const ids=selection()
    const basis=frame.input.value==='world' ? worldBoxFrame : views.axes(views.active)
    settings.individual=individual.input.checked
    settings.pivot=pivot.input.value
    settings.anchor=anchorControls.map(c=>c.input.value)
    settings.gumball=views.gumball18?.origin
    const key=JSON.stringify([model.revision,ids,basis,settings])
    if (!force && analysisKey?.document===model.doc && analysisKey?.key===key) return
    analysisKey={document:model.doc,key}
    clear()
    info=null
    let message=ids.length?'':'Selecciona els objectes que vols transformar.'
    try {info=inspectBoxEdit(model,ids,basis,settings)} catch (e) {message=e.message}
    hint.textContent=message
    hint.hidden=!message
    count.textContent=ids.length===1?'1 objecte seleccionat':ids.length+' objectes seleccionats'
    form.hidden=!info
    fill()
    preview()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if (!info) return
    try {
      const current=selection()
      const result=applyBoxEdit(model,info,values(),copy.input.checked)
      if (!result) {refresh(true);return}
      changed(copy.input.checked && selectCopy.input.checked ? result : current)
      notice(copy.input.checked?'Còpies transformades.':'Objectes transformats.')
    } catch (e) {notice(e.message,true)}
  }
  return {refresh}
}
