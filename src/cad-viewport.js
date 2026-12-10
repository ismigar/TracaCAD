import { applyPrintDisplay, printDisplayOption } from './cad-print-display.js'
import {objectPlaneCommands,objectPlaneVariants,planeFromObject} from './cad-object-cplanes.js'
import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { planes, V } from './math.js'

const point = (label) => ({ type: 'point', label })
const num = (label, measure = 'factor') => ({ type: 'number', label, measure })
const text = (label) => ({ type: 'text', label })
const command = (label, ...args) => [label, 'Vistes', args]
const origin = point('Origen del pla'),
  xAxis = point('Punt sobre l’eix X'),
  target = point('Destinació de la càmera')
const viewDirections = ['Top', 'Bottom', 'Front', 'Back', 'Right', 'Left']
const cameraDirections = ['Up', 'Down', 'Left', 'Right']
export const viewportCommands = {
  PrintDisplay: command('Vista d’impressió · State, Color, Scale, Scope, Viewport, DetailBorder, LayoutLinetypes · Retorn per aplicar',
    { type:'text', optional:true, label:'Opcions de vista d’impressió' }),
  ...objectPlaneCommands,
  NamedViewSave: command('Desa una vista amb nom', text('Nom de la vista')),
  NamedViewRestore: command('Restaura una vista amb nom', text('Nom de la vista')),
  CPlaneOrigin: command('Origen del pla de construcció', origin),
  CPlaneElevation: command('Elevació del pla', {
    type: 'pointOrNumber',
    label: 'Distància o punt d’elevació',
  }),
  CPlaneThreePoints: command(
    'Pla de construcció per tres punts',
    origin,
    xAxis,
    point('Punt al costat positiu de Y'),
  ),
  CPlaneXAxis: command('Pla per origen i eix X', origin, xAxis),
  CPlaneZAxis: command('Pla per origen i eix Z', origin, point('Punt sobre l’eix Z')),
  CPlaneVertical: command('Pla vertical', origin, xAxis),
  CPlaneRotate: command(
    'Gira el pla de construcció',
    point('Inici de l’eix'),
    point('Final de l’eix'),
    num('Angle de gir', 'angle'),
  ),
  CPlaneView: command('Pla paral·lel a la vista'),
  CPlaneUndo: command('Desfés el pla de construcció'),
  CPlaneRedo: command('Refés el pla de construcció'),
  ZoomFactor: command('Zoom per factor', num('Factor de zoom')),
  ZoomWindow: command('Zoom amb finestra', point('Primer vèrtex'), point('Vèrtex oposat')),
  ZoomTarget: command('Zoom centrat en un punt', target, point('Vèrtex de la finestra')),
  PanBetween: command('Desplaça la vista', point('Punt de referència'), point('Nova posició')),
  ViewLens: command('Longitud focal de la càmera', num('Longitud focal en mil·límetres')),
  DollyZoom: command('Compensa el zoom amb la càmera', num('Longitud focal en mil·límetres')),
  PerspectiveAngle: command('Angle de perspectiva', num('Semiangle de la dimensió menor en graus')),
  ViewCameraTarget: command('Situa la càmera i la destinació', point('Posició de la càmera'), target),
  ViewTarget: command('Situa la destinació de la càmera', target),
  Camera: command('Mostra o oculta la càmera', {type:'text',optional:true,label:'Show, Hide o Toggle'}),
  ViewProjectionToggle: command('Alterna projecció paral·lela i perspectiva'),
  RotateCamera: command('Gira al voltant de la càmera', text('Direcció: Up, Down, Left o Right')),
  RotateView: command('Gira al voltant de la destinació', text('Direcció: Up, Down, Left o Right')),
  UndoView: command('Desfés el canvi de vista'),
  RedoView: command('Refés el canvi de vista'),
  ...Object.fromEntries(viewDirections.map((d) => ['CPlaneWorld' + d, command('Pla mundial · ' + d)])),
  ...Object.fromEntries(
    ['NE', 'NW', 'SE', 'SW'].map((d) => ['Isometric' + d, command('Vista isomètrica ' + d)]),
  ),
}
const z = [0, 0, 1],
  worlds = {
    ...planes,
    Bottom: { x: [1, 0, 0], y: [0, -1, 0], n: [0, 0, -1] },
    Back: { x: [-1, 0, 0], y: z, n: [0, 1, 0] },
    Left: { x: [0, -1, 0], y: z, n: [-1, 0, 0] },
  }
