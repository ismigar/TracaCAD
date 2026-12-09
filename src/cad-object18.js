import {changeDrawOrder,isDrawOrderCommand} from './cad-draw-order.js'
import {toNewKernel} from './cad-kernel-bridge.js'
import {owned} from './model.js'
import {undoSelected} from './cad-undo-selected.js'
import {chooseHidden} from './cad-pages18.js'
import {geometryFor} from './display.js'
import {V} from './math.js'
import {detachHistoryResults,regenerateSurfaceHistory} from './surface-history.js'
import {hiddenInView,readViewVisibility,writeViewVisibility} from './cad-view-visibility.js'
export {hiddenInView}
const spec=(label,args=[],n=0)=>[label,'Objectes i document',args,n]
const txt=label=>({type:'text',label}), obj=label=>({type:'object',label}), num=label=>({type:'number',measure:'factor',label})
const nil='00000000-0000-0000-0000-000000000000'
export const object18={
  BringForward:spec('Avança un nivell en l’ordre de dibuix',[],1),BringToFront:spec('Porta al davant',[],1),
  SendBackward:spec('Retrocedeix un nivell en l’ordre de dibuix',[],1),SendToBack:spec('Envia al darrere',[],1),
  ClearDrawOrder:spec('Restableix l’ordre de dibuix',[],1),
  Isolate:spec('Mostra només la selecció',[],1),Unisolate:spec('Restaura els objectes aïllats'),
  IsolateLock:spec('Bloca els objectes fora de la selecció',[],1),UnisolateLock:spec('Restaura el blocatge anterior'),
  HideInViewports:spec('Amaga objectes a les vistes indicades',[],1),IsolateInViewports:spec('Aïlla la selecció a les vistes indicades',[],1),
  UnisolateInViewports:spec('Restaura els objectes aïllats en una vista'),ShowInViewports:spec('Mostra els objectes ocults en una vista'),ShowSelectedInViewport:spec('Tria objectes per mostrar a la vista'),
  ShowSelected:spec('Tria objectes ocults per mostrar'),UnlockSelected:spec('Tria objectes blocats per desbloquejar'),
  DupLayer:spec('Duplica una capa',[txt('Capa que vols duplicar'),txt('Nom de la nova capa')]),
  OneLayerOn:spec('Mostra només la capa de l’objecte',[obj('Objecte de la capa que vols deixar visible')]),OneLayerOff:spec('Amaga la capa de l’objecte',[obj('Objecte de la capa que vols amagar')]),
  SelectionLinetype:spec('Selecciona objectes pel tipus de línia',[txt('Nom del tipus de línia')]),
  MatchProperties:spec('Iguala els atributs dels objectes a un objecte de referència',[obj('Objecte de referència')],1),
  Hyperlink:spec('Assigna un enllaç als objectes',[txt('URL')],1),
  ObjectList:spec('Llista la geometria i els atributs de la selecció',[],1),
  Domain:spec('Mostra el domini d’una corba o superfície',[],1),
  Dir:spec('Examina o inverteix la direcció de les corbes',[],1),
  MatchCrvDir:spec('Iguala el sentit de les corbes al de referència',[obj('Corba de referència')],1),
  FindText:spec('Cerca text del document',[txt('Text que cal cercar')]),
  SelChainPosition:spec('Selecciona una cadena amb continuïtat de posició', [obj('Corba inicial')]),
  SelChainTangency:spec('Selecciona una cadena tangent',[obj('Corba inicial')]),
  SelChainCurvature:spec('Selecciona una cadena de curvatura contínua',[obj('Corba inicial')]),
  SelSelfIntersectingCrv:spec('Selecciona corbes que s’autointersequen'),
  SelDimTextOverride:spec('Selecciona cotes amb text substituït'),
  SelAnnotationStyle:spec('Selecciona anotacions per estil',[txt('Nom de l’estil')]),
  UndoSelected:spec('Desfés canvis de la selecció',[],1),
  UndoSelectedCount:spec('Desfés un nombre de canvis de la selecció',[num('Nombre d’operacions')],1),
  UndoMultiple:spec('Desfés diverses operacions',[num('Nombre d’operacions')]),RedoMultiple:spec('Refés diverses operacions',[num('Nombre d’operacions')]),
  ClearUndo:spec('Buida l’historial de desfer i refer'),
  HistoryLockOn:spec('Bloca l’edició directa dels resultats amb historial'),HistoryLockOff:spec('Permet editar resultats amb historial'),
  HistoryUpdate:spec('Recalcula els resultats amb historial seleccionats',[],1),HistoryUpdateAll:spec('Recalcula tots els resultats amb historial'),
  HistoryPurge:spec('Elimina l’historial dels resultats seleccionats',[],1),
  CheckNewObjects:spec('Alterna la verificació dels objectes nous'),Audit:spec('Audita la geometria del document'),
}
export const objectVariants={
  selchain:'SelChainPosition',
  'selchain chaincontinuity=position autochain=yes':'SelChainPosition','selchain chaincontinuity=tangency autochain=yes':'SelChainTangency','selchain chaincontinuity=curvature autochain=yes':'SelChainCurvature',
  'history lock=yes enter':'HistoryLockOn','history lock=no enter':'HistoryLockOff','historyupdate all':'HistoryUpdateAll',list:'ObjectList',sellinetype:'SelectionLinetype',
}
export const objectQueries=new Set(['ShowSelected','UnlockSelected','ShowSelectedInViewport','HideInViewports','IsolateInViewports','UnisolateInViewports','ShowInViewports','Dir','SelectionLinetype','ObjectList','Domain','SelDimTextOverride','SelAnnotationStyle','FindText','SelChainPosition','SelChainTangency','SelChainCurvature','SelSelfIntersectingCrv','UndoSelected','UndoSelectedCount','UndoMultiple','RedoMultiple','ClearUndo','Audit'])
const iso='tracacad.isolated.v1',history='tracacad.surface-history.v1'
const stored=(m,k,initial)=>JSON.parse(m.documentText(k)||JSON.stringify(initial))
function viewChoices(ui,run){
  const views=ui?.views
  if(!views)throw Error('Cal una vista activa.')
  if(!ui.dialog)return run([views.active])
  const form=document.createElement('form'),list=document.createElement('div')
  for(const v of views.views){const l=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.value=v.name;box.checked=v.name===views.active;l.append(box,document.createTextNode(v.title.textContent));list.append(l)}
  const b=document.createElement('button');b.textContent='Aplica';form.append(list,b);const d=ui.dialog('Vistes de destinació',form)
  form.onsubmit=e=>{e.preventDefault();const names=Array.from(list.querySelectorAll(':checked'),el=>el.value);if(names.length){d.close();run(names)}};return {}
}
function changeViews(m,cmd,ids,names){
  m.change(()=>{
    const state=readViewVisibility(m)
    for(const name of names){
      const v=state[name]??={hidden:[],isolation:[]}
      if(cmd==='HideInViewports')v.hidden=[...new Set([...v.hidden,...ids])]
      if(cmd==='ShowInViewports'){delete state[name];continue}
      if(cmd==='ShowSelectedInViewport'){
        v.hidden=v.hidden.filter(id=>!ids.includes(id));v.isolation=v.isolation.map(list=>list.filter(id=>!ids.includes(id)))
        if(v.layerIds?.length)v.shown=[...new Set([...(v.shown??[]),...ids])]
      }
      if(cmd==='IsolateInViewports'){const saved=hiddenInView(m,name);v.isolation.push(m.entries().filter(e=>e.visible&&!saved.has(e.id)&&!ids.includes(e.id)).map(e=>e.id))}
      if(cmd==='UnisolateInViewports')v.isolation.pop()
    }
    writeViewVisibility(m,state)
  })
}
const unite=(a,b)=>[...new Set([...a,...b])]
function chain(m,start,mode){
  const closed=m.withObject(start,g=>g instanceof m.r.Curve&&g.isClosed);if(closed)return [start]
  const data=new Map()
  for(const e of m.entries().filter(e=>e.visible&&!e.locked&&e.kind==='Curve'))m.withObject(e.id,g=>{
    if(g.isClosed)return
    const [u,v]=g.domain
    data.set(e.id,[{p:g.pointAtStart,t:g.tangentAt(u),c:g.curvatureAt(u)},{p:g.pointAtEnd,t:g.tangentAt(v),c:g.curvatureAt(v)}])
  })
  if(!data.has(start))throw Error('La cadena ha de començar en una corba oberta.')
  const tol=m.settings.modelAbsoluteTolerance,angle=m.settings.modelAngleToleranceRadians||Math.PI/180
  const visited=new Set([start]),queue=[...data.get(start)]
  for(let i=0;i<queue.length;i++)for(const [id,ends] of data){
    if(visited.has(id))continue
    const port=ends.findIndex(b=>{const a=queue[i];return V.dist(a.p,b.p)<=tol&&(mode==='Position'||Math.abs(V.dot(a.t,b.t))>=Math.cos(angle))&&(mode!=='Curvature'||V.dist(a.c,b.c)<=Math.max(1e-8,Math.max(Math.hypot(...a.c),Math.hypot(...b.c))*Math.sin(angle)))})
    if(port>=0){visited.add(id);queue.push(ends[1-port])}
  }
  return [...visited]
}
function polylineCross(points,tolerance){
  for(let i=1;i<points.length;i++)for(let j=i+2;j<points.length;j++){
    if(i===1&&j===points.length-1&&V.dist(points[0],points.at(-1))<=tolerance)continue
    const a=points[i-1],b=points[j-1],d=V.sub(points[i],a),e=V.sub(points[j],b),r=V.sub(a,b)
    const aa=V.dot(d,d),bb=V.dot(d,e),cc=V.dot(e,e),dd=V.dot(d,r),ee=V.dot(e,r),den=aa*cc-bb*bb
    if(!aa||!cc)continue
    if(den<=1e-14*aa*cc){
      if(Math.hypot(...V.cross(r,d))/Math.sqrt(aa)>tolerance)continue
      const ts=[-dd/aa,(-dd+bb)/aa].sort((a,b)=>a-b);if(Math.min(1,ts[1])>=Math.max(0,ts[0]))return true
    }else{
      const s=(bb*ee-cc*dd)/den,t=(aa*ee-bb*dd)/den
      if(s>=0&&s<=1&&t>=0&&t<=1&&V.dist(V.add(a,V.mul(d,s)),V.add(b,V.mul(e,t)))<=tolerance)return true
    }
  }
  return false
}
export function executeObject18(m,cmd,ids,args,axes,opts,view,h){
  const ui=h.rui18?.()??{}, all=m.entries()
  if(cmd==='UndoSelected'||cmd==='UndoSelectedCount')return undoSelected(m,ids,ui,h,args[0],opts.undoHistory)
  if(['UndoMultiple','RedoMultiple','ClearUndo'].includes(cmd)){
    if(cmd==='ClearUndo'){m.undoStack=[];m.redoStack=[];return {message:'Historial de desfer i refer buidat.'}}
    const n=args[0],redo=cmd==='RedoMultiple',stack=redo?m.redoStack:m.undoStack
    if(!Number.isInteger(n)||n<1||n>stack.length)throw Error('Cal indicar entre 1 i '+stack.length+' operacions.')
    for(let i=0;i<n;i++)m.undo(redo);h.changed([]);return {}
  }
  if(cmd==='Audit'){const bad=all.flatMap(e=>m.withObject(e.id,g=>g.isValid?[]:[e.name+' · '+e.id]));return {message:all.length+' objectes examinats. '+(bad.length?'Geometria invàlida: '+bad.join(', '):'Geometria vàlida.')}}
  if(cmd==='CheckNewObjects'){const on=m.documentText('tracacad.validate-new')!=='1';m.documentText('tracacad.validate-new',on?'1':'0');return {ids,message:'Verificació de geometria nova '+(on?'activada.':'desactivada.')}}
  if(cmd.startsWith('History')){
    if(cmd.startsWith('HistoryLock')){m.documentText('tracacad.history-lock',cmd.endsWith('On')?'1':'0');return ids}
    const records=stored(m,history,[]);if(cmd==='HistoryPurge'){const left=detachHistoryResults(records,ids);m.documentText(history,JSON.stringify(left));if(m.historyState)m.historyState.entries=left;return ids}
    return regenerateSurfaceHistory(m,cmd==='HistoryUpdateAll'?null:ids)
  }
  if(cmd.includes('InViewport')){if(cmd==='ShowSelectedInViewport')return chooseHidden(m,ui,[...hiddenInView(m,view)],chosen=>changeViews(m,cmd,chosen,[view]))
    return viewChoices(ui,names=>{changeViews(m,cmd,ids,names);h.changed(ids);return {}})}
  if(cmd==='ShowSelected'||cmd==='UnlockSelected'){
    const hidden=cmd==='ShowSelected',candidates=all.filter(e=>m.withObject(e.id,(g,a)=>hidden?(!a.visible||a.mode.value===m.r.ObjectMode.Hidden.value):a.mode.value===m.r.ObjectMode.Locked.value)).map(e=>e.id)
    return chooseHidden(m,ui,candidates,chosen=>m.change(()=>chosen.forEach(id=>m.withObject(id,(g,a)=>{if(hidden)a.visible=true;a.mode=m.r.ObjectMode.Normal}))))
  }
  if(['Isolate','Unisolate','IsolateLock','UnisolateLock'].includes(cmd)){
    const mode=cmd.endsWith('Lock')?'lock':'hide',state=stored(m,iso,{lock:[],hide:[]})
    if(cmd.startsWith('Un')){const group=state[mode].pop();if(!group)throw Error('No hi ha cap aïllament per restaurar.');for(const [id,visible,value] of group){if(all.some(o=>o.id===id))m.withObject(id,(g,a)=>{a.visible=visible;a.mode=m.r.ObjectMode.values[value]})}}
    else{const group=[];for(const e of all.filter(e=>e.visible&&!e.locked&&!ids.includes(e.id)))m.withObject(e.id,(g,a)=>{group.push([e.id,a.visible,a.mode.value]);if(mode==='hide')a.visible=false;else a.mode=m.r.ObjectMode.Locked});state[mode].push(group)}
    m.documentText(iso,JSON.stringify(state));return ids
  }
  if(isDrawOrderCommand(cmd)) return changeDrawOrder(m,cmd,ids)
  if(['DupLayer','OneLayerOn','OneLayerOff'].includes(cmd)){const found=cmd==='DupLayer'?m.layerList().find(l=>l.name===args[0]||String(l.index)===args[0]):m.layerList().find(l=>l.index===all.find(e=>e.id===args[0])?.layer);if(!found)throw Error('Capa desconeguda.')
    if(cmd==='DupLayer')return owned(t=>{const src=t(m.layers.findIndex(found.index)),clone=t(m.r.CommonObject.decode(src.encode()));if(!args[1].trim()||m.layerList().some(l=>l.name===args[1]&&l.parent===found.parent))throw Error('El nom de la capa ja existeix.');clone.name=args[1];clone.id=crypto.randomUUID();if(m.layers.add(clone)<0)throw Error('No s’ha pogut duplicar la capa.');return ids})
    if(cmd==='OneLayerOn'){const keep=new Set([found.id]);let parent=found.parent;while(parent&&parent!==nil&&!keep.has(parent)){keep.add(parent);parent=m.layerList().find(l=>l.id===parent)?.parent}m.activeLayer=found.index;for(const l of m.layerList())m.editLayer(l.index,{visible:keep.has(l.id)});return ids}
    if(cmd==='OneLayerOff'&&found.index===m.activeLayer)throw Error('Canvia abans la capa activa.');m.editLayer(found.index,{visible:cmd==='OneLayerOn'});return ids}
  if(cmd==='ObjectList'||cmd==='Domain')return {message:ids.map(id=>m.withObject(id,(g,a)=>{if(cmd==='Domain'){if(g instanceof m.r.Curve)return a.name+' t=['+g.domain+']';if(g instanceof m.r.Surface)return a.name+' u=['+g.domain(0)+'] v=['+g.domain(1)+']';throw Error('Selecciona corbes o superfícies.')}const b=g.getBoundingBox();return [a.name,id,m.types.get(g.objectType.value),'capa '+a.layerIndex,'mín '+b.min,'màx '+b.max].join(' · ')})).join('\n')}
  if(cmd.startsWith('SelChain'))return {ids:unite(ids,chain(m,args[0],cmd.slice(8)))}
  if(cmd==='Dir'){const message=ids.map(id=>m.withObject(id,g=>{if(!(g instanceof m.r.Curve))throw Error('La inspecció de direcció admet corbes.');return id.slice(0,8)+' · '+g.pointAtStart.join(',')+' → '+g.pointAtEnd.join(',')+' · tangent '+g.tangentAt(g.domain[0]).map(n=>n.toFixed(3)).join(',')})).join('\n')
    if(ui.dialog){const f=document.createElement('div'),p=document.createElement('pre'),b=document.createElement('button');p.textContent=message;b.textContent='Inverteix el sentit';f.append(p,b);const d=ui.dialog('Direcció de corba',f);b.onclick=()=>{m.change(()=>{m.editable(ids);ids.forEach(id=>m.withObject(id,g=>{if(!g.reverse())throw Error('La corba no es pot invertir.')}))});h.changed(ids);d.close()}}return {message}}
  if(cmd==='FindText'||cmd==='SelectionLinetype'||cmd.startsWith('Sel')){
    const chosen=all.filter(e=>e.visible&&!e.locked&&m.withObject(e.id,(g,a,t)=>{
      if(cmd==='FindText')return String(g.plainText??g.text??'').toLocaleLowerCase().includes(args[0].toLocaleLowerCase())&&args[0].length>0
      if(cmd==='SelectionLinetype'){const table=m.doc.linetypes();try{const lt=t(table.fromAttributes(a));return (lt?.name||'Continuous').toLowerCase()===args[0].toLowerCase()}finally{m.doc.delete.call(table)}}
      if(cmd==='SelDimTextOverride'){if(!(g instanceof m.r.Dimension)||!m.subdKernel)return false;const n=toNewKernel(m,g,t);return n.plainUserText!=='<>'&&n.plainUserText!==''}
      if(cmd==='SelAnnotationStyle'){if(!g.dimensionStyleId)return false;const tb=m.doc.dimstyles();try{return t(tb.findId(g.dimensionStyleId))?.name===args[0]}finally{m.doc.delete.call(tb)}}
      if(cmd==='SelSelfIntersectingCrv'){if(!(g instanceof m.r.Curve))return false;if(!g.isPolyline()&&!g.isArc()&&!g.isCircle())throw Error('La prova d’autointersecció exigeix corbes poligonals o arcs simples.');return g.isPolyline()&&polylineCross(geometryFor(m,e.id).paths[0],m.settings.modelAbsoluteTolerance)}
      return false
    })).map(e=>e.id);return {ids:unite(ids,chosen)}
  }
  m.editable(ids)
  if(cmd==='MatchCrvDir'){m.withObject(args[0],ref=>{if(!(ref instanceof m.r.Curve)||ref.isClosed)throw Error('Cal una corba oberta de referència.');for(const id of ids)m.withObject(id,g=>{if(!(g instanceof m.r.Curve)||g.isClosed)throw Error('Calen corbes obertes.');const same=V.dist(g.pointAtStart,ref.pointAtStart)+V.dist(g.pointAtEnd,ref.pointAtEnd),opp=V.dist(g.pointAtStart,ref.pointAtEnd)+V.dist(g.pointAtEnd,ref.pointAtStart);if(opp<same&&!g.reverse())throw Error('No s’ha pogut invertir la corba.')})});return ids}
  if(cmd==='Hyperlink'){for(const id of ids)m.withObject(id,(g,a)=>{a.url=args[0]});return ids}
  if(cmd==='MatchProperties'){m.withObject(args[0],(ref,attr)=>{for(const id of ids)m.withObject(id,(g,a)=>{for(const k of ['layerIndex','colorSource','objectColor','plotColorSource','plotColor','plotWeightSource','plotWeight','materialSource','materialIndex','linetypeSource','wireDensity','castsShadows','receivesShadows'])a[k]=attr[k]})});return ids}
  throw Error('Ordre d’objectes desconeguda.')
}
