import { drawJewelryIcon } from './jewelry-icons.js'
const paths = {
  graph:
    'M2 4 H8 V9 H2 Z M16 5 H22 V10 H16 Z M10 16 H16 V21 H10 Z M8 6 C12 6 12 7 16 7 M5 9 C5 16 10 13 12 16',
  extension: 'M4 8 H8 C6 2 14 2 12 8 H18 V12 C24 10 24 18 18 16 V20 H4 Z',
  brand: 'M5 18 L11 5 L18 5 L12 18 Z M12 18 L18 5 L21 12 L18 18 Z',
  new: 'M6 3 H15 L19 7 V21 H6 Z M15 3 V8 H19',
  open: 'M3 17 V6 H10 L12 9 H20 V12 M3 19 L6 11 H22 L19 19 Z',
  save: 'M4 4 H17 L20 7 V20 H4 Z M8 4 V10 H16 V4 M8 20 V14 H16 V20',
  undo: 'M4 10 L9 5 M4 10 L9 14 M5 10 H14 Q21 10 19 18',
  redo: 'M20 10 L15 5 M20 10 L15 14 M19 10 H10 Q3 10 5 18',
  fit: 'M3 9 V4 H8 M16 4 H21 V9 M21 15 V20 H16 M8 20 H3 V15 M9 9 H15 V15 H9 Z',
  menu: 'M4 6 H20 M4 12 H16 M4 18 H20',
  Select: 'M5 3 L19 12 L12 13 L9 21 Z',
  Point: 'M5 12 H19 M12 5 V19 M10 10 H14 V14 H10 Z',
  Line: 'M5 18 L19 5 M3 16 H6 V19 H3 Z M17 3 H20 V6 H17 Z',
  Polyline: 'M3 17 L8 6 L15 15 L21 7 M7 5 H9 V7 H7 Z M14 14 H16 V16 H14 Z',
  Curve: 'M3 19 C7 18 5 4 12 6 S16 21 21 5 M3 17 V20 H6 M18 4 H21 V7',
  Arc: 'M3 18 Q12 -5 21 17 M2 16 V19 H5 M19 15 H22 V18',
  Rectangle: 'M3 6 H21 V18 H3 Z M2 5 H5 V8 H2 Z M19 16 H22 V19 H19 Z',
  Circle: 'M12 3 A9 9 0 1 1 11.99 3 Z M11 12 H13',
  Box: 'M3 8 L12 3 L21 8 V17 L12 22 L3 17 Z M3 8 L12 13 L21 8 M12 13 V22',
  Sphere: 'M12 3 A9 9 0 1 1 11.99 3 Z M12 3 C5 8 6 16 12 21 C18 16 19 8 12 3 M3 12 Q12 17 21 12',
  Cylinder: 'M4 6 C4 1 20 1 20 6 C20 11 4 11 4 6 Z M4 6 V17 C4 22 20 22 20 17 V6',
  ExtrudeCrv: 'M3 14 L10 10 L18 14 L11 18 Z M3 14 V18 L11 22 L18 18 V14 M14 10 V2 M11 5 L14 2 L17 5',
  Move: 'M12 2 V22 M2 12 H22 M9 5 L12 2 L15 5 M9 19 L12 22 L15 19 M5 9 L2 12 L5 15 M19 9 L22 12 L19 15',
  Rotate: 'M5 14 A8 8 0 1 1 11 20 M3 10 L5 15 L10 12',
  eye: 'M2 12 Q12 0 22 12 Q12 24 2 12 Z M12 9 A3 3 0 1 1 11.99 9 Z',
  lock: 'M6 11 H18 V20 H6 Z M8 10 V7 A4 4 0 0 1 16 7 V10',
  unlock: 'M6 11 H18 V20 H6 Z M8 10 V7 A4 4 0 0 1 16 7',
}
Object.assign(paths, {
  RenderStart: 'M5 3 L21 12 L5 21 Z M8 8 L15 12 L8 16 Z',
  MaterialsPanel: 'M2 4 H22 V21 H2 Z M2 8 H22 M6 11 H10 V15 H6 Z M14 11 H18 V15 H14 Z M6 18 H10 M14 18 H18',
  Dimension: 'M3 5 V20 M21 5 V20 M3 14 H21 M7 12 L3 14 L7 16 M17 12 L21 14 L17 16 M9 6 H15',
  Layers: 'M2 8 L12 3 L22 8 L12 13 Z M2 12 L12 17 L22 12 M2 16 L12 21 L22 16',
  Properties: 'M3 5 H21 M6 3 V7 M3 12 H21 M15 10 V14 M3 19 H21 M9 17 V21',
  SceneLight: 'M8 15 C8 11 5 10 5 7 A7 7 0 1 1 19 7 C19 10 16 11 16 15 Z M8 18 H16 M10 21 H14',
  ThemeDark: 'M18 3 A9 9 0 1 0 21 17 A9 9 0 0 1 18 3 Z',
  ThemeSystem: 'M3 4 H21 V17 H3 Z M8 21 H16 M12 17 V21 M12 5 V16 H4 V5 Z',
  ThemeLight:
    'M12 7 A5 5 0 1 1 11.99 7 Z M12 1 V4 M12 20 V23 M1 12 H4 M20 12 H23 M4 4 L6 6 M18 18 L20 20 M18 6 L20 4 M4 20 L6 18',
  ZoomIn: 'M10 3 A7 7 0 1 1 9.99 3 Z M15 15 L22 22 M6 10 H14 M10 6 V14',
  ZoomOut: 'M10 3 A7 7 0 1 1 9.99 3 Z M15 15 L22 22 M6 10 H14',
  RingBand: 'M2 14 C2 3 22 3 22 14 C22 23 2 23 2 14 Z M5 12 C7 6 18 6 19 12 C17 18 7 18 5 12 Z',
  RoundGem:
    'M12 2 L19 5 L22 12 L18 19 L12 22 L5 19 L2 12 L5 5 Z M5 5 L12 7 L19 5 L17 12 L18 19 L12 17 L5 19 L7 12 Z M12 7 L17 12 L12 17 L7 12 Z',
  OvalGem: 'M12 2 Q22 2 19 15 Q16 24 9 21 Q3 18 5 10 Q7 3 12 2 Z M12 5 L17 12 L11 18 L7 12 Z',
  StepGem:
    'M6 3 H18 L22 7 V17 L18 21 H6 L2 17 V7 Z M7 6 H17 L19 8 V16 L17 18 H7 L5 16 V8 Z M8 9 H16 V15 H8 Z',
  PaveCircle:
    'M12 3 A9 9 0 1 1 11.99 3 Z M10 2 H14 V5 H10 Z M19 10 H23 V14 H19 Z M10 19 H14 V22 H10 Z M1 10 H5 V14 H1 Z',
  Ellipse: 'M2 14 C1 5 20 0 22 10 C23 19 4 23 2 14 Z',
  Polygon: 'M12 3 L21 9 L18 20 H6 L3 9 Z',
  Plane: 'M2 16 L9 6 L22 8 L15 18 Z M6 11 L19 13 M10 17 L16 7',
  FourPointSurface: 'M2 16 Q7 13 8 5 Q15 4 22 8 Q16 14 16 20 Q8 18 2 16 Z M5 11 Q12 11 19 14',
  Loft: 'M3 6 Q9 1 13 6 Q18 10 21 4 L18 16 Q14 21 10 16 Q6 13 3 20 Z M8 5 L6 16 M16 8 L13 18',
  Revolve: 'M12 2 V22 M10 4 Q3 8 6 13 L3 18 Q12 23 21 18 L18 13 Q21 8 14 4 M5 17 Q13 20 19 17',
  Cone: 'M3 18 L12 3 L21 18 C19 23 5 23 3 18 Z M3 18 Q12 14 21 18',
  Tube: 'M3 7 A9 4 0 1 0 21 7 A9 4 0 1 0 3 7 M8 7 A4 2 0 1 0 16 7 A4 2 0 1 0 8 7 M3 7 V18 Q12 24 21 18 V7',
  Torus: 'M2 12 C2 2 22 2 22 12 C22 22 2 22 2 12 Z M7 12 C7 8 17 8 17 12 C17 16 7 16 7 12 Z',
  MeshFace: 'M3 18 L7 4 L22 13 L15 21 Z M7 4 L15 21 M3 18 L22 13',
  MeshBooleanUnion:
    'M3 8 L9 5 L14 8 V11 L17 9 L22 12 V18 L16 21 L10 18 V16 L3 14 Z M3 8 L9 11 L14 8 M16 15 V21',
  MeshBooleanDifference: 'M3 7 L12 3 L21 7 V12 H15 V18 L12 21 L3 16 Z M3 7 L12 12 L21 7 M12 12 V21',
  Copy: 'M3 3 H13 V13 H3 Z M9 9 H20 V20 H9 Z',
  Scale: 'M3 13 H10 V20 H3 Z M8 4 H21 V17 M11 13 L20 4 M15 4 H21 V10',
  Mirror: 'M12 2 V22 M3 6 L9 17 H3 Z M21 6 L15 17 H21 Z',
  ArrayLinear: 'M2 17 H7 V22 H2 Z M9 10 H14 V15 H9 Z M16 3 H21 V8 H16 Z',
  Join: 'M2 17 L7 10 Q9 6 12 10 L15 14 Q18 17 20 13 L23 8 M10 10 L12 8 M13 13 L15 11',
  Explode: 'M3 4 L9 7 L7 12 L1 9 Z M15 3 L22 6 L20 12 L15 10 Z M11 14 L18 17 L15 22 L9 19 Z',
  PointsOn: 'M3 18 Q6 -1 13 7 Q21 18 22 6 M2 16 H5 V20 H2 Z M10 5 H14 V9 H10 Z M19 4 H22 V7 H19 Z',
  BoundingBox:
    'M2 3 H8 M2 3 V9 M22 3 H16 M22 3 V9 M2 21 H8 M2 21 V15 M22 21 V15 M22 21 H16 M6 15 L10 9 L17 13 Z',
  Distance: 'M3 17 L18 3 L22 7 L7 21 Z M7 13 L9 15 M10 10 L13 13 M13 7 L15 9',
  Render: 'M2 7 H7 L9 4 H15 L17 7 H22 V20 H2 Z M12 9 A4 4 0 1 1 11.99 9 Z',
  RenderMaterial: 'M12 3 A9 9 0 1 1 11.99 3 Z M4 15 Q12 18 18 5 M6 18 Q16 20 21 10',
  SelAll: 'M2 3 H8 M12 3 H18 M22 5 V11 M22 15 V20 H16 M12 20 H6 M2 17 V10 M7 8 H15 V15 H7 Z',
  Delete: 'M3 6 H21 M8 6 V3 H16 V6 M6 8 L7 21 H17 L18 8 M10 10 V17 M14 10 V17',
  MaxViewport: 'M3 3 H21 V21 H3 Z M7 17 L17 7 M11 7 H17 V13',
  '4View': 'M2 3 H22 V21 H2 Z M12 3 V21 M2 12 H22',
  Wireframe:
    'M3 8 L11 3 L21 8 V17 L12 22 L3 17 Z M3 8 L12 13 L21 8 M12 13 V22 M11 3 V12 L3 17 M11 12 L21 17',
  Shaded: 'M3 8 L12 3 L21 8 V17 L12 22 L3 17 Z M3 8 L12 13 L21 8 M12 13 V22 M15 13 V19 M18 11 V17',
  NewLayer: 'M2 13 L10 9 L18 13 L10 17 Z M2 17 L10 21 L18 17 M18 2 V10 M14 6 H22',
  Import: 'M3 13 V21 H21 V13 M12 2 V15 M7 10 L12 15 L17 10',
  Export: 'M3 13 V21 H21 V13 M12 15 V2 M7 7 L12 2 L17 7',
  direction: 'M3 18 L10 14 L18 19 M10 14 V4 M18 3 H22 V7 M22 3 L15 10',
  Check: 'M2 13 L8 19 L21 4',
  Length: 'M3 18 Q3 3 12 6 T21 5 M3 21 H20 M3 19 V23 M20 19 V23',
  Area: 'M3 6 H20 V19 H3 Z M4 13 L10 7 M6 19 L18 7 M13 19 L20 12',
})
Object.assign(paths,{
  PagePrint:'M6 9 V3 H18 V9 M6 18 H3 V9 H21 V18 H18 M6 14 H18 V22 H6 Z M17 12 H19',
  Cut:'M4 20 A3 3 0 1 1 7 15 L19 4 M20 20 A3 3 0 1 0 17 15 L5 4',
  Paste:'M8 5 H5 V21 H19 V5 H16 M8 3 H16 V8 H8 Z M8 12 H16 M8 16 H15',
  Mirror:'M12 2 V22 M9 5 L2 12 L9 19 Z M15 5 L22 12 L15 19 Z',
  SubDBox:'M3 8 Q12 1 21 8 V17 Q12 23 3 17 Z M3 8 Q12 15 21 8 M12 13 V21',
  SubDSphere:'M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 M12 3 Q4 12 12 21 Q20 12 12 3 M3 12 H21',
  MeshBox:'M3 8 L12 3 L21 8 V17 L12 22 L3 17 Z M3 8 L12 13 L21 8 M12 13 V22 M3 17 L12 13 L21 17',
  PageLayout:'M4 3 H20 V21 H4 Z M7 6 H17 V15 H7 Z M7 18 H12',
  SectionStyles:'M3 18 L18 3 M6 21 L21 6 M5 10 L9 6 M15 20 L19 16 M12 12 H22',
  CancelAndDeselect:'M5 5 L19 19 M19 5 L5 19',
  Fillet:'M3 19 H8 Q18 19 18 9 V3',
  FilletSrf:'M2 19 L7 14 H12 Q17 14 17 9 L22 4 M7 14 L7 20 M17 9 L17 15',
  Project:'M3 19 H21 M4 8 Q11 2 20 8 M8 10 V16 M5 13 L8 16 L11 13 M16 10 V16 M13 13 L16 16 L19 13',
  MeshFromBrep:'M2 16 Q8 2 21 5 L19 19 Z M2 16 L13 12 L21 5 M13 12 L19 19 M6 10 L13 12 L15 5',
  Group:'M3 10 V3 H10 M14 3 H21 V10 M3 14 V21 H10 M14 21 H21 V14 M7 7 H12 V12 H7 Z M12 12 H17 V17 H12 Z',
  Ungroup:'M2 10 V3 H10 M14 21 H22 V14 M5 6 H10 V11 H5 Z M14 13 H19 V18 H14 Z',
  EditPtOn:'M3 18 Q6 -1 13 7 Q21 18 22 6 M3 16 L5 18 L3 20 L1 18 Z M13 5 L15 7 L13 9 L11 7 Z',
  TextObject:'M3 5 H17 M10 5 V17 M6 17 H14 M13 20 H18 L22 16 V7 L17 5',
  Align:'M4 3 V21 M6 6 H18 V10 H6 Z M6 14 H14 V18 H6 Z',
  FlowAlongSrf:'M2 18 Q12 12 22 18 M2 8 Q12 2 22 8 M6 7 V13 M4 11 L6 13 L8 11 M17 6 V13 M15 11 L17 13 L19 11',
  PushPull:'M3 15 L10 12 L20 15 L13 19 Z M3 15 V19 L13 22 L20 19 V15 M12 13 V2 M8 6 L12 2 L16 6',
  Block:'M3 8 L12 3 L21 8 V17 L12 22 L3 17 Z M3 8 L12 13 L21 8 M12 13 V22 M7 10 V15',
  HistoryOptions:'M5 5 A9 9 0 1 1 3 12 M3 4 V9 H8 M12 7 V12 L16 15',
  Options:'M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7 7 M17 17 L19 19 M5 19 L7 17 M17 7 L19 5 M12 6 A6 6 0 1 0 12 18 A6 6 0 1 0 12 6',
  Join:'M2 14 L7 9 H11 M13 15 H17 L22 10 M8 16 L16 8 M8 11 V16 H13 M11 8 H16 V13',
  Trim:'M3 12 H21 M7 20 L18 3 M16 20 L7 3',
  ViewWorldTop:'M3 3 H21 V21 H3 Z M7 7 H17 V17 H7 Z',
  ViewWorldFront:'M3 6 H21 V18 H3 Z M3 13 H21 M12 6 V18',
  ViewWorldRight:'M6 3 H18 V21 H6 Z M13 3 V21 M6 12 H18',
})
const toolbarColors = {
  files:'#bc8a45', navigation:'#69a6d8', curves:'#4fa39c',
  surfaces:'#639ec4', solids:'#7e9fd5', meshes:'#6b9f70',
  subd:'#ad80ca', modify:'#c79063', drawing:'#aa8bce', render:'#db8f5a',
}
export function toolbarColor(name,fallback='#4fa39c'){
  if(/^(New|Open|Save|PagePrint|ModelImport|ModelExport|Import|Export|Cut|CopyToClipboard|Paste)/.test(name))return toolbarColors.files
  if(/^(View|Zoom|CPlane|NamedCPlane|NamedView|(?:One|4)View|Select|Sel)/.test(name))return toolbarColors.navigation
  if(/^(SubD|Crease|ToSubD|Reflect)/.test(name))return toolbarColors.subd
  if(/^(Mesh|ReduceMesh|Triangulate|QuadRemesh)/.test(name))return toolbarColors.meshes
  if(/^(Box|Sphere|Cylinder|Cone|Torus|Tube|Boolean|FilletEdge|Shell)/.test(name))return toolbarColors.solids
  if(/^(Plane|PlanarSrf|FourPointSurface|Loft|Extrude|Revolve|RailRevolve|ExtendSrf|SrfSeam)/.test(name))return toolbarColors.surfaces
  if(/^(Move|Copy|Rotate|Scale|Mirror|Trim|Split|Array|Align|Explode|Join|Undo|Redo)/.test(name))return toolbarColors.modify
  if(/^(Layou|ChangeSpace|Section|Dim|Text|Hatch|Make2D)/.test(name))return toolbarColors.drawing
  if(/^(Render|Materials|PreviewMaterials|.*Light|Sun)/.test(name))return toolbarColors.render
  if(/^(Line|Curve|Point|Arc|Circle|Ellipse|Rectangle|Polygon|Polyline|Offset|Interp)/.test(name))return toolbarColors.curves
  return fallback
}
const shortcuts = {
  PreviewMaterials: 'RenderMaterial',
  CopyToClipboard: 'Copy',
  Layout:'PageLayout',
  Layouts:'PageLayout',
  LayoutProperties:'PageLayout',
  ModelOptions:'Options',
  ModelImport:'Import',
  ModelExport:'Export',
  LoftSections:'Loft',
  Boolean2Objects:'MeshBooleanUnion',
  MeshSphere:'Sphere',
  MeshPlane:'Plane',
  ReduceMesh:'MeshFace',
  QuadRemesh:'MeshFace',
  New: 'new',
  Open: 'open',
  Save: 'save',
  SaveAs: 'save',
  Undo: 'undo',
  Redo: 'redo',
  Grasshopper: 'graph',
  OpenGraph: 'graph',
  Connectors: 'extension',
  Help: 'menu',
  History: 'menu',
  Hide: 'eye',
  Show: 'eye',
  Unlock: 'unlock',
  Lock: 'lock',
  SelNone: 'Select',
  Invert: 'SelAll',
  PointsOff: 'PointsOn',
  Flip: 'Rotate',
  SolidUnion: 'MeshBooleanUnion',
  Dir: 'direction',
  Array: 'ArrayLinear',
}
function symbol(name) {
  if (paths[name]) return name
  if (shortcuts[name]) return shortcuts[name]
  if (name.startsWith('View')) return 'direction'
  if (name.startsWith('Zoom')) return 'fit'
  if (name.startsWith('Sel')) return 'SelAll'
  const prefix = Object.keys(paths).find((key) => name.startsWith(key))
  return prefix || null
}
export function icon(canvas, name, color = '#345552') {
  canvas.width = 48
  canvas.height = 48
  const c = canvas.getContext('2d')
  c.scale(2, 2)
  c.lineWidth = name === 'brand' ? 1.6 : 1.45
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.strokeStyle = name === 'brand' ? '#f6fbf7' : color
  if (drawJewelryIcon(c,name)) { canvas.classList.add('jewelry-glyph'); return }
  const key = symbol(name)
  if (key) c.stroke(new Path2D(paths[key]))
  else {
    const words = name
      .split(':')
      .at(-1)
      .match(/[A-Z][a-z]*|[a-z]+|[0-9]+/g) || [name]
    c.fillStyle = color
    c.font = 'bold 11px -apple-system, sans-serif'
    c.textAlign = 'center'
    c.fillText(
      words.length === 1
        ? words[0].slice(0, 3)
        : words
            .slice(0, 3)
            .map((w) => w[0])
            .join(''),
      12,
      16,
      22,
    )
  }
}

// Each tile is the original vector rendered at 48 px. Keeping it in a CSS sprite lets the
// window switch between the author's light and dark artwork without recreating the toolbar.
export function toolbarGlyph(tile, columns, rows) {
  const art = document.createElement('i')
  art.className = 'rhino-toolbar-glyph'
  art.setAttribute('aria-hidden','true')
  art.dataset.tile = String(tile)
  art.style.setProperty('--glyph-columns',String(columns))
  art.style.setProperty('--glyph-rows',String(rows))
  art.style.setProperty('--glyph-x',String(tile % columns))
  art.style.setProperty('--glyph-y',String(Math.floor(tile / columns)))
  return art
}
