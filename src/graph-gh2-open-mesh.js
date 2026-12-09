import { resolveGH2Index } from './gh2-indexing.js'
import { meshData, meshShape, normalOf, topology, vectorValue, xyz } from './gh2-mesh-data.js'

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
}
