import { gunzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js'

let catalog, loading
const expanded = new Map()

function bundledCatalog() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'oeis-data.js'
    script.onload = () => {
      script.remove()
      const data = globalThis.tracaOeisData
      delete globalThis.tracaOeisData
      if (Array.isArray(data)) resolve(data)
      else reject(Error('El catàleg local de successions és invàlid.'))
    }
    script.onerror = () => {
      script.remove()
      reject(Error('No s’ha pogut carregar el catàleg local de successions.'))
    }
    document.head.append(script)
  })
}

export function hasSequenceNode(graph) {
  return graph.nodes.some(node => node.type === 'gh2OeisLookup' ||
    (node.type === 'gh2Cluster' && node.params?.definition?.nodes && hasSequenceNode(node.params.definition)))
}

export function sequenceCatalogReady() {
  return !!catalog
}

export function prepareSequenceCatalog() {
  if (!loading) loading = (async () => {
    if (typeof document === 'undefined') {
      const { readFile } = await import('node:fs/promises')
      catalog = JSON.parse(await readFile(new URL('./data/oeis.json', import.meta.url), 'utf8'))
    } else catalog = await bundledCatalog()
  })().catch(error => {
    loading = undefined
    throw error
  })
  return loading
}

export function sequenceLookup([id = 27]) {
  if (!Number.isSafeInteger(id) || id < 1) throw Error('Cal un identificador de successió positiu.')
  if (!catalog) throw Error('S’està carregant el catàleg local de successions.')
  const group = Math.floor(id / 1000)
  if (!expanded.has(group) && catalog[group]) {
    const bytes = Uint8Array.from(atob(catalog[group]), ch => ch.charCodeAt(0))
    expanded.set(group, JSON.parse(strFromU8(gunzipSync(bytes))))
    if (expanded.size > 12) expanded.delete(expanded.keys().next().value)
  }
  const entry = expanded.get(group)?.[id]
  if (!entry?.[1]) throw Error('Successió sense termes al catàleg local.')
  const numbers = entry[1].split(',').map(term => {
    if (!/^-?\d+$/.test(term)) throw Error('La successió conté un terme no enter.')
    const value = Number(term)
    return Number.isSafeInteger(value) ? value : { kind: 'gh2BigInteger', digits: term }
  })
  return [entry[0], numbers]
}
