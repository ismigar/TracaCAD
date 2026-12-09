import { Triangle, Vector3 } from 'three'
import { V } from './math.js'
import { orderContactFaces } from './sculpt-contact-topology.js'
import { AdaptiveRemesher, patchTriangles, rawTopology } from './sculpt-remesh.js'
import { brushEnvelope, dragDisplacement } from './sculpt-kernels.js'

export const contactDragStyle = (style) => style === 'contactRemesh' || style === 'contactInflate'

function contactDirection(center, faces, points) {
  const contact = new Vector3(...center)
  const nearest = new Vector3(),
    triangle = new Triangle()
  let best = Infinity,
    result = [0, 0, 0]
  for (const f of faces) {
    for (const [a, b, c] of patchTriangles(f, points)) {
      triangle.a.fromArray(points[a])
      triangle.b.fromArray(points[b])
      triangle.c.fromArray(points[c])
      triangle.closestPointToPoint(contact, nearest)
      const distance = contact.distanceToSquared(nearest)
      if (distance >= best) continue
      if (distance === 0) return [0, 0, 0]
      best = distance
      result = V.sub(center, nearest.toArray())
    }
  }
  return V.unit(result)
}

function prepareContact(remesh, data, vertices, center, radius, normalStyle) {
  const deform = normalStyle !== null
  const extent = (deform ? 2.1 : 1.1) * radius * radius
  const inside = remesh.raw.map((p, i) => {
    const d = V.sub(p, center)
    return !remesh.hidden[i] && data.members[data.groups[i]].length === 1 && V.dot(d, d) <= extent
  })
  const faces = remesh.input.filter((f) => f.every((i) => inside[i]))
  if (!faces.length) return null

  if (!deform) return { inside, moved: new Map() }
  const patch = new Set(faces.flat())
  const direction = normalStyle ? null : contactDirection(center, faces, remesh.raw)
  const moved = new Map()
  for (const i of patch) {
    const p = remesh.raw[i],
      group = data.groups[i]
    const weight = brushEnvelope('Drag', V.dist(p, center) / radius) * (1 - data.mask[group])
    if (!weight) continue
    const axis = normalStyle ? data.vertexNormals[group] : direction
    const delta = dragDisplacement(normalStyle, axis, radius, 0.25, weight)
    if (delta.every((x) => x === 0)) continue
    const next = V.add(p, delta).map(Math.fround)
    if (next.every((n, j) => n === p[j])) continue
    if (!vertices.setPoint3dAt(i, next)) throw Error('No s’ha pogut ajustar el contacte sobre la malla.')
    remesh.raw[i] = next
    moved.set(i, p)
  }
  return { inside, moved }
}

function detachMovedBoundary(mesh, remesh, data, region, attributes, maskKey, own) {
  if (!region.moved.size) return false
  const originals = new Map()
  const faces = own(mesh.faces()),
    vertices = own(mesh.vertices())
  const normals = own(mesh.normals()),
    colors = own(mesh.vertexColors()),
    uv = own(mesh.textureCoordinates())
  const initialCount = vertices.count
  const weights = data.groups.map((g) => data.mask[g])
  const finalFaces = [...remesh.input]
  for (const [fi, outside] of remesh.input.entries()) {
    if (outside.every((i) => region.inside[i]) || !outside.some((i) => region.moved.has(i))) continue
    const intact = outside.map((i) => {
      if (!region.moved.has(i)) return i
      if (originals.has(i)) return originals.get(i)
      const copy = vertices.add(...region.moved.get(i))
      originals.set(i, copy)
      if (normals.count >= initialCount) normals.add(...normals.get(i))
      if (colors.count >= initialCount) {
        const c = colors.get(i)
        colors.add(c.r, c.g, c.b)
        colors.set(copy, c)
      }
      if (uv.count >= initialCount) uv.add(...uv.get(i))
      weights[copy] = weights[i]
      region.inside[copy] = false
      return copy
    })
    const ok = intact.length === 3 ? faces.setTriFace(fi, ...intact) : faces.setQuadFace(fi, ...intact)
    if (!ok) throw Error('No s’ha pogut conservar la vora exterior del contacte.')
    finalFaces[fi] = intact
  }
  if (!originals.size) return false
  mesh.destroyTopology()
  mesh.destroyTree()
  if (attributes.getUserString(maskKey)) {
    const values = weights.flatMap((w, i) => (w ? [[i, w]] : []))
    attributes.setUserString(
      maskKey,
      JSON.stringify({ topology: rawTopology(weights.length, finalFaces), perVertex: true, values }),
    )
  }
  return true
}

