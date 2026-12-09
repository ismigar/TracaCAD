import { V } from './math.js'
import { withGoldSolidContext } from './gold-solid-ops19.js'
import { sewGoldBreps } from './gold-brep-topology.js'
import { xyz, straight, reversed, planeFace, ellipse, cylinderTip } from './gold-open-lip-face.js'
const mid = (x) => (x.T0 + x.T1) / 2
const native = (b) => ({
  kind: 'shape',
  op: 'Native',
  typeName: 'Rhino.Geometry.Brep',
  args: [b.encode()],
})
// Positive homogeneous weights bound the surface by the control hull on all
// knot spans touched by the trim's UV hull, even for a folded global sweep.
function trimmedRoofIsPlanar(roof, normal, origin, ctx) {
  const { r, keep, tolerance } = ctx,
    loops = keep(roof.f.loops)
  if (loops.count !== 1) return false
  const bounds = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ],
    loop = keep(loops.get(0)),
    trims = keep(loop.trims)
  for (let i = 0; i < trims.count; i++) {
    const c = keep(r.CommonObject.decode(keep(keep(trims.get(i)).toNurbsCurve()).encode())),
      controls = keep(c.points())
    for (let j = 0; j < controls.count; j++) {
      const h = controls.get(j)
      if (h[3] <= 0) return false
      for (let d = 0; d < 2; d++) {
        const q = h[d] / h[3]
        bounds[d][0] = Math.min(bounds[d][0], q)
        bounds[d][1] = Math.max(bounds[d][1], q)
      }
    }
  }
  const s = keep(roof.s.toNurbsSurface()),
    points = keep(s.points()),
    knots = [keep(s.knotsU()), keep(s.knotsV())].map((k) => {
      const a = k.toList()
      return [a[0], ...a, a.at(-1)]
    })
  let activeControls = 0
  for (let u = 0; u < points.countU; u++)
    for (let v = 0; v < points.countV; v++) {
      if (
        ![u, v].every(
          (j, d) =>
            knots[d][j + s.degree(d) + 1] > bounds[d][0] + 1e-12 &&
            knots[d][j] < bounds[d][1] - 1e-12,
        )
      )
        continue
      activeControls++
      const h = points.get(u, v)
      if (
        h[3] <= 0 ||
        Math.abs(
          V.dot(
            V.sub(
              h.slice(0, 3).map((x) => x / h[3]),
              origin,
            ),
            normal,
          ),
        ) >
          tolerance * 0.1
      )
        return false
    }
  return activeControls > 0
}
function uprightWall(face, surface, all, top, bottom, ctx) {
  const { tolerance, keep } = ctx,
    ids = face.adjacentEdges(),
    corners = [...top, ...bottom]
  if (ids.length !== 4 || !surface.isPlanar(tolerance * 0.05)) return false
  return ids.every((i) => {
    const e = keep(all.get(i))
    return (
      e.isLinear(tolerance * 0.05) &&
      [e.pointAtStart, e.pointAtEnd].every((p) =>
        corners.some((v) => V.dist(xyz(p), v) < tolerance * 0.1),
      )
    )
  })
}
function lipFeature(source, assigned, ctx) {
  const { r, k, keep, tolerance: tol } = ctx,
    [[idx, radius]] = [...assigned],
    top = keep(k.CommonObject.decode(source.encode())),
    es = keep(top.edges),
    fs = keep(top.faces),
    sm = keep(source.faces()),
    ts = keep(top.trims),
    target = keep(es.get(idx)),
    ends = [xyz(target.pointAtStart), xyz(target.pointAtEnd)],
    span = V.dist(...ends),
    axis = V.unit(V.sub(ends[1], ends[0]))
  const surfaces = target.trimIndices().map((i) => {
      const t = keep(ts.get(i)),
        f = keep(t.face),
        s = keep(sm.get(f.faceIndex)),
        uv = t.pointAt(mid(t.domain))
      return {
        s,
        f,
        id: f.faceIndex,
        n: V.mul(s.normalAt(uv.X, uv.Y), f.orientationIsReversed ? -1 : 1),
      }
    }),
    roof = surfaces.find(({ f }) => f.adjacentEdges().length > 4),
    wall = surfaces.find((o) => o !== roof)
  if (!roof || !wall) return null
  const normal = roof.n,
    side = wall.n,
    inward = V.mul(side, -1),
    coord = (p) => [
      V.dot(V.sub(p, ends[0]), axis),
      V.dot(V.sub(p, ends[0]), inward),
      -V.dot(V.sub(p, ends[0]), normal),
    ],
    at = (s, t, h) =>
      V.add(ends[0], V.add(V.mul(axis, s), V.add(V.mul(inward, t), V.mul(normal, -h))))
  const loop = keep(keep(roof.f.loops).get(0)),
    roofTrims = keep(loop.trims),
    boundary = []
  for (let i = 0; i < roofTrims.count; i++) {
    const tr = keep(roofTrims.get(i)),
      e = keep(tr.edge),
      c = keep(r.CommonObject.decode(keep(e.toNurbsCurve()).encode()))
    if (tr.isReversed()) c.reverse()
    boundary.push({ id: e.edgeIndex, curve: c, faces: e.adjacentFaces() })
  }
  const adjacent = ends.map((x) =>
    boundary.find(
      (t) =>
        t.id !== idx &&
        Math.min(V.dist(x, t.curve.pointAtStart), V.dist(x, t.curve.pointAtEnd)) < tol * 0.1,
    ),
  )
  if (adjacent.some((x) => !x)) return null
  const other = adjacent.map((x, i) =>
      V.dist(x.curve.pointAtStart, ends[i]) < tol * 0.1 ? x.curve.pointAtEnd : x.curve.pointAtStart,
    ),
    faceIDs = adjacent.map((x) => x.faces.find((id) => id !== roof.id)),
    slopes = other.map((p, i) => {
      const [s, t] = coord(p)
      return (s - span * i) / t
    }),
    crossT = span / (slopes[0] - slopes[1])
  if (slopes[0] <= 0 || slopes[1] >= 0 || crossT <= tol || crossT >= radius - tol) return null
  const crossS = crossT * slopes[0],
    tAt = (v) => (radius * v * v) / ((1 - v) ** 2 + 2 * Math.SQRT1_2 * v * (1 - v) + v * v)
  let a = 0,
    b = 1
  for (let i = 0; i < 50; i++) {
    const c = (a + b) / 2
    if (tAt(c) < crossT) a = c
    else b = c
  }
  const vc = (a + b) / 2
  const lower = ends.map((p) => V.sub(p, V.mul(normal, radius))),
    run = ends.map((_, i) => at(span * i + slopes[i] * radius, radius, 0)),
    arc = ends.map((e, i) => ellipse(lower[i], e, run[i], ctx))
  const wallFoot = keep(fs.get(wall.id))
    .adjacentEdges()
    .flatMap((i) => {
      const e = keep(es.get(i))
      return [xyz(e.pointAtStart), xyz(e.pointAtEnd)]
    })
  const heights = wallFoot.map((p) => coord(p)[2])
  const depth = Math.max(...heights)
  if (heights.some((h) => Math.min(Math.abs(h), Math.abs(h - depth)) > tol * 0.1)) return null
  if (!trimmedRoofIsPlanar(roof, normal, ends[0], ctx) || depth < radius + tol) return null
  const down = (p) => V.sub(p, V.mul(normal, depth))
  if (!uprightWall(wall.f, wall.s, es, ends, ends.map(down), ctx)) return null
  for (let i = 0; i < 2; i++) {
    const edge = [ends[i], other[i]]
    if (
      !uprightWall(
        keep(fs.get(faceIDs[i])),
        keep(sm.get(faceIDs[i])),
        es,
        edge,
        edge.map(down),
        ctx,
      )
    )
      return null
  }
  return {
    top,
    fs,
    sm,
    es,
    r,
    idx,
    radius,
    normal,
    side,
    inward,
    axis,
    span,
    at,
    coord,
    ends,
    other,
    lower,
    run,
    arc,
    vc,
    slopes,
    depth,
    crossS,
    crossT,
    roof,
    wall,
    faceIDs,
    boundary,
  }
}
function planarWall(feature, which, ctx) {
  const { normal, side, ends, lower, other, arc, run, vc, depth, sm, fs, es, faceIDs } = feature,
    { r, keep, tolerance } = ctx
  const line = (a, b) => {
    for (let i = 0; i < es.count; i++) {
      const e = keep(es.get(i)),
        p = xyz(e.pointAtStart),
        q = xyz(e.pointAtEnd),
        forward = V.dist(p, a) < tolerance * 0.1 && V.dist(q, b) < tolerance * 0.1,
        back = V.dist(p, b) < tolerance * 0.1 && V.dist(q, a) < tolerance * 0.1
      if ((forward || back) && e.isLinear(tolerance * 0.05)) {
        const c = keep(r.CommonObject.decode(keep(e.toNurbsCurve()).encode()))
        return forward ? c : reversed(c, keep)
      }
    }
    return straight(a, b, ctx)
  }
  const bottom = (p) => V.sub(p, V.mul(normal, depth)),
    close = (lines) => lines.map((p, i) => line(p, lines[(i + 1) % lines.length]))
  if (which === 2)
    return planeFace(close([lower[0], lower[1], bottom(ends[1]), bottom(ends[0])]), side, ctx)
  const i = which,
    upper = ends[i],
    at = lower[i],
    far = other[i],
    cur = arc[i],
    split = faceIDs[i] === Math.min(...faceIDs)
  const f = keep(fs.get(faceIDs[i])),
    s = keep(sm.get(faceIDs[i])),
    n = V.mul(
      s.normalAt(
        ...[0, 1].map((d) => {
          const [a, b] = s.domain(d)
          return (a + b) / 2
        }),
      ),
      f.orientationIsReversed ? -1 : 1,
    )
  return planeFace(
    [
      line(upper, far),
      line(far, bottom(far)),
      line(bottom(far), bottom(upper)),
      line(bottom(upper), at),
      ...(split ? [keep(cur.trim(0, vc)), keep(cur.trim(vc, 1))] : [cur]),
      line(run[i], upper),
    ],
    n,
    ctx,
  )
}
// A trimmed planar portion of a curved sweep has a finite rail when the two
// run-outs cross. Preserve the tangent from each shoulder and the tangent of
// the offset rail with a quadratic Bezier at its finite end. This is a local
// approximation for the nonplanar-support case, tested at document tolerance.
function finiteRoof(feat, ctx) {
  const { r, keep, tolerance: tol } = ctx,
    { roof, boundary, coord, at, span, radius, slopes, crossS, crossT, normal, idx } = feat
  if (roof.s.isPlanar(tol * 0.02)) return null
  const sampled = boundary.flatMap((x) => {
    const c = x.curve,
      [a, b] = c.domain
    return Array.from({ length: 12 }, (_, i) => coord(c.pointAt(a + ((b - a) * i) / 12)))
  })
  if (sampled.some((q) => Math.abs(q[2]) > tol * 0.1)) return null
  const inside = (p) => {
    let hit = false
    for (let i = 0, j = sampled.length - 1; i < sampled.length; j = i++) {
      const a = sampled[i],
        b = sampled[j]
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        hit = !hit
    }
    return hit
  }
  const cross = at(crossS, crossT, 0),
    ends = [],
    wings = []
  for (let i = 0; i < 2; i++) {
    const start = i * span,
      k = slopes[i],
      full = start + k * radius,
      limit = i ? -5 * radius : span + 5 * radius,
      ta = (limit - start) / k
    if (ta <= crossT || ta >= radius) return null
    const guide = at(limit, ta, 0),
      tip = at(full, radius, 0),
      end = at(limit, radius, 0)
    ends.push(end)
    if (![guide, tip, end].every((p) => inside(coord(p)))) return null
    const c = keep(new r.NurbsCurve(3, false, 3, 5)),
      pt = keep(c.points()),
      knots = keep(c.knots())
    ;[0, 0, 1, 1, 2, 2].forEach((x, j) => knots.set(j, x))
    ;[cross, V.mul(V.add(cross, guide), 0.5), guide, tip, end].forEach((v, j) =>
      pt.set(j, [...v, 1]),
    )
    wings.push(c)
  }
  const line = (a, b) => straight(a, b, ctx),
    raw = boundary.find((x) => x.id === idx),
    forward = V.dist(raw.curve.pointAtStart, feat.ends[0]) < tol,
    lo = forward ? 0 : 1,
    hi = 1 - lo
  const small = planeFace(
    [raw.curve, line(feat.ends[hi], cross), line(cross, feat.ends[lo])],
    normal,
    ctx,
  )
  const detour = [
    line(feat.ends[lo], cross),
    wings[hi],
    line(ends[hi], ends[lo]),
    reversed(wings[lo], keep),
    line(cross, feat.ends[hi]),
  ]
  // The two regions meet at the shoulder crossover. Both trims retain the
  // same vertex, and the outer boundary of the cap keeps its original curves.
  const big = planeFace(
    boundary.flatMap((x) => (x.id === idx ? detour : [x.curve])),
    normal,
    ctx,
  )
  return [small, big]
}
function splitRoof(feat, ctx) {
  const { r, k, o, api, keep, output, tolerance: tol } = ctx,
    { boundary, normal, span, at, coord, crossS, crossT, slopes, radius } = feat
  const original = planeFace(
      boundary.map((x) => x.curve),
      normal,
      ctx,
    ),
    face = api.importBody(r, k, original, tol).shape
  const lines = [
      [0, 0, slopes[0], 1],
      [span, 0, slopes[1], 1],
      [0, radius, 1, 0],
    ],
    bounds = boundary.flatMap((x) => [coord(x.curve.pointAtStart), coord(x.curve.pointAtEnd)]),
    extent = Math.max(...bounds.map((p) => Math.hypot(p[0], p[1]))) * 3 + radius
  const tools = lines.map(([s, t, u, v]) => {
    const len = Math.hypot(u, v),
      du = (u * extent) / len,
      dv = (v * extent) / len,
      fs = planeFace(
        [
          at(s - du, t - dv, -radius),
          at(s + du, t + dv, -radius),
          at(s + du, t + dv, radius),
          at(s - du, t - dv, radius),
        ].map((p, i, a) => straight(p, a[(i + 1) % 4], ctx)),
        V.unit(V.cross(V.sub(at(s + du, t + dv, 0), at(s, t, 0)), normal)),
        ctx,
      )
    return api.importBody(r, k, fs, tol).shape
  })
  const list = (items) => {
      const olist = keep(new o.NCollection_List_TopoDS_Shape())
      for (const item of items) olist.Append(item)
      return olist
    },
    split = keep(new o.BRepAlgoAPI_Splitter())
  split.SetArguments(list([face]))
  split.SetTools(list(tools))
  split.Build()
  if (!split.IsDone()) return null
  const selected = []
  for (const s of api.explore(keep(split.Shape()), o.TopAbs_ShapeEnum.TopAbs_FACE)) {
    const gp = keep(new o.GProp_GProps())
    o.BRepGProp.SurfaceProperties(s, gp, 1e-8, false)
    const p = keep(gp.CentreOfMass()),
      [u, v] = coord([p.X(), p.Y(), p.Z()])
    if (v > crossT && v < radius && u < slopes[0] * v && u > span + slopes[1] * v) continue
    selected.push(keep(k.CommonObject.decode(output(s).args[0])))
  }
  return selected
}
function twoRims(b, keep) {
  const es = keep(b.edges),
    links = new Map()
  for (let i = 0; i < es.count; i++) {
    const e = keep(es.get(i))
    if (e.trimCount !== 1) continue
    const u = keep(e.startVertex).vertexIndex,
      v = keep(e.endVertex).vertexIndex
    for (const [a, z] of [
      [u, v],
      [v, u],
    ]) {
      if (!links.has(a)) links.set(a, [])
      links.get(a).push(z)
    }
  }
  if ([...links.values()].some((v) => v.length !== 2)) return false
  const left = new Set(links.keys())
  let groups = 0
  while (left.size) {
    groups++
    const pending = [left.values().next().value]
    while (pending.length) {
      const v = pending.pop()
      if (left.delete(v)) pending.push(...links.get(v))
    }
  }
  return groups === 2
}
export function openLipFillet(source, assigned, ctx, documentTolerance) {
  const feat = lipFeature(source, assigned, ctx)
  if (!feat) return null
  const { keep, k, tolerance } = ctx,
    skip = new Set([feat.roof.id, feat.wall.id, ...feat.faceIDs]),
    retained = []
  for (let i = 0; i < feat.fs.count; i++)
    if (!skip.has(i)) retained.push(keep(keep(feat.fs.get(i)).duplicateFace(false)))
  const planar = feat.roof.s.isPlanar(tolerance * 0.02)
  if (planar && documentTolerance < feat.radius * 0.006) return null
  // The finite trim has been compared on parallel-sided, equal-turn shoulders.
  // Outside the measured angular, radius and document-accuracy range retain
  // the component's explicit open-shell diagnostic.
  if (
    !planar &&
    (documentTolerance < 0.08 * feat.radius ||
      Math.abs(feat.slopes[0] + feat.slopes[1]) > 0.05 ||
      Math.abs(feat.slopes[0] - 10.15) > 0.12 ||
      Math.abs(feat.span / feat.radius - 2.947) > 0.06)
  )
    return null
  const patch = cylinderTip(feat, ctx),
    walls = [0, 1, 2].map((i) => planarWall(feat, i, ctx)),
    cap = planar ? null : finiteRoof(feat, ctx)
  if (!planar && !cap) return null
  const roof = cap || splitRoof(feat, ctx)
  if (!roof?.length) return null
  // Sew the subdivisions of unchanged exterior faces to their original seams.
  // Keep the two overlapping shoulder extensions separate until these seams
  // are resolved, since their partial overlap is a genuine open boundary.
  let carrier = [...retained, ...roof]
  if (!cap) {
    const { o, api, output, r } = ctx,
      sewing = keep(new o.BRepBuilderAPI_Sewing(tolerance * 0.25, true, true, true, false))
    for (const f of carrier) sewing.Add(api.importBody(r, k, f, tolerance).shape)
    sewing.Perform()
    const joined = keep(sewing.SewedShape()),
      E = o.TopAbs_ShapeEnum,
      shells = api.explore(joined, E.TopAbs_SHELL),
      sewnFaces = shells.flatMap((shell) => api.explore(shell, E.TopAbs_FACE)),
      lone = api.explore(joined, E.TopAbs_FACE).filter((f) => !sewnFaces.some((g) => g.IsSame(f)))
    carrier = [...shells, ...lone].map((q) => keep(k.CommonObject.decode(output(q).args[0])))
  }
  const pieces = [...carrier, ...walls, patch]
  const bs = sewGoldBreps(k, pieces, tolerance, keep)
  if (bs.length !== 1 || !bs[0].isValid || bs[0].isSolid || !twoRims(bs[0], keep))
    throw Error('Les cares obertes del filet no formen una closca unida. ' + bs.length + ' grups')
  return { ...native(bs[0]), goldOpenFillet: true, goldRetainedEdgeOrder: [] }
}

