import {goldActionIds} from './gold-action-list.js'
import { unzipSync } from 'three/addons/libs/fflate.module.js'

export const goldLibraryId = 'traca.library.grasshopper-gold-v1'
const archives = new Map([
  [4835302, ['toolbars', 'f3d68107446cde34e425169551e6b6b859a534e27e19ca6430fc61d70d329eb3']],
  [20415505, ['definitions', '266bc3dce1a9ae75e6a06e9640914c6dff5f8daa158a3686baab4f22ab503b27']],
])
const toolbarHash = '8f11024803d091d1efc9874c3e7d7fb4b7d07db846b01b3f259d91397eab248d'
const toolbarResources = new Set([
  'ToolBar/G Gold.rui',
  'ToolBar/ColorSwtchPro v2.rui',
  'food4rhino/plugin Rhino/GG_GemsONsurface.rhp',
  'food4rhino/plugin Rhino/GG_ProngsONsurface.rhp',
])
const asBytes = (input) => (input instanceof ArrayBuffer ? new Uint8Array(input) : input)
async function digest(bytes) {
  if (!globalThis.crypto?.subtle) throw Error('La verificació SHA-256 del paquet necessita Web Crypto.')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
export function isGoldGraphPath(name) {
  return (
    typeof name === 'string' &&
    name.length <= 250 &&
    name.startsWith('Grasshopper Gold/') &&
    /\.gh$/i.test(name) &&
    !/[\\:\u0000-\u001f\u007f]/.test(name) &&
    name.split('/').every((p) => p && p !== '.' && p !== '..')
  )
}
export function goldGraphMacro(script) {
  // These toolbar scripts open one GH document. Player and executable scripts have different interaction.
  const match =
    /^_NoEcho\s+-_Grasshopper\s+:\s*Banner\s+:\s*Disable\s+(?:-_Grasshopper\s+_Document\s+:\s*Close\s+:\s*Enter\s+)?-_Grasshopper\s+_Document\s+_Open\s+"C:\\([^"]+)"\s+:\s*Enter$/i.exec(
      script.trim(),
    )
  const path = match?.[1].replaceAll('\\', '/')
  return isGoldGraphPath(path) ? path : null
}
function goldAction(script, guid) {
  if (Object.hasOwn(goldActionIds,guid)) return {goldAction:goldActionIds[guid]}
  const graph = goldGraphMacro(script)
  if (graph) return graph
  // Only called after verifying the identity of the original G Gold toolbar.
  if (guid === 'd729c6d7-6037-4e5b-953f-b5a4487bacdc') return ['CPlaneWorldTop', 'ViewWorldPerspective']
  const normalized = script.trim().replace(/\s+/g, ' ').toLowerCase()
  const mirror = /^_noecho -mirror 0,0 (0,1|1,0|-?1,1)$/.exec(normalized)
  if (mirror) return ['MirrorCopy 0,0 ' + mirror[1]]
  const snap = /^_noecho _snapsize : applyto=allviewports : (1|0\.5|0\.1)$/.exec(normalized)
  if (snap) return ['SnapSizeAll ' + snap[1]]
  if (normalized === '_snap') return ['GridSnapToggle']
  if (normalized === '_noecho _rotate 0,0 1,0 _copy=yes 180 _enter') return ['ArrayPolar 0,0 2 360']
  if (normalized === '_noecho _rotate 0,0 1,0 _copy=yes 90 180 270 _enter') return ['ArrayPolar 0,0 4 360']
  if (normalized === "_noecho '_viewcapturetofile") return ['ViewCaptureToFile']
  return null
}
export async function goldToolbarResolver(input) {
  const bytes = asBytes(input)
  return bytes instanceof Uint8Array && bytes.length === 7056465 && (await digest(bytes)) === toolbarHash
    ? goldAction
    : null
}
export async function parseGoldArchive(input) {
  const bytes = asBytes(input)
  if (!(bytes instanceof Uint8Array)) return null
  const kind = archives.get(bytes.length)
  if (!kind || (await digest(bytes)) !== kind[1]) return null
  const [type] = kind,
    unsupported = []
  let total = 0
  const files = unzipSync(bytes, {
    filter(file) {
      const take = type === 'toolbars' ? toolbarResources.has(file.name) :
        file.name.startsWith('Grasshopper Gold/') && /\.(gh|ini|txt|png|jpg|3dm)$/i.test(file.name)
      if (!take) {
        if (type === 'toolbars' && /\.(rhp|gha|msi)$/i.test(file.name)) unsupported.push(file.name)
        return false
      }
      total += file.originalSize
      if (file.originalSize > 8 * 1024 * 1024 || total > 24 * 1024 * 1024)
        throw Error('Els recursos del paquet superen la mida admesa.')
      return true
    },
  })
  const entries = Object.entries(files).map(([name, bytes]) => ({ name, bytes }))
  const resources = type === 'definitions' ? entries.filter(f => isGoldGraphPath(f.name)) : entries
  const assets = type === 'definitions' ? entries.filter(f => !isGoldGraphPath(f.name)) : []
  if (resources.length !== (type === 'definitions' ? 57 : 4))
    throw Error('Falten recursos al paquet Grasshopper Gold.')
  return { type, resources, assets, unsupported }
}

