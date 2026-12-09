import { zipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { getKernel, readModel9 } from './interop-3dm9.js'
import { Model, owned } from './model.js'

const maxFiles = 128
const maxBytes = 256 * 1024 * 1024
const maxDepth = 16
const maxReferences = 4096
const missingFile = 'No s’ha trobat el fitxer del bloc.'
const errorText = error => error instanceof Error ? error.message : String(error)

export function hasLinkedDefinitions20(model) {
  return owned(keep => {
    const table = keep(model.doc.instanceDefinitions())
    for (let i = 0; i < table.count; i++) {
      const linked = owned(t => {
        const type = t(table.get(i))?.updateType.value
        return type === 2 || type === 3
      })
      if (linked) return true
    }
    return false
  })
}

export function linkedDefinitions20(model, kernel, bytes) {
  if (!hasLinkedDefinitions20(model)) return []
  const doc = kernel.File3dm.fromByteArray(bytes ?? model.bytes())
  if (!doc) throw Error('No s’han pogut llegir les referències del 3DM.')
  const table = doc.allInstanceDefinitions
  const settings = doc.settings
  const definitions = []
  try {
    for (let i = 0; i < table.count; i++) {
      const definition = table.get(i)
      if (!definition) continue
      try {
        const type = definition.updateType.value
        if (type !== 2 && type !== 3) continue
        definitions.push({
          id: definition.id,
          name: definition.name,
          type,
          absolute: definition.sourceArchive || '',
          relative: definition.sourceArchiveRelativePath || '',
          policy: settings.instanceDefinitionLinkUpdate,
          units: definition.unitSystem.value,
          skipNested: definition.skipNestedLinkedDefinitions,
          members: definition.getObjectIds().length,
        })
      } finally {
        definition.delete()
      }
    }
  } finally {
    doc.delete.call(table)
    settings.delete()
    doc.delete()
  }
  return definitions
}

export async function openLinkedSource20(editorKernel, kernel, bytes) {
  const model = new Model(editorKernel)
  try {
    const version = Number(new TextDecoder().decode(bytes.subarray(24, 32)).trim())
    const editable = version === 90 ? (await readModel9(bytes)).bytes : bytes
    model.load(editable)
    model.subdKernel = kernel
    model.linkedBlocks20 = new Map()
    return {
      model,
      rows: model.entries().filter(row => row.visible),
      definitions: linkedDefinitions20(model, kernel, bytes),
    }
  } catch (error) {
    model.dispose()
    throw error
  }
}

function disposeSources(sources) {
  for (const source of sources.values()) source.model.dispose()
  sources.clear()
}

function nestedSources(root) {
  const slots = new Map(), nodes = []
  function add(source) {
    if (slots.has(source)) return slots.get(source)
    const index = nodes.length, children = []
    slots.set(source,index)
    nodes.push({file:source.archive,children})
    for (const [definition,entry] of source.model.linkedBlocks20)
      if (entry.updateSource) children.push({definition,source:add(entry.updateSource)})
    return index
  }
  add(root)
  return nodes
}

// A reference stays in a separate, read-only model so previewing and exporting it leave the active 3DM intact.
export class LinkedModels20 {
  constructor(model, read) {
    this.root = model
    this.read = read
    this.generation = 0
    this.sources = new Map()
    this.archiveRows = []
  }

  clear() {
    this.generation++
    delete this.root.linkedBlocks20
    disposeSources(this.sources)
    this.archiveRows = []
  }

  async refresh(rootToken, originalBytes, options = {}) {
    if (!hasLinkedDefinitions20(this.root)) {
      this.clear()
      return { sources: 0, definitions: 0, warnings: [] }
    }
    const generation = ++this.generation
    const rootDoc = this.root.doc
    const revision = this.root.revision
    const kernel = await getKernel()
    const sources = new Map()
    const links = new Map()
    const archiveRows = []
    const warnings = []
    const embeddedUpdates = new Map()
    let totalBytes = 0

    const visit = async (definitions, container, ancestry, records) => {
      const remaining = Math.max(0, maxReferences - archiveRows.length)
      if (definitions.length > remaining) {
        warnings.push({ name: 'Blocs', path: '', message: 'S’ha superat el límit de referències de bloc.' })
        definitions = definitions.slice(0, remaining)
      }
      for (const def of definitions) archiveRows.push({ container, def })
      for (const def of definitions) {
        if (this.generation !== generation) return
        const entry = { definition: def }
        records.set(def.id, entry)
        try {
          if (ancestry.size > maxDepth) throw Error('S’ha superat la profunditat de blocs enllaçats.')
          const file = await this.read(container, def)
          if (!file) throw Error(missingFile)
          if (ancestry.has(file.token)) throw Error('Referència circular de blocs.')
          let source = sources.get(file.token)
          if (!source) {
            if (sources.size >= maxFiles || totalBytes + file.bytes.length > maxBytes)
              throw Error('Els fitxers superen el límit de memòria per als blocs enllaçats.')
            totalBytes += file.bytes.length
            source = await openLinkedSource20(this.root.r, kernel, file.bytes)
            if (options.replaceEmbedded) source.archive = file
            sources.set(file.token, source)
          }
          if (options.replaceEmbedded) entry.updateSource = source
          if (!def.skipNested && !source.expanded) {
            source.expanded = true
            await visit(source.definitions, file.token, new Set([...ancestry, file.token]), source.model.linkedBlocks20)
          }
          const keepEmbedded = def.type === 2 && def.members > 0 && (def.policy !== 2 || options.replaceEmbedded)
          if (keepEmbedded) entry.embedded = true
          else entry.source = source
          if (options.replaceEmbedded && records === links && def.type === 2) embeddedUpdates.set(def.id,source)
        } catch (error) {
          warnings.push({ name: def.name, id: def.id, path: def.relative || def.absolute, message: errorText(error) })
        }
      }
    }

    try {
      const definitions = linkedDefinitions20(this.root, kernel, originalBytes)
      await visit(definitions, rootToken, new Set([rootToken]), links)
      const current = () => generation === this.generation && this.root.doc === rootDoc && this.root.revision === revision
      let updatedBytes
      for (const [id, source] of embeddedUpdates) {
        if (!current()) break
        const entry = links.get(id), def = entry.definition
        try {
          const result = await options.replaceEmbedded(updatedBytes ?? this.root.bytes(),id,nestedSources(source))
          if (result) {
            const candidate = this.root.r.File3dm.fromByteArray(result)
            if (!candidate) throw Error('La definició de bloc actualitzada no és llegible.')
            try {
              owned(keep => {
                const definition = keep(keep(candidate.instanceDefinitions()).findId(id))
                if (!definition || definition.updateType.value !== 2 || !definition.getObjectIds().length)
                  throw Error('El 3DM no ha conservat la definició vinculada i incrustada.')
              })
            } finally { candidate.delete() }
            updatedBytes = result
            entry.embedded = true
            delete entry.source
          }
        } catch (error) {
          warnings.push({ name: def.name, id, path: def.relative || def.absolute, message: errorText(error) })
        }
      }
      if (!current()) {
        disposeSources(sources)
        return { superseded: true, warnings: [] }
      }
      if (updatedBytes) {
        this.root.change(() => {
          const layer = this.root.activeLayer
          this.root.swap(this.root.r.File3dm.fromByteArray(updatedBytes))
          this.root.activeLayer = layer
        })
      }
      const previous = this.sources
      for (const source of sources.values()) {
        delete source.archive
        for (const link of source.model.linkedBlocks20.values()) delete link.updateSource
      }
      for (const link of links.values()) delete link.updateSource
      this.sources = sources
      this.archiveRows = archiveRows
      this.root.linkedBlocks20 = links
      disposeSources(previous)
      return { sources: sources.size, definitions: definitions.length, warnings }
    } catch (error) {
      disposeSources(sources)
      throw error
    }
  }

  async exportZip() {
    if (!this.archiveRows.length) throw Error('El document no conté definicions de bloc enllaçades.')
    const generation = this.generation
    const files = new Map()
    const warnings = []
    let totalBytes = 0
    for (const { container, def } of this.archiveRows) {
      let file
      try {
        file = await this.read(container, def)
        if (!file) throw Error(missingFile)
      } catch (error) {
        warnings.push({ name: def.name, id: def.id, message: errorText(error) })
        continue
      }
      const name = file.name.replaceAll('\\', '/').split('/').at(-1)
      if (!name || name === '.' || name === '..' || /[\x00-\x1F]/.test(name))
        throw Error('Nom de fitxer de bloc invàlid.')
      const key = name.normalize('NFC').toLowerCase()
      const previous = files.get(key)
      if (previous) {
        warnings.push({ name: def.name, id: def.id, message: 'La definició substitueix el fitxer homònim «' + previous.name + '» del ZIP.' })
        totalBytes -= previous.bytes.length
      }
      totalBytes += file.bytes.length
      if (totalBytes > maxBytes) throw Error('La mida dels blocs supera el límit de l’exportació ZIP.')
      files.set(key, { name: previous?.name ?? name, bytes: file.bytes })
    }
    if (generation !== this.generation) throw Error('El document ha canviat abans d’acabar l’exportació.')
    const contents = Object.create(null)
    for (const { name, bytes } of files.values()) contents[name] = bytes
    return { bytes: zipSync(contents, { level: 6 }), names: [...files.values()].map(file => file.name), warnings }
  }
}
