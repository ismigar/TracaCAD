import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { commands, isKnownCommand } from '../src/commands.js'
import { principalKeyMenu } from '../src/principal-shortcuts.js'

const base = new URL('../mac/menu-mac-base.json', import.meta.url)
const output = new URL('../mac/menu-mac.json', import.meta.url)
const labels = new Intl.Collator('ca', { sensitivity: 'base', numeric: true })

// This organization uses Traça's command categories, not an external menu
// tree. Headline commands have a permanent location and use Traça wording.
const categories = [
  ['Fitxer', ['Fitxers i atributs de bloc'], ['SaveSmall','SaveAsTemplate','SaveACopy','Revert',{title:'Comparteix…',native:'systemShare'},'Insert','ModelImport',
    ['Importa elements d’un 3DM',['ImportAnnotationStyles','ImportLayout','ImportNamedCPlanes','ImportNamedViews','ImportGuides']],
    'ModelExport','ExportWithOrigin',['Sessió de treball',['WorksessionOpen','WorksessionSave','WorksessionAttach','Worksession']],
    'DocProperties',{command:'PagePrint',key:'p'}]],
  ['Edita', ['Edició','Selecció','Selecció de components','Porta-retalls','Objectes i document','Blocs i grups'], ['UndoMultiple','RedoMultiple','Delete','SelNone','Invert','Hide','Show','Group','Ungroup','PointsOn','PointsOff']],
  ['Vista', ['Vistes','Disposició de les vistes','Plans de construcció','Plans i vistes amb nom','Posicions amb nom'], ['CPlaneUndo','CPlaneRedo','ZoomExtents','ZoomSelected','NamedViewSave','NamedViewRestore','NamedCPlanePanel','PrintDisplay']],
  ['Corbes', ['Corbes','Construcció','Corbes, punts i deformació','Edició NURBS','Corbes i superfícies','Simetria de corbes i superfícies'], ['Point','PointCloud','Line','Polyline','Rectangle','Curve','Arc','Circle','Join','MakePeriodic']],
  ['Superfícies', ['Superfícies','Unions i superfícies','Topologia de superfícies'], ['Plane','LoftSections','SweepOneRail','SweepTwoRails','Revolve','PlanarSrf','OffsetSrf','ExtendSrf']],
  ['Sòlids', ['Sòlids','Volums i funcions de sòlid','Construcció i anàlisi geomètrica'], ['Box','Sphere','Cylinder','Cone','ExtrudeCrv','Shell','FilletEdge','Cap','SolidUnion','SolidDifference','SolidIntersection','Boolean2Objects','ChamferEdge']],
  ['SubD', ['SubD','SubD i malla','Malla i SubD','Simetria SubD','Escultura'], ['ToSubD','SubDBox','SubDSphere','LoftSubD','Sweep1SubD','Sweep2SubD','Subdivide','Reflect']],
  ['Malles', ['Malles','Reparació i topologia de malles','Malles i relleu','Edició geomètrica'], ['MeshBox','MeshSphere','OffsetMesh','ApplyMesh','ApplyMeshUVN','MeshRepair','TriangulateMesh','ReduceMesh']],
  ['Dibuix', ['Dibuix','Anotació','Cotes','Disposició de pàgina','Seccions','Projecció i seccions','Modelatge i anotació','Imatges i relleu'], ['DimensionAuto','DimRadius','DimDiameter','DimAngle','Text','Layouts','Layout','SectionStyles','ChangeSpace','Make2D']],
  ['Transforma', ['Transformació','Gàbies de deformació','Deformació'], ['Move','Copy','Rotate','Rotate3D','Scale','Mirror','ArrayLinear']],
  ['Eines', ['Document, anotació i eines de treball','Rhino 9 · Modelatge i eines','Dades del document i enllaços','Document i vistes','Referències durant la selecció d’un punt','Ratolí i construcció','Gemmes','Encastaments','Pavé','Talladors','Anells','Eines de joieria','Tall i intersecció'], ['Grasshopper','GrasshopperPlayer','PackageManager','History','Calc','BlockManager','Purge','WebBrowserToggle','OptionsMigrate','OptionsExport','OptionsImport']],
  ['Analitza', ['Anàlisi','Mesura'], ['Distance','Length','Area','Angle','BoundingBox','Check','ShowEdges','CurvatureAnalysis']],
  ['Renderitza', ['Render','Materials i dibuix','Llums, càmera i calibratge','Animació de la càmera'], ['Render','RenderPreview','RenderWindow','BatchRenderNamedViews','PointLight','DirectionalLight','RectangularLight','LinearLight','RenderMergeIdenticalMaterials','MaterialsPanel','SunPanelToggle','ToggleSafeFrame']],
  ['Finestra', ['Contenidors i disposició de la finestra'], ['ContainerRail','ContainerTools',['Panells',['LayersPanel','PropertiesPanel','NamedViewsPanel','ObjectsPanel']]]],
  ['Ajuda', [], ['KeyboardShortcuts','SystemInfo']],
]
const sectionTitles = {
  'Vistes': 'Navegació i orientació',
  'Rhino 9 · Modelatge i eines': 'Edició avançada',
  'Disposició de pàgina': 'Plànols i estils de secció',
}
const firstChoiceTitles = {
  ModelImport:'Importa…', ModelExport:'Exporta…', Worksession:'Sessió de treball…',
  Curve:'Corba de punts de control', Grasshopper:'Editor de grafs',
  SectionStyles:'Estils de secció…', History:'Historial d’ordres',
  Render:'Renderitza amb Cycles…', SelNone:'Desselecciona-ho tot', Invert:'Inverteix la selecció',
  LayersPanel:'Capes', PropertiesPanel:'Propietats', NamedViewsPanel:'Vistes desades',
  ObjectsPanel:'Objectes', MaterialsPanel:'Materials', PagePrint:'Imprimeix…',
  SaveSmall:'Desa una còpia reduïda…', Revert:'Torna a obrir la versió desada…',
  ImportAnnotationStyles:'Estils de cota…', ImportLayout:'Plànols…',
  ImportNamedCPlanes:'Plans de construcció desats…', ImportNamedViews:'Vistes desades…',
  ImportGuides:'Guies…', BatchRenderNamedViews:'Renderitza les vistes desades per lots…',
  GrasshopperPlayer:'Obre un graf compatible…', PackageManager:'Gestiona connectors de Traca CAD…',
  WorksessionOpen:'Obre una sessió…', WorksessionSave:'Desa la sessió…', WorksessionAttach:'Adjunta models…',
  PointsOn:'Mostra els punts de control', PointsOff:'Amaga els punts de control',
  SolidUnion:'Unió de sòlids',SolidDifference:'Diferència de sòlids',SolidIntersection:'Intersecció de sòlids',
}
const seed = JSON.parse(readFileSync(base, 'utf8'))
const action = (id) => {
  if (!isKnownCommand(id) && id!=='ObjectsPanel') return null
  return { title:firstChoiceTitles[id] ?? commands[id]?.[0] ?? id, command:id, ...(principalKeyMenu[id]?{...principalKeyMenu[id],modelShortcut:true}:{}) }
}

