import { V } from './math.js'
import { sewGoldBreps, capGoldBrep } from './gold-brep-topology.js'
import { closestCurveLocation } from './graph-curves.js'

const xyz = (p) => [p.X, p.Y, p.Z]
const intrinsic = new Set([3, 4, 5, 6])
const native = (b) => ({
  kind: 'shape',
  op: 'Native',
  typeName: 'Rhino.Geometry.Brep',
  args: [b.encode()],
})
function support(kFace, trim, face, keep, tol) {
  const iso = trim.isoStatus.value
  if (!intrinsic.has(iso)) return null
  const dir = iso === 3 || iso === 5 ? 0 : 1,
    end = iso >= 5,
    other = 1 - dir,
    U = face.domain(other),
    d = keep(trim.toNurbsCurve()),
    a = xyz(d.pointAtStart),
    b = xyz(d.pointAtEnd)
  // A complete natural side bounds the planar window; a partial interior trim does not.
  if (
    Math.abs(Math.min(a[other], b[other]) - U[0]) + Math.abs(Math.max(a[other], b[other]) - U[1]) >
    1e-8
  )
    return null
  const param = d.domain,
    uv = xyz(d.pointAt((param.T0 + param.T1) / 2))
  const p = face.pointAt(uv[0], uv[1]),
    normal = V.mul(face.normalAt(uv[0], uv[1]), kFace.orientationIsReversed ? -1 : 1)
  const s = keep(face.toNurbsSurface()),
    P = keep(s.points()),
    knots = keep(dir ? s.knotsV() : s.knotsU()).toList()
  const axis = face.domain(dir),
    side = axis[end ? 1 : 0],
    distinct = [...new Set(knots)].filter((x) => x >= axis[0] && x <= axis[1]),
    last = end ? distinct.at(-2) : distinct[1]
  if (last === undefined || last === side) return null
  const counts = [P.countU, P.countV],
    deg = s.degree(dir)
  // B-spline convex hull over this end span proves local planarity, including
  // sweeps that become curved elsewhere in the same untrimmed NURBS face.
  for (let i = 0; i <= deg; i++)
    for (let j = 0; j < counts[other]; j++) {
      const row = end ? counts[dir] - 1 - i : i
      const h = dir ? P.get(j, row) : P.get(row, j)
      if (
        h[3] <= 0 ||
        Math.abs(
          V.dot(
            V.sub(
              h.slice(0, 3).map((v) => v / h[3]),
              p,
            ),
            normal,
          ),
        ) >
          tol * 0.05
      )
        return null
    }
  const far = keep(s.isoCurve(other, last)),
    cv = keep(keep(far.toNurbsCurve()).points()),
    inside = []
  for (let j = 0; j < cv.count; j++) {
    const h = cv.get(j)
    if (h[3] <= 0) return null
    inside.push(h.slice(0, 3).map((x) => x / h[3]))
  }
  return { normal, p, inside }
}

function feature(source, k, ids, radii, tol, keep) {
  if (!source.isSolid || ids.length !== 2 || radii[0] !== radii[1]) return null
  const topology = keep(k.CommonObject.decode(source.encode())),
    es = keep(topology.edges),
    ts = keep(topology.trims),
    faces = keep(source.faces())
  const pairs = ids.map((i) => {
    const e = keep(es.get(i))
    return { edge: e, id: i, faces: e.adjacentFaces() }
  })
  if (pairs.some((x) => x.faces.length !== 2 || !x.edge.isLinear(tol * 0.05))) return null
  const common = pairs[0].faces.filter((f) => pairs[1].faces.includes(f))
  if (common.length !== 1) return null
  const middle = keep(faces.get(common[0]))
  if (!middle.isPlanar(tol * 0.05)) return null
  const traces = []
  for (const { edge } of pairs) {
    const ends = [xyz(edge.pointAtStart), xyz(edge.pointAtEnd)],
      axis = V.unit(V.sub(ends[1], ends[0]))
    const supports = edge.trimIndices().map((i) => {
      const tr = keep(ts.get(i)),
        face = keep(tr.face)
      return support(face, tr, keep(faces.get(face.faceIndex)), keep, tol)
    })
    if (
      supports.length !== 2 ||
      supports.some((f) => !f) ||
      Math.abs(V.dot(supports[0].normal, supports[1].normal)) > 1e-7
    )
      return null
    const inward = supports.map((f, i) => V.mul(supports[1 - i].normal, -1))
    // Entire far-side control polygons must lie beyond the tangency line.
    if (
      supports.some(
        (f, i) =>
          Math.min(...f.inside.map((v) => V.dot(V.sub(v, f.p), inward[i]))) < radii[0] + tol,
      )
    )
      return null
    traces.push({ ends, axis, normals: supports.map((f) => f.normal) })
  }
  if (Math.abs(V.dot(traces[0].axis, traces[1].axis)) < 1 - 1e-9) return null
  const e = V.sub(traces[1].ends[0], traces[0].ends[0]),
    perp = V.sub(e, V.mul(traces[0].axis, V.dot(e, traces[0].axis)))
  if (Math.hypot(...perp) <= 2 * radii[0] + tol) return null
  return traces
}

