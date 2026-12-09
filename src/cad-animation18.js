import {zipSync} from 'three/addons/libs/fflate.module.js'
import {solarFrames} from './cad-solar-frames.js'
import {readSun} from './cad-sun.js'
import {V} from './math.js'
import {curveLengthMap} from './graph-curves.js'

const key = 'tracacad.animation.v1'
const spec = (label,args=[]) => [label,'Animació de la càmera',args]
const obj = label => ({type:'object',label})
const num = label => ({type:'number',measure:'factor',label})
const text=label=>({type:'text',label})
const frames = num('Nombre de fotogrames (2–360)')
export const animationCommands = {
  SetOneDaySunAnimation:spec('Estudi solar d’un dia',[text('Data (AAAA-MM-DD)'),text('Hora inicial (HH:MM)'),text('Hora final (HH:MM)'),num('Minuts entre fotogrames')]),
  SetSeasonalSunAnimation:spec('Estudi solar estacional',[text('Data inicial (AAAA-MM-DD)'),text('Data final (AAAA-MM-DD)'),text('Hora local (HH:MM)'),num('Dies entre fotogrames')]),
  SetTurnTableAnimation:spec('Configura una volta al voltant del blanc de càmera',[frames,num('Sentit de gir (+1 antihorari o −1 horari)')]),
  SetFlythroughAnimation:spec('Mou la càmera per una corba mirant en la direcció del recorregut',[obj('Corba del recorregut'),frames]),
  SetPathAnimation:spec('Anima la càmera i el seu blanc amb corbes o punts fixos',[obj('Corba o punt de càmera'),obj('Corba o punt del blanc'),frames]),
  ViewFirstFrame:spec('Mostra el primer fotograma'),ViewLastFrame:spec('Mostra l’últim fotograma'),
  ViewNextFrame:spec('Avança un fotograma'),ViewPreviousFrame:spec('Retrocedeix un fotograma'),
  ViewFrameNumber:spec('Mostra un fotograma concret',[num('Número del fotograma (1 = primer)')]),
  PlayAnimation:spec('Previsualitza el recorregut de la càmera'),
  RecordAnimation:spec('Desa les captures de la vista com a PNG numerats en un ZIP'),
}

function samplePath(model,id,count,fly) {
  return model.withObject(id,g => {
    if (!fly && g instanceof model.r.Point) return Array.from({length:count},()=>g.location)
    if (!(g instanceof model.r.Curve)) throw Error('Selecciona una corba de recorregut o un punt fix.')
    const path=curveLengthMap(g)
    if (!(path.total>1e-8)) throw Error('La corba de l’animació no té longitud mesurable.')
    return Array.from({length:count},(_,i)=>{
      const u=path.parameter(path.total*i/(count-1)), p=g.pointAt(u)
      if (!fly) return p
      return {eye:p,target:V.add(p,V.mul(V.unit(g.tangentAt(u)),path.total/(count-1)))}
    })
  })
}

export function animationFrames(model,settings) {
  const {type,count}=settings
  if(type==='oneDay'||type==='seasonal')return solarFrames(model.r,settings)
  if (!Number.isInteger(count)||count<2||count>360) throw Error('Calen entre 2 i 360 fotogrames.')
  let result
  if (type==='turntable') {
    const {eye,target,direction}=settings
    if (![1,-1].includes(direction)) throw Error('Tria +1 o −1 com a sentit de gir.')
    const [x,y,z]=V.sub(eye,target)
    result=Array.from({length:count},(_,i)=>{
      const a=direction*2*Math.PI*i/count
      return {eye:V.add(target,[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z]),target}
    })
  } else if (type==='fly') {
    result=samplePath(model,settings.camera,count,true)
  } else if (type==='paths') {
    const camera=samplePath(model,settings.camera,count,false), targets=samplePath(model,settings.target,count,false)
    result=camera.map((eye,i)=>({eye,target:targets[i]}))
  } else throw Error('L’animació desada no es pot interpretar.')
  for (const {eye,target} of result) {
    if (![...eye,...target].every(Number.isFinite)||V.dist(eye,target)<=1e-8) throw Error('La càmera i el seu blanc coincideixen en un fotograma.')
  }
  return result
}

export function applyAnimationFrame(views,v,frame) {
  const d=V.sub(frame.eye,frame.target),distance=Math.hypot(...d),n=V.mul(d,1/distance)
  const up=Math.abs(n[2])>.999999?[0,1,0]:[0,0,1],x=V.unit(V.cross(up,n))
  v.center.fromArray(frame.target)
  v.az=Math.atan2(n[1],n[0]);v.elev=Math.asin(Math.max(-1,Math.min(1,n[2])))
  v.span=2*distance*Math.tan(v.camera.fov*Math.PI/360)
  v.cameraAxes={x,y:V.cross(n,x),n};v.fixedLook=true;v.frustumShift=null
  views.draw()
}

export async function recordFrames(frames,capture,advance) {
  const files={},padding=Math.max(4,String(frames.length).length)
  let size=0
  for (let i=0;i<frames.length;i++){
    await advance(i)
    const png=capture()
    if (!(png instanceof Uint8Array)||png.length<8||png[0]!==137||png[1]!==80||png[2]!==78||png[3]!==71) throw Error('No s’ha pogut capturar el fotograma PNG.')
    size+=png.length
    if (size>128*1024*1024) throw Error('La seqüència supera els 128 MiB. Redueix la vista o el nombre de fotogrames.')
    files['frame-'+String(i+1).padStart(padding,'0')+'.png']=png
  }
  return zipSync(files,{level:0})
}

