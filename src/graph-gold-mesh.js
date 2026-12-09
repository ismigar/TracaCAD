import { closedFaceMesh, trimmedFaceMeshes } from './gold-tessellation.js'
import { ShapeUtils, Vector2 } from 'three'
import { Model } from './model.js'
import { V } from './math.js'
import { geometryFor } from './display.js'
import { addGraphGeometry } from './graph-geometry.js'
import { curveSegments } from './cad-intersections.js'
import { meshShape, meshData } from './gh2-mesh-data.js'

function fromFaceBuffers(parts, tolerance) {
  const vertices = [],
    faces = [],
    index = new Map()
  const vertex = (p) => {
    const key = p.map((x) => Math.round(x / tolerance)).join(',')
    if (!index.has(key)) {
      index.set(key, vertices.length)
      vertices.push(p)
    }
    return index.get(key)
  }
  for (const { position, index: indices } of parts) {
    const start = faces.length
    for (let i = 0; i < indices.length; i += 3) {
      const pts = [0, 1, 2].map((k) => Array.from(position.slice(3 * indices[i + k], 3 * indices[i + k] + 3)))
      if (Math.hypot(...V.cross(V.sub(pts[1], pts[0]), V.sub(pts[2], pts[0]))) < 1e-15) continue
      const tri = pts.map(vertex)
      if (new Set(tri).size === 3) faces.push(tri)
    }
    if (faces.length === start) throw Error('Una cara de la polisuperfície no s’ha pogut tesel·lar.')
  }
  if (!faces.length) throw Error('La tesel·lació és buida.')
  return meshShape({ vertices, faces })
}
function fromBoundary(curve, tol) {
  if (!curve.isClosed || !curve.isPlanar(tol))
    throw Error('La conversió a malla necessita una corba plana tancada.')
  const vertices = curveSegments(curve, tol).map((s) => s.p),
    o = vertices[0]
  const x = V.unit(
    V.sub(
      vertices.reduce((a, b) => (V.dist(a, o) > V.dist(b, o) ? a : b)),
      o,
    ),
  )
  const n = vertices.reduce(
    (a, p) => {
      const v = V.cross(x, V.sub(p, o))
      return V.dot(a, a) > V.dot(v, v) ? a : v
    },
    [0, 0, 0],
  )
  if (Math.hypot(...n) < 1e-12) throw Error('El contorn no tanca cap àrea.')
  const y = V.cross(V.unit(n), x),
    points = vertices.map((p) => {
      const d = V.sub(p, o)
      return new Vector2(V.dot(d, x), V.dot(d, y))
    })
  const faces = ShapeUtils.triangulateShape(points, [])
  if (faces.length !== vertices.length - 2) throw Error('La triangulació del contorn és incompleta.')
  return meshShape({ vertices, faces })
}
export function goldMeshValue(value, context, allowCurve = true) {
  if (value?.op === 'PolygonMesh') return value
  const r = context.kernel || context.model.r,
    m = new Model(r),
    tol = context.model?.settings.modelAbsoluteTolerance || 0.001
  m.subdKernel = context.model?.subdKernel
  try {
    if (value?.kind === 'plane') {
      const plane = value,
        points = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([x, y]) => V.add(plane.origin, V.add(V.mul(plane.x, x), V.mul(plane.y, y))))
      return meshShape({ vertices: points, faces: [[0, 1, 2, 3]] })
    }
    const id = addGraphGeometry(m, value, context.model || m)
    return m.withObject(id, (g,attr,keep) => {
      if (g instanceof r.Mesh)
        return meshShape(meshData({ kind: 'shape', op: 'Reference', args: [id] }, { model: m, kernel: r }))
      if (g instanceof r.Curve && allowCurve) return fromBoundary(g, tol)
      if (!(g instanceof r.Brep || g instanceof r.Surface || g instanceof r.Extrusion))
        throw Error('Aquest tipus de geometria no té conversió a malla.')
      const data = geometryFor(m, id)
      const weld=Math.max(1e-9,tol*1e-5)
      let regular, tessellationError
      if (data.meshes.length) {
        try { regular = fromFaceBuffers(data.meshes, weld) }
        catch (error) { tessellationError = error }
      }
      if(g instanceof r.Brep && (data.partial || (g.isSolid && (!regular || !closedFaceMesh(regular))))) {
        const bb=keep(g.getBoundingBox()),step=Math.max(tol,V.dist(bb.min,bb.max)*.0005)
        const coherent=trimmedFaceMeshes(m,g,step)
        if(coherent)return fromFaceBuffers(coherent,weld)
      }
      if (tessellationError) throw tessellationError
      if (data.partial || !regular) throw Error('La conversió a malla no ha pogut tesel·lar tots els trims.')
      return regular
    })
  } finally {
    m.dispose()
  }
}
export function registerGoldMesh(def) {
  const set = (type, label, ins, outs, fn, extra = {}) =>
    def(type, label, 'Malles', ins, outs, [], fn, { gold: true, ...extra })
  set('goldMeshParam', 'Malla', ['Geometria'], ['Malla'], ([g], p) => [goldMeshValue(g, p)])
  set('goldMeshSettings', 'Configuració de malla', [], ['Configuració'], () => [
    { kind: 'goldMeshSettings', quality: 'document' },
  ])
  set(
    'goldMeshBrep',
    'Tesel·la B-rep',
    ['B-rep', 'Configuració'],
    ['Malla'],
    ([g], p) => [goldMeshValue(g, p, false)],
    { optional: [1] },
  )
  set(
    'goldMeshJoin',
    'Uneix malles',
    ['Malles'],
    ['Malla'],
    ([gs], p) => {
      const vertices = [],
        faces = []
      for (const g of gs) {
        const m = meshData(g, p),
          base = vertices.length
        vertices.push(...m.vertices)
        for (const f of m.faces) faces.push(f.map((i) => i + base))
      }
      return vertices.length ? [meshShape({ vertices, faces })] : []
    },
    { listInputs: [0] },
  )
}
