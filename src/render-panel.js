import {raytracedViewports} from './raytraced-viewport.js'
import { pickRenderRegion } from './render-region.js'
import { namedRenderCamera, viewNames } from './named-views.js'
import { makeRenderScene, applyMaterial, readMaterial, prepareRenderMapping } from './render-scene.js'

const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text })
const button = (text, fn) => Object.assign(el('button', text), { type: 'button', onclick: fn })
const field = (label, control) => {
  const wrap = el('label')
  wrap.append(el('span', label), control)
  return wrap
}
const numeric = (value, min, max, step = 1) =>
  Object.assign(el('input'), { type: 'number', value, min, max, step })
const checkbox = (checked) => Object.assign(el('input'), { type: 'checkbox', checked })
const toHex = (rgb) =>
  '#' +
  rgb
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
export const presets = {
  Porcellana: ['#dde6da', 0.25, 0, 1, 1.5],
  'Or polit': ['#e6af54', 0.19, 1, 1, 1.5],
  Alumini: ['#c4cbd4', 0.31, 0.95, 1, 1.5],
  Vidre: ['#d1eaf0', 0.07, 0, 0.035, 1.52],
  Argila: ['#ba7456', 0.68, 0, 1, 1.45],
  Grafit: ['#3c484d', 0.35, 0.45, 1, 1.45],
  Formigó: ['#b7ada0', 0.82, 0, 1, 1.48],
  Guix: ['#e9e4d8', 0.75, 0, 1, 1.48],
}
export function materialPanel({ model, ids, dialog, changed }) {
  model.editable(ids)
  const current = readMaterial(
    model,
    model.entries().find((o) => o.id === ids[0]),
  )
  const form = el('form')
  form.className = 'render-form'
  const choose = el('select')
  choose.add(new Option('Personalitzat', ''))
  for (const name of Object.keys(presets)) choose.add(new Option(name, name))
  const color = Object.assign(el('input'), { type: 'color', value: toHex(current.color) })
  const rough = numeric(current.roughness, 0, 1, 0.01),
    metal = numeric(current.metallic, 0, 1, 0.01),
    opacity = numeric(current.opacity, 0, 1, 0.001),
    ior = numeric(current.ior, 1, 4, 0.01)
  choose.onchange = () => {
    const v = presets[choose.value]
    if (v) [color, rough, metal, opacity, ior].forEach((input, i) => (input.value = v[i]))
  }
  const imageFile = Object.assign(el('input'),{type:'file',accept:'image/png,image/jpeg'})
  const textureMode=el('select')
  textureMode.add(new Option('Conserva la textura actual','keep'))
  textureMode.add(new Option('Imatge PNG o JPEG','image'))
  textureMode.add(new Option('Damer 2D','checker'))
  const strength=numeric(Math.round((current.textures?.color?.amount ?? 1)*100),0,100)
  const ink=Object.assign(el('input'),{type:'color',value:'#202020'}),
    paper=Object.assign(el('input'),{type:'color',value:'#f0f0f0'}), repeat=numeric(1,0.001,1000,0.001)
  const imageField=field('Imatge',imageFile), amountField=field('Intensitat de la textura (%)',strength)
  const checkerFields=[field('Primer color',ink),field('Segon color',paper),field('Repeticions UV',repeat)]
  function showTextureFields() {
    const show=(item,visible)=>{ item.hidden=!visible;item.style.display=visible ? '' : 'none' }
    show(imageField,textureMode.value==='image')
    for (const item of checkerFields) show(item,textureMode.value==='checker')
    show(amountField,textureMode.value!=='keep' || !!current.textures?.color)
  }
  textureMode.onchange=showTextureFields
  showTextureFields()
  form.append(
    field('Textura de color',textureMode),imageField,...checkerFields,amountField,
    field('Acabat', choose),
    field('Color base', color),
    field('Rugositat', rough),
    field('Metal·licitat', metal),
    field('Opacitat', opacity),
    field('Índex de refracció', ior),
  )
  const msg = el('p')
  const apply = el('button', 'Aplica a la selecció')
  apply.className = 'primary'
  form.append(msg, apply)
  const d = dialog('Material de render', form)
  form.onsubmit = async (e) => {
    e.preventDefault()
    try {
      const file = textureMode.value==='image' && imageFile.files[0]
      if (textureMode.value==='image' && !file) throw Error('Tria una imatge PNG o JPEG.')
      const revision = model.revision, documentAtStart = model.doc
      const image = file ? { bytes: new Uint8Array(await file.arrayBuffer()) } : null
      if (revision !== model.revision || model.doc !== documentAtStart) throw Error('La selecció ha canviat. Torna a obrir el material.')
      applyMaterial(model, ids, {
        image, keepTexturesFrom: current.materialIndex,
        textureAmount:amountField.hidden ? undefined : Number(strength.value)/100,
        checker:textureMode.value==='checker' ? {colors:[ink.value,paper.value],repeat:Number(repeat.value)} : null,
        name: choose.value || current.name || 'Material',
        color: color.value,
        roughness: +rough.value,
        metallic: +metal.value,
        opacity: +opacity.value,
        ior: +ior.value,
      })
      changed(ids)
      d.close()
    } catch (e) {
      msg.textContent = e.message
    }
  }
}
export function renderPanel({ model, views, dialog, post, filename, notice, alerter }) {
  let current = null,
    activeAlert = null,
    preparing = null,
    output = null,
    settings = {
      width: 960,
      height: 640,
      samples: 24,
      ground: true,
      transparent: false,
      preview: false,
      lighting: 'auto',
    }
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem('traca.render') || '{}'))
  } catch {}
  views.renderResolution=()=>settings
  const live=raytracedViewports(model,views,post,notice,()=>settings)
  let controls = null, activeSettings = null, stopPicking = null, overlayTarget=null
  const overlays=new Map()
  function clearOverlays(){
    for(const element of overlays.values())element.remove()
    overlays.clear()
  }
  function busy() { if(current || preparing) throw Error('Ja hi ha una renderització en curs.') }
  function withMapping(job,failed=error=>notice(error.message,true),progress=null) {
    busy()
    const ready=prepareRenderMapping(model)
    if (!ready) return job()
    const ticket={doc:model.doc,revision:model.revision,progress}
    preparing=ticket
    if (progress) {
      progress.go.disabled=true
      progress.stop.hidden=false
      progress.msg.textContent='Preparant els canals de textura…'
    }
    function finish() {
      if (preparing!==ticket) return false
      preparing=null
      if (progress) {
        progress.go.disabled=false
        progress.stop.hidden=true
      }
      return true
    }
    ready.then(()=>{
      if (!finish()) return
      try {
        if (model.doc!==ticket.doc || model.revision!==ticket.revision) throw Error('El model ha canviat mentre es preparava el render.')
        job()
      } catch(error) {failed(error)}
    },error=>{if(finish())failed(error)})
  }
  const nativeRenderer = Boolean(globalThis.webkit?.messageHandlers?.documentAction)
  function saveScene(scene, jobs) {
    if (scene.customMappingDocument || scene.objects.some(o=>Object.keys(o.material?.customMeshChannels || {}).length))
      throw Error('Aquesta escena té canals de textura de malla que només es poden renderitzar amb l’app nativa.')
    for (const {reference} of views.items.values()) {
      if (reference && Object.keys(readMaterial(reference.source,reference.info).textures || {}).length)
        throw Error('La vista conté un model vinculat amb textures. Incorpora’l al model abans d’exportar l’escena.')
    }
    function checkTexture(texture) {
      if (texture?.kind==='unavailable') throw Error('Aquesta escena conté una textura que Traça no pot traspassar a Blender.')
      for (const arm of texture?.arms || []) if (arm.texture) checkTexture(arm.texture)
    }
    for (const o of scene.objects) for (const t of Object.values(o.material?.textures || {})) checkTexture(t)
    const serialized = JSON.stringify({format:'traca.cycles.v1', scene, ...(jobs ? {jobs} : {})})
    const blob = new Blob([serialized], {type:'application/json'})
    if (blob.size > 180*1024*1024) throw Error('L’escena supera els 180 MiB.')
    const link = el('a')
    link.href = URL.createObjectURL(blob)
    link.download = filename().split(/[\\/]/).at(-1).replace(/\.3dm$/i,'') + '.traca-render.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
    const external = Object.values(scene.textures || {}).filter(item=>item.local).length
    const details = external
      ? 'Les textures externes ('+external+') s’han d’indicar amb --textures CARPETA.'
      : 'Obre la guia «Render amb Blender» per crear el PNG.'
    controls.msg.textContent = 'Escena desada localment. '+details
    notice(controls.msg.textContent)
  }
  function start(scene,action='render',extra={},command='Render') {
    busy()
    if (!nativeRenderer) { saveScene(scene, extra.jobs);return }
    const id=crypto.randomUUID()
    current=id;activeSettings=scene.settings
    if(!post(action,{id,scene:JSON.stringify(scene),...extra})){
      current=null;throw Error('Obre Traca CAD al Mac per renderitzar amb Cycles.')
    }
    activeAlert=alerter?.begin(command)
    const {go,stop,save,image,msg}=controls
    go.disabled=true;stop.hidden=false;save.hidden=true;image.hidden=true;output=null
    msg.textContent='Cycles està calculant la imatge…'
  }
  function event(id, state, detail) {
    if (current !== id || !controls) return
    const { msg, go, stop, save, image } = controls
    if(state==='progress'){msg.textContent=detail;return}
    const alert=activeAlert
    activeAlert=null
    current = null
    go.disabled = false
    stop.hidden = true
    if (state === 'ready') {
      output = detail
      image.src = 'data:image/png;base64,' + detail
      image.hidden = false
      save.hidden = false
      if(overlayTarget) {
        const {v,rect}=overlayTarget
        overlays.get(v)?.remove()
        const preview=el('img')
        preview.className='render-window-overlay';preview.alt='Regió renderitzada'
        const [x,y,w,h]=rect
        Object.assign(preview.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})
        preview.src=image.src;v.el.append(preview);overlays.set(v,preview)
        const clear=()=>{preview.remove();if(overlays.get(v)===preview)overlays.delete(v)}
        for(const type of ['pointerdown','wheel']) v.el.addEventListener(type,clear,{once:true,capture:true})
      }
      const r=activeSettings?.rect
      const width=Math.round(activeSettings.width*(r?r[2]:1)),height=Math.round(activeSettings.height*(r?r[3]:1))
      msg.textContent = 'Render acabat · ' + width + ' × ' + height + ' px'
    } else if(state==='batchReady') {
      msg.textContent=detail;notice(detail)
    } else msg.textContent = state === 'cancelled' ? 'Render cancel·lat.' : detail
    overlayTarget=null
    if (state==='ready' || state==='batchReady') alerter?.complete(alert)
  }
  function open() {
    if ((current || preparing) && controls) {
      dialog('Renderitzat amb Cycles', controls.wrap)
      return
    }
    const wrap = el('section')
    wrap.className = 'render-panel'
    const form = el('form')
    form.className = 'render-form'
    const width = numeric(settings.width, 32, 4096),
      height = numeric(settings.height, 32, 4096),
      samples = numeric(settings.samples, 1, 256)
    width.id = 'render-width'
    height.id = 'render-height'
    samples.id = 'render-samples'
    const ground = checkbox(settings.ground),
      transparent = checkbox(settings.transparent),
      preview = checkbox(settings.preview || (!views.items.size && views.graphItems.length))
    const lighting = el('select')
    for (const [k, t] of Object.entries({
      auto: 'Automàtica',
      studio: 'Estudi',
      model: 'Llums del document',
      both: 'Document i estudi',
    }))
      lighting.add(new Option(t, k))
    lighting.value = settings.lighting || 'auto'
    ground.id = 'render-ground'
    transparent.id = 'render-transparent'
    form.append(
      field('Amplada (px)', width),
      field('Alçada (px)', height),
      field('Mostres per píxel', samples),
      field('Terra i ombres', ground),
      field('Fons transparent', transparent),
      field('Inclou el graf', preview),
      field('Il·luminació', lighting),
    )
    const buttons = el('div')
    buttons.className = 'ext-actions'
    const go = el('button', nativeRenderer ? 'Renderitza' : 'Desa l’escena per a Blender…')
    go.id = 'render-start'
    go.type = 'submit'
    go.className = 'primary'
    const stop = button('Cancel·la el càlcul', () => {
      if (current) post('cancelRender', { id: current })
      else if (preparing?.progress===controls) {
        preparing=null
        go.disabled=false;stop.hidden=true;msg.textContent='Render cancel·lat.'
      }
    })
    stop.hidden = true
    const image = el('img')
    image.alt = 'Imatge renderitzada de la vista activa'
    image.hidden = !output
    if (output) image.src = 'data:image/png;base64,' + output
    const save = button('Desa el PNG…', () => {
      if (output)
        post('export', {
          bytes: output,
          name: filename().replace(/\.3dm$/i, '') + '.png',
          suffix: 'png',
        })
    })
    save.id = 'render-save'
    save.hidden = !output
    const msg = el(
      'p',
      'Vista activa · ' + views.views.find((v) => v.name === views.active).title.textContent,
    )
    msg.setAttribute('role', 'status')
    buttons.append(go, stop, save)
    form.append(buttons)
    wrap.append(form, msg, image)
    controls = { wrap, msg, go, stop, save, image }
    form.onsubmit = (e) => {
      e.preventDefault()
      try {
        const options = {
          width: width.valueAsNumber,
          height: height.valueAsNumber,
          samples: samples.valueAsNumber,
          ground: ground.checked,
          transparent: transparent.checked,
          preview: preview.checked,
          lighting: lighting.value,
        }
        const view=views.active
        withMapping(()=>{
          const scene = makeRenderScene(model, views, options, view)
          settings=options
          views.draw()
          start(scene)
          localStorage.setItem('traca.render', JSON.stringify(settings))
        },err=>{msg.textContent=err.message},controls)
      } catch (err) {
        msg.textContent = err.message
      }
    }
    return dialog('Renderitzat amb Cycles', wrap)
  }
  function command(cmd) {
    const preview=cmd.includes('Preview')
    const region=['RenderInWindow','RenderWindow','RenderPreviewInWindow','RenderPreviewWindow'].includes(cmd)
    const inside=['RenderWindow','RenderPreviewWindow'].includes(cmd)
    if(!region && cmd!=='RenderPreview' && cmd!=='BatchRenderNamedViews')return false
    busy();stopPicking?.();stopPicking=null
    const v=views.views.find(v=>v.name===views.active)
    const run=(area={})=>withMapping(()=>{
      const options={...settings,...area,...(preview?{samples:10,quick:true}:{})}
      if(!views.items.size && views.graphItems.length)options.preview=true
      const scene=makeRenderScene(model,views,options,v.name)
      const jobs=cmd==='BatchRenderNamedViews'?viewNames(model).map(name=>({name,camera:namedRenderCamera(model,name)})):null
      if(jobs&&!jobs.length)throw Error('Desa almenys una vista amb nom per renderitzar-la.')
      const d=open()
      if(inside && nativeRenderer) {overlayTarget={v,rect:area.rect};d.close()}
      start(scene,jobs?'renderBatch':'render',jobs?{jobs}:{},cmd)
    })
    if(region){
      notice('Marca dos extrems del rectangle a la vista activa. Esc cancel·la.')
      stopPicking=pickRenderRegion(v,area=>{stopPicking=null;try{run(area)}catch(e){notice(e.message)}},()=>{stopPicking=null;notice('Render cancel·lat.')})
    }else run()
    return true
  }
  function reset() {
    stopPicking?.();stopPicking=null;overlayTarget=null;clearOverlays();live.reset()
    if (current) post('cancelRender', { id: current })
    current = null
    activeAlert = null
    preparing = null
    output = null
    controls = null
  }
  const saveLast=()=>Boolean(output && post('export',{bytes:output,name:filename().replace(/\.3dm$/i,'')+'.png',suffix:'png'}))
  function recordSolar(poses,viewName) {
    withMapping(()=>{
      const lights=poses.map(frame=>({...frame.light,intensity:frame.altitude>0?frame.light.intensity:0}))
      const scene=makeRenderScene(model,views,{...settings,lighting:'model'},viewName,lights[0])
      const jobs=lights.map((sun,i)=>({name:'frame-'+String(i+1).padStart(4,'0'),camera:scene.camera,sun}))
      open()
      start(scene,'renderBatch',{jobs},'SunAnimation')
    })
  }
  function refreshTextures() {
    const liveCount=live.refreshTextures()
    views.viewportTextures.clear()
    views.draw()
    const rendered=views.views.filter(v=>!v.el.hidden && (v.displayMode==='Rendered' ||
      [...views.items.values()].some(item=>item.overrides?.[v.name]==='Rendered'))).length
    return liveCount+rendered
  }
  return { open, event, reset, saveLast, command, clearOverlays, recordSolar, refreshTextures, rayEvent:live.event }
}
