import { workspaceTabs, mainBar, mainOne, mainTwo } from './public-workspace.js'
export { mainBar, mainOne, mainTwo }
export const macTabs = workspaceTabs.map(([id,key,label])=>({id,key,label,side:mainBar}))
const art={bars:{},commands:{},columns:1,count:0}
const helpTopics = 'm-cb08f118-783a-4a24-a496-fe0338d255c6'

export function projectToolbar(bar, index, registry, shippedId) {
  const slot = bar.buttons[index]
  const expected = bar.original?.[index]
  const native = bar.packageId === shippedId
  const visual = native ? art.bars[bar.id]?.[index] : null
  const lookup = side => {
    const key = slot[side], id = expected?.[side]
    const command = key && registry?.command(key)
    if (command) return command
    if (native && !bar.unavailable && side === 'left' && id === helpTopics) return {key:'Help',label:'Ajuda de Traça CAD',steps:['Help']}
    return null
  }
  return {
    slot, expected, left:lookup('left'), right:lookup('right'), tile:visual?.[0] ?? null, link:visual?.[1] ?? null,
    windowsOnly:visual?.[2] === 'Win',
  }
}
export function firstCommand(descriptor) {
  if (!descriptor) return ''
  return descriptor.action || (descriptor.steps?.[0] || '').replace(/^\s*[!'_\-\s]+/,'').split(/\s/)[0]
}
export function nativeTile(command) { return art.commands[String(command).toLowerCase()] ?? null }
export const artColumns = art.columns
export const artRows = Math.ceil(art.count / art.columns)
