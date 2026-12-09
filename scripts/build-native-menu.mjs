import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { commands, isKnownCommand } from '../src/commands.js'

const base = new URL('../mac/menu-mac-base.json', import.meta.url)
const output = new URL('../mac/menu-mac.json', import.meta.url)
const labels = new Intl.Collator('ca', { sensitivity: 'base', numeric: true })

// This organization uses Traça's command categories, not an external menu
// tree. Headline commands have a permanent location and use Traça wording.
const categories = [
  ['Fitxer', ['Fitxers i atributs de bloc'], ['ModelImport','ModelExport','SaveACopy','SaveAsTemplate','ExportWithOrigin','Worksession']],
  ['Edita', ['Edició','Selecció','Selecció de components','Porta-retalls','Objectes i document','Blocs i grups'], ['Delete','SelNone','Invert','Hide','Show','Group','Ungroup']],
  ['Vista', ['Vistes','Disposició de les vistes','Plans de construcció','Plans i vistes amb nom','Posicions amb nom'], ['NamedViewSave','NamedViewRestore','NamedCPlanePanel','PrintDisplay']],
  ['Corbes', ['Corbes','Construcció','Corbes, punts i deformació','Edició NURBS','Corbes i superfícies','Simetria de corbes i superfícies'], ['Line','Polyline','Curve','Arc','Circle','Rectangle','Join','MakePeriodic']],
  ['Superfícies', ['Superfícies','Unions i superfícies','Topologia de superfícies'], ['ExtrudeCrv','LoftSections','Revolve','PlanarSrf','ExtendSrf']],
  ['Sòlids', ['Sòlids','Volums i funcions de sòlid','Construcció i anàlisi geomètrica'], ['Box','Sphere','Cylinder','Boolean2Objects','FilletEdge','ChamferEdge']],
  ['SubD', ['SubD','SubD i malla','Malla i SubD','Simetria SubD','Escultura'], ['SubDBox','SubDSphere','Subdivide','ToSubD','Reflect']],
  ['Malles', ['Malles','Reparació i topologia de malles','Malles i relleu','Edició geomètrica'], ['MeshRepair','MeshBox','MeshSphere','TriangulateMesh','ReduceMesh']],
  ['Dibuix', ['Dibuix','Anotació','Cotes','Disposició de pàgina','Seccions','Projecció i seccions','Modelatge i anotació','Imatges i relleu'], ['Text','Layouts','Layout','SectionStyles','ChangeSpace','Make2D','DimensionAuto']],
  ['Transforma', ['Transformació','Gàbies de deformació','Deformació'], ['Move','Copy','Rotate','Scale','Mirror','ArrayLinear']],
  ['Eines', ['Document, anotació i eines de treball','Rhino 9 · Modelatge i eines','Dades del document i enllaços','Document i vistes','Referències durant la selecció d’un punt','Ratolí i construcció','Gemmes','Encastaments','Pavé','Talladors','Anells','Eines de joieria','Tall i intersecció'], ['Grasshopper','History','Calc','BlockManager','Purge','WebBrowserToggle']],
  ['Analitza', ['Anàlisi','Mesura'], ['Distance','Length','Area','Angle','Check','ShowEdges','CurvatureAnalysis']],
  ['Renderitza', ['Render','Materials i dibuix','Llums, càmera i calibratge','Animació de la càmera'], ['Render','RenderWindow','MaterialsPanel','SunPanelToggle']],
  ['Finestra', ['Contenidors i disposició de la finestra'], ['LayersPanel','PropertiesPanel','NamedViewsPanel','ObjectsPanel']],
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
  ObjectsPanel:'Objectes', MaterialsPanel:'Materials',
}
const seed = JSON.parse(readFileSync(base, 'utf8'))
const action = (id) => {
  if (!isKnownCommand(id)) return null
  return { title:firstChoiceTitles[id] ?? commands[id]?.[0] ?? id, command:id }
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
  const availableHeadlines=new Map()
  for (const [title,,headlines] of categories) {
    availableHeadlines.set(title,headlines.flatMap(id=>{
      if(placed.has(id))return []
      const entry=action(id)
      if(!entry)return []
      placed.add(id);return [entry]
    }))
  }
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
