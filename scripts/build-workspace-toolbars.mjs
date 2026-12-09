import { readFileSync, writeFileSync } from 'node:fs'
import { commands, isKnownCommand } from '../src/commands.js'
import { workspaceTabs, principalTools, workspaceUiCommands, workspaceAlternates, principalAlternates, originalRail, tracaRailTools, mainBar, mainOne, mainTwo } from '../src/public-workspace.js'
const file=new URL('../src/default-toolbars.json',import.meta.url)
const id='traca.public.toolbars'
const direct=new Set(workspaceUiCommands)
const bars=[
  ...workspaceTabs.map(([key,,label,items])=>[key,label,items]),
  [mainBar,'Principal',principalTools.flat(),principalAlternates],
  [mainOne,'Principal 1',principalTools.map(([first])=>first),principalAlternates],
  [mainTwo,'Principal 2',principalTools.map(([,second])=>second),principalAlternates],
  [originalRail,'Principal de Traça',tracaRailTools],
]
const ids=new Map()
for(const [,,items,alternates=workspaceAlternates] of bars) for(const command of items.flatMap(c=>alternates[c]?[c,alternates[c]]:[c])){
  if(!commands[command]&&!isKnownCommand(command)&&!direct.has(command))throw new Error('Ordre desconeguda: '+command)
  ids.set(command,'public-'+command.toLowerCase())
}
const toolbars=bars.map(([key,label,items,alternates=workspaceAlternates])=>({id:key,label,buttons:items.map(c=>({left:ids.get(c),...(alternates[c]?{right:ids.get(alternates[c])}:{})}))}))
const manifest={format:'traca-extension',version:1,id,name:'Traça CAD',commands:[...ids].map(([label,id])=>({id,label,steps:[label]})),toolbars}
const layout={id,bars:Object.fromEntries(toolbars.map(b=>[b.id,b.buttons]))}
const json=JSON.stringify({manifest,layout},null,2)+'\n'
if(process.argv[2]==='--check'){
  if(readFileSync(file,'utf8')!==json)throw new Error('Regenera les barres amb node scripts/build-workspace-toolbars.mjs')
}else writeFileSync(file,json)
