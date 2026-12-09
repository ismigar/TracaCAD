import {rhinoSteps} from './extensions.js'

const storageKey='traca.alerter'
const soundModes={off:'Sense so',system:'So del sistema',file:'Fitxer d’àudio'}
const normalize=name=>name.replace(/^['_-]+/,'').toLowerCase()

export function alerterPreferences(value={}) {
  const commands=typeof value.commands==='string' ? value.commands : ''
  return {
    enabled:value.enabled===true,
    commands,
    watched:new Set(commands.split(/[\s,;]+/).filter(Boolean).map(normalize)),
    minutes:Number.isFinite(value.minutes) && value.minutes>=0 ? value.minutes : 1,
    sound:Object.hasOwn(soundModes,value.sound) ? value.sound : 'off',
    macro:typeof value.macro==='string' ? value.macro.trim() : '',
  }
}

export function createCommandAlerter({clock=()=>performance.now(),context,idle,notice,play,run,
  schedule=queueMicrotask,storage=globalThis.localStorage}) {
  let settings=alerterPreferences(), soundName='', updateSoundLabel=null
  let queued=[], scheduled=false, running=false
  try {
    const saved=JSON.parse(storage?.getItem(storageKey) || '{}')
    settings=alerterPreferences(saved)
    if (typeof saved.soundName==='string') soundName=saved.soundName
  } catch {}
  function persist() {
    const {enabled,commands,minutes,sound,macro}=settings
    storage?.setItem(storageKey,JSON.stringify({enabled,commands,minutes,sound,macro,soundName}))
  }
  function configure(value) {
    const next=alerterPreferences(value)
    if (next.macro) rhinoSteps(next.macro)
    settings=next
    queued=[]
    persist()
  }
  function begin(command) {
    if (!running && settings.enabled && settings.watched.has(normalize(command)))
      return {command,at:clock(),context:context(),settings}
    return null
  }
  function flush() {
    if (scheduled || running || !idle() || !queued.length) return
    scheduled=true
    schedule(()=>{
      scheduled=false
      while (idle() && queued.length) {
        const {ticket,elapsed}=queued.shift()
        if (ticket.context!==context() || ticket.settings!==settings) continue
        running=true
        try {
          notice('Alerter · '+ticket.command+' ha acabat en '+(elapsed/1000).toFixed(2)+' s.')
          if (settings.sound!=='off') play(settings.sound)
          if (settings.macro) run(settings.macro)
        } catch(error) {
          notice('Alerter · '+error.message,true)
        } finally { running=false }
      }
    })
  }
  function complete(ticket) {
    if (!ticket || ticket.done) return
    ticket.done=true
    const elapsed=clock()-ticket.at
    if (ticket.context===context() && ticket.settings===settings && elapsed>=60000*settings.minutes) {
      queued.push({ticket,elapsed})
      flush()
    }
  }
  function show(dialog,chooseSound) {
    const form=document.createElement('form')
    form.className='formrow'
    function field(title,input) {
      const label=document.createElement('label')
      label.className='field'
      label.textContent=title
      label.append(input)
      form.append(label)
    }
    function input(type,value,id) {
      const element=document.createElement('input')
      element.type=type
      element.id='alerter-'+id
      element.value=String(value)
      return element
    }
    const enabled=input('checkbox','','enabled')
    enabled.checked=settings.enabled
    const commands=input('text',settings.commands,'commands')
    commands.placeholder='Render, Loft, QuadRemesh'
    const minutes=input('number',settings.minutes,'minutes')
    minutes.min='0'
    minutes.step='any'
    minutes.required=true
    const sound=document.createElement('select')
    sound.id='alerter-sound'
    for (const [value,title] of Object.entries(soundModes)) sound.add(new Option(title,value))
    sound.value=settings.sound
    const macro=document.createElement('textarea')
    macro.id='alerter-macro'
    macro.value=settings.macro
    field('Activa les alertes',enabled)
    field('Ordres vigilades',commands)
    field('Temps mínim en minuts',minutes)
    field('So de l’alerta',sound)
    const choose=document.createElement('button')
    choose.type='button'
    choose.textContent='Tria un fitxer d’àudio…'
    const file=document.createElement('span')
    file.textContent=soundName
    updateSoundLabel=name=>{if(form.isConnected){file.textContent=name;sound.value='file'}}
    choose.onclick=()=>chooseSound()
    form.append(choose,file)
    field('Macro en acabar',macro)
    const error=document.createElement('output')
    const apply=document.createElement('button')
    apply.id='alerter-apply'
    apply.textContent='Aplica'
    form.append(error,apply)
    const modal=dialog('Alertes d’ordres',form)
    form.onsubmit=event=>{
      event.preventDefault()
      try {
        configure({enabled:enabled.checked,commands:commands.value,minutes:minutes.valueAsNumber,
          sound:sound.value,macro:macro.value})
        updateSoundLabel=null
        modal.close()
      } catch(failure){error.textContent=failure.message}
    }
  }
  function soundSelected(name) {
    if (typeof name!=='string') return
    soundName=name
    persist()
    updateSoundLabel?.(name)
  }
  return {begin,complete,flush,configure,show,soundSelected}
}
