import { V } from './math.js'
import { owned } from './model.js'
import { withNative } from './graph-curves.js'
import { planarBrep } from './cad-polyhedral.js'

const epsilon = 1e-9
const world = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const distance = (h, p) => V.dot(h.n, V.sub(p, h.o))
const same = (a, b) => V.dist(a, b) < epsilon
const xyzw = v => v?.p ?? v
const validPoint = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const unique = points => points.filter((p, i) => points.slice(0, i).every(q => !same(q, p)))

function clipPolygon(points, plane, cuts = []) {
  const result = []
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    const da = distance(plane, a), db = distance(plane, b)
    if (da <= epsilon) result.push(a)
    if ((da < -epsilon && db > epsilon) || (da > epsilon && db < -epsilon)) {
      const p = V.add(a, V.mul(V.sub(b, a), da / (da - db)))
      result.push(p)
      cuts.push(p)
    } else if (Math.abs(da) <= epsilon) cuts.push(a)
  }
  return unique(result)
}

function boxFor(points, box) {
  let domains, plane
  if (box?.op === 'DomainBox') {
    domains = box.args
    plane = box.plane ?? world
  } else if (!box) {
    domains = [0, 1, 2].map(i => {
      const values = points.map(p => p[i])
      return [Math.min(...values), Math.max(...values)]
    })
    if (domains.some(([lo, hi]) => lo === hi)) domains = domains.map(([lo, hi]) => [lo - .01, hi + .01])
    plane = world
  } else throw Error('Voronoi 3D necessita una caixa amb un pla i tres intervals.')
  if (domains.some(([lo, hi]) => !(hi > lo))) throw Error('La caixa de Voronoi té un interval buit.')
  const axes = [plane.x, plane.y, plane.n]
  const corners = Array.from({length: 8}, (_, mask) => axes.reduce((p, axis, i) =>
    V.add(p, V.mul(axis, domains[i][(mask >> i) & 1])), plane.origin))
  const faces = [[0,4,6,2], [1,3,7,5], [0,1,5,4], [2,6,7,3], [0,2,3,1], [4,5,7,6]]
    .map(ids => ({points: ids.map(i => corners[i]), boundary: true}))
  const planes = domains.flatMap(([lo, hi], i) => [
    {o: V.add(plane.origin, V.mul(axes[i], lo)), n: V.mul(axes[i], -1)},
    {o: V.add(plane.origin, V.mul(axes[i], hi)), n: axes[i]},
  ])
  return {faces, planes}
}

function clipCell(faces, h) {
  if (!faces.some(f => f.points.some(p => distance(h, p) > epsilon))) return faces
  const cuts = []
  const result = faces.map(f => ({...f, points: clipPolygon(f.points, h, cuts)})).filter(f => f.points.length >= 3)
  const cap = unique(cuts)
  if (cap.length >= 3 && result.length) {
    const center = V.mul(cap.reduce((a, b) => V.add(a, b), [0, 0, 0]), 1 / cap.length)
    const x = V.unit(V.sub(cap[0], center)), y = V.cross(h.n, x)
    const angle = p => Math.atan2(V.dot(V.sub(p, center), y), V.dot(V.sub(p, center), x))
    result.push({points: cap.sort((a, b) => angle(a) - angle(b)), boundary: false})
  }
  return result
}

function encodedFaces(faces, p) {
  const pts = unique(faces.flatMap(f => f.points))
  const indices = faces.map(f => [f.points.map(pt => pts.findIndex(q => same(pt, q)))])
  return owned(keep => {
    const body = planarBrep(p.model, {pts, faces: indices}, keep)
    if (faces.length > 1 && !body.isSolid) throw Error('La cel·la de Voronoi té una frontera oberta.')
    return {kind: 'shape', op: 'Native', args: [body.encode()], typeName: 'Rhino.Geometry.Brep'}
  })
}

