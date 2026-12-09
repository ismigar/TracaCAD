import { V } from './math.js'
export const xyz = (p) => [p.X, p.Y, p.Z]
const point = ([x, y, z], k) => new k.Point3d(x, y, z)
export const straight = (a, b, ctx) => ctx.keep(new ctx.r.LineCurve(a, b))
export const reversed = (c, keep) => {
  const copy = keep(c.duplicate())
  copy.reverse()
  return copy
}
// A single trimmed face with explicit edge intervals. Distinct p-curves can
// meet at a vertex while an overlapping, unjoined edge stays naked.
function surfaceFace(surface, boundaries, ctx) {
  const { k, keep, tolerance } = ctx,
    part = keep(new k.Brep()),
    vs = keep(part.vertices),
    es = keep(part.edges),
    fs = keep(part.faces),
    ls = keep(part.loops),
    ts = keep(part.trims),
    f = keep(fs.add(part.addSurface(surface))),
    loop = keep(ls.add(k.BrepLoopType.Outer, f)),
    points = []
  const vertex = (p) => {
    let i = points.findIndex((v) => V.dist(p, v) < tolerance * 0.1)
    if (i >= 0) return i
    points.push(p)
    return keep(vs.add(point(p, k), tolerance * 0.1)).vertexIndex
  }
  for (let i = 0; i < boundaries.length; i++) {
    const prev = boundaries[(i + boundaries.length - 1) % boundaries.length][1],
      next = boundaries[i][1],
      q = prev.pointAtEnd,
      delta = V.dist(xyz(q), xyz(next.pointAtStart))
    if (delta > tolerance * 0.02)
      throw Error('Les vores de la cara de filet tenen un salt paramètric.')
    if (delta && !next.setStartPoint(q))
      throw Error('No es pot ajustar el vèrtex paramètric del filet.')
  }
  for (const [curve, uv] of boundaries) {
    const c = keep(k.CommonObject.decode(curve.encode())),
      i = part.addEdgeCurve(c),
      edge = keep(es.add(vertex(curve.pointAtStart), vertex(curve.pointAtEnd), i, tolerance * 0.1)),
      t = keep(ts.add(edge, false, loop, part.addTrimCurve(uv)))
    t.setTolerances(tolerance * 0.1, tolerance * 0.1)
  }
  part.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!part.isValid) throw Error('Cara de filet invàlida. ' + part.isValidWithLog()[1])
  return part
}
export function planeFace(curves, normal, ctx) {
  const { k, keep, tolerance } = ctx,
    origin = curves[0].pointAtStart,
    pl = k.Plane.create(
      { X: origin[0], Y: origin[1], Z: origin[2] },
      { X: normal[0], Y: normal[1], Z: normal[2] },
    ),
    xf = keep(k.Transform.planeToPlane(pl, k.Plane.worldXY)),
    x = xyz(pl.XAxis),
    y = xyz(pl.YAxis),
    uv = (p) => [V.dot(V.sub(p, origin), x), V.dot(V.sub(p, origin), y)]
  const sampled = curves.flatMap((c) => {
    const [a, b] = c.domain
    return Array.from({ length: 5 }, (_, i) => uv(c.pointAt(a + ((b - a) * i) / 5)))
  })
  const area = sampled.reduce((s, p, i) => {
    const q = sampled[(i + 1) % sampled.length]
    return s + p[0] * q[1] - p[1] * q[0]
  }, 0)
  if (area < 0)
    curves = curves
      .slice()
      .reverse()
      .map((c) => reversed(c, keep))
  const dim = (j) => ({
      T0: Math.min(...sampled.map((p) => p[j])) - tolerance - 0.1,
      T1: Math.max(...sampled.map((p) => p[j])) + tolerance + 0.1,
    }),
    s = keep(new k.PlaneSurface(pl, dim(0), dim(1)))
  return surfaceFace(
    s,
    curves.map((c) => {
      const u = keep(k.CommonObject.decode(keep(c.toNurbsCurve()).encode()))
      u.transform(xf)
      u.changeDimension(2)
      return [c, u]
    }),
    ctx,
  )
}
const quarterWeight = Math.SQRT1_2
function nurbs(controls, weights, dim, ctx) {
  const { r, keep } = ctx,
    order = controls.length,
    c = keep(new r.NurbsCurve(dim, true, order, order)),
    points = keep(c.points()),
    knots = keep(c.knots())
  for (let i = 0; i < order - 1; i++) {
    knots.set(i, 0)
    knots.set(order - 1 + i, 1)
  }
  controls.forEach((p, i) => points.set(i, [p[0], p[1], p[2] || 0, weights[i]]))
  return c
}
export function ellipse(curveStart, corner, runout, ctx) {
  const w = quarterWeight
  return nurbs([curveStart, V.mul(corner, w), runout], [1, w, 1], 3, ctx)
}
export function cylinderTip(feat, ctx) {
  const { r, k, keep } = ctx,
    { ends, normal, side, inward, radius, slopes, at, span, arc, vc } = feat,
    s = keep(r.NurbsSurface.create(3, true, 2, 3, 2, 3)),
    p = keep(s.points()),
    ku = keep(s.knotsU()),
    kv = keep(s.knotsV())
  ku.set(0, 0)
  ku.set(1, 1)
  ;[0, 0, 1, 1].forEach((v, i) => kv.set(i, v))
  const w = quarterWeight
  for (let i = 0; i < 2; i++)
    [V.sub(ends[i], V.mul(normal, radius)), ends[i], V.add(ends[i], V.mul(inward, radius))].forEach(
      (q, j) => {
        const ww = j === 1 ? w : 1
        p.set(i, j, [...V.mul(q, ww), ww])
      },
    )
  const curveUV = (j) => {
    const offset = j,
      K = (slopes[j] * radius) / span,
      wt = (1 + 2 * w) / 3
    const n = nurbs(
      [
        [offset, 0],
        [(offset + 2 * w * offset) / 3, 1 / 3],
        [(2 * w * offset + offset + K) / 3, (2 * w) / 3],
        [offset + K, 1],
      ],
      [1, wt, wt, 1],
      2,
      ctx,
    )
    return keep(n.trim(0, vc))
  }
  const kv9 = (c) => {
      const result = keep(k.CommonObject.decode(c.encode()))
      result.changeDimension(2)
      return result
    },
    front = straight(at(0, 0, radius), at(span, 0, radius), ctx),
    uvFront = straight([0, 0, 0], [1, 0, 0], ctx),
    c0 = keep(arc[0].trim(0, vc)),
    c1 = keep(arc[1].trim(0, vc))
  const b = surfaceFace(
    keep(k.CommonObject.decode(s.encode())),
    [
      [front, kv9(uvFront)],
      [c1, kv9(curveUV(1))],
      [reversed(c0, keep), kv9(reversed(curveUV(0), keep))],
    ],
    ctx,
  )
  const ns = V.cross(V.sub(ends[1], ends[0]), inward)
  if (V.dot(ns, normal) < 0) b.flip()
  return b
}
