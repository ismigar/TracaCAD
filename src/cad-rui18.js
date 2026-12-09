import {animationCommands,executeAnimation} from './cad-animation18.js'
import {gesture18,gestureVariants,executeGesture} from './cad-gestures18.js'
import {image18,imageVariants,executeImage} from './cad-images18.js'
import {material18,materialVariants,materialQueries,executeMaterial} from './cad-material18.js'
import {engine18,engineVariants,executeEngine} from './cad-engine18.js'
import {interfaceCommands,interfaceVariants,executeInterface} from './cad-interface18.js'
import {clipboardCommands,clipboardVariants,executeClipboard} from './cad-clipboard18.js'
import {pageCommands,pageVariants,executePages} from './cad-pages18.js'
import {object18,objectVariants,objectQueries,executeObject18} from './cad-object18.js'

function materialOption(command,token) {
  if (command !== 'RenderMergeIdenticalMaterials') return null
  const match=/^_?SameNameOnly=_?(Yes|No)$/i.exec(token)
  return match ? {key:'samenameonly',value:match[1].toLowerCase()} : null
}
export const families18=[
  {commands:animationCommands,run:executeAnimation},
  {commands:gesture18,run:executeGesture},
  {commands:image18,run:executeImage},
  {commands:material18,option:materialOption,run:executeMaterial},
  {commands:engine18,run:executeEngine},
  {commands:interfaceCommands,run:executeInterface},
  {commands:clipboardCommands,run:executeClipboard},
  {commands:pageCommands,run:executePages},
  {commands:object18,run:executeObject18},
]
export const queries18=new Set([...Object.keys(animationCommands),...Object.keys(gesture18),...Object.keys(image18),...materialQueries,'EvaluatePt',...Object.keys(interfaceCommands),...Object.keys(pageCommands),...objectQueries,'CopyToClipboard','CopyToClipboardAt','Paste','PasteAt','PasteAsBlock','PasteCurrentLayer'])
const commands=Object.assign({},...families18.map(f=>f.commands))
const original=Object.fromEntries(Object.keys(commands).map(k=>[k.toLowerCase(),k]))
const variants={...original,...clipboardVariants,...pageVariants,...objectVariants,...engineVariants,...interfaceVariants,...materialVariants,...imageVariants,...gestureVariants}
export function macro18(signature,transparent){
  const name=variants[signature]
  if(typeof name!=='string'||(transparent&&!queries18.has(name)))return null
  return [(transparent?"'":'')+name]
}
