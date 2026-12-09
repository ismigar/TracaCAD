const field = /%<\s*UserText\s*\(([^\r\n]*?)\)\s*>%/gi
function parseField(match) {
    try {
      const items = JSON.parse('['+match[1]+']')
      if (items.length>=2 && items.length<=4 && items.every(s=>typeof s==='string') &&
        items[0].toLowerCase()==='block' && items[1]) return {key:items[1],prompt:items[2]??'',value:items[3]??''}
    } catch { /* Fields may also refer to documents or to other expressions. */ }
}
export function fieldsOfBlockText20(text) {
  return Array.from(String(text || '').matchAll(field),parseField).filter(Boolean)
}
export function displayBlockText20(text,attributes) {
  return String(text || '').replace(field,(raw,args)=>{
    const item=parseField([raw,args])
    return item ? attributes.get(item.key.toLowerCase())??item.value : raw
  })
}
export function memberBlockFields20(m,ids) {
  const result=new Map()
  for (const id of ids) m.withObject(id,(g)=>{
    if (!(g instanceof m.r.Text)) return
    for (const item of fieldsOfBlockText20(g.plainTextWithFields)) {
      if (!result.has(item.key.toLowerCase())) result.set(item.key.toLowerCase(),item)
    }
  })
  return [...result.values()]
}
export const blockAttributeFields20=(m,definition)=>memberBlockFields20(m,definition.getObjectIds())
export function writeMissingBlockFields20(m,definition,attributes) {
  const present=new Set(attributes.getUserStrings().map(([key])=>key.toLowerCase()))
  const items=blockAttributeFields20(m,definition).filter(f=>!present.has(f.key.toLowerCase()))
  for(const f of items) attributes.setUserString(f.key,f.value)
  return items
}
