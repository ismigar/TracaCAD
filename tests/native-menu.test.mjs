import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commands, isKnownCommand } from '../src/commands.js'
import { buildMacMenu, serializeMacMenu } from '../scripts/build-native-menu.mjs'

const tree=buildMacMenu()
const flatten=rows=>rows.flatMap(row=>row.children?flatten(row.children):[row])
test('native release installs the complete generated Traça menu, not the seed',()=>{
  assert.equal(readFileSync(new URL('../mac/menu-mac.json',import.meta.url),'utf8'),serializeMacMenu())
  assert.deepEqual(tree.map(({title})=>title),[
    'Fitxer','Edita','Vista','Corbes','Superfícies','Sòlids','SubD','Malles','Dibuix',
    'Transforma','Eines','Analitza','Renderitza','Finestra','Ajuda',
  ])
})
test('menus route to Traça’s catalog and preserve essential native actions without importing old macros',()=>{
  const included=new Set()
  const leaves=flatten(tree)
  const appShell=new Set(['New','Open','Save','SaveAs','4View','OneView','Grasshopper','History','Render'])
  for(const entry of leaves){
    if(!entry.title)continue
    assert.equal([entry.command,entry.script,entry.native].filter(Boolean).length,1,entry.title)
    if(entry.command){
      assert.ok(isKnownCommand(entry.command)||appShell.has(entry.command),entry.command)
      assert.ok(!included.has(entry.command),entry.command)
      included.add(entry.command)
    }
    if(entry.script)assert.equal(entry.script,'_-WebBrowser _Visible _Toggle _Enter')
    if(entry.native)assert.doesNotMatch(entry.native,/^reference:|Rhino|https?:/i)
  }
  for(const command of Object.keys(commands))if(command!=='ModelOptions')assert.ok(included.has(command),command)
  for(const [menu,ids] of Object.entries({
    Fitxer:['Save','ModelImport','ModelExport'], Corbes:['Line','Circle','MakePeriodic'],
    Superfícies:['ExtrudeCrv','LoftSections'], Sòlids:['Box','Boolean2Objects'], SubD:['SubDBox'],
    Malles:['MeshRepair'], Dibuix:['SectionStyles','ChangeSpace','Make2D'], Transforma:['Mirror'],
    Eines:['Grasshopper','BlockManager','History'], Analitza:['Distance','CurvatureAnalysis'],
    Renderitza:['Render','MaterialsPanel'], Finestra:['LayersPanel'],
  })){
    const group=flatten(tree.find(row=>row.title===menu).children).map(row=>row.command)
    for(const id of ids)assert.ok(group.includes(id),menu+'/'+id)
  }
})