export function worldConstructionPlane(name) {
  const direction = viewDirections.find(value => value.toLowerCase() === name.toLowerCase())
  return direction ? structuredClone(worlds[direction]) : undefined
}
const vec = (a) => new Vector3(...a)
const copy = (a) => structuredClone(a)
const rad = Math.PI / 180
function unit(a) {
  const l = Math.hypot(...a)
  if (!(l > 1e-10)) throw Error('Els punts no defineixen una direcció.')
  return V.mul(a, 1 / l)
}
function perpendicular(a, b) {
  return V.sub(a, V.mul(b, V.dot(a, b)))
}
function frameFromNormal(n, hint = [1, 0, 0]) {
  n = unit(n)
  let x = perpendicular(hint, n)
  if (Math.hypot(...x) < 1e-10) x = perpendicular(Math.abs(n[2]) < 0.8 ? z : [0, 1, 0], n)
  x = unit(x)
  return { x, y: V.cross(n, x), n }
}
function viewAxes(v) {
  return {
    x: new Vector3().setFromMatrixColumn(v.camera.matrixWorld, 0).toArray(),
    y: new Vector3().setFromMatrixColumn(v.camera.matrixWorld, 1).toArray(),
    n: new Vector3().setFromMatrixColumn(v.camera.matrixWorld, 2).toArray(),
  }
}
function viewHistory(v, key) {
  v.tracaHistory ||= {}
  return (v.tracaHistory[key] ||= { undo: [], redo: [] })
}
function push(stack, value) {
  if (stack.length === 50) stack.shift()
  stack.push(value)
}
function save(hist, value) {
  push(hist.undo, value)
  hist.redo = []
}
function travel(hist, back, current) {
  const from = back ? hist.undo : hist.redo,
    to = back ? hist.redo : hist.undo
  if (!from.length) throw Error('S’ha arribat al final de l’historial de la vista.')
  push(to, current)
  return from.pop()
}
function snapshot(v) {
  return {
    center: v.center.toArray(),
    span: v.span,
    az: v.az,
    elev: v.elev,
    cameraAxes: copy(v.cameraAxes),
    orientation: v.orientation,
    fixedLook: v.fixedLook,
    perspective: v.camera.isPerspectiveCamera === true,
    fov: v.camera.fov ?? 36,
    lastFov: v.lastFov,
    frustumShift: v.frustumShift ? copy(v.frustumShift) : null,
    parallelDistance: v.parallelDistance,
    title: v.title?.textContent || '',
  }
}
function restore(v, s) {
  v.center.fromArray(s.center)
  v.span = s.span
  v.az = s.az
  v.elev = s.elev
  v.cameraAxes = s.cameraAxes
  v.orientation = s.orientation
  v.fixedLook = s.fixedLook
  v.lastFov = s.lastFov
  v.frustumShift = s.frustumShift ? copy(s.frustumShift) : null
  v.parallelDistance = s.parallelDistance
  v.camera = s.perspective ? new PerspectiveCamera(s.fov, 1, 0.01, 10000) : new OrthographicCamera()
  if (v.title) v.title.textContent = s.title
}
export function rememberViewport(views, name = views.active) {
  const v = views.views.find((v) => v.name === name)
  if (!v) return
  const hist = viewHistory(v, 'view'),
    state = snapshot(v)
  if (hist.undo.length && JSON.stringify(hist.undo.at(-1)) === JSON.stringify(state)) return
  save(hist, state)
}
function cplane(v, cmd, [a, b, c]) {
  const current = v.axes,
    prior = current.origin || [0, 0, 0],
    history = viewHistory(v, 'plane')
  let axes
  if (cmd === 'CPlaneUndo' || cmd === 'CPlaneRedo') {
    axes = travel(history, cmd === 'CPlaneUndo', copy(current))
  } else {
    if (cmd.startsWith('CPlaneWorld')) axes = { ...copy(worlds[cmd.slice(11)]), origin: [0, 0, 0] }
    else if (cmd === 'CPlaneOrigin') axes = { ...current, origin: a }
    else if (cmd === 'CPlaneElevation') {
      const h = Array.isArray(a) ? V.dot(V.sub(a, prior), current.n) : a
      axes = { ...current, origin: V.add(prior, V.mul(current.n, h)) }
    } else if (cmd === 'CPlaneView') axes = { ...viewAxes(v), origin: prior }
    else if (cmd === 'CPlaneRotate') {
      const m = new Matrix4().makeRotationAxis(vec(unit(V.sub(b, a))), c * rad),
        rotate = (x) => vec(x).applyMatrix4(m).toArray()
      axes = {
        x: rotate(current.x),
        y: rotate(current.y),
        n: rotate(current.n),
        origin: V.add(a, rotate(V.sub(prior, a))),
      }
    } else if (cmd === 'CPlaneZAxis') axes = { ...frameFromNormal(V.sub(b, a), current.x), origin: a }
    else {
      const d = V.sub(b, a),
        x = cmd === 'CPlaneVertical' ? unit(perpendicular(d, current.n)) : unit(d)
      const nextY = V.cross(current.n, x)
      const y =
        cmd === 'CPlaneThreePoints'
          ? unit(perpendicular(V.sub(c, a), x))
          : cmd === 'CPlaneVertical'
            ? current.n
            : Math.hypot(...nextY) > 1e-10
              ? unit(nextY)
              : unit(perpendicular(current.y, x))
      axes = { x, y, n: unit(V.cross(x, y)), origin: a }
    }
    save(history, copy(current))
  }
  v.axes = axes
  v.gridKey = null
  v.manualAxes = null
  v.selectedAutoPlane = null
}
function cameraFrame(v, n, up) {
  n = unit(n)
  const x = V.cross(up, n)
  const axes = Math.hypot(...x) > 1e-10 ? frameFromNormal(n, x) : frameFromNormal(n, v.cameraAxes.x)
  v.cameraAxes = axes
  v.az = Math.atan2(n[1], n[0])
  v.elev = Math.asin(Math.max(-1, Math.min(1, n[2])))
  v.fixedLook = true
}
export function positionViewportCamera(v,eye,target,up) {
  const delta=V.sub(eye,target)
  cameraFrame(v,delta,up)
  const distance=Math.hypot(...delta)
  v.center.fromArray(target)
  if(v.camera.isPerspectiveCamera)v.span=2*distance*Math.tan(v.camera.fov*rad/2)
  else v.parallelDistance=distance
}
const names = {
  u: 'Up',
  up: 'Up',
  d: 'Down',
  down: 'Down',
  l: 'Left',
  left: 'Left',
  r: 'Right',
  right: 'Right',
}
function limit(n, low, high, label) {
  if (!Number.isFinite(n) || n <= low || n >= high) throw Error(label)
  return n
}
function cameraEdit(views, v, cmd, [a, b]) {
  if (cmd.startsWith('Isometric')) {
    const q = cmd.slice(-2),
      n = unit([q[1] === 'E' ? 1 : -1, q[0] === 'N' ? 1 : -1, 1])
    v.camera = new OrthographicCamera()
    cameraFrame(v, n, z)
    v.center.set(0, 0, 0)
    v.orientation = 'Isometric' + q
    if (v.title) v.title.textContent = 'Isomètrica ' + q
    return
  }
  const axes = viewAxes(v),
    camera = v.camera,
    aspect = (v.width || 1) / (v.height || 1)
  if (cmd === 'PanBetween') {
    v.center.add(vec(V.sub(a, b)))
    return
  }
  if (cmd === 'ZoomFactor') {
    v.span = limit(
      v.span / limit(a, 0, Infinity, 'Cal un factor positiu.'),
      1e-8,
      1e14,
      'El zoom supera el rang de la vista.',
    )
    return
  }
  if (cmd === 'ZoomWindow' || cmd === 'ZoomTarget') {
    const first = vec(a),
      second = vec(b)
    const depth = (p) => -p.clone().applyMatrix4(camera.matrixWorldInverse).z
    if (camera.isPerspectiveCamera && (depth(first) <= 0 || depth(second) <= 0))
      throw Error('La finestra ha de quedar davant de la càmera.')
    const p1 = first.clone().project(camera),
      p2 = second.clone().project(camera)
    const size = Math.max(Math.abs(p1.x - p2.x), Math.abs(p1.y - p2.y))
    const targetMode = cmd === 'ZoomTarget'
    const spanAtTarget =
      targetMode && camera.isPerspectiveCamera
        ? 2 * depth(first) * Math.tan((camera.fov * rad) / 2)
        : v.span
    const span = limit(
      spanAtTarget * size * (targetMode ? 1 : 0.5),
      1e-8,
      1e14,
      'La finestra de zoom és buida.',
    )
    if (targetMode) v.center.copy(first)
    else
      v.center
        .addScaledVector(vec(axes.x), ((p1.x + p2.x) * v.span * aspect) / 4)
        .addScaledVector(vec(axes.y), ((p1.y + p2.y) * v.span) / 4)
    v.span = span
    return
  }
  if (cmd === 'ViewProjectionToggle') {
    if (camera.isPerspectiveCamera) v.camera = new OrthographicCamera()
    else v.camera = new PerspectiveCamera(v.lastFov || 36, aspect, 0.01, 1e5)
    if (camera.isPerspectiveCamera) v.lastFov = camera.fov
    cameraFrame(v, axes.n, axes.y)
    return
  }
  if (cmd === 'RotateCamera' || cmd === 'RotateView') {
    const direction = names[String(a).toLowerCase()]
    if (!direction) throw Error('Direcció invàlida. Tria Up, Down, Left o Right.')
    const angle = (Number(views.rotationIncrement) || 6) * rad
    const yaw = direction === 'Left' || direction === 'Right',
      axis = yaw ? axes.y : axes.x
    let signed = (direction === 'Right' || direction === 'Down' ? 1 : -1) * angle
    if (cmd === 'RotateCamera') signed *= -1
    const n = vec(axes.n).applyAxisAngle(vec(axis), signed).toArray(),
      up = vec(axes.y).applyAxisAngle(vec(axis), signed).toArray()
    if (cmd === 'RotateCamera') {
      const distance = camera.position.distanceTo(v.center)
      v.center.copy(camera.position).addScaledVector(vec(n), -distance)
    }
    cameraFrame(v, n, up)
    return
  }
  if (!camera.isPerspectiveCamera && ['ViewLens', 'DollyZoom', 'PerspectiveAngle'].includes(cmd))
    throw Error('Activa una vista amb perspectiva.')
  if (cmd === 'ViewTarget' || cmd === 'ViewCameraTarget') {
    const location = cmd === 'ViewTarget' ? camera.position.toArray() : a,
      t = cmd === 'ViewTarget' ? a : b
    positionViewportCamera(v,location,t,z)
    return
  }
  const half =
    cmd === 'PerspectiveAngle'
      ? limit(a, 0, 89.99, 'Indica un semiangle entre 0 i 90°.') * rad
      : Math.atan(12 / limit(a, 0, Infinity, 'Cal una longitud focal positiva.'))
  const tangent = Math.tan(half) / Math.min(1, aspect),
    newFov = (2 * Math.atan(tangent)) / rad
  if (cmd !== 'DollyZoom') v.span *= tangent / Math.tan((camera.fov * rad) / 2)
  camera.fov = newFov
  v.lastFov = newFov
}
export function executeViewport(views, cmd, args = []) {
  if(cmd==='PrintDisplay'){
    applyPrintDisplay(views.model,args[0]||[])
    views.draw()
    return true
  }
  if (!Object.hasOwn(viewportCommands, cmd)) throw Error('Ordre de vista desconeguda.')
  const v = views.views.find((v) => v.name === views.active)
  if (!v) throw Error('Cal una vista activa.')
  if(cmd==='Camera'){
    const option=String(args[0]??'Toggle').toLowerCase().replace(/^_/,'')
    if(!['show','hide','toggle'].includes(option))throw Error('Tria Show, Hide o Toggle.')
    v.cameraWidget=option==='toggle'?!v.cameraWidget:option==='show'
    views.draw()
    return
  }
  if(v.lockedProjection && !cmd.includes('CPlane'))throw Error('La projecció de la vista està blocada.')
  if (cmd === 'NamedViewSave' || cmd === 'NamedViewRestore')
    throw Error('Aquestes ordres necessiten el document de vistes anomenades.')
  views.camera(v)
  if(Object.hasOwn(objectPlaneCommands,cmd)){const axes=planeFromObject(views.model,cmd,args,v.axes);if(axes){save(viewHistory(v,'plane'),copy(v.axes));v.axes=axes;v.gridKey=null;v.manualAxes=null;v.selectedAutoPlane=null}}
  else if (cmd.startsWith('CPlane')) cplane(v, cmd, args)
  else if (cmd === 'UndoView' || cmd === 'RedoView') {
    restore(v, travel(viewHistory(v, 'view'), cmd === 'UndoView', snapshot(v)))
    views.syncLinkedViewports?.(v)
  } else {
    const previous = snapshot(v)
    try {
      cameraEdit(views, v, cmd, args)
    } catch (e) {
      restore(v, previous)
      throw e
    }
    save(viewHistory(v, 'view'), previous)
    if (['PanBetween','ZoomFactor','ZoomWindow','ZoomTarget'].includes(cmd)) views.syncLinkedViewports?.(v)
  }
  if(views.universalPlanes&&cmd.includes('CPlane'))for(const other of views.views){other.axes=copy(v.axes);other.gridKey=null;other.manualAxes=null;other.selectedAutoPlane=null}
  views.draw()
}
const patterns = new Map(
  Object.entries({
    'namedview save pause enter': 'NamedViewSave',
    'namedview restore pause enter': 'NamedViewRestore',
    ...objectPlaneVariants,
    cplane: 'CPlaneOrigin',
    'cplane elevation': 'CPlaneElevation',
    'cplane rotate': 'CPlaneRotate',
    'cplane undo': 'CPlaneUndo',
    'cplane redo': 'CPlaneRedo',
    'cplane view': 'CPlaneView',
    'cplane 3point': 'CPlaneThreePoints',
    'cplane 3point pause pause enter': 'CPlaneXAxis',
    'cplane 3point pause vertical pause enter enter': 'CPlaneVertical',
    'cplane 3point pause z pause': 'CPlaneZAxis',
    zoom: 'ZoomWindow',
    'zoom target': 'ZoomTarget',
    'zoom factor pause enter': 'ZoomFactor',
    pan: 'PanBetween',
    dollyzoom: 'DollyZoom',
    zoomlens: 'ViewLens',
    perspectiveangle: 'PerspectiveAngle',
    undoview: 'UndoView',
    redoview: 'RedoView',
    'viewportproperties cameratarget enter pause enter': 'ViewTarget',
    'viewportproperties cameratarget pause pause !': 'ViewCameraTarget',
    'viewportproperties projection toggle enter': 'ViewProjectionToggle',
    'viewportproperties lens pause enter': 'ViewLens',
    rotatecamera: 'RotateCamera',
    rotateview: 'RotateView',
    ...Object.fromEntries(
      viewDirections.map((d) => ['cplane world ' + d.toLowerCase(), 'CPlaneWorld' + d]),
    ),
    ...Object.fromEntries(
      ['NE', 'NW', 'SE', 'SW'].map((d) => ['isometric ' + d.toLowerCase(), 'Isometric' + d]),
    ),
    ...Object.fromEntries(
      cameraDirections.map((d) => ['rotatecamera ' + d[0].toLowerCase(), 'RotateCamera "' + d + '"']),
    ),
  }),
)
export const snapModes = [
  'End',
  'Near',
  'Point',
  'Mid',
  'Center',
  'Intersection',
  'Perpendicular',
  'Tan',
  'Quad',
  'Knot',
  'Vertex',
  'None',
]
export const aidActions = [
  'NamedViewsPanel',
  'NamedViewTabsToggle',
  'OsnapDisableToggle',
  'OsnapProjectToggle',
  'OrthoToggle',
  'GumballToggle',
  ...snapModes.flatMap((m) => ['OsnapSet' + m, 'OsnapOnce' + m]),
]
const aids = new Map(
  Object.entries({
    'disableosnap toggle': 'OsnapDisableToggle',
    'projectosnap toggle': 'OsnapProjectToggle',
    ortho: 'OrthoToggle',
    'gumball toggle': 'GumballToggle',
    ...Object.fromEntries(snapModes.map((m) => ['osnap ' + m.toLowerCase() + ' enter', 'OsnapSet' + m])),
    'osnap vertex': 'OsnapSetVertex',
    ...Object.fromEntries(
      snapModes
        .filter((m) => !['None', 'Quad'].includes(m))
        .map((m) => [m.toLowerCase() + 'snap', 'OsnapOnce' + m]),
    ),
    quadrantsnap: 'OsnapOnceQuad',
    nosnap: 'OsnapOnceNone',
  }),
)
export function viewportMacro(words, transparent) {
  const key = words.join(' '),
    prefix = transparent ? "'" : ''
  if(words[0]==='camera' && !transparent){
    if(words.length===1)return ['Camera']
    if(['show','hide','toggle'].includes(words[1]) &&
      (words.length===2 || words.length===3&&words[2]==='enter'))return ['Camera '+words[1]]
    return null
  }
  if(!transparent && words[0]==='printdisplay'){
    if(words.length===1)return ['PrintDisplay']
    const args=[]
    for(let i=1;i<words.length;i++){
      const token=words[i]
      if(token==='enter'&&i===words.length-1)break
      const [option,value]=printDisplayOption(token.includes('=')?token:token+'='+words[++i])
      args.push(option+'='+value)
    }
    return ['PrintDisplay '+args.concat('Enter').join(' ')]
  }
  if (!transparent && key === 'namedview') return ['NamedViewsPanel']
  if (!transparent && key === 'namedview tabvisibility tabvisible=toggle enter enter')
    return ['NamedViewTabsToggle']
  if (aids.has(key)) return [(key === 'gumball toggle' ? prefix : "'") + aids.get(key)]
  if (patterns.has(key)) return [prefix + patterns.get(key)]
  if (words[0] === 'rotatecamera' || words[0] === 'rotateview') {
    const dir = words[1] && names[words[1]]
    if (words.length === 2 && dir)
      return [prefix + (words[0] === 'rotatecamera' ? 'RotateCamera' : 'RotateView') + ' "' + dir + '"']
    throw Error('Variants de gir de càmera o de vista incompatibles.')
  }
  if (
    words[0] === 'viewportproperties' &&
    words[1] === 'lens' &&
    words[3] === 'enter' &&
    words.length === 4 &&
    /^\d+(?:\.\d+)?$/.test(words[2]) &&
    Number(words[2]) > 0
  )
    return [prefix + 'ViewLens ' + words[2]]
  if (
    words[0] === 'zoom' &&
    words[1] === 'factor' &&
    words.length === 3 &&
    /^\d+(?:\.\d+)?$/.test(words[2]) &&
    Number(words[2]) > 0
  )
    return [prefix + 'ZoomFactor ' + words[2]]
  return null
}
