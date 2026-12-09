import {owned} from './model.js'

const parameters=['enabled','perspectiveOnly','liveFrameOn','actionFrameOn','titleFrameOn','fieldGridOn',
  'actionFrameXScale','actionFrameYScale','titleFrameXScale','titleFrameYScale']

export function readSafeFrame(model) {
  return owned(t=>{
    const render=t(model.settings.renderSettings()),frame=t(render.safeFrame)
    return Object.fromEntries(parameters.map(key=>[key,frame[key]]))
  })
}
export function toggleSafeFrame(model) {
  return model.change(()=>owned(t=>{
    const render=t(model.settings.renderSettings()),frame=t(render.safeFrame)
    frame.enabled=!frame.enabled
    return frame.enabled
  }))
}

// Cycles and the editor camera fit the vertical field of view. Both use the
// same normalized frustum offset, including when the output is wider than the viewport.
export function frameRectangles(frame, width, height, aspect, shiftX=0) {
  if(!frame?.enabled || !(width>0 && height>0 && aspect>0 && Number.isFinite(aspect)))return null
  const w=height*aspect,left=(width-w)*(1-shiftX)/2
  const rect=(sx,sy)=>[left+w*(1-sx)/2,height*(1-sy)/2,w*sx,height*sy]
  return {live:rect(1,1),action:rect(frame.actionFrameXScale,frame.actionFrameYScale),
    title:rect(frame.titleFrameXScale,frame.titleFrameYScale)}
}
export function drawSafeFrame(view,c,frame,aspect) {
  if(!frame?.enabled || frame.perspectiveOnly && !view.camera.isPerspectiveCamera)return
  const boxes=frameRectangles(frame,view.width,view.height,aspect,view.frustumShift?.[0])
  if(!boxes)return
  c.save()
  c.lineWidth=1;c.setLineDash([])
  const [left,top,w,h]=boxes.live
  if(frame.fieldGridOn) {
    c.strokeStyle='#aaa16d';c.beginPath()
    for(let i=1;i<4;i++){const x=left+i*w/4;c.moveTo(x,top);c.lineTo(x,top+h)}
    for(let j=1;j<3;j++){const y=top+j*h/3;c.moveTo(left,y);c.lineTo(left+w,y)}
    c.stroke()
  }
  for(const [on,box,color] of [[frame.titleFrameOn,boxes.title,'#f49c42'],
    [frame.actionFrameOn,boxes.action,'#4b96ff'],[frame.liveFrameOn,boxes.live,'#eee24d']]){
    if(!on)continue
    c.strokeStyle=color;c.strokeRect(box[0]+.5,box[1]+.5,Math.max(0,box[2]-1),Math.max(0,box[3]-1))
  }
  if(frame.liveFrameOn) {
    c.fillStyle='#eee24d'
    for(const [outside,x,direction] of [[left<-.5,2,1],[left+w>view.width+.5,view.width-2,-1]]){
      if(!outside)continue
      const y=view.height/2
      c.beginPath();c.moveTo(x,y);c.lineTo(x+direction*7,y-4);c.lineTo(x+direction*7,y+4);c.closePath();c.fill()
    }
  }
  c.restore()
}

export function updateViewportSafeFrame(view,frame,resolution) {
  const visible = resolution && frame?.enabled && (!frame.perspectiveOnly || view.camera.isPerspectiveCamera)
  if (!visible) {
    if (view.safeFrameCanvas) {
      view.safeFrameCanvas.remove()
      view.safeFrameCanvas = null
    }
    return
  }
  if (!view.safeFrameCanvas) {
    view.safeFrameCanvas = view.el.ownerDocument.createElement('canvas')
    view.safeFrameCanvas.className = 'safe-frame-overlay'
    view.safeFrameCanvas.setAttribute('aria-hidden','true')
    view.el.append(view.safeFrameCanvas)
  }
  const canvas = view.safeFrameCanvas
  if (canvas.width!==view.hud.width) canvas.width=view.hud.width
  if (canvas.height!==view.hud.height) canvas.height=view.hud.height
  const context = canvas.getContext('2d')
  context.setTransform(canvas.width/view.width,0,0,canvas.height/view.height,0,0)
  context.clearRect(0,0,view.width,view.height)
  drawSafeFrame(view,context,frame,resolution.width/resolution.height)
}