// Each sample takes the result of the previous sample as its input. A detached
// mesh keeps both cancellation and undo atomic through the whole gesture.
export class SculptContactRemesher {
  constructor(model, id, loadMesh, commitRemesh, maskKeys) {
    this.model = model
    this.id = id
    this.loadMesh = loadMesh
    this.commitRemesh = commitRemesh
    this.maskKeys = maskKeys
    this.version = 0
    this.plan = null
  }
  sample(center, radius, strength, normalStyle) {
    if (!(radius > 0 && strength > 0)) return false
    return this.model.withObject(this.id, (original, originalAttributes, own) => {
      const mesh = own(this.encoded ? this.model.r.CommonObject.decode(this.encoded) : original.duplicate())
      const values = new Map(this.saved || this.maskKeys.map((k) => [k, originalAttributes.getUserString(k)]))
      const attributes = { getUserString: (k) => values.get(k), setUserString: (k, v) => values.set(k, v) }
      const view = {
        r: this.model.r,
        subdKernel: this.model.subdKernel,
        editable() {},
        withObject: (_id, read) => read(mesh, attributes, own),
      }
      const normals = own(mesh.normals()),
        vertices = own(mesh.vertices())
      if (normals.count !== vertices.count) normals.computeNormals()
      const data = this.loadMesh(view, this.id, true)
      let remesh = new AdaptiveRemesher(view, this.id, data, true, true)
      const region = prepareContact(remesh, data, vertices, center, radius, normalStyle)
      if (!region) return false
      if (detachMovedBoundary(mesh, remesh, data, region, attributes, this.maskKeys[0], own))
        remesh = new AdaptiveRemesher(view, this.id, this.loadMesh(view, this.id), true, true)
      remesh.contactEvents = []
      remesh.smoothStrength = normalStyle === null ? 0.25 : 0.3
      const sampled = remesh.sampleTarget(center, radius, strength, region.inside)
      if (sampled) remesh.finishSample()
      if (remesh.plan) {
        const sourceNormals = Array.from({ length: vertices.count }, (_, i) => normals.get(i))
        this.commitRemesh(remesh, mesh, attributes, own)
        orderContactFaces(mesh, remesh, region.inside, this.model.r, sourceNormals, own)
        if (attributes.getUserString(this.maskKeys[0])) {
          const values = remesh.plan.mask.flatMap((w, i) => (w ? [[i, w]] : []))
          attributes.setUserString(
            this.maskKeys[0],
            JSON.stringify({
              topology: rawTopology(remesh.plan.points.length, remesh.plan.faces),
              perVertex: true,
              values,
            }),
          )
        }
      } else if (region.moved.size) {
        mesh.destroyTopology()
        mesh.destroyTree()
        normals.computeNormals()
      } else return false
      if (!mesh.isValid) throw Error('La malla obtinguda durant l’arrossegament és invàlida.')
      const next = this.loadMesh(view, this.id)
      this.encoded = mesh.encode()
      this.saved = values
      this.plan = {
        points: next.points,
        mask: next.mask,
        displayFaces: next.displayFaces,
        lineIndices: next.lineIndices,
      }
      this.version++
      return true
    })
  }
  replace(attributes, own) {
    const mesh = own(this.model.r.CommonObject.decode(this.encoded))
    for (const [key, value] of this.saved)
      if (value || attributes.getUserString(key)) attributes.setUserString(key, value || '')
    this.model.objects.delete(this.id)
    if (this.model.checkId(this.model.objects.add(mesh, attributes)) !== this.id)
      throw Error('No s’ha conservat el mateix objecte durant el remallat.')
  }
}
