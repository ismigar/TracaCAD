import { XMLParser } from 'fast-xml-parser'
import { preserveArchiveFileName, readArchiveFileName } from './cad-3dm-file-name.js'
import {hatchSettings,transferHatchSettings} from './hatch-settings.js'
import { nativeNurbsRecords } from './cad-nurbs-history3dm.js'
import { namedPositionSignature } from './cad-named-position-archive.js'

// The v9 binding has a different API and a separate WASM heap from the editor.
// kernel9.js supplies the browser factory and WASM without fetching a file:// URL.
let kernel

async function startKernel() {
  if (typeof document === 'undefined') {
    const packageName = 'rhino3dm-v9'
    const { default: factory } = await import(packageName)
    return factory()
  }
  if (!window.rhino3dm9 || !window.kernelFiles9) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'kernel9.js'
      script.onload = () => { script.remove(); resolve() }
      script.onerror = () => { script.remove(); reject(Error('No s’ha pogut carregar el motor 3DM 9.')) }
      document.head.append(script)
    })
  }
  if (typeof window.rhino3dm9 !== 'function' || !window.kernelFiles9)
    throw Error('Falten els recursos locals del motor 3DM 9.')
  const wasmBinary = Uint8Array.from(atob(window.kernelFiles9), char => char.charCodeAt(0))
  const module = await window.rhino3dm9({ wasmBinary })
  window.kernelFiles9 = null
  return module
}

export function getKernel() {
  if (!kernel) kernel = startKernel().catch(error => { kernel = undefined; throw error })
  return kernel
}

const text = new TextDecoder('utf-8', { fatal: true })
const pluginStrings = '06f3218e-f5ec-4f6c-b74c-14583f0ed7bc'
const pluginRender = '16592d58-4a2f-401d-bf5e-3b87741c1b1b'
const pluginPositions = 'fcea57ae-7c24-4bc5-a067-1dffa6139859'
const emptyRhinoExportTable = 'fbdb1d7f-8cfb-42c1-9858-87cb6315932c'
const namedSectionStyleRecord = '10000027/2000807c'

function uuid(bytes) {
  const h = Array.from(bytes, x => x.toString(16).padStart(2, '0'))
  return [h.slice(0, 4).reverse(), h.slice(4, 6).reverse(), h.slice(6, 8).reverse(),
    h.slice(8, 10), h.slice(10)].map(part => part.join('')).join('-')
}

function bytesOf(input) {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  throw Error('Cal proporcionar les dades binàries d’un fitxer 3DM.')
}

function invalid() { throw Error('El fitxer 3DM és incomplet o conté un registre malmès.') }

// openNURBS opennurbs_3dm.h: 3DM v8/v9 use a 4-byte type and 8-byte chunk length.
// Reading counts from the original bytes also catches objects skipped by the native reader.
function* chunks(view, offset, end) {
  while (offset < end) {
    if (end - offset < 12) invalid()
    const type = view.getUint32(offset, true), start = offset + 12
    let next = start
    if (!(type & 0x80000000)) {
      if (view.getUint32(offset + 8, true) !== 0) invalid()
      next += view.getUint32(offset + 4, true)
      if (next > end) invalid()
    }
    yield { type, start, end: next }
    offset = next
  }
}

function bitmapSignature(view, start, end) {
  // ON_WindowsBitmap::WriteCompressed stores the 40-byte bitmap header and the
  // uncompressed length and CRC of each palette/pixel buffer, even when recompressed.
  if (end - start < 48) invalid()
  const parts = Array.from(new Uint8Array(view.buffer, view.byteOffset + start, 40))
  let offset = start + 40
  const limit = end - 4 // enclosing chunk CRC
  while (offset < limit) {
    if (offset + 4 > limit) invalid()
    const length = view.getUint32(offset, true)
    offset += 4
    parts.push(length)
    if (!length) continue
    if (offset + 5 > limit) invalid()
    parts.push(view.getUint32(offset, true))
    const method = view.getUint8(offset + 4)
    offset += 5
    if (method === 0) offset += length
    else if (method === 1) {
      const block = chunks(view, offset, limit).next().value
      if (block?.type !== 0x40008000) invalid()
      offset = block.end
    } else invalid()
  }
  if (offset !== limit) invalid()
  return parts.join(',')
}

