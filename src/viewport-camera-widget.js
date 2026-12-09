import { Vector3 } from 'three'
import { V } from './math.js'
import { positionViewportCamera, rememberViewport } from './cad-viewport.js'

const halfway=(a,b)=>V.mul(V.add(a,b),.5)
const degrees=180/Math.PI

export function cameraWidgetGeometry(camera,target) {
  const eye=camera.position.toArray()
  const depth=new Vector3(...target).project(camera).z
  const at=(x,y,z=depth)=>new Vector3(x,y,z).unproject(camera).toArray()
  const corners=z=>[at(-1,-1,z),at(1,-1,z),at(1,1,z),at(-1,1,z)]
  const edges=points=>points.map((point,i)=>[point,points[(i+1)%points.length]])
  const frame=corners(depth)
  const near=corners(-1), far=corners(1)
  const segments=[
    ...edges(frame), [eye,target],
    ...frame.map((p,i)=>[camera.isPerspectiveCamera ? eye : near[i],p]),
  ]
  return {
    segments, clipSegments:[...edges(near),...edges(far)],
    handles:[
      {role:'eye',point:eye}, {role:'target',point:target},
      {role:'translate',point:V.add(eye,V.mul(V.sub(target,eye),.27))},
      {role:'lens',point:halfway(frame[1],frame[2])},
      {role:'roll',point:halfway(frame[2],frame[3])},
    ],
  }
}

export function drawCameraWidgets(views,view,canvas,line) {
  const grips=[]
  const screen=p=>views.screen(view,p)
  const {near,far,matrixWorldInverse}=view.camera
  const viewPoint=new Vector3()
  const depth=point=>-viewPoint.fromArray(point).applyMatrix4(matrixWorldInverse).z
  const inside=p=>Number.isFinite(p.x+p.y+p.z)&&Math.abs(p.z)<=1&&
    p.x>=0&&p.x<=view.width&&p.y>=0&&p.y<=view.height
  for(const source of views.views){
    if(source===view||!source.cameraWidget)continue
    views.camera(source)
    const widget=cameraWidgetGeometry(source.camera,source.center.toArray())
    const tint='#287f91'
    function drawEdge([a,b]){
      const startDepth=depth(a), endDepth=depth(b)
      if(Math.max(startDepth,endDepth)<near || Math.min(startDepth,endDepth)>far)return
      const clamp=(point,d)=>{
        if(d>=near&&d<=far)return point
        const t=((d<near?near:far)-startDepth)/(endDepth-startDepth)
        return V.add(a,V.mul(V.sub(b,a),t))
      }
      const p=screen(clamp(a,startDepth)),q=screen(clamp(b,endDepth))
      if(Number.isFinite(p.x+p.y+q.x+q.y))line(p,q,tint,1.3)
    }
    widget.segments.forEach(drawEdge)
    canvas.save()
    canvas.setLineDash([4,4])
    for(const segment of widget.clipSegments)if(segment.map(screen).some(inside))drawEdge(segment)
    canvas.restore()
    for(const handle of widget.handles){
      if(depth(handle.point)<near || depth(handle.point)>far)continue
      const pixel=screen(handle.point)
      if(!inside(pixel))continue
      canvas.fillStyle=source.lockedProjection?'#657076':tint
      if(handle.role==='target'){
        line({x:pixel.x-6,y:pixel.y},{x:pixel.x+6,y:pixel.y},tint,1.8)
        line({x:pixel.x,y:pixel.y-6},{x:pixel.x,y:pixel.y+6},tint,1.8)
      }else if(handle.role==='translate'){
        canvas.beginPath()
        canvas.arc(pixel.x,pixel.y,3,0,2*Math.PI)
        canvas.fill()
      }else canvas.fillRect(pixel.x-3,pixel.y-3,6,6)
      if(!source.lockedProjection)grips.push({...handle,...pixel,source})
    }
  }
  view.cameraWidgetGrips=grips
  const drag=views.drag
  if(drag?.kind==='cameraWidget'&&drag.v===view&&drag.destination){
    const p=screen(drag.destination)
    if(inside(p)){
      canvas.strokeStyle='#287f91'
      canvas.lineWidth=1.5
      canvas.strokeRect(p.x-5,p.y-5,10,10)
    }
  }
}

export function moveCameraWidget(views,grip,displacement) {
  const view=grip.source
  if(!views.views.includes(view)||!view.cameraWidget||view.lockedProjection)return
  const frame=views.viewProjection(view.name)
  const {eye,origin:target,x,y,n,distance,perspective}=frame
  let nextEye=eye, nextTarget=target, up=y, span=view.span, fov=view.camera.fov
  if(grip.role==='translate'||grip.role==='eye')nextEye=V.add(eye,displacement)
  if(grip.role==='translate'||grip.role==='target')nextTarget=V.add(target,displacement)
  if(grip.role==='lens'){
    const width=Math.max(view.span*.005,view.span*(view.width/view.height)/2+V.dot(displacement,x))
    span=2*width/(view.width/view.height)
    if(perspective){
      fov=Math.min(170,Math.max(1,2*Math.atan(span/(2*distance))*degrees))
      span=2*distance*Math.tan(fov/(2*degrees))
    }
  }else if(grip.role==='roll'){
    const azimuth=point=>{
      const offset=V.sub(point,target)
      return Math.atan2(-V.dot(offset,x),V.dot(offset,y))
    }
    const angle=azimuth(V.add(grip.point,displacement))-azimuth(grip.point)
    up=new Vector3(...y).applyAxisAngle(new Vector3(...n),angle).toArray()
  }
  if(V.dist(nextEye,nextTarget)<=1e-10)return
  rememberViewport(views,view.name)
  if(perspective){view.camera.fov=fov;view.lastFov=fov}
  positionViewportCamera(view,nextEye,nextTarget,up)
  if(grip.role==='lens')view.span=span
  views.draw()
}
