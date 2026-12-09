import { normalizePortableGraphPackage } from './portable-graph-extension.js'
import {scriptedUndoSelected} from './cad-undo-selected.js'
import {modelingOption} from './cad-modeling-options.js'
import {goldActionNames} from './gold-action-list.js'
import {surfaceOption} from './cad-surface-edit.js'
import {meshEditOption} from './cad-mesh-edit.js'
import {arrayOption} from './cad-arrays.js'
import {nativeSubdOption} from './cad-native-subd.js'
// An extension describes geometry commands and graph wiring. All operations are dispatched
// through Traça's existing command interpreter or its parametric evaluator.
import {curveOption} from './cad-curve-edit.js'
import {clipOption} from './cad-clipping.js'
import { canKeepExtensionAlias, commands } from './commands.js'
import { planes } from './math.js'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { isGoldGraphPath } from './jewelry-packages.js'
import { rhinoOptions } from './rhino-macros.js'
import { meshPrimitiveOption } from './cad-mesh-primitives.js'
import { faceToolOption } from './cad-face-tools.js'

const viewCommands = [
  'SelAll',
  'SelNone',
  'ZoomExtents',
  '4View',
  'MaxViewport',
  'Wireframe',
  'Shaded',
  'PointsOn',
  'PointsOff',
]
const localViewCommands = new Map(['GridSnapToggle', 'ViewCaptureToFile', 'CPlaneWorldTop', 'ViewWorldPerspective'].map(name => [name.toLowerCase(), name]))
const allowed = new Map(
  [...Object.keys(commands), ...viewCommands].map((name) => [name.toLowerCase(), name]),
)
const reserved = new Set([
  ...allowed.keys(),
  'select',
  'undo',
  'redo',
  'new',
  'open',
  'save',
  'saveas',
  'help',
  'history',
  'grasshopper',
  'connectors',
  'extensions',
  'graph',
])
const keyPattern = /^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u
const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const numeric = (token) => numberPattern.test(token) && Number.isFinite(Number(token))
const fold = (value) => value.normalize('NFC').toLowerCase()
const stripPrefix = (token) => token.replace(/^[-_]{1,2}/, '')
const words = (s) => s.match(/"[^"]*"|[^\s"]+/g) || []
const isRecord = (v) => v && typeof v === 'object' && !Array.isArray(v)
const shortName = (value) => typeof value === 'string' && keyPattern.test(value)

function requireText(value, what) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Falta ' + what + '.')
  return value.trim()
}
function identifier(value) {
  if (!shortName(value)) throw Error('Identificador de connector invàlid «' + String(value) + '».')
  return fold(value)
}
function list(value, what) {
  if (!Array.isArray(value)) throw Error('Cal una llista de ' + what + '.')
  return value
}
function unique(entries, field, what) {
  const seen = new Set()
  for (const entry of entries) {
    const value = typeof entry === 'string' ? entry : entry[field]
    if (seen.has(value)) throw Error(what + ' duplicat «' + value + '».')
    seen.add(value)
  }
}
function acyclic(adjacencies, what) {
  const counts = new Map([...adjacencies.keys()].map((key) => [key, 0]))
  for (const neighbors of adjacencies.values())
    for (const to of neighbors) counts.set(to, counts.get(to) + 1)
  const queue = [...counts.keys()].filter((id) => !counts.get(id))
  let i = 0
  while (i < queue.length)
    for (const next of adjacencies.get(queue[i++])) {
      const degree = counts.get(next) - 1
      counts.set(next, degree)
      if (degree === 0) queue.push(next)
    }
  if (queue.length !== counts.size) throw Error('Cicle ' + what + '.')
}

