import { owned } from './model.js'
import { V } from './math.js'
import { withNative } from './graph-curves.js'

const xyz = (point) => [point.X, point.Y, point.Z]
const axisPoint = (a, b, t) => V.add(a, V.mul(V.sub(b, a), t))
const param = (domain, t) => domain.T0 + t * (domain.T1 - domain.T0)
const descriptor = (b) => ({
  kind: 'shape',
  op: 'Native',
  typeName: 'Rhino.Geometry.Brep',
  args: [b.encode()],
})
function layout(b, keep) {
  const es = keep(b.edges),
    fs = keep(b.faces),
    vs = keep(b.vertices)
  if (!b.isSolid || fs.count !== 3 || es.count !== 3 || vs.count !== 2) return
  const edges = Array.from({ length: es.count }, (_, i) => keep(es.get(i)))
  const seam = edges.find((e) => !e.isClosed),
    rims = edges.filter((e) => e.isClosed)
  const faces = Array.from({ length: 3 }, (_, i) => keep(fs.get(i)))
  if (!seam?.isLinear(1e-9) || rims.length !== 2 || faces.filter((f) => f.isPlanar(1e-9)).length !== 2) return
  const caps = faces
    .filter((f) => f.isPlanar(1e-9))
    .map((f) => {
      const s = keep(f.underlyingSurface()),
        u = param(s.domain(0), 0.5),
        v = param(s.domain(1), 0.5)
      return { p: xyz(s.pointAt(u, v)), n: V.mul(xyz(s.normalAt(u, v)), f.orientationIsReversed ? -1 : 1) }
    })
  const inward = V.dot(V.sub(caps[1].p, caps[0].p), caps[1].n) < 0
  return { b, vs, edges, faces, seam, rims, inward }
}
function match(a, b, r, tol, keep) {
  const start = xyz(a.seam.pointAtStart),
    end = xyz(a.seam.pointAtEnd),
    v = V.sub(end, start),
    len = V.dist(start, end)
  const fractions = [b.seam.pointAtStart, b.seam.pointAtEnd].map(
    (q) => V.dot(V.sub(xyz(q), start), v) / (len * len),
  )
  const [lo, hi] = [...fractions].sort((x, y) => x - y)
  if (!(lo * len > tol && (1 - hi) * len > tol && (hi - lo) * len > tol)) return
  const projected = fractions.map((t) => axisPoint(start, end, t))
  const offsets = projected.map((p, i) => V.sub(p, xyz(i ? b.seam.pointAtEnd : b.seam.pointAtStart)))
  if (V.dist(...offsets) > 1e-8 * len) return
  const gap = Math.hypot(...offsets[0])
  // The native intersector resolves two touching shells in this interval.
  // Below the gap precision of the 3DM/OCCT bridge, only the tighter range
  // reproduced the same seam topology under rotations and model rescaling.
  const modelFit = Math.min(tol, 0.001)
  const upperFactor = gap > modelFit * (1 + 1e-7) ? 5 : 4
  if (!(gap > 1e-8 * len && gap * 2 <= tol + 1e-9 && gap * upperFactor >= tol - 1e-9)) return
  const rings = a.rims.map((edge) => keep(r.CommonObject.decode(keep(edge.toNurbsCurve()).encode())))
  const circles = rings.map((c) => (c.isCircle(1e-8) ? keep(c.tryGetCircle(1e-8)) : null))
  if (circles.some((c) => !c) || Math.abs(circles[0].radius - circles[1].radius) > 1e-8) return
  const axis = V.unit(v),
    center = circles[0].center,
    radius = circles[0].radius
  if (Math.hypot(...V.cross(V.sub(center, circles[1].center), axis)) > 1e-8 * len) return
  for (const rim of b.rims) {
    let min = Infinity,
      max = -Infinity
    for (let i = 0; i <= 96; i++) {
      const d = V.sub(xyz(rim.pointAt(param(rim.domain, i / 96))), center)
      const residual = Math.hypot(...V.cross(d, axis)) - radius
      min = Math.min(min, residual)
      max = Math.max(max, residual)
    }
    if (min >= -1e-8 || max <= 1e-8 || Math.max(-min, max) > tol * 0.5 + 1e-8) return
  }
  return { start, end, fractions, projected, offset: offsets[0] }
}
function copyShells(k, a, b, match, tol, includeStock, keep) {
  const out = keep(new k.Brep()),
    vs = keep(out.vertices),
    es = keep(out.edges),
    fs = keep(out.faces),
    ls = keep(out.loops),
    ts = keep(out.trims)
  const vertexMaps = [new Map(), new Map()],
    edgeMaps = [new Map(), new Map()]
  function vert(owner, id, p) {
    const ix = keep(vs.add(new k.Point3d(...p), tol)).vertexIndex
    vertexMaps[owner].set(id, ix)
    return ix
  }
  function edge(s, e, curve) {
    return keep(es.add(s, e, out.addEdgeCurve(curve), tol)).edgeIndex
  }
  const ends = (e) => [keep(e.startVertex).vertexIndex, keep(e.endVertex).vertexIndex]
  const input = [a, b]
  if (includeStock) for (let i = 0; i < a.vs.count; i++) vert(0, i, xyz(keep(a.vs.get(i)).location))
  const [bStart, bEnd] = ends(b.seam),
    bv = [vert(1, bStart, match.projected[0]), vert(1, bEnd, match.projected[1])]
  const [aStart, aEnd] = ends(a.seam),
    [u, v] = match.fractions,
    lo = Math.min(u, v),
    hi = Math.max(u, v)
  const segment = (l, h) => keep(a.seam.trim(param(a.seam.domain, l), param(a.seam.domain, h)))
  let mid = segment(lo, hi)
  if (u > v) mid.reverse()
  const middle = edge(...bv, mid)
  edgeMaps[1].set(b.seam.edgeIndex, [{ id: middle, forward: true, a: 0, b: 1 }])
  if (includeStock) {
    const bottom = edge(vertexMaps[0].get(aStart), bv[u < v ? 0 : 1], segment(0, lo))
    const top = edge(bv[u < v ? 1 : 0], vertexMaps[0].get(aEnd), segment(hi, 1))
    edgeMaps[0].set(a.seam.edgeIndex, [
      { id: bottom, forward: true, a: 0, b: lo },
      { id: middle, forward: u < v, a: lo, b: hi },
      { id: top, forward: true, a: hi, b: 1 },
    ])
  }
  for (const owner of includeStock ? [0, 1] : [1]) {
    for (const rim of input[owner].rims) {
      const [v1, v2] = ends(rim),
        curve = keep(rim.toNurbsCurve())
      if (owner === 1) curve.translate(new k.Vector3d(...match.offset))
      const id = edge(vertexMaps[owner].get(v1), vertexMaps[owner].get(v2), curve)
      edgeMaps[owner].set(rim.edgeIndex, [{ id, forward: true, a: 0, b: 1 }])
    }
  }
  for (const owner of includeStock ? [0, 1] : [1]) {
    for (const old of input[owner].faces) {
      const f = keep(fs.add(out.addSurface(keep(old.duplicateSurface()))))
      f.orientationIsReversed =
        (old.orientationIsReversed !== input[owner].inward) !== (includeStock && owner === 1)
      const loops = keep(old.loops)
      for (let i = 0; i < loops.count; i++) {
        const oldLoop = keep(loops.get(i)),
          loop = keep(ls.add(oldLoop.loopType, f)),
          trims = keep(oldLoop.trims)
        for (let j = 0; j < trims.count; j++) {
          const t = keep(trims.get(j)),
            eds = edgeMaps[owner].get(keep(t.edge).edgeIndex),
            rev = t.isReversed()
          for (const span of rev ? [...eds].reverse() : eds) {
            const af = rev ? 1 - span.b : span.a,
              bf = rev ? 1 - span.a : span.b
            const uv =
              af === 0 && bf === 1
                ? keep(t.toNurbsCurve())
                : keep(t.trim(param(t.domain, af), param(t.domain, bf)))
            const tr = keep(ts.add(keep(es.get(span.id)), rev !== !span.forward, loop, out.addTrimCurve(uv)))
            tr.isoStatus = t.isoStatus
            tr.setTolerances(tol, tol)
          }
        }
      }
    }
  }
  out.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!out.isValid || out.isSolid === includeStock)
    throw Error('La unió tolerant de les dues costures no conserva la topologia. ' + out.isValidWithLog()[1])
  return out
}
export function coincidentPrismDifference(stock, cutter, p) {
  const k = p.model?.subdKernel,
    r = p.kernel || p.model?.r,
    tol = p.model?.settings.modelAbsoluteTolerance
  if (!k || !tol) return
  return owned((keep) => {
    const native = (v) =>
      withNative(v, p, (s) => {
        const g = keep(k.CommonObject.decode(s.encode()))
        return g instanceof k.Brep ? g : keep(k.Brep.tryConvertBrep(g))
      })
    const aa = native(stock),
      bb = native(cutter)
    if (!aa || !bb) return
    if (aa.solidOrientation.value === -1) aa.flip()
    if (bb.solidOrientation.value === -1) bb.flip()
    const a = layout(aa, keep),
      b = layout(bb, keep)
    if (!a || !b) return
    const contact = match(a, b, r, tol, keep)
    if (!contact) return
    return [
      descriptor(copyShells(k, a, b, contact, tol, true, keep)),
      descriptor(copyShells(k, a, b, contact, tol, false, keep)),
    ]
  })
}
export function isCoincidentDoubleShell(value, p) {
  const k = p.model?.subdKernel
  return (
    !!k &&
    owned((keep) => {
      const g = keep(k.CommonObject.decode(value.encode()))
      if (!(g instanceof k.Brep) || g.isSolid) return false
      const fs = keep(g.faces),
        es = keep(g.edges)
      if (fs.count !== 6 || es.count !== 7) return false
      const curved = []
      for (let i = 0; i < fs.count; i++) if (!keep(fs.get(i)).isPlanar(1e-9)) curved.push(i)
      if (curved.length !== 2) return false
      let seam = 0,
        rims = 0,
        ends = 0
      for (let i = 0; i < es.count; i++) {
        const e = keep(es.get(i)),
          adjacent = Array.from(e.adjacentFaces())
        if (
          e.trimCount === 4 &&
          e.isLinear(1e-8) &&
          curved.every((f) => adjacent.filter((j) => j === f).length === 2)
        )
          seam++
        else if (e.trimCount === 2 && e.isClosed && adjacent.filter((j) => curved.includes(j)).length === 1)
          rims++
        else if (
          e.trimCount === 2 &&
          e.isLinear(1e-8) &&
          adjacent.length === 2 &&
          adjacent[0] === adjacent[1] &&
          curved.includes(adjacent[0])
        )
          ends++
        else return false
      }
      return seam === 1 && rims === 4 && ends === 2
    })
  )
}