function scan(bytes, version) {
  if (bytes.length < 52) invalid()
  const header = String.fromCharCode(...bytes.subarray(0, 32))
  if (header !== '3D Geometry File Format' + String(version * 10).padStart(9, ' '))
    throw Error('S’esperava un fitxer 3DM de la versió ' + version + '.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = new Map(), plugins = new Map(), properties = new Map(), previews = [], other = []
  let ended = false, history = null
  for (const top of chunks(view, 32, bytes.length)) {
    if (top.type === 0x7fff) {
      if (top.end !== bytes.length || top.end - top.start !== 8 ||
          view.getUint32(top.start, true) !== bytes.length || view.getUint32(top.start + 4, true) !== 0) invalid()
      ended = true
    } else if (top.type === 0x10000017) {
      // Each user table contains the plug-in UUID, its private record and a terminator.
      const [id, blob, last, extra] = chunks(view, top.start, top.end)
      if (id?.type !== 0x20008080 || id.end - id.start < 16 || blob?.type !== 0x20000081 ||
          last?.type !== 0xffffffff || extra) invalid()
      const key = uuid(bytes.subarray(id.start, id.start + 16))
      const records = plugins.get(key) || []
      records.push(bytes.subarray(blob.start, blob.end))
      plugins.set(key, records)
    } else if (top.type >= 0x10000010 && top.type <= 0x1000002a) {
      // Properties/settings are normalized by openNURBS. Their units, views and strings
      // are compared separately. For the component tables keep every native record type.
      if (top.type === 0x10000026 && top.end - top.start > 12) {
        if (history) invalid()
        history = bytes.subarray(top.start, top.end)
      }
      const settings = top.type === 0x10000014 || top.type === 0x10000015
      for (const item of chunks(view, top.start, top.end)) {
        if (item.type === 0xffffffff || (top.type === 0x10000014 && item.type === 0x20008027)) continue
        const key = top.type.toString(16) + '/' + item.type.toString(16)
        const counts = settings ? properties : tables
        counts.set(key, (counts.get(key) || 0) + 1)
        if (top.type === 0x10000014 && item.type === 0x20008025)
          previews.push(bitmapSignature(view, item.start, item.end))
        if (top.type === 0x10000014 && [0x20008022, 0x20008023].includes(item.type))
          other.push([item.type, bytes.subarray(item.start, item.end)])
      }
    } else if (top.type !== 1) {
      other.push([top.type, bytes.subarray(top.start - 12, top.end)])
    }
  }
  if (!ended) invalid()
  return { tables, plugins, properties, previews, other, history, fileName: readArchiveFileName(bytes) }
}

const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i])
const xml = new XMLParser({
  preserveOrder: true, ignoreAttributes: false, processEntities: false,
  parseAttributeValue: false, parseTagValue: false, trimValues: false,
})
const sortKeys = (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v

// AppKit dictionaries do not guarantee insertion order; table order and values still matter.
export const sameNamedStyles = (left,right) =>
  JSON.stringify(left,sortKeys) === JSON.stringify(right,sortKeys)

function equalRenderData(a, b) {
  // RDK v4 stores UTF-8 XML followed by embedded image data. The writer may reorder
  // XML attributes. Preserve child order, attribute values and the remaining binary bytes.
  const parts = bytes => {
    if (bytes.length < 8) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (view.getUint32(0, true) !== 4) return null
    const end = 8 + view.getUint32(4, true)
    if (end > bytes.length) return null
    return [bytes.subarray(8, end), bytes.subarray(end)]
  }
  const x = parts(a), y = parts(b)
  if (!x || !y || !sameBytes(x[1], y[1])) return false
  return JSON.stringify(xml.parse(text.decode(x[0])), sortKeys) ===
    JSON.stringify(xml.parse(text.decode(y[0])), sortKeys)
}

function changed(what) { throw Error('La conversió 3DM alteraria ' + what + '. No s’ha creat la còpia.') }

// The v8 editor writes this empty, image-free render table on the first save
// of a document that had no RDK table. Keep all populated or opaque tables.
const emptyRdk=(()=>{
  const body=new TextEncoder().encode('<xml>\r\n\t<render-content-manager-document>\r\n'+
    '\t\t<material-section/>\r\n\t\t<environment-section/>\r\n\t\t<texture-section/>\r\n'+
    '\t</render-content-manager-document>\r\n</xml>\r\n')
  const bytes=new Uint8Array(12+body.length),view=new DataView(bytes.buffer)
  view.setUint32(0,4,true);view.setUint32(4,body.length,true);bytes.set(body,8)
  return bytes
})()
function meaningfulPlugins(plugins){
  return new Map([...plugins].filter(([id,records])=>{
    if (records.length!==1) return true
    // Rhino's selected-object export can include an empty user table. The
    // editor prunes it. A nonempty record still goes through byte comparison.
    if (id===emptyRhinoExportTable && records[0].length===0) return false
    return id!==pluginRender || !sameBytes(records[0],emptyRdk)
  }))
}

function verifyArchive(a, b, addedHistoryText = false) {
  if (Boolean(a.fileName) !== Boolean(b.fileName) ||
      (a.fileName && !sameBytes(a.fileName, b.fileName))) changed('el nom original del fitxer')
  if (Boolean(a.history) !== Boolean(b.history) ||
      (a.history && !sameBytes(a.history, b.history))) changed('els registres nadius d’historial')
  for (const [key, count] of a.properties)
    if (b.properties.get(key) !== count) changed('una propietat o configuració del document (' + key + ')')
  if (JSON.stringify(a.previews) !== JSON.stringify(b.previews)) changed('la imatge de previsualització')
  for (const [key, count] of a.tables)
    if (b.tables.get(key) !== count) changed('els registres de la taula ' + key)
  for (const [key, count] of b.tables) {
    if (a.tables.has(key)) continue
    // Native files can omit the default dimension style. On opening such a document
    // openNURBS supplies one, and serializes that same model component on the next write.
    if (key === '10000020/20008075' && count === 1) continue
    changed('els registres de la taula ' + key)
  }
  if (a.other.length !== b.other.length || a.other.some(([type, data], i) =>
    type !== b.other[i][0] || !sameBytes(data, b.other[i][1]))) changed('una secció del fitxer')
  const sourcePlugins=meaningfulPlugins(a.plugins),resultPlugins=meaningfulPlugins(b.plugins)
  if (addedHistoryText && !sourcePlugins.has(pluginStrings)) resultPlugins.delete(pluginStrings)
  if (sourcePlugins.size !== resultPlugins.size) changed('les dades dels complements')
  for (const [id, records] of sourcePlugins) {
    const other = resultPlugins.get(id)
    if (records.length !== other?.length) changed('el complement ' + id)
    // Document user text is rewritten with a different archive version and its
    // actual keys/values are compared below. All opaque payloads must match exactly.
    if (id === pluginStrings) continue
    if (records.some((data, i) => !sameBytes(data, other[i]) &&
        (id !== pluginRender || !equalRenderData(data, other[i])))) changed('el contingut del complement ' + id)
  }
}

// Use the Embind lifetime operation even for tables whose delete(id) removes a row.
// Iterators and property getters return owned handles too.
function owned(handle, read) {
  try { return read(handle) }
  finally {
    if (handle?.isDeleted && !handle.isDeleted()) {
      let base = Object.getPrototypeOf(handle)
      while (!Object.hasOwn(base, 'isDeleted')) base = Object.getPrototypeOf(base)
      base.delete.call(handle)
    }
  }
}

function iteratorRows(iterator, read) {
  return owned(iterator, cursor => {
    const result = []
    for (let item = cursor.next(); !item.done; item = cursor.next())
      result.push(owned(item.value, read))
    return result
  })
}

function rows(table, read) {
  return owned(table, t => iteratorRows(t[Symbol.iterator](), read))
}

function manifestRows(doc, r, hasHistory, hasNamedStyles, read) {
  if (!hasHistory && !hasNamedStyles) return rows(doc.manifest, read)
  // The WASM manifest has no wrappers for history records or named section styles.
  const types = r.ModelComponentType
  return owned(doc.manifest, manifest =>
    Array.from({ length: types.NumOf.value - 1 }, (_, index) => index + 1)
      .filter(type => type !== types.HistoryRecord.value && type !== types.SectionStyle.value)
      .flatMap(type => iteratorRows(manifest.getEnumerator(types.values[type]), read)))
}

function componentSignature(c, implicitDimStyle, archiveVersion, unavailable, clippingObjects, positions) {
  const type = c.constructor.name
  // An implicit style has no source record. Its internal defaults are normalized on
  // its first save, while the ID, name and index used by the document are preserved.
  const crc = type === 'DimensionStyle' && implicitDimStyle ? null : c.dataCRC?.(0)
  const info = [type, c.componentType.value, c.id, c.index, c.name, crc]
  if (type==='HatchPattern') info.push(c.description,c.fillType.value,c.hatchLineCount,hatchSettings(c,archiveVersion))
  if ('geometry' in c) {
    info.push(owned(c.geometry, g => {
      if (!g) {unavailable.add(c.id.toLowerCase());return null}
      const clipping = g.objectType.value === 536870912
      if (clipping) clippingObjects.add(c.id.toLowerCase())
      // ClippingPlaneSurface.DataCRC varies across reads of identical bytes.
      // Compare a deterministic encoding here and the complete v8 record natively.
      const crc = clipping ? 0 : g.dataCRC(0)
      // Some native annotations have no DataCRC implementation.
      const encoding=positions || !crc ? g.encode() : null
      return [g.constructor.name,g.objectType.value,
        (positions && namedPositionSignature(encoding)) || crc || encoding.data,g.getUserStrings()]
    }), owned(c.attributes, a => [a.objectId, a.name, a.layerIndex, a.materialIndex, a.linetypeIndex,
      a.objectColor, a.colorSource.value, a.mode.value, a.visible, a.space.value, a.viewportId,
      a.getGroupList(), a.getUserStrings()]))
  }
  return [c.id, JSON.stringify(info)]
}

function signature(doc, implicitDimStyle, r, archive, hasNamedStyles = false) {
  const unavailable=new Set(), clippingObjects=new Set()
  const positions=archive.plugins.has(pluginPositions)
  const components = new Map(manifestRows(doc, r, archive.history, hasNamedStyles, c =>
    componentSignature(c, implicitDimStyle, doc.archiveVersion, unavailable, clippingObjects,positions)))
  const view = v => {
    // ViewInfo owns its viewport and releases it with the view.
    const p = v.viewport
    return [v.name, v.namedViewId, v.viewType.value, p.id, p.cameraLocation, p.cameraDirection, p.cameraUp]
  }
  const metadata = {
    unitats: owned(doc.settings, s => [s.modelUnitSystem.value, s.pageUnitSystem.value,
      s.modelAbsoluteTolerance, s.pageAbsoluteTolerance, s.modelAngleToleranceRadians,
      s.pageAngleToleranceRadians, s.modelRelativeTolerance, s.pageRelativeTolerance]),
    vistes: rows(doc.allViews, view),
    vistesAmbNom: rows(doc.allNamedViews, view),
    plans: rows(doc.allNamedConstructionPlanes, c => [c.name, c.plane, c.gridSpacing, c.gridLineCount]),
    textos: owned(doc.strings, t => Array.from({ length: t.count }, (_, i) => {
      const key = t.getKey(i)
      return [key, t.getValue(key)]
    }).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  }
  const authoredViews = metadata.textos.find(([key]) => key === 'tracacad.cameras.v1')
  let authoredSections = false
  if (authoredViews) {
    try { authoredSections = Object.values(JSON.parse(authoredViews[1]) || {}).some(v => v?.section) }
    catch { /* The untouched source text is still checked below. */ }
  }
  return { components, metadata, unavailable, clippingObjects, authoredSections,
    pageCount:metadata.vistes.filter(v=>v[2]===1).length }

}

function verifyModel(a, b) {
  if (a.components.size !== b.components.size) changed('el nombre de components del model')
  for (const [id, signature] of a.components)
    if (b.components.get(id) !== signature) changed('el component ' + id)
  for (const key of Object.keys(a.metadata))
    if (JSON.stringify(a.metadata[key]) !== JSON.stringify(b.metadata[key])) changed('les dades del document (' + key + ')')
}

async function verifyLayouts(before,after,input,output,nativeSignatures){
  const compareSections = before.clippingObjects.size || after.clippingObjects.size ||
    before.authoredSections || after.authoredSections
  if(!before.pageCount && !after.pageCount && !before.unavailable.size && !after.unavailable.size && !compareSections)return
  const unavailable=new Set([...before.unavailable,...after.unavailable])
  if(!nativeSignatures)changed(unavailable.size?'la geometria de '+[...unavailable][0]:compareSections?'les dades natives de secció':'les disposicions natives')
  function canonical(report,expected){
    const valid=hash=>typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)
    if(!report||!Array.isArray(report.pages)||report.pages.length!==expected.pageCount||
       !report.pages.every(valid)||!report.details||typeof report.details!=='object'||
       !Object.values(report.details).every(valid))changed('les disposicions natives')
    for(const id of expected.unavailable)if(!Object.hasOwn(report.details,id))changed('la geometria de '+id)
    const sorted = items => Object.entries(items).sort(([a], [b]) => a.localeCompare(b))
    const result = [report.pages, sorted(report.details)]
    if (compareSections) {
      if (!report.clippingObjects || typeof report.clippingObjects !== 'object' ||
          Object.keys(report.clippingObjects).length !== expected.clippingObjects.size ||
          ![...expected.clippingObjects].every(id => valid(report.clippingObjects[id])) ||
          !Array.isArray(report.namedSectionFields) ||
          report.namedSectionFields.length !== expected.metadata.vistesAmbNom.length ||
          !report.namedSectionFields.every(valid)) changed('les dades natives de secció')
      result.push(sorted(report.clippingObjects), report.namedSectionFields)
    }
    return JSON.stringify(result)
  }
  const [source,result]=await Promise.all([nativeSignatures(input),nativeSignatures(output)])
  if(canonical(source,before)!==canonical(result,after))changed(compareSections ? 'les dades natives de les vistes o seccions' : 'un plànol o un detall nadiu')
}

async function convert(input, from, to, nativeSignatures) {
  const bytes = bytesOf(input), source = scan(bytes, from), r = await getKernel()
  const result=owned(r.File3dm.fromByteArray(bytes), doc => {
    if (!doc || doc.archiveVersion !== from * 10) invalid()
    const implicitDimStyle = !source.tables.has('10000020/20008075')
    const before = signature(doc, implicitDimStyle, r, source)
    transferHatchSettings(r,doc,from,to)
    const raw = owned(new r.File3dmWriteOptions(), options => {
      options.version = to
      options.saveUserData = true
      options.enableRenderMeshes(r.ObjectType.SubD, true)
      options.enableAnalysisMeshes(r.ObjectType.SubD, true)
      return doc.toByteArray(options)
    })
    if (!raw?.length) throw Error('El motor no ha pogut escriure el fitxer 3DM.')
    const output = preserveArchiveFileName(raw, source.fileName)
    const archived = scan(output, to)
    verifyArchive(source, archived)
    const after = owned(r.File3dm.fromByteArray(output), converted => {
      if (!converted || converted.archiveVersion !== to * 10) invalid()
      return signature(converted, implicitDimStyle, r, archived)
    })
    verifyModel(before,after)
    const opaque = [...meaningfulPlugins(source.plugins).keys()].filter(id => id !== pluginRender && id !== pluginStrings)
    return { bytes: output,before,after,warnings: opaque.length ? [
      'La còpia conserva dades binàries de complements que Traça no pot editar (' + opaque.join(', ') + ').',
    ] : [] }
  })
  await verifyLayouts(result.before,result.after,bytes,result.bytes,nativeSignatures)
  return {bytes:result.bytes,warnings:result.warnings}
}

export const readModel9 = (bytes,nativeSignatures) => convert(bytes,9,8,nativeSignatures)
export const writeModel9 = async (bytes,nativeSignatures) => (await convert(bytes,8,9,nativeSignatures)).bytes
export const hasNamedSectionStyles = bytes => scan(bytesOf(bytes), 9).tables.has(namedSectionStyleRecord)

// Keep the v9 original as the authority for the records that v8 cannot store.
// Compare the rest of the model before accepting a style-free working archive.
export async function detachNamedSectionStyles(input, transfer, nativeSignatures) {
  const source = bytesOf(input)
  const archive = scan(source, 9)
  if (!archive.tables.delete(namedSectionStyleRecord)) return source
  const detached = preserveArchiveFileName(bytesOf(await transfer('detach', source)), archive.fileName)
  const working = scan(detached, 9)
  verifyArchive(archive, working)
  const r = await getKernel()
  const implicit = !archive.tables.has('10000020/20008075')
  const snapshot = (bytes, records, named) => owned(r.File3dm.fromByteArray(bytes), doc => {
    if (!doc) invalid()
    return signature(doc, implicit, r, records, named)
  })
  const before = snapshot(source, archive, true), after = snapshot(detached, working, false)
  verifyModel(before, after)
  // Named references are intentionally absent in the working version. Restore
  // them before checking all the native clipping attributes and viewport data.
  const restored = await attachNamedSectionStyles(detached, source, transfer)
  await verifyLayouts(before, after, source, restored, nativeSignatures)
  return detached
}

export async function attachNamedSectionStyles(input, original, transfer, copies) {
  const edited = bytesOf(input), source = scan(bytesOf(original), 9)
  const count = source.tables.get(namedSectionStyleRecord)
  if (!count) return edited
  const before = scan(edited, 9)
  const result = preserveArchiveFileName(bytesOf(await transfer('attach', edited, original, copies)), before.fileName)
  const after = scan(result, 9)
  if (after.tables.get(namedSectionStyleRecord) !== count) changed('la taula d’estils de secció')
  after.tables.delete(namedSectionStyleRecord)
  verifyArchive(before, after)
  return result
}

// A named-style edit cannot alter the rest of the model or the native layouts.
export async function verifyNamedStyleEdit(beforeBytes, afterBytes, nativeSignatures, added=0) {
  const before=scan(beforeBytes,9), after=scan(afterBytes,9)
  if (added) {
    const originalCount=before.tables.get(namedSectionStyleRecord)??0
    if (added!==1 || after.tables.get(namedSectionStyleRecord)!==originalCount+1)
      changed('la taula d’estils de secció')
    before.tables.delete(namedSectionStyleRecord)
    after.tables.delete(namedSectionStyleRecord)
  }
  verifyArchive(before,after)
  const r=await getKernel(), implicit=!before.tables.has('10000020/20008075')
  const snapshot=(bytes,archive)=>owned(r.File3dm.fromByteArray(bytes),doc=>{
    if(!doc) invalid()
    return signature(doc,implicit,r,archive,true)
  })
  const a=snapshot(beforeBytes,before), b=snapshot(afterBytes,after)
  verifyModel(a,b)
  await verifyLayouts(a,b,beforeBytes,afterBytes,nativeSignatures)
}

// The legacy editor may normalize or drop records that the v9 reader itself
// preserves. Only attach the source URL after also checking the editor's output.
export async function verifyEditable9(sourceBytes, editorBytes,nativeSignatures) {
  const source = scan(sourceBytes,9), editor = scan(editorBytes,8), r = await getKernel()
  const sliceHistory = nativeNurbsRecords(sourceBytes)
    .filter(({record,managed})=>record.cmd==='ExtractClippingSlices' && !managed)
    .map(({record})=>record)
  const hasNewStringTable = !source.plugins.has(pluginStrings) && editor.plugins.has(pluginStrings)
  verifyArchive(source,editor,hasNewStringTable && sliceHistory.length>0)
  const implicit = !source.tables.has('10000020/20008075')
  const snapshot = (bytes, archive) => owned(r.File3dm.fromByteArray(bytes), doc => {
    if (!doc) invalid()
    return signature(doc, implicit, r, archive)
  })
  const before = snapshot(sourceBytes, source), after = snapshot(editorBytes, editor)
  const addedHistoryText = reconcileSliceHistoryText(sliceHistory,before.metadata,after.metadata)
  if (hasNewStringTable && !addedHistoryText) changed('les dades dels complements')
  verifyModel(before,after)
  await verifyLayouts(before,after,sourceBytes,editorBytes,nativeSignatures)
}

function reconcileSliceHistoryText(history,before,after) {
  if (!history.length) return false
  const old = new Map(before.textos), next = new Map(after.textos)
  const keys = ['tracacad.surface-history.v1','tracacad.native-symmetry-history.v1']
  const knownIds = new Set(history.map(r=>r.nativeId))
  const knownRows = new Set(history.map(r=>JSON.stringify(r,sortKeys)))
  let adopted = false
  for (const [i,key] of keys.entries()) {
    if (!next.has(key) || old.get(key)===next.get(key)) continue
    try {
      const entries=JSON.parse(next.get(key)), prior=old.has(key) ? JSON.parse(old.get(key)) : []
      if (!Array.isArray(entries) || !Array.isArray(prior) || !entries.length) continue
      const archives = entry=>knownIds.has(i ? entry : entry?.cmd==='ExtractClippingSlices' && entry.nativeId)
      const matches = entry=>i ? archives(entry) : knownRows.has(JSON.stringify(entry,sortKeys))
      if (!entries.filter(archives).every(matches) ||
          JSON.stringify(entries.filter(entry=>!archives(entry)))!==JSON.stringify(prior.filter(entry=>!archives(entry))))
        continue
      if (old.has(key)) next.set(key,old.get(key))
      else next.delete(key)
      adopted = true
    } catch { /* Leave unrecognized text for the regular comparison. */ }
  }
  if (adopted) after.textos = [...next]
  return adopted
}
