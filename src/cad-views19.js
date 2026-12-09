import {PerspectiveCamera,Vector3} from 'three'
import {owned} from './model.js'
import {V} from './math.js'
import {group,H,N,O,P,unit} from './cad-geometry19.js'
import {modelTree,closestTriangle} from './cad-spatial-query.js'
import {nearestSurface} from './cad-curve-edit.js'
import {applyAnimationFrame} from './cad-animation18.js'
import {rememberViewport} from './cad-viewport.js'
import {addSceneLight,readSceneLight} from './lighting.js'

const family=group('Llums, càmera i calibratge'),surface=H('Punt sobre una superfície o malla'),light=O('Llum del document'),spot=O('Focus del document')
export const view19={
 SetViewToSpotlight:family('Situa la càmera al focus i iguala el seu angle de con',[spot]),
 EditLightByLooking:family('Orienta un focus mirant per la seva càmera',[spot]),EditLightByLookingNew:family('Crea un focus des de la càmera de la vista'),
 EditLightByHighlight:family('Situa el reflex d’un llum al punt de superfície triat',[light,surface]),
 EditLightByHighlightLine:family('Dibuixa la direcció especular del llum per a aquesta vista',[surface,N('Longitud de la línia')]),
 OrientCameraToSrf:family('Orienta la càmera segons la normal a la superfície indicada',[surface]),
 TiltView:family('Inclina la vista al voltant de la direcció de mirada',[N('Angle en graus; positiu en sentit antihorari')]),
 Zoom1To1Calibrate:family('Calibra la mida física de la pantalla amb una regla'),
 Zoom1To1:family('Mostra una unitat del model a escala física 1:1'),
}
export const viewVariants={'editlightbylooking newspotlight':'EditLightByLookingNew','editlightbyhighlight newlight type=line':'EditLightByHighlightLine','zoom 1to1':'Zoom1To1'}
const distance=(v)=>v.camera.position.distanceTo(v.center)
function active(ui,name){const views=ui.views,v=views?.views.find(q=>q.name===name);if(!v||v.lockedProjection)throw Error('Cal una vista activa amb la projecció desbloquejada.');views.camera(v);return [views,v]}
function normalAt(m,hit){
 return owned(t=>m.withObject(hit.id,g=>{
  if(g instanceof m.r.Surface||g instanceof m.r.Brep&&g.isSurface){
   const s=g instanceof m.r.Surface?g:t(t(t(g.faces()).get(0)).duplicateSurface()),best=nearestSurface(s,hit.p)
   return {p:best.p,n:unit(s.normalAt(best.u,best.v))}
  }
  if(g instanceof m.r.Brep||g instanceof m.r.Mesh||g instanceof m.r.Extrusion){
   const f=closestTriangle(modelTree(m,hit.id),hit.p);if(!f)throw Error('La posició no té cap cara pròxima.')
   const [a,b,c]=f.triangle.p;return {p:f.p,n:unit(V.cross(V.sub(b,a),V.sub(c,a)))}
  }
  throw Error('Tria una cara de superfície, polisuperfície o malla.')
 }))
}
function look(views,v,eye,target,fov){
 if(![...eye,...target].every(Number.isFinite)||V.dist(eye,target)<1e-9)throw Error('L’ull i el blanc de la càmera han de ser diferents.')
 if(fov!==undefined){if(!Number.isFinite(fov)||fov<=0||fov>=179.99)throw Error('El con no determina una perspectiva vàlida.');if(!v.camera.isPerspectiveCamera)v.camera=new PerspectiveCamera(fov,1,.001,1e6);v.camera.fov=fov}
 if(v.camera.isPerspectiveCamera){applyAnimationFrame(views,v,{eye,target});return}
 const n=unit(V.sub(eye,target)),x=unit(V.cross(Math.abs(n[2])>.99999?[0,1,0]:[0,0,1],n));v.cameraAxes={x,y:V.cross(n,x),n};v.center.fromArray(target);v.parallelDistance=V.dist(eye,target);v.fixedLook=true;views.draw()
}
export function reflectedLightPosition(point,normal,eye,distance){
 if(!(distance>0)||!Number.isFinite(distance))throw Error('La longitud del llum ha de ser positiva.')
 const towardEye=unit(V.sub(eye,point)),n=unit(normal),direction=V.sub(V.mul(n,2*V.dot(towardEye,n)),towardEye)
 return V.add(point,V.mul(direction,distance))
}
function spotView(m,id,views,v){
 const d=readSceneLight(m,id);if(!d||d.type!=='SPOT'||d.cameraSpace)throw Error('Tria un focus actiu de coordenades món.')
 look(views,v,d.location,V.add(d.location,d.direction),d.angle*180/Math.PI)
}
function cameraState(v){return {center:v.center.toArray(),span:v.span,az:v.az,elev:v.elev,camera:v.camera,fov:v.camera.fov,axes:structuredClone(v.cameraAxes),look:v.fixedLook,shift:v.frustumShift,distance:v.parallelDistance}}
function restore(v,s){v.center.fromArray(s.center);v.span=s.span;v.az=s.az;v.elev=s.elev;v.camera=s.camera;if(s.fov!==undefined)v.camera.fov=s.fov;v.cameraAxes=s.axes;v.fixedLook=s.look;v.frustumShift=s.shift;v.parallelDistance=s.distance}
const pending=new WeakMap()
export function editSpotThroughView(m,id,views,v,changed,notify,present){
 if(pending.has(views))throw Error('Acaba o cancel·la l’orientació de focus en curs.')
 const before=cameraState(v),doc=m.doc;let open=true
 if(id)spotView(m,id,views,v);else if(!v.camera.isPerspectiveCamera)look(views,v,v.camera.position.toArray(),v.center.toArray(),36)
 const finish=ok=>{
  if(!open)return;open=false;pending.delete(views);views.camera(v)
  const pos=v.camera.position.toArray(),target=v.center.toArray(),angle=v.camera.fov;restore(v,before);views.draw()
  if(!ok)return
  if(m.doc!==doc)throw Error('El document ha canviat mentre s’orientava el focus.')
  const out=m.change(()=>{let result=id;if(!result)result=addSceneLight(m,'spot',{position:pos,target,intensity:1,color:'#ffffff',angle,width:1});m.editable([result]);m.withObject(result,g=>{g.location=pos;g.direction=V.sub(target,pos);g.spotAngleRadians=angle*Math.PI/360});return result})
  changed?.([out]);return out
 }
 pending.set(views,true)
 try{present(finish)}catch(err){finish(false);throw err}
}
function cameraController(ui,views,v,finish){
 const box=document.createElement('div');box.className='camera-light-edit';box.style.cssText='position:absolute;bottom:12px;left:10px;z-index:20;display:flex;gap:6px;align-items:center;padding:6px;background:Canvas;color:CanvasText'
 box.append(document.createTextNode('Orienta la vista per apuntar el focus.'))
 const done=ok=>{box.remove();window.removeEventListener('keydown',key,true);try{finish(ok)}catch(e){ui.notice(e.message,true)}}
 const key=e=>{if(e.key==='Escape'||e.key==='Enter'){e.stopImmediatePropagation();e.preventDefault();done(e.key==='Enter')}}
 for(const [label,yes] of [['Aplica',true],['Cancel·la',false]]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>done(yes);box.append(b)}
 v.el.append(box);window.addEventListener('keydown',key,true)
}
const mmPerUnit={Angstroms:1e-7,Nanometers:1e-6,Microns:.001,Millimeters:1,Centimeters:10,Decimeters:100,Meters:1000,Dekameters:10000,Hectometers:100000,Kilometers:1e6,Microinches:.0000254,Mils:.0254,Inches:25.4,Feet:304.8,Yards:914.4,Miles:1609344,PrinterPoints:25.4/72,PrinterPicas:25.4/6}
const calibrations=new WeakMap()
export function setScreenCalibration(views,measuredMM,pixels){if(!Number.isFinite(measuredMM)||!Number.isFinite(pixels)||!(pixels>0&&measuredMM>0))throw Error('Mesura la ratlla en mil·límetres.');const ratio=measuredMM/pixels;calibrations.set(views,ratio);try{localStorage.setItem('tracacad.screen-mm-per-css-pixel',String(ratio))}catch{}return ratio}
export function calibratedSpan(m,views,v){let ratio=calibrations.get(views);try{ratio||=Number(localStorage.getItem('tracacad.screen-mm-per-css-pixel'))}catch{}const name=Object.keys(m.r.UnitSystem).find(k=>m.r.UnitSystem[k]?.value===m.settings.modelUnitSystem.value),factor=mmPerUnit[name];if(!(factor&&ratio>0&&v.height>0))throw Error('Cal calibrar la pantalla i establir les unitats del model.');return v.height*ratio/factor}
export function executeViews19(m,cmd,ids,args,ax,opts,name,h){
 const ui=h.rui18?.()||{},[views,v]=active(ui,name),eye=v.camera.position.toArray()
 if(cmd==='SetViewToSpotlight'){rememberViewport(views,name);spotView(m,args[0],views,v);return {}}
 if(cmd.startsWith('EditLightByLooking')){editSpotThroughView(m,cmd.endsWith('New')?null:args[0],views,v,ui.changed,ui.notice,done=>cameraController(ui,views,v,done));return {}}
 if(cmd.startsWith('EditLightByHighlight')){
  const line=cmd.endsWith('Line'),hit=args[line?0:1],{p,n}=normalAt(m,hit),id=args[0]
  if(line){const pos=reflectedLightPosition(p,n,eye,args[1]);return {ids:m.change(()=>[m.make('Line',[p,pos])])}}
  m.editable([id]);const data=readSceneLight(m,id);if(!data||data.cameraSpace)throw Error('Tria un llum actiu de coordenades món.')
  const dist=V.dist(data.location,p),next=reflectedLightPosition(p,n,eye,Math.max(dist,m.settings.modelAbsoluteTolerance))
  m.change(()=>m.withObject(id,g=>{g.location=next;if(!g.isPointLight)g.direction=V.mul(unit(V.sub(p,next)),Math.max(Math.hypot(...g.direction),1e-8))}));return {ids:[id]}
 }
 if(cmd==='OrientCameraToSrf'){const {p,n}=normalAt(m,args[0]),d=distance(v),side=V.dot(n,V.sub(eye,p))<0?-1:1;rememberViewport(views,name);look(views,v,V.add(p,V.mul(n,d*side)),p);return {}}
 if(cmd==='TiltView'){
  const z=unit(V.sub(eye,v.center.toArray())),theta=args[0]*Math.PI/180,y=new Vector3(0,1,0).applyQuaternion(v.camera.quaternion).toArray(),tilt=V.add(V.mul(y,Math.cos(theta)),V.mul(V.cross(z,y),Math.sin(theta)))
  rememberViewport(views,name);v.cameraAxes={x:unit(V.cross(tilt,z)),y:tilt,n:z};v.fixedLook=true;views.draw();return {}
 }
 if(cmd==='Zoom1To1'){rememberViewport(views,name);v.span=calibratedSpan(m,views,v);views.draw();return {}}
 if(cmd==='Zoom1To1Calibrate'){
  const box=document.createElement('form'),bar=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input'),b=document.createElement('button')
  bar.style.cssText='width:200px;height:8px;border:1px solid currentColor;border-top:0;box-sizing:border-box;margin:12px 0';label.textContent='Mesura la ratlla de punta a punta (mm) ';input.type='number';input.min='.001';input.step='any';label.append(input);b.textContent='Calibra';box.append(bar,label,b);const modal=ui.dialog('Calibratge físic de pantalla',box)
  box.onsubmit=e=>{e.preventDefault();try{setScreenCalibration(views,Number(input.value),bar.getBoundingClientRect().width);modal.close()}catch(err){ui.notice(err.message,true)}};return {}
 }
}
