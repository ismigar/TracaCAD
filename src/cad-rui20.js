import { meshFromBrepCommands, executeMeshFromBrep } from './cad-mesh-from-brep.js'
import { arcBlendCommands, arcBlendOption, executeArcBlend } from './cad-arc-blend.js'
import {nurbsSymmetryCommands,nurbsSymmetryOption,executeNurbsSymmetry} from './cad-nurbs-symmetry.js'
import { layoutCommands20, layoutVariants20, executeLayout20 } from './cad-viewlayout20.js'
import { workflowCommands20, workflowVariants20, executeWorkflow20 } from './cad-workflow20.js'
import { subdMesh20, nativeSubd20, executeSubdMesh20, subdOption20 } from './cad-subd20.js'
import { referenceVariants20 } from './cad-pointreference20.js'
import { containerCommands20, containerVariants20, executeContainers20 } from './cad-containers20.js'
import { documentCommands20, documentVariants20, executeDocument20 } from './cad-document20.js'
import { namedCommands21, namedVariants21, executeNamed21 } from './cad-named-import21.js'
import {gdtCommands,executeGdt} from './cad-gdt.js'
import {textObjectCommands,executeTextObject} from './cad-text-object.js'
import {overlapCommands,executeOverlap} from './cad-overlap.js'
import {namedPositionCommands,namedPositionVariants,executeNamedPosition} from './cad-named-positions.js'

export const families20 = [
  {commands:meshFromBrepCommands,run:executeMeshFromBrep},
  {commands:arcBlendCommands,run:executeArcBlend,option:arcBlendOption},
  {commands:nurbsSymmetryCommands,run:executeNurbsSymmetry,option:nurbsSymmetryOption},
  {commands:namedCommands21,run:executeNamed21},
  {commands:namedPositionCommands,run:executeNamedPosition},
  {commands:layoutCommands20,run:executeLayout20},
  {commands:containerCommands20,run:executeContainers20},
  {commands:documentCommands20,run:executeDocument20},
  {commands:workflowCommands20,run:executeWorkflow20},
  {commands:gdtCommands,run:executeGdt},
  {commands:textObjectCommands,run:executeTextObject},
  {commands:overlapCommands,run:executeOverlap},
  {commands:subdMesh20,run:executeSubdMesh20,option:subdOption20},
]
export const queries20 = new Set([...Object.keys(layoutCommands20),...Object.keys(workflowCommands20),...Object.keys(containerCommands20),...Object.keys(documentCommands20),...Object.keys(namedCommands21),...Object.keys(namedPositionCommands),...Object.keys(gdtCommands),...Object.keys(textObjectCommands),...Object.keys(overlapCommands),'ToggleSubDDisplay'])
const commands = Object.fromEntries(families20.flatMap(f=>Object.keys(f.commands).map(cmd=>[cmd.toLowerCase(),cmd])))
const nativeVariants=Object.fromEntries(Object.keys(nativeSubd20).map(k=>[k.toLowerCase(),k]))
const variants = {...commands,'symmetry crv':'SymmetryCrv',...layoutVariants20,...containerVariants20,...documentVariants20,...workflowVariants20,...nativeVariants,...namedVariants21,...namedPositionVariants}
export function macro20(signature, transparent=false) {
  if (Object.hasOwn(referenceVariants20,signature)) return ["'"+referenceVariants20[signature]]
  const cmd=Object.hasOwn(variants,signature) && variants[signature]
  if (!cmd || transparent && !queries20.has(cmd)) return null
  return [transparent ? "'"+cmd : cmd]
}

