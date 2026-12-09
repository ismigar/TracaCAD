import {coincidentPrismDifference,isCoincidentDoubleShell} from './gold-coincident-prisms.js'
import {capExteriorEnds} from './gold-mesh-cutter.js'
import { owned } from './model.js'
import { withEntity } from './graph-gold-geometry.js'
import { goldMeshValue } from './graph-gold-mesh.js'
import { meshData, meshShape } from './gh2-mesh-data.js'
import { gh2Manifold } from './gh2-kernel17.js'
import { cutGoldSolids } from './gold-solid-ops19.js'
import { cutOpenLip } from './gold-open-lip.js'
import { halfspaceDifference } from './gold-halfspace.js'
import { planarBrep } from './cad-polyhedral.js'

const ghDifference = 'fab11c30-2d9c-4d15-ab3c-2289f1ae5c21'
function info(g, p, mesh, cutter=false) {
  return withEntity(g, p, (entity, r) =>
    owned((t) => {
      const s = entity instanceof r.Extrusion ? t(entity.toBrep(true)) : entity
      if (!mesh && cutter && p.componentGuid === ghDifference && s instanceof r.Brep && !s.isSolid && isCoincidentDoubleShell(s,p)) return null
      const openLip = !mesh && !cutter && p.componentGuid && g.goldOpenFillet && s instanceof r.Brep && s.isValid && !s.isSolid
      if (mesh ? !(s instanceof r.Mesh && (s.isClosed || cutter)) : !(s instanceof r.Brep && (s.isSolid || openLip)))
        throw Error(
          mesh
            ? 'La diferència necessita malles tancades.'
            : 'La diferència necessita B-reps sòlids tancats.',
        )
      let planar = true, twoClosedRims = false
      if (!mesh) {
        const fs = t(s.faces()),
          es = t(s.edges()),
          eps = p.model?.settings.modelAbsoluteTolerance || 0.001
        twoClosedRims = fs.count === 3 && es.count === 3
        for (let i = 0; i < fs.count && planar; i++) planar = t(fs.get(i)).isPlanar(eps * 1e-4)
        for (let i = 0; i < es.count && planar; i++) planar = t(es.get(i)).isLinear(eps * 1e-4)
      }
      const b = t(s.getBoundingBox(true))
      return { g, planar, twoClosedRims, openLip, open:mesh && !s.isClosed, min: b.min, max: b.max }
    }),
  )
}
const overlaps = (a, b) => a.min.every((v, i) => v < b.max[i] && a.max[i] > b.min[i])
function manifold(input, p, module, keep) {
  const { vertices, faces } = meshData(goldMeshValue(input, p, false), p),
    triangles = []
  for (const [a, b, c, d] of faces) {
    triangles.push(a, b, c)
    if (d != null) triangles.push(a, c, d)
  }
  const mesh = new module.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(vertices.flat()),
    triVerts: Uint32Array.from(triangles),
  })
  mesh.merge()
  const solid = keep(module.Manifold.ofMesh(mesh))
  if (solid.status() !== 'NoError') throw Error('La malla no defineix un sòlid orientat complet.')
  return solid
}
function output(part, p, mesh, keep) {
  const data = part.getMesh(),
    vertices = [],
    faces = [],
    byXYZ = new Map(),
    newIndex = []
  for (let i = 0; i < data.vertProperties.length; i += data.numProp) {
    const v = Array.from(data.vertProperties.slice(i, i + 3)),
      key = v.join(',')
    if (!byXYZ.has(key)) {
      byXYZ.set(key, vertices.length)
      vertices.push(v)
    }
    newIndex.push(byXYZ.get(key))
  }
  for (let i = 0; i < data.triVerts.length; i += 3)
    faces.push(Array.from(data.triVerts.slice(i, i + 3), (j) => newIndex[j]))
  if (mesh) return meshShape({ vertices, faces })
  if (!p.model?.subdKernel) throw Error('Cal el nucli de topologia per convertir el resultat polièdric.')
  const b = planarBrep(p.model, { pts: vertices, faces: faces.map((face) => [face]) }, keep)
  if (!b.isValid || !b.isSolid)
    throw Error('La conversió del resultat polièdric a B-rep no conserva un sòlid vàlid.')
  return { kind: 'shape', op: 'Native', typeName: 'Rhino.Geometry.Brep', args: [b.encode()] }
}
// Non-overlapping analytic B-reps are retained exactly. Intersecting polyhedral
// solids are clipped in Manifold, then represented by native trimmed planar faces.
export function goldDifference([left, right], p, mesh = false) {
  if (!mesh && p.componentGuid) {
    left = left.filter(value => value !== null)
    right = right.filter(value => value !== null)
  }
  if (!left.length || !right.length) return [[]]
  const first = left.map((v) => info(mesh?goldMeshValue(v,p,false):v, p, mesh)),
    second = right.map((v) => info(mesh?goldMeshValue(v,p,false):v, p, mesh, true)).filter(Boolean)
  return owned((keep) => {
    const parts = []
    for (const a of first) {
      const cuts = second.filter((b) => overlaps(a, b))
      if (!cuts.length) {
        parts.push(a.g)
        continue
      }
      if (a.openLip) {
        let remaining = [a.g]
        for (const cutter of cuts) remaining = remaining.flatMap(piece => cutOpenLip(piece,cutter.g,p))
        parts.push(...remaining)
        continue
      }
      if (!a.planar || cuts.some((b) => !b.planar)) {
        let remaining=[a.g]
        for(const cutter of cuts) {
          remaining=remaining.flatMap(piece=>{
            const clipped=halfspaceDifference(piece,cutter.g,p)
            if(clipped!==undefined)return clipped===null?[]:[clipped]
            const coincident = p.componentGuid === ghDifference && a.twoClosedRims && cutter.twoClosedRims
              ? coincidentPrismDifference(piece,cutter.g,p) : undefined
            const parts=coincident ?? cutGoldSolids(piece,cutter.g,p)
            if(parts===undefined)throw Error('La diferència entre sòlids amb cares corbes necessita una intersecció de superfícies retallades.')
            return parts
          })
        }
        parts.push(...remaining)
        continue
      }
      const module = p.model?.manifold || gh2Manifold()
      let result = manifold(a.g, p, module, keep)
      for (const b of cuts) result = keep(result.subtract(manifold(b.open?capExteriorEnds(b.g,p,a):b.g, p, module, keep)))
      if (result.status() !== 'NoError') throw Error('La diferència no ha produït un sòlid vàlid.')
      if (!result.isEmpty()) parts.push(...result.decompose().map((s) => output(keep(s), p, mesh, keep)))
    }
    return [parts]
  })
}
