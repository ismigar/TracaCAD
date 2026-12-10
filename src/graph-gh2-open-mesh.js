import { resolveGH2Index } from './gh2-indexing.js'
import { meshData, meshShape, normalOf, pointValue, topology, vectorValue, xyz } from './gh2-mesh-data.js'

const face = (indices) => {
  if (
    !Array.isArray(indices) ||
    ![3, 4].includes(indices.length) ||
    indices.some((i) => !Number.isSafeInteger(i) || i < 0 || i > 0x7fffffff)
  ) throw Error('Una faceta demana tres o quatre índexs de vèrtex enters i positius o zero.')
  const corners = indices.length === 4 && indices[2] === indices[3] ? indices.slice(0, 3) : indices
  if (new Set(corners).size !== corners.length) throw Error('Una faceta no pot repetir vèrtexs.')
  return corners
}
const facet = (indices) => ({ kind: 'gh2MeshFacet', indices: face(indices) })
const cornersOf = (value) => {
  if (value?.kind !== 'gh2MeshFacet') throw Error('Cal una faceta de malla.')
  return face(value.indices)
}
const colourOf = (c) => {
  if (c?.kind !== 'colour' || ![c.r, c.g, c.b, c.a ?? 255].every((v) =>
    Number.isFinite(v) && v >= 0 && v <= 255))
    throw Error('Cal un color finit i vàlid per vèrtex.')
  return c
}

const meshIndex = (index, length, params, label) => {
  const mode = params.gh2Indexing?.[1] ?? 0
  if (![0, 1, 2, 3].includes(mode)) throw Error('Mode d’indexació GH2 desconegut.')
  const resolved = resolveGH2Index(index, length, mode)
  if (resolved === null) throw Error(`Índex GH2 fora dels ${label} de la malla o no enter.`)
  return resolved
}
const atVertex = (shape, index, params) => {
  const data = meshData(shape, params)
  const i = meshIndex(index, data.vertices.length, params, 'vèrtexs')
  return [data, i, xyz(data.vertices[i])]
}
const roommates = (vertices, i, point) => {
  const result = []
  for (const [j, candidate] of vertices.entries()) {
    if (j === i) continue
    const [x, y, z] = xyz(candidate)
    if (x === point[0] && y === point[1] && z === point[2]) result.push(j)
  }
  return result
}
const vertexWork = ([mesh]) => {
  const d = mesh?.op === 'PolygonMesh' && mesh.args[0]
  return d ? d.vertices.length : 1
}
const faceWork = ([mesh]) => {
  const d = mesh?.op === 'PolygonMesh' && mesh.args[0]
  return d ? d.vertices.length + 4 * d.faces.length : 1
}

