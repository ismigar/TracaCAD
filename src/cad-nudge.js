import { planes } from './math.js'

const directions={
  ArrowLeft:['x',-1], ArrowRight:['x',1], ArrowDown:['y',-1], ArrowUp:['y',1],
  PageDown:['n',-1], PageUp:['n',1],
}
const modes={cplane:'Pla de construcció',uvn:'Marc UVN',world:'Eixos del món',view:'Eixos de la vista'}
const steps={ordinary:'Pas normal',command:'Amb ⌘',shift:'Amb Majúscules'}
const defaults={mode:'cplane',option:true,ordinary:.2,command:.05,shift:2}

export function nudgePreferences(saved) {
  return {
    mode:Object.hasOwn(modes,saved?.mode) ? saved.mode : defaults.mode,
    option:typeof saved?.option==='boolean' ? saved.option : defaults.option,
    ...Object.fromEntries(Object.keys(steps).map(key=>[key,
      Number.isFinite(saved?.[key]) && saved[key]>0 ? saved[key] : defaults[key]])),
  }
}

export function nudgeStroke(settings,event,view) {
  const direction=directions[event.key]
  if (!direction || Boolean(event.altKey)!==settings.option || event.ctrlKey) return null
  const [axis,sign]=direction
  const step=event.metaKey ? 'command' : event.shiftKey ? 'shift' : 'ordinary'
  const axes=settings.mode==='world' ? planes.Top
    : settings.mode==='view' ? view.cameraAxes : view.axes
  return {axis,amount:sign*settings[step],axes,local:settings.mode==='uvn'}
}

export function nudgeForm(settings,dialog,save) {
  const form=document.createElement('form')
  const field=(title,input)=>{
    const label=document.createElement('label')
    label.className='field'
    label.textContent=title
    label.append(input)
    form.append(label)
  }
  const mode=document.createElement('select')
  for (const [value,title] of Object.entries(modes)) mode.add(new Option(title,value))
  mode.value=settings.mode
  field('Direcció',mode)
  const option=document.createElement('input')
  option.type='checkbox'
  option.checked=settings.option
  field('Requereix la tecla Opció',option)
  const inputs=Object.entries(steps).map(([key,title])=>{
    const input=document.createElement('input')
    input.type='number'
    input.min='0.000000001'
    input.step='any'
    input.required=true
    input.value=String(settings[key])
    field(title,input)
    return [key,input]
  })
  const button=document.createElement('button')
  button.textContent='Aplica'
  form.append(button)
  const modal=dialog('Desplaçament amb el teclat',form)
  form.onsubmit=event=>{
    event.preventDefault()
    save(nudgePreferences({
      mode:mode.value,option:option.checked,
      ...Object.fromEntries(inputs.map(([key,input])=>[key,input.valueAsNumber])),
    }))
    modal.close()
  }
}
