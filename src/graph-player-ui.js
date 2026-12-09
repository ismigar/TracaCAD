import { playerFileLimit, readGraphPlayer } from './graph-player.js'

const el=(tag,content)=>{
  const node=document.createElement(tag)
  if(content)node.textContent=content
  return node
}

export function showGraphPlayer({dialog,addGeometry}) {
  const panel=el('div'), prompt=el('p','Tria un graf local. El reproductor calcula blocs compatibles sense obrir l’editor ni carregar scripts, fitxers vinculats o complements.')
  panel.className='ge-props'
  panel.id='graph-player'
  const picker=el('label','Fitxer de graf ')
  const file=el('input')
  file.type='file'
  file.accept='.tgraph,.gh,.ghx,.ghz'
  picker.append(file)
  const status=el('p','Cap fitxer seleccionat.')
  status.setAttribute('role','status')
  const error=el('p')
  error.setAttribute('role','alert')
  error.className='ge-warning'
  const form=el('form')
  form.hidden=true
  const fields=el('fieldset'), legend=el('legend','Entrades')
  fields.append(legend)
  const inputs=el('div')
  inputs.className='ge-props'
  fields.append(inputs)
  const run=el('button','Calcula')
  run.type='submit'
  run.className='primary'
  form.append(fields,run)
  const results=el('section'), heading=el('h3','Resultats'), list=el('ul')
  results.hidden=true
  results.append(heading,list)
  const bake=el('button','Afegeix la geometria al model')
  bake.type='button'
  bake.hidden=true
  results.append(bake)
  panel.append(prompt,picker,status,error,form,results)
  const host=dialog('Reproductor de grafs',panel)
  let current, request=0, controls=new Map(), ready=null
  const resetResults=()=>{
    ready=null
    results.hidden=true
    list.replaceChildren()
    bake.hidden=true
  }
  file.addEventListener('change',async()=>{
    const token=++request, selected=file.files[0]
    resetResults()
    error.textContent=''
    current=null
    form.hidden=true
    inputs.replaceChildren()
    controls=new Map()
    if(!selected){panel.removeAttribute('aria-busy');status.textContent='Cap fitxer seleccionat.';return}
    status.textContent='Llegint el graf…'
    panel.setAttribute('aria-busy','true')
    try {
      if(selected.size>playerFileLimit)throw Error('El fitxer ha de pesar menys de 4 MiB.')
      const player=await readGraphPlayer(new Uint8Array(await selected.arrayBuffer()),selected.name)
      if(token!==request||!panel.isConnected||!host.open)return
      current=player
      status.textContent=player.name+' · '+player.controls.length+' entrades editables · '+player.outputs.length+' sortides'
      if(!player.controls.length)inputs.append(el('p','Aquest graf no té controls editables; es calcularà amb els valors desats.'))
      for(const field of player.controls){
        const label=el('label',field.label+' '), input=el('input')
        label.className='ge-field'
        const {type,value,min,max,step}=field
        if(type==='boolean'){
          input.type='checkbox'
          input.checked=value
        }else if(type==='panel'){
          input.type='text'
          input.maxLength=512
          input.value=value
        }else{
          input.type='number'
          input.min=min??-1e12
          input.max=max??1e12
          input.step=step??(type==='integer'?1:'any')
          input.value=value
          input.required=true
        }
        label.append(input)
        inputs.append(label)
        controls.set(field.id,input)
        input.addEventListener('input',()=>{
          resetResults()
          error.textContent=''
          status.textContent='Valors modificats. Prem Calcula per actualitzar els resultats.'
        })
      }
      form.hidden=false
    }catch(err){
      if(token!==request||!panel.isConnected||!host.open)return
      status.textContent='No s’ha carregat el graf.'
      error.textContent=err.message
    }finally{if(token===request)panel.removeAttribute('aria-busy')}
  })
  form.addEventListener('submit',e=>{
    e.preventDefault()
    if(!current)return
    error.textContent=''
    resetResults()
    const values=new Map([...controls].map(([id,input])=>[id,input.type==='checkbox'?input.checked:
      input.type==='number'?input.valueAsNumber:input.value]))
    try {
      ready=current.run(values)
      results.hidden=false
      for(const item of ready.results){
        const row=el('li'), label=el('strong',item.label)
        row.append(label,el('span',' · '+item.count+' valors'+(item.preview.length?': '+item.preview.join(', '):'')+
          (item.count>item.preview.length?'…':'')))
        list.append(row)
      }
      bake.hidden=!ready.geometry.length
      status.textContent='Càlcul complet · '+ready.results.length+' sortides · '+ready.geometry.length+' objectes geomètrics.'
    }catch(err){
      status.textContent='No s’ha completat el càlcul.'
      error.textContent=err.message
    }
  })
  bake.addEventListener('click',()=>{
    if(!ready?.geometry.length)return
    error.textContent=''
    try{
      const count=addGeometry(ready.geometry)
      ready=null
      bake.hidden=true
      status.textContent='S’han afegit '+count+' objectes al model.'
    }catch(err){
      status.textContent='No s’ha afegit cap objecte.'
      error.textContent=err.message
    }
  })
  return host
}
