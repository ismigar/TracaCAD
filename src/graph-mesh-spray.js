import { rgb } from './math.js'

const powers = new Map([
  [10, 1],
  [11, 2],
  [12, 0.5],
])
const channels = ['r', 'g', 'b', 'a']

function sprayPoint(value) {
  const xyz = value?.p || value
  if (!Array.isArray(xyz) || xyz.length !== 3 || !xyz.every(Number.isFinite))
    throw Error('Cada punt de l’esprai necessita tres coordenades finites.')
  return xyz
}

function sprayColour(value) {
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) value = rgb(value)
  const c = { r: value?.r, g: value?.g, b: value?.b, a: value?.a ?? 255 }
  if (!channels.every((k) => Number.isInteger(c[k]) && c[k] >= 0 && c[k] <= 255))
    throw Error('Cada color de l’esprai necessita canals RGBA entre 0 i 255.')
  return c
}

function quantize(x) {
  const lo = Math.floor(x)
  const nearest = x - lo === 0.5 ? lo + (lo % 2) : Math.round(x)
  return Math.min(255, Math.max(0, nearest))
}

// GH1 SprayBlend weights each source by the inverse power of its 3D distance to the vertex.
function colourAt(vertex, points, colours, power) {
  if (points.length === 1) return colours[0]
  const sums = { r: 0, g: 0, b: 0, a: 0 }
  let weightSum = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      c = colours[i]
    const d = Math.hypot(vertex[0] - p[0], vertex[1] - p[1], vertex[2] - p[2])
    if (d < 1e-64) return c
    const weight = 1 / Math.pow(d, power)
    for (const channel of channels) sums[channel] += c[channel] * weight
    weightSum += weight
  }
  if (!(weightSum > 0) || !Number.isFinite(weightSum))
    throw Error('Les distàncies de l’esprai són fora del rang numèric.')
  const scale = 1 / weightSum
  for (const channel of channels) sums[channel] = quantize(sums[channel] * scale)
  return sums
}

export function registerMeshSpray(def) {
  def(
    'meshSpray',
    'Esprai de colors',
    'Malles',
    ['Malla', 'Punts', 'Colors'],
    ['Malla'],
    [],
    ([mesh, points, colours], params = {}) => {
      if (mesh?.kind !== 'shape') throw Error('Cal una malla d’entrada.')
      if (!Array.isArray(points) || !Array.isArray(colours) || points.length !== colours.length)
        throw Error('Cal el mateix nombre de punts i colors.')
      const mode = params.sprayMode ?? 11
      if (!powers.has(mode)) throw Error('Mode de Mesh Spray no implementat: ' + mode)
      if (!points.length) return [mesh]
      return [
        {
          kind: 'shape',
          op: 'MeshSpray',
          args: [mesh, points.map(sprayPoint), colours.map(sprayColour), mode],
        },
      ]
    },
    { listInputs: [1, 2] },
  )
}

export function materializeMeshSpray(model, descriptor, source, addGeometry) {
  const [base, points, colours, mode] = descriptor.args
  const power = powers.get(mode)
  if (power === undefined) throw Error('Mode de Mesh Spray no implementat: ' + mode)
  const id = addGeometry(model, base, source)
  try {
    model.withObject(id, (mesh, attributes, own) => {
      if (!(mesh instanceof model.r.Mesh)) throw Error('L’entrada de Mesh Spray ha de ser una malla.')
      if (!points.length) return
      const vertices = own(mesh.vertices())
      if (points.length > 1 && vertices.count * points.length > 20000000)
        throw Error(
          'La malla i els punts de l’esprai superen els 20 milions de distàncies per operació.',
        )
      const out = own(mesh.vertexColors())
      out.clear()
      for (let i = 0; i < vertices.count; i++) {
        const c = colourAt(vertices.point3dAt(i), points, colours, power)
        out.add(c.r, c.g, c.b)
        // The rhino3dm add overload accepts RGB. The setter also stores alpha in the 3DM vertex table.
        if (c.a !== 255) out.set(i, c)
      }
      attributes.name = 'Malla amb esprai de colors'
    })
    return id
  } catch (err) {
    model.objects.delete(id)
    throw err
  }
}