export function goldLibraryManifest(resources) {
  const entries = [...resources].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (!entries.length || !entries.every((f) => isGoldGraphPath(f.name)))
    throw Error('La biblioteca no conté definicions Grasshopper Gold vàlides.')
  return {
    format: 'traca-extension',
    version: 1,
    id: goldLibraryId,
    name: 'Grasshopper Gold · Definicions locals',
    commands: entries.map(({ name }, i) => ({
      id: 'definition-' + (i + 1),
      label: name.split('/').at(-1).slice(0, -3),
      dialect: 'graph-resource',
      resource: name,
    })),
  }
}

const database = 'tracacad.local-graph-libraries'
async function access(mode, operation) {
  if (!globalThis.indexedDB) throw Error('L’emmagatzematge local de definicions no està disponible.')
  const db = await new Promise((resolve, reject) => {
    const opening = indexedDB.open(database, 2)
    opening.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) opening.result.createObjectStore('definitions')
      if (oldVersion < 2) opening.result.createObjectStore('assets', { keyPath: 'name' })
    }
    opening.onblocked = () => reject(Error('Tanca les altres pestanyes de Traça per actualitzar la biblioteca local.'))
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error || Error('No es pot obrir la biblioteca local.'))
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['definitions', 'assets'], mode)
      const req = operation(tx.objectStore('definitions'), tx.objectStore('assets'))
      tx.oncomplete = () => resolve(req?.result)
      tx.onabort = tx.onerror = () =>
        reject(tx.error || Error('No s’ha pogut actualitzar la biblioteca de definicions.'))
    })
  } finally {
    db.close()
  }
}
export function storeGoldGraphs(resources, assets = []) {
  if (
    !Array.isArray(resources) ||
    !resources.length ||
    !resources.every((f) => isGoldGraphPath(f.name) && f.bytes instanceof Uint8Array) ||
    !Array.isArray(assets) ||
    !assets.every(f => typeof f?.name === 'string' && f.name.startsWith('Grasshopper Gold/') &&
      !isGoldGraphPath(f.name) && f.bytes instanceof Uint8Array)
  )
    throw Error('Biblioteca Grasshopper Gold invàlida.')
  return access('readwrite', (definitions, assetStore) => {
    definitions.clear()
    assetStore.clear()
    for (const file of resources) definitions.put(file.bytes, file.name.toLowerCase())
    for (const file of assets) assetStore.put(file)
  })
}
export async function readGoldGraph(name) {
  if (!isGoldGraphPath(name)) throw Error('Ruta de definició invàlida.')
  const data = await access('readonly', (store) => store.get(name.toLowerCase()))
  if (!data)
    throw Error(
      'La definició local «' +
        name.split('/').at(-1) +
        '» no és a la biblioteca. Importa el ZIP de definicions Grasshopper Gold.',
    )
  return data
}
export async function readLocalGoldAssets() {
  const values = await access('readonly', (_, assets) => assets.getAll())
  return new Map(values.map(({ name, bytes }) => [name, bytes]))
}
export const removeGoldGraphs = () => access('readwrite', (definitions, assets) => {
  definitions.clear()
  assets.clear()
})
