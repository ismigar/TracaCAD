import { torusGrid } from './gh2-parametric-torus.js'
import { V } from './math.js'
import { owned } from './model.js'
import { gh2GeometryEncoding } from './gh2-geometry.js'

export const meshShape = (data) => ({ kind: 'shape', op: 'PolygonMesh', args: [data] })
export const pointValue = (p) => ({ kind: 'point', p })
export const vectorValue = (v) => ({ kind: 'vector', v })
export const lineValue = (a, b) => ({ kind: 'shape', op: 'Line', args: [a, b] })
export const polylineValue = (points) => ({ kind: 'shape', op: 'Polyline', args: [points] })
export const xyz = (v) => {
  const q = v?.p ?? v?.v ?? v
  if (!Array.isArray(q) || q.length !== 3 || !q.every(Number.isFinite))
    throw Error('Cal una coordenada 3D finita.')
  return q
}
const readList = (list) => Array.from({ length: list.count }, (_, i) => list.get(i))
export function fromNative(mesh) {
  return owned((keep) => {
    const vertices = keep(mesh.vertices()),
      faces = keep(mesh.faces()),
      normals = keep(mesh.normals())
    return {
      vertices: Array.from({ length: vertices.count }, (_, i) => vertices.point3dAt(i)),
      faces: readList(faces).map((f) => (f[2] === f[3] ? f.slice(0, 3) : f)),
      normals: readList(normals),
      colours: readList(keep(mesh.vertexColors())).map((c) => ({ kind: 'colour', ...c })),
      uv: readList(keep(mesh.textureCoordinates())),
    }
  })
}
export function meshData(shape, params = {}) {
  if (shape?.op === 'Torus') {
    const [center, r, minor] = shape.args
    return torusGrid({ kind: 'shape', op: 'Circle', plane: shape.plane, args: [center, r] }, minor, 48, 24, 0)
  }
  if (shape?.op === 'PolygonMesh') return shape.args[0]
  if (shape?.op === 'Move') {
    const [base, delta] = shape.args,
      mesh = meshData(base, params)
    return { ...mesh, vertices: mesh.vertices.map((p) => V.add(p, delta)) }
  }
  if (shape?.op === 'Native' && params.kernel)
    return owned((keep) => {
      const g = keep(params.kernel.CommonObject.decode(gh2GeometryEncoding(shape)))
      if (!(g instanceof params.kernel.Mesh)) throw Error('La geometria incrustada no és una malla.')
      return fromNative(g)
    })
  if (shape?.op === 'Reference' && params.model)
    return params.model.withObject(shape.args[0], (g) => {
      if (!(g instanceof params.model.r.Mesh)) throw Error('La referència no correspon a una malla.')
      return fromNative(g)
    })
  throw Error('Cal una malla de facetes i vèrtexs.')
}
function nativeMesh(r,data,keep) {
  const mesh=keep(new r.Mesh()),vs=keep(mesh.vertices()),fs=keep(mesh.faces())
  vs.useDoublePrecisionVertices=true
  for(const p of data.vertices)vs.addPoint3d(...p)
  for(const f of data.faces){
    if(f.length===3)fs.addTriFace(...f)
    else if(f.length===4)fs.addQuadFace(...f)
    else throw Error('Faceta invàlida.')
  }
  return mesh
}
export function geometricMeshNormals(data,r) {
  if(data.normals?.length===data.vertices.length || !r)return meshNormals(data)
  return owned(keep=>{
    const normals=keep(nativeMesh(r,data,keep).normals())
    if(!normals.computeNormals())throw Error('No s’han pogut calcular les normals de la malla.')
    return readList(normals)
  })
}
export function bakeMesh(model, data) {
  return owned((keep) => {
    const m=nativeMesh(model.r,data,keep)
    const normals = keep(m.normals())
    if (data.normals?.length === data.vertices.length) for (const n of data.normals) normals.add(...n)
    else if (!data.withoutNormals) normals.computeNormals()
    const colours = keep(m.vertexColors())
    for (const c of data.colours || []) {
      const i = colours.add(c.r, c.g, c.b)
      if (c.a != null && c.a !== 255) colours.set(i, c)
    }
    const uv = keep(m.textureCoordinates())
    for (const [s, t] of data.uv || []) uv.add(s, t)
    if (!m.isValid) throw Error('El nucli ha rebutjat la malla calculada.')
    return model.checkId(model.objects.addMesh(m, keep(model.attr('Malla Grasshopper 2'))))
  })
}
export function normalOf(vertices, indices) {
  const [a, b, c, d] = indices.map((i) => vertices[i])
  return V.unit(d ? V.cross(V.sub(c, a), V.sub(d, b)) : V.cross(V.sub(b, a), V.sub(c, a)))
}
export function meshNormals(data) {
  if (data.normals?.length === data.vertices.length) return data.normals
  const result = data.vertices.map(() => [0, 0, 0])
  for (const f of data.faces) {
    const n = normalOf(data.vertices, f)
    for (const i of f) result[i] = V.add(result[i], n)
  }
  return result.map(V.unit)
}
// Topological vertices weld coincident locations while edge records keep each mesh index.
export function topology(data) {
  const idByLocation = new Map(),
    locations = [],
    ids = data.vertices.map((p) => {
      const k = p.join(',')
      if (!idByLocation.has(k)) {
        idByLocation.set(k, locations.length)
        locations.push(p)
      }
      return idByLocation.get(k)
    }),
    edges = new Map()
  for (const [face, f] of data.faces.entries())
    for (let i = 0; i < f.length; i++) {
      const x = f[i],
        y = f[(i + 1) % f.length],
        a = ids[x],
        b = ids[y]
      if (a === b) continue
      const k = a < b ? a + ',' + b : b + ',' + a
      let e = edges.get(k)
      if (!e) {
        e = { a: Math.min(a, b), b: Math.max(a, b), faces: [], pairs: [] }
        edges.set(k, e)
      }
      e.faces.push(face)
      e.pairs.push(a < b ? [x, y] : [y, x])
    }
  return { locations, ids, edges: [...edges.values()].sort((u, v) => u.a - v.a || u.b - v.b) }
}
