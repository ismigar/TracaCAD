import { V } from './math.js'
import { writeTopology } from './cad-brep-topology.js'
import { Model, owned, nativePlane } from './model.js'
import { withCurve, curveBreakpoints } from './graph-curves.js'
import { world, shape, point, xyz } from './graph-gh2-geometry.js'
import { geometryKernel9, gh2Manifold } from './gh2-kernel17.js'

const tau = Math.PI * 2,
  dot = (a, b) => a[0] * b[0] + a[1] * b[1],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
  cross = (a, b) => a[0] * b[1] - a[1] * b[0],
  mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
const tolerance = (p) => p?.model?.settings?.modelAbsoluteTolerance ?? 0.001
const local = (pl, v) => {
  const d = V.sub(v, pl.origin)
  return [V.dot(d, pl.x), V.dot(d, pl.y)]
}
const worldAt = (pl, v) => V.add(pl.origin, V.add(V.mul(pl.x, v[0]), V.mul(pl.y, v[1])))
const put = (c, r, t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]
const ang = (v) => Math.atan2(v[1], v[0]),
  mod = (a) => ((a % tau) + tau) % tau
const pos = (s, u) => (s.c ? put(s.c, s.r, s.a + s.s * u) : mix(s.p, s.q, u))
const tangent = (s, u) =>
  s.c ? [-Math.sin(s.a + s.s * u) * s.s, Math.cos(s.a + s.s * u) * s.s] : sub(s.q, s.p)
const reversed = (e) => (e.c ? { ...e, a: e.a + e.s, s: -e.s } : { ...e, p: e.q, q: e.p })
const trimmed = (s, u, v) =>
  s.c ? { ...s, a: s.a + s.s * u, s: s.s * (v - u) } : { ...s, p: pos(s, u), q: pos(s, v) }