// Extrude the material outside the tangent cylinder through the local ends.
// All ruled faces and the circular arc are represented by exact NURBS.
function cutter(r, k, trace, radius, tol, keep) {
  const {
      axis,
      ends,
      normals: [u, v],
    } = trace,
    pad = 2 * radius
  const base = V.sub(ends[0], V.mul(axis, pad)),
    length = V.dist(...ends) + 2 * pad
  const center = V.sub(base, V.mul(V.add(u, v), radius / (1 + V.dot(u, v))))
  const a = V.add(center, V.mul(u, radius)),
    b = V.add(center, V.mul(v, radius)),
    mid = V.add(center, V.mul(V.unit(V.add(u, v)), radius))
  const pa = V.add(a, V.mul(u, 2 * radius)),
    pb = V.add(b, V.mul(v, 2 * radius)),
    far = V.add(base, V.mul(V.add(u, v), 2 * radius))
  const arc = keep(r.Arc.createFromPoints(a, mid, b)),
    profile = [keep(r.ArcCurve.createFromArc(arc))]
  for (const [from, to] of [
    [b, pb],
    [pb, far],
    [far, pa],
    [pa, a],
  ])
    profile.push(keep(new r.LineCurve(from, to)))
  const faces = profile.map((c) => {
    const d = keep(c.duplicate())
    d.translate(V.mul(axis, length))
    const s = keep(r.NurbsSurface.createRuledSurface(c, d))
    return keep(k.Brep.createFromSurface(keep(k.CommonObject.decode(s.encode()))))
  })
  const shells = sewGoldBreps(k, faces, tol, keep)
  if (shells.length !== 1) return null
  const cut = capGoldBrep(k, shells[0], tol, keep)
  return cut?.isValid && cut.isSolid ? native(cut) : null
}
function pointMatch(a, b, tol) {
  return V.dist(a, b) <= tol
}
function retainedEdgeOrder(original, result, tolerance, keep) {
  const input = keep(original.edges()),
    target = keep(result.edges()),
    edges = Array.from({ length: target.count }, (_, j) => keep(target.get(j)))
  const order = []
  for (let i = 0; i < input.count; i++) {
    const source = keep(input.get(i)),
      pt = source.pointAtStart
    const matches = edges
      .map((edge, j) => {
        if (
          !pointMatch(pt, edge.pointAtStart, tolerance) &&
          !pointMatch(pt, edge.pointAtEnd, tolerance)
        )
          return null
        for (const s of [0.2, 0.5, 0.8]) {
          const [lo, hi] = edge.domain,
            xyz = edge.pointAt(lo + (hi - lo) * s)
          if (closestCurveLocation(source, xyz)[2] > tolerance) return null
        }
        return j
      })
      .filter((j) => j !== null)
    if (matches.length > 1) return null
    if (matches.length === 1) {
      const j = matches[0],
        edge = edges[j],
        complete =
          pointMatch(source.pointAtEnd, edge.pointAtStart, tolerance) ||
          pointMatch(source.pointAtEnd, edge.pointAtEnd, tolerance)
      order.push(complete ? j : null)
    }
  }
  return order
}
export function planarCapFillet(source, assigned, part, ctx) {
  const { r, k, o, api, output, body, keep, tolerance } = ctx,
    ids = [...assigned.keys()],
    radii = [...assigned.values()]
  const geometry = feature(source, k, ids, radii, tolerance, keep)
  if (!geometry) return null
  const solids = o.TopAbs_ShapeEnum.TopAbs_SOLID,
    faces = o.TopAbs_ShapeEnum.TopAbs_FACE
  let live = part,
    count = api.explore(live, faces).length
  for (const trace of geometry) {
    const cut = cutter(r, k, trace, radii[0], tolerance * 0.01, keep)
    if (!cut) return null
    const op = keep(new o.BRepAlgoAPI_Cut(live, body(cut, true)))
    op.SetFuzzyValue(tolerance * 0.001)
    op.Build()
    if (!op.IsDone()) return null
    const res = keep(op.Shape()),
      items = api.explore(res, solids)
    if (items.length !== 1 || api.explore(items[0], faces).length !== ++count) return null
    live = items[0]
  }
  const result = output(live),
    g = keep(r.CommonObject.decode(result.args[0]))
  if (!g?.isValid || !g.isSolid) return null
  // Rhino compacts retained edge slots in the source order before appending new
  // and divided edges. A partial survivor cannot safely be used as a whole edge.
  const retained = retainedEdgeOrder(source, g, tolerance, keep)
  return { ...result, goldRetainedEdgeOrder: retained || [] }
}

