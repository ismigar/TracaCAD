import { V } from './math.js'
import { triangleTree, closestTriangle, rayHits } from './cad-spatial-query.js'

function normalAt(points, faces, incident) {
  const normal = [0, 0, 0]
  for (const fi of incident) {
    const [a, b, c] = faces[fi].map(i => points[i])
    const n = V.cross(V.sub(b, a), V.sub(c, a))
    for (let k = 0; k < 3; k++) normal[k] += n[k]
  }
  const length = Math.hypot(...normal)
  return length ? V.mul(normal, 1 / length) : [0, 0, 0]
}

function weightedDisplacement(i, points, faces, incident, strength) {
  const p = points[i]
  let sum = 0, move = [0, 0, 0]
  // Each triangle contributes the cotangent opposite each of the two edges at i.
  for (const fi of incident) {
    const face = faces[fi]
    const j = face.indexOf(i)
    const q = points[face[(j + 1) % 3]], r = points[face[(j + 2) % 3]]
    const pq = V.sub(q, p), pr = V.sub(r, p), qr = V.sub(r, q)
    const area = Math.hypot(...V.cross(pq, pr))
    if (!area) continue
    const wq = Math.abs(V.dot(pr, qr)) / area, wr = Math.abs(V.dot(pq, qr)) / area
    move = V.add(move, V.add(V.mul(pq, wq), V.mul(pr, wr)))
    sum += wq + wr
  }
  return sum ? V.mul(move, (.5 * strength) / sum) : [0, 0, 0]
}

function projection(tree, p, n) {
  // A fold can intersect both normals. For a single-sided sheet, use the
  // closest point on the source triangles, also along the patch boundary.
  const a = rayHits(tree, p, n)[0], b = rayHits(tree, p, V.mul(n, -1))[0]
  if (a && b && a.k !== b.k) {
    const hit = a.k < b.k ? a : b
    if (hit.k > 0 && hit.k < 1) return hit.p
  }
  return closestTriangle(tree, p)?.p ?? p
}

function patchSurfaces(points, triangles) {
  const pieces = new Map(), byVertex = new Map()
  // Rhino remeshes each disconnected piece independently. In particular, a
  // fold on a nearby, separate sheet cannot attract vertices of this piece.
  const parent = new Map()
  function root(i) {
    if (!parent.has(i)) parent.set(i, i)
    while (i !== parent.get(i)) {
      parent.set(i, parent.get(parent.get(i)))
      i = parent.get(i)
    }
    return i
  }
  for (const [a, b, c] of triangles) {
    parent.set(root(b), root(a))
    parent.set(root(c), root(a))
  }
  for (const face of triangles) {
    const component = root(face[0])
    if (!pieces.has(component)) pieces.set(component, { ids: new Map(), position: [], index: [] })
    const patch = pieces.get(component)
    for (const i of face) {
      if (!patch.ids.has(i)) {
        patch.ids.set(i, patch.ids.size)
        patch.position.push(...points[i])
      }
      patch.index.push(patch.ids.get(i))
    }
  }
  for (const patch of pieces.values()) {
    const tree = triangleTree({meshes:[patch]})
    for (const i of patch.ids.keys()) byVertex.set(i, tree)
  }
  return byVertex
}

export function relaxTargetPatch(points, faces, links, source, influence, fixed, changed) {
  const {vertices, triangles, parents, splitOrder, raw, strength = .25} = source
  const original = points.map(p => p.map(Math.fround))
  const surfaces = patchSurfaces(raw, triangles)
  const movable = i => influence[i]?.weight > 0 && !fixed.has(i) && !links.boundary.has(i) &&
    links.incident[i].length >= 3 && links.incident[i].every(fi => faces[fi].length === 3)
  const order = [...vertices, ...splitOrder].filter(movable)
  for (const i of order) {
    const d = weightedDisplacement(i, original, faces, links.incident[i], strength)
    points[i] = V.add(original[i], d).map(Math.fround)
  }
  const base = points.map(p => p.map(Math.fround))
  for (const i of order) {
    const p = base[i], ring = links.neighbors[i]
    const sum = [...ring].reduce((s, j) => V.add(s, V.sub(base[j], p)), [0, 0, 0])
    const move = V.mul(sum, strength / ring.size)
    const n = normalAt(points, faces, links.incident[i])
    points[i] = V.add(p, V.sub(move, V.mul(n, V.dot(n, move)))).map(Math.fround)
    const surf = surfaces.get(i < raw.length ? i : parents[i - raw.length][0])
    if (surf) {
      const onSource = projection(surf, points[i], normalAt(points, faces, links.incident[i]))
      points[i] = V.add(points[i], V.mul(V.sub(onSource, points[i]), influence[i].target)).map(Math.fround)
    }
    if (V.dist(points[i], original[i]) > 0) {
      changed.add(i)
      for (const j of ring) changed.add(j)
    }
  }
  return order.filter(i => V.dist(points[i], original[i]) > 0).length
}