const line = (p, q, source) => ({ p, q, source })
function sample(segments, tol) {
  const pts = []
  for (const seg of segments) {
    const count = seg.c
      ? Math.max(
          1,
          Math.ceil(Math.abs(seg.s) / Math.max(0.003, 2 * Math.acos(Math.max(-1, 1 - tol / seg.r)))),
        )
      : 1
    for (let i = 0; i < count; i++) pts.push(pos(seg, i / count))
  }
  return pts
}
function polygonSegments(pts, source) {
  return pts.map((p, i) => line(p, pts[(i + 1) % pts.length], source))
}
function segments(g, pl, tol, source, p) {
  if (g?.gh2Region) {
    if (g.gh2Region.loops.length !== 1) throw Error('Una frontera d’entrada té múltiples bucles.')
    const prev = g.gh2Region.plane,
      pts = sample(g.gh2Region.loops[0], tol / 8).map((v) => local(pl, worldAt(prev, v)))
    return polygonSegments(pts, source)
  }
  if (g?.op === 'Line') return [line(local(pl, g.args[0]), local(pl, g.args[1]), source)]
  if (g?.op === 'Polyline')
    return g.args[0].slice(1).map((v, i) => line(local(pl, g.args[0][i]), local(pl, v), source))
  if (g?.op === 'Circle' && Math.abs(V.dot(g.plane.n, pl.n)) > 1 - 1e-9) {
    const c = local(pl, g.args[0]),
      r = g.args[1],
      a = ang([V.dot(g.plane.x, pl.x), V.dot(g.plane.x, pl.y)]),
      s = Math.sign(V.dot(pl.n, g.plane.n)) * tau
    return Array.from({ length: 4 }, (_, i) => ({ c, r, a: a + (s * i) / 4, s: s / 4, source }))
  }
  return withCurve(g, p, (c) =>
    owned((keep) => {
      const a = keep(c.tryGetArc(tol * 0.1))
      if (a?.isValid) {
        const center = local(pl, a.center),
          from = local(pl, a.startPoint),
          mid = local(pl, a.midPoint),
          end = local(pl, a.endPoint),
          r = Math.hypot(...sub(from, center)),
          t = ang(sub(from, center)),
          h = ang(sub(mid, center)),
          b = ang(sub(end, center))
        if ([mid, end].every((v) => Math.abs(Math.hypot(...sub(v, center)) - r) < tol / 10)) {
          const span = mod(b - t),
            s = mod(h - t) <= span + 1e-11 ? span : span - tau
          if (Math.abs(s) > 1e-10) return [{ c: center, r, a: t, s, source }]
        }
      }
      const result = [],
        ts = curveBreakpoints(c),
        proj = (t) => local(pl, c.pointAt(t))
      function subdivide(lo, hi, A, B, depth) {
        const err = Math.max(
          ...[0.25, 0.5, 0.75].map((u) => Math.hypot(...sub(proj(lo + u * (hi - lo)), mix(A, B, u)))),
        )
        if (err <= tol * 0.15) {
          result.push(line(A, B, source))
          return
        }
        if (depth === 17 || result.length > 5000)
          throw Error('El contorn excedeix la tolerància de subdivisió.')
        const h = (hi + lo) / 2,
          M = proj(h)
        subdivide(lo, h, A, M, depth + 1)
        subdivide(h, hi, M, B, depth + 1)
      }
      for (let j = 1; j < ts.length; j++) subdivide(ts[j - 1], ts[j], proj(ts[j - 1]), proj(ts[j]), 0)
      return result
    }),
  )
}
function parameter(s, p, e) {
  if (s.c) {
    const d = sub(p, s.c),
      angle = ang(d),
      u = mod((angle - s.a) * Math.sign(s.s)) / Math.abs(s.s)
    if (Math.abs(Math.hypot(...d) - s.r) > e) return null
    if (Math.hypot(...sub(p, pos(s, 0))) < e) return 0
    if (Math.hypot(...sub(p, pos(s, 1))) < e) return 1
    return u <= 1 + 1e-9 ? Math.min(1, u) : null
  }
  const d = sub(s.q, s.p),
    den = dot(d, d)
  if (!den) return null
  const t = dot(sub(p, s.p), d) / den,
    ct = Math.max(0, Math.min(1, t))
  return Math.hypot(...sub(p, pos(s, ct))) <= e ? ct : null
}
function crossings(a, b, tol) {
  if (a.c && !b.c) return crossings(b, a, tol)
  if (!a.c && !b.c) {
    const x = sub(a.q, a.p),
      y = sub(b.q, b.p),
      v = sub(b.p, a.p),
      det = cross(x, y)
    if (Math.abs(det) < 1e-12 * Math.max(1, Math.hypot(...x) * Math.hypot(...y))) return [a.p, a.q, b.p, b.q]
    const t = cross(v, y) / det
    return [pos(a, t)]
  }
  if (!a.c) {
    const v = sub(a.q, a.p),
      d = sub(a.p, b.c),
      h = dot(v, v),
      t = -dot(v, d) / h,
      sq = t * t - (dot(d, d) - b.r * b.r) / h
    if (sq < (-tol * tol) / h) return []
    const root = Math.sqrt(Math.max(0, sq))
    return [pos(a, t - root), pos(a, t + root)]
  }
  const d = sub(b.c, a.c),
    h = Math.hypot(...d)
  if (h < tol * 0.01) return [pos(a, 0), pos(a, 1), pos(b, 0), pos(b, 1)]
  const x = (a.r * a.r - b.r * b.r + h * h) / (2 * h),
    disc = a.r * a.r - x * x
  if (disc < -tol * tol) return []
  const len = Math.sqrt(Math.max(0, disc)),
    u = [d[0] / h, d[1] / h],
    c = [a.c[0] + x * u[0], a.c[1] + x * u[1]]
  return [
    [c[0] - len * u[1], c[1] + len * u[0]],
    [c[0] + len * u[1], c[1] - len * u[0]],
  ]
}
const area = (loop) =>
  loop.reduce(
    (total, s) => total + (cross(pos(s, 0), pos(s, 1)) + (s.c ? s.r * s.r * (s.s - Math.sin(s.s)) : 0)) / 2,
    0,
  )