// For two parallel convex corners crossing a narrow rib, opposing tangent
// planes impose an upper bound on available rolling-ball diameter. This test
// is used only after the fillet operator itself has reported no solution.
export function tooWideForRib(source, assigned, ctx) {
  const { k, keep, tolerance } = ctx,
    items = [...assigned]
  if (items.length !== 2 || items[0][1] !== items[1][1] || !source.isSolid) return false
  const top = keep(k.CommonObject.decode(source.encode())),
    es = keep(top.edges),
    ts = keep(top.trims),
    fs = keep(source.faces())
  const pair = items.map(([i]) => keep(es.get(i)))
  if (pair.some((e) => !e.isLinear(tolerance * 0.05) || e.trimCount !== 2)) return false
  const shared = pair[0].adjacentFaces().filter((f) => pair[1].adjacentFaces().includes(f))
  if (shared.length !== 1) return false
  const radial = [],
    axes = []
  for (const edge of pair) {
    const axis = V.unit(V.sub(xyz(edge.pointAtEnd), xyz(edge.pointAtStart))),
      ns = edge.trimIndices().map((i) => {
        const t = keep(ts.get(i)),
          f = keep(t.face),
          uv = t.pointAt(0.5 * (t.domain.T0 + t.domain.T1)),
          s = keep(fs.get(f.faceIndex))
        return {
          f: f.faceIndex,
          n: V.mul(s.normalAt(uv.X, uv.Y), f.orientationIsReversed ? -1 : 1),
        }
      })
    if (
      ns.some(({ n }) => Math.abs(V.dot(n, axis)) > 1e-6) ||
      Math.abs(V.dot(ns[0].n, ns[1].n)) > 0.2
    )
      return false
    radial.push(ns.find((f) => f.f !== shared[0]).n)
    axes.push(axis)
  }
  if (Math.abs(V.dot(...axes)) < 1 - 1e-7 || V.dot(...radial) > -0.97) return false
  const cross = V.unit(V.sub(...radial)),
    box = keep(source.getBoundingBox()),
    bound = V.dot(cross.map(Math.abs), V.sub(box.max, box.min))
  return (
    bound + 4 * tolerance < 2 * items[0][1] &&
    Math.abs(V.dot(V.sub(xyz(pair[0].pointAtStart), xyz(pair[1].pointAtStart)), cross)) <
      items[0][1] * 0.7
  )
}

// When only one nearly straight segment of a polygonal lip is rounded, the
// tangent line on its cap can meet both side extensions well beyond the trims.
// Rhino may then return a valid *open*, self-overlapping set of faces. A closed
// OCCT corner is geometrically different and must not be supplied as that item.
export function ambiguousLipExtension(source, assigned, ctx) {
  if (assigned.size !== 1 || !source.isSolid) return false
  const [[id, radius]] = [...assigned],
    { k, keep, tolerance } = ctx,
    top = keep(k.CommonObject.decode(source.encode())),
    edges = keep(top.edges),
    trims = keep(top.trims),
    surfaces = keep(source.faces()),
    edge = keep(edges.get(id))
  if (edge.trimCount !== 2 || !edge.isLinear(tolerance * 0.05)) return false
  const ends = [xyz(edge.pointAtStart), xyz(edge.pointAtEnd)],
    axis = V.unit(V.sub(ends[1], ends[0]))
  const supports = edge.trimIndices().map((i) => {
    const tr = keep(trims.get(i)),
      f = keep(tr.face),
      s = keep(surfaces.get(f.faceIndex)),
      uv = tr.pointAt((tr.domain.T0 + tr.domain.T1) / 2)
    return { face: f, n: V.mul(s.normalAt(uv.X, uv.Y), f.orientationIsReversed ? -1 : 1) }
  })
  if (Math.abs(V.dot(supports[0].n, supports[1].n)) > 1e-5) return false
  for (const [j, roof] of supports.entries()) {
    const ids = roof.face.adjacentEdges()
    if (ids.length < 6) continue
    const n = supports[1 - j].n,
      offset = V.sub(ends[0], V.mul(n, radius)),
      neighbours = ids.filter((i) => i !== id).map((i) => keep(edges.get(i)))
    const outside = ends.every((p) => {
      const touch = neighbours.filter(
        (e) =>
          V.dist(xyz(e.pointAtStart), p) < tolerance * 0.1 ||
          V.dist(xyz(e.pointAtEnd), p) < tolerance * 0.1,
      )
      if (touch.length !== 1 || !touch[0].isLinear(tolerance * 0.05)) return false
      const e = touch[0],
        other =
          V.dist(xyz(e.pointAtStart), p) < tolerance * 0.1
            ? xyz(e.pointAtEnd)
            : xyz(e.pointAtStart),
        length = V.dist(p, other),
        u = V.unit(V.sub(other, p)),
        alignment = Math.abs(V.dot(u, axis))
      if (Math.abs(V.dot(u, roof.n)) > 1e-4 || alignment < 0.97 || alignment > 0.9998) return false
      const t = V.dot(V.cross(V.sub(offset, p), axis), roof.n) / V.dot(V.cross(u, axis), roof.n)
      return t < -length - tolerance || t > 2 * length + tolerance
    })
    if (outside) return true
  }
  return false
}
