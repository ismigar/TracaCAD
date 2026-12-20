import {scriptedUndoSelected, selectedUndoHistory} from './cad-undo-selected.js'
import {inspectCurveEdge,orientCurveToEdge,previewOrientedCurve} from './cad-orient-curve-edge.js'
import { isClippingWidget, needsClippingSliceKernel } from './cad-clipping.js'
import { getGoldSolidKernel, loadGoldSolidKernel } from './gold-solid-kernel.js'
import { printDisplayOption } from './cad-print-display.js'
import {editTextureChannels} from './texture-channels.js'
import {mergeRenderMaterials,removeNativeRenderContents} from './render-merge.js'
import {arcBlendAdjusting,arcBlendClick,arcBlendMove,previewArcBlend} from './cad-arc-blend.js'
import {selectedSymmetryCurve} from './cad-nurbs-symmetry.js'
import {bevelAmountAt,pickNetEdge} from './cad-subd-next.js'
import {rui17Commands,rui17Queries,rui17Transparent,execute17} from './cad-rui17.js'
import {promptBlockInsertion20} from './cad-workflow20.js'
import {referenceCommands20,makeReference20,referencePoint20} from './cad-pointreference20.js'
import {beginKnifeDisplay20} from './cad-subd-knife20.js'
import {softCommands,executeSoft,measureExtra} from './cad-soft-edit.js'
import {topologyCommands,executeTopology,rebuildNativeEdges} from './cad-brep-topology.js'
import { divideSurfaceCreases } from './cad-divide-creases.js'
import {changeSurfaceSeam,inspectSurfaceSeam} from './cad-surface-seam.js'
import {pointEditCommands,executePointEdit} from './cad-point-edit.js'
import {rebuildCommands,executeRebuild} from './cad-rebuild.js'
import {morphCommands,executeMorph} from './cad-space-morph.js'
import {extendCommands,executeExtend} from './cad-extend.js'
import {polyCommands,executePoly} from './cad-polyhedral.js'
import {tangentCommands,executeTangents} from './cad-tangent-tools.js'
import {cuttingCommands,executeCutting} from './cad-cutting.js'
import {surfaceAnalysisCommands} from './cad-surface-analysis.js'
import { modelingOption } from './cad-modeling-options.js'
import { network15, isPointGrid, executeSurface15 } from './cad-network-surfaces.js'
import { viewExtraNames } from './cad-view-extra.js'
import { refinementCommands, executeRefinement } from './cad-nurbs-refinement.js'
import { transform15, executeTransform15 } from './cad-transform-extra.js'
import { projectCommands, executeProjection } from './cad-projection.js'
import { mesh15, executeMesh15 } from './cad-mesh-advanced.js'
import { annotationCommands, createAnnotation } from './cad-annotations.js'
import { selection15, runSelect15 } from './cad-select.js'
import { massCommands, executeMass } from './cad-mass.js'
import { flipObjects } from './gold-geometry.js'
import { pipeCommands, executePipe } from './cad-pipes.js'
import { conicCommands, executeConic } from './cad-conics.js'
import { overlayCommands } from './cad-overlay.js'
import { meshEditCommands, meshEditOption, executeMeshEdit } from './cad-mesh-edit.js'
import { arrayCommands, arrayOption, executeArray } from './cad-arrays.js'
import {
  nativeSubdCommands,
  nativeSubdOption,
  prepareNativeSubD,
  convertNativeSubD,
  commitNativeSubD,
} from './cad-native-subd.js'
import { planes, V, rectangle, numberText } from './math.js'
import { booleanMesh } from './boolean.js'
import { cadCommands, executeCAD } from './cad-tools.js'
import { primitiveCommands, createPrimitive, previewPrimitive, primitiveUsesFreePoint } from './cad-primitives.js'
import { extraEditCommands, executeExtraEdit } from './cad-transform.js'
import {
  objectCommands,
  executeObjectCommand,
  selectionActions,
  selectByCommand,
} from './object-commands.js'
import { jewelryCommands, createJewelry, measureJewelry, jewelryQueries } from './jewelry.js'
import { subdCommands, executeSubD } from './cad-subd.js'
import { aidActions, viewportCommands } from './cad-viewport.js'
import {
  meshPrimitiveCommands,
  meshPrimitiveOption,
  createMeshPrimitive,
} from './cad-mesh-primitives.js'
import { faceCommands, faceToolOption, executeFaceTool, findBadFaces } from './cad-face-tools.js'
import {
  queryCommands,
  documentCommands,
  queryObjects,
  executeDocumentTool,
} from './cad-document-tools.js'
import { curveEditCommands, curveOption, executeCurveEdit } from './cad-curve-edit.js'
import { surfaceEditCommands, surfaceOption, executeSurfaceEdit } from './cad-surface-edit.js'
import { railCommands, executeRail } from './cad-rails.js'
import { workspaceActions, workspacePrompts } from './cad-rui-workspace.js'
import { renderDocumentCommands } from './cad-document19.js'
import { pointCloudCommands, executePointCloud } from './cad-cloud.js'
import { cloudSectionDefaults, cloudContourDefaults, executeCloudSection, executeCloudContour, isCloudSectionCommand } from './cad-cloud-section.js'
import { dimensionCommands, createDimension } from './cad-dimensions.js'
import { namedConstructionFrames } from './cad-object-cplanes.js'
import { infinitePlaneCommand, infinitePlaneModes, infinitePlane, executeInfinitePlane } from './cad-infinite-plane.js'

const p = (label) => ({ type: 'point', label }),
  n = (label, measure) => ({ type: 'number', label, measure })
const start = p('Primer punt'),
  end = p('Segon punt'),
  center = p('Centre'),
  corner = p('Primer vèrtex'),
  opposite = p('Vèrtex oposat')
const radius = n('Radi', 'radius'),
  height = n('Alçada', 'height'),
  angle = n('Angle en graus', 'angle')
const isCloudSample = entry => entry?.kind === 'Point' || entry?.kind === 'PointSet'
const clippingWidgetSelection = ['SaveClippingSectionViews', 'ViewClippingSections', 'ExtractClippingSections', 'ExtractClippingSlices']
function needsGeometryKernel(cmd) {
  return (
    Object.hasOwn(rui17Commands,cmd) || ['NamedCPlaneSave','NamedCPlaneRestore'].includes(cmd) || Object.hasOwn(topologyCommands,cmd) || Object.hasOwn(pointEditCommands,cmd) || Object.hasOwn(rebuildCommands,cmd) || Object.hasOwn(morphCommands,cmd) || Object.hasOwn(polyCommands,cmd) || Object.hasOwn(surfaceAnalysisCommands,cmd) || Object.hasOwn(dimensionCommands, cmd) ||
    cmd==='Bounce' || Object.hasOwn(annotationCommands, cmd) ||
    Object.hasOwn(massCommands, cmd) ||
    ['RemovePerFaceColors', 'CollapseMeshEdge', 'SwapMeshEdge'].includes(cmd)
  )
}
const expandedCadCommands = {
  ...rui17Commands,
  ...surfaceAnalysisCommands,
  ...cuttingCommands,
  ...tangentCommands,
  ...softCommands,
  ...topologyCommands,
  ...pointEditCommands,
  ...rebuildCommands,
  ...morphCommands,
  ...extendCommands,
  ...polyCommands,
}
export const commands = {
  InfinitePlane: infinitePlaneCommand,
  Point: ['Punt', 'Dibuix', [p('Posició del punt')]],
  Points: ['Sèrie de punts', 'Dibuix', []],
  Lines: ['Segments de línia consecutius', 'Dibuix', []],
  Line: ['Línia', 'Dibuix', [start, end]],
  Polyline: ['Polilínia', 'Dibuix', []],
  Curve: ['Corba NURBS', 'Dibuix', []],
  Arc: ['Arc de tres punts', 'Dibuix', [start, p('Punt sobre l’arc'), p('Punt final')]],
  Rectangle: ['Rectangle', 'Dibuix', [corner, opposite]],
  Circle: ['Cercle', 'Dibuix', [center, radius]],
  Box: ['Caixa', 'Sòlids', [corner, opposite, height]],
  Sphere: ['Esfera', 'Sòlids', [center, radius]],
  Cylinder: ['Cilindre', 'Sòlids', [center, radius, height]],
  ExtrudeCrv: ['Extrusió de corbes', 'Superfícies', [height], 1],
  Loft: ['Superfície reglada', 'Superfícies', [], 2],
  Revolve: ['Revolució', 'Superfícies', [p('Inici de l’eix'), p('Final de l’eix'), angle], 1],
  MoveIncrementX: ['Desplaçament incremental en X', 'Transformació', [], 1],
  Move: ['Mou', 'Transformació', [p('Punt base'), p('Punt de destinació')], 1],
  Copy: ['Copia', 'Transformació', [p('Punt base'), p('Punt de destinació')], 1],
  Rotate: ['Gira', 'Transformació', [center, angle], 1],
  Scale: ['Escala', 'Transformació', [center, n('Factor d’escala', 'factor')], 1],
  Mirror: ['Simetria', 'Transformació', [p('Primer punt de l’eix'), p('Segon punt de l’eix')], 1],
  MeshBooleanUnion: ['Unió de malles', 'Malles', [], 2],
  MeshBooleanDifference: ['Diferència de malles', 'Malles', [], 2],
  MeshBooleanIntersection: ['Intersecció de malles', 'Malles', [], 2],
  Delete: ['Elimina', 'Edició', [], 1],
  Distance: ['Mesura distància', 'Anàlisi', [start, end]],
  ...cadCommands,
  ...primitiveCommands,
  ...extraEditCommands,
  ...objectCommands,
  ...jewelryCommands,
  ...subdCommands,
  ...nativeSubdCommands,
  ...viewportCommands,
  ...meshPrimitiveCommands,
  ...faceCommands,
  ...queryCommands,
  ...documentCommands,
  ...dimensionCommands,
  ...pointCloudCommands,
  ...railCommands,
  ...surfaceEditCommands,
  ...arrayCommands,
  ...meshEditCommands,
  ...curveEditCommands,
  ...workspacePrompts,
  ...referenceCommands20,
  ...conicCommands,
  ...overlayCommands,
  ...expandedCadCommands,
  ...pipeCommands,
  ...massCommands,
  ...selection15,
  ...annotationCommands,
  ...mesh15,
  ...projectCommands,
  ...transform15,
  ...refinementCommands,
  ...network15,
  Flip: ['Inverteix la direcció dels objectes', 'Transformació', [], 1],
}
const aliases = {
  linia: 'Line',
  polilinia: 'Polyline',
  corba: 'Curve',
  extrude: 'ExtrudeCrv',
  extrudecrv: 'ExtrudeCrv',
  extrusio: 'ExtrudeCrv',
  cub: 'Box',
  cercle: 'Circle',
  esfera: 'Sphere',
  cilindre: 'Cylinder',
  mou: 'Move',
  copia: 'Copy',
  gira: 'Rotate',
  escala: 'Scale',
  unio: 'MeshBooleanUnion',
  diferencia: 'MeshBooleanDifference',
  interseccio: 'MeshBooleanIntersection',
  desfes: 'Undo',
  refes: 'Redo',
  desa: 'Save',
  nou: 'New',
  obre: 'Open',
  selecciona: 'Select',
  elimina: 'Delete',
  encaixa: 'ZoomExtents',
  zoomextentsall: 'ZoomExtents',
  z: 'ZoomExtents',
  fit: 'ZoomExtents',
  selall: 'SelAll',
  selnone: 'SelNone',
  finestra: 'MaxViewport',
  fourview: '4View',
  ajuda: 'Help',
  history: 'History',
  commandhistory: 'History',
}
export const viewActions = [
  ...['World', 'CPlane'].flatMap((frame) =>
    ['Top', 'Bottom', 'Right', 'Left', 'Front', 'Back'].map((dir) => 'View' + frame + dir),
  ),
  'ViewWorldPerspective',
  'ZoomActiveExtents',
  'ZoomSelected',
  'ZoomAllSelected',
  'WireframeAll',
  'ShadedAll',
]
const viewSelectionCommands=['UndoSelection','RedoSelection','ClearUndoSelection','SelVisible']
const immediate = [
  ...viewSelectionCommands,
  ...viewExtraNames,
  'Select',
  'PointsOn',
  'PointsOff',
  'Undo',
  'Redo',
  'SelAll',
  'SelNone',
  'ZoomExtents',
  'MaxViewport',
  '4View',
  'Wireframe',
  'Shaded',
  'Save',
  'SaveAs',
  'Open',
  'New',
  'Help',
  'History',
  'Grasshopper',
  'Grasshopper2',
  'Connectors',
  'Import',
  'Export',
  'Render',
  'Cancel',
  'SculptBrush',
  'SurfaceGemGuide',
  'SurfaceProngGuide',
  ...aidActions,
  ...workspaceActions,
  ...viewActions,
  ...selectionActions,
]
const isNurbsSymmetry=cmd=>cmd==='Symmetry'||cmd==='SymmetryCrv'
const normalize = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^[_-]+/, '')
for (const [cmd, [label]] of Object.entries(commands)) {
  aliases[normalize(cmd)] = cmd
  aliases[normalize(label)] = cmd
}
for (const cmd of immediate) aliases[normalize(cmd)] = cmd
aliases.iplane = aliases.ip = 'InfinitePlane'
export const isKnownCommand = (name) => Object.hasOwn(aliases, normalize(name))
// Imported shortcuts installed before these tools were introduced keep their spelling.
// The CAD interpreter still accepts the native command and its underscore-prefixed name.
export function canKeepExtensionAlias(name) {
  const cmd = aliases[normalize(name)]
  return Object.hasOwn(expandedCadCommands, cmd) || Object.hasOwn(nativeSubdCommands, cmd) || viewSelectionCommands.includes(cmd)
}
const variable = (cmd) => ['Polyline', 'Curve', 'Points', 'Lines', 'InterpCrv'].includes(cmd)
const closable = (cmd) => ['Polyline', 'Lines'].includes(cmd)
const solidOps = {
  MeshBooleanUnion: 'union',
  MeshBooleanDifference: 'difference',
  MeshBooleanIntersection: 'intersection',
}