function componentRecord(value) {
  if (!isRecord(value)) throw Error('Component de connector invàlid.')
  const id = identifier(value.id),
    label = requireText(value.label ?? value.id, 'el nom del component')
  const inputs = list(value.inputs, 'ports d’entrada').map((v) => requireText(v, 'el nom del port'))
  const outputs = list(value.outputs, 'ports de sortida').map((v) => requireText(v, 'el nom del port'))
  if (!outputs.length) throw Error('El component «' + label + '» necessita una sortida.')
  const source = value.graph
  if (!isRecord(source)) throw Error('Falta el subgraf de «' + label + '».')
  const nodes = list(source.nodes, 'nodes').map((n) => {
    if (!isRecord(n)) throw Error('Node invàlid al component «' + label + '».')
    const id = requireText(n.id, 'la identitat del node'),
      type = requireText(n.type, 'el tipus del node')
    const params = n.params ?? {}
    if (!isRecord(params) || !Number.isFinite(n.x ?? 0) || !Number.isFinite(n.y ?? 0))
      throw Error('Propietats de node invàlides a «' + id + '».')
    return { id, type, x: n.x ?? 0, y: n.y ?? 0, params: structuredClone(params) }
  })
  unique(nodes, 'id', 'Node')
  const byId = new Map(nodes.map((n) => [n.id, n])),
    boundOutputs = new Set(),
    connectedOutputs = new Set()
  const adj = new Map(nodes.map((n) => [n.id, new Set()]))
  for (const node of nodes) {
    if (!['input', 'output'].includes(node.type)) continue
    const i = node.params.index,
      ports = node.type === 'input' ? inputs : outputs
    if (!Number.isInteger(i) || i < 0 || i >= ports.length)
      throw Error('Índex de port invàlid a «' + node.id + '».')
    if (node.type === 'output') {
      if (boundOutputs.has(i)) throw Error('Sortida duplicada a «' + label + '».')
      boundOutputs.add(i)
    }
  }
  const links = list(source.links, 'connexions').map(({ from, out, to, input }) => {
    if (!byId.has(from) || !byId.has(to))
      throw Error('Connexió a un node inexistent de «' + label + '».')
    if (!Number.isInteger(out) || out < 0 || !Number.isInteger(input) || input < 0)
      throw Error('Port invàlid en una connexió de «' + label + '».')
    const start = byId.get(from),
      end = byId.get(to)
    if (
      start.type === 'output' ||
      end.type === 'input' ||
      (start.type === 'input' && out !== 0) ||
      (end.type === 'output' && input !== 0)
    )
      throw Error('Connexió incompatible amb els ports de «' + label + '».')
    if (end.type === 'output') connectedOutputs.add(end.params.index)
    adj.get(from).add(to)
    return { from, out, to, input }
  })
  if (boundOutputs.size !== outputs.length || connectedOutputs.size !== outputs.length)
    throw Error('Cada sortida de «' + label + '» necessita un node output connectat.')
  acyclic(adj, 'al subgraf de «' + label + '»')
  return { id, label, inputs, outputs, graph: { name: source.name || label, nodes, links } }
}

