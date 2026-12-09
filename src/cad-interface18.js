import {Box3,Vector3} from 'three'
import {owned} from './model.js'
import {selectionArchive,pasteArchive} from './cad-clipboard18.js'
import {importMeshFile} from './mesh-files.js'
import {insertFabricationDXF,readFabricationDXF} from './cad-dxf-import.js'
import {importFabricationSTEP} from './cad-step-import.js'
import {insertFabricationSTEP} from './cad-step-merge.js'
import {rememberViewport} from './cad-viewport.js'
import {pages,changePages,executePages} from './cad-pages18.js'
import {V} from './math.js'
import {LANGUAGES,getLanguage,setLanguage,t} from './i18n.js'
import {UI_SCALES,loadAccessibilityPrefs,applyAccessibilityPreferences,isReducedMotionActive} from './accessibility.js'
const p=label=>({type:'point',label}),num=label=>({type:'number',measure:'factor',label}),txt=label=>({type:'text',label}),obj=label=>({type:'object',label})
const spec=(label,args=[],sel=0)=>[label,'Document i vistes',args,sel]
export const interfaceCommands={
  ModelImport:spec('Importa geometria al document actual'),ModelExport:spec('Exporta la selecció en 3DM',[],1),
  ExportWithOrigin:spec('Exporta la selecció amb origen',[p('Punt d’origen del fitxer')],1),
  SaveACopy:spec('Desa una còpia del document'),SaveSmall:spec('Desa sense les malles de visualització'),
  GeometryOnly3dm:spec('Desa la geometria compacta sense dades de plugins'),SaveAsTemplate:spec('Desa el model com a plantilla 3DM'),
  BoxEdit:spec('Edició numèrica de la caixa envolupant'),BoxEditToggle:spec('Alterna el panell Edició de caixa'),
  BoxEditHide:spec('Tanca el panell Edició de caixa'),
  Notes:spec('Llegeix i edita les notes del document'),NamedSelections:spec('Crea o recupera una selecció amb nom'),
  SystemInfo:spec('Mostra la informació del sistema i del renderitzador'),Commands:spec('Llista les ordres disponibles'),
  CommandHelp:spec('Consulta l’ajuda de les ordres'),Toolbar:spec('Tria una barra d’eines'),PackageManager:spec('Gestiona els connectors instal·lats'),
  GrasshopperPlugInList:spec('Consulta els connectors de Grasshopper instal·lats'),
  GrasshopperPlayer:spec('Reproductor de grafs · calcula sense obrir l’editor'),ModelOptions:spec('Edita els ajustos de modelatge i l’idioma'),Language:spec('Canvia l’idioma de la interfície (ca, es, en, fr, de, it)'),DocProperties:spec('Propietats i toleràncies del document'),
  UIZoomIn:spec('Amplia l’escala de la interfície'),UIZoomOut:spec('Redueix l’escala de la interfície'),UIZoomReset:spec('Restableix l’escala de la interfície al 100%'),
  KeyboardCursor:spec('Activa o desactiva el cursor 3D de teclat'),KeyboardShortcuts:spec('Mostra les dreceres de teclat i accessibilitat'),
  NotesCommandFile:spec('Desa l’historial d’ordres'),NamedSelectionLayerState:spec('Desa i restaura estats de les capes'),
  HistoryOptions:spec('Configura el registre i el blocatge de l’historial'),
  ViewTabs:spec('Mostra o amaga les pestanyes de vista'),ControlsPanel:spec('Edita els ajustos de visualització'),
  LayerPanelOff:spec('Amaga el panell de capes'),RenderPanelToggle:spec('Opcions i resultat de renderització'),RenderWindow:spec('Mostra el resultat de renderització'),
  LastRenderSave:spec('Desa el resultat de renderització'),SceneLights:spec('Gestiona els llums del document'),SceneMaterials:spec('Obre la col·lecció de materials'),
  RenderGround:spec('Edita el terra del render'),RenderEnvironment:spec('Edita l’entorn de renderització'),
  ThreeView:spec('Tres vistes mundials'),ThreeViewExtents:spec('Tres vistes i enquadrament total'),
  SynchronizeViews:spec('Sincronitza el centre i l’escala de les vistes'),LockViewport:spec('Alterna el blocatge de la vista'),
  ViewPlan:spec('Vista perpendicular al pla de construcció'),ViewTargetSelection:spec('Situa la diana al centre dels objectes',[],1),
  UniversalCPlanes:spec('Comparteix un pla de construcció entre vistes'),StandardCPlanes:spec('Plans de construcció independents'),
  OrthoAngle:spec('Angle del mode ortogonal',[num('Angle en graus')]),SnapSize:spec('Distància d’ajust de la vista',[num('Espaiat')]),SnapLocked:spec('Alterna l’ajust sobre objectes blocats'),
  SnapToMeshObject:spec('Restringeix els clics a una malla',[obj('Tria una malla')]),SnapToSubDObject:spec('Restringeix els clics a una SubD',[obj('Tria la SubD')]),
  FlatShade:spec('Commuta entre ombrejat pla i suavitzat'),ShadeTemporary:spec('Ombrejat temporal'),ShadeAllTemporary:spec('Ombrejat temporal de totes les vistes'),
  ShadeSelected:spec('Ombrejat temporal dels objectes seleccionats',[],1),RenderedViewport:spec('Mode de visualització renderitzada'),
  RedrawEnable:spec('Torna a dibuixar les vistes'),RedrawDisable:spec('Suspèn temporalment el redibuix'),
  ZoomDynamic:spec('Apropa o allunya arrossegant'),TurnTable:spec('Gira la càmera al voltant del model'),TurnTableOnce:spec('Una volta completa al voltant del model'),
  SetObjectDisplayMode:spec('Mode de visualització per objecte',[txt('Wireframe, Shaded, Ghosted, XRay, Arctic, Monochrome, Rendered o Default')],1),
  TextProperties:spec('Edita text i atributs d’anotació',[],1),LightProperties:spec('Edita els atributs del llum seleccionat',[],1),
}
export const interfaceVariants={
  'boxedit visible toggle':'BoxEditToggle','boxedit visible=toggle':'BoxEditToggle',
  'boxedit visible no':'BoxEditHide','boxedit visible=no':'BoxEditHide',
  'boxedit visible yes':'BoxEdit','boxedit visible=yes':'BoxEdit',
  import:'ModelImport',export:'ModelExport','-save geometryonly=yes saveplugindata=no savesmall=yes browse':'GeometryOnly3dm',
  'save geometryonly=yes saveplugindata=no savesmall=yes browse':'GeometryOnly3dm',help:'CommandHelp',
  'commandhistory file browse':'NotesCommandFile','documentproperties':'DocProperties',options:'ModelOptions',
  'optionspage smarttrack':'ModelOptions','optionspage plugin':'PackageManager',history:'HistoryOptions',layerstatemanager:'NamedSelectionLayerState',
  'viewporttabs':'ViewTabs','viewporttabs toggle enter':'ViewTabs','displayproperties visible=toggle enter':'ControlsPanel',
  'layer visible=no enter':'LayerPanelOff','rendering showpanel toggle enter':'RenderPanelToggle','materials showpanel toggle enter':'SceneMaterials',
  'lights showpanel toggle enter':'SceneLights','groundplane showpanel toggle enter':'RenderGround',
  'propertiespage pause light':'LightProperties','propertiespage pause text':'TextProperties',saverenderwindowas:'LastRenderSave',
  '3view':'ThreeView','3view zea':'ThreeViewExtents','plan':'ViewPlan','movetargettoobjects':'ViewTargetSelection',
  'options modelingaids cplanes=universal enter enter':'UniversalCPlanes','options modelingaids cplanes=standard enter enter':'StandardCPlanes',
  'snaptolocked toggle':'SnapLocked','setredrawoff':'RedrawDisable','setredrawon':'RedrawEnable','zoom dynamic':'ZoomDynamic',
  shade:'ShadeTemporary','shade view=all enter':'ShadeAllTemporary','turntable speed=25 revolutions=1 enter':'TurnTableOnce',
}
const styles=['Technical','Artistic','Pen','Concept']
for(const style of styles)for(const all of [false,true]){
  const cmd=style+(all?'All':'')+'View'
  interfaceCommands[cmd]=spec('Visualització '+style+(all?' a totes les vistes':''))
  interfaceVariants['setdisplaymode viewport='+(all?'all':'active')+' mode='+style.toLowerCase()]=cmd
}
const dom=(tag,value='')=>Object.assign(document.createElement(tag),{textContent:value})
export function form18(ui,title,fields,commit){
  const form=dom('form');form.className='formrow'
  const controls=fields.map(([label,type,value,choices])=>{
    const wrap=dom('label',label),inp=dom(choices?'select':type==='textarea'?'textarea':'input')
    if(choices)for(const val of choices){const [id,text]=Array.isArray(val)?val:[val,val];inp.add(new Option(text,id))}
    else if(type!=='textarea'){inp.type=type;if(type==='number')inp.step='any'}
    if(type==='checkbox')inp.checked=Boolean(value);else inp.value=value??''
    wrap.append(inp);form.append(wrap);return [inp,type]
  })
  const submit=dom('button','Aplica');submit.className='primary';form.append(submit);const d=ui.dialog(title,form)
  controls[0]?.[0]?.focus?.()
  form.onsubmit=e=>{e.preventDefault();try{const values=controls.map(([i,t])=>t==='checkbox'?i.checked:t==='number'?Number(i.value):i.value);const result=commit(...values);if(result!==false)d.close()}catch(err){ui.notice(err.message,true)}}
  return {}
}
function rawFile(ui,accept,onfile,{selector,maxBytesFor}={}){
  const input=dom('input');input.type='file';input.accept=accept
  if(selector)input.dataset[selector]=''
  input.onchange=async()=>{
    input.remove()
    try{
      const file=input.files[0]
      if(!file)return
      const max=maxBytesFor?.(file.name)
      if(max&&file.size>max)throw Error('El fitxer supera la mida màxima admesa.')
      await onfile(new Uint8Array(await file.arrayBuffer()),file.name)
    }catch(e){ui.notice(e.message,true)}
  }
  input.addEventListener('cancel',()=>input.remove(),{once:true})
  if(selector)document.body.append(input)
  input.click()
}
function smallFile(m,geometryOnly){
  if(!m.subdKernel)throw Error('Cal carregar el nucli d’exportació 3DM.')
  return owned(t=>{
    const k=m.subdKernel,doc=t(k.File3dm.fromByteArray(m.bytes())),o=t(new k.File3dmWriteOptions());o.version=8
    for(const type of ['Brep','Extrusion','SubD']){o.enableRenderMeshes(k.ObjectType[type],false);o.enableAnalysisMeshes(k.ObjectType[type],false)}
    o.saveUserData=!geometryOnly
    if(geometryOnly){const strings=doc.strings;t({delete:()=>doc.delete.call(strings)});const keys=[];for(let i=0;i<strings.count;i++)keys.push(strings.getKey(i));for(const key of keys)strings.delete(key)}
    return new Uint8Array(doc.toByteArray(o))
  })
}
function pickSets(m,ui,mode,ids){
  const key=mode==='NamedSelections'?'tracacad.selections.v1':'tracacad.layer-states.v1', sets=Object.entries(JSON.parse(m.documentText(key)||'{}'))
  return form18(ui,mode==='NamedSelections'?'Seleccions amb nom':'Estats de les capes',
    [['Operació','','save',[['save','Desa'],['restore','Restaura'],['delete','Elimina']]],['Nom nou','text',''],['Desat','',sets[0]?.[0],sets.map(([key])=>key)]],
    (action,name,existing)=>{const data=Object.fromEntries(sets)
      if(action==='save'){if(!name.trim())throw Error('Indica el nom.');data[name]=mode==='NamedSelections'?[...ids]:m.layerList().map(({id,visible,locked,color})=>({id,visible,locked,color}))}
      else if(!Object.hasOwn(data,existing))throw Error('Tria un element desat.')
      if(action==='delete')delete data[existing]
      if(action==='restore'&&mode==='NamedSelections'){const present=new Set(m.entries().filter(e=>e.visible&&!e.locked).map(e=>e.id));ui.select(data[existing].filter(id=>present.has(id)));return}
      m.change(()=>{if(action==='restore'){for(const row of data[existing]){const layer=m.layerList().find(l=>l.id===row.id);if(layer)m.editLayer(layer.index,{visible:row.visible,locked:row.locked,color:row.color})}}else m.documentText(key,JSON.stringify(data))});ui.changed()
    })
}
function dynamicZoom(views,v){
  if(!v.el)throw Error('Cal una vista per arrossegar.')
  const events=new AbortController();let start,span
  const stop=e=>{events.abort();if(e?.pointerId!=null&&v.el.hasPointerCapture(e.pointerId))v.el.releasePointerCapture(e.pointerId)}
  const on=(key,fn)=>v.el.addEventListener(key,e=>{e.preventDefault();e.stopImmediatePropagation();fn(e)},{capture:true,signal:events.signal})
  on('pointerdown',e=>{start=e.clientY;span=v.span;v.el.setPointerCapture(e.pointerId);rememberViewport(views,v.name)})
  on('pointermove',e=>{if(start!==undefined){v.span=Math.min(1e12,Math.max(1e-7,span*Math.exp((e.clientY-start)*.01)));views.syncLinkedViewports?.(v);views.draw()}})
  on('pointerup',stop);on('pointercancel',stop);document.addEventListener('keydown',e=>{if(e.key==='Escape')stop()},{signal:events.signal});return {}
}
function turn(views,v,once){
  if(!v.camera.isPerspectiveCamera)throw Error('La taula giratòria requereix una vista en perspectiva.')
  if(isReducedMotionActive(views)){
    views.stopTurn18?.()
    v.az+=Math.PI/4
    views.draw()
    return {}
  }
  views.stopTurn18?.();const start=performance.now(),az=v.az;let frame,stopped=false
  const stop=()=>{stopped=true;cancelAnimationFrame(frame);document.removeEventListener('keydown',stop);v.el.removeEventListener('pointerdown',stop);delete views.stopTurn18}
  const draw=now=>{if(stopped)return;const t=(now-start)/1000,rotation=t*(25/100)*Math.PI/2;v.az=az+(once?Math.min(rotation,Math.PI*2):rotation);views.draw();if(once&&rotation>=Math.PI*2)stop();else frame=requestAnimationFrame(draw)}
  document.addEventListener('keydown',stop);v.el.addEventListener('pointerdown',stop,{once:true});views.stopTurn18=stop;frame=requestAnimationFrame(draw);return {}
}
export function executeInterface(m,cmd,ids,args,axes,opts,view,h){
  const ui=h.rui18?.()??{},views=ui.views,v=views?.views?.find(o=>o.name===view), refresh=()=>{h.changed?.(ids);views?.draw?.()}
  const save=(bytes,name,suffix)=>{if(!ui.studio)throw Error('Falta el gestor de fitxers.');ui.studio.saveFile(bytes,name,suffix)}
  const basename=()=>String(ui.filename?.()??'Model.3dm').replace(/\.3dm$/i,'')
  if (['BoxEdit','BoxEditToggle','BoxEditHide'].includes(cmd)) {
    if (!ui.showBoxEdit) throw Error('El panell Edició de caixa no està disponible.')
    ui.showBoxEdit(cmd==='BoxEditHide' ? 'hide' : cmd==='BoxEditToggle' ? 'toggle' : 'show')
    return {}
  }
  if(cmd==='ModelExport'||cmd==='ExportWithOrigin'){save(selectionArchive(m,ids,args[0]),basename()+'-selecció.3dm','3dm');return {}}
  if(cmd==='ModelImport'){
    const original=m.doc,revision=m.revision
    const ensureSame=()=>{if(m.doc!==original||m.revision!==revision)throw Error('El model actiu ha canviat durant la importació. Torna-ho a provar.')}
    const report=(kind,items)=>{h.changed(items);ui.notice(items.length+' objecte(s) '+kind+' importats al model.')}
    document.querySelectorAll('input[data-model-import-file]').forEach(n=>n.remove())
    rawFile(ui,'.3dm,.stl,.obj,.dxf,.step,.stp',async(bytes,name)=>{
      ensureSame()
      const lower=name.toLowerCase()
      if(lower.endsWith('.dxf')){
        const parsed=readFabricationDXF(bytes)
        const apply=units=>{ensureSame();report('DXF',insertFabricationDXF(m,parsed,units))}
        if(parsed.units)apply(parsed.units)
        else form18(ui,'Unitats del DXF',[['El fitxer no indica unitats. Tria les de la geometria.','', 'Millimeters',[
          ['Millimeters','Mil·límetres'],['Centimeters','Centímetres'],['Meters','Metres'],['Inches','Polzades'],['Feet','Peus'],
        ]]],apply)
        return
      }
      if(/\.ste?p$/i.test(lower)){
        const result=await importFabricationSTEP(m.r,bytes)
        ensureSame()
        report('STEP',insertFabricationSTEP(m,result,name))
        return
      }
      if(!lower.endsWith('.3dm'))return h.changed(m.change(()=>importMeshFile(m,bytes,name)))
      const doc=m.r.File3dm.fromByteArray(bytes);if(!doc)throw Error('Document invàlid.');const table=doc.objects(),selected=[]
      try{for(let i=0;i<table.count;i++)owned(t=>{const ob=t(table.get(i)),a=t(ob.attributes());if(!a.isInstanceDefinitionObject)selected.push(a.id)})}finally{doc.delete.call(table);doc.delete()}
      h.changed(m.change(()=>pasteArchive(m,{bytes,ids:selected,origin:[0,0,0]},null)))
    },{selector:'modelImportFile',maxBytesFor:name=>/\.ste?p$/i.test(name)?16*1024*1024:/\.dxf$/i.test(name)?20*1024*1024:null})
    return {}
  }
  if(['SaveACopy','SaveAsTemplate','SaveSmall','GeometryOnly3dm'].includes(cmd)){save(cmd==='SaveSmall'||cmd==='GeometryOnly3dm'?smallFile(m,cmd==='GeometryOnly3dm'):m.bytes(),basename()+(cmd==='SaveAsTemplate'?'-plantilla':'-còpia')+'.3dm','3dm');return {}}
  if(cmd==='NotesCommandFile'){save(new TextEncoder().encode((ui.history?.()||[]).join('\n')),'Historial.txt','txt');return {}}
  if(cmd==='Notes'){return form18(ui,'Notes del document',[['Notes','textarea',m.documentText('tracacad.notes')]],value=>{m.change(()=>m.documentText('tracacad.notes',value));refresh()})}
  if(cmd==='NamedSelections'||cmd==='NamedSelectionLayerState')return pickSets(m,ui,cmd,ids)
  if(cmd==='SystemInfo')return {message:[globalThis.navigator?.userAgent||'Traça CAD',m.units,m.entries().length+' objectes',...((views?.views??[]).map(v=>v.name+': '+(v.renderer?.getContext().getParameter(v.renderer.getContext().VERSION)??'Canvas 2D')))].join('\n')}
  if(cmd==='Commands'||cmd==='CommandHelp'){ui.catalog();return {}}
  if(['UIZoomIn','UIZoomOut','UIZoomReset','KeyboardCursor','KeyboardShortcuts'].includes(cmd)){ui.action?.(cmd);return {}}
  if(cmd==='PackageManager'||cmd==='GrasshopperPlugInList'){ui.studio.manager();return {}}
  if(cmd==='GrasshopperPlayer'){ui.studio.playGraph();return {}}
  if(cmd==='Toolbar'){const bar=document.querySelector('#toolbar-select, #toolbar-browser, #toolbar-picker, [data-action="toolbars"]');if(!bar)throw Error('La barra per seleccionar eines no és visible.');const selector=document.querySelector('[data-tab="Rhino"]');selector?.click();bar.hidden=false;bar.focus();try{bar.showPicker?.()}catch{}return {}}
  if(cmd==='DocProperties'){return form18(ui,'Propietats del document',[['Tolerància absoluta ('+m.units+')','number',m.settings.modelAbsoluteTolerance],['Tolerància angular (graus)','number',m.settings.modelAngleToleranceDegrees],['Tolerància relativa','number',m.settings.modelRelativeTolerance]],
    (dist,angle,rel)=>{if(![dist,angle,rel].every(x=>Number.isFinite(x)&&x>0)||angle>180)throw Error('Revisa les toleràncies.');m.change(()=>{m.settings.modelAbsoluteTolerance=dist;m.settings.modelAngleToleranceDegrees=angle;m.settings.modelRelativeTolerance=rel});refresh()})}
  if(cmd==='Language'){return form18(ui,t('language'),[[t('language'),'',getLanguage(),LANGUAGES]],lang=>{const code=setLanguage(lang);ui.notice?.(t('langChanged',code));refresh()})}
  if(cmd==='ModelOptions'||cmd==='ControlsPanel'){
    const keys=['grid','snap','ortho','osnap','tracking'],labels=[t('optGrid'),t('optSnap'),t('optOrtho'),t('optOsnap'),t('optTracking')]
    const a11y=loadAccessibilityPrefs()
    return form18(ui,t('settingsTitle'),[
      [t('language'),'',getLanguage(),LANGUAGES],
      [t('uiScale'),'',a11y.uiScale,UI_SCALES],
      [t('uiDensity'),'',a11y.density,[['compact',t('densityCompact')],['comfortable',t('densityComfortable')]]],
      [t('pickRadius'),'',a11y.pickRadius,[['normal',t('radiusNormal')],['large',t('radiusLarge')],['xlarge',t('radiusXLarge')]]],
      [t('colorblindMode'),'checkbox',a11y.colorblind],
      [t('reducedMotion'),'checkbox',a11y.reducedMotion],
      ...keys.map((key,i)=>[labels[i],'checkbox',views.settings[key]]),
    ],(lang,uiScale,density,pickRadius,colorblind,reducedMotion,...vals)=>{
      const prev=getLanguage()
      if(lang&&lang!==prev){const code=setLanguage(lang);ui.notice?.(t('langChanged',code))}
      applyAccessibilityPreferences({uiScale,density,pickRadius,colorblind,reducedMotion},{doc:globalThis.document,views,post:ui.post})
      keys.forEach((k,i)=>{views.settings[k]=vals[i]})
      ui.workspace?.snapChanged()
      views.draw()
      refresh()
    })
  }
  if(cmd==='HistoryOptions')return form18(ui,'Historial de construcció',[['Enregistra resultats nous','checkbox',views.settings.record],['Bloca els resultats','checkbox',m.documentText('tracacad.history-lock')==='1'],['Enregistrar les cotes','checkbox',m.documentText('tracacad.annotation-history')!=='0']],(record,lock,annotations)=>{views.settings.record=record;m.change(()=>{m.documentText('tracacad.history-lock',lock?'1':'0');m.documentText('tracacad.annotation-history',annotations?'1':'0')});ui.workspace?.snapChanged();refresh()})
  if(cmd==='LayerPanelOff'){const e=document.querySelector('aside .panel.layers');if(e)e.hidden=true;return {}}
  if(cmd==='SceneMaterials'){ui.workspace.pickPanel('materials');return {}}
  if(cmd==='SceneLights'){const lights=m.entries().filter(e=>e.kind==='Light');if(!lights.length)ui.action('SceneLight');else{const f=dom('div');for(const l of lights){const b=dom('button',l.name);b.onclick=()=>executeInterface(m,'LightProperties',[l.id],[],axes,opts,view,h);f.append(b)}const b=dom('button','Afegeix un llum');b.onclick=()=>ui.action('SceneLight');f.append(b);ui.dialog('Llums del document',f)}return {}}
  if(cmd==='LightProperties'){if(ids.length!==1)throw Error('Selecciona un sol llum.');const val=m.withObject(ids[0],g=>{if(!(g instanceof m.r.Light))throw Error('Selecciona un llum.');return [g.isEnabled,g.intensity]})
    return form18(ui,'Propietats del llum',[['Actiu','checkbox',val[0]],['Intensitat','number',val[1]]],(on,intensity)=>{if(!(intensity>=0))throw Error('Intensitat invàlida.');m.change(()=>m.withObject(ids[0],g=>{g.isEnabled=on;g.intensity=intensity}));refresh()})}
  if(cmd==='TextProperties'){if(ids.length!==1)throw Error('Selecciona una sola anotació.');const id=ids[0],value=m.withObject(id,g=>{if(g instanceof m.r.TextDot)return g.text;if(g instanceof m.r.Text)return g.plainText;throw Error('Selecciona un text o un punt de text.')})
    return form18(ui,'Text de l’anotació',[['Text','textarea',value]],v=>{m.change(()=>m.withObject(id,(g,a,t)=>{if(g instanceof m.r.TextDot){g.text=v;return}const tb=m.doc.dimstyles();try{const st=t(tb.findId(g.dimensionStyleId))||t(new m.r.DimensionStyle());g.setRichText(v,st)}finally{m.doc.delete.call(tb)}}));refresh()})}
  if(['RenderPanelToggle','RenderWindow','RenderGround','RenderEnvironment'].includes(cmd)){ui.renderUI.open();return {}}
  if(cmd==='LastRenderSave'){if(!ui.renderUI.saveLast())throw Error('Encara no hi ha cap renderització acabada.');return {}}
  if(cmd==='ViewTabs'){const e=document.getElementById('view-tabs');e.hidden=!e.hidden;return {}}
  if(!v)throw Error('Cal una vista activa.')
  if(cmd==='RedrawDisable'||cmd==='RedrawEnable'){views.suspendRedraw=cmd==='RedrawDisable';views.draw();return {}}
  if(cmd==='ThreeView'||cmd==='ThreeViewExtents'){views.fourDefault(false);if(views.active==='Right')views.setActive('Perspective');for(const it of views.views)it.el.hidden=it.name==='Right';views.root.dataset.threeViews='true';if(cmd==='ThreeViewExtents')views.fit();views.draw();return {}}
  if(cmd==='LockViewport'){v.lockedProjection=!v.lockedProjection;v.title.title=v.lockedProjection?'Projecció blocada':'Activa aquesta vista';return {}}
  if(cmd==='UniversalCPlanes'||cmd==='StandardCPlanes'){views.universalPlanes=cmd==='UniversalCPlanes';if(views.universalPlanes)for(const it of views.views){it.axes=structuredClone(v.axes);it.gridKey=null}views.draw();return {}}
  if(cmd==='SynchronizeViews'){for(const it of views.views)if(it!==v&&!it.lockedProjection){rememberViewport(views,it.name);it.center.copy(v.center);it.span=v.span}views.draw();return {}}
  if(cmd==='ViewPlan'){views.orient('Top',true);return {}}
  if(cmd==='ViewTargetSelection'){const b=new Box3();for(const id of ids){const item=views.items.get(id);if(item)b.union(item.bounds)}if(b.isEmpty())throw Error('Cal geometria visible.');rememberViewport(views,view);v.center.copy(b.getCenter(new Vector3()));views.draw();return {}}
  if(cmd==='OrthoAngle'){if(!(args[0]>0&&args[0]<=180))throw Error('L’angle ha d’estar entre 0 i 180°; zero queda exclòs.');views.settings.orthoAngle=args[0];views.draw();return {}}
  if(cmd==='SnapSize'){if(!(args[0]>0))throw Error('El pas ha de ser positiu.');v.snapSpacing=args[0];v.gridKey=null;views.draw();return {}}
  if(cmd==='SnapLocked'){views.settings.snapLocked=views.settings.snapLocked===false;return {}}
  if(cmd==='SnapToMeshObject'||cmd==='SnapToSubDObject'){const id=args[0],kind=cmd==='SnapToMeshObject'?'Mesh':'SubD';if(!m.entries().some(e=>e.id===id&&e.kind===kind&&e.visible))throw Error('Tria una geometria '+kind+'.');views.meshConstraint=views.meshConstraint?.id===id?null:{id,offset:0};views.draw();return {}}
  if(cmd==='FlatShade'){v.flatShade=!v.flatShade;views.draw();return {}}
  if(cmd==='SetObjectDisplayMode'){const valid=['Wireframe','Shaded','Ghosted','XRay','Arctic','Monochrome','Rendered','Default'],mode=valid.find(k=>k.toLowerCase()===args[0].toLowerCase());if(!mode)throw Error('Mode d’objecte desconegut.');m.change(()=>{m.editable(ids);for(const id of ids)m.withObject(id,(g,a)=>a.setUserString('tracacad.display.'+v.name,mode==='Default'?'':mode))});refresh();return {}}
  if(cmd==='RenderedViewport'){views.setDisplayMode('Rendered');return {}}
  const style=/^(Technical|Artistic|Pen|Concept)(All)?View$/.exec(cmd);if(style){views.setDisplayMode(style[1],!!style[2]);return {}}
  if(cmd.startsWith('Shade')){const targets=cmd==='ShadeAllTemporary'?views.views:[v],before=targets.map(t=>[t,t.displayMode||'Wireframe']);for(const it of targets){it.shadeOnly=cmd==='ShadeSelected'?new Set(ids):null;views.setDisplayMode('Shaded',false,it)}
    const restore=()=>{for(const [it,mode] of before){it.shadeOnly=null;views.setDisplayMode(mode,false,it)}document.removeEventListener('pointerdown',restore,true);document.removeEventListener('keydown',restore,true)}
    document.addEventListener('pointerdown',restore,true);document.addEventListener('keydown',restore,true);return {}}
  if(v.lockedProjection)throw Error('Desbloca la projecció de la vista.')
  if(cmd==='ZoomDynamic')return dynamicZoom(views,v)
  if(cmd==='TurnTable'||cmd==='TurnTableOnce')return turn(views,v,cmd.endsWith('Once'))
  throw Error('Ordre de vista desconeguda.')
}
