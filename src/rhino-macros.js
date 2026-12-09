import {scriptedUndoSelected} from './cad-undo-selected.js'
import {macro19} from './cad-rui19.js'
import {macro20} from './cad-rui20.js'
import {macro18} from './cad-rui18.js'
import {rui17Variants,transparent17} from './cad-rui17.js'
import {pointVariants} from './cad-point-edit.js'
import {rebuildVariants} from './cad-rebuild.js'
import {extendVariants} from './cad-extend.js'
import {polyVariants} from './cad-polyhedral.js'
import {tangentVariants} from './cad-tangent-tools.js'
import {cuttingVariants} from './cad-cutting.js'
import { pointGridMacro } from './cad-network-surfaces.js'
import { viewExtraMacro } from './cad-view-extra.js'
import { refinementVariants } from './cad-nurbs-refinement.js'
import { projectVariants } from './cad-projection.js'
import { annotationVariants } from './cad-annotations.js'
import { selection15 } from './cad-select.js'
import { pipeVariants } from './cad-pipes.js'
import { conicVariants } from './cad-conics.js'
import { overlayVariants, overlayCommands } from './cad-overlay.js'
import { meshEditVariants } from './cad-mesh-edit.js'
import { nativeSubdVariants } from './cad-native-subd.js'
import { selectionActions } from './object-commands.js'
import { curve14Variants } from './cad-curve-edit.js'
import { surfaceVariants } from './cad-surface-edit.js'
import { railVariants } from './cad-rails.js'
import { workspaceMacro } from './cad-rui-workspace.js'
import { viewportMacro } from './cad-viewport.js'
import { queryCommands } from './cad-document-tools.js'
import { dimensionMacro } from './cad-dimensions.js'
import { infinitePlaneModes } from './cad-infinite-plane.js'

const key = (s) =>
  s
    .replace(/^[-_]+/, '')
    .replace(/=_/g, '=')
    .toLowerCase()
