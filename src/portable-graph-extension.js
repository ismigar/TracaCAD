/** Version 2 declarative extensions. Do not introduce I/O, host commands, or dynamic
 * execution here. An extension can compose only the fixed Traça operations below.
 * Keep the signatures and limits stable for V2, and add another version for ABI changes. */
export const portableLimits = Object.freeze({
  components: 16,
  ports: 8,
  nodes: 64,
  links: 128,
  packageNodes: 512,
  packageLinks: 1024,
  label: 96,
  number: 1e12,
  inputBranches: 256,
  inputValues: 1024,
  pathDepth: 12,
})

const number = 'number', point = 'point', shape = 'shape'
const unary = [[number], [number]]
const binary = [[number, number], [number]]
const operations = new Map([
  ['addition', binary], ['subtraction', binary], ['multiply', binary], ['division', binary],
  ['minimum', binary], ['maximum', binary], ['abs', unary], ['negative', unary], ['sqrt', unary],
  ['pointXYZ', [[number, number, number], [point]]],
  ['line', [[point, point], [shape]]],
  ['circle', [[point, number], [shape]]],
])
const idPattern = /^[a-z][a-z0-9._-]{0,47}$/
const forbiddenIds = new Set(['constructor', 'prototype'])
const fail = message => { throw Error('Connector paramètric V2 · ' + message) }

