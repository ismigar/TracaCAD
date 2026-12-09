const key='tracacad.viewport-visibility.v1'

export function readViewVisibility(model) {
  return JSON.parse(model.documentText(key)||'{}')
}

export function writeViewVisibility(model,state) {
  model.documentText(key,JSON.stringify(state))
}

export function visibilityInView(model,name) {
  const row=readViewVisibility(model)[name]
  return {
    hidden:[...new Set([...(row?.hidden??[]),...(row?.isolation??[]).flat()])],
    layerIds:row?.layerIds??[],
    shown:row?.shown??[],
  }
}

export function hiddenLayerIds(model,visibility) {
  if (visibility.layerIds) return visibility.layerIds
  const indices=new Set(visibility.layers??[])
  return indices.size ? model.layerList().filter(l=>indices.has(l.index)).map(l=>l.id) : []
}

export function visibilityFilter(model,visibility) {
  const hidden=new Set(visibility.hidden??[]), shown=new Set(visibility.shown??[])
  const ids=new Set(hiddenLayerIds(model,visibility))
  const indices=new Set()
  if (ids.size) {
    const layers=model.layerList(), byId=new Map(layers.map(l=>[l.id,l]))
    for (const layer of layers) {
      const visited=new Set()
      for (let cursor=layer;cursor&&!visited.has(cursor.id);cursor=byId.get(cursor.parent)) {
        if (ids.has(cursor.id)) {indices.add(layer.index);break}
        visited.add(cursor.id)
      }
    }
  }
  return entry=>hidden.has(entry.id) || indices.has(entry.layer) && !shown.has(entry.id)
}

export function hiddenInView(model,name,entries) {
  const visibility=visibilityInView(model,name)
  const hidden=new Set(visibility.hidden)
  if (visibility.layerIds.length) {
    const filter=visibilityFilter(model,visibility)
    for (const entry of entries??model.entries()) if (filter(entry)) hidden.add(entry.id)
  }
  return hidden
}

export function replaceViewVisibility(model,name,visibility) {
  const state=readViewVisibility(model)
  const hidden=[...new Set(visibility.hidden??[])], layerIds=[...new Set(hiddenLayerIds(model,visibility))]
  const shown=layerIds.length ? [...new Set(visibility.shown??[])] : []
  if (!hidden.length && !layerIds.length && !Object.hasOwn(state,name)) return false
  model.change(()=>{
    if (hidden.length || layerIds.length) state[name]={hidden,layerIds,shown,isolation:[]}
    else delete state[name]
    writeViewVisibility(model,state)
  })
  return true
}