const variants = new Map(
  Object.entries({
    'reducepointcloud percent': 'ReducePointCloudPercent',
    'reducepointcloud pause percent': 'ReducePointCloudPercent',
    ...rui17Variants,
    ...railVariants,
    ...curve14Variants,
    ...surfaceVariants,
    ...nativeSubdVariants,
    ...meshEditVariants,
    ...conicVariants,
    ...pipeVariants,
    ...annotationVariants,
    ...projectVariants,
    ...refinementVariants,
    ...cuttingVariants,
    ...tangentVariants,
    ...pointVariants,
    ...rebuildVariants,
    ...extendVariants,
    ...polyVariants,
    'line bisector': 'LineBisector',
    'line bisector pause pause pause bothsides': 'LineBisectorBoth',
    'line angled': 'LineAngled',
    'line angled pause pause pause bothsides': 'LineAngledBoth',
    'line bothsides': 'LineBothSides',
    'line vertical': 'LineVertical',
    'line vertical pause bothsides': 'LineVerticalBoth',
    'line fourpoint': 'LineFourPoint',
    'line fourpoint pause pause pause bothsides': 'LineFourPointBoth',
    'circle diameter': 'CircleDiameter',
    'circle 2point': 'CircleDiameter',
    'circle 3point': 'CircleThreePoint',
    'circle vertical': 'CircleVertical',
    'circle vertical diameter': 'CircleVerticalDiameter',
    'sphere diameter': 'SphereDiameter',
    'sphere 2point': 'SphereDiameter',
    'sphere 3point': 'SphereThreePoint',
    'sphere 4point': 'SphereFourPoint',
    arc: 'ArcCenter',
    'arc startpoint': 'ArcStartEndPoint',
    'arc startpoint pause throughpoint': 'Arc',
    'arc startpoint pause pause direction': 'ArcStartEndDirection',
    'arc startpoint pause direction': 'ArcStartDirectionEnd',
    'rectangle center': 'RectangleCenter',
    'rectangle 3point': 'RectangleThreePoint',
    'rectangle vertical': 'RectangleVertical',
    'box center': 'BoxCenter',
    'box 3point': 'BoxThreePoint',
    'plane 3point': 'PlaneThreePoint',
    'plane vertical': 'PlaneVertical',
    'ellipse diameter': 'EllipseDiameter',
    'ellipse 2point': 'EllipseDiameter',
    'ellipse corner': 'EllipseCorner',
    'ellipse fromfoci': 'EllipseFoci',
    'ellipsoid fromfoci': 'EllipsoidFoci',
    polygon: 'Polygon',
    'polygon mode=inscribed': 'Polygon',
    'polygon mode=circumscribed': 'PolygonAround',
    'polygon edge': 'PolygonEdge',
    'polygon star': 'PolygonStar',
    srfpt: 'FourPointSurface',
    '3dface output=mesh': 'MeshFace',
    'copy pause inplace': 'CopyInPlace',
    mirror: 'MirrorCopy',
    'mirror pause 3point': 'MirrorThreePoint',
    'move pause vertical': 'MoveVertical',
    'extrudecrv pause solid=yes': 'ExtrudeCrv',
    'extrudecrv pause solid=no': 'ExtrudeOpen',
    extrudesrf: 'ExtrudeSurface',
    'extrudesrf pause solid=yes': 'ExtrudeSurface',
    'extrudesrf pause solid=no': 'ExtrudeSurfaceOpen',
    'extrudesrf pause deleteinput=yes': 'ExtrudeSurfaceDelete',
    ...Object.fromEntries(
      ['Top', 'Bottom', 'Left', 'Right', 'HorizCenter', 'VertCenter', 'Concentric'].map((s) => [
        'align pause ' + s.toLowerCase(),
        'Align' + s,
      ]),
    ),
  }),
)
const ordered = [...variants].sort((a, b) => b[0].length - a[0].length)
const singleActions = new Map(
  ['New', 'Open', 'Save', 'SaveAs', 'Undo', 'Redo', 'Grasshopper', 'Render'].map((s) => [
    s.toLowerCase(),
    s,
  ]),
)
const transparent = new Map(
  ['SelAll', 'SelNone', '4View', 'MaxViewport','UndoSelection','RedoSelection','ClearUndoSelection','SelVisible', ...selectionActions].map((s) => [s.toLowerCase(), s]),
)
const directions = new Map(
  ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back', 'Perspective'].map((s) => [s.toLowerCase(), s]),
)

