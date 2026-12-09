import Delaunator from 'delaunator'
import Constrainautor from '@kninnug/constrainautor'
import { V } from './math.js'
import { principal } from './graph-gh2-spatial.js'
import { meshShape, xyz } from './gh2-mesh-data.js'

function frame(space, vertices) {
  if (space != null) {
    const plane = space.kind === 'plane' ? space : space.plane
    if (!plane?.x || !plane?.y) throw Error('Cal un pla de projecció.')
    return plane
  }
  const { dirs, center, eigen } = principal(vertices)
  if (!(eigen[1] > eigen[0] * 1e-14)) throw Error('Els punts són col·lineals.')
  return { x: dirs[0], y: dirs[1], origin: center }
}
function inside(p, poly) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      hit = !hit
  }
  return hit
}
export function edgeConstraint([polyline, type]) {
  const source =
    polyline?.op === 'Polyline' ? polyline.args[0] : polyline?.op === 'Line' ? polyline.args : null
  if (!source || ![0, 1, 2].includes(type)) throw Error('Cal una polilínia i un tipus de restricció vàlid.')
  const points = source.map(xyz).filter((v, i, a) => !i || V.dist(v, a[i - 1]) > 1e-12)
  const closed = points.length > 1 && V.dist(points[0], points.at(-1)) <= 1e-12
  if (closed) points.pop()
  if (points.length < (type === 2 ? 2 : 3)) throw Error('Punts insuficients per definir la restricció.')
  return [{ kind: 'gh2Contour', type, points, closed: closed || type !== 2 }]
}
export function triangulate([points, space, balance = false, contours = []]) {
  if (balance) throw Error('La triangulació amb inserció automàtica de vèrtexs encara no està disponible.')
  const vertices = (points || []).filter((p) => p != null).map(xyz)
  const all = [...vertices]
  for (const c of contours || []) {
    if (c?.kind !== 'gh2Contour') throw Error('Restricció de triangulació no admesa.')
    for (const pt of c.points) all.push(pt)
  }
  if (all.length < 3) throw Error('Calen tres punts diferents per triangular.')
  const { x, y, origin } = frame(space, all),
    coords = [],
    positions = [],
    index = new Map()
  function add(p) {
    const d = V.sub(p, origin),
      q = [x, y].map((axis) => Number(V.dot(d, axis).toFixed(12))),
      key = q.join(',')
    if (!index.has(key)) {
      index.set(key, coords.length)
      coords.push(q)
      positions.push(p)
    }
    return index.get(key)
  }
  vertices.forEach(add)
  const loops = (contours || []).map((c) => ({ ...c, indices: c.points.map(add) }))
  const delaunay = Delaunator.from(coords)
  if (!delaunay.triangles.length) throw Error('La projecció dels punts no tanca cap triangle.')
  if (loops.length) {
    const con = new Constrainautor(delaunay)
    for (const { indices, closed } of loops)
      for (let i = 0; i < indices.length - (closed ? 0 : 1); i++) {
        const a = indices[i],
          b = indices[(i + 1) % indices.length]
        if (a === b) continue
        const u = coords[a],
          v = coords[b],
          dx = v[0] - u[0],
          dy = v[1] - u[1],
          len = dx * dx + dy * dy
        const split = [
          [0, a],
          [1, b],
        ]
        for (const [j, c] of coords.entries()) {
          if (j === a || j === b) continue
          const cx = c[0] - u[0],
            cy = c[1] - u[1],
            t = (cx * dx + cy * dy) / len
          if (t > 0 && t < 1 && Math.abs(cx * dy - cy * dx) <= 1e-12 * len) split.push([t, j])
        }
        split.sort((a, b) => a[0] - b[0])
        for (let j = 1; j < split.length; j++) con.constrainOne(split[j - 1][1], split[j][1])
      }
  }
  const outer = loops.filter((c) => c.type === 0).map((c) => c.indices.map((i) => coords[i]))
  const holes = loops.filter((c) => c.type === 1).map((c) => c.indices.map((i) => coords[i]))
  const faces = [],
    tri = delaunay.triangles
  for (let i = 0; i < tri.length; i += 3) {
    const f = [tri[i], tri[i + 2], tri[i + 1]]
    if (outer.length || holes.length) {
      const ctr = [0, 1].map((axis) => f.reduce((s, j) => s + coords[j][axis] / 3, 0))
      if (
        (outer.length && !outer.some((poly) => inside(ctr, poly))) ||
        holes.some((poly) => inside(ctr, poly))
      )
        continue
    }
    faces.push(f)
  }
  if (!faces.length) throw Error('Els límits no tanquen cap triangle.')
  const used = new Map()
  for (const face of faces) for (const i of face) used.set(i, true)
  const kept = positions.flatMap((p, i) => (used.has(i) ? [[i, p]] : []))
  const ids = new Map(kept.map(([i], next) => [i, next]))
  return [
    meshShape({ vertices: kept.map((pair) => pair[1]), faces: faces.map((f) => f.map((i) => ids.get(i))) }),
  ]
}
