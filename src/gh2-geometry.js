import { prepareGeometry17 } from './gh2-kernel17.js'
// GH2 embeds RhinoCommon geometry in a four-field MS-NRBF record. Read this data
// layout only: library, class, three Int32 fields, a reference and a byte array.
// https://learn.microsoft.com/openspecs/windows_protocols/ms-nrbf/ca3ad2bc-777b-413a-a72a-9ba6ced76bc3
import { prepareEnvironmentMap } from './gh2-environment-map.js'
import { hasSequenceNode, prepareSequenceCatalog } from './gh2-oeis.js'
const types = new Set([
  'Rhino.Geometry.NurbsCurve',
  'Rhino.Geometry.ArcCurve',
  'Rhino.Geometry.PolyCurve',
  'Rhino.Geometry.TextDot',
  'Rhino.Geometry.Mesh',
  'Rhino.Geometry.NurbsSurface',
  'Rhino.Geometry.PlaneSurface',
  'Rhino.Geometry.Brep',
])
const fail = () => {
  throw Error('Registre de geometria GH2 incomplet o no admès.')
}
function base64(bytes) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(binary)
}
export function readEmbeddedGeometry(type, bytes) {
  if (!types.has(type) || !(bytes instanceof Uint8Array)) return undefined
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
    let at = 0
    const take = (length) => {
      if (length < 0 || at + length > bytes.length) fail()
      const start = at
      at += length
      return start
    }
    const byte = () => bytes[take(1)]
    const int = () => view.getInt32(take(4), true)
    const expect = (a, b) => {
      if (a !== b) fail()
    }
    const string = () => {
      let length = 0
      for (let i = 0; i < 3; i++) {
        const n = byte()
        length += (n & 127) * 128 ** i
        if (n < 128 && length <= 4096)
          return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(take(length), at))
      }
      fail()
    }
    expect(byte(), 0)
    const object = int()
    expect(int(), -1)
    expect(int(), 1)
    expect(int(), 0)
    expect(byte(), 12)
    const library = int()
    if (!string().startsWith('RhinoCommon,')) fail()
    expect(byte(), 5)
    expect(int(), object)
    expect(string(), type)
    expect(int(), 4)
    for (const name of ['version', 'archive3dm', 'opennurbs', 'data']) expect(string(), name)
    for (const kind of [0, 0, 0, 7, 8, 8, 8, 2]) expect(byte(), kind)
    expect(int(), library)
    const version = int(),
      archive3dm = int(),
      opennurbs = int()
    if (version !== 10000 || ![50, 60, 70, 80, 90].includes(archive3dm)) fail()
    expect(byte(), 9)
    const reference = int()
    expect(byte(), 15)
    expect(int(), reference)
    const length = int()
    expect(byte(), 2)
    if (length < 24 || length > 32 * 1024 * 1024) fail()
    const data = bytes.subarray(take(length), at)
    if (data[0] !== 0xfa || data[1] !== 0x7f || data[2] !== 2 || data[3] !== 0) fail()
    expect(byte(), 11)
    expect(at, bytes.length)
    return {
      kind: 'shape',
      op: 'Native',
      gh2Archive: type,
      args: [{ version, archive3dm, opennurbs, data: base64(data) }],
    }
  } catch (cause) {
    return {
      kind: 'unavailable',
      reason: 'Geometria incrustada GH2 no llegible (' + type + '): ' + cause.message,
    }
  }
}

const cache = new WeakMap()
let kernel9
export function gh2GeometryEncoding(shape) {
  const original = shape.args[0]
  if (!shape.gh2Archive || original.archive3dm <= 80) return original
  if (cache.has(original)) return cache.get(original)
  if (!kernel9) throw Error('Cal preparar el nucli OpenNURBS 9 per a aquesta geometria GH2.')
  const geometry = kernel9.CommonObject.decode(original)
  try {
    if (!geometry?.isValid || !(geometry instanceof kernel9.GeometryBase))
      throw Error('Objecte OpenNURBS 9 invàlid o incompatible.')
    const encoded = geometry.encode()
    if (encoded.archive3dm > 80 || !encoded.data)
      throw Error('La geometria no admet una còpia interpretable pel nucli actual.')
    cache.set(original, encoded)
    return encoded
  } finally {
    geometry?.delete()
  }
}
export async function prepareGrasshopper2Geometry(graph, getKernel9) {
  const shapes = [], maps = new Set()
  function visit(v) {
    if (!v || typeof v !== 'object') return
    if (v.gh2Archive && v.op === 'Native') {
      if (v.args[0].archive3dm > 80) shapes.push(v)
      return
    }
    for (const child of Object.values(v)) visit(child)
  }
  function visitGraph(g) {
    for(const node of g.nodes){
      visit(node.params?.defaults)
      if (node.type === 'gh2EmapShader' && node.params?.environmentMap) maps.add(node.params.environmentMap)
      if(node.type==='gh2Cluster' && node.params?.definition?.nodes) visitGraph(node.params.definition)
    }
  }
  visitGraph(graph)
  await prepareGeometry17(graph, getKernel9)
  await Promise.all([...maps].map(prepareEnvironmentMap))
  if (hasSequenceNode(graph)) await prepareSequenceCatalog()
  if (shapes.length) {
    kernel9 ||= await getKernel9()
    for (const shape of shapes)
      try {
        gh2GeometryEncoding(shape)
      } catch (error) {
        const message = shape.gh2Archive + ' · ' + error.message
        if (!graph.warnings.includes(message)) graph.warnings.push(message)
      }
  }
  return graph
}