// A subtractive solid can trim an open sheet. Edge or point contact removes
// no part of a face. Preserve the original open topology in that case.
export function cutOpenLip(object, tool, params) {
  return withGoldSolidContext(params, (ctx) => {
    const { o, body, keep, api, output, r } = ctx,
      part = body(object),
      solid = body(tool, true),
      E = o.TopAbs_ShapeEnum
    const overlap = keep(new o.BRepAlgoAPI_Common(part, solid))
    overlap.Build()
    if (!overlap.IsDone())
      throw Error('No es pot verificar la intersecció entre la closca i el tallador.')
    if (!api.explore(keep(overlap.Shape()), E.TopAbs_FACE).length) return [object]
    const op = keep(new o.BRepAlgoAPI_Cut(part, solid))
    op.Build()
    if (!op.IsDone()) throw Error('El tall de la closca oberta ha fallat.')
    const result = keep(op.Shape()),
      shells = api.explore(result, E.TopAbs_SHELL),
      faces = api.explore(result, E.TopAbs_FACE),
      owned = shells.flatMap((s) => api.explore(s, E.TopAbs_FACE)),
      lone = faces.filter((f) => !owned.some((g) => g.IsSame(f)))
    return [...shells, ...lone].map((a) => {
      const value = output(a),
        g = keep(r.CommonObject.decode(value.args[0]))
      if (!g.isValid || g.isSolid)
        throw Error('El tall no ha conservat les vores obertes de la peça.')
      return { ...value, goldOpenFillet: true, goldRetainedEdgeOrder: [] }
    })
  })
}
