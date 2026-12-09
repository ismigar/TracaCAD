import { componentFor } from './graph.js'

const gh1 = new Set(['gh', 'ghx'])
const limits = 134217728

// Save the original, not the normalized import. Only the user's own graph/model contains it.
export function retainGraphOriginal(bytes, name, format) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || !gh1.has(format))
    throw Error('El format del fitxer original no és vàlid.')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return { format, name: String(name), data: btoa(binary) }
}

function originalOf(graph) {
  const gh1Source = graph?.importedOriginal
  if (gh1Source && gh1.has(gh1Source.format)) return gh1Source
  const gh2Source = graph?.gh2Source
  if (gh2Source) return { format: 'ghz', name: gh2Source.fileName, data: gh2Source.archive }
  return null
}

export function canRecoverGraphOriginal(graph) {
  const source = originalOf(graph)
  return typeof source?.data === 'string' && source.data.length > 0 && source.data.length <= limits
}

export function recoverGraphOriginal(graph) {
  if (!canRecoverGraphOriginal(graph)) throw Error('No hi ha cap fitxer original recuperable.')
  const { name, format, data } = originalOf(graph)
  const filename = String(name || 'Definició').split(/[\\/]/).at(-1).replace(/[\x00-\x1f]/g, '').trim()
  const safe = filename && filename !== '.' && filename !== '..' ? filename : 'Definició'
  return {
    bytes: Uint8Array.from(atob(data), c => c.charCodeAt(0)),
    name: safe.toLowerCase().endsWith('.' + format) ? safe : safe + '.' + format,
    format,
  }
}

export function graphImportCoverage(graph, registry) {
  return {
    original: canRecoverGraphOriginal(graph),
    unsupported: (graph?.nodes ?? [])
      .filter(n => !['group', 'scribble'].includes(n.type) && componentFor(n, registry).unsupported),
  }
}