export function voronoi3D([sites, box], p) {
  const points = sites.map(xyzw).filter(validPoint)
  if (!points.length) throw Error('Cal un punt vàlid per al diagrama de Voronoi.')
  const bounds = boxFor(points, box)
  const cells = [], boundary = []
  for (const site of points) {
    const planes = points.filter(q => V.dist(site, q) >= 1e-6)
      .map(q => ({o: V.mul(V.add(site, q), .5), n: V.unit(V.sub(q, site))}))
    const faces = planes.reduce(clipCell, bounds.faces)
    if (faces.length < 4) { cells.push(null); boundary.push(null); continue }
    cells.push({...encodedFaces(faces, p), goldVoronoi: {planes, box: bounds.planes}})
    boundary.push(faces.some(f => f.boundary))
  }
  return [cells, boundary]
}

function flatBoundary(g, p) {
  return withNative(g, p, (body, r) => owned(keep => {
    if (!(body instanceof r.Brep)) throw Error('La divisió requereix un B-rep pla.')
    const faces = keep(body.faces()), edges = keep(body.edges())
    if (faces.count !== 1 || !keep(faces.get(0)).isPlanar(1e-8))
      throw Error('La divisió de sòlids per cel·les de Voronoi necessita el tall tridimensional.')
    const pairs = Array.from({length:edges.count}, (_, i) => {
      const c = keep(edges.get(i))
      if (!c.isLinear(1e-8)) throw Error('La frontera del suport no és poligonal.')
      return [c.pointAtStart, c.pointAtEnd]
    })
    if (pairs.length < 3) throw Error('El suport pla no té una vora exterior tancada.')
    const points = [...pairs.shift()]
    while (pairs.length) {
      const j = pairs.findIndex(e => e.some(v => same(v, points.at(-1))))
      if (j < 0) throw Error('El suport pla conté diversos bucles.')
      const [a,b] = pairs.splice(j, 1)[0]
      points.push(same(a, points.at(-1)) ? b : a)
    }
    if (!same(points[0], points.pop())) throw Error('La vora del suport pla és oberta.')
    const n = V.unit(V.cross(V.sub(points[1],points[0]),V.sub(points[2],points[1])))
    if (points.some((b,i) => V.dot(n,V.cross(V.sub(b,points[(i+points.length-1)%points.length]),V.sub(points[(i+1)%points.length],b))) < -epsilon))
      throw Error('La divisió requereix un suport pla convex.')
    const face = keep(faces.get(0)), normal = face.normalAt(...[0,1].map(i => {const [a,b]=face.domain(i); return (a+b)/2}))
    if (V.dot(n,normal) < 0) points.reverse()
    return points
  }))
}

export function splitWithCells([geometry, cutters], p) {
  if (!cutters?.length) return [[geometry]]
  if (!cutters.every(c => c?.goldVoronoi)) throw Error('El tall múltiple necessita talladors B-rep compatibles.')
  const region = flatBoundary(geometry, p), cells = cutters.map(c => c.goldVoronoi)
  if (cells.some(c => c.box.some(h => region.some(q => distance(h,q) > epsilon))))
    throw Error('El suport supera la caixa de Voronoi i requereix retallar-ne també l’exterior.')
  const fragments = cells.map(c => c.planes.reduce((loop,h) => clipPolygon(loop,h),region))
    .filter(loop => loop.length >= 3)
  if (!fragments.length) return [[geometry]]
  if (fragments.length === 1 && fragments[0].length===region.length && region.every(v=>fragments[0].some(q=>same(v,q)))) return [[geometry]]
  const polygonArea = vs => Math.hypot(...vs.reduce((sum, pt, i) =>
    V.add(sum, V.cross(V.sub(pt, vs[0]), V.sub(vs[(i+1)%vs.length], vs[0]))), [0,0,0])) / 2
  const area = polygonArea(region)
  if (Math.abs(fragments.reduce((sum,a)=>sum+polygonArea(a),0) - area) > Math.max(epsilon,area*1e-9))
    throw Error('Els talladors no formen una partició completa del suport.')
  return [fragments.map(points => encodedFaces([{points}],p))]
}
