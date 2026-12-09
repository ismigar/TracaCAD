import {openLineArcMiter} from './gold-open-miter.js'
import { V, planes } from './math.js'
import { owned, Model } from './model.js'
import { joinCurves } from './cad-tools.js'
import { addGraphGeometry } from './graph-geometry.js'
import { withCurve } from './graph-curves.js'
import { joinGoldCurves } from './gold-join-curves.js'
import {offsetGoldWire} from './gold-occ-offset.js'
import { openProfileOffset, sharpPolygonOffset } from './gold-profile-offset.js'

const world = { kind: 'plane', origin: [0, 0, 0], ...planes.Top }
const point = (p) => ({ kind: 'point', p })
const shape = (op, args, plane = world) => ({ kind: 'shape', op, args, plane })
const unit = (v) => {
  if (Math.hypot(...v) < 1e-12) throw Error('Cal una direcció no nul·la.')
  return V.unit(v)
}
function nativeShape(geometry) {
  if (!geometry?.isValid) throw Error('El nucli no ha pogut construir una geometria vàlida.')
  return { kind: 'shape', op: 'Native', args: [geometry.encode()] }
}
function joined(geometries, preserve, p) {
  if (p.componentGuid) return joinGoldCurves(geometries,preserve,p)
  if (!geometries.length) return [[]]
  const model = new Model(p.kernel || p.model.r)
  try {
    if (p.model) model.settings.modelAbsoluteTolerance = p.model.settings.modelAbsoluteTolerance
    const ids = geometries.map((g) => addGraphGeometry(model, g, p.model || model))
    if (preserve) {
      // The direction-preserving case accepts a chain in the supplied order.
      // Reject an ambiguous ordering before joining with the general CAD tool.
      const tol = model.settings.modelAbsoluteTolerance
      let previous = null
      for (const id of ids)
        model.withObject(id, (c) => {
          if (!(c instanceof model.r.Curve) || (previous && V.dist(previous, c.pointAtStart) > tol))
            throw Error('Per conservar la direcció, ordena les corbes consecutivament.')
          previous = c.pointAtEnd
        })
    }
    const result = ids.length === 1 ? ids : joinCurves(model, ids, false)
    return [
      result.map((id) =>
        model.withObject(id, (geom) => {
          if (!(geom instanceof model.r.Curve)) throw Error('Calen corbes per unir.')
          return nativeShape(geom)
        }),
      ),
    ]
  } finally {
    model.dispose()
  }
}
function arcByTangent(start, end, dir) {
  const tangent = unit(dir),
    chord = V.sub(end, start),
    normal = V.cross(tangent, chord)
  if (Math.hypot(...normal) < 1e-12) {
    if (Math.hypot(...chord) < 1e-12) throw Error('Indica dos extrems diferents.')
    const x = unit(chord),
      perp = Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0],
      y = unit(V.cross(perp, x))
    return [
      shape('Line', [start, end]),
      { kind: 'plane', origin: start, x, y, n: V.cross(x, y) },
      Infinity,
    ]
  }
  const n = unit(normal),
    inward = V.cross(n, tangent),
    radius = V.dot(chord, chord) / (2 * V.dot(chord, inward))
  const center = V.add(start, V.mul(inward, radius)),
    x = V.mul(inward, -1),
    finish = V.sub(end, center)
  let angle = Math.atan2(V.dot(finish, tangent), V.dot(finish, x))
  if (angle <= 0) angle += Math.PI * 2
  const middle = V.add(
    center,
    V.mul(V.add(V.mul(x, Math.cos(angle / 2)), V.mul(tangent, Math.sin(angle / 2))), radius),
  )
  const pl = { kind: 'plane', origin: center, x, y: tangent, n }
  return [shape('Arc', [start, middle, end], pl), pl, radius]
}
function distanceSegment(p, a, b) {
  const dir = V.sub(b, a),
    diff = V.sub(p, a),
    k = Math.max(0, Math.min(1, V.dot(diff, dir) / (V.dot(dir, dir) || 1)))
  return Math.hypot(...V.sub(diff, V.mul(dir, k)))
}
function polylineAtTolerance(curve, tol) {
  return owned((t) => {
    const poly = t(curve.tryGetPolyline())
    if (poly) return Array.from({ length: poly.count }, (_, i) => poly.get(i))
    if (curve.segmentCount) {
      const points = []
      for (let i = 0; i < curve.segmentCount; i++) {
        const span = polylineAtTolerance(t(curve.segmentCurve(i)), tol)
        if (points.length && V.dist(points.at(-1), span[0]) > tol)
          throw Error('La policorba presenta un salt entre dos trams.')
        points.push(...(i ? span.slice(1) : span))
      }
      return points
    }
    const [a, b] = curve.domain,
      divisions = Math.max(8, Math.min(2048, curve.spanCount * 4)),
      pts = [curve.pointAtStart]
    function subdivide(lo, hi, p, q, level) {
      const mid = (lo + hi) / 2,
        m = curve.pointAt(mid)
      const err = Math.max(
        distanceSegment(m, p, q),
        distanceSegment(curve.pointAt((lo + mid) / 2), p, q),
        distanceSegment(curve.pointAt((mid + hi) / 2), p, q),
      )
      if (err <= tol) {
        pts.push(q)
        return
      }
      if (level >= 18 || pts.length > 80000)
        throw Error('La tolerància requereix massa subdivisions de corba.')
      subdivide(lo, mid, p, m, level + 1)
      subdivide(mid, hi, m, q, level + 1)
    }
    for (let i = 1; i <= divisions; i++) {
      const hi = a + ((b - a) * i) / divisions
      subdivide(a + ((b - a) * (i - 1)) / divisions, hi, pts.at(-1), curve.pointAt(hi), 0)
    }
    return pts
  })
}
export function regionData(shape, p, tol) {
  return withCurve(shape, p, (c) => {
    if (!c.isClosed || !c.isPlanar(tol)) throw Error('Cal una corba plana tancada.')
    const ring = polylineAtTolerance(c, tol / 8),
      o = ring[0]
    const far = ring.reduce((a, b) => (V.dist(a, o) > V.dist(b, o) ? a : b))
    const x = unit(V.sub(far, o))
    let cross = [0, 0, 0]
    for (const v of ring) {
      const n = V.cross(x, V.sub(v, o))
      if (V.dot(n, n) > V.dot(cross, cross)) cross = n
    }
    const n = unit(cross),
      y = V.cross(n, x)
    const xy = (v) => [V.dot(V.sub(v, o), x), V.dot(V.sub(v, o), y)]
    return { o, n, xy, ring: ring.map(xy) }
  })
}
export function relation(pt, data, tol) {
  const p = data.xy(pt),
    onPlane = point(V.sub(pt, V.mul(data.n, V.dot(V.sub(pt, data.o), data.n))))
  let inside = false
  for (let i = 1; i < data.ring.length; i++) {
    const a = data.ring[i - 1],
      b = data.ring[i]
    if (distanceSegment(p, a, b) <= tol) return [1, onPlane]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside
  }
  return [inside ? 2 : 0, onPlane]
}
function offsetCurve(g, dist, pl, style, p) {
  if (!Number.isFinite(dist) || ![0, 1, 2, 3, 4].includes(style))
    throw Error('Distància o tractament de cantonades invàlid.')
  if (dist === 0) return g
  const tolerance = Math.min(p.model?.settings.modelAbsoluteTolerance || 0.001, Math.abs(dist) * 0.01)
  return withCurve(g, p, (c, r) => {
    const range = c.domain,
      start = c.pointAtStart
    if (!c.isPlanar(tolerance)) throw Error('El desplaçament actual necessita una corba plana.')
    const dir = (t) => {
      const tangent = unit(c.tangentAt(t))
      if (Math.abs(V.dot(tangent, pl.n)) > 1e-7)
        throw Error('El pla del desplaçament ha de ser paral·lel al de la corba.')
      return unit(V.cross(tangent, pl.n))
    }
    const at = (t) => V.add(c.pointAt(t), V.mul(dir(t), dist))
    if (c.isLinear(tolerance * 0.001)) return shape('Line', [at(range[0]), at(range[1])], pl)
    if (c.isCircle(tolerance * 0.001))
      return owned((t) => {
        const circle = t(c.tryGetCircle(tolerance * 0.001)),
          rad = circle.radius + dist * V.dot(dir(range[0]), unit(V.sub(start, circle.center)))
        if (rad <= 0) throw Error('El desplaçament anul·la el cercle.')
        const x = unit(V.sub(start, circle.center)),
          y = unit(c.tangentAtStart)
        return shape('Circle', [circle.center, rad], {
          kind: 'plane',
          origin: circle.center,
          x,
          y,
          n: V.cross(x, y),
        })
      })
    if (c.isClosed && c.isPolyline() && style === 1) return sharpPolygonOffset(c, pl, dist, tolerance)
    if (c.segmentCount && !c.isClosed) {
      try { return openProfileOffset(c,r,pl,dist,tolerance) } catch (error) {
        const miter=style === 1 && openLineArcMiter(c,r,pl,dist,tolerance)
        if(miter)return miter
        const result=offsetGoldWire(c,pl,dist,style,p)
        if(result)return result
        throw error
      }
    }
    if (c.segmentCount && c.isClosed) {
      try {return offsetRoundedProfile(c,r,dist,pl,tolerance)} catch(error) {
        const miter=style===1 && openLineArcMiter(c,r,pl,dist,tolerance)
        if(miter)return miter
        throw error
      }
    }
    if (c.degree === 1 || c.segmentCount)
      throw Error('El desplaçament de cantonades d’una policorba encara no és compatible.')
    const samples = [at(range[0])],
      count = Math.max(8, Math.min(512, c.spanCount * 8))
    const push = (a, b, q, z, depth) => {
      const mid = (a + b) / 2,
        m = at(mid),
        dev = Math.max(
          distanceSegment(m, q, z),
          distanceSegment(at((a + mid) / 2), q, z),
          distanceSegment(at((mid + b) / 2), q, z),
        )
      if (dev <= tolerance * 0.5) {
        samples.push(z)
        return
      }
      if (depth >= 20 || samples.length > 16384)
        throw Error('No es pot aproximar el desplaçament a la tolerància indicada.')
      push(a, mid, q, m, depth + 1)
      push(mid, b, m, z, depth + 1)
    }
    for (let i = 1; i <= count; i++) {
      const a = range[0] + ((range[1] - range[0]) * (i - 1)) / count,
        b = range[0] + ((range[1] - range[0]) * i) / count
      push(a, b, samples.at(-1), at(b), 0)
    }
    // Intersecting offsets require trimming and classifying separate branches.
    const xy = samples.map((v) => [V.dot(v, pl.x), V.dot(v, pl.y)])
    const side = (a, b, z) => (b[0] - a[0]) * (z[1] - a[1]) - (b[1] - a[1]) * (z[0] - a[0])
    if (xy.length > 4000) throw Error('El desplaçament supera la complexitat admesa.')
    for (let i = 1; i < xy.length; i++)
      for (let j = i + 2; j < xy.length; j++) {
        if (c.isClosed && i === 1 && j === xy.length - 1) continue
        const a = xy[i - 1],
          b = xy[i],
          u = xy[j - 1],
          v = xy[j]
        if (side(a, b, u) * side(a, b, v) < 0 && side(u, v, a) * side(u, v, b) < 0)
          throw Error('El desplaçament es creua i necessita retallar les branques.')
      }
    return shape('Polyline', [samples], pl)
  })
}
// A convex tangent chain stays parallel when its lines translate and its arcs change radius.
// Checking the complete turn excludes reflex profiles, where the offset can split into several regions.
function offsetRoundedProfile(curve, r, distance, plane, tolerance) {
  return owned((keep) => {
    const parts = Array.from({ length: curve.segmentCount }, (_, i) => keep(curve.segmentCurve(i)))
    const arcs = []
    let turn = 0
    for (const [i, part] of parts.entries()) {
      const next = parts[(i + 1) % parts.length]
      if (V.dist(part.tangentAtEnd, next.tangentAtStart) > 1e-8)
        throw Error('El desplaçament del perfil necessita resoldre una cantonada sense tangència.')
      if (Math.abs(V.dot(part.tangentAtStart, plane.n)) > 1e-8)
        throw Error('El pla del desplaçament ha de ser paral·lel al de la corba.')
      if (part.isLinear(tolerance * 0.001)) {
        arcs.push(null)
        continue
      }
      const arc = keep(part.tryGetArc(tolerance * 0.001))
      if (!arc) throw Error('El perfil de desplaçament requereix trams de recta o arc circular.')
      const alignment = V.dot(arc.plane.zAxis, plane.n)
      if (Math.abs(alignment) < 1 - 1e-10)
        throw Error('El pla del desplaçament ha de ser paral·lel al de la corba.')
      const angle = Math.sign(alignment) * arc.angle
      if (turn * angle < 0)
        throw Error('El desplaçament d’un perfil amb inflexions requereix retallar les branques.')
      turn += angle
      arcs.push(arc)
    }
    if (Math.abs(Math.abs(turn) - 2 * Math.PI) > 1e-7)
      throw Error('El perfil de desplaçament ha de formar una volta convexa completa.')
    const radialChange = distance * Math.sign(turn)
    const first = arcs[0]
    if (first && arcs.every((arc) => arc &&
      V.dist(arc.center, first.center) <= 1e-11 * first.radius &&
      Math.abs(arc.radius - first.radius) <= 1e-11 * first.radius)) {
      const radius = first.radius + radialChange
      if (radius <= 0) return null
      const x = unit(V.sub(curve.pointAtStart, first.center))
      const y = unit(curve.tangentAtStart)
      return shape('Circle', [first.center, radius], {
        kind: 'plane', origin: first.center, x, y, n: V.cross(x, y),
      })
    }
    const result = keep(new r.PolyCurve())
    for (const [i, part] of parts.entries()) {
      const arc = arcs[i]
      let offset
      if (arc) {
        if (arc.radius + radialChange <= 0)
          throw Error('El desplaçament consumeix un arc i requereix retallar les branques.')
        arc.radius += radialChange
        offset = keep(r.ArcCurve.createFromArc(arc))
      } else {
        const move = V.mul(unit(V.cross(part.tangentAtStart, plane.n)), distance)
        offset = keep(new r.LineCurve(V.add(part.pointAtStart, move), V.add(part.pointAtEnd, move)))
      }
      if (!result.appendSegment(offset)) throw Error('No es poden unir els trams del desplaçament tangent.')
    }
    if (!result.isClosed || result.hasGap) throw Error('El perfil desplaçat no ha quedat tancat.')
    return nativeShape(result)
  })
}
export function registerSpatialComponents(def, { asVec, asPlane, booleanValue }) {
  def('graphMapper', 'Mapa de Bézier', 'Matemàtiques', ['Valor'], ['Valor'], [], ([value], p) => {
    const m = p.mapper || {
      name: 'Bezier',
      x: [0, 1 / 3, 2 / 3, 1],
      y: [0, 1 / 3, 2 / 3, 1],
      domain: [0, 1, 0, 1],
    }
    if (m.name !== 'Bezier' || m.x.length !== 4 || m.y.length !== 4)
      throw Error('Mapa pendent · ' + m.name)
    const [a, b, c, d] = m.domain,
      input = Number(value)
    if (![...m.x, ...m.y, a, b, c, d, input].every(Number.isFinite) || a === b)
      throw Error('Domini o valor del mapa de Bézier invàlid.')
    const t0 = Math.max(0, Math.min(1, (input - a) / (b - a)))
    const bezier = (v, t) => {
      const u = 1 - t
      return u * u * u * v[0] + 3 * u * u * t * v[1] + 3 * u * t * t * v[2] + t * t * t * v[3]
    }
    const del = m.x.slice(1).map((x, i) => x - m.x[i]),
      a2 = del[0] - 2 * del[1] + del[2]
    const vertex = a2 !== 0 ? (del[0] - del[1]) / a2 : -1
    const slope = (t) => (1 - t) ** 2 * del[0] + 2 * (1 - t) * t * del[1] + t * t * del[2]
    if (
      m.x[0] !== 0 ||
      m.x[3] !== 1 ||
      Math.min(del[0], del[2], vertex > 0 && vertex < 1 ? slope(vertex) : Infinity) < -1e-12
    )
      throw Error('El mapa necessita una corba monòtona en X.')
    let lo = 0,
      hi = 1
    for (let i = 0; i < 48; i++) {
      const t = (lo + hi) / 2
      if (bezier(m.x, t) < t0) lo = t
      else hi = t
    }
    return [c + (d - c) * bezier(m.y, (lo + hi) / 2)]
  })
  for (const [id, label, op] of [
    ['mirror', 'Simetria respecte d’un pla', 'Mirror'],
    ['projectPlane', 'Projecta sobre un pla', 'ProjectPlane'],
  ])
    def(
      id,
      label,
      'Transformació',
      ['Geometria', 'Pla'],
      ['Geometria', 'Transformació'],
      [undefined, world],
      ([g, p], ctx) => {
        const pl = asPlane(p),
          factor = op === 'Mirror' ? 2 : 1
        const direction = v => V.sub(v, V.mul(pl.n, factor * V.dot(v, pl.n)))
        const position = v => V.add(pl.origin, direction(V.sub(v, pl.origin)))
        function apply(value) {
          if (value?.kind === 'point') return point(position(value.p))
          if (value?.kind === 'vector') return { kind: 'vector', v: direction(value.v) }
          if (value?.kind === 'plane') {
            const frame = asPlane(value)
            return asPlane({kind:'plane', origin:position(frame.origin), x:direction(frame.x), y:direction(frame.y)})
          }
          if (value?.kind === 'goldGroup') return {kind:'goldGroup', members:value.members.map(apply)}
          if (value?.kind === 'shape') return shape(op, [value], pl)
          throw Error('Cal geometria per transformar.')
        }
        const absent = id === 'mirror' && ctx?.componentGuid && g === null
        return [absent ? null : apply(g), { kind: 'transform', op, plane: pl }]
      },
    )
  def(
    'joinCurves',
    'Uneix corbes',
    'Corbes',
    ['Corbes', 'Conserva direcció'],
    ['Corbes'],
    [undefined, false],
    ([gs, keep], p) => joined(gs, booleanValue(keep), p),
    { listInputs: [0], listOutputs: [0] },
  )
  def(
    'offsetCurve',
    'Desplaça corba',
    'Corbes',
    ['Corba', 'Distància', 'Pla', 'Cantonades'],
    ['Corbes'],
    [undefined, 1, world, 1],
    ([g, d, pl, c], p) => {
      const offset = offsetCurve(g, Number(d), asPlane(pl), Number(c), p)
      return [offset ? [offset] : []]
    },
    { listOutputs: [0], separateIterations: true },
  )
  def(
    'arcSED',
    'Arc per extrems i tangent',
    'Corbes',
    ['Inici', 'Final', 'Direcció'],
    ['Arc', 'Pla', 'Radi'],
    [],
    ([a, b, d]) => arcByTangent(asVec(a), asVec(b), asVec(d)),
  )
  def(
    'pointInCurve',
    'Punt dins d’una corba',
    'Corbes',
    ['Punt', 'Corba'],
    ['Relació', 'Punt projectat'],
    [],
    ([pt, curve], p) => {
      const tol = p.model?.settings.modelAbsoluteTolerance || 0.001
      const cache = (p.regionCache ??= new WeakMap())
      if (!cache.has(curve)) cache.set(curve, regionData(curve, p, tol))
      return relation(asVec(pt), cache.get(curve), tol)
    },
  )
}