export function executeAnimation(model,cmd,ids,args,axes,opts,name,h) {
  const ui=h.rui18?.()??{},views=ui.views
  if (!views) throw Error('Cal una vista en perspectiva.')
  views.stopAnimation18?.()
  const setting=cmd.startsWith('Set')
  let s=setting?undefined:JSON.parse(model.documentText(key)||'null')
  if (!setting&&!s) throw Error('Configura una animació abans de previsualitzar-ne els fotogrames.')
  const v=views.views.find(v=>v.name===(setting?name:s.view))
  const solar=cmd==='SetOneDaySunAnimation'||cmd==='SetSeasonalSunAnimation'||s?.type==='oneDay'||s?.type==='seasonal'
  if(!v || (solar && !v.renderer))throw Error('Cal una vista amb ombrejat per veure les ombres solars.')
  if (!solar && (!v.camera.isPerspectiveCamera||v.lockedProjection)) throw Error('Cal una vista en perspectiva amb la projecció desbloquejada.')
  if (setting) {
    if(solar){
      const single=cmd==='SetOneDaySunAnimation'
      const {north,latitude,longitude,timeZone,daylightSavingOn,daylightSavingMinutes,intensity}=readSun(model)
      const site={north,latitude,longitude,timeZone,daylightSavingOn,daylightSavingMinutes,intensity}
      s={type:single?'oneDay':'seasonal',site,startDate:args[0],interval:args[3],...(single?{startTime:args[1],endTime:args[2]}:{endDate:args[1],startTime:args[2]})}
    }else if(cmd==='SetTurnTableAnimation'){
      const {eye,origin:target}=views.viewProjection(v.name)
      s={type:'turntable',count:args[0],direction:args[1],eye,target}
    } else if(cmd==='SetFlythroughAnimation') s={type:'fly',camera:args[0],count:args[1]}
    else s={type:'paths',camera:args[0],target:args[1],count:args[2]}
    s.view=v.name
  }
  const poses=animationFrames(model,s)
  if (setting) {
    model.change(()=>model.documentText(key,JSON.stringify(s)))
    delete views.solarAnimation
    views.animationFrame18=0
    h.changed?.(ids)
    return {message:poses.length+' fotogrames preparats.'}
  }
  views.setActive(v.name)
  const show=i=>{
    views.animationFrame18=i
    if(solar){
      views.solarAnimation={document:model.doc,view:v.name,frame:poses[i]}
      views.draw()
    }else{delete views.solarAnimation;applyAnimationFrame(views,v,poses[i])}
  }
  const current=Math.min(poses.length-1,Math.max(0,views.animationFrame18||0))
  if (cmd==='ViewFrameNumber'&&(!Number.isInteger(args[0])||args[0]<1||args[0]>poses.length)) throw Error('Fotograma fora de l’interval 1–'+poses.length+'.')
  const targets={ViewFirstFrame:0,ViewLastFrame:poses.length-1,ViewNextFrame:Math.min(poses.length-1,current+1),ViewPreviousFrame:Math.max(0,current-1),ViewFrameNumber:args[0]-1}
  if(Object.hasOwn(targets,cmd)){show(targets[cmd]);return {message:'Fotograma '+(targets[cmd]+1)+' de '+poses.length+'.'}}
  if (cmd==='RecordAnimation' && solar && ui.dialog && ui.renderUI) {
    const choice=document.createElement('div')
    const d=ui.dialog('Enregistra l’estudi solar',choice)
    const button=(title,action)=>{
      const b=document.createElement('button');b.textContent=title
      b.onclick=()=>{d.close();try{action()}catch(error){h.notice?.(error.message,true)}}
      choice.append(b)
    }
    button('Vista amb ombres · ZIP',()=>record())
    button('Renderitzat amb Cycles · carpeta',()=>ui.renderUI.recordSolar(poses,v.name))
    return {}
  }
  return record()
  function record(){
    const revision=model.revision,doc=model.doc
    const controller=new AbortController(),cancel=()=>controller.abort()
    views.stopAnimation18=cancel
    const finish=()=>{cancel();if(views.stopAnimation18===cancel)delete views.stopAnimation18}
    document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()},{signal:controller.signal})
    const advance=async(i,ms)=>{
      await new Promise(ok=>setTimeout(ok,ms))
      if(controller.signal.aborted||model.doc!==doc||model.revision!==revision)throw Error('Animació interrompuda.')
      show(i)
    }
    const run=async()=>{
      if (cmd==='PlayAnimation') {
        for(let i=0;i<poses.length;i++)await advance(i,i===0?0:1000/24)
      } else {
        if (!ui.studio) throw Error('Falta el gestor de fitxers per desar la seqüència.')
        const data=await recordFrames(poses,()=>Uint8Array.from(atob(views.capturePNG()),c=>c.charCodeAt(0)),i=>advance(i,0))
        ui.studio.saveFile(data,'Fotogrames.zip','zip')
      }
    }
    run().catch(e=>h.notice?.(e.message,true)).finally(finish)
    return {}
  }
}
