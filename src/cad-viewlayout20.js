import { Matrix4, OrthographicCamera, PerspectiveCamera } from 'three'
import { V, planes } from './math.js'
import { getKernel } from './interop-3dm9.js'
import { owned } from './model.js'
import { group } from './cad-geometry19.js'

const view = group('Disposició de les vistes')
export const layoutCommands20 = {
  NewViewport:view('Crea una vista del model'), CloseViewport:view('Tanca la vista actual'),
  SplitViewportHorizontal:view('Divideix la vista en dues files'), SplitViewportVertical:view('Divideix la vista en dues columnes'),
  NewFloatingViewport:view('Obre una altra vista en una finestra'), FloatingPerspective:view('Obre una perspectiva en una finestra'),
  ToggleFloatingViewport:view('Acobla o desacobla la vista'),
  ReadViewportsFromFile:view('Recupera la disposició i les càmeres d’un document 3DM'),
  OneView:view('Canvia el pla de construcció segons l’orientació de la perspectiva'),
}
export const layoutVariants20 = {'newfloatingviewport projection perspective':'FloatingPerspective'}

const xyz = v => [v.X, v.Y, v.Z]
export async function modelViewsFrom3dm(bytes) {
  const r = await getKernel()
  return owned(t => {
    const doc = t(r.File3dm.fromByteArray(bytes))
    if (!doc) throw Error('Aquest fitxer no és un document 3DM vàlid.')
    const views = doc.allViews
    t({delete:()=>doc.delete.call(views)})
    const panes = []
    for (let i = 0; i < views.count; i++) {
      const v = t(views.get(i))
      if (v.viewType.value === 1) continue
      // The viewport points into its ViewInfo. Only the enclosing object owns it.
      const vp = v.viewport
      const [ok,l,r,b,top,near] = vp.getFrustum()
      const rect = v.getWindowPosition(), axis = xyz(vp.cameraZ)
      if (!vp.isValidCamera || !ok || !(r>l && top>b && near>0) || !rect.every(Number.isFinite)) continue
      const distance = vp.targetDistance(true), perspective = vp.isPerspectiveProjection
      if (!(distance > 0 && Number.isFinite(distance))) continue
      const [left,right,y0,y1] = rect
      if (!(right > left && y1 > y0)) continue
      panes.push({
        name:v.name, rect:[left,y0,right-left,y1-y0], maximized:v.maximized,
        center:V.sub(xyz(vp.cameraLocation),V.mul(axis,distance)), distance,
        axes:{x:xyz(vp.cameraX),y:xyz(vp.cameraY),n:axis},
        perspective, fov:2*Math.atan((top-b)/(2*near))*180/Math.PI,
        span:(top-b)*(perspective?distance/near:1), shift:[(r+l)/(r-l),(top+b)/(top-b)],
      })
    }
    if (!panes.length) throw Error('El document no conté vistes de model amb càmera i disposició desades.')
    return panes
  })
}

export function applyModelCamera(v, p) {
  v.center.fromArray(p.center)
  v.span=p.span
  v.camera=p.perspective ? new PerspectiveCamera(p.fov,1,.01,10000) : new OrthographicCamera()
  v.parallelDistance=p.perspective ? null : p.distance
  v.cameraAxes=p.axes
  v.az=Math.atan2(p.axes.n[1],p.axes.n[0]);v.elev=Math.asin(Math.max(-1,Math.min(1,p.axes.n[2])))
  v.fixedLook=true;v.twoPoint=false;v.frustumShift=p.shift;v.gridKey=null
  v.orientation=p.perspective?'Perspective':'Named'
  if (!p.perspective) v.axes=p.axes
  v.title.textContent=p.name
}

