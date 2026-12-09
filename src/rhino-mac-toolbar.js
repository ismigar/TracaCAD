export const mainBar = 'public-main'
export const mainOne = 'public-main-1'
export const mainTwo = 'public-main-2'
export const macTabs = [
  {
    "id": "public-bar-0",
    "label": "Estàndard",
    "key": "Estàndard",
    "side": "public-main"
  },
  {
    "id": "public-bar-1",
    "label": "Vistes",
    "key": "Vistes",
    "side": "public-main"
  },
  {
    "id": "public-bar-2",
    "label": "Selecció",
    "key": "Selecció",
    "side": "public-main"
  },
  {
    "id": "public-bar-3",
    "label": "Corbes",
    "key": "Corbes",
    "side": "public-main"
  },
  {
    "id": "public-bar-4",
    "label": "Superfícies",
    "key": "Superfícies",
    "side": "public-main"
  },
  {
    "id": "public-bar-5",
    "label": "Sòlids",
    "key": "Sòlids",
    "side": "public-main"
  },
  {
    "id": "public-bar-6",
    "label": "Transforma",
    "key": "Transforma",
    "side": "public-main"
  },
  {
    "id": "public-bar-7",
    "label": "Malles",
    "key": "Malles",
    "side": "public-main"
  },
  {
    "id": "public-bar-8",
    "label": "Dibuix",
    "key": "Dibuix",
    "side": "public-main"
  }
]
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
