import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'
import { exportFabricationDXF } from '../src/cad-fabrication-export.js'
import { gh2MeshFixture, ids as gh2MeshIds } from './helpers/gh2-mesh.mjs'
import { newLoft } from './helpers/loft-3dm.mjs'

const root=fileURLToPath(new URL('../dist/',import.meta.url))
const chrome=process.env.TRACA_CHROME
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn,label,count=100){
  for(let i=0;i<count;i++){
    const answer=await fn()
    if(answer)return answer
    await pause(250)
  }
  throw Error(label)
}

test('Chromium: built app opens v8 3DM and downloads DXF, STEP, Save As v8/v9 and keeps one-file Loft and opens a GH2 mesh through real UI',{
  skip:!chrome&&'Defineix TRACA_CHROME després de npm run build',timeout:145000,
}, async t=>{
  const r=await rhino()
  const directory=await mkdtemp(path.join(os.tmpdir(),'traca-fabrication-ui-'))
  const downloads=path.join(directory,'downloads'), profile=path.join(directory,'chrome')
  await mkdir(downloads)
  const server=createServer((req,res)=>{
    const url=req.url==='/'?'index.html':req.url.slice(1)
    if(!/^[a-zA-Z0-9._-]+$/.test(url)){res.writeHead(404).end();return}
    const content=url.endsWith('.html')?'text/html':url.endsWith('.js')?'application/javascript':url.endsWith('.css')?'text/css':'application/octet-stream'
    readFile(path.join(root,url)).then(bytes=>res.writeHead(200,{'Content-Type':content}).end(bytes),()=>res.writeHead(404).end())
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const process=spawn(chrome,['--headless','--disable-background-networking',
    '--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--remote-debugging-port=0',
    '--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
  let launchError
  process.on('error',error=>{launchError=error})
  const model=new Model(r),loft=newLoft(r)
  let sock
  t.after(async()=>{
    model.dispose();loft.model.dispose()
    sock?.close()
    if(process.exitCode===null)process.kill()
    server.closeAllConnections()
    await Promise.all([new Promise(resolve=>server.close(resolve)),pause(500)])
    await rm(directory,{force:true,recursive:true,maxRetries:3})
  })
  const port=await until(async()=>{
    if(launchError)throw launchError
    return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0]
  },'Chrome no ha arrencat')
  const [page]=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
  sock=new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok,no)=>{sock.onopen=ok;sock.onerror=no})
  let id=0
  const inflight=new Map()
  sock.onmessage=e=>{
    const value=JSON.parse(e.data)
    if(value.id){inflight.get(value.id)?.(value);inflight.delete(value.id)}
  }
  const rpc=(method,params={})=>new Promise((ok,no)=>{
    const k=++id
    inflight.set(k,r=>r.error?no(Error(r.error.message)):ok(r.result))
    sock.send(JSON.stringify({id:k,method,params}))
  })
  const ui=async expression=>{
    const result=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description??result.exceptionDetails.text)
    return result.result.value
  }
  const open=(bytes,name)=>ui('traca.openNativeFile('+JSON.stringify(Buffer.from(bytes).toString('base64'))+','+JSON.stringify(name)+')')
  const downloaded=name=>until(async()=>{
    const bytes=await readFile(path.join(downloads,name)).catch(()=>null)
    if(!bytes?.length)return null
    if(/\.step$/i.test(name)&&!bytes.subarray(-128).includes('END-ISO-10303-21;'))return null
    return bytes
  },'Cap descàrrega '+name)
  const select=id=>ui('traca.selectById(['+JSON.stringify(id)+'])')
  const exportUi=format=>ui(`(()=>{
    traca.command('Export');
    const d=document.querySelector('#dialog');
    const f=d.querySelector('form');
    const menu=f.querySelector('select');
    menu.value=${JSON.stringify(format)};
    menu.dispatchEvent(new Event('change'));
    if(!d.open||menu.value!==${JSON.stringify(format)})throw Error('Falta el format al diàleg d’exportació');
    f.requestSubmit();
    return true;
  })()`)
  await rpc('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})
  await rpc('Page.navigate',{url:'http://127.0.0.1:'+server.address().port})
  await until(()=>ui('document.documentElement.dataset.ready==="true"'),'Traça no està preparada: '+await ui('document.querySelector("#prompt").textContent'))
  const tools=await ui(`(()=>{
    const rail=document.querySelector('#tools'),panel=document.querySelector('main > aside');
    const icons=[...document.querySelectorAll('#panel-tabs [data-rhino-panel-icon], #layer-tools [data-rhino-panel-icon]')]
      .every(el=>getComputedStyle(el).maskImage!=='none' && getComputedStyle(el).maskImage!=='');
    const canvas=rail.querySelector('canvas');
    if(!canvas)throw Error('Falten les icones de la barra Principal');
    const pixels=canvas.getContext('2d').getImageData(0,0,48,48).data;
    const painted=pixels.some((v,i)=>i%4===3&&v>0);
    document.querySelector('#panel-tabs [data-panel="materials"]').click();
    const materials=!document.querySelector('section.materials').hidden;
    document.querySelector('#panel-tabs [data-panel="layers"]').click();
    const other=!!document.querySelector('[data-sidebar-picker]');
    const ribbon=document.querySelector('.ribbon').getBoundingClientRect().height>0 && !!document.querySelector('#ribbon-actions [data-cmd=Save]');
    const side=rail.getBoundingClientRect().right<=document.querySelector("#workspace").getBoundingClientRect().left+1 &&
      panel.getBoundingClientRect().left>=document.querySelector("#workspace").getBoundingClientRect().right-1;
    return {buttons:rail.querySelectorAll('button[data-cmd]').length,side,other,icons,painted,materials,ribbon};
  })()`)
  assert.deepEqual(tools,{buttons:40,side:true,other:false,icons:true,painted:true,materials:true,ribbon:true})
  assert.equal(await ui(`(()=>{
    document.querySelector('[data-tab=Corbes]').click();
    const used=!!document.querySelector('#ribbon-actions [data-cmd=Polyline]');
    document.querySelector('[data-tab=Estàndard]').click();
    return used && document.querySelector('#tools button[data-cmd]').dataset.cmd==='CancelAndDeselect';
  })()`),true)
  await ui(`traca.command('ContainerTools')`)
  assert.equal(await ui(`document.querySelector('.ribbon').getBoundingClientRect().height`),0)
  await ui(`traca.command('ContainerTools')`)
  assert.equal(await ui(`!document.querySelector('.ribbon').hidden`),true)
  const alternatives=await ui(`(()=>{
    const point=document.querySelector('#tools [data-cmd="Point"]');
    point.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true}));
    const menu=document.querySelector('.rhino-toolbar-menu');
    const opened=!menu.hidden && point.getAttribute('aria-expanded')==='true';
    const choices=[...menu.querySelectorAll('button')].map(b=>b.textContent);
    menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    return {opened,secondary:point.dataset.rightCmd,choices,closed:menu.hidden};
  })()`)
  assert.ok(alternatives.opened&&alternatives.closed,JSON.stringify(alternatives))
  assert.equal(alternatives.secondary,'Points')
  assert.ok(alternatives.choices.some(title=>title.includes('Sèrie de punts')))
  assert.equal(await ui(`(()=>{
    const circle=document.querySelector('#tools [data-cmd="Circle"]');
    circle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true}));
    const menu=document.querySelector('.rhino-toolbar-menu');
    const choices=[...menu.querySelectorAll('button')].map(b=>b.textContent);
    menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    return choices.length===10 && choices[1].includes('diàmetre') && choices[2].includes('tres punts')
  })()`),true)

  const physicalTab=async shift=>{
    const params={key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:shift?8:0}
    await rpc('Input.dispatchKeyEvent',{type:'rawKeyDown',...params})
    await rpc('Input.dispatchKeyEvent',{type:'keyUp',...params})
  }
  for(const selector of ['#tools [data-cmd=Polygon]','#ribbon-actions [data-cmd=Save]']){
    const trigger=`document.querySelector(${JSON.stringify(selector)})`
    for(const shift of [false,true]){
      await ui(`${trigger}.focus()`)
      await physicalTab(shift)
      await ui('window.referenceTabFocus=document.activeElement')
      await ui(`(()=>{const b=${trigger};b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{
        key:'ArrowDown',altKey:true,bubbles:true,cancelable:true
      }));})()`)
      assert.equal(await ui('document.activeElement.getAttribute("role")'), 'menuitem')
      await physicalTab(shift)
      assert.equal(await ui(`document.querySelector('.rhino-toolbar-menu').hidden &&
        ${trigger}.getAttribute('aria-expanded') === 'false' &&
        document.activeElement===window.referenceTabFocus && !traca.state().command && !document.querySelector('#dialog').open`),true,
        selector+' '+(shift?'Shift+Tab':'Tab'))
    }
  }
  const choose=async (tool, title)=>ui(`(()=>{
    const b=document.querySelector('#tools [data-cmd="${tool}"]');
    b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true}));
    const row=[...document.querySelectorAll('.rhino-toolbar-menu button')].find(x=>x.textContent===${JSON.stringify(title)});
    if(!row||row.disabled)throw Error('Missing enabled toolbar action: '+${JSON.stringify(title)});
    row.click();
  })()`)
  const geom=async (id, inspect)=>{
    const file=r.File3dm.fromByteArray(Buffer.from(await ui('traca.bytes()'),'base64'))
    const objects=file.objects(),object=objects.findId(id),g=object.geometry()
    try{return inspect(g)}finally{g.delete();object.delete();file.delete.call(objects);file.delete()}
  }
  for(const [cmd,label,length] of [
    ['SquareInscribed','Quadrat inscrit',10*Math.sqrt(2)],
    ['SquareCircumscribed','Quadrat circumscrit',20],
    ['SquareByEdge','Quadrat per costat',10],
  ]){
    await choose('Polygon',label)
    assert.equal(await ui('traca.state().command'),cmd)
    await ui(`traca.command('0,0,0 10,0,0')`)
    const item=await ui('traca.state().items.at(-1)')
    const points=await geom(item.id,g=>Array.from({length:g.pointCount},(_,i)=>g.point(i)))
    assert.equal(points.length,5,label)
    assert.deepEqual(points[0],points[4],label)
    for(let i=0;i<4;i++)assert.ok(Math.abs(Math.hypot(...points[i].map((x,j)=>x-points[i+1][j]))-length)<1e-8,label)
  }
  const autoButton=`document.querySelector('[data-toggle="autoPlane"]')`
  const original=await ui(`${autoButton}.getAttribute('aria-pressed')`)
  await ui(`traca.command('ViewWorldPerspective')`)
  await ui(`traca.command('Polyline 0,0,10 2,0,10 2,2,12 0,2,12 close')`)
  await choose('PushPull','Alterna el pla de construcció automàtic')
  assert.notEqual(await ui(`${autoButton}.getAttribute('aria-pressed')`),original)
  await ui(`traca.command('Point 0,0')`)
  const automaticPoint=await ui('traca.state().items.at(-1).id')
  const nearPoint=(a,b)=>a.every((x,j)=>Math.abs(x-b[j])<1e-8)
  const fitLocation=await geom(automaticPoint,g=>g.location)
  assert.ok(nearPoint(fitLocation,[0,-5,5]),'selected curve defines automatic plane: '+JSON.stringify(fitLocation))
  await choose('PushPull','Alterna el pla de construcció automàtic')
  assert.equal(await ui(`${autoButton}.getAttribute('aria-pressed')`),original)
  await ui(`traca.command('Point 0,0')`)
  const manualPoint=await ui('traca.state().items.at(-1).id')
  assert.ok(nearPoint(await geom(manualPoint,g=>g.location),[0,0,0]),'manual plane restored')
  await ui(`traca.command('LayoutDrafting')`)
  assert.equal(await ui(`document.querySelectorAll('#tools button[data-cmd]').length`),40)
  assert.equal(await ui(`document.querySelector('#tools').lastElementChild.className`),'tool-pair-group')
  await ui(`traca.command('LayoutDefault')`)

  const line=model.make('Line',[[0,0,0],[100,0,0]])
  const box=model.make('Box',[[0,0,0],[40,30,0],15])
  await open(model.bytes(),'Fabricacio.3dm')
  assert.deepEqual(await ui(`[...document.querySelectorAll('#tools button[data-cmd]')].map(b=>b.dataset.cmd)`),
    ['CancelAndDeselect','Point','Polyline','Curve','Circle','Ellipse','ArcCenter','Rectangle',
    'Polygon','Fillet','EditPtOn','PointsOn','Plane','FilletSrf','Box','SolidUnion',
    'SubDBox','QuadRemesh','MeshBox','MeshFromBrep','Join','Explode','Trim','Split',
    'Group','Ungroup','TextObject','PushPull','Project','Dir','Move','Copy',
    'Rotate','Scale','Array','Align','FlowAlongSrf','Check','Block','HistoryOptions'])
  assert.equal(await ui(`[...document.querySelectorAll('#tools button[data-cmd]')].every(b=>
    b.querySelector('canvas').getContext('2d').getImageData(0,0,48,48).data.some((v,i)=>i%4===3&&v>0))`),true)
  const key=(key,extras={})=>ui(`document.body.dispatchEvent(new KeyboardEvent('keydown',${JSON.stringify({key,bubbles:true,cancelable:true,...extras})}))`)
  assert.equal(await key('0',{metaKey:true}),false)
  assert.equal(await ui('document.querySelector("#tools").hidden'),true)
  assert.equal(await key('0',{ctrlKey:true}),false)
  assert.equal(await ui('document.querySelector("#tools").hidden'),false)
  assert.equal(await ui(`document.querySelector('#tools [data-cmd="Join"]').getAttribute('aria-keyshortcuts')`),'Meta+J Control+J')
  assert.equal(await ui(`(()=>{const box=document.querySelector('#command');box.value='12';box.focus();
    const before=document.querySelector('#tools').hidden;
    const native=traca.macModelShortcut('ContainerRail');
    const dispatched=box.dispatchEvent(new KeyboardEvent('keydown',{key:'0',metaKey:true,bubbles:true,cancelable:true}));
    box.value='';box.blur();return !native && dispatched && document.querySelector('#tools').hidden===before})()`),true)
  await select(line)
  await choose('Move','Desplaçament incremental en X')
  assert.equal(await ui('traca.state().command'),null)
  assert.ok(Math.abs((await geom(line,g=>g.pointAtStart))[0]-1)<1e-10)
  await ui(`traca.command('Undo')`)
  assert.deepEqual(await geom(line,g=>g.pointAtStart),[0,0,0])
  await select(line)
  assert.equal(await key('F10',{metaKey:true}),false)
  assert.equal(await key('F11',{metaKey:true}),false)
  await ui(`document.querySelector('#tools [data-cmd="Move"]').click()`)
  await ui(`document.querySelector('#tools [data-cmd="CancelAndDeselect"]').click()`)
  assert.equal(await ui(`traca.state().selection.length`),0)
  await select(box)
  await ui(`document.querySelector('#tools [data-cmd="MeshFromBrep"]').click()`)
  await until(()=>ui(`traca.state().items.some(o=>o.kind==='Mesh')`),'El botó de malla no ha afegit una malla')
  assert.equal(await ui('traca.state().items.length'),3)
  await open(model.bytes(),'Fabricacio.3dm')
  await select(line);await exportUi('dxf')
  const dxf=await downloaded('Fabricacio.dxf')
  assert.deepEqual(dxf,Buffer.from(exportFabricationDXF(model,[line])))
  await select(box);await exportUi('step')
  const stepBytes=await downloaded('Fabricacio.step')
  const step=stepBytes.toString('utf8')
  assert.match(step,/MANIFOLD_SOLID_BREP/)
  assert.match(step,/SI_UNIT\(\.MILLI\.,\.METRE\.\)/)
  const countBeforeDXF=await ui('traca.state().items.length')
  const browserDxf=Buffer.from(exportFabricationDXF(model,[line])).toString('base64')
  const importWithMenu=(base,name)=>ui(`(()=>{
    traca.command('ModelImport');
    const field=document.querySelector('[data-model-import-file]');
    if(!field)return false;
    const transfer=new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(base)}),c=>c.charCodeAt(0))],${JSON.stringify(name)}));
    field.files=transfer.files;
    field.dispatchEvent(new Event('change'));
    return true;
  })()`)
  assert.ok(await importWithMenu(browserDxf,'Tall-prova.dxf'))
  await until(async()=>await ui('traca.state().items.length')===countBeforeDXF+1,'Fitxer → Importa no ha afegit el DXF')
  assert.equal(await ui('traca.state().name'),'Fabricacio.3dm')
  assert.ok(await importWithMenu(stepBytes.toString('base64'),'Separador-prova.stp'))
  await until(async()=>await ui('traca.state().items.length')===countBeforeDXF+2,'Fitxer → Importa no ha afegit el STEP')
  assert.equal(await ui('traca.state().name'),'Fabricacio.3dm')

  // The actual Save As command opens the selector before generating/downloading a file.
  const saveBytes=await ui(`(() => {
    traca.command('SaveAs')
    const select=document.querySelector('#dialog[open] #save-as-format')
    if(!select || select.value!=='8' || select.options[0].disabled) throw Error('Format v8 inicial incorrecte.')
    document.querySelector('#dialog').close()
    return traca.state().archiveVersion
  })()`)
  assert.equal(saveBytes,8)
  await ui(`(() => {
    traca.command('SaveAs')
    const select=document.querySelector('#dialog[open] #save-as-format')
    select.form.requestSubmit()
  })()`)
  const v8=await downloaded('Fabricacio.3dm')
  assert.equal(v8.subarray(24,32).toString().trim(),'80')
  assert.equal(await open(v8,'Versio.3dm'),'document')
  await ui(`(() => {
    traca.command('SaveAs')
    const select=document.querySelector('#dialog[open] #save-as-format')
    select.value='9'
    select.dispatchEvent(new Event('change'))
    if(!document.querySelector('#save-as-format-help').textContent.includes('Rhino 8 no el podrà obrir'))
      throw Error('Falta l’avís de compatibilitat.')
    select.form.requestSubmit()
  })()`)
  const v9=await downloaded('Versio-v9.3dm')
  assert.equal(v9.subarray(24,32).toString().trim(),'90')
  const persisted=await until(async()=>{
    const s=await ui('traca.state()')
    return s.archiveVersion===9 && !s.dirty && s
  },'El desament v9 no ha fixat la versió del document')
  assert.ok(persisted.items.some(item=>item.id===line))
  assert.ok(persisted.items.some(item=>item.id===box))
  assert.deepEqual(Buffer.from(await ui('traca.copyDocumentBytes()'),'base64'),v9)
  const before=await ui(`(() => {
    traca.command('SaveAs')
    const select=document.querySelector('#dialog[open] #save-as-format')
    if(select.value!=='9'||!select.options[0].disabled) throw Error('El 3DM v9 permet triar v8.')
    select.value='8'
    select.form.requestSubmit()
    if(!document.querySelector('#dialog[open]') ||
       !document.querySelector('#save-as-format-help').textContent.includes('No s’ha desat'))
      throw Error('No s’ha rebutjat el pas de v9 a v8.')
    document.querySelector('#dialog').close()
    traca.command('Point 3,4,5')
    return traca.state()
  })()`)
  assert.equal(before.archiveVersion,9)
  assert.ok(before.dirty)
  // Ordinary Save after another edit still writes 90, not the v8 working model.
  await ui('traca.command("Save")')
  const later=await until(async()=>{
    for(const name of ['Versio-v9 (1).3dm','Versio-v9.3dm']){
      const candidate=await readFile(path.join(downloads,name)).catch(()=>null)
      if(candidate&&!candidate.equals(v9)) return candidate
    }
  },'Desa no ha escrit els canvis en un 3DM v9')
  assert.equal(later.subarray(24,32).toString().trim(),'90')
  await open(later,'Versio-confirmada.3dm')
  const reopened=await ui('traca.state()')
  assert.equal(reopened.archiveVersion,9)
  assert.ok(reopened.items.length>persisted.items.length)
  assert.ok(reopened.items.some(item=>item.id===line))
  assert.ok(reopened.items.some(item=>item.id===box))
  const native=loft.model.bytes()
  await open(native,'Historial-unic.3dm')
  await select(loft.inputs[1]);await ui('traca.command("Move 0,0,0 0,0,3")')
  const exported=Buffer.from(await ui('traca.copyDocumentBytes()'),'base64')
  assert.notDeepEqual(exported,Buffer.from(native))
  assert.deepEqual(nativeNurbsRecords(exported),nativeNurbsRecords(native))
  const graphFixture=gh2MeshFixture({unknown:true,vertexQueries:true})
  const graphOpen=(bytes,name)=>ui('traca.openAux('+JSON.stringify(Buffer.from(bytes).toString('base64'))+','+JSON.stringify(name)+')')
  assert.equal(await graphOpen(graphFixture,'Malla-prova.ghz'),true)
  const state=await ui('traca.graphState()')
  const byId=new Map(state.values.map(({id,outputs})=>[id,outputs]))
  const graphValues=(state,id)=>state.values.find(v=>v.id===id).outputs.map(t=>t.branches.flatMap(b=>b.items))
  assert.deepEqual(byId.get(gh2MeshIds.counts).map(t=>t.branches.flatMap(b=>b.items)),[[5],[2],[6]])
  assert.deepEqual(graphValues(state,gh2MeshIds.vertex),[[{kind:'point',p:[0,0,0]}],[],[]])
  assert.equal(state.graph.nodes.find(n=>n.id===gh2MeshIds.unknown).type,'unsupported')
  assert.ok(state.graph.links.some(l=>l.to===gh2MeshIds.unknown))
  const showMesh=async()=>{
    assert.equal(await ui(`(()=>{
      const node=document.querySelector('[data-id="${gh2MeshIds.mesh}"]');
      if(!node)return false;
      node.click();
      return true;
    })()`),true)
    await until(()=>ui('traca.graphState().preview>0'),'La malla calculada no apareix a la vista.')
  }
  await showMesh()
  async function graphDownload(option) {
    await ui(`(()=>{
      const menu=[...document.querySelectorAll('#graph-workbench select')]
        .find(e=>e.querySelector('option[value="ghz"]'));
      if(!menu)throw Error('Falta el menú de documents del graf.');
      menu.value=${JSON.stringify(option)};
      menu.dispatchEvent(new Event('change'));
    })()`)
  }
  await graphDownload('ghz')
  assert.deepEqual(await downloaded('Malla-prova.ghz'),Buffer.from(graphFixture))
  await graphDownload('save')
  assert.equal(await graphOpen(await downloaded('Malla-prova.tgraph'),'Malla-prova.tgraph'),true)
  const reloaded=await ui('traca.graphState()')
  assert.ok(reloaded.graph.links.some(l=>l.to===gh2MeshIds.unknown))
  assert.deepEqual(graphValues(reloaded,gh2MeshIds.vertexFacets),[[0],[]])
  await showMesh()
  // The player is the actual user command, separate from the graph editor.
  const { readyGraph,asFile }=await import('./helpers/graph-player.mjs')
  const { encodeGraphGHX }=await import('../src/ghx-write.js')
  const oldEditor=await ui('traca.graphState().graph')
  const beforePlayer=await ui('traca.copyDocumentBytes()')
  await ui('traca.command("GrasshopperPlayer")')
  assert.equal(await ui('document.querySelector("#dialogtitle").textContent'),'Reproductor de grafs')
  const load=(bytes,name)=>ui(`(()=>{
    const input=document.querySelector('#graph-player input[type=file]');
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(${JSON.stringify(Buffer.from(bytes).toString('base64'))}),ch=>ch.charCodeAt(0))],${JSON.stringify(name)}));
    input.files=dt.files;
    input.dispatchEvent(new Event('change'));
  })()`)
  const status=()=>ui('document.querySelector("#graph-player [role=status]").textContent')
  const ready=async()=>{
    await until(async()=>!(await ui('document.querySelector("#graph-player").hasAttribute("aria-busy")')),'Reproductor ocupat')
    const warning=await ui('document.querySelector("#graph-player [role=alert]").textContent')
    assert.equal(warning,'')
    assert.match(await status(),/Plantilla de cercle/)
  }
  await load(asFile(),'Plantilla.tgraph')
  await ready()
  assert.match(await ui('document.querySelector("#graph-player label.ge-field").textContent'),/Radi del cercle/)
  assert.equal(await ui('document.querySelector("#graph-player section").hidden'),true)
  await ui(`(()=>{
    const item=document.querySelector('#graph-player input[type=number]');
    item.value=13;
    item.dispatchEvent(new Event('input'));
    document.querySelector('#graph-player form').requestSubmit();
  })()`)
  assert.match(await status(),/1 objectes geomètrics/)
  assert.equal(await ui('traca.copyDocumentBytes()'),beforePlayer)
  assert.deepEqual(await ui('traca.graphState().graph'),oldEditor)
  await ui('document.querySelector("#graph-player section button").click()')
  assert.match(await status(),/afegit 1 objectes/)
  const after=await ui('traca.copyDocumentBytes()')
  assert.notEqual(after,beforePlayer)
  const verification=r.File3dm.fromByteArray(Buffer.from(after,'base64'))
  assert.ok(verification)
  const table=verification.objects()
  let radius
  try{
    for(let i=0;i<table.count;i++){
      const entry=table.get(i), geom=entry.geometry()
      try{
        if(geom instanceof r.Curve&&geom.isCircle()){
          const b=geom.getBoundingBox()
          try{radius=(b.max[0]-b.min[0])/2}finally{b.delete()}
        }
      }finally{geom.delete();entry.delete()}
    }
  }finally{verification.delete.call(table);verification.delete()}
  assert.equal(radius,13)
  assert.deepEqual(await ui('traca.graphState().graph'),oldEditor)
  await load(encodeGraphGHX(readyGraph),'Plantilla.ghx')
  await ready()
  await ui('document.querySelector("#graph-player form").requestSubmit()')
  assert.match(await status(),/1 objectes geomètrics/)
  await load(gh2MeshFixture({vertexQueries:true,coincident:true}),'Costura.ghz')
  await until(async()=>/entrades editables/.test(await status()),'El reproductor no ha carregat el GHZ de la costura')
  const rows=()=>ui('[...document.querySelectorAll("#graph-player li")].map(x=>x.textContent)')
  await ui('document.querySelector("#graph-player form").requestSubmit()')
  assert.ok((await rows()).some(s=>s.includes('Roommate Indices')&&s.endsWith(': 4')))
  await ui(`(()=>{
    const input=[...document.querySelectorAll('#graph-player input[type=number]')].at(-1);
    input.value=3;
    input.dispatchEvent(new Event('input'));
    document.querySelector('#graph-player form').requestSubmit();
  })()`)
  assert.ok((await rows()).some(s=>s.includes('Roommate Count')&&s.endsWith(': 0')))
  assert.equal(await ui('traca.copyDocumentBytes()'),after)
  await load(asFile({...readyGraph,nodes:[...readyGraph.nodes,{id:'x',type:'unknown-script',x:200,y:200}]}),'No-jugar.tgraph')
  await until(async()=>/reproductor/.test(await ui('document.querySelector("#graph-player [role=alert]").textContent')),'Falta avís de bloc incompatible')
  assert.equal(await ui('document.querySelector("#graph-player section button").hidden'),true)
  assert.equal(await ui('traca.copyDocumentBytes()'),after)
  assert.deepEqual(await ui('traca.graphState().graph'),oldEditor)
})