const planeTrim = cmd => cmd==='Trim'||cmd==='MeshTrim'
const acceptsPlaneReference = cmd => planeTrim(cmd)||['Split','MeshSplit','IntersectTwoSets','Bounce'].includes(cmd)
const planeReference = c => c && acceptsPlaneReference(c.cmd) && c.collect===(planeTrim(c.cmd)||c.cmd==='Bounce')
const planeGuides = c => (c?.temporaryPlanes || []).map(({corners})=>[...corners,corners[0]])
const referenceType = (spec) => ['object', 'objects','hit'].includes(spec?.type)
const guid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const needsPair = (cmd) => cmd === 'Loft' || Object.hasOwn(solidOps, cmd)

export class CommandLine {
  constructor(model, manifold, hooks) {
    this.model = model
    this.manifold = manifold
    if (manifold) model.manifold = manifold
    this.h = hooks
    this.current = null
  }
  cancel(log = false, restore = log) {
    if (this.current && log) this.h.notice('Ordre cancel·lada.')
    for (let c=this.current;c;c=restore?null:c.suspended) {
      c.restoreKnife?.()
      c.closeNamedPlanePicker?.()
    }
    this.current = restore ? this.current?.suspended || null : null
    this.h.guide(planeGuides(this.current))
    this.h.update()
  }
  finishCommand(restore = false) {
    const alert=this.current?.alert
    this.cancel(false,restore)
    this.h.alerter?.complete(alert)
  }
  immediateCommand(cmd, run) {
    const ticket=cmd==='Render' ? null : this.h.alerter?.begin(cmd)
    const result=run()
    if (ticket && result?.then) Promise.resolve(result).then(value=>{
      if (value!==false) this.h.alerter.complete(ticket)
    },()=>{})
    else if (result!==false) this.h.alerter?.complete(ticket)
  }
  start(raw, deferFinish = false) {
    let transparent = raw.startsWith("'")
    if (transparent) raw = raw.slice(1)
    const cmd = scriptedUndoSelected(raw) ? 'UndoSelectedCount' : aliases[normalize(raw)]
    const temporaryPlane = cmd==='InfinitePlane' && planeReference(this.current)
    if (cmd==='InfinitePlane' && acceptsPlaneReference(this.current?.cmd) && !temporaryPlane)
      throw Error('Pots afegir un pla temporal quan l’ordre demani els objectes de referència.')
    if (temporaryPlane) transparent=true
    if (Object.hasOwn(referenceCommands20,cmd)) {
      const c=this.current,spec=c?.cfg[2][c.args.length]
      if (!c || c.collect || !(variable(c.cmd) || spec?.type==='point' || spec?.type==='polyline'))
        throw Error('Inicia una ordre que demani un punt abans de triar aquesta referència.')
      transparent=true
    }
    if (!cmd)
      throw Error('Ordre desconeguda «' + raw + '». Obre el catàleg d’eines per veure les ordres.')
    if (cmd === 'Cancel') {
      this.cancel(true)
      return
    }
    if (
      transparent && !temporaryPlane &&
      ![
        ...rui17Transparent,
        ...rui17Queries,
        ...Object.keys(referenceCommands20),
        ...viewSelectionCommands,
        ...viewExtraNames,
        ...viewActions,
        ...aidActions,
        ...workspaceActions,
        ...Object.keys(overlayCommands),
        ...Object.keys(selection15),
        ...Object.keys(workspacePrompts),
        ...Object.keys(viewportCommands),
        ...Object.keys(queryCommands),
        ...selectionActions,
        'ZoomExtents',
        'Wireframe',
        'Shaded',
        'SelAll',
        'SelNone',
        'MaxViewport',
        '4View',
      ].includes(cmd)
    )
      throw Error('Aquesta ordre no es pot executar dins d’una altra.')
    if (!transparent) this.cancel()
    if(viewSelectionCommands.includes(cmd)){if(!this.h.selectionCommand)throw Error('La selecció de la vista no està disponible.');this.immediateCommand(cmd,()=>this.h.selectionCommand(cmd));this.h.update();return}
    if (selectionActions.includes(cmd)) {
      this.immediateCommand(cmd,()=>this.h.select(selectByCommand(this.model, cmd, this.h.ids())))
      this.h.update()
      return
    }
    if (immediate.includes(cmd)) {
      this.immediateCommand(cmd,()=>this.h.action(cmd))
      return
    }
    if (!transparent) this.last = cmd
    const cfg = commands[cmd]
    const selection = this.h.ids()
    let ids = selection
    if (clippingWidgetSelection.includes(cmd)) ids = selection.filter(id=>isClippingWidget(this.model,id))
    if (isCloudSectionCommand(cmd)) ids = this.cloudSectionSelection(selection)
    if (ids.length !== selection.length) this.h.select(ids)
    const need = cfg[3] || 0
    this.current = {
      cmd,
      alert:renderDocumentCommands.includes(cmd) ? null : this.h.alerter?.begin(cmd),
      suspended: transparent ? this.current : null,
      temporaryPlane,
      args: [],
      view: this.h.view(),
      cfg,
      sides: 6,
      solidOptions:
        Object.hasOwn(meshEditCommands, cmd) ||
        Object.hasOwn(arrayCommands, cmd) ||
        Object.hasOwn(surfaceEditCommands, cmd)
          ? {}
          : null,
      advancedOptions:
        Object.hasOwn(rui17Commands,cmd) || isCloudSectionCommand(cmd) || isPointGrid(cmd) ||
        Object.hasOwn(refinementCommands, cmd) ||
        Object.hasOwn(transform15, cmd) ||
        Object.hasOwn(mesh15, cmd) ||
        Object.hasOwn(selection15, cmd) ||
        Object.hasOwn(pipeCommands, cmd) ||
        Object.hasOwn(conicCommands, cmd) ||
        Object.hasOwn(overlayCommands, cmd) || Object.hasOwn(surfaceAnalysisCommands,cmd) || Object.hasOwn(cuttingCommands,cmd) || Object.hasOwn(tangentCommands,cmd) || Object.hasOwn(polyCommands,cmd) || Object.hasOwn(extendCommands,cmd) || Object.hasOwn(morphCommands,cmd) || Object.hasOwn(rebuildCommands,cmd) || Object.hasOwn(pointEditCommands,cmd) || Object.hasOwn(topologyCommands,cmd) || Object.hasOwn(softCommands,cmd)
          ? {}
          : null,
      nativeOptions: Object.hasOwn(nativeSubdCommands, cmd) ? {} : null,
      curveOptions: Object.hasOwn(curveEditCommands, cmd) ? {} : null,
      meshOptions: Object.hasOwn(meshPrimitiveCommands, cmd) ? {} : null,
      faceOptions: Object.hasOwn(faceCommands, cmd) ? {} : null,
      subdFaces: cmd === 'SubDBox' ? [2, 2, 2] : undefined,
      collect: (cmd === 'ClippingSectionsWorld' && ids.length === 0) ||
        (need > 0 && (ids.length < need || (needsPair(cmd) && ids.length !== 2) ||
          (cmd === 'SrfSeam' && ids.length !== 1))),
    }
    if (cmd === 'PointCloudSection') {
      this.current.advancedOptions = {...cloudSectionDefaults,...this.cloudSectionOptions}
    } else if (cmd === 'PointCloudContour') {
      this.current.advancedOptions = {...cloudContourDefaults,...this.cloudContourOptions,mode:'boundingbox'}
    }
    if (isCloudSectionCommand(cmd) && ids.length) this.current.inputIds = [...ids]
    if (cmd === 'RemapCPlane') {
      this.current.remapSource = structuredClone(this.h.axes?.(this.current.view) || planes[this.current.view])
      this.current.advancedOptions.copy = this.remapCopy ?? 'no'
    }
    if(isNurbsSymmetry(cmd)){const picked=selectedSymmetryCurve(this.model,ids);if(picked)this.current.args.push(picked)}
    if(cmd==='Knife'||cfg[2].some(s=>s.type==='netedges'))this.current.restoreKnife=beginKnifeDisplay20(this.h.rui18?.()?.views)
    if (!this.current.collect && (cfg[2].some(referenceType) || cmd==='Bounce'))
      this.current.inputIds = need > 0 ? [...ids] : []
    if (
      (needsGeometryKernel(cmd) || cmd==='ExtractBadSrf' || this.current.nativeOptions) &&
      !this.model.subdKernel &&
      this.h.warmKernel
    )
      this.current.kernelReady = Promise.resolve(this.h.warmKernel()).catch(() => null)
    if (this.current.collect && ((needsPair(cmd) && ids.length > 2) || cmd==='SrfSeam')) this.h.select([])
    if (cmd==='SrfSeam' && !this.current.collect) {
      try { this.setSurfaceSeam(ids[0]) } catch (error) {
        this.cancel()
        throw error
      }
    }
    this.h.log(cmd === 'UndoSelectedCount' ? '-UndoSelected' : cmd)
    if (cmd==='UndoSelectedCount' && !this.current.collect && !this.prepareSelectedUndo(ids)) return
    if (!deferFinish && !this.current.collect && !variable(cmd) && !cfg[2].length) this.finish()
    else this.h.update()
  }
  prepareSelectedUndo(ids) {
    try {
      const history=selectedUndoHistory(this.model,ids)
      if (history.records.length) {
        this.current.advancedOptions.undoHistory=history
        this.current.inputIds=[...ids]
        history.records.forEach((row,index)=>this.h.log((index+1)+'. '+row.label))
        return true
      }
      this.finishCommand()
      this.h.notice('La selecció no té canvis a l’historial.')
      return false
    } catch (error) {
      this.cancel()
      throw error
    }
  }
  prompt() {
    const c = this.current
    if (!c) return 'Escriu una ordre'
    if (c.nativeReady && ['ApplySurfaceMapping','RemoveMappingChannel','ApplyOCSMapping','ApplyCustomMapping','MatchMapping','ExtractCustomMappingObject'].includes(c.cmd)) return 'Actualitzant els canals de textura…'
    if (c.cmd==='OrientCrvToEdge') {
      if (c.edgeSubcurve && !c.args.length) return c.edgeSegmentStart ? 'Clica l’altre extrem del tram' : 'Clica el primer extrem del tram'
      if (c.args.length===2) return c.cfg[2][2].label+' · Copy, FlipSurface, ReverseCurve'+(c.edgeCopies?' · Retorn per acabar':'')
      if (!c.args.length) return c.cfg[2][0].label+' · SubCrv per triar un tram'
    }
    if (c.nativeReady && c.cmd==='SrfSeam') return 'Movent la costura de la superfície…'
    if (c.cmd==='SrfSeam' && c.collect) return 'Selecciona una superfície tancada'
    if (c.cmd==='SrfSeam' && !c.collect && c.surfaceSeam?.closed===3)
      return c.cfg[2][0].label + ' · U, V o Both'
    if (c.cmd==='DivideAlongCreases') {
      if (c.nativeReady) return 'Dividint les superfícies…'
      const kinks=c.advancedOptions.splitatkinks??'yes', tangents=c.advancedOptions.splitattangents??'no'
      return 'Selecciona superfícies i prem Retorn · SplitAtKinks='+kinks+' · SplitAtTangents='+tangents
    }
    if (c.nativeReady && c.cmd==='RebuildEdges') return 'Reconstruint les arestes…'
    if (c.nativeReady && c.cmd==='RenderMergeIdenticalMaterials') return 'Fusionant els materials…'
    if (c.nativeReady && c.cmd === 'RemapCPlane') return 'Llegint el pla de la vista desada…'
    if (c.nativeReady) return 'Construint la geometria SubD…'
    if (c.loadingNet) return 'Carregant la xarxa de control…'
    if (c.waitingKernel) return c.cmd==='ExtractClippingSlices' ? 'Carregant el nucli de talls 3DM…' : 'Carregant el nucli 3DM per crear la cota…'
    if (c.dimensionChain) return 'Punt següent de la cota contínua · Retorn per acabar'
    if(c.cfg[2][c.args.length]?.type==='holeHits')return c.cfg[2][c.args.length].label+' · '+(c.holeHits?.length||0)+' punts'
    if(c.cfg[2][c.args.length]?.type==='netedges')return c.cfg[2][c.args.length].label+' · '+(c.netEdges?.picked.size||0)+' seleccionades'
    if (c.cfg[2][c.args.length]?.type === 'faces') {
      const qty = c.faces ? [...c.faces.values()].reduce((n, s) => n + s.size, 0) : 0
      return (
        'Clica les cares i prem Retorn' +
        (qty ? ' · ' + qty + ' seleccionades' : ' · Amb un objecte seleccionat, pots escriure 1,3-5')
      )
    }
    if (c.collect && c.cmd === 'ClippingSectionsWorld')
      return 'Selecciona els objectes · Retorn sense selecció per seccionar tot el model'
    if (isCloudSectionCommand(c.cmd)) {
      if (c.collect) return 'Selecciona punts o núvols de punts i prem Retorn'
      if (c.cmd === 'PointCloudContour') {
        const label = c.args.length && c.advancedOptions.mode==='range'
          ? 'Final de l’interval de contorns' : c.cfg[2][c.args.length].label
        return label+' · Mode, ContourDistance, CreateSpline, CreatePolyline, Type, MaximumPointDistanceToPlane, MinimumInterPointDistance, SplineFittingTolerance'
      }
      return (c.args.length ? 'Final de la secció' : 'Inici de la secció · Retorn per acabar') +
        ' · CreateSpline, CreatePolyline, Type, MaximumPointDistanceToPlane, MinimumInterPointDistance, SplineFittingTolerance'
    }
    if (c.cmd === 'ExtractClippingSections')
      return 'Selecciona els plans de retall · Curves, Hatches, Group · Retorn per extreure'
    if (c.cmd === 'ExtractClippingSlices')
      return 'Selecciona els plans de retall · UseClippingPlaneDepth, Thickness, Location, Group · Retorn per extreure'
    if (c.cmd === 'ViewClippingSections') {
      if (c.collect) return 'Selecciona els plans de retall o escriu All · Retorn per continuar'
      const step = c.sectionDestinations?.length || 0
      return c.cfg[2][0].label + ' · ' + (step + 1) + '/' + (c.inputIds || this.h.ids()).length +
        ' · Clip, ClearOtherSections, SetView, SetCPlane'
    }
    if (c.cmd === 'Bounce' && c.collect) return 'Selecciona les superfícies reflectores o escriu IP · Retorn per continuar'
    if (c.cmd === 'Bounce' && c.bounceObject) return 'Clica l’extrem inicial de la corba recta'
    if (c.collect && planeTrim(c.cmd))
      return 'Selecciona els talladors o escriu IP · Retorn per retallar'
    if (planeReference(c))
      return c.cfg[2][c.args.length].label+' · IP per afegir un pla temporal'
    if (c.collect)
      return (
        (needsPair(c.cmd)
          ? 'Selecciona dos objectes en ordre'
          : c.cmd === 'Join'
            ? 'Selecciona almenys dues corbes'
            : 'Selecciona els objectes') + ' · Retorn per continuar'
      )
    if (c.cmd==='InfinitePlane' && c.infinitePlaneMode==='namedcplane')
      return c.namedPlanePicker==='selectinviewport'
        ? 'Selecciona un pla desat a la vista o escriu-ne el nom'
        : 'Nom del pla desat · SelectInViewport, SelectFromList'
    if (c.cmd === 'InfinitePlane' && !c.infinitePlaneMode)
      return c.cfg[2][0].label + ' · 3Point, Vertical, ThroughPoint, AroundCurve, NamedCPlane, CPlaneXY, CPlaneYZ, CPlaneZX, WorldXY, WorldYZ, WorldZX'
    if (c.cmd === 'RemapCPlane')
      return c.remapMode ? 'Nom de la destinació' :
        c.cfg[2][0].label + ' · Copy=' + (c.advancedOptions.copy === 'yes' ? 'Yes' : 'No')
    if (variable(c.cmd))
      return c.args.length
        ? 'Punt següent · Retorn per acabar' + (closable(c.cmd) ? ' · Close per tancar' : '')
        : 'Primer punt de control'
    const spec = c.cfg[2][c.args.length]
    return (spec?.label || '') + (c.cmd === 'Revolve' && c.args.length === 2 ? ' <360>' : '')
  }
  setSurfaceSeam(id, directions) {
    const c = this.current
    const surface = inspectSurfaceSeam(this.model,id,directions)
    c.inputIds = [id]
    c.surfaceSeam = surface
    this.h.guide(surface.guides)
  }
  cloudSectionSelection(selection) {
    const samples = new Set(this.model.entries().filter(isCloudSample).map(entry=>entry.id))
    return selection.filter(id=>samples.has(id))
  }
  enter() {
    const c = this.current
    if (!c) {
      if (this.last) this.start(this.last)
      return
    }
    if (c.waitingKernel || c.nativeReady) return
    if (c.loadingNet){c.confirmNet=true;return}
    if (c.cmd==='OrientCrvToEdge' && c.edgeCopies && c.args.length===2) {this.finishCommand();return}
    if (c.dimensionChain) {
      this.cancel()
      return
    }
    if (c.faces?.size) {
      this.feed(new Map([...c.faces].map(([id, faces]) => [id, [...faces]])))
      return
    }
    if (c.collect) {
      const selection = this.h.ids()
      const ids = isCloudSectionCommand(c.cmd) ? this.cloudSectionSelection(selection) : selection
      const virtual = planeTrim(c.cmd) || c.cmd==='Bounce' ? c.temporaryPlanes?.length || 0 : 0
      if (ids.length+virtual < c.cfg[3] || (needsPair(c.cmd) && ids.length !== 2))
        throw Error('Completa la selecció abans de continuar.')
      if (c.cmd==='SrfSeam') {
        if (ids.length !== 1) throw Error('Selecciona una sola superfície tancada.')
        this.setSurfaceSeam(ids[0])
      }
      c.collect = false
      if (c.cmd==='UndoSelectedCount' && !this.prepareSelectedUndo(ids)) return
      if (c.cfg[2].some(referenceType) || isCloudSectionCommand(c.cmd) || c.cmd==='Bounce') c.inputIds = [...ids]
      if (c.pending) {
        const pending = c.pending
        c.pending = null
        this.input(pending)
      } else if (!c.cfg[2].length) this.finish()
      else this.h.update()
    } else if (c.cmd === 'PointCloudSection' && !c.args.length) {
      this.finishCommand()
    } else if (['ExtractClippingSections','ExtractClippingSlices','RebuildEdges','DivideAlongCreases'].includes(c.cmd)) {
      this.finish()
    } else if (c.cmd === 'ViewClippingSections') {
      this.sectionViewport(c, this.h.view())
    } else if(c.cfg[2][c.args.length]?.type==='holeHits'){
      if(!c.holeHits?.length)throw Error('Tria la vora d’un forat.')
      this.feed(c.holeHits)
    } else if(c.cfg[2][c.args.length]?.type==='netedges'){
      if(!c.netEdges?.picked.size)throw Error('Selecciona almenys una aresta i prem Retorn.')
      this.h.guide([]);this.feed(c.netEdges);c.netEdges=null
    } else if(c.cfg[2][c.args.length]?.type==='polyline'){if((c.polyPoints||[]).length<(c.cfg[2][c.args.length].minimum||2))throw Error('Falten punts per acabar la selecció.');const pts=c.polyPoints;c.polyPoints=null;c.args.push(pts);if(c.args.length===c.cfg[2].length)this.finish();else{this.h.guide([]);this.h.update()}
    } else if (c.cfg[2][c.args.length]?.type === 'objects') {
      if (!c.objects?.size && !c.temporaryPlanes?.length && !c.cfg[2][c.args.length].optional)
        throw Error('Selecciona els objectes de la segona llista i prem Retorn.')
      this.feed([...(c.objects || [])])
      c.objects = null
    } else if (planeTrim(c.cmd) && c.temporaryPlanes?.length) this.finishCommand()
    else if (variable(c.cmd)) this.finish()
    else if (c.cmd==='PrintDisplay'){c.args.push(c.printDisplayOptions||[]);this.finish()}
    else if (c.cfg[2][c.args.length]?.optional) this.finish()
    else if (c.cmd === 'Revolve' && c.args.length === 2) this.feed(360)
    else throw Error('Falta indicar «' + this.prompt() + '».')
  }
  usesOrtho() {
    const c = this.current
    return !c || !primitiveUsesFreePoint(c.cmd, c.args.length)
  }
  base() {
    return this.current?.pointReference?.base || this.current?.args.filter(Array.isArray).at(-1) ||
      (this.current?.cmd==='From' ? this.current.suspended?.pointReference?.base : undefined)
  }
  typedPoint(s) {
    const worldInput = this.current?.cmd==='InfinitePlane' && /^w/i.test(s)
    if (worldInput) s=s.slice(1)
    const relative = s.startsWith('@'),
      str = relative ? s.slice(1) : s,
      values = str.split(',').map((x) => x.trim())
    if (values.length < 2 || values.length > 3 || values.some((x) => !x || !Number.isFinite(Number(x))))
      throw Error('Escriu les coordenades com x,y o x,y,z.')
    const xyz = values.map(Number)
    if (worldInput) return [xyz[0],xyz[1],xyz[2]??0]
    const ax = this.h.axes?.(this.current.view) || planes[this.current.view]
    const world = xyz.length === 3 ? xyz : V.add(V.mul(ax.x, xyz[0]), V.mul(ax.y, xyz[1]))
    if (relative) return V.add(this.base() || ax.origin || [0, 0, 0], world)
    return xyz.length === 2 && ax.origin ? V.add(ax.origin, world) : world
  }
  input(line) {
    const tokens = line.trim().match(/"[^"]*"|[^\s"]+/g) || []
    if (!tokens.length) {
      this.enter()
      return
    }
    const current = this.current
    if (
      current &&
      !current.collect &&
      current.cfg[2][current.args.length]?.type === 'text' &&
      !['SplitSurfaceIso', 'ExtractIsoCurve', 'PrintDisplay'].includes(current.cmd) &&
      tokens.length > 1 &&
      tokens.every((token) => /^[\p{L}\p{M}\p{N}_.-]+$/u.test(token))
    ) {
      this.feed(line.trim())
      return
    }
    let deferredCommand
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index]
      const c = this.current
      if ((['ClippingPlaneProperties', 'ExtractClippingSections', 'ExtractClippingSlices', 'PointCloudSection', 'PointCloudContour', 'RebuildEdges','DivideAlongCreases','Bounce','OrientCrvToEdge','UndoSelectedCount'].includes(c?.cmd) ||
          c?.temporaryPlanes?.length) && /^_?enter$/i.test(token)) {
        this.enter()
        continue
      }
      if (['SaveClippingSectionViews', 'ViewClippingSections'].includes(c?.cmd)) {
        if (/^_?all$/i.test(token)) {
          if (c.sectionDestinations?.length) throw Error('Acaba de triar les vistes dels plans seleccionats.')
          const clips = this.model.entries().filter((entry) => entry.kind === 'ClipPlane' && entry.visible)
          if (!clips.length) throw Error('El model no conté cap pla de retall visible.')
          this.h.select(clips.map((entry) => entry.id))
          c.collect = false
          this.h.update()
          continue
        }
        if (/^_?enter$/i.test(token)) {
          this.enter()
          continue
        }
        if (c.cmd === 'ViewClippingSections' && !c.collect && !token.includes('=')) {
          const label = token.replace(/^_/, '').replace(/^"|"$/g, '').toLocaleLowerCase()
          const views = this.h.rui18?.()?.views?.views || []
          const destination = views.find(view => [view.name, view.title.textContent]
            .some(name => name.toLocaleLowerCase() === label))
          if (destination) {
            this.sectionViewport(c, destination.name)
            continue
          }
        }
      }
      if(c?.cmd==='PrintDisplay'){
        if(/^_?enter$/i.test(token))this.enter()
        else {
          c.printDisplayOptions ||= []
          c.printDisplayOptions.push(printDisplayOption(token))
        }
        continue
      }
      if (c?.cmd==='SynchronizeRenderColors' && /^_?AllLayers$/i.test(token)) {
        this.start('SynchronizeAllLayerColors')
        continue
      }
      if (c?.nativeReady) throw Error('Càlcul en curs. Espera o prem Esc.')
      if (c?.waitingKernel)
        throw Error('S’està preparant el nucli geomètric. Espera que es completi o prem Esc.')
      if (c?.cmd === 'RemapCPlane') {
        const option = /^_?copy=_?(yes|no)$/i.exec(token)
        if (option) {
          this.remapCopy = c.advancedOptions.copy = option[1].toLowerCase()
          this.h.update()
          continue
        }
        if (c.collect && /^_?enter$/i.test(token)) {
          this.enter()
          continue
        }
        if (c.collect && index > 0) {
          c.pending = tokens.slice(index).join(' ')
          return
        }
        if (!c.collect && c.remapMode) {
          const name = token.replace(/^"|"$/g, '')
          if (!name.trim() || name.length > 256 || /^_?enter$/i.test(name))
            throw Error('Indica el nom del pla o de la vista.')
          this.feed({ mode: c.remapMode, name })
          if (/^_?enter$/i.test(tokens[index + 1] || '')) index++
          continue
        }
        if (!c.collect && /^_?(cplane|view)$/i.test(token)) {
          c.remapMode = normalize(token)
          this.h.update()
          continue
        }
      }
      if (c?.cmd==='InfinitePlane' && !c.args.length) {
        const mode=normalize(token)
        if (!c.infinitePlaneMode && Object.hasOwn(infinitePlaneModes,mode)) {
          c.infinitePlaneMode=mode
          c.cfg=[...c.cfg]
          c.cfg[2]=infinitePlaneModes[mode]
          if (!c.cfg[2].length) this.finish()
          else this.h.update()
          continue
        }
        if (c.infinitePlaneMode==='namedcplane' && ['selectinviewport','selectfromlist'].includes(mode)) {
          this.selectNamedPlane(c,mode)
          continue
        }
      }
      if (c?.cmd==='Bounce' && !c.collect && !c.args.length && normalize(token)==='object') {
        c.bounceObject=true
        this.h.update()
        continue
      }
      if (c?.cmd==='Bounce' && c.bounceObject) {
        const at=token.indexOf('@'), id=token.slice(0,at)
        if (at<0 || !guid.test(id)) throw Error('Clica la recta o escriu identificador@x,y,z.')
        c.args=[{id,p:this.typedPoint(token.slice(at+1))}]
        this.finish()
        continue
      }
      if (c?.cmd==='SrfSeam' && !c.collect && /^_?(u|v|both)$/i.test(token)) {
        const mode = {u:1,v:2,both:3}[normalize(token)]
        if (c.surfaceSeam?.closed !== 3) throw Error('Aquesta superfície només té una direcció tancada.')
        this.setSurfaceSeam(c.inputIds[0],mode)
        this.h.update()
        continue
      }
      if (c?.cmd==='DivideAlongCreases' && /^_?SplitAt(?:Kinks|Tangents)$/i.test(token)) {
        const name=normalize(token), value=c.advancedOptions[name]??(name==='splitatkinks'?'yes':'no')
        c.advancedOptions[name]=value==='yes'?'no':'yes'
        this.h.update()
        continue
      }
      if (c?.cmd==='OrientCrvToEdge') {
        const name=normalize(token)
        if (name==='subcrv' && !c.args.length) {
          c.edgeSubcurve=true
          this.h.update()
          continue
        }
        if (['copy','flipsurface','reversecurve'].includes(name)) {
          const value=c.advancedOptions[name]??(name==='copy'?'yes':'no')
          c.advancedOptions[name]=value==='yes'?'no':'yes'
          this.h.update()
          continue
        }
      }
      if(c?.cmd==='Symmetry'&&/^_?crv$/i.test(token)){this.start('SymmetryCrv');continue}
      if(c?.cmd==='Reflect'&&!c.collect&&/^_?(flip|xaxis|yaxis|removeexistingreflectsymmetry)$/i.test(token)){
        const option=normalize(token)
        if(option==='removeexistingreflectsymmetry'){c.nativeOptions.removeexistingreflectsymmetry=true;this.h.update();continue}
        if(option==='flip'){c.nativeOptions.flip=!c.nativeOptions.flip;this.h.update();continue}
        if(c.args.length)throw Error('Tria un eix abans de donar el primer punt del pla.')
        c.nativeOptions.axis=option
        const ax=this.h.axes?.(c.view)||planes[c.view],origin=ax.origin||[0,0,0]
        this.feed(origin);this.feed(V.add(origin,option==='xaxis'?ax.x:ax.y));continue
      }
      if(c?.cmd==='Bevel'&&c.cfg[2][c.args.length]?.type==='netedges'&&/^_?(edgeloop|edge)$/i.test(token)){
        c.nativeOptions.edgeLoop=token.toLowerCase().endsWith('loop');this.h.update();continue
      }
      if (c?.cmd === 'Camera' && /^_?(show|hide|toggle)$/i.test(token)) {
        this.feed(normalize(token))
        continue
      }
      if (!c || token.startsWith("'") || (!token.startsWith('"') && aliases[normalize(token)])) {
        const hasOptions = ['ExtractClippingSections', 'ExtractClippingSlices', 'RebuildEdges', 'DivideAlongCreases', 'LoftSections'].includes(aliases[normalize(token)]) &&
          (tokens[index + 1]?.includes('=') || /^_?enter$/i.test(tokens[index + 1] || ''))
        this.start(token, hasOptions)
        if (hasOptions) deferredCommand = this.current
        continue
      }
      if (arcBlendAdjusting(c) && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(token)) {
        const n = Number(token)
        if (!(Number.isFinite(n) && n >= 0)) throw Error('La relació ha de ser positiva o zero.')
        c.advancedOptions.adjustment = { ratio: n }
        previewArcBlend(this.model,c,this.h)
        continue
      }
      if (c.advancedOptions && token.includes('=')) {
        const option = modelingOption(c.cmd, token)
        if (!option) throw Error('Opció no admesa.')
        const key =
          isPointGrid(c.cmd) && ['degree', 'closed'].includes(option.key)
            ? option.key + (c.args.length ? 'v' : 'u')
            : option.key
        c.advancedOptions[key] = option.value
        if (arcBlendAdjusting(c)) previewArcBlend(this.model,c,this.h)
        continue
      }
      if (c.solidOptions && token.includes('=')) {
        const opt =
          meshEditOption(c.cmd, token) || arrayOption(c.cmd, token) || surfaceOption(c.cmd, token)
        if (!opt) throw Error('Opció de l’ordre no admesa.')
        c.solidOptions[opt.key] = opt.value
        continue
      }
      if (c.nativeOptions && token.includes('=')) {
        const option = nativeSubdOption(c.cmd, token)
        if(!option)throw Error('Opció de subdivisió no admesa.')
        c.nativeOptions[option.key] = option.value
        continue
      }
      if (c.curveOptions && token.includes('=')) {
        const option = curveOption(c.cmd, token)
        if (!option) throw Error('Opció de corba no admesa.')
        c.curveOptions[option.key] = option.value
        continue
      }
      if (c.faceOptions && token.includes('=')) {
        const opt = faceToolOption(c.cmd, token)
        if (!opt) throw Error('Opció de cara invàlida.')
        c.faceOptions[opt.key] = opt.value
        continue
      }
      if (c.collect) {
        if (index === 0 || c.pending) throw Error('Selecciona a les vistes i prem Retorn.')
        c.pending = tokens.slice(index).join(' ')
        return
      }
      if (c.meshOptions && token.includes('=')) {
        const opt = meshPrimitiveOption(c.cmd, token)
        if (!opt) throw Error('Opció de malla invàlida.')
        c.meshOptions[opt.key] = opt.value
        continue
      }
      if (c.cmd === 'SubDBox' && !c.args.length && /^[xyz]Count=\d+$/i.test(token)) {
        const count = Number(token.split('=')[1])
        if (count < 1 || count > 3) throw Error('La caixa SubD admet d’1 a 3 cares per eix.')
        c.subdFaces['xyz'.indexOf(token[0].toLowerCase())] = count
        continue
      }
      if (c.cmd.startsWith('Polygon') && !c.args.length && /^NumSides=\d+$/i.test(token)) {
        const sides = Number(token.split('=')[1])
        if (!Number.isSafeInteger(sides) || sides < 3 || sides > 10000)
          throw Error('Nombre de costats invàlid.')
        c.sides = sides
        continue
      }
      if (closable(c.cmd) && ['close', 'tanca'].includes(token.toLowerCase())) {
        if (c.args.length < 3) throw Error('Calen tres punts per tancar la corba.')
        c.args.push(c.args[0])
        this.finish()
        continue
      }
      const spec = c.cfg[2][c.args.length]
      if(spec?.type==='netedges'){const at=token.indexOf('@');if(at<0||!guid.test(token.slice(0,at)))throw Error('Clica una aresta o escriu identificador@x,y,z.');this.pickNet(c,token.slice(0,at),this.typedPoint(token.slice(at+1)))}
      else if(spec?.type==='hit'||spec?.type==='holeHits'){
        const at=token.indexOf('@'),id=token.slice(0,at)
        if(at<0||!guid.test(id))throw Error('Clica l’objecte o escriu identificador@x,y,z.')
        const p=this.typedPoint(token.slice(at+1))
        if(spec.type==='holeHits')this.click(p,c.view,id)
        else this.feed({id,p})
      }
      else if (spec?.type === 'object') this.feed(token)
      else if (spec?.type === 'objects') {
        for (const id of token.split(',')) this.referenceClick(c, id)
      } else if (spec?.type === 'faces') this.feed(token)
      else if (spec?.type === 'text') this.feed(token.startsWith('"') ? token.slice(1, -1) : token)
      else if (c.pointReference?.base && !token.includes(',') && Number.isFinite(Number(token)) && Number(token)>0) {
        c.pointReference.radius=Number(token);this.h.update()
      } else if (variable(c.cmd) || spec?.type === 'point' || token.includes(','))
        this.feed(this.typedPoint(token))
      else {
        const value = Number(token)
        if (!Number.isFinite(value)) throw Error('Cal un número finit.')
        this.feed(value)
      }
    }
    if (deferredCommand === this.current && deferredCommand && !deferredCommand.collect) this.finish()
  }
  async selectNamedPlane(c,mode) {
    const m=this.model,document=m.doc,revision=m.revision
    c.closeNamedPlanePicker?.()
    c.namedPlanePicker=null
    try {
      if (!this.h.namedPlanePicker) throw Error('La selecció visual del pla necessita una vista.')
      if (!m.subdKernel && this.h.warmKernel) {
        c.waitingKernel=true
        this.h.update()
        await this.h.warmKernel()
      }
      if (this.current!==c) return
      if (m.doc!==document || m.revision!==revision) throw Error('El document ha canviat durant l’ordre.')
      const records=namedConstructionFrames(m)
      if (!records.length) throw Error('El document no té plans de construcció desats.')
      c.namedPlanePicker=mode
      c.closeNamedPlanePicker=this.h.namedPlanePicker(mode,records,(name,view)=>{
        if (this.current!==c || c.namedPlanePicker!==mode) return
        if (m.doc!==document || m.revision!==revision) {
          this.cancel(false,c.temporaryPlane)
          throw Error('El document ha canviat durant l’ordre.')
        }
        if (view) c.view=view
        this.feed(name)
      })
    } catch (error) {
      if (this.current===c) this.h.notice(error.message,true)
    } finally {
      if (this.current===c) {
        c.waitingKernel=false
        this.h.update()
      }
    }
  }
  facePicking() {
    const spec=this.current?.cfg[2][this.current.args.length];return spec?.type === 'faces'||spec?.facePick===true
  }
  sectionViewport(c, name) {
    const available = this.h.rui18?.()?.views?.views?.some(view => view.name === name && !view.el.hidden)
    if (!available) throw Error('Tria una vista del model que estigui oberta.')
    c.inputIds ||= [...this.h.ids()]
    if (!c.inputIds.length) throw Error('Selecciona almenys un pla de retall.')
    const destinations = c.sectionDestinations ||= []
    destinations.push(name)
    if (destinations.length === c.inputIds.length) {
      c.args.push(destinations)
      this.finish()
    } else this.h.update()
  }
  click(point, view, id, faceIndex) {
    const c = this.current
    if (!c || c.waitingKernel || c.nativeReady) return
    if (arcBlendAdjusting(c)) { arcBlendClick(this.model,c,point,id,this.h); return }
    if (c.cfg[2][c.args.length]?.type === 'faces' && id && Number.isInteger(faceIndex) && faceIndex >= 0) {
      c.faces ||= new Map()
      const faces = c.faces.get(id) || new Set()
      if (faces.has(faceIndex)) faces.delete(faceIndex)
      else faces.add(faceIndex)
      if (faces.size) c.faces.set(id, faces)
      else c.faces.delete(id)
      this.h.select([...c.faces.keys()])
      c.collect = !c.faces.size
      this.h.update()
      return
    }
    if (c.collect) {
      if (isCloudSectionCommand(c.cmd) && !isCloudSample(this.model.entries().find(entry=>entry.id===id))) return
      if (id && c.cmd==='SrfSeam') {this.h.select([id]);this.enter();return}
      if (id && (!clippingWidgetSelection.includes(c.cmd) || isClippingWidget(this.model, id)))
        this.h.pick(id, true)
      return
    }
    if (c.cmd === 'ViewClippingSections') {
      this.sectionViewport(c, view)
      return
    }
    if (c.cmd === 'RemapCPlane') {
      this.feed({ plane: this.h.axes?.(view) || planes[view] })
      return
    }
    if(c.cfg[2][c.args.length]?.type==='holeHits'){
      if(id){(c.holeHits??=[]).push({id,p:[...point]});c.view=view;this.h.update()}
      return
    }
    if(c.cfg[2][c.args.length]?.type==='netedges'){if(id){c.view=view;this.pickNet(c,id,point)}return}
    if (c.cfg[2][c.args.length]?.type==='faces') return
    if (c.cfg[2][c.args.length]?.type==='hit'){if(id){c.view=view;this.feed({id,p:[...point],face:faceIndex})}return}
    if (referenceType(c.cfg[2][c.args.length])) {
      if (id) this.referenceClick(c, id)
      return
    }
    if (c.cmd==='Bounce' && c.bounceObject) {
      if (!id) {this.h.notice('Tria una corba recta.',true);return}
      c.args=[{id,p:[...point]}]
      this.finish()
      return
    }
    if (c.cmd === 'SaveClippingSectionViews') return
    if (c.cmd === 'SrfSeam' && (id!==c.inputIds?.[0] || faceIndex==null)) {
      this.h.notice('Tria un punt sobre la superfície seleccionada.',true)
      return
    }
    if (!c.args.length) c.view = view
    this.feed(point)
  }
  pickNet(c,id,point){
    if(!this.model.subdKernel&&c.kernelReady){
      ;(c.pendingNet||=[]).push([id,[...point]])
      if(!c.loadingNet){
        c.loadingNet=Promise.resolve(c.kernelReady).then(()=>{
          if(this.current!==c)return
          if(!this.model.subdKernel)throw Error('El nucli de la xarxa SubD no s’ha pogut carregar.')
          const pending=c.pendingNet;c.pendingNet=null;c.loadingNet=null
          for(const [id,p] of pending)this.pickNet(c,id,p)
          if(c.confirmNet)this.enter()
        }).catch(error=>{if(this.current===c){c.loadingNet=null;c.pendingNet=null;c.confirmNet=false;this.h.notice(error.message,true);this.h.update()}})
      }
      this.h.update();return
    }
    if(c.netEdges&&c.netEdges.revision!==this.model.revision)throw Error('La geometria ha canviat des de la selecció.')
    c.netEdges=pickNetEdge(this.model,id,point,c.netEdges,c.nativeOptions.edgeLoop)
    const {net,picked}=c.netEdges
    this.h.guide([...picked.values()].map(([a,b])=>[net.P[a],net.P[b]]));this.h.update()
  }
  referenceClick(c, id) {
    if (!guid.test(id)) throw Error('Indica un identificador d’objecte o clica un objecte.')
    if (c.inputIds?.includes(id)) throw Error('Tria una referència diferent dels objectes inicials.')
    if (c.cfg[2][c.args.length]?.type === 'object') {
      this.feed(id)
      return
    }
    c.objects ||= new Set()
    if (c.objects.has(id)) c.objects.delete(id)
    else c.objects.add(id)
    this.h.select([...(c.inputIds || []), ...c.objects])
    this.h.update()
  }
  feed(value) {
    const c = this.current
    if (!c) return
    const spec = c.cfg[2][c.args.length]
    if (Array.isArray(value) && c.pointReference) {
      value=referencePoint20(this.model,c.pointReference,value)
      if (!c.pointReference.persistent) c.pointReference=null
    }
    if(spec?.type==='polyline'){if(!Array.isArray(value)||value.length!==3)throw Error('Cal un punt.');(c.polyPoints||=[]).push(value);this.h.guide([c.polyPoints]);this.h.update();return}
    if (c.cmd==='OrientCrvToEdge' && !c.args.length) {
      this.model.withObject(value.id,g=>{
        if (!(g instanceof this.model.r.Curve)) throw Error('Tria una corba d’origen.')
      })
      if (c.edgeSubcurve) {
        if (!c.edgeSegmentStart) {c.edgeSegmentStart=value;this.h.update();return}
        if (c.edgeSegmentStart.id!==value.id) throw Error('Tria els dos extrems sobre la mateixa corba.')
        value={...c.edgeSegmentStart,segmentEnd:value.p}
      }
      c.edgeAxes=this.h.axes?.(c.view)||planes[c.view]
    }
    if (spec?.type === 'confirm') throw Error('Prem Retorn per aplicar les opcions.')
    if (spec?.type === 'object' && (!guid.test(value) || c.inputIds?.includes(value)))
      throw Error('Indica una referència vàlida i diferent de la selecció inicial.')
    if (spec?.type === 'text' && (typeof value !== 'string' || !value.trim() || value.length > 256))
      throw Error('Introdueix entre 1 i 256 caràcters de text.')
    if(c.cmd==='Bevel'&&spec?.type==='number'&&Array.isArray(value))value=bevelAmountAt(c.args[0],value,c.nativeOptions.offsetmode==='absolute')
    if (spec?.type === 'number' && Array.isArray(value)) {
      const ax = this.h.axes?.(c.view) || planes[c.view],
        base = this.base() || [0, 0, 0],
        d = V.sub(value, base)
      if (spec.measure === 'factor') throw Error('Introdueix el factor a la línia d’ordres.')
      if (spec.measure === 'height') {
        const z = V.dot(d, ax.n),
          y = V.dot(d, ax.y),
          x = V.dot(d, ax.x)
        value = Math.abs(z) > 1e-6 ? z : Math.abs(y) >= Math.abs(x) ? y : x
      } else if (spec.measure === 'angle')
        value = (Math.atan2(V.dot(d, ax.y), V.dot(d, ax.x)) * 180) / Math.PI
      else value = Math.hypot(...d)
    }
    if (
      (spec?.type === 'point' || variable(c.cmd)) &&
      (!Array.isArray(value) || value.some((x) => !Number.isFinite(x)))
    )
      throw Error('Cal un punt.')
    if (
      c.cmd === 'Array' &&
      c.args.length < 3 &&
      (!Number.isSafeInteger(value) ||
        value < 1 ||
        (c.args.length === 2 && value === 1 && c.args.every((n) => n === 1)))
    )
      throw Error('Cal una matriu d’almenys dos elements, amb recomptes enters positius.')
    if (
      isPointGrid(c.cmd) &&
      c.args.length < 2 &&
      (!Number.isSafeInteger(value) || value < 2 || value > 64)
    )
      throw Error('La graella admet entre 2 i 64 punts per costat.')
    c.args.push(value)
    if (isPointGrid(c.cmd) && c.args.length === 2) {
      const [rows, cols] = c.args
      c.cfg = [...c.cfg]
      c.cfg[2] = [
        ...c.cfg[2],
        ...Array.from({ length: rows * cols }, (_, i) => ({
          type: 'point',
          label: 'Punt de la fila ' + (Math.floor(i / cols) + 1) + ', columna ' + ((i % cols) + 1),
        })),
      ]
    }
    if (c.cmd === 'Array' && c.args.length === 3) {
      c.arrayAxes = [0, 1, 2].filter((i) => c.args[i] > 1)
      c.cfg = [...c.cfg]
      c.cfg[2] = [
        ...c.cfg[2].slice(0, 3),
        ...c.arrayAxes.map((i) => ({ ...c.cfg[2][3 + i], optional: false })),
      ]
    }
    if (c.cmd==='OrientCrvToEdge' && c.args.length===2 && this.model.subdKernel) {
      try {
        c.edgeTarget=inspectCurveEdge(this.model,c.args[1])
        this.h.guide(c.edgeTarget.paths)
      } catch (error) {
        c.args.pop()
        this.h.update()
        throw error
      }
    } else this.h.guide(planeGuides(c.suspended || c))
    if (arcBlendAdjusting(c)) { previewArcBlend(this.model,c,this.h); return }
    if (!variable(c.cmd) && c.args.length === c.cfg[2].length) this.finish()
    else this.h.update()
  }
  preview(point) {
    const c = this.current
    if (c?.cmd==='OrientCrvToEdge' && c.edgeTarget && c.args.length===2) {
      const now=performance.now()
      if (now-(c.edgePreviewAt??-Infinity)<80) return
      c.edgePreviewAt=now
      try {
        const path=previewOrientedCurve(this.model,c.args[0],c.edgeTarget,point,c.edgeAxes,c.advancedOptions)
        this.h.guide([...c.edgeTarget.paths,path])
      } catch {
        this.h.guide(c.edgeTarget.paths)
      }
      return
    }
    if (arcBlendAdjusting(c)) { arcBlendMove(this.model,c,point,this.h); return }
    if (!c || c.collect || !c.args.length) return
    const p = c.args.filter(Array.isArray),
      ax = this.h.axes?.(c.view) || planes[c.view]
    if (!p.length) return
    try {
      const primitive = previewPrimitive(c.cmd, p, point, ax, c.sides ?? 6)
      if (primitive) {
        this.h.guide(primitive)
        return
      }
      if (c.cmd === 'Box' && p.length === 1) {
        this.h.guide([rectangle(p[0], point, ax)])
        return
      }
      if ((c.cmd === 'Circle' || c.cmd === 'Cylinder' || c.cmd === 'Sphere') && c.args.length === 1) {
        const rad = V.dist(p[0], point)
        this.h.guide([
          Array.from({ length: 65 }, (_, i) =>
            V.add(
              p[0],
              V.add(
                V.mul(ax.x, rad * Math.cos((i * Math.PI) / 32)),
                V.mul(ax.y, rad * Math.sin((i * Math.PI) / 32)),
              ),
            ),
          ),
        ])
        return
      }
      this.h.guide([...planeGuides(c.suspended || c),[...p, point]])
    } catch {
      this.h.guide([])
    }
  }
  finish() {
    const c = this.current
    if (!c) return
    const { cmd, args } = c,
      axes = this.h.axes?.(c.view) || planes[c.view],
      ids = c.inputIds || this.h.ids(),
      m = this.model
    if (cmd==='ExtractClippingSlices' &&
        ((!m.subdKernel && this.h.warmKernel && !c.warmedSliceKernel) ||
         (m.subdKernel && !getGoldSolidKernel() && needsClippingSliceKernel(m,ids,c.advancedOptions||{})))) {
      if (c.waitingKernel) return
      const {doc,revision}=m
      c.waitingKernel=true
      this.h.update()
      const ready=m.subdKernel ? loadGoldSolidKernel() : this.h.warmKernel()
      Promise.resolve(ready).then(()=>{
        if (this.current!==c) return
        if (m.doc!==doc || m.revision!==revision) throw Error('El document ha canviat durant l’ordre.')
        c.waitingKernel=false
        c.warmedSliceKernel=true
        this.finish()
      }).catch(error=>{
        if (this.current!==c) return
        this.cancel()
        this.h.notice(error.message,true)
      })
      return
    }
    if (cmd === 'InfinitePlane') {
      if (c.infinitePlaneMode==='namedcplane' && !m.subdKernel && this.h.warmKernel && !c.waitingKernel) {
        const document=m.doc, revision=m.revision
        c.waitingKernel=true
        this.h.update()
        Promise.resolve(this.h.warmKernel()).then(()=>{
          if (this.current!==c) return
          if (m.doc!==document || m.revision!==revision) throw Error('El document ha canviat durant l’ordre.')
          if (!m.subdKernel) throw Error('No s’ha pogut carregar la taula de plans de construcció.')
          this.finish()
        }).catch(error=>{
          if (this.current && this.current!==c) return
          if (this.current===c) this.cancel()
          this.h.notice(error.message,true)
        })
        return
      }
      if (c.temporaryPlane) {
        const parent=c.suspended
        try {
          const plane=infinitePlane(m,c.infinitePlaneMode,args,axes)
          ;(parent.temporaryPlanes ??= []).push(plane)
          this.h.alerter?.complete(c.alert)
        } finally { this.cancel(false,true) }
        return
      }
      let result
      try {
        const plane=infinitePlane(m,c.infinitePlaneMode,args,axes)
        result=m.change(()=>executeInfinitePlane(m,plane))
        this.h.alerter?.complete(c.alert)
      } finally { this.cancel() }
      this.h.changed(result)
      return
    }
    if (cmd==='Bounce' && c.kernelReady && !m.subdKernel && !c.waitingKernel) {
      const revision=m.revision, document=m.doc
      c.waitingKernel=true
      this.h.update()
      c.kernelReady.then(()=>{
        if (this.current!==c) return
        if (m.doc!==document || m.revision!==revision) throw Error('El document ha canviat durant l’ordre.')
        c.kernelReady=null
        c.waitingKernel=false
        this.finish()
      }).catch(error=>{
        if (this.current!==c) return
        this.cancel()
        this.h.notice(error.message,true)
      })
      return
    }
    if (planeTrim(cmd) && c.temporaryPlanes?.length) {
      c.args=[]
      try {
        const result=m.change(()=>executeCutting(m,cmd,ids,args,axes,c.advancedOptions,c.temporaryPlanes))
        this.h.changed(result)
      } finally {
        this.h.guide(planeGuides(c))
        this.h.update()
      }
      return
    }
    if (cmd === 'PointCloudSection') {
      // Keep the original samples while updating the selection to show each result.
      c.args = []
      const result = m.change(()=>executeCloudSection(m,ids,args,axes,c.advancedOptions))
      this.cloudSectionOptions = {...c.advancedOptions}
      this.h.guide([])
      this.h.changed(result)
      this.h.update()
      return
    }
    if (cmd === 'RemapCPlane') {
      const [target] = args
      const doc = m.doc, revision = m.revision
      const apply = plane => {
        if (this.current !== c) return
        if (m.doc !== doc || m.revision !== revision) throw Error('El document ha canviat durant l’ordre.')
        const result = m.change(() => executeTransform15(m, cmd, ids, [plane], c.remapSource, c.advancedOptions))
        this.finishCommand()
        this.h.changed(result)
      }
      const fail = error => {
        if (this.current !== c) return
        c.args = []
        c.nativeReady = null
        this.h.notice(error.message, true)
        this.h.update()
      }
      try {
        const plane = target.mode ? this.h.remapTarget?.(target.mode, target.name) : target.plane
        if (plane?.then) {
          c.nativeReady = plane.then(apply).catch(fail)
          this.h.update()
        } else apply(plane)
      } catch (error) { fail(error) }
      return
    }
    if (Object.hasOwn(referenceCommands20,cmd)) {
      const reference=makeReference20(m,cmd,args,axes)
      this.finishCommand(true)
      if (reference.point) this.feed(reference.point)
      else this.current.pointReference=reference
      this.h.update()
      return
    }
    if (needsGeometryKernel(cmd) && !m.subdKernel && c.kernelReady) {
      if (c.waitingKernel) return
      c.waitingKernel = true
      const ready = c.kernelReady
      c.kernelReady = null
      this.h.update()
      ready.then(() => {
        if (this.current !== c) return
        c.waitingKernel = false
        try {
          this.finish()
        } catch (error) {
          this.cancel()
          this.h.notice(error.message, true)
        }
      })
      return
    }
    if (cmd==='OrientCrvToEdge') {
      try {
        c.edgeTarget??=inspectCurveEdge(m,args[1])
        const output=m.change(()=>orientCurveToEdge(m,args,c.edgeAxes||axes,c.advancedOptions,c.edgeTarget))
        this.h.changed(output)
        if (c.advancedOptions.copy==='no') this.finishCommand()
        else {
          c.args.length=2
          c.edgeCopies=(c.edgeCopies||0)+1
          this.h.guide(c.edgeTarget.paths)
          this.h.update()
        }
      } catch (error) {
        c.args.length=c.edgeTarget?2:1
        this.h.update()
        throw error
      }
      return
    }
    if ((cmd==='Block'||cmd==='Insert') && promptBlockInsertion20(m,cmd,ids,args,axes,c.advancedOptions||{},this.h.rui18?.())) {
      this.cancel(false,true)
      return
    }
    if (['ApplySurfaceMapping','RemoveMappingChannel','ApplyOCSMapping','ApplyCustomMapping','MatchMapping','ExtractCustomMappingObject'].includes(cmd)) {
      if (c.nativeReady) return
      const operation={ExtractCustomMappingObject:'extract-custom-mapping',MatchMapping:'match-mapping',ApplyCustomMapping:'apply-custom-mapping',ApplySurfaceMapping:'apply-surface-mapping',RemoveMappingChannel:'remove-mapping-channel',ApplyOCSMapping:'apply-ocs-mapping'}[cmd]
      const frame=cmd==='ApplyOCSMapping' ? args.flat() : undefined
      const source=cmd==='ApplyCustomMapping'||cmd==='MatchMapping' ? args[0] : undefined
      const value=(source ? args[1] : args[0]) ?? 1
      const channel=frame ? 100000 : cmd==='MatchMapping' && /^_?allchannels$/i.test(value) ? 0 : Number(value)
      if(!frame && channel===0 && !/^_?allchannels$/i.test(value))throw Error('Cal un canal positiu.')
      c.nativeReady=editTextureChannels(m,operation,ids,channel,this.h.geometryKernel,()=>this.current===c,frame,source)
        .then(changed=>{
          if (this.current!==c) return
          if (!changed && cmd==='ExtractCustomMappingObject') {
            c.args.length=0
            c.nativeReady=null
            this.h.notice('Aquest canal no conté geometria de projecció. Tria un altre canal.')
            this.h.update()
            return
          }
          this.finishCommand()
          if (changed) this.h.changed(ids)
          this.h.notice(changed && cmd==='ExtractCustomMappingObject' ? 'Geometria de projecció extreta.' : changed ? 'Canal de textura actualitzat.' : cmd==='MatchMapping' ? 'La referència no té el canal indicat.' : 'Els objectes ja eren sense aquest canal.')
        }).catch(error=>{
          if (this.current!==c) return
          this.cancel()
          this.h.notice(error.message,true)
        })
      this.h.update()
      return
    }
    if (cmd==='SrfSeam') {
      if (c.nativeReady) return
      c.nativeReady = changeSurfaceSeam(m,ids[0],args[0],c.surfaceSeam.mode,
        this.h.geometryKernel,() => this.current === c)
        .then(changed => {
          if (this.current !== c) return
          this.finishCommand()
          if (changed) this.h.changed(ids)
          this.h.notice(changed ? 'Costura actualitzada.' : 'La costura ja és en aquesta posició.')
        }).catch(error => {
          if (this.current !== c) return
          this.cancel()
          this.h.notice(error.message,true)
        })
      this.h.update()
      return
    }
    if (cmd==='DivideAlongCreases') {
      if (c.nativeReady) return
      c.nativeReady=divideSurfaceCreases(m,ids,c.advancedOptions,this.h.geometryKernel,()=>this.current===c)
        .then(({changed,unsupported})=>{
          if (this.current!==c) return
          this.finishCommand(changed.length>0)
          if (changed.length) this.h.changed(changed)
          if (unsupported) this.h.notice(`Superfícies dividides: ${changed.length}. Superfícies amb retalls o unions que no s’han pogut dividir: ${unsupported}.`)
          else this.h.notice(changed.length ? 'Superfícies dividides: '+changed.length : 'Cap superfície té els plecs o les tangències seleccionats.')
        }).catch(error=>{
          if (this.current!==c) return
          this.cancel()
          this.h.notice(error.message,true)
        })
      this.h.update()
      return
    }
    if (cmd==='RebuildEdges') {
      if (c.nativeReady) return
      c.nativeReady = rebuildNativeEdges(m, ids, c.advancedOptions.tolerance,
        this.h.geometryKernel, () => this.current === c)
        .then(changed => {
          if (this.current !== c) return
          this.finishCommand(changed)
          if (changed) this.h.changed(ids)
          this.h.notice(changed ? 'Arestes reconstruïdes.' : 'Cap aresta necessita reconstrucció.')
        }).catch(error => {
          if (this.current !== c) return
          this.cancel()
          this.h.notice(error.message,true)
        })
      this.h.update()
      return
    }
    if (cmd==='RenderMergeIdenticalMaterials') {
      if (c.nativeReady) return
      c.nativeReady=mergeRenderMaterials(m,c.advancedOptions?.samenameonly==='yes',
        (bytes,ids)=>removeNativeRenderContents(bytes,ids,this.h.geometryKernel),()=>this.current===c)
        .then(count=>{
          if (this.current!==c) return
          this.finishCommand()
          if (count) this.h.changed(ids)
          this.h.notice(count ? 'Materials duplicats fusionats: '+count : 'Cap material duplicat.')
        }).catch(error=>{
          if (this.current!==c) return
          this.cancel()
          this.h.notice(error.message,true)
        })
      this.h.update()
      return
    }
    if (rui17Queries.has(cmd)) {
      try {
        const result=execute17(m,cmd,ids,args,axes,c.advancedOptions||{},c.view,this.h,this.manifold)
        if(result.ids)this.h.select(result.ids)
        if(result.message)this.h.notice(result.message)
        this.h.alerter?.complete(c.alert)
      } finally { this.cancel(false,true) }
      return
    }
    if (Object.hasOwn(selection15, cmd)) {
      try {
        this.h.select(runSelect15(m, cmd, ids, args, axes, c.advancedOptions, this.h, c.view))
        this.h.alerter?.complete(c.alert)
      } finally {
        this.cancel(false, true)
      }
      return
    }
    if(cmd==='What'||cmd==='Angle'){try{this.h.notice(measureExtra(m,cmd,ids,args));this.h.alerter?.complete(c.alert)}finally{this.cancel(false,true)}return}
    if((cmd==='EvaluateUVPt'&&c.advancedOptions?.createpoint!=='yes')||(cmd==='PointsFromUV'&&c.advancedOptions?.createpoint==='no')||(cmd==='PointDeviation'&&c.advancedOptions?.createlines!=='yes')){const q=cmd==='PointDeviation'?executePointEdit(m,cmd,ids,args,axes,c.advancedOptions||{}):executeRebuild(m,cmd,ids,args,c.advancedOptions||{});this.finishCommand(true);this.h.notice(q.message);return}
    if (Object.hasOwn(massCommands, cmd) && !cmd.endsWith('Centroid')) {
      try {
        this.h.notice(executeMass(m, cmd, ids).message)
        this.h.alerter?.complete(c.alert)
      } finally {
        this.cancel()
      }
      return
    }
    if(Object.hasOwn(surfaceAnalysisCommands,cmd)){try{if(!this.h.surfaceAnalysis)throw Error('La vista d’anàlisi no està disponible.');this.h.surfaceAnalysis(cmd,ids,args,c.advancedOptions||{});this.h.alerter?.complete(c.alert)}finally{this.cancel(false,true)}return}
    if (Object.hasOwn(overlayCommands, cmd)) {
      try {
        if (!this.h.cadOverlay) throw Error('La vista d’anàlisi no està disponible.')
        this.h.cadOverlay(cmd, ids, args, c.advancedOptions)
        this.h.alerter?.complete(c.alert)
      } finally {
        this.cancel(false, true)
      }
      return
    }
    if (c.nativeOptions || cmd==='ExtractBadSrf') {
      if (c.nativeReady) return
      const document = m.doc,
        revision = m.revision,
        selection = [...ids]
      const valid = () => {
        if (this.current !== c) return false
        if (m.doc !== document || m.revision !== revision)
          throw Error('El document ha canviat durant el càlcul geomètric.')
        return true
      }
      c.nativeReady = Promise.resolve(c.kernelReady)
        .then(() => {
          if (!valid()) return []
          if (cmd==='ExtractBadSrf') return findBadFaces(m,selection,this.h.geometryKernel)
          return convertNativeSubD(
            prepareNativeSubD(m, cmd, selection, args, axes, c.nativeOptions,this.h.viewProjection?.(c.view)),
            this.h.geometryKernel,
          )
        })
        .then((rows) => {
          if (!valid()) return
          if(cmd==='ExtractBadSrf') {
            const out=rows.size ? m.change(()=>executeFaceTool(m,cmd,[...rows.keys()],[rows],axes)) : []
            this.finishCommand()
            if(out.length) this.h.changed(out)
            else this.h.notice('Cap cara defectuosa a les polisuperfícies seleccionades.')
            return
          }
          if(!rows.length&&cmd==='RemoveSymmetry'){this.finishCommand();this.h.changed(selection);return}
          const added = m.change(() => commitNativeSubD(m, cmd, rows, c.nativeOptions))
          this.finishCommand()
          this.h.changed(added)
        })
        .catch((error) => {
          if (this.current !== c) return
          this.cancel()
          this.h.notice(error.message, true)
        })
      this.h.update()
      return
    }
    if (Object.hasOwn(dimensionCommands, cmd)) {
      try {
        const result = m.change(() => createDimension(m, cmd, args, axes, c.dimensionChain))
        if (cmd.endsWith('Chain')) {
          c.dimensionChain = result.next
          c.args = []
          c.cfg = [...c.cfg]
          c.cfg[2] = [{ type: 'point', label: 'Punt següent' }]
        } else this.finishCommand()
        this.h.changed([result.id])
        this.h.update()
      } catch (error) {
        this.cancel()
        this.h.changed()
        throw error
      }
      return
    }
    if (Object.hasOwn(viewportCommands, cmd) || Object.hasOwn(workspacePrompts, cmd)) {
      try {
        if (!this.h.viewport) throw Error('La vista activa no està disponible.')
        this.h.viewport(cmd, args)
        this.h.alerter?.complete(c.alert)
      } finally {
        this.cancel(false, true)
      }
      return
    }
    if (Object.hasOwn(queryCommands, cmd)) {
      try {
        this.h.select(queryObjects(m, cmd, args, ids))
        this.h.alerter?.complete(c.alert)
      } finally {
        this.cancel(false, true)
      }
      return
    }
    if (jewelryQueries.has(cmd)) {
      this.cancel()
      this.h.notice(measureJewelry(m, cmd, ids, args).message)
      this.h.alerter?.complete(c.alert)
      return
    }
    if (variable(cmd) && args.length < (cmd === 'Curve' ? 3 : cmd === 'Points' ? 1 : 2))
      throw Error('Falten punts per construir la corba.')
    if (cmd === 'Length' || cmd === 'Area' || cmd === 'Check') {
      this.cancel()
      this.h.notice(
        (cmd === 'Check' ? executeObjectCommand(m, cmd, ids, args) : executeCAD(m, cmd, ids, args, axes))
          .message,
      )
      this.h.alerter?.complete(c.alert)
      return
    }
    if (cmd === 'Distance') {
      const d = V.dist(args[0], args[1])
      this.finishCommand()
      this.h.notice('Distància · ' + numberText(d) + ' ' + m.units)
      return
    }
    let result
    try {
      result = m.change(() => {
        if(Object.hasOwn(rui17Commands,cmd))return execute17(m,cmd,ids,args,axes,c.advancedOptions||{},c.view,this.h,this.manifold)
        if(Object.hasOwn(softCommands,cmd))return executeSoft(m,cmd,ids,args,axes,c.advancedOptions||{})
        if(Object.hasOwn(topologyCommands,cmd))return executeTopology(m,cmd,ids,args,c.advancedOptions||{})
        if(Object.hasOwn(pointEditCommands,cmd))return executePointEdit(m,cmd,ids,args,axes,c.advancedOptions||{})
        if(Object.hasOwn(rebuildCommands,cmd))return executeRebuild(m,cmd,ids,args,c.advancedOptions||{})
        if(Object.hasOwn(morphCommands,cmd))return executeMorph(m,cmd,ids,args,axes,c.advancedOptions||{})
        if(Object.hasOwn(extendCommands,cmd))return executeExtend(m,cmd,ids,args,c.advancedOptions||{})
        if(Object.hasOwn(polyCommands,cmd))return executePoly(m,this.manifold,cmd,ids,args,c.advancedOptions||{})
        if(Object.hasOwn(tangentCommands,cmd))return executeTangents(m,cmd,ids,args,axes,c.advancedOptions||{})
        if(Object.hasOwn(cuttingCommands,cmd))return executeCutting(m,cmd,ids,args,axes,c.advancedOptions||{},c.temporaryPlanes)
        if (Object.hasOwn(network15, cmd)) return executeSurface15(m, cmd, ids, args, c.advancedOptions)
        if (Object.hasOwn(refinementCommands, cmd))
          return executeRefinement(m, cmd, ids, args, c.advancedOptions)
        if (Object.hasOwn(transform15, cmd))
          return executeTransform15(m, cmd, ids, args, axes, c.advancedOptions)
        if (Object.hasOwn(projectCommands, cmd)) return executeProjection(m, cmd, ids, args, axes)
        if (Object.hasOwn(mesh15, cmd))
          return executeMesh15(
            m,
            cmd,
            ids,
            args,
            c.advancedOptions,
            this.h.screenNormal?.(c.view) || axes.n,
          )
        if (Object.hasOwn(annotationCommands, cmd)) return createAnnotation(m, cmd, ids, args, axes)
        if (cmd === 'Flip') return flipObjects(m, ids)
        if (Object.hasOwn(massCommands, cmd)) return executeMass(m, cmd, ids)
        if (Object.hasOwn(pipeCommands, cmd))
          return executePipe(m, cmd, ids, args, axes, c.advancedOptions)
        if (Object.hasOwn(conicCommands, cmd))
          return executeConic(m, cmd, ids, args, axes, c.advancedOptions)
        if (Object.hasOwn(meshEditCommands, cmd))
          return executeMeshEdit(m, cmd, ids, args, c.solidOptions, this.manifold)
        if (Object.hasOwn(arrayCommands, cmd)) {
          const full = c.arrayAxes
            ? [
                ...args.slice(0, 3),
                ...[0, 1, 2].map((i) =>
                  c.arrayAxes.includes(i) ? args[3 + c.arrayAxes.indexOf(i)] : 0,
                ),
              ]
            : args
          return executeArray(m, cmd, ids, full, axes, c.solidOptions)
        }
        if (Object.hasOwn(curveEditCommands, cmd))
          return executeCurveEdit(m, cmd, ids, args, axes, c.curveOptions)
        if (Object.hasOwn(surfaceEditCommands, cmd))
          return executeSurfaceEdit(m, cmd, ids, args, c.solidOptions, axes)
        if (Object.hasOwn(railCommands, cmd)) return executeRail(m, cmd, ids, args)
        if (cmd === 'PointCloudContour') {
          const result = executeCloudContour(m,ids,args,axes,c.advancedOptions)
          this.cloudContourOptions = {...c.advancedOptions}
          return result
        }
        if (Object.hasOwn(pointCloudCommands, cmd))
          return executePointCloud(m, cmd, ids, args, this.h.screenNormal?.(c.view))
        if (Object.hasOwn(documentCommands, cmd)) return executeDocumentTool(m, cmd, ids, args)
        if (Object.hasOwn(faceCommands, cmd))
          return executeFaceTool(m, cmd, ids, args, axes, c.faceOptions)
        if (Object.hasOwn(meshPrimitiveCommands, cmd))
          return createMeshPrimitive(m, cmd, args, axes, c.meshOptions)
        if (Object.hasOwn(subdCommands, cmd)) return executeSubD(m, cmd, ids, args, axes, c.subdFaces)
        if (Object.hasOwn(jewelryCommands, cmd)) return createJewelry(m, cmd, args, axes, ids)
        if (cmd === 'Points') return args.map((p) => m.make('Point', [p], axes))
        if (cmd === 'Lines') return args.slice(1).map((p, i) => m.make('Line', [args[i], p], axes))
        if (Object.hasOwn(primitiveCommands, cmd) || cmd === 'Box')
          return [createPrimitive(m, cmd, args, axes, c.sides)]
        if (Object.hasOwn(extraEditCommands, cmd)) return executeExtraEdit(m, cmd, ids, args, axes)
        if (Object.hasOwn(objectCommands, cmd)) return executeObjectCommand(m, cmd, ids, args)
        if (Object.hasOwn(cadCommands, cmd)) return executeCAD(m, cmd, ids, args, axes)
        if (solidOps[cmd]) return booleanMesh(m, this.manifold, ids, solidOps[cmd])
        if (['ExtrudeCrv', 'Revolve', 'Loft'].includes(cmd)) return m.surface(cmd, ids, args, axes)
        if (cmd === 'MoveIncrementX')
          return m.modify('Move', ids, [[0, 0, 0], axes.x], axes)
        if (['Move', 'Copy', 'Scale', 'Mirror', 'Rotate'].includes(cmd))
          return m.modify(cmd, ids, args, axes)
        if (cmd === 'Delete') {
          m.remove(ids)
          return []
        }
        return [m.make(cmd, args, axes)]
      },false,cmd)
    } catch (e) {
      this.cancel()
      this.h.changed()
      throw e
    }
    this.finishCommand()
    this.h.changed(Array.isArray(result) ? result : result.ids)
    if (result.message) this.h.notice(result.message)
    if(cmd==='FilletRepeat'||cmd==='ChamferRepeat'||cmd==='ConnectRepeat')this.start(cmd)
  }
}
