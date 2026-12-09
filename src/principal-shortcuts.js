// CAD shortcuts use Command on macOS and Control on Windows/Linux.
// Based on the publicly documented Rhino commands and scoped to the model.
const rows=[
  ['ContainerRail','0',false,'Mostra o amaga la barra esquerra'],
  ['Block','b',false,'Defineix un bloc'],
  ['Join','j',false,'Uneix'],
  ['Group','g',false,'Agrupa'],
  ['Ungroup','g',true,'Desagrupa'],
  ['PointsOn','F10',false,'Mostra els punts de control'],
  ['PointsOff','F11',false,'Amaga els punts de control'],
  ['ZoomExtents','e',true,'Encaixa tot el model'],
]
export const principalKeyLegend=rows.map(([,key,shift,title])=>[
  '⌘/Ctrl + '+(shift?'⇧ + ':'')+key.toUpperCase(),title,
])
export const principalKeyMenu=Object.fromEntries(rows.map(([cmd,key,shift])=>[
  cmd,{key:key==='F10'?'\uF70D':key==='F11'?'\uF70E':key,...(shift?{mod:1}:{})},
]))
export const principalKeyHints=Object.fromEntries([
  ...rows.map(([cmd,key,shift])=>[cmd,'Meta+'+(shift?'Shift+':'')+key.toUpperCase()+' Control+'+(shift?'Shift+':'')+key.toUpperCase()]),
  ['CancelAndDeselect','Escape'],
])
export function principalKeyCommand(event) {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || (event.metaKey && event.ctrlKey))return null
  const key=event.key?.toUpperCase()
  if (!event.metaKey && !event.ctrlKey && (event.shiftKey || !['F10','F11'].includes(key)))return null
  return rows.find(([,k,shift])=>k.toUpperCase()===key&&shift===event.shiftKey)?.[0]??null
}
