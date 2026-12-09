import { walkCommands, walkMacro } from './cad-walkabout.js'

const actions = {
  worksession: 'Worksession',
  'worksession attach browse enter': 'WorksessionAttach',
  'worksession open browse enter': 'WorksessionOpen',
  'worksession save browse enter': 'WorksessionSave',
  'worksession saveas browse enter': 'WorksessionSave',
  'noecho optionspage alerter': 'Alerter',
  'noecho options nudge direction=cplane enter enter enter': 'NudgeCPlane',
  'noecho options nudge direction=uvn enterend': 'NudgeUVN',
  draftangleanalysis:'DraftAngleAnalysis',draftangleanalysisoff:'DraftAngleAnalysisOff',
  'options view linkedviewports enterend': 'ToggleLinkedViewports',
  'options view linkedviewports enter enter': 'ToggleLinkedViewports',
  layerbook: 'LayerBookOpen',
  'layerbook next enter': 'LayerBookNext',
  'layerbook previous enter': 'LayerBookPrevious',
  'layerbook 1': 'LayerBookFirst',
  'layerbook stop': 'LayerBookStop',
  'layerbook advanced initialviews': 'LayerBookViews',
  'layerbook advanced print': 'LayerBookPrint',
  'layerbook advanced preparetosave': 'LayerBookPrepare',
  gemsonsurface: 'SurfaceGemGuide',
  prongsonsurface: 'SurfaceProngGuide',
  properties: 'PropertiesPanel',
  layer: 'LayersPanel',
  selectionfilter: 'SelectionFilterPanel',
  viewcapturetofile: 'ViewCaptureToFile',
  'propertiespage pause material': 'MaterialsPanel',
  'history record=yes enter': 'RecordHistoryOn',
  'history record=no enter': 'RecordHistoryOff',
  'options smarttrack enablesmarttrack=yes enter enter': 'SmartTrackOn',
  'options smarttrack enablesmarttrack=no enter enter': 'SmartTrackOff',
  'showosnap show': 'OsnapPanelShow',
  'showosnap hide': 'OsnapPanelHide',
  'noecho osnap end point midpoint center intersection tangent perpendicular quadrant enter':
    'OsnapSetMainEight',
  'noecho documentproperties grid showgrid=yes enterend': 'GridOn',
  'noecho documentproperties grid showgrid=no enterend': 'GridOff',
  '4view enter': 'FourDefaultViews',
  '4view enter zea': 'FourDefaultViewsExtents',
}
const modes = ['Ghosted', 'XRay', 'Arctic', 'Monochrome', 'Rendered']
for (const mode of modes)
  for (const all of [false, true])
    actions['setdisplaymode viewport=' + (all ? 'all' : 'active') + ' mode=' + mode.toLowerCase()] =
      mode + (all ? 'All' : '')
const prompts = {
  'documentproperties grid minorlinespacing pause enter enter': 'GridSpacing',
  'options view rotate circleincrement pause enter enter enter': 'ViewRotateIncrement',
}
export const workspaceActions = [...new Set(Object.values(actions)), 'GridSnapToggle', 'NudgeSettings']
export const workspacePrompts = {
  ...walkCommands,
  SnapSizeAll: [
    'Pas d’ajust de totes les vistes',
    'Vistes',
    [{ type: 'number', measure: 'factor', label: 'Distància entre punts d’ajust' }],
  ],
  GridSpacing: [
    'Espaiat de la graella',
    'Vistes',
    [{ type: 'number', measure: 'factor', label: 'Distància entre línies menors' }],
  ],
  ViewRotateIncrement: [
    'Divisions d’una volta de càmera',
    'Vistes',
    [{ type: 'number', measure: 'factor', label: 'Nombre de passos per volta completa' }],
  ],
}
export function workspaceMacro(words, raw, transparent) {
  const signature = words.join(' '),
    prefix = transparent ? "'" : ''
  if (signature === 'walkabout') return [prefix + 'WalkAbout']
  if (words[0] === 'runpythonscript') {
    const known = walkMacro(raw)
    if (!known) throw Error('Script Python sense una traducció de navegació verificada.')
    return [prefix + known]
  }
  if (Object.hasOwn(actions, signature)) return [prefix + actions[signature]]
  if (Object.hasOwn(prompts, signature)) return [prefix + prompts[signature]]
  return null
}