// Resolve only complete option sequences or known command prefixes. The interpreter subsequently
// validates every remaining coordinate and operand against the selected tool's actual prompts.
export function rhinoOptions(input, raw, coordinate, view) {
  const apostrophe = raw[0] === "'"
  if (apostrophe) input = [input[0].slice(1), ...input.slice(1)]
  const words = input.map(key),
    signature = words.join(' '),
    prefix = apostrophe ? "'" : ''
  const planeTokens=['infiniteplane','iplane','ip']
  const planeParent={
    trim:'Trim',split:'Split',bounce:'Bounce',meshtrim:'MeshTrim',meshsplit:'MeshSplit',intersecttwosets:'IntersectTwoSets',
  }
  const nested=!apostrophe && Object.hasOwn(planeParent,words[0]) && planeTokens.includes(words[1])
  if (!apostrophe && (planeTokens.includes(words[0]) || nested)) {
    const start=nested?2:1, mode=words[start], specs=infinitePlaneModes[mode]
    const prefix=nested?[planeParent[words[0]],'InfinitePlane']:['InfinitePlane']
    if (words.length===start) return {steps:[prefix.join(' ')]}
    if (!Object.hasOwn(infinitePlaneModes,mode)) throw Error('Opció no admesa per al pla infinit.')
    const end=nested && words.at(-1)==='enter'?input.length-1:input.length
    if (end>start+1+specs.length || end<input.length && end!==start+1+specs.length)
      throw Error('Nombre d’arguments invàlid per al pla infinit.')
    const args=input.slice(start+1,end).map((token,i)=>{
      if (specs[i].type==='point') {
        const value=coordinate(token,view,true)
        if (value) return value
      }
      if (specs[i].type==='text' && /^("[^"]{1,128}"|[\p{L}\p{N}_.-]{1,128})$/u.test(token)) return token
      throw Error('Argument no admès per al pla infinit.')
    })
    return {steps:[[...prefix,mode,...args,...(end<input.length?['Enter']:[])].join(' ')]}
  }
  if (!apostrophe && signature === 'orientcrvtoedge') return {steps:['OrientCrvToEdge']}
  if (!apostrophe && signature === 'dimcreaseangle') return {steps:['DimCreaseAngle']}
  if (!apostrophe && signature === 'bounce') return {steps:['Bounce']}
  if (!apostrophe && signature === 'srfseam') return {steps:['SrfSeam']}
  if (!apostrophe && words[0] === 'dividealongcreases') {
    if (input.slice(1).some((term,i)=>!/^_?SplitAt(?:Tangents|Kinks)=_?(?:Yes|No)$/i.test(term) &&
        !(i===input.length-2 && /^_?Enter$/i.test(term)))) throw Error('Opció de divisió de superfícies invàlida.')
    return {steps:[['DivideAlongCreases',...input.slice(1)].join(' ')]}
  }
  if (!apostrophe && words[0] === 'rebuildedges') {
    const match = /^[-_]*RebuildEdges(?:\s+_?Tolerance=_?([^\s]+))?(?:\s+_?Enter)?$/i.exec(raw)
    const tolerance = Number(match?.[1])
    if (match && (!match[1] || (Number.isFinite(tolerance) && tolerance > 0)))
      return {steps:[match[1] ? 'RebuildEdges Tolerance='+tolerance : 'RebuildEdges']}
    throw Error('Opció de reconstrucció d’arestes invàlida.')
  }
  if (!apostrophe && scriptedUndoSelected(input[0])) return {input}
  const modern = macro20(signature,apostrophe) || macro19(signature,apostrophe) || macro18(signature,apostrophe)
  if(modern)return {steps:modern}
  if(apostrophe && transparent17.has(signature))return {steps:[prefix+transparent17.get(signature)]}
  const viewExtra = viewExtraMacro(words)
  if (viewExtra) return { steps: [prefix + viewExtra] }
  if(!apostrophe && signature==='pointsoff curvaturegraphoff emapoff zebraoff showdiroff showendsoff showedgesoff curvatureanalysisoff thicknessanalysisoff selnone')return {steps:['PointsOff','CurvatureGraphOff','EMapOff','ZebraOff','ShowDirOff','ShowEndsOff','ShowEdgesOff','CurvatureAnalysisOff','ThicknessAnalysisOff','SelNone']}
  const grid = !apostrophe && pointGridMacro(words, input, coordinate, view)
  if (grid) return { steps: grid }
  const selected = Object.keys(selection15).find((k) => k.toLowerCase() === signature)
  if (selected) return { steps: [prefix + selected] }
  const overlay =
    overlayVariants[signature] || Object.keys(overlayCommands).find((n) => n.toLowerCase() === signature)
  if (overlay) return { steps: [prefix + overlay] }
  const extra = workspaceMacro(words, raw, apostrophe)
  if (extra) return { steps: extra }
  const viewSteps = viewportMacro(words, apostrophe)
  if (viewSteps) return { steps: viewSteps }
  const dimension = dimensionMacro(signature)
  if (!apostrophe && dimension) return { steps: [dimension] }
  const query = Object.keys(queryCommands).find((n) => n.toLowerCase() === words[0])
  if (query && words.length === 1) return { steps: [prefix + query] }
  if (!apostrophe && signature === 'layer on * enter') return { steps: ['LayerShowAll'] }
  if (!apostrophe && signature === 'layer current pause enter') return { steps: ['LayerCurrent'] }
  if (!apostrophe && signature === 'cancel') return { steps: ['Cancel'] }
  if (!apostrophe && signature === 'commandhistory') return { steps: ['History'] }
  if (!apostrophe && signature === 'gh2') return { steps: ['Grasshopper2'] }
  if (words.length === 1 && transparent.has(words[0]))
    return { steps: [prefix + transparent.get(words[0])] }
  if (!apostrophe && words.length === 1 && singleActions.has(words[0]))
    return { steps: [singleActions.get(words[0])] }
  if (words[0] === 'setview' && words.length === 3 && ['world', 'cplane'].includes(words[1])) {
    const dir = directions.get(words[2])
    if (dir && (words[1] === 'world' || dir !== 'Perspective'))
      return { steps: [prefix + 'View' + (words[1] === 'world' ? 'World' : 'CPlane') + dir] }
  }
  if (
    words[0] === 'setdisplaymode' &&
    words.length === 3 &&
    ['viewport=all', 'viewport=active'].includes(words[1]) &&
    ['mode=shaded', 'mode=wireframe'].includes(words[2])
  ) {
    const mode = words[2] === 'mode=shaded' ? 'Shaded' : 'Wireframe'
    return { steps: [prefix + mode + (words[1] === 'viewport=all' ? 'All' : '')] }
  }
  const zoom = {
    'zoom all extents': 'ZoomExtents',
    'zoom extents': 'ZoomActiveExtents',
    'zoom all selected': 'ZoomAllSelected',
    'zoom selected': 'ZoomSelected',
  }
  if (Object.hasOwn(zoom, signature)) return { steps: [prefix + zoom[signature]] }
  if (apostrophe) throw Error('Ordre transparent de Rhino incompatible «' + raw + '».')
  if (
    words[0] === 'hide' &&
    words[1] === 'pause' &&
    words.length === 4 &&
    words[3] === 'enter' &&
    /^"[\p{L}\p{N} _.-]{1,80}"$/u.test(input[2])
  )
    return { steps: ['HideNamed ' + input[2]] }
  if (words[0] === 'show' && words.length === 2 && /^"[\p{L}\p{N} _.-]{1,80}"$/u.test(input[1]))
    return { steps: ['ShowNamed ' + input[1]] }
  if (signature === 'hide pause pause enter') return { steps: ['HideNamed'] }
  if (signature === 'show pause') return { steps: ['ShowNamed'] }
  if (signature === 'invert hide') return { steps: ['Invert', 'Hide'] }
  if (signature === 'invert hidept selnone') return { steps: ['HideOtherControls', 'SelNone'] }
  if (signature === 'invert selconnected invert') return { steps: ['DeselectConnectedControls'] }
  if (
    ['move', 'scale1d'].includes(words[0]) &&
    words[1] === 'pause' &&
    words[2] === 'setredrawoff' &&
    words.at(-1) === 'setredrawon'
  ) {
    const points = input.slice(3, -1).map((t) => coordinate(t, view, true))
    if (
      points.length === (words[0] === 'move' ? 2 : 3) &&
      points.every(Boolean) &&
      !points[0].startsWith('@')
    )
      return { steps: [(words[0] === 'move' ? 'Move' : 'Scale1D') + ' ' + points.join(' ')] }
    throw Error('La transformació necessita totes les coordenades vàlides.')
  }
  for (const [from, to] of ordered) {
    const count = from.split(' ').length
    if (words.slice(0, count).join(' ') !== from) continue
    let rest = input.slice(count)
    if (to.startsWith('Polygon') && /^numsides=\d+$/.test(key(rest[0] || ''))) {
      const sides = Number(key(rest[0]).slice(9))
      if (!Number.isSafeInteger(sides) || sides < 3 || sides > 10000)
        throw Error('Nombre de costats de polígon invàlid.')
      rest = ['NumSides=' + sides, ...rest.slice(1)]
    }
    return { input: [to, ...rest] }
  }
  return { input }
}