function fields(value, expected, what) {
  if (!value || typeof value !== 'object' ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(key => !expected.includes(key) || !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value')))
    fail(what + ' té camps no admesos.')
}
function bounded(array, min, max, what) {
  if (!Array.isArray(array) || array.length < min || array.length > max)
    fail(what + ' ha de tenir entre ' + min + ' i ' + max + ' elements.')
  // Only JSON arrays accepted. Reject holes, accessors and properties outside the indexed data.
  if (Reflect.ownKeys(array).length !== array.length + 1)
    fail(what + ' no és una llista JSON.')
  for (let i=0; i<array.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(array, String(i))
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail(what + ' no és una llista JSON.')
  }
  return array
}
function id(value, what) {
  if (typeof value !== 'string' || !idPattern.test(value) || forbiddenIds.has(value))
    fail(what + ' no és un identificador en minúscules vàlid.')
  return value
}
function label(value, what) {
  if (typeof value !== 'string' || !value.trim() || value.length > portableLimits.label || /[\u0000-\u001f]/u.test(value))
    fail(what + ' ha de ser un text no buit de fins a ' + portableLimits.label + ' caràcters.')
  return value.trim()
}
const magnitude = x => Number.isFinite(x) && Math.abs(x) <= portableLimits.number
function coordinate(v) {
  if (v === undefined) return 0
  if (!magnitude(v)) fail('Les coordenades del llenç han de ser nombres finits dins del límit.')
  return v
}
function index(i, length, what) {
  if (!Number.isSafeInteger(i) || i < 0 || i >= length) fail(what + ' no existeix.')
  return i
}

function component(raw) {
  fields(raw, ['id', 'label', 'inputs', 'outputs', 'graph'], 'El component')
  const componentId = id(raw.id, 'El component')
  const name = label(raw.label, 'El nom del component')
  const ports = (values, min) => bounded(values, min, portableLimits.ports, 'Els ports').map(v => label(v, 'El nom del port'))
  const inputs = ports(raw.inputs, 0), outputs = ports(raw.outputs, 1)
  fields(raw.graph, ['name','nodes','links'], 'El graf')
  const graphName = raw.graph.name === undefined ? name : label(raw.graph.name, 'El nom del graf')
  const inputBindings = new Set(), outputBindings = new Set(), graphNodes = new Map()
  const nodes = bounded(raw.graph.nodes, 1, portableLimits.nodes, 'Els nodes').map(rawNode => {
    fields(rawNode, ['id','type','x','y','params'], 'El node')
    const nodeId = id(rawNode.id, 'El node')
    if (graphNodes.has(nodeId)) fail('Node duplicat «' + nodeId + '».')
    const type = rawNode.type, rawParameters = Object.hasOwn(rawNode, 'params') ? rawNode.params : {}
    let params = {}, signature
    if (type === 'input' || type === 'output') {
      fields(rawParameters, ['index'], 'Els paràmetres del port')
      const entry = type === 'input'
      const port = index(rawParameters.index, (entry ? inputs : outputs).length, 'El port')
      const bindings = entry ? inputBindings : outputBindings
      if (bindings.has(port)) fail('Port de frontera duplicat.')
      bindings.add(port)
      params = { index:port }
      signature = entry ? [[], [number]] : [['any'], []]
    } else if (type === 'number') {
      fields(rawParameters, ['value'], 'La constant')
      if (!magnitude(rawParameters.value)) fail('La constant ha de ser un nombre finit dins del límit.')
      params = { value:rawParameters.value }
      signature = [[], [number]]
    } else {
      signature = operations.get(type)
      if (!signature) fail('Operació no admesa «' + (typeof type === 'string' ? type.slice(0, 60) : '?') + '».')
      fields(rawParameters, [], 'L’operació')
    }
    const node = {id:nodeId, type, x:coordinate(rawNode.x), y:coordinate(rawNode.y), params}
    graphNodes.set(nodeId, {signature, to:new Set(), from:new Set(), occupied:new Set()})
    return node
  })
  if (inputBindings.size !== inputs.length || outputBindings.size !== outputs.length)
    fail('Cada port declarat necessita exactament un node de frontera.')

  const links = bounded(raw.graph.links, 0, portableLimits.links, 'Les connexions').map(rawLink => {
    fields(rawLink, ['from','out','to','input'], 'La connexió')
    const {from, to} = rawLink, start = graphNodes.get(from), end = graphNodes.get(to)
    if (!start || !end) fail('La connexió apunta a un node que no existeix.')
    const out = index(rawLink.out, start.signature[1].length, 'El port de sortida')
    const input = index(rawLink.input, end.signature[0].length, 'El port d’entrada')
    const targetType = end.signature[0][input]
    if (targetType !== 'any' && targetType !== start.signature[1][out])
      fail('Els tipus del cable no coincideixen.')
    if (end.occupied.has(input)) fail('Un port d’entrada admet un sol cable.')
    end.occupied.add(input)
    start.to.add(to)
    end.from.add(from)
    return {from, out, to, input}
  })

  for (const [nodeId, n] of graphNodes) if (n.occupied.size !== n.signature[0].length)
    fail('Falta connectar una entrada de «' + nodeId + '».')
  const inDegree = new Map([...graphNodes].map(([key, n]) => [key, n.from.size]))
  const queue = [...inDegree].filter(([,n]) => n === 0).map(([key]) => key)
  for (let i=0; i<queue.length; i++) for (const key of graphNodes.get(queue[i]).to) {
    const count = inDegree.get(key) - 1
    inDegree.set(key, count)
    if (count === 0) queue.push(key)
  }
  if (queue.length !== nodes.length) fail('El subgraf conté un cicle.')
  const reachable = new Set(nodes.filter(n => n.type === 'output').map(n => n.id))
  const walk = [...reachable]
  for (let i=0; i<walk.length; i++) for (const key of graphNodes.get(walk[i]).from) if (!reachable.has(key)) {
    reachable.add(key)
    walk.push(key)
  }
  if (reachable.size !== nodes.length) fail('Tots els nodes han d’alimentar alguna sortida.')

  return {id:componentId, label:name, inputs, outputs, graph:{name:graphName, nodes, links}}
}

export function normalizePortableGraphPackage(raw) {
  fields(raw, ['format','version','profile','id','name','components','commands'], 'El manifest')
  if (raw.format !== 'traca-extension' || raw.version !== 2 || raw.profile !== 'portable-graph')
    fail('Cal el perfil portable-graph de versió 2.')
  if (Object.hasOwn(raw,'commands')) bounded(raw.commands, 0, 0, 'Les ordres')
  const idValue = id(raw.id, 'El paquet'), name = label(raw.name, 'El nom del paquet')
  const ids = new Set()
  let nodeCount = 0, linkCount = 0
  const components = bounded(raw.components, 1, portableLimits.components, 'Els components').map(entry => {
    const n = component(entry)
    if (ids.has(n.id)) fail('Component duplicat «' + n.id + '».')
    ids.add(n.id)
    nodeCount += n.graph.nodes.length
    linkCount += n.graph.links.length
    if (nodeCount > portableLimits.packageNodes || linkCount > portableLimits.packageLinks)
      fail('El paquet supera el límit total de nodes o connexions.')
    return n
  })
  return {format:'traca-extension', version:2, profile:'portable-graph', id:idValue, name, commands:[], components}
}

/** The graph engine already shares its work budget with subgraphs. Limit the amount
 * of caller data that can reach a portable component, independently of that budget. */
export function assertPortableInputTrees(inputs) {
  let branches = 0, values = 0
  for (const tree of inputs) {
    branches += tree.branches.length
    if (branches > portableLimits.inputBranches) fail('Massa branques d’entrada.')
    for (const branch of tree.branches) {
      values += branch.items.length
      if (values > portableLimits.inputValues) fail('Massa valors d’entrada.')
      if (branch.path.length > portableLimits.pathDepth || branch.path.some(i => !Number.isSafeInteger(i)))
        fail('El camí d’una branca no és compatible.')
      if (branch.items.some(value => !magnitude(value)))
        fail('Cada entrada ha de contenir només nombres finits dins del límit.')
    }
  }
}