export function registerOpenMeshComponents(def) {
  const cat = 'Grasshopper 2'
  def('gh2FacetFromIndices', 'Faceta per índexs GH2', cat, ['A', 'B', 'C', 'D'], ['Faceta'], [],
    ([a, b, c, d]) => [facet(d == null ? [a, b, c] : [a, b, c, d])], { optional: [3] })
  def('gh2IndicesFromFacet', 'Índexs d’una faceta GH2', cat, ['Faceta'], ['A', 'B', 'C', 'D'], [],
    ([f]) => {
      const [a, b, c, d = c] = cornersOf(f)
      return [a, b, c, d]
    })
  def('gh2ConstructMesh', 'Construeix una malla GH2', cat,
    ['Vèrtexs', 'Facetes', 'Normals', 'Colors'], ['Malla'], [], ([points, facets, norms, colours]) => {
      if (points.length < 3 || !facets.length) throw Error('Calen tres vèrtexs i almenys una faceta.')
      const vertices = points.map(xyz)
      const faces = facets.map((value) => {
        const f = cornersOf(value)
        if (f.some((i) => i >= vertices.length)) throw Error('La faceta apunta fora dels vèrtexs de la malla.')
        const normal = normalOf(vertices, f)
        if (!normal.every(Number.isFinite) || !normal.some((v) => v !== 0))
          throw Error('La malla conté una faceta degenerada.')
        return f
      })
      if ([norms, colours].some((values) => values.length && values.length !== vertices.length))
        throw Error('El nombre de normals o colors no coincideix amb els vèrtexs.')
      return [meshShape({
        vertices,
        faces,
        ...(norms.length && { normals: norms.map(xyz) }),
        ...(colours.length && { colours: colours.map(colourOf) }),
      })]
    }, { listInputs: [0, 1, 2, 3], optional: [2, 3],
      workCost: (inputs) => inputs.reduce((sum, list) => sum + list.length, 0) })
  def('gh2MeshCounts', 'Comptatge de malla GH2', cat, ['Malla'], ['Vèrtexs', 'Facetes', 'Arestes'],
    [], ([mesh], params) => {
      const data = meshData(mesh, params)
      return [data.vertices.length, data.faces.length, topology(data).edges.length]
    }, { workCost: ([mesh]) => {
      const data = mesh?.op === 'PolygonMesh' && mesh.args[0]
      return data ? data.vertices.length + 4 * data.faces.length : 1
    } })
  def('gh2MeshFacet', 'Faceta de malla GH2', cat, ['Malla', 'Índex'], ['Faceta', 'Normal'],
    [], ([mesh, index], params) => {
      const { vertices, faces } = meshData(mesh, params)
      const mode = params.gh2Indexing?.[1] ?? 0
      if (![0, 1, 2, 3].includes(mode)) throw Error('Mode d’indexació GH2 desconegut.')
      const i = resolveGH2Index(index, faces.length, mode)
      if (i === null) throw Error('Índex GH2 fora de les facetes de la malla o no enter.')
      const f = facet(faces[i])
      if (f.indices.some((corner) => corner >= vertices.length)) throw Error('La faceta apunta fora de la malla.')
      const n = normalOf(vertices, f.indices)
      return [f, n.every(Number.isFinite) && n.some((v) => v !== 0) ? vectorValue(n.map((v) => v || 0)) : undefined]
    })
  def('gh2MeshVertex', 'Vèrtex de malla GH2', cat,
    ['Malla', 'Índex'], ['Punt', 'Normal', 'Color'], [], ([mesh, index], params) => {
      const [d, i, p] = atVertex(mesh, index, params)
      return [pointValue(p),
        d.normals?.length === d.vertices.length ? vectorValue(xyz(d.normals[i])) : undefined,
        d.colours?.length === d.vertices.length ? colourOf(d.colours[i]) : undefined]
    })
  def('gh2VertexRoommates', 'Vèrtexs coincidents GH2', cat,
    ['Malla', 'Índex'], ['Índexs coincidents', 'Comptatge'], [], ([mesh, index], params) => {
      const [d, i, p] = atVertex(mesh, index, params)
      const found = roommates(d.vertices, i, p)
      return [found, found.length]
    }, { listOutputs: [0], separateIterations: true, workCost: vertexWork })
  def('gh2VertexFacets', 'Facetes d’un vèrtex GH2', cat,
    ['Malla', 'Índex'], ['Facetes directes', 'Facetes indirectes'], [], ([mesh, index], params) => {
      const [d, i, p] = atVertex(mesh, index, params)
      const coincident = new Set(roommates(d.vertices, i, p))
      const direct = [], indirect = []
      for (const [faceIndex, indices] of d.faces.entries()) {
        const f = face(indices)
        if (f.some(corner => corner >= d.vertices.length)) throw Error('La faceta apunta fora de la malla.')
        if (f.includes(i)) direct.push(faceIndex)
        else if (f.some(corner => coincident.has(corner))) indirect.push(faceIndex)
      }
      return [direct, indirect]
    }, { listOutputs: [0, 1], separateIterations: true, workCost: faceWork })

}
