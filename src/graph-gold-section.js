import { V } from './math.js'
import { owned } from './model.js'
import { stitchedPaths } from './cad-spatial-query.js'

const xyz = ({ X, Y, Z }) => [X, Y, Z]
function addPoint(points, point, tolerance) {
  if (!points.some((other) => V.dist(other, point) <= tolerance)) points.push(point)
}
function boxDistances(box, distance) {
  const min = xyz(box.Min),
    max = xyz(box.Max),
    result = []
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) result.push(distance([x, y, z]))
  return result
}

// All Bernstein basis functions are strictly positive inside a single patch.
// In a multi-span direction the same holds if a full transverse control row
// has strictly signed distances and the opposite direction is a single span.
function touchesOnlyOnBoundary(face, distance, epsilon, keep) {
  const s = keep(face.toNurbsSurface())
  if (!s) return false
  const singleU = s.spanCount(0) === 1,
    singleV = s.spanCount(1) === 1
  if (!singleU && !singleV) return false
  const pts = keep(s.points),
    heights = [],
    net = Array.from({ length: pts.countU }, () => [])
  for (let i = 0; i < pts.countU; i++)
    for (let j = 0; j < pts.countV; j++) {
      if (!(pts.getWeight(i, j) > 0)) return false
      const [ok, pt] = pts.getPoint(i, j)
      if (!ok) return false
      const h = distance(xyz(pt))
      heights.push(h)
      net[i].push(h)
    }
  const lo = Math.min(...heights),
    hi = Math.max(...heights)
  const sign = lo >= -epsilon && hi > epsilon ? 1 : hi <= epsilon && lo < -epsilon ? -1 : 0
  if (!sign) return false
  const strict = (h) => h * sign > epsilon
  return (
    (singleU && singleV) ||
    (singleU && net.some((row) => row.every(strict))) ||
    (singleV && net[0].some((_, j) => net.every((row) => strict(row[j]))))
  )
}

function sectionEdge(edge, distance, epsilon, keep) {
  const curve = keep(edge.toNurbsCurve()),
    points = [],
    sides = new Set(),
    overlaps = []
  const side = (h) => (h > epsilon ? 1 : h < -epsilon ? -1 : 0)
  const knots = keep(curve.knots),
    count = keep(curve.points).count
  for (let i = 0; i < count - curve.degree; i++) {
    if (knots.get(i + curve.degree) === knots.get(i + curve.degree - 1)) continue
    const span = keep(curve.convertSpanToBezier(i))
    if (!span?.isValid) throw Error('La vora del B-rep conté un tram de Bézier invàlid.')
    const heights = [],
      controls = []
    for (let j = 0; j < span.controlVertexCount; j++) {
      if (!(span.getControlVertex4d(j).W > 0)) throw Error('La secció requereix pesos positius.')
      const point = xyz(span.getControlVertex3d(j))
      controls.push(point)
      heights.push(distance(point))
    }
    const a = xyz(span.pointAt(0)),
      b = xyz(span.pointAt(1))
    // Only actual points on the boundary are evidence that the face crosses the plane.
    for (const t of [0, 0.5, 1]) {
      const s = side(distance(xyz(span.pointAt(t))))
      if (s) sides.add(s)
    }
    if (!side(heights[0])) addPoint(points, a, epsilon)
    if (!side(heights.at(-1))) addPoint(points, b, epsilon)
    const signs = heights.map(side).filter(Boolean)
    if (!signs.length) {
      if (controls.every((p) => V.dist(p, a) <= epsilon)) continue
      if (!edge.isLinear(epsilon)) throw Error('La secció conté una vora corba coplanària.')
      overlaps.push([a, b])
      continue
    }
    const variations = signs.slice(1).filter((s, j) => s !== signs[j]).length
    if (!variations) continue
    if (variations !== 1 || side(heights[0]) * side(heights.at(-1)) !== -1)
      throw Error('No es poden aïllar tots els contactes de la vora amb el pla.')
    // One variation in the homogeneous Bernstein coefficients bounds the number of roots by one.
    let lo = 0,
      hi = 1
    const first = Math.sign(heights[0])
    for (let j = 0; j < 50; j++) {
      const mid = (lo + hi) / 2
      if (Math.sign(distance(xyz(span.pointAt(mid)))) === first) lo = mid
      else hi = mid
    }
    addPoint(points, xyz(span.pointAt((lo + hi) / 2)), epsilon)
  }
  return { points, sides, overlaps }
}

export function sectionTrimmedGem(brep, kernel, plane, modelTolerance) {
  if (!kernel) throw Error('La secció de cares retallades necessita el nucli de topologia.')
  const eps = Math.max(1e-9, modelTolerance * 1e-5),
    join = Math.max(1e-7, modelTolerance * 1e-3)
  const distance = (v) => V.dot(V.sub(v, plane.origin), plane.n)
  return owned((keep) => {
    const b = keep(kernel.CommonObject.decode(brep.encode())),
      faces = keep(b.faces),
      edges = keep(b.edges)
    const cache = new Map(),
      segments = [],
      points = []
    for (let i = 0; i < faces.count; i++) {
      const face = keep(faces.get(i))
      const heights = boxDistances(keep(face.duplicateFace(false)).getBoundingBox(true), distance)
      if (Math.min(...heights) > eps || Math.max(...heights) < -eps) continue
      const planar = face.isPlanar(eps)
      if (!planar && !touchesOnlyOnBoundary(face, distance, eps, keep))
        throw Error('La secció travessa una cara corba i requereix intersecció superfície–pla.')
      if (planar && keep(face.loops).count !== 1)
        throw Error('La secció d’una cara amb forats necessita classificar els trims interiors.')
      const hits = [],
        sides = new Set(),
        overlaps = []
      for (const index of new Set(face.adjacentEdges())) {
        if (!cache.has(index)) cache.set(index, sectionEdge(keep(edges.get(index)), distance, eps, keep))
        const edge = cache.get(index)
        for (const p of edge.points) addPoint(hits, p, join)
        for (const s of edge.sides) sides.add(s)
        overlaps.push(...edge.overlaps)
      }
      if (planar && !sides.size && overlaps.length)
        throw Error('Una cara retallada sencera coincideix amb el pla.')
      segments.push(...overlaps)
      if (planar && sides.size === 2) {
        if (hits.length !== 2 || overlaps.length)
          throw Error('La secció necessita classificar múltiples intervals de la cara.')
        segments.push(hits)
      }
      for (const p of hits) addPoint(points, p, join)
    }
    const curves = stitchedPaths(segments, join),
      nodes = curves.flat()
    return [
      curves.map((p) => ({ kind: 'shape', op: 'Polyline', args: [p] })),
      points.filter((p) => !nodes.some((q) => V.dist(p, q) <= join)).map((p) => ({ kind: 'point', p })),
    ]
  })
}
