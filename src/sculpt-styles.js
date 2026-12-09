import { V } from './math.js'

export const sculptStyles = {
  Smooth: { local: 'Mitjana local', elastic: 'Relaxació elàstica · Kangaroo', tangent: 'Relaxació tangent · Kangaroo', soapFilm:'Tensió superficial · Kangaroo' },
  Move: { free: 'Desplaçament lliure', cone: 'Con sobre la superfície' },
  Scale: { uniform: 'Escala tridimensional', normalAxis: 'Estirament sobre la normal' },
  MoveInfinite: { free: 'Eix de la càmera', surfaceAxis: 'Eix de la superfície', curvature: 'Curvatura mitjana local' },
  Flatten: { mean: 'Pla mitjà mòbil', fixed: 'Pla fix del primer contacte', project: 'Projecció completa al pla mitjà', projectFixed: 'Projecció completa al pla orientat', contact: 'Pla de contacte', onPlane:'Restricció al pla · Kangaroo' },
  Remesh: {
    target: 'Remallat local · radi i intensitat',
    targetFacets: 'Remallat local ràpid sense suavitzar',
    adaptive: 'Adaptatiu suavitzat',
    facets: 'Adaptatiu sense suavitzar',
    refine: 'Subdivideix les cares',
  },
}

export function localPatch(data, center, radius) {
  let seed,
    closest = radius
  const candidates = new Set()
  for (const [i, p] of data.points.entries()) {
    const d = V.dist(p, center)
    if (d < radius) candidates.add(i)
    if (d < closest) {
      closest = d
      seed = i
    }
  }
  if (seed == null) return []
  const found = new Set([seed]),
    stack = [seed]
  while (stack.length)
    for (const j of data.neighbors[stack.pop()])
      if (candidates.has(j) && !found.has(j)) {
        found.add(j)
        stack.push(j)
      }
  return [...found]
}

// Cotangent Laplacian. Average the signed normal component over the surface touched by the brush;
// an exactly flat patch has no curvature direction to drag along.
export function curvatureDirection(data, center, radius) {
  const { points, adjacent, triangles, boundary } = data
  let sum = [0, 0, 0],
    total = 0
  for (const i of localPatch(data, center, radius)) {
    if (boundary.has(i)) continue
    let lap = [0, 0, 0],
      normal = [0, 0, 0],
      area = 0
    for (const fi of adjacent[i]) {
      const f = triangles[fi],
        k = f.indexOf(i),
        a = points[i],
        b = points[f[(k + 1) % 3]],
        c = points[f[(k + 2) % 3]]
      const n = V.cross(V.sub(b, a), V.sub(c, a)),
        twice = Math.hypot(...n)
      if (!twice) continue
      area += twice
      normal = V.add(normal, n)
      const cotB = V.dot(V.sub(a, b), V.sub(c, b)) / twice,
        cotC = V.dot(V.sub(a, c), V.sub(b, c)) / twice
      lap = V.add(lap, V.add(V.mul(V.sub(b, a), cotC), V.mul(V.sub(c, a), cotB)))
    }
    if (!area) continue
    const n = V.unit(normal),
      weight = (1 - (V.dist(points[i], center) / radius) ** 2) ** 2
    sum = V.add(sum, V.mul(n, (weight * V.dot(lap, n)) / area))
    total += weight
  }
  if (!total || Math.hypot(...sum) * radius < total * 1e-7)
    throw Error(
      'El contacte és pla o no té una curvatura mesurable. Tria el vector del punter o una zona corba.',
    )
  return V.unit(sum)
}
