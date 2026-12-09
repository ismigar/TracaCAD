import {getKernel} from './interop-3dm9.js'
import {standardHatches,readHatchFile,parsePAT,writePAT,addHatchPatterns,documentHatches} from './hatch-patterns.js'
import {hatchStrokes} from './hatch-display.js'

const make=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text})
function preview(canvas,p) {
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  c.fillStyle='#fff';c.fillRect(0,0,w,h)
  if(!p)return
  c.fillStyle=c.strokeStyle='#343a40'
  if(p.fill===0){c.fillRect(14,10,w-28,h-20);return}
  if(!p.lines?.length)return
  const steps=p.lines.map(l=>Math.abs(l[4])).filter(Boolean).sort((a,b)=>a-b)
  const span=(steps[Math.floor(steps.length/2)]||1)*7
  const dx=span*w/h,ring=[[0,0],[dx,0],[dx,span],[0,span]]
  const {segments,dots}=hatchStrokes([ring],p.lines,[0,0],0,1,25000)
  c.beginPath()
  const at=([x,y])=>[x*w/dx,h-y*h/span]
  for(const [a,b] of segments){c.moveTo(...at(a));c.lineTo(...at(b))}
  c.stroke()
  for(const p of dots){const [x,y]=at(p);c.fillRect(x-0.6,y-0.6,1.2,1.2)}
}
export async function openHatchPanel(model,ui) {
  model.subdKernel??=await getKernel()
  const form=make('div'),list=make('select'),search=make('input'),canvas=make('canvas'),status=make('p')
  const source=make('select'),file=make('input'),add=make('button','Afegeix al model'),save=make('button','Exporta PAT…')
  const tags=make('div'),actions=make('div')
  form.className='formrow hatch-panel';tags.className=actions.className='hatch-actions'
  list.multiple=true;list.size=9;list.setAttribute('aria-label','Patrons de trama')
  search.type='search';search.placeholder='Cerca patrons';search.setAttribute('aria-label','Cerca patrons')
  source.setAttribute('aria-label','Biblioteca de patrons')
  for(const [id,name] of [['stock','Biblioteca'],['model','Patrons del model']]){
    const opt=make('option',name);opt.value=id;source.append(opt)
  }
  file.type='file';file.accept='.pat,.3dm';file.setAttribute('aria-label','Importa un fitxer de patrons')
  const imported=make('button','Importa…');imported.onclick=()=>file.click();file.hidden=true
  canvas.width=260;canvas.height=118;canvas.setAttribute('aria-label','Mostra del patró')
  status.setAttribute('role','status')
  tags.append(source,imported,file);actions.append(add,save);form.append(tags,search,list,canvas,status,actions)
  const dialog=ui.dialog('Afegeix patrons de trama',form),lib=[...standardHatches]
  let rows=lib,busy=false,external=[]
  const chosen=()=>[...list.selectedOptions].map(opt=>rows[Number(opt.value)])
  function refresh(){
    const selected=chosen()
    add.disabled=busy || !selected.length || source.value==='model'
    save.disabled=busy || !selected.length || selected.some(p=>p.fill!==1 || !p.lines?.length)
    preview(canvas,selected[0])
  }
  function show(){
    rows=source.value==='stock'?lib:source.value==='model'?[...documentHatches(model).patterns.values()]:external
    const needle=search.value.trim().toLowerCase()
    const previous=new Set([...list.selectedOptions].map(o=>o.textContent))
    list.replaceChildren()
    for(const [i,p] of rows.entries()){
      if(!p.name.toLowerCase().includes(needle))continue
      const option=make('option',p.name);option.value=String(i);option.selected=previous.has(p.name);list.append(option)
    }
    if(list.options.length && !list.selectedOptions.length)list.options[0].selected=true
    refresh()
  }
  list.onchange=refresh;search.oninput=source.onchange=()=>{status.textContent='';show()}
  file.onchange=async()=>{
    const f=file.files[0];if(!f)return
    try{
      if(f.size>64*1024*1024)throw Error('El fitxer de patrons supera 64 MiB.')
      const found=await readHatchFile(new Uint8Array(await f.arrayBuffer()),f.name,model.subdKernel)
      if(!found.length)throw Error('El fitxer no conté patrons.')
      external=found
      let option=source.querySelector('[value="file"]')
      if(!option){option=make('option');option.value='file';source.append(option)}
      option.textContent=f.name;source.value='file';search.value='';status.textContent='';show()
    }catch(e){status.textContent=e.message}
    finally{file.value=''}
  }
  add.onclick=async()=>{
    if(busy)return
    const picks=chosen();busy=true;refresh()
    try{
      const added=await addHatchPatterns(model,picks)
      ui.changed();if(dialog.open && dialog.contains(form))dialog.close();ui.notice('Patrons afegits. Patró actual: '+added[0].name+'.')
    }catch(e){status.textContent=e.message}
    finally{busy=false;refresh()}
  }
  save.onclick=()=>{try{const items=chosen();ui.studio.saveFile(writePAT(items),items.length===1?items[0].name+'.pat':'Patrons.pat','pat')}catch(e){status.textContent=e.message}}
  show();list.focus()
  const catalog=globalThis.webkit?.messageHandlers?.hatchLibrary
  if(catalog){
    // A user's installed PAT libraries are ordinary, editable pattern files.
    // Imported definitions are embedded in the document and survive independently.
    try{
      const files=await catalog.postMessage({})
      const names=new Set(lib.map(p=>p.name.toLowerCase()))
      for(const f of files){
        const bytes=Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0))
        for(const p of parsePAT(bytes))if(!names.has(p.name.toLowerCase())){names.add(p.name.toLowerCase());lib.push(p)}
      }
      if(dialog.isConnected && source.value==='stock')show()
    }catch(e){if(dialog.isConnected)status.textContent=e.message}
  }
}
