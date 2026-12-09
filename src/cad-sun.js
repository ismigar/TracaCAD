import { owned } from './model.js'

const fields = ['enableOn','manualControlOn','north','azimuth','altitude','latitude','longitude','timeZone',
  'daylightSavingOn','daylightSavingMinutes','year','month','day','hours','intensity']
const dateFields = ['year','month','day']
const switches = new Set(['enableOn','manualControlOn','daylightSavingOn'])

export function readSun(model) {
  return owned(t => {
    const sun = t(t(model.settings.renderSettings()).sun)
    return Object.fromEntries([...fields,'enableAllowed','manualControlAllowed','minYear','maxYear','vector'].map(k => [k,sun[k]]))
  })
}

function validate(s) {
  const ranges = {north:[0,360], azimuth:[0,360], altitude:[-90,90], latitude:[-90,90], longitude:[-180,180],
    timeZone:[-12,13], daylightSavingMinutes:[0,120], year:[s.minYear,s.maxYear], month:[1,12], day:[1,31],
    hours:[0,24], intensity:[0,Infinity]}
  for (const [key,[min,max]] of Object.entries(ranges)) {
    if (!Number.isFinite(s[key]) || s[key]<min || s[key]>max) throw Error('El valor solar és fora de rang ('+key+').')
  }
  for (const key of [...dateFields,'daylightSavingMinutes']) if (!Number.isInteger(s[key])) throw Error('Cal un valor enter ('+key+').')
  if (s.day > new Date(Date.UTC(s.year,s.month,0)).getUTCDate()) throw Error('La data solar no existeix.')
}

export function setSun(model, patch) {
  const before = readSun(model)
  for (const [key,value] of Object.entries(patch)) {
    if (!fields.includes(key) || (switches.has(key) && typeof value!=='boolean')) throw Error('Propietat solar no vàlida.')
  }
  const changed = Object.keys(patch).filter(k => patch[k]!==before[k])
  if (!changed.length) return false
  const next = {...before,...patch}
  validate(next)
  if (next.enableOn && !before.enableAllowed) throw Error('El model no permet activar el sol.')
  if (next.manualControlOn && !before.manualControlAllowed) throw Error('El model no permet fixar la posició del sol.')
  if (!next.manualControlOn && changed.some(k => k==='azimuth' || k==='altitude')) throw Error('Activa el control manual per canviar la posició del sol.')
  model.change(() => owned(t => {
    const sun = t(t(model.settings.renderSettings()).sun)
    if (changed.some(k => dateFields.includes(k))) {
      sun.day=1
      sun.year=next.year
      sun.month=next.month
      sun.day=next.day
    }
    for (const k of changed) if (!dateFields.includes(k) && k!=='manualControlOn') sun[k]=next[k]
    sun.manualControlOn=next.manualControlOn
    if (!sun.isValid) throw Error('El document no admet aquests paràmetres solars.')
  }))
  return true
}

export function sunForm(model, changed) {
  const initial = readSun(model)
  const form = document.createElement('form')
  form.className='render-form sun-panel'
  const fieldsUI = new Map()
  function field(key,label,type,attrs={}) {
    const wrap=document.createElement('label'),text=document.createElement('span'),input=document.createElement('input')
    text.textContent=label
    Object.assign(input,{type,name:key},attrs)
    if(type==='checkbox')input.checked=initial[key]
    else if(type==='number')input.value=String(Number(initial[key].toFixed(8)))
    wrap.append(text,input);form.append(wrap);fieldsUI.set(key,input)
    return input
  }
  field('enableOn','Sol activat','checkbox',{disabled:!initial.enableAllowed})
  const manual=field('manualControlOn','Posició manual','checkbox',{disabled:!initial.manualControlAllowed})
  const number=(key,label,min,max)=>field(key,label,'number',{min,max,step:'any',required:true})
  number('north','Nord del model (°)',0,360)
  field('intensity','Intensitat','number',{min:0,step:'any',required:true})
  number('azimuth','Azimut (°)',0,360);number('altitude','Altitud (°)',-90,90)
  number('latitude','Latitud (°)',-90,90);number('longitude','Longitud (°)',-180,180)
  number('timeZone','Fus horari (UTC)',-12,13)
  const daylight=field('daylightSavingOn','Horari d’estiu','checkbox')
  field('daylightSavingMinutes','Avanç (min)','number',{min:0,max:120,step:1,required:true})
  const pad=n=>String(n).padStart(2,'0')
  const date=field('date','Data local','date',{min:initial.minYear+'-01-01',max:initial.maxYear+'-12-31',required:true})
  date.value=[initial.year,pad(initial.month),pad(initial.day)].join('-')
  const time=field('time','Hora local','time',{step:'1',required:true})
  const seconds=Math.min(86399,Math.round(initial.hours*3600))
  time.value=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(':')
  function controls() {
    for(const key of ['azimuth','altitude'])fieldsUI.get(key).disabled=!manual.checked
    for(const key of ['latitude','longitude','timeZone','date','time','daylightSavingOn'])fieldsUI.get(key).disabled=manual.checked
    fieldsUI.get('daylightSavingMinutes').disabled=manual.checked || !daylight.checked
  }
  controls()
  manual.onchange=daylight.onchange=controls
  const initialValues=new Map([...fieldsUI].map(([k,input])=>[k,input.type==='checkbox'?input.checked:input.value]))
  const error=document.createElement('output')
  error.setAttribute('role','alert')
  form.append(error)
  form.onchange=()=>{if(form.checkValidity())form.requestSubmit()}
  form.onsubmit=event=>{
    event.preventDefault()
    const patch={}
    for(const [key,input] of fieldsUI){
      const value=input.type==='checkbox'?input.checked:input.value
      if(input.disabled || value===initialValues.get(key))continue
      if(key==='date')[patch.year,patch.month,patch.day]=value.split('-').map(Number)
      else if(key==='time'){const [h,m,s=0]=value.split(':').map(Number);patch.hours=h+m/60+s/3600}
      else patch[key]=input.type==='checkbox'?value:input.valueAsNumber
    }
    try {if(setSun(model,patch))changed()}
    catch(e){error.textContent=e.message}
  }
  return form
}

