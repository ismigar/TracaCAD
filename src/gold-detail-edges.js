import { V } from './math.js'

export function goldEdgeSettings(attributes, own) {
  const mods = own(attributes.meshModifiers()),
    s = own(mods.edgeSoftening())
  return s
    ? {
        on: s.on,
        radius: s.softening,
        chamfer: s.chamfer,
        faceted: s.faceted,
        threshold: s.edgeAngleThreshold,
        force: s.forceSoftening,
      }
    : null
}
export function setGoldEdges(model, ids, opts) {
  model.editable(ids)
  if (
    !Number.isFinite(opts.radius) ||
    opts.radius <= 0 ||
    !Number.isFinite(opts.threshold) ||
    opts.threshold < 0 ||
    opts.threshold > 180
  )
    throw Error('Revisa el radi i el llindar angular de les vores.')
  return model.change(() => {
    for (const id of ids)
      model.withObject(id, (g, a, t) => {
        if (
          ![model.r.Mesh, model.r.Brep, model.r.Surface, model.r.Extrusion].some((C) => C && g instanceof C)
        )
          throw Error('El modificador de vores admet superfícies, polisuperfícies i malles.')
        const mods = t(a.meshModifiers()),
          s = t(mods.edgeSoftening() || mods.createEdgeSoftening())
        if (!s) throw Error('No s’ha pogut crear el modificador de vores 3DM.')
        s.on = !!opts.on
        s.softening = opts.radius
        s.chamfer = !!opts.chamfer
        s.faceted = !!opts.faceted
        s.edgeAngleThreshold = opts.threshold
        s.forceSoftening = !!opts.force
      })
    return ids
  })
}
function meshBoxFrame(g, t) {
  if (!g.isValid || !g.isClosed) return null
  const vertices = t(g.vertices()),
    faces = t(g.faces()),
    points = vertices.toPoint3dArray()
  if (points.length < 8 || faces.count < 6) return null
  const axes = [],
    slabs = [],
    areaNormal = (a, b, c) => V.cross(V.sub(b, a), V.sub(c, a))
  let totalArea = 0
  for (let i = 0; i < faces.count; i++) {
    const [ia, ib, ic, id] = faces.get(i),
      a = points[ia],
      b = points[ib],
      c = points[ic],
      d = points[id]
    const raw = areaNormal(a, b, c),
      magnitude = Math.hypot(...raw)
    if (!magnitude) return null
    totalArea += magnitude / 2
    const n = V.mul(raw, 1 / magnitude)
    if (id !== ic) {
      const m = areaNormal(a, c, d),
        l = Math.hypot(...m)
      if (!l || V.dot(m, n) < l * (1 - 1e-7)) return null
      totalArea += l / 2
    }
    let k = axes.findIndex((v) => Math.abs(V.dot(n, v)) > 1 - 1e-7)
    if (k < 0) {
      if (axes.length === 3 || axes.some((v) => Math.abs(V.dot(n, v)) > 1e-7)) return null
      k = axes.length
      axes.push(n)
    }
    slabs.push([k, a])
  }
  if (axes.length !== 3) return null
  if (V.dot(V.cross(axes[0], axes[1]), axes[2]) < 0) axes[2] = V.mul(axes[2], -1)
  const base = points[0],
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const p of points)
    for (let i = 0; i < 3; i++) {
      const d = V.dot(V.sub(p, base), axes[i])
      lo[i] = Math.min(lo[i], d)
      hi[i] = Math.max(hi[i], d)
    }
  const size = hi.map((v, i) => v - lo[i]),
    eps = Math.max(...size) * 1e-7
  if (size.some((x) => x < eps)) return null
  for (const [k, a] of slabs) {
    const v = V.dot(V.sub(a, base), axes[k])
    if (Math.min(Math.abs(v - lo[k]), Math.abs(v - hi[k])) > eps) return null
  }
  const expected = 2 * (size[0] * size[1] + size[1] * size[2] + size[0] * size[2])
  if (Math.abs(expected - totalArea) > expected * 1e-6) return null
  const origin = axes.reduce((p, n, k) => V.add(p, V.mul(n, lo[k])), base)
  return { origin, axes, size }
}
function boxFrame(model, g, t) {
  if (g instanceof model.r.Mesh) return meshBoxFrame(g, t)
  if (g instanceof model.r.Extrusion) g = t(g.toBrep(true))
  if (!(g instanceof model.r.Brep) || !g.isSolid) return null
  const faces = t(g.faces()),
    verts = t(g.vertices()),
    edges = t(g.edges())
  if (faces.count !== 6 || verts.count !== 8 || edges.count !== 12) return null
  for (let i = 0; i < 6; i++) if (!t(faces.get(i)).isPlanar(1e-8)) return null
  const points = Array.from({ length: 8 }, (_, i) => t(verts.get(i)).location),
    origin = points[0],
    next = []
  const epsilon = Math.max(1e-9, Math.max(...points.map((p) => V.dist(origin, p))) * 1e-8)
  for (let i = 0; i < 12; i++) {
    const e = t(edges.get(i))
    if (!e.isLinear(epsilon)) return null
    if (V.dist(e.pointAtStart, origin) < epsilon) next.push(V.sub(e.pointAtEnd, origin))
    else if (V.dist(e.pointAtEnd, origin) < epsilon) next.push(V.sub(e.pointAtStart, origin))
  }
  if (next.length !== 3) return null
  const size = next.map((v) => Math.hypot(...v)),
    axes = next.map(V.unit)
  if (
    size.some((v) => v < epsilon) ||
    axes.some((v, i) => axes.some((w, j) => i < j && Math.abs(V.dot(v, w)) > 1e-7))
  )
    return null
  if (V.dot(V.cross(axes[0], axes[1]), axes[2]) < 0) {
    ;[axes[0], axes[1]] = [axes[1], axes[0]]
    ;[size[0], size[1]] = [size[1], size[0]]
  }
  for (let bits = 0; bits < 8; bits++) {
    let p = origin
    for (let k = 0; k < 3; k++) if (bits & (1 << k)) p = V.add(p, V.mul(axes[k], size[k]))
    if (!points.some((v) => V.dist(v, p) < epsilon)) return null
  }
  return { origin, axes, size }
}
// Spherical or bevel offset of a box with an inset rectangular core. A shared vertex is used at each patch seam.
export function goldEdgeDisplay(model, g, a, t) {
  const s = goldEdgeSettings(a, t)
  if (!s?.on || !(s.radius > 0) || s.threshold >= 90) return null
  const frame = boxFrame(model, g, t)
  if (!frame) return null
  const { origin, axes, size } = frame,
    maxRadius = Math.min(...size) / 2
  if (s.radius >= maxRadius && !s.force) return null
  const radius = Math.min(s.radius, maxRadius * (1 - 1e-6)),
    segments = s.chamfer ? 1 : 5
  const stations = size.map((len) => {
    const a = Array.from({ length: segments + 1 }, (_, i) => (radius * i) / segments)
    return [
      ...a,
      ...a
        .slice()
        .reverse()
        .map((x) => len - x),
    ]
  })
  const samples = [],
    indices = [],
    byGrid = new Map()
  function vertex(grid) {
    const k = grid.join(',')
    if (byGrid.has(k)) return byGrid.get(k)
    const p = grid.map((v, i) => stations[i][v]),
      q = p.map((v, i) => Math.max(radius, Math.min(size[i] - radius, v))),
      d = V.sub(p, q)
    const n = s.chamfer ? d.reduce((s, x) => s + Math.abs(x), 0) : Math.hypot(...d)
    const local = V.add(q, V.mul(d, radius / n))
    const xyz = axes.reduce((p, u, i) => V.add(p, V.mul(u, local[i])), origin)
    const id = samples.push(xyz) - 1
    byGrid.set(k, id)
    return id
  }
  for (let axis = 0; axis < 3; axis++)
    for (const side of [0, 1]) {
      const i = (axis + 1) % 3,
        j = (axis + 2) % 3,
        k = side ? stations[axis].length - 1 : 0
      const at = (u, v) => {
        const g = [0, 0, 0]
        g[axis] = k
        g[i] = u
        g[j] = v
        return vertex(g)
      }
      for (let u = 0; u < stations[i].length - 1; u++)
        for (let v = 0; v < stations[j].length - 1; v++) {
          const a = at(u, v),
            b = at(u + 1, v),
            c = at(u + 1, v + 1),
            d = at(u, v + 1)
          if (side) indices.push(a, b, c, a, c, d)
          else indices.push(a, c, b, a, d, c)
        }
    }
  if (s.faceted || s.chamfer)
    return {
      position: Float32Array.from(indices.flatMap((i) => samples[i])),
      index: Uint32Array.from(indices, (_, i) => i),
    }
  return { position: Float32Array.from(samples.flat()), index: Uint32Array.from(indices) }
}