function groupsForDisplay(title, rows) {
  // Avoid very tall macOS submenus. The slices keep their alphabetic
  // boundaries in the title so an infrequently used command is findable.
  if (rows.length <= 31) return [{title, children:rows}]
  return [{ title, children:Array.from({length:Math.ceil(rows.length/25)},(_,i)=>{
    const children=rows.slice(i*25,i*25+25)
    return {title:children[0].title[0].toLocaleUpperCase('ca')+'–'+children.at(-1).title[0].toLocaleUpperCase('ca')+' · '+(i+1),children}
  })}]
}

export function buildMacMenu() {
  const unknownGroups = new Set(Object.values(commands).map(([,group])=>group))
  const placed = new Set(seed.filter(item=>item.title!=='Model').flatMap(item=>item.children.flatMap(row=>row.command?[row.command]:[])))
  for(const name of ['ModelOptions']) placed.add(name) // Always in the app menu.
  function place(spec){
    if(Array.isArray(spec)){
      const [title,list]=spec,children=list.flatMap(place)
      return children.length?[{title,children}]:[]
    }
    if(typeof spec==='object'&&spec.native)return [spec]
    const command=typeof spec==='string'?spec:spec.command
    if(placed.has(command))return []
    const entry=action(command)
    if(!entry)throw new Error('Drecera de menú desconeguda: '+command)
    placed.add(command)
    return [typeof spec==='string'?entry:{...entry,...spec}]
  }
  const availableHeadlines=new Map(categories.map(([title,,headlines])=>[title,headlines.flatMap(place)]))
  const result = categories.map(([title,groups])=>{
    const seedRows=seed.find(row=>row.title===title)?.children ?? []
    const leading=availableHeadlines.get(title)
    const extras=groups.flatMap(group=>{
      if(!unknownGroups.delete(group)) throw new Error('Grup duplicat o inexistent: '+group)
      const rows=Object.entries(commands).flatMap(([id,[,section]])=>{
        if(section!==group||placed.has(id))return []
        placed.add(id);return [action(id)]
      }).sort((a,b)=>labels.compare(a.title,b.title)||labels.compare(a.command,b.command))
      return rows.length?groupsForDisplay(sectionTitles[group]??group,rows):[]
    })
    return {title,children:[...seedRows,...(seedRows.length&&(leading.length||extras.length)?[{}]:[]),...leading,...(leading.length&&extras.length?[{}]:[]),...extras]}
  })
  if(unknownGroups.size)throw new Error('Grups sense menú: '+[...unknownGroups].join(', '))
  // Explicit native actions are from the clean public seed. A registry
  // command may never become a native selector, an external link or macro.
  return result
}

export function serializeMacMenu() {
  return JSON.stringify(buildMacMenu(),null,2)+'\n'
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const tree=serializeMacMenu()
  if(process.argv[2]==='--check'){
    if(readFileSync(output,'utf8')!==tree) throw new Error('Regenera el menú amb node scripts/build-native-menu.mjs')
  }else{
    writeFileSync(fileURLToPath(output),tree)
  }
}
