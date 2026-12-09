import { Box3, Ray, Triangle, Vector3 } from 'three'
import { meshData, meshShape, meshNormals, xyz } from './gh2-mesh-data.js'
import { gradientAt } from './gh2-gradient-evaluate.js'
import { requireColour } from './gh2-colour-space.js'

function indexTriangles(tris) {
  const box = new Box3()
  for (const t of tris) for (const p of [t.a, t.b, t.c]) box.expandByPoint(p)
  if (tris.length <= 12) return { box, tris }
  const size = box.getSize(new Vector3()),
    axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z'
  tris.sort((a, b) => a.a[axis] + a.b[axis] + a.c[axis] - (b.a[axis] + b.b[axis] + b.c[axis]))
  const m = tris.length >> 1
  return { box, children: [indexTriangles(tris.slice(0, m)), indexTriangles(tris.slice(m))] }
}
function occludes(ray, node, targetDistance, test, bound) {
  if (!ray.intersectBox(node.box, bound)) return false
  if (!node.box.containsPoint(ray.origin) && bound.distanceTo(ray.origin) >= targetDistance) return false
  if (node.tris)
    return node.tris.some(
      (t) =>
        ray.intersectTriangle(t.a, t.b, t.c, false, test) &&
        test.distanceTo(ray.origin) < targetDistance,
    )
  return node.children.some((child) => occludes(ray, child, targetDistance, test, bound))
}
export function visibilityColours([shape, observer, hidden, gradient], p) {
  const data = meshData(shape, p),
    origin = new Vector3(...xyz(observer)),
    vertices = data.vertices.map((v) => new Vector3(...v)),
    normals = meshNormals(data),
    tris = []
  requireColour(hidden)
  for (const [a, b, c, d] of data.faces) {
    tris.push(new Triangle(vertices[a], vertices[b], vertices[c]))
    if (d !== undefined) tris.push(new Triangle(vertices[a], vertices[c], vertices[d]))
  }
  if (!tris.length) throw Error('Cal una malla amb cares per calcular la visibilitat.')
  const tree = indexTriangles(tris),
    ray = new Ray(origin),
    test = new Vector3(),
    bound = new Vector3()
  const colours = vertices.map((v, i) => {
    ray.direction.subVectors(v, origin)
    const distance = ray.direction.length()
    if (!distance) return hidden
    ray.direction.divideScalar(distance)
    if (occludes(ray, tree, distance - 0.01, test, bound)) return hidden
    const cos = -ray.direction.dot(test.fromArray(normals[i]).normalize())
    return gradientAt(gradient, (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI)
  })
  return [meshShape({ ...data, colours })]
}
