import { V } from './math.js'
import { sewGoldBreps, capGoldBrep } from './gold-brep-topology.js'

const point = (p) => [p.X, p.Y, p.Z]
const native = (b) => ({
  kind: 'shape',
  op: 'Native',
  args: [b.encode()],
  typeName: 'Rhino.Geometry.Brep',
})
const mid = (dom) => (dom[0] + dom[1]) / 2
function projectedRail(wall, plane, origin, tolerance, keep) {
  const s = keep(wall.fr.toNurbsSurface()),
    p = keep(s.points()),
    counts = [p.countU, p.countV]
  let vertical
  for (let d = 0; d < 2; d++) {
    if (counts[d] !== 2 || s.degree(d) !== 1) continue
    const pointAt = (i, j) => {
      const h = d ? p.get(i, j) : p.get(j, i)
      return h.slice(0, 3).map((x) => x / h[3])
    }
    let aligned = true
    for (let i = 0; i < counts[1 - d]; i++) {
      const delta = V.sub(pointAt(i, 1), pointAt(i, 0))
      if (
        Math.hypot(...V.cross(delta, plane)) > tolerance * 0.02 ||
        Math.abs(V.dot(delta, plane)) < tolerance
      )
        aligned = false
    }
    if (aligned) vertical = d
  }
  if (vertical === undefined) return null
  const along = 1 - vertical,
    v = mid(s.domain(vertical)),
    knots = keep(along ? s.knotsV() : s.knotsU()).toList()
  const at = (t) => {
    const uv = vertical ? [t, v] : [v, t],
      a = s.pointAt(...uv),
      n = V.mul(s.normalAt(...uv), wall.sign)
    return { p: V.sub(a, V.mul(plane, V.dot(V.sub(a, origin), plane))), n }
  }
  return { at, along, knots: [...new Set(knots)] }
}
// Recover each cubic Bezier span from its samples. The middle pole of a
// quarter circle has weight cos(pi/4) in every transverse section.
function cubic([a, b, c, d]) {
  return [
    a,
    a.map((x, i) => (-5 * x + 18 * b[i] - 9 * c[i] + 2 * d[i]) / 6),
    d.map((x, i) => (2 * a[i] - 9 * b[i] + 18 * c[i] - 5 * x) / 6),
    d,
  ]
}
function section({ p, n }, floor, r) {
  const a = V.sub(p, V.mul(n, r)),
    b = V.sub(p, V.mul(floor, r)),
    pb = V.add(b, V.mul(n, 2 * r)),
    pa = V.add(a, V.mul(floor, 2 * r)),
    far = V.add(p, V.mul(V.add(n, floor), 2 * r))
  return [a, p, b, pb, far, pa]
}
function spanNet(rail, lo, hi, normal, radius, tol, level = 0) {
  const seq = Array.from({ length: 4 }, (_, j) =>
      section(rail.at(lo + ((hi - lo) * j) / 3), normal, radius),
    ),
    net = seq[0].map((_, j) => cubic(seq.map((row) => row[j])))
  for (const t of [0.125, 0.5, 0.875]) {
    const ref = section(rail.at(lo + (hi - lo) * t), normal, radius),
      w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
    if (
      net.some(
        (row, i) =>
          V.dist(
            ref[i],
            row[0].map((_, j) => row.reduce((a, v, l) => a + v[j] * w[l], 0)),
          ) > tol,
      )
    ) {
      if (level === 7) throw Error('La trajectòria del filet no assoleix la tolerància de la peça.')
      const m = (lo + hi) / 2
      return [
        ...spanNet(rail, lo, m, normal, radius, tol, level + 1),
        ...spanNet(rail, m, hi, normal, radius, tol, level + 1),
      ]
    }
  }
  return [{ lo, hi, net }]
}
function railCutter(rail, ends, normal, radius, ctx) {
  const { r, k, keep, tolerance } = ctx,
    [t0, t1] = ends.slice().sort((a, b) => a - b),
    a = rail.at(t0).p,
    b = rail.at(t1).p
  // Extend through the side walls which trim the rolling blend at either end.
  let lo = t0,
    hi = t1
  for (const t of rail.knots.slice().reverse())
    if (t < lo) {
      lo = t
      if (V.dist(rail.at(t).p, a) > 6 * radius) break
    }
  for (const t of rail.knots)
    if (t > hi) {
      hi = t
      if (V.dist(rail.at(t).p, b) > 6 * radius) break
    }
  if (V.dist(rail.at(lo).p, a) < 4 * radius || V.dist(rail.at(hi).p, b) < 4 * radius) return null
  const limits = [lo, ...rail.knots.filter((t) => t > lo && t < hi), hi]
  if (limits.length > 48) return null
  // At a small tangent break the two offsets intersect on the bisector.
  // Join abreast of that intersection and bound the displacement of the
  // offset throughout each neighbouring Bezier span.
  const joins = limits.map((t, i) => {
    if (i === 0 || i === limits.length - 1)
      return rail.at(t + (i === 0 ? 1 : -1) * Math.abs(limits[i === 0 ? 1 : i - 1] - t) * 1e-8).n
    const l = rail.at(t - (t - limits[i - 1]) * 1e-8).n,
      r = rail.at(t + (limits[i + 1] - t) * 1e-8).n
    return V.mul(V.add(l, r), 1 / (1 + V.dot(l, r)))
  })
  const spans = []
  for (let i = 0; i < limits.length - 1; i++) {
    const lo = limits[i],
      hi = limits[i + 1],
      eps = (hi - lo) * 1e-8,
      da = V.sub(joins[i], rail.at(lo + eps).n),
      db = V.sub(joins[i + 1], rail.at(hi - eps).n)
    if (radius * Math.max(Math.hypot(...da), Math.hypot(...db)) > tolerance * 2) return null
    const continuous = {
      at(t) {
        const { p } = rail.at(t),
          n = rail.at(Math.min(hi - eps, Math.max(lo + eps, t))).n,
          u = (t - lo) / (hi - lo)
        return { p, n: V.add(n, V.add(V.mul(da, 1 - u), V.mul(db, u))) }
      },
    }
    spans.push(...spanNet(continuous, lo, hi, normal, radius, tolerance * 0.02))
  }
  const profiles = [
      [0, 1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 0],
    ],
    faces = []
  for (const indices of profiles) {
    const arc = indices.length === 3,
      s = keep(
        r.NurbsSurface.create(3, arc, 4, indices.length, spans.length * 3 + 1, indices.length),
      ),
      cu = keep(s.knotsU()),
      cv = keep(s.knotsV()),
      points = keep(s.points())
    const cuts = [spans[0].lo, ...spans.map((s) => s.hi)]
    cuts.forEach((t, j) => {
      for (let v = 0; v < 3; v++) cu.set(j * 3 + v, t)
    })
    for (let v = 0; v < indices.length - 1; v++) {
      cv.set(v, 0)
      cv.set(v + indices.length - 1, 1)
    }
    spans.forEach(({ net }, i) => {
      for (let u = 0; u < 4; u++)
        indices.forEach((idx, v) => {
          const w = arc && v === 1 ? Math.SQRT1_2 : 1
          points.set(i * 3 + u, v, [...V.mul(net[idx][u], w), w])
        })
    })
    if (!s.isValid) return null
    faces.push(keep(k.Brep.createFromSurface(keep(k.CommonObject.decode(s.encode())))))
  }
  const shells = sewGoldBreps(k, faces, tolerance * 0.05, keep)
  if (shells.length !== 1) return null
  const solid = capGoldBrep(k, shells[0], tolerance * 0.05, keep)
  return solid?.isValid && solid.isSolid ? native(solid) : null
}
function shelfPrism(plane, offset, ctx) {
  const { r, k, keep, tolerance } = ctx,
    first = keep(plane.duplicateFace(false)),
    last = keep(first.duplicate())
  last.translate(offset)
  const sides = [first, last].map((f) => keep(k.CommonObject.decode(f.encode()))),
    edges = keep(first.edges())
  for (let i = 0; i < edges.count; i++) {
    const e = keep(keep(edges.get(i)).toNurbsCurve()),
      other = keep(e.duplicate())
    other.translate(offset)
    const side = keep(r.NurbsSurface.createRuledSurface(e, other))
    sides.push(keep(k.Brep.createFromSurface(keep(k.CommonObject.decode(side.encode())))))
  }
  const all = sewGoldBreps(k, sides, tolerance, keep)
  return all.length === 1 && all[0].isSolid && all[0].isValid ? native(all[0]) : null
}
export function curvedShelfFillet(source, assigned, part, ctx) {
  const { r, k, o, keep, tolerance, body, output, api } = ctx
  if (assigned.size !== 1 || !source.isSolid) return null
  const [[idx, radius]] = [...assigned],
    top = keep(k.CommonObject.decode(source.encode())),
    edge = keep(keep(top.edges).get(idx)),
    trims = keep(top.trims),
    faces = keep(source.faces())
  if (edge.trimCount !== 2 || edge.isLinear(tolerance * 0.01)) return null
  const refs = edge.trimIndices().map((i) => {
    const tr = keep(trims.get(i)),
      f = keep(tr.face),
      fr = keep(faces.get(f.faceIndex)),
      sign = f.orientationIsReversed ? -1 : 1,
      uv = tr.pointAt((tr.domain.T0 + tr.domain.T1) / 2)
    return {
      fr,
      tr,
      sign,
      planar: fr.isPlanar(tolerance * 0.02),
      n: V.mul(fr.normalAt(uv.X, uv.Y), sign),
    }
  })
  const plane = refs.find((f) => f.planar),
    wall = refs.find((f) => !f.planar)
  if (!plane || !wall || Math.abs(V.dot(plane.n, wall.n)) > 1e-7) return null
  const origin = point(edge.pointAtStart),
    ends3 = [origin, point(edge.pointAtEnd)]
  if (V.dist(...ends3) > 12 * radius) return null
  const rail = projectedRail(wall, plane.n, origin, tolerance, keep)
  if (!rail) return null
  const ends = [wall.tr.pointAtStart, wall.tr.pointAtEnd].map((p) => point(p)[rail.along])
  if (ends.some((t) => Math.min(...ends3.map((v) => V.dist(v, rail.at(t).p))) > tolerance * 0.5))
    return null
  const prism = shelfPrism(plane.fr, V.mul(plane.n, -2 * radius), ctx),
    tool = railCutter(rail, ends, plane.n, radius, ctx)
  if (!prism || !tool) return null
  const E = o.TopAbs_ShapeEnum,
    boolean = (Op, a, b) => {
      const op = keep(new Op(a, b))
      op.SetFuzzyValue(tolerance * 0.001)
      op.Build()
      return op.IsDone() ? keep(op.Shape()) : null
    }
  const piece = boolean(o.BRepAlgoAPI_Common, body(tool, true), body(prism, true))
  if (!piece || api.explore(piece, E.TopAbs_SOLID).length !== 1) return null
  const result = boolean(o.BRepAlgoAPI_Cut, part, piece)
  const solids = result ? api.explore(result, E.TopAbs_SOLID) : []
  if (solids.length !== 1) return null
  // The shelf changes several adjoining trims. Only its geometry has a proven
  // correspondence; subsequent component edge slots need their own mapping.
  return { ...output(solids[0]), goldRetainedEdgeOrder: [] }
}