function nativeSteps(steps) {
  if (!steps.length) throw Error('La macro necessita almenys una ordre.')
  let active = null,
    position = 0
  const canon = steps.map((step) => {
    if (typeof step !== 'string') throw Error('La macro ha de contenir línies de text.')
    if ((step.match(/"/g) || []).length % 2) throw Error('Cometes obertes en una macro.')
    const parts = words(step.trim())
    return parts
      .map((token) => {
        const key = stripPrefix(token).toLowerCase()
        const command = allowed.get(key) ?? localViewCommands.get(key)
        if (command) {
          active = command
          position = 0
          return command
        }
        if (!active) throw Error('Cal començar la macro amb una ordre de modelatge compatible.')
        if(modelingOption(active,token)||curveOption(active,token)||nativeSubdOption(active,token)||meshEditOption(active,token)||arrayOption(active,token)||surfaceOption(active,token))return token
        if (meshPrimitiveOption(active, token)) return token
        if (faceToolOption(active, token)) return token
        if (!position && active === 'SubDBox' && /^[xyz]count=[1-3]$/i.test(token)) return token
        if (!position && active.startsWith('Polygon') && /^NumSides=\d+$/i.test(token)) {
          const n = Number(token.split('=')[1])
          if (n >= 3 && n <= 10000) return 'NumSides=' + n
          throw Error('Nombre de costats de polígon invàlid.')
        }
        const spec = commands[active]?.[2][position++]
        if (spec?.type === 'faces' && /^[1-9]\d*(?:-[1-9]\d*)?(?:,[1-9]\d*(?:-[1-9]\d*)?)*$/.test(token))
          return token
        if (['object','objects'].includes(spec?.type) && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(token))return token
        if (spec?.type === 'text' && /^"[^"\r\n]{1,256}"$/.test(token)) return token
        if (numeric(token)) return token
        const coords = token.replace(/^@/, '').split(',')
        if (coords.length >= 2 && coords.length <= 3 && coords.every(numeric)) return token
        if (/^_?close$/i.test(token)) return 'Close'
        throw Error('Ordre o argument de macro incompatible «' + token + '».')
      })
      .join(' ')
  })
  if (!active || !canon[0]) throw Error('La macro ha de començar amb una ordre.')
  return canon
}

// These names have different prompts or topology in Rhino and Traça. Do not reinterpret them.
const rhinoIncompatible = new Set([
  'Loft',
  'Revolve',
  'Mirror',
  'MeshBooleanUnion',
  'MeshBooleanDifference',
  'MeshBooleanIntersection',
  'Subdivide',
])
function rhinoCoordinate(raw, view, pointPrompt) {
  const match = /^(wr|rw|w|r)?(.+)$/i.exec(raw),
    prefix = (match?.[1] || '').toLowerCase()
  let body = match?.[2] || ''
  if (body === '0' && (pointPrompt || prefix)) body = '0,0'
  const fields = body.split(',')
  if (fields.length < 2 || fields.length > 3 || !fields.every(numeric)) return null
  const relative = prefix.includes('r'),
    world = prefix.includes('w')
  const values = fields.map(Number)
  if (world && values.length === 2) values.push(0)
  if (!world && values.length === 3) {
    const axes = typeof view === 'string' ? planes[view] : view?.axes
    if (!axes) throw Error('Pla de construcció desconegut.')
    const [u, v, w] = values
    for (let i = 0; i < 3; i++)
      values[i] = u * axes.x[i] + v * axes.y[i] + w * axes.n[i] + (relative ? 0 : axes.origin?.[i] || 0)
  }
  return (relative ? '@' : '') + values.join(',')
}
export function rhinoSteps(text, view = 'Top') {
  const raw = requireText(text, 'la macro de Rhino').replace(/^!\s*/, '').trim()
  if ((raw.match(/"/g) || []).length % 2) throw Error('Cometes obertes en una macro de Rhino.')
  const remap = /^[-_]*RemapCPlane(?:\s+(_?Copy=_?(?:Yes|No))?\s*(_?CPlane|_?View)\s+("[^"]{1,256}"|[^\s"]{1,256})(?:\s+_?Enter)?)?$/i.exec(raw)
  if (remap) return [remap.slice(1).filter(Boolean).reduce((step, token) => step + ' ' + token, 'RemapCPlane')]
  const translated = rhinoOptions(words(raw), raw, rhinoCoordinate, view)
  if (translated.steps) return translated.steps
  const input = translated.input
  const steps = []
  let segment = [],
    active = null,
    arg = 0,
    sawPoint = false
  function flush() {
    if (segment.length) {
      steps.push(segment.join(' '))
      segment = []
    }
  }
  for (let i = 0; i < input.length; i++) {
    const raw = input[i],
      token = stripPrefix(raw).toLowerCase()
    if (
      token === 'zoom' &&
      stripPrefix(input[i + 1] || '').toLowerCase() === 'all' &&
      stripPrefix(input[i + 2] || '').toLowerCase() === 'extents'
    ) {
      if (active) throw Error('Zoom imbricat en una ordre incompleta.')
      flush()
      steps.push('ZoomExtents')
      i += 2
      continue
    }
    const name = scriptedUndoSelected(raw) ? 'UndoSelectedCount' : allowed.get(token)
    if (name) {
      if (active) throw Error('Ordre «' + name + '» dins d’una altra ordre incompleta.')
      if (rhinoIncompatible.has(name))
        throw Error('Els arguments Rhino de «' + name + '» requereixen una conversió específica.')
      flush()
      segment = [name]
      arg = 0
      sawPoint = false
      active = commands[name] ? name : null
      if (
        active &&
        !commands[name][2].length &&
        !['Curve', 'Polyline', 'Points', 'Lines','InterpCrv'].includes(name) &&
        !(['ExtractClippingSections','ExtractClippingSlices'].includes(name) &&
          (input[i+1]?.includes('=') || /^_?enter$/i.test(input[i+1] || '')))
      )
        active = null
      continue
    }
    if (
      token === 'enter' &&
      ['Polyline', 'Curve', 'Points', 'Lines','InterpCrv'].includes(active) &&
      arg >= (active === 'Curve' ? 3 : active === 'Points' ? 1 : 2)
    ) {
      flush()
      steps.push('')
      active = null
      continue
    }
    if (token === 'close' && ['Polyline', 'Lines'].includes(active) && arg >= 3) {
      segment.push('Close')
      active = null
      continue
    }
    if (!active) throw Error('Ordre o sintaxi Rhino incompatible «' + raw + '».')
    if(modelingOption(active,raw)||curveOption(active,raw)||nativeSubdOption(active,raw)||meshEditOption(active,raw)||arrayOption(active,raw)||surfaceOption(active,raw)){segment.push(raw.replace(/^_/,'').replace('=_','='));continue}
    if (meshPrimitiveOption(active, raw)) {
      segment.push(raw.replace(/^_/, '').replace('=_', '='))
      continue
    }
    if (faceToolOption(active, raw)) {
      segment.push(raw.replace(/^_/, '').replace('=_', '='))
      continue
    }
    if (active === 'SubDBox' && !arg && /^[xyz]count=[1-3]$/i.test(token)) {
      segment.push(token)
      continue
    }
    if (['SaveClippingSectionViews', 'ViewClippingSections'].includes(active) && token === 'all') {
      segment.push('All')
      continue
    }
    if (active === 'ViewClippingSections' && (token === 'enter' || /^(top|front|right|perspective)$/.test(token))) {
      segment.push(token === 'enter' ? '_Enter' : token)
      continue
    }
    if (active === 'PointCloudSection' && token === 'enter' && arg%2===0) {
      segment.push('_Enter')
      if (arg) active = null
      continue
    }
    if (active === 'ExtractClippingSlices' && clipOption(active,raw)) {
      segment.push(raw.replace(/^_/,'').replace('=_','='))
      continue
    }
    if (['ExtractClippingSections','ExtractClippingSlices'].includes(active) && token === 'enter') {
      segment.push('_Enter')
      active = null
      continue
    }
    if (token === 'enter' && commands[active][2][arg]?.optional) {
      flush()
      steps.push('')
      active = null
      continue
    }
    if (active.startsWith('Polygon') && arg === 0 && /^NumSides=\d+$/.test(raw)) {
      segment.push(raw)
      continue
    }
    const variable = ['Polyline', 'Curve', 'Points', 'Lines','InterpCrv'].includes(active)
    const pointPrompt = variable || active==='PointCloudSection' || commands[active][2][arg]?.type === 'point'
    const point = rhinoCoordinate(raw, view, pointPrompt)
    if (['object','objects'].includes(commands[active][2][arg]?.type)){
      if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(raw))throw Error('Identificador d’objecte invàlid.')
      segment.push(raw)
    }else if (commands[active][2][arg]?.type === 'faces') {
      if (!/^[1-9]\d*(?:-[1-9]\d*)?(?:,[1-9]\d*(?:-[1-9]\d*)?)*$/.test(raw))
        throw Error('Índexs de cara invàlids.')
      segment.push(raw)
    } else if (commands[active][2][arg]?.type === 'text') {
      const value = raw.startsWith('"') ? raw.slice(1, -1) : raw
      if (!value || value.length > 256 || (!raw.startsWith('"') && !/^[\p{L}\p{N}.-]+$/u.test(raw)))
        throw Error('Text de paràmetre invàlid.')
      segment.push('"' + value + '"')
    } else if (point) {
      if (point[0] === '@' && !sawPoint)
        throw Error('Cal un primer punt dins la mateixa ordre abans d’una coordenada relativa.')
      segment.push(point)
      sawPoint = true
    } else if (!pointPrompt && numeric(raw)) segment.push(raw)
    else throw Error('Opció o argument Rhino incompatible «' + raw + '».')
    arg++
    if (!variable && active!=='PointCloudSection' && arg === commands[active][2].length) active = null
  }
  flush()
  if (!steps.length) throw Error('La macro és buida.')
  return steps
}

function commandRecord(value) {
  if (!isRecord(value)) throw Error('Ordre de connector invàlida.')
  const id = identifier(value.id),
    label = requireText(value.label ?? value.id, 'el nom de l’ordre')
  if (value.dialect === 'graph-resource') {
    if (!isGoldGraphPath(value.resource)) throw Error('Ruta de definició local invàlida.')
    return { id, label, dialect: 'graph-resource', resource: value.resource }
  }
  if (value.dialect==='gold-action') {
    if(!goldActionNames.has(value.action)) throw Error('Acció de G Gold desconeguda.')
    return {id,label,dialect:'gold-action',action:value.action}
  }
  const steps = list(value.steps, 'passos de macro')
  if (value.dialect === 'rhino') {
    if (steps.length !== 1) throw Error('Un àlies de Rhino conté una macro.')
    const translated = rhinoSteps(steps[0], 'Top')
    if (/^!?\s*[-_]+runpythonscript\b/i.test(steps[0].trim()))
      return { id, label, steps: nativeSteps(translated) }
    return { id, label, dialect: 'rhino', steps: [steps[0]] }
  }
  if (value.dialect !== undefined && value.dialect !== 'traca')
    throw Error('Dialecte de macro desconegut.')
  return { id, label, steps: nativeSteps(steps) }
}
function manifestRecord(data) {
  if (typeof data === 'string') data = JSON.parse(data)
  if (isRecord(data) && data.format === 'traca-extension' && data.version === 2)
    return normalizePortableGraphPackage(data)
  if (!isRecord(data) || data.format !== 'traca-extension' || data.version !== 1)
    throw Error('Cal un manifest traca-extension de versió 1 o 2.')
  const id = identifier(data.id),
    name = requireText(data.name, 'el nom del paquet')
  const cmds = list(data.commands ?? [], 'ordres').map(commandRecord)
  const components = list(data.components ?? [], 'components').map(componentRecord)
  if (!cmds.length && !components.length)
    throw Error('El connector no conté cap ordre ni cap component compatible.')
  unique(cmds, 'id', 'Ordre')
  unique(components, 'id', 'Component')
  const manifest = { format: 'traca-extension', version: 1, id, name, commands: cmds, components }
  if (data.toolbars !== undefined) {
    const names = new Set(cmds.map((c) => c.id))
    const reference = (key) => {
      if (key == null) return null
      const local = identifier(key)
      if (!names.has(local)) throw Error('Ordre inexistent a la barra «' + local + '».')
      return local
    }
    manifest.toolbars = list(data.toolbars, 'barres').map((bar) => {
      if (!isRecord(bar)) throw Error('Barra de connector invàlida.')
      return {
        id: identifier(bar.id),
        label: requireText(bar.label, 'el nom de la barra'),
        buttons: list(bar.buttons, 'botons').map((button) => {
          if (!isRecord(button)) throw Error('Botó de la barra invàlid.')
          return { left: reference(button.left), right: reference(button.right) }
        }),
      }
    })
    unique(manifest.toolbars, 'id', 'Barra')
  }
  return manifest
}

function readText(value) {
  if (typeof value === 'string') return value.replace(/^\ufeff/, '')
  const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : value
  if (!(bytes instanceof Uint8Array)) throw Error('Cal text XML o TXT vàlid.')
  const encoding =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : 'utf-8'
  return new TextDecoder(encoding, { fatal: true }).decode(bytes)
}
export function parseRhinoAliases(source, fileName = 'Àlies Rhino.txt') {
  const text = readText(source)
  const base = (String(fileName).split(/[\\/]/).pop() || 'Àlies Rhino').replace(/\.txt$/i, '')
  const slug =
    base
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'rhino'
  const manifest = {
    format: 'traca-extension',
    version: 1,
    id: 'aliases.' + slug,
    name: base,
    commands: [],
    components: [],
  }
  const warnings = [],
    seen = new Set()
  for (const [index, line] of text
    .replace(/^\ufeff/, '')
    .split(/\r\n|[\r\n]/)
    .entries()) {
    const entry = line.trim()
    if (!entry || entry.startsWith(';')) continue
    try {
      const match = /^(\S+)\s+(.+)$/.exec(entry)
      if (!match) throw Error('Cal un nom d’àlies seguit de la macro.')
      const command = commandRecord({
        id: match[1],
        label: match[1],
        steps: [match[2]],
        dialect: 'rhino',
      })
      if (seen.has(command.id)) throw Error('Àlies duplicat «' + command.label + '».')
      seen.add(command.id)
      manifest.commands.push(command)
    } catch (error) {
      warnings.push('Línia ' + (index + 1) + ' · ' + error.message)
    }
  }
  return { manifest, warnings }
}

function macroGuid(value) {
  if (typeof value !== 'string') return null
  const text = value.replace(/^\{([^}]+)\}$/, '$1')
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)
    ? text.toLowerCase()
    : null
}
function localized(fields, defaultId) {
  for (const field of fields) {
    if (typeof field === 'string' && field.trim()) return field.trim()
    if (!isRecord(field)) continue
    const text = [
      field.locale_1027,
      field['locale_' + defaultId],
      field.locale_1033,
      field.locale_1034,
      ...Object.values(field),
    ].find((v) => typeof v === 'string' && v.trim())
    if (text) return text.trim()
  }
  return ''
}
// McNeel's RUI stores actual toolbar references in tool_bar_item and the command stream
// separately in macros/macro_item. Right and left buttons can share the same macro.
export function parseRhinoToolbar(source, fileName = 'Barra Rhino.rui', resolveAction) {
  const text = readText(source)
  if (/<!DOCTYPE\s|<!ENTITY\s/i.test(text))
    throw Error('Les declaracions DTD queden fora del format de barres admès.')
  const valid = XMLValidator.validate(text)
  if (valid !== true) throw Error('XML RUI invàlid a la línia ' + valid.err.line + '.')
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@',
    parseAttributeValue: false,
    parseTagValue: false,
    isArray: (name) => ['macro_item', 'tool_bar', 'tool_bar_item'].includes(name),
    stopNodes: ['RhinoUI.bitmaps'],
  })
  const root = parser.parse(text).RhinoUI
  if (!isRecord(root) || !Object.hasOwn(root, 'macros'))
    throw Error('Cal un document RhinoUI amb una secció macros.')
  const name =
    String(fileName)
      .split(/[\\/]/)
      .pop()
      .replace(/\.rui$/i, '') || 'Barra Rhino'
  const rootId =
    macroGuid(root['@guid']) ||
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') ||
    'rhino'
  const manifest = {
    format: 'traca-extension',
    version: 1,
    id: 'rui.' + rootId,
    name,
    commands: [],
    components: [],
  }
  const warnings = [],
    entries = root.macros.macro_item || [],
    byId = new Map(),
    labels = new Map(),
    references = new Set()
  const bars = root.tool_bars?.tool_bar || [],
    locale = root['@default_language_id'] || '1033'
  let buttons = 0,
    missingReferences = 0
  for (const bar of bars)
    for (const button of bar.tool_bar_item || []) {
      buttons++
      for (const value of [button.left_macro_id, button.right_macro_id]) {
        if (!value) continue
        const guid = macroGuid(value)
        if (!guid) {
          warnings.push('Referència de botó RUI invàlida.')
          continue
        }
        references.add(guid)
        const label = localized([button.text], locale)
        if (label && !labels.has(guid)) labels.set(guid, label)
      }
    }
  for (const entry of entries) {
    const guid = macroGuid(entry['@guid'])
    if (!guid) {
      warnings.push('Macro RUI amb un GUID invàlid.')
      continue
    }
    if (byId.has(guid)) throw Error('GUID de macro RUI duplicat «' + guid + '».')
    byId.set(guid, entry)
  }
  const requested = bars.length ? references : new Set(byId.keys())
  const families = new Map(), inventory = []
  const layout = { labels: {}, bars: {} }
  for (const guid of requested) {
    const item = byId.get(guid)
    if (!item) {
      missingReferences++
      warnings.push('Botó amb una macro absent «' + guid + '».')
      continue
    }
    const label =
      localized([item.button_text, item.menu_text, item.text], locale) || labels.get(guid) || guid
    layout.labels['m-' + guid] = label
    const macro =
      typeof item.script === 'string'
        ? item.script
            .split(/[\r\n]+/)
            .filter((s) => !s.trimStart().startsWith(';'))
            .join(' ')
            .trim()
        : ''
    const first =
      macro
        .replace(/^!\s*/, '')
        .replace(/^['_-]+/, '')
        .split(/\s+/)[0]
        .toLowerCase() || '(buida)'
    const family = families.get(first) || { command: first, referenced: 0, imported: 0 }
    family.referenced++
    families.set(first, family)
    const status={guid,id:'m-'+guid,label,family:first,script:macro}
    inventory.push(status)
    try {
      if (typeof item.script !== 'string') throw Error('Macro sense script de modelatge.')
      const action = resolveAction?.(macro, guid)
      const command = {id: 'm-' + guid, label}
      if (action?.goldAction) Object.assign(command,{dialect:'gold-action',action:action.goldAction})
      else if (Array.isArray(action)) command.steps = action
      else if (typeof action === 'string') Object.assign(command, {dialect: 'graph-resource', resource: action})
      else Object.assign(command, {dialect: 'rhino', steps: [macro]})
      manifest.commands.push(commandRecord(command))
      family.imported++
    } catch (error) {
      status.reason=error.message
      warnings.push(label + ' · ' + error.message)
    }
  }
  const compatible = new Set(manifest.commands.map((c) => c.id))
  const buttonSide = (raw) => {
    const local = 'm-' + macroGuid(raw)
    return compatible.has(local) ? local : null
  }
  manifest.toolbars = bars.map((bar, i) => ({
    id: macroGuid(bar['@guid']) || 'toolbar-' + (i + 1),
    label: localized([bar.text], locale) || 'Barra ' + (i + 1),
    buttons: (bar.tool_bar_item || []).map((b) => ({
      left: buttonSide(b.left_macro_id),
      right: buttonSide(b.right_macro_id),
    })),
  }))
  const localSide = (raw) => {
    const guid = macroGuid(raw)
    return guid ? 'm-' + guid : null
  }
  for (const [i, bar] of bars.entries())
    layout.bars[manifest.toolbars[i].id] = (bar.tool_bar_item || []).map((button) => ({
      left: localSide(button.left_macro_id),
      right: localSide(button.right_macro_id),
    }))
  const coverage = {
    toolbars: bars.length,
    buttons,
    declaredMacros: entries.length,
    referencedMacros: references.size,
    importedMacros: manifest.commands.length,
    skippedMacros: requested.size - manifest.commands.length - missingReferences,
    unboundMacros: byId.size - [...references].filter((id) => byId.has(id)).length,
    missingReferences,
  }
  return {
    manifest,
    layout,
    warnings,
    coverage,
    inventory,
    families: [...families.values()].sort(
      (a, b) => b.referenced - a.referenced || a.command.localeCompare(b.command),
    ),
  }
}

export class ExtensionRegistry {
  #packages = new Map()
  constructor(savedState = [], isBuiltin = (name) => reserved.has(fold(name))) {
    this.isBuiltin = isBuiltin
    for (const item of list(savedState, 'paquets desats')) {
      if (!isRecord(item) || typeof item.enabled !== 'boolean')
        throw Error('Estat de connectors invàlid.')
      const id = this.install(item.manifest)
      this.setEnabled(id, item.enabled)
    }
  }
  install(data) {
    const manifest = manifestRecord(data),
      id = manifest.id
    if (this.#packages.has(id))
      throw Error('Ja hi ha un connector instal·lat amb la identitat «' + id + '».')
    const packages = [...this.#packages.values(), { manifest, enabled: true }]
    const nodes = new Map()
    for (const { manifest: m } of packages) for (const c of m.components) nodes.set(m.id + ':' + c.id, c)
    const adj = new Map()
    for (const [key, comp] of nodes) {
      const refs = comp.graph.nodes.map((n) => fold(n.type)).filter((type) => nodes.has(type))
      adj.set(key, new Set(refs))
    }
    acyclic(adj, 'entre components de connectors')
    this.#packages.set(id, { manifest, enabled: true })
    return id
  }
  setEnabled(id, enabled) {
    const pkg = this.#packages.get(identifier(id))
    if (!pkg || typeof enabled !== 'boolean') throw Error('Connector o estat desconegut.')
    pkg.enabled = enabled
  }
  remove(id) {
    if (!this.#packages.delete(identifier(id))) throw Error('El connector no està instal·lat.')
  }
  serialize() {
    return structuredClone([...this.#packages.values()])
  }
  list() {
    return [...this.#packages.values()].map(({ manifest: m, enabled }) => ({
      id: m.id,
      name: m.name,
      version: m.version,
      enabled,
      commands: m.commands.length,
      components: m.components.length,
    }))
  }
  #exports(kind) {
    const entries = []
    for (const { manifest, enabled } of this.#packages.values()) {
      if (!enabled) continue
      for (const item of manifest[kind]) {
        entries.push({
          ...item, key: manifest.id + ':' + item.id, packageId: manifest.id,
          ...(kind === 'components' && manifest.version === 2 ? {portableGraph:true} : {}),
        })
      }
    }
    return entries
  }
  commands() {
    return this.#exports('commands').map(({ id, label, key, packageId }) => ({
      id,
      label,
      key,
      packageId,
    }))
  }
  components() {
    return structuredClone(this.#exports('components'))
  }
  toolbars() {
    const result = []
    for (const { manifest, enabled } of this.#packages.values()) {
      if (!enabled) continue
      const ref = (id) => (id ? manifest.id + ':' + id : null)
      for (const bar of manifest.toolbars || [])
        result.push({
          packageId: manifest.id,
          id: bar.id,
          label: bar.label,
          buttons: bar.buttons.map((b) => ({ left: ref(b.left), right: ref(b.right) })),
        })
    }
    return result
  }
  command(key) {
    if (typeof key !== 'string') return null
    const name = fold(key),
      cmds = this.#exports('commands')
    let match
    if (name.includes(':')) match = cmds.find((c) => c.key === name)
    else {
      if (this.isBuiltin(name) && !canKeepExtensionAlias(name)) return null
      const matches = cmds.filter((c) => c.id === name)
      if (matches.length > 1)
        throw Error(
          'Àlies ambigu «' + key + '». Fes servir ' + matches.map((c) => c.key).join(' o ') + '.',
        )
      match = matches[0]
    }
    return match ? structuredClone(match) : null
  }
  component(key) {
    if (typeof key !== 'string') return null
    const entry = this.#exports('components').find((c) => c.key === fold(key))
    return entry ? structuredClone(entry) : null
  }
  invoke(key, submit, activeView = 'Top') {
    const cmd = this.command(key)
    if (!cmd) throw Error('Ordre de connector desconeguda o desactivada «' + key + '».')
    if (cmd.dialect === 'gold-action') throw Error('Aquesta acció necessita el document i la vista actius.')
    if (cmd.dialect === 'graph-resource') throw Error('Cal obrir la definició a l’editor de grafs.')
    const steps = cmd.dialect === 'rhino' ? rhinoSteps(cmd.steps[0], activeView) : cmd.steps
    for (const step of steps) if (submit(step) === false) return false
    return true
  }
}