const inPoly = (p, ps) => {
  let inside = false
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i],
      b = ps[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside
  }
  return inside
}
function arrange(paths, tol) {
  const e = Math.max(1e-9, tol * 0.01),
    cuts = paths.map(() => [0, 1])
  if (paths.length > 3500) throw Error('La partició té massa segments per a la intersecció planar.')
  for (let i = 0; i < paths.length; i++)
    for (let j = 0; j < i; j++) {
      const a = paths[i],
        b = paths[j]
      for (const p of crossings(a, b, e)) {
        const ta = parameter(a, p, e),
          tb = parameter(b, p, e)
        if (ta != null && tb != null) {
          cuts[i].push(ta)
          cuts[j].push(tb)
        }
      }
    }
  const pts = [],
    buckets = new Map(),
    out = [],
    adj = [],
    added = new Map(),
    key = (x, y) => x + ',' + y
  function vertex(p) {
    const x = Math.floor(p[0] / e),
      y = Math.floor(p[1] / e)
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        for (const id of buckets.get(key(i, j)) ?? []) if (Math.hypot(...sub(p, pts[id])) <= e) return id
    const id = pts.length
    pts.push(p)
    adj.push([])
    let ids = buckets.get(key(x, y))
    if (!ids) buckets.set(key(x, y), (ids = []))
    ids.push(id)
    return id
  }
  for (const [i, path] of paths.entries()) {
    const ts = [...new Set(cuts[i])].sort((a, b) => a - b)
    for (let j = 1; j < ts.length; j++) {
      const s = trimmed(path, ts[j - 1], ts[j]),
        a = vertex(pos(s, 0)),
        b = vertex(pos(s, 1))
      if (a === b) continue
      const mid = pos(s, 0.5),
        k = [Math.min(a, b), Math.max(a, b), Math.round(mid[0] / e), Math.round(mid[1] / e)].join(',')
      if (added.has(k)) {
        const edge = added.get(k)
        out[edge].sources.add(path.source)
        continue
      }
      const edge = out.length,
        sources = new Set([path.source])
      added.set(k, edge)
      out.push({ a, b, curve: s, sources }, { a: b, b: a, curve: reversed(s), sources })
      adj[a].push(edge)
      adj[b].push(edge + 1)
    }
  }
  for (const list of adj) list.sort((a, b) => ang(tangent(out[a].curve, 0)) - ang(tangent(out[b].curve, 0)))
  function walk(start, keep) {
    const chain = []
    let e = start
    do {
      if (chain.length > out.length) throw Error('El recorregut de les cel·les no tanca.')
      chain.push(e)
      const list = adj[out[e].b],
        twin = e ^ 1,
        i = list.indexOf(twin)
      let next
      for (let d = 1; d <= list.length; d++) {
        const v = list[(i + list.length - d) % list.length]
        if (!keep || keep.has(v)) {
          next = v
          break
        }
      }
      if (next === undefined) throw Error('Contorn obert en una regió planar.')
      e = next
    } while (e !== start)
    return chain
  }
  const seen = new Set(),
    cycles = []
  for (let i = 0; i < out.length; i++)
    if (!seen.has(i)) {
      const edges = walk(i)
      for (const h of edges) seen.add(h)
      const loop = edges.map((h) => out[h].curve),
        A = area(loop)
      if (Math.abs(A) <= e * e) continue
      cycles.push({ edges, loop, area: A, polygon: sample(loop, tol * 0.1) })
    }
  const faces = cycles.filter((c) => c.area > 0).map((c) => ({ outer: c, holes: [], selected: [] }))
  for (const neg of cycles.filter((c) => c.area < 0)) {
    const sampleEdge = neg.loop[0],
      mid = pos(sampleEdge, 0.5),
      t = tangent(sampleEdge, 0.5),
      m = Math.hypot(...t),
      left = [mid[0] - (t[1] * tol * 0.33) / m, mid[1] + (t[0] * tol * 0.33) / m]
    const owner = faces
      .filter((f) => f.outer.area > Math.abs(neg.area) + e * e && inPoly(left, f.outer.polygon))
      .sort((a, b) => a.outer.area - b.outer.area)[0]
    if (owner) owner.holes.push(neg)
  }
  return { faces, out, walk }
}
function cells(paths, points, combine, tol, inside) {
  const { faces, out, walk } = arrange(paths, tol)
  for (const [i, p] of points.entries()) {
    const f = faces.find((f) => inPoly(p, f.outer.polygon) && !f.holes.some((h) => inPoly(p, h.polygon)))
    if (f) f.selected.push(i)
  }
  const active = faces.filter((f) => {
    if (inside) {
      const s = f.outer.loop[0],
        a = pos(s, 0.5),
        d = tangent(s, 0.5),
        n = Math.hypot(...d)
      return inside([a[0] - (d[1] * tol * 0.3) / n, a[1] + (d[0] * tol * 0.3) / n])
    }
    return !points.length || f.selected.length
  })
  const regions = active.map((f) => ({
    loops: [f.outer, ...f.holes].map((c) => c.loop),
    indices: [f.outer, ...f.holes].flatMap((c) => c.edges.flatMap((h) => [...out[h].sources])),
    points: f.selected,
  }))
  if (!combine || regions.length < 2) return regions
  const assigned = new Map(),
    neighbours = active.map(() => new Set())
  for (const [i, f] of active.entries())
    for (const c of [f.outer, ...f.holes])
      for (const e of c.edges) {
        assigned.set(e, i)
        const j = assigned.get(e ^ 1)
        if (j !== undefined && i !== j) {
          neighbours[i].add(j)
          neighbours[j].add(i)
        }
      }
  const done = new Set(),
    result = []
  for (let i = 0; i < active.length; i++)
    if (!done.has(i)) {
      const group = new Set([i])
      for (const j of group) {
        done.add(j)
        for (const k of neighbours[j]) group.add(k)
      }
      const boundary = new Set()
      for (const j of group)
        for (const c of [active[j].outer, ...active[j].holes])
          for (const e of c.edges) if (!group.has(assigned.get(e ^ 1))) boundary.add(e)
      const visited = new Set(),
        loops = [],
        indices = []
      for (const e of boundary)
        if (!visited.has(e)) {
          const edges = walk(e, boundary)
          for (const h of edges) {
            visited.add(h)
            indices.push(...out[h].sources)
          }
          loops.push(edges.map((h) => out[h].curve))
        }
      loops.sort((a, b) => area(b) - area(a))
      result.push({
        loops,
        indices,
        points: [...group].flatMap((j) => active[j].selected).sort((a, b) => a - b),
      })
    }
  return result
}
function makeCurve(loop, pl, r, keep) {
  const c = keep(new r.PolyCurve())
  for (const s of loop) {
    const a = worldAt(pl, pos(s, 0)),
      b = worldAt(pl, pos(s, 1))
    const ok = s.c
      ? c.appendArc(keep(r.Arc.createFromPoints(a, worldAt(pl, pos(s, 0.5)), b)))
      : c.appendCurve(keep(new r.LineCurve(a, b)))
    if (!ok) throw Error('No s’han pogut unir els segments del contorn.')
  }
  if (!c.isValid || !c.isClosed) throw Error('El contorn de la regió és invàlid.')
  return c
}
export function makeRegion(loops, pl, p) {
  if (!loops.length) return null
  const r = p.kernel ?? p.model.r
  return owned((keep) => {
    const c = makeCurve(loops[0], pl, r, keep),
      b = keep(r.Brep.createTrimmedPlane(nativePlane(pl, pl.origin), c))
    if (!b?.isValid) throw Error('El pla retallat no és vàlid.')
    let result = b.encode()
    if (loops.length > 1) {
      const k = geometryKernel9(),
        lift = (c) => keep(k.CommonObject.decode(c.encode()))
      const samples = loops.flatMap((l) => sample(l, tolerance(p))),
        dom = [0, 1].map((i) =>
          samples.reduce(([lo, hi], v) => [Math.min(lo, v[i]), Math.max(hi, v[i])], [Infinity, -Infinity]),
        )
      const surface = keep(r.NurbsSurface.create(3, false, 2, 2, 2, 2)),
        cp = keep(surface.points()),
        ku = keep(surface.knotsU()),
        kv = keep(surface.knotsV())
      for (let i = 0; i < 2; i++) {
        ku.set(i, dom[0][i])
        kv.set(i, dom[1][i])
        for (let j = 0; j < 2; j++) cp.set(i, j, [...worldAt(pl, [dom[0][i], dom[1][j]]), 1])
      }
      const face = {
        s: lift(surface),
        rev: false,
        loops: loops.map((loop, index) => {
          const verts = loop.map((s) => ({ p: worldAt(pl, pos(s, 0)) }))
          return {
            type: index ? k.BrepLoopType.Inner : k.BrepLoopType.Outer,
            trims: loop.map((s, i) => {
              function curve(x, curve2d) {
                const [a, b, c] = [0, 0.5, 1].map((v) => x(pos(s, v)))
                const native = s.c
                  ? keep(keep(r.Arc.createFromPoints(a, b, c)).toNurbsCurve())
                  : keep(new r.LineCurve(a, c))
                if (curve2d) native.changeDimension(2)
                return lift(native)
              }
              return {
                e: { a: verts[i], b: verts[(i + 1) % verts.length], c: curve((v) => worldAt(pl, v), false) },
                c: curve((v) => [...v, 0], true),
                rev: false,
              }
            }),
          }
        }),
      }
      const model = new Model(r)
      model.subdKernel = k
      try {
        result = writeTopology(model, [face], keep, tolerance(p)).encode()
      } finally {
        model.dispose()
      }
    }
    return { ...shape('Native', [result], pl), gh2Region: { plane: pl, loops } }
  })
}
export function boundaryCurve(g, p) {
  const reg = g?.gh2Region
  if (!reg || reg.loops.length !== 1)
    throw Error('Cal una regió amb una sola frontera per obtenir-ne una corba.')
  return owned((keep) =>
    shape('Native', [makeCurve(reg.loops[0], reg.plane, p.kernel ?? p.model.r, keep).encode()], reg.plane),
  )
}
export function planarBooleans([curves, points, combine], p) {
  const tol = tolerance(p),
    pl = world,
    parts = curves.flatMap((g, i) => segments(g, pl, tol, i, p)),
    ps = points.map((v) => local(pl, xyz(v))),
    found = cells(parts, ps, combine, tol)
  if (ps.length) found.sort((a, b) => a.points[0] - b.points[0])
  function common(values) {
    const result = Object.create(null),
      incompatible = new Set()
    for (const v of values)
      for (const [key, value] of Object.entries(v?.gh2Meta ?? {})) {
        if (incompatible.has(key)) continue
        if (Object.hasOwn(result, key) && JSON.stringify(result[key]) !== JSON.stringify(value)) {
          delete result[key]
          incompatible.add(key)
        } else result[key] = value
      }
    return result
  }
  const shapes = found.map((f) => {
    const g = makeRegion(f.loops, pl, p),
      meta = {
        ...common([...new Set(f.indices)].map((i) => curves[i])),
        ...common(f.points.map((i) => points[i])),
      }
    return Object.keys(meta).length ? { ...g, gh2Meta: meta } : g
  })
  return [
    shapes,
    found.map((f) => [...new Set(f.indices)].sort((a, b) => a - b).join(' ')),
    found.map((f) => f.points.join(' ')),
  ]
}
function regionFrom([outer, holes, base], p) {
  const pl = base ?? world,
    tol = tolerance(p)
  if (!outer.length) return [null]

  const loops = [...outer, ...holes].map((c, i) => {
    const segs = segments(c, pl, tol, i, p)
    if (!segs.length || Math.hypot(...sub(pos(segs[0], 0), pos(segs.at(-1), 1))) > tol)
      throw Error('Les fronteres de la regió han de ser tancades.')
    return area(segs) > 0 === i < outer.length ? segs : segs.reverse().map(reversed)
  })
  if (outer.length === 1) return [makeRegion(loops, pl, p)]
  const polygons = loops.map((l) => sample(l, tol / 8)),
    inside = (v) =>
      polygons.slice(0, outer.length).some((poly) => inPoly(v, poly)) &&
      !polygons.slice(outer.length).some((poly) => inPoly(v, poly))
  return [
    combinePlanar(
      cells(loops.flat(), [], true, tol, inside).map((f) => f.loops),
      pl,
      p,
    ),
  ]
}
function combinePlanar(groups, pl, p) {
  if (!groups.length) return null
  const parts = groups.map((g) => makeRegion(g, pl, p))
  if (parts.length === 1) return parts[0]
  const r = geometryKernel9()
  return owned((keep) => {
    const parent = keep(r.CommonObject.decode(parts[0].args[0]))
    for (const part of parts.slice(1)) parent.append(keep(r.CommonObject.decode(part.args[0])))
    if (!parent.isValid) throw Error('Els components de la regió no són vàlids.')
    return { ...shape('Native', [parent.encode()], pl), gh2Region: { plane: pl, loops: groups.flat() } }
  })
}
function surfaceSplit([surface, cutters], p) {
  const pl = surface?.gh2Region?.plane ?? surface?.plane ?? world,
    tol = tolerance(p),
    boundary = segments(surface, pl, tol, 0, p)
  if (Math.hypot(...sub(pos(boundary[0], 0), pos(boundary.at(-1), 1))) > tol)
    throw Error('El suport del tall ha de ser una regió plana tancada.')
  const bound = sample(boundary, tol / 8),
    parts = boundary.concat(cutters.flatMap((g, i) => segments(g, pl, tol, i + 1, p)))
  const { faces } = arrange(parts, tol),
    result = []
  for (const f of faces) {
    const a = f.outer.loop[0],
      m = pos(a, 0.5),
      t = tangent(a, 0.5),
      n = Math.hypot(...t),
      v = [m[0] - (t[1] * tol * 0.6) / n, m[1] + (t[0] * tol * 0.6) / n]
    if (inPoly(v, bound)) result.push(makeRegion([f.outer.loop, ...f.holes.map((h) => h.loop)], pl, p))
  }
  return [result]
}
function rolling([g, radius, seed], p) {
  if (!Number.isFinite(radius)) throw Error('El disc necessita un radi finit.')
  if (Math.abs(radius) <= tolerance(p)) return [g]
  const reg = g?.gh2Region ?? regionFrom([[g], [], g?.plane ?? world], p)[0]?.gh2Region
  if (!reg) return [null]
  const tol = tolerance(p),
    mm = gh2Manifold(),
    r = Math.abs(radius),
    resolution = Math.max(
      16,
      Math.min(2048, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - (tol * 0.12) / r)))),
    )
  return owned((keep) => {
    const cs = keep(
      new mm.CrossSection(
        reg.loops.map((l) => sample(l, tol * 0.15)),
        'NonZero',
      ),
    )
    const inward = keep(cs.offset(-radius, 'Round', 2, resolution)),
      out = keep(inward.offset(radius, 'Round', 2, resolution)),
      pieces = out.decompose().map(keep)
    const relevant = seed
      ? pieces.filter(
          (s) =>
            s
              .toPolygons()
              .reduce(
                (sum, ps) =>
                  sum +
                  (inPoly(local(reg.plane, xyz(seed)), ps) ? Math.sign(area(polygonSegments(ps, 0))) : 0),
                0,
              ) > 0,
        )
      : pieces
    if (!relevant.length) return [null]
    const groups = relevant.map((cs) =>
      cs
        .toPolygons()
        .map((c) => polygonSegments(c, 0))
        .sort((a, b) => area(b) - area(a)),
    )
    return [combinePlanar(groups, reg.plane, p)]
  })
}
export const region17Ops = {
  gh2CurveBoolean: planarBooleans,
  gh2RegionRollingDisc: rolling,
  gh2SurfaceSplit: surfaceSplit,
  gh2RegionFromCurves: regionFrom,
}

export function offsetRegionBoundary(g, d, style, cap, p) {
  if (cap !== 0 || ![0, 1, 2, 3, 4].includes(style))
    throw Error('El contorn tancat requereix un estil de cantonada admès i cap tapa.')
  const reg = g.gh2Region,
    tol = tolerance(p),
    r = p.kernel ?? p.model.r,
    m = gh2Manifold()
  return owned((keep) => {
    const cs = keep(
        new m.CrossSection(
          reg.loops.map((l) => sample(l, tol * 0.15)),
          'NonZero',
        ),
      ),
      steps = Math.max(
        24,
        Math.min(
          2048,
          Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - (tol * 0.12) / Math.max(tol, Math.abs(d))))),
        ),
      )
    const offset = keep(cs.offset(d, [0, 1].includes(style) ? 'Miter' : 'Round', 4, steps))
    return [
      offset
        .toPolygons()
        .map((poly) => shape('Polyline', [[...poly, poly[0]].map((v) => worldAt(reg.plane, v))], reg.plane)),
    ]
  })
}

export {
  arrange as planarArrangement,
  pos as planarPosition,
  area as signedPlanarArea,
  sample as samplePlanarLoop,
}