export function captureModelCamera(views, view) {
  const frame=views.viewProjection(view.name)
  const matrix=new Matrix4().multiplyMatrices(view.camera.projectionMatrix,view.camera.matrixWorldInverse)
  const camera=matrix.transpose().toArray()
  const pose={
    name:view.title.textContent, center:frame.origin, distance:frame.distance,
    axes:{x:frame.x,y:frame.y,n:frame.n}, perspective:frame.perspective,
    fov:frame.perspective ? view.camera.fov : 36,
    span:view.span, shift:view.frustumShift ?? [0,0], near:view.camera.near, far:view.camera.far,
  }
  const aspect=view.width/view.height
  if (!camera.every(Number.isFinite) || !(aspect>0 && Number.isFinite(aspect) && pose.distance>0 && pose.span>0))
    throw Error('La vista necessita una càmera vàlida.')
  return {camera,pose,aspect}
}

const worldPlanes = [planes.Top, planes.Front, planes.Right,
  {x:[1,0,0],y:[0,-1,0],n:[0,0,-1]}, {x:[-1,0,0],y:[0,0,1],n:[0,1,0]},
  {x:[0,-1,0],y:[0,0,1],n:[-1,0,0]}]
function namedPlanes(m) {
  if (!m.subdKernel) return []
  return owned(t => {
    const d=t(m.subdKernel.File3dm.fromByteArray(m.bytes())), table=d.allNamedConstructionPlanes
    t({delete:()=>d.delete.call(table)})
    return Array.from({length:table.count},(_,i)=>{
      const plane=t(table.get(i)).plane
      return {x:xyz(plane.XAxis),y:xyz(plane.YAxis),n:xyz(plane.ZAxis),origin:xyz(plane.Origin)}
    })
  })
}

export function oneViewPlane(d, named=[], angle=15) {
  const min = Math.cos(angle*Math.PI/180)
  let best = null, score = min
  for (const plane of [...named,...worldPlanes]) {
    const alignment = V.dot(d,plane.n)
    if (alignment >= min && (!best || alignment > score)) {best = plane;score = alignment}
  }
  return best || planes.Top
}

export function executeLayout20(m, cmd, ids, args, axes, options, name, h) {
  const ui = h.rui18(), views = ui.views, layout = views.arrangement
  const current = () => views.views.find(v => v.name === views.active)
  if (cmd === 'ReadViewportsFromFile') {
    const input = document.createElement('input')
    input.type='file';input.accept='.3dm'
    input.onchange = async () => {
      try { if (input.files[0]) layout.import(await modelViewsFrom3dm(new Uint8Array(await input.files[0].arrayBuffer()))) }
      catch(e) {ui.notice(e.message,true)}
    }
    input.click()
  } else if (cmd === 'CloseViewport') layout.remove(current())
  else if (cmd === 'ToggleFloatingViewport') layout.detach(current())
  else if (cmd === 'OneView') {
    if (views.oneView) {
      const prior=views.oneView
      views.oneView=null
      const v=views.views.find(v => v.name===prior.name)
      if (v) { v.axes=prior.axes;v.gridKey=null }
      if (views.single && !prior.wasMaximized) views.maximize(views.single)
    } else {
      const v=current().camera.isPerspectiveCamera ? current() : views.views.find(it=>it.camera.isPerspectiveCamera) || current()
      const wasMaximized=Boolean(views.single)
      views.setActive(v.name)
      if (!v.camera.isPerspectiveCamera) views.orient('Perspective')
      views.oneView={name:v.name,axes:v.axes,wasMaximized,named:namedPlanes(m)}
      if (views.single!==v.name && !layout.floating.has(v.name)) views.maximize(v.name)
    }
    views.draw()
  } else {
    const currentView=current()
    const v=layout.split(cmd==='SplitViewportHorizontal'?'y':cmd==='SplitViewportVertical'?'x':currentView.width>=currentView.height?'x':'y')
    if (cmd==='FloatingPerspective') views.orient('Perspective')
    if (cmd==='NewFloatingViewport' || cmd==='FloatingPerspective') {
      try {layout.detach(v)} catch(e) {layout.remove(v);views.setActive(currentView.name);throw e}
    }
  }
  return {}
}

