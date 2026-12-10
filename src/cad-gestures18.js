import {V} from './math.js'
import {owned} from './model.js'
import {sampleCurve} from './display.js'
import {surfaceHit} from './sculpt-viewport.js'
import {interpolation} from './cad-curve-edit.js'
const spec=(label,args=[])=>[label,'Ratolí i construcció',args]
const point=label=>({type:'point',label}),obj=label=>({type:'object',label})
export const gesture18={
 Lasso:spec('Selecciona els objectes dins d’un llaç dibuixat'),SelBrush:spec('Pinta la selecció d’objectes amb un pinzell'),
 Sketch:spec('Dibuixa a mà alçada al pla'),SketchOnMesh:spec('Dibuixa a mà alçada sobre la malla',[obj('Malla de suport')]),
 SketchOnSurface:spec('Dibuixa sobre una superfície',[obj('Superfície de suport')]),
 AutoPlaneEnabled:spec('Alterna el pla de construcció automàtic'),AutoPlaneSticky:spec('Mantén el pla de la cara fins a triar-ne una altra'),
 GumballWorld:spec('Alinea el manipulador amb el món'),GumballCPlane:spec('Alinea el manipulador amb el pla de construcció'),GumballObject:spec('Alinea el manipulador amb l’objecte'),
 GumballRelocate:spec('Canvia el punt base i els eixos del manipulador',[point('Origen'),point('Punt de l’eix X'),point('Punt del pla XY')]),
 GumballAutoReset:spec('Alterna la recuperació automàtica de la posició inicial del manipulador'),
}
export const gestureVariants={
 'sketch onsurface=yes':'SketchOnSurface','sketch onmesh=yes':'SketchOnMesh','autoaligncplane enabled enter':'AutoPlaneEnabled','autoaligncplane sticky enter':'AutoPlaneSticky',
 'gumballalignment world':'GumballWorld','gumballalignment object':'GumballObject','gumballalignment cplane':'GumballCPlane',
}
const dist=(p,a,b)=>{const x=b[0]-a[0],y=b[1]-a[1],f=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));return Math.hypot(p[0]-a[0]-f*x,p[1]-a[1]-f*y)}
const inside=(p,loop)=>{let yes=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++){const a=loop[i],b=loop[j];if(dist(p,a,b)<1e-8)return true;if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
function intersection(a,b,c,d){return (cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)||Math.min(dist(a,c,d),dist(b,c,d),dist(c,a,b),dist(d,a,b))<1e-8}
export function gestureSelection(views,v,stroke,brush=false,crossing=false,radius=12){
 if(stroke.length<(brush?1:3))return []
 const out=[],project=p=>{const q=views.screen(v,p);return [q.x,q.y,q.z]}
 const hitPoint=q=>brush?stroke.some((p,i)=>dist(q,stroke[Math.max(0,i-1)],p)<=radius):inside(q,stroke)
 for(const [id,it] of views.items){
  if(it.info.locked||v.hiddenObjects?.has(id)||(views.canPick&&!views.canPick(it.info)))continue
  const polys=[...it.data.paths.map(path=>path.map(project)),...it.data.points.map(p=>[project(p)])]
  for(const mesh of it.data.meshes){const xy=Array.from({length:mesh.position.length/3},(_,i)=>project(Array.from(mesh.position.slice(i*3,i*3+3))));for(let i=0;i<mesh.index.length;i+=3){const q=Array.from(mesh.index.slice(i,i+3),j=>xy[j]);polys.push([...q,q[0]])}}
  const visible=polys.filter(path=>path.some(p=>p[2]>=-1&&p[2]<=1));if(!visible.length)continue
  const allInside=visible.every(path=>path.every(hitPoint))
  const intersects=()=>visible.some(path=>{
   if(path.some(hitPoint))return true
   for(let i=1;i<path.length;i++)for(let j=brush?1:0;j<stroke.length;j++){
    const a=path[i-1],b=path[i],c=stroke[(j-1+stroke.length)%stroke.length],d=stroke[j]
    if(intersection(a,b,c,d)||brush&&Math.min(dist(c,a,b),dist(d,a,b),dist(a,c,d),dist(b,c,d))<=radius)return true
   }
   return path.length>3&&dist(path[0],path.at(-1),path.at(-1))<1e-8&&stroke.some(q=>inside(q,path))
  })
  if(brush||crossing?intersects():allInside)out.push(id)
 }
 return out
}
export function gumballAxes(views,v){
 if(views.gumball18?.axes)return views.gumball18.axes
 if(views.settings.gumballAlignment==='CPlane')return [v.axes.x,v.axes.y,v.axes.n]
 if(views.settings.gumballAlignment==='Object'&&views.model&&views.selection.size===1){
  const id=[...views.selection][0];return views.model.withObject(id,(g,a,t)=>{
   if(g.plane?.xAxis)return [g.plane.xAxis,g.plane.yAxis,g.plane.zAxis]
   let x,n
   if(g instanceof views.model.r.Curve){x=g.tangentAt(g.domain[0]);n=Math.abs(x[2])<.99?[0,0,1]:[0,1,0]}
   else if(g instanceof views.model.r.Surface){const [a,b]=g.domain(0),v=g.domain(1)[0];x=V.sub(g.pointAt(a+(b-a)*1e-4,v),g.pointAt(a,v));n=g.normalAt(a,v)}
   if(!x||!n)return [[1,0,0],[0,1,0],[0,0,1]]
   x=V.unit(x);const y=V.unit(V.cross(n,x));return [x,y,V.cross(x,y)]
  })
 }
 return [[1,0,0],[0,1,0],[0,0,1]]
}
export function executeGesture(m,cmd,ids,args,ax,opts,name,h){
 const ui=h.rui18?.()??{},views=ui.views,v=views?.views.find(v=>v.name===name)
 if(!v)throw Error('Cal una vista activa.')
 if(cmd==='AutoPlaneEnabled'||cmd==='AutoPlaneSticky'){
  const prop=cmd==='AutoPlaneEnabled'?'autoPlane':'autoPlaneSticky'
  views.settings[prop]=!views.settings[prop]
  if(ui.workspace?.snapChanged)ui.workspace.snapChanged()
  else{
   if(prop==='autoPlane'&&!views.settings.autoPlane)views.restoreAutoPlanes()
   views.draw()
  }
  return {}
 }
 if(cmd.startsWith('Gumball')){
  if(cmd==='GumballRelocate'){const [a,b,c]=args,x=V.unit(V.sub(b,a)),z=V.cross(x,V.sub(c,a));if(Math.hypot(...z)<1e-8)throw Error('Els tres punts del manipulador han de definir un pla.');const n=V.unit(z);views.gumball18={origin:a,axes:[x,V.cross(n,x),n]}}
  else if(cmd==='GumballAutoReset')views.settings.gumballReset=!views.settings.gumballReset
  else{views.gumball18=null;views.settings.gumballAlignment=cmd.slice(7)}
  views.draw();return {}
 }
 const draw=cmd.startsWith('Sketch'),target=args[0],required=cmd==='SketchOnMesh'?['Mesh']:['Surface','Brep','Extrusion']
 if(target&&!m.entries().some(e=>e.id===target&&e.visible&&!e.locked&&required.includes(e.kind)))throw Error('Tria el tipus de suport indicat.')
 views.stopRuiGesture?.()
 const cancel=new AbortController(),listeners={capture:true,signal:cancel.signal}
 const cv=document.createElement('canvas');cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none';cv.width=v.width;cv.height=v.height;v.el.append(cv)
 const ctx=cv.getContext('2d'),stroke=[],samples=[];let pointer=null,radius=12,escaped=false
 const close=()=>{escaped=true;cancel.abort();cv.remove();if(pointer!==null&&v.el.hasPointerCapture(pointer))v.el.releasePointerCapture(pointer);delete views.stopRuiGesture}
 views.stopRuiGesture=close;document.addEventListener('keydown',e=>{if(e.key==='Escape')close()},{signal:cancel.signal})
 const xy=e=>{const box=v.el.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top]}
 const sample=e=>{
  const q=xy(e);if(stroke.length&&dist(q,stroke.at(-1),stroke.at(-1))<2)return
  if(draw){const pos={x:q[0],y:q[1]},pt=target?surfaceHit(views,v,pos,id=>id===target)?.point:views.world(v,pos,false).toArray()
    if(!pt){if(samples.length)samples.push(null);return}if(samples.at(-1)&&V.dist(samples.at(-1),pt)<m.settings.modelAbsoluteTolerance*.1)return;samples.push(pt)}
  stroke.push(q);ctx.clearRect(0,0,cv.width,cv.height);ctx.strokeStyle='#398572';ctx.lineWidth=cmd==='SelBrush'?2*radius:2;ctx.globalAlpha=cmd==='SelBrush'?.3:1;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();stroke.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.stroke()
 }
 const on=(key,fn)=>v.el.addEventListener(key,e=>{e.preventDefault();e.stopImmediatePropagation();fn(e)},listeners)
 on('wheel',e=>{if(cmd==='SelBrush')radius=Math.max(2,Math.min(64,radius+(e.deltaY<0?2:-2)))})
 on('pointerdown',e=>{if(e.button!==0)return;pointer=e.pointerId;v.el.setPointerCapture(pointer);sample(e)})
 on('pointermove',e=>{if(e.pointerId===pointer)sample(e)})
 on('pointercancel',close)
 on('pointerup',e=>{if(e.pointerId!==pointer||escaped)return;sample(e);close()
  try{if(!draw){const picked=gestureSelection(views,v,stroke,cmd==='SelBrush',e.altKey||e.shiftKey,radius);h.select([...new Set([...ids,...picked])]);return}
   const parts=[[]];for(const q of samples){if(!q){if(parts.at(-1).length)parts.push([])}else if(!parts.at(-1).length||V.dist(q,parts.at(-1).at(-1))>1e-9)parts.at(-1).push(q)}
   const curves=parts.filter(a=>a.length>=2);if(!curves.length)throw Error('El traç no conté dos punts sobre el suport.')
   h.changed(m.change(()=>curves.map(points=>owned(t=>{const g=target||points.length===2?t(new m.r.PolylineCurve(points)):interpolation(m.r,points,{degree:'3',knots:'chord'},t);return m.checkId(m.objects.addCurve(g,t(m.attr('Esbós'))))}))))
  }catch(err){ui.notice(err.message,true)}
 });ui.notice(draw?'Arrossega per dibuixar. Esc cancel·la.':cmd==='SelBrush'?'Pinta la selecció. La roda ajusta el radi.':'Dibuixa el llaç. Maj també inclou els objectes que el travessen.')
 return {}
}
