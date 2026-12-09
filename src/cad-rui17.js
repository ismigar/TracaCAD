import {families19,queries19} from './cad-rui19.js'
import {families20,queries20} from './cad-rui20.js'
import {families18,queries18} from './cad-rui18.js'
import {
  componentCommands,
  componentTransparent,
  componentVariants,
  componentOption,
} from './cad-components.js'
import { lineworkCommands, lineworkOption, executeLinework } from './cad-linework.js'
import { terrainCommands, terrainVariants, terrainOption, executeTerrain } from './cad-terrain.js'
import { surfaces17, surfaceVariants17, surfaceOption17, executeSurface17 } from './cad-surface17.js'
import {
  construction17,
  constructionVariants,
  constructionOption,
  executeConstruction,
} from './cad-construction17.js'
import { blockCommands, blockQueries, blockOption, executeBlocks } from './cad-blocks.js'
import { clippingCommands, clippingVariants, clipOption, executeClipping } from './cad-clipping.js'
const makeSelection = (m, cmd, ids, args, axes, opts, view, h) => {
  if (!h.componentSelection) throw Error('No hi ha una vista per editar-ne els components.')
  h.componentSelection(cmd, ids, args, opts, view)
  return {}
}
const families = [
  ...families20,
  ...families19,
  ...families18,
  { commands: componentCommands, option: componentOption, run: makeSelection },
  { commands: lineworkCommands, option: lineworkOption, run: executeLinework },
  { commands: terrainCommands, option: terrainOption, run: executeTerrain },
  { commands: surfaces17, option: surfaceOption17, run: executeSurface17 },
  { commands: construction17, option: constructionOption, run: executeConstruction },
  { commands: blockCommands, option: blockOption, run: executeBlocks },
  { commands: clippingCommands, option: clipOption, run: executeClipping },
]
export const rui17Commands = Object.assign({}, ...families.map((f) => f.commands))
export const rui17Transparent = new Set(['SubCrv'])
export const rui17Queries = new Set([
  ...queries20,
  ...queries19,
  ...queries18,
  ...Object.keys(componentCommands),
  ...blockQueries,
  'SelOrphanDrawings',
  'ZoomClippingDrawings',
  'PolygonCount',
  'SelClippingPlaneInViewport',
  'ViewClippingSections',
])
export const rui17Variants = {
  ...componentVariants,
  ...terrainVariants,
  ...surfaceVariants17,
  ...constructionVariants,
  ...clippingVariants,
}
export const transparent17 = new Map(
  [
    ...componentTransparent,
    ...[...rui17Queries].filter((k) => !Object.hasOwn(componentCommands, k)),
    'SubCrv',
  ].map((k) => [k.toLowerCase(), k]),
)
export function rui17Option(cmd, s) {
  return families.find((f) => Object.hasOwn(f.commands, cmd))?.option?.(cmd, s) || null
}
export function execute17(m, cmd, ids, args, axes, options, view, hooks, manifold) {
  return families
    .find((f) => Object.hasOwn(f.commands, cmd))
    .run(m, cmd, ids, args, axes, options, view, hooks, manifold)
}
