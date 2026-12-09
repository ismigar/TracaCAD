import { V } from './math.js'
import { Model, owned } from './model.js'
import { writeTopology } from './cad-brep-topology.js'
import { geometryKernel9 } from './gh2-kernel17.js'
import { planarArrangement, planarPosition, signedPlanarArea } from './gh2-regions17.js'
import { world, shape, unit } from './graph-gh2-geometry.js'

const twopi = 2 * Math.PI
function sphere(g) {
  if (!['Sphere', 'Circle'].includes(g?.op) || !(g.args[1] > 0))
    throw Error('La retallada esfèrica necessita esferes analítiques.')
  return { center: g.args[0], r: g.args[1] }
}
function frame(sphere, n) {
  const x = unit(V.cross(Math.abs(n[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0], n)),
    y = V.cross(n, x)
  return { ...sphere, x, y, n }
}
const projection = (f, p) => {
  const d = V.mul(V.sub(p, f.center), 1 / f.r),
    denom = 1 + V.dot(f.n, d)
  return [V.dot(f.x, d) / denom, V.dot(f.y, d) / denom]
}
const image = (f, [u, v]) => {
  const q = u * u + v * v
  return V.add(
    f.center,
    V.mul(V.add(V.add(V.mul(f.x, 2 * u), V.mul(f.y, 2 * v)), V.mul(f.n, 1 - q)), f.r / (1 + q)),
  )
}
// Stereographic projection maps every sphere-plane section to a planar line or circle.
// Piecewise degree-two homogeneous control nets represent both untrimmed hemispheres exactly.
function sphereSurface(f, r, keep) {
  const s = keep(r.NurbsSurface.create(3, true, 3, 3, 5, 5)),
    points = keep(s.points()),
    ku = keep(s.knotsU()),
    kv = keep(s.knotsV())
  ;[-1, -1, 0, 0, 1, 1].forEach((k, i) => {
    ku.set(i, k)
    kv.set(i, k)
  })
  const mid = [-1, -0.5, 0, 0.5, 1],
    sq = [1, 0, 0, 0, 1]
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      const q = sq[i] + sq[j],
        w = 1 + q,
        t = V.add(V.add(V.mul(f.x, 2 * mid[i]), V.mul(f.y, 2 * mid[j])), V.mul(f.n, 1 - q))
      points.set(i, j, [...V.add(V.mul(f.center, w), V.mul(t, f.r)), w])
    }
  if (!s.isValid) throw Error('La superfície esfèrica racional és invàlida.')
  return s
}
function circleSegments(c, r, source) {
  return Array.from({ length: 4 }, (_, i) => ({ c, r, a: (i * Math.PI) / 2, s: Math.PI / 2, source }))
}
function projectedCuts(f, caps) {
  const out = circleSegments([0, 0], 1, -1)
  for (const [i, cap] of caps.entries()) {
    const z = V.dot(f.n, cap.axis)
    if (z < 0 && Math.sqrt(Math.max(0, 1 - z * z)) < cap.h - 1e-10) continue
    const x = V.dot(f.x, cap.axis),
      y = V.dot(f.y, cap.axis),
      a = z + cap.h
    if (Math.abs(a) < 1e-10) {
      const d = x * x + y * y,
        mid = [(x * (cap.h - z)) / (2 * d), (y * (cap.h - z)) / (2 * d)],
        t = [-y, x]
      out.push({
        p: [mid[0] - 3 * t[0], mid[1] - 3 * t[1]],
        q: [mid[0] + 3 * t[0], mid[1] + 3 * t[1]],
        source: i,
      })
    } else
      out.push(...circleSegments([x / a, y / a], Math.sqrt(Math.max(0, 1 - cap.h * cap.h)) / Math.abs(a), i))
  }
  return out
}
function arc(r, a, b, c, keep, dimension = 3) {
  let result
  const delta = V.sub(c, a),
    len = Math.hypot(...delta)
  if (len < 1e-12) throw Error('Aresta esfèrica degenerada.')
  if (Math.hypot(...V.cross(V.sub(b, a), delta)) / len < 1e-11 * Math.max(1, len))
    result = keep(new r.LineCurve(a, c))
  else {
    const arc = keep(r.Arc.createFromPoints(a, b, c))
    if (!arc?.isValid) throw Error('No s’ha pogut reconstruir un arc de retallada.')
    result = keep(arc.toNurbsCurve())
  }
  if (dimension === 2 && !result.changeDimension(2)) throw Error('Falla de dimensió de la corba paramètrica.')
  return result
}
function sphericalCSG([input, others], p, split) {
  const A = sphere(input),
    B = others.filter(Boolean).map(sphere),
    tol = p.model?.settings?.modelAbsoluteTolerance ?? 0.001
  if (!B.length) return split ? [[input], []] : [[input]]
  const caps = []
  for (const s of B) {
    const d = V.dist(s.center, A.center)
    if (d >= s.r + A.r - 1e-10) continue
    if (d + A.r <= s.r + 1e-10) return split ? [[], [input]] : [[]]
    if (d + s.r <= A.r + 1e-10) {
      if (split) continue
      throw Error('Una cavitat interna completa requereix una closca independent.')
    }
    const axis = unit(V.sub(s.center, A.center)),
      h = (d * d + A.r * A.r - s.r * s.r) / (2 * A.r * d)
    if (!(h > 0 && h < 1))
      throw Error('Els casquets que superen un hemisferi requereixen una altra partició.')
    caps.push({ axis, h, B: s })
  }
  if (!caps.length) return split ? [[input], []] : [[input]]
  for (let i = 0; i < caps.length; i++)
    for (let j = 0; j < i; j++) {
      const x = caps[i],
        y = caps[j],
        separation = Math.acos(Math.max(-1, Math.min(1, V.dot(x.axis, y.axis))))
      if (separation < Math.acos(x.h) + Math.acos(y.h) + 1e-8)
        throw Error('Dues retallades esfèriques se superposen a la mateixa cara.')
    }
  const r = p.kernel ?? p.model.r,
    k = geometryKernel9(),
    m = new Model(r)
  m.subdKernel = k
  try {
    return owned((keep) => {
      const lift = (g) => keep(k.CommonObject.decode(g.encode())),
        vertices = new Map(),
        edges = new Map(),
        rings = caps.map(() => []),
        faces = []
      let nextId = 0
      const vertex = (p) => {
        const key = p.map((x) => Math.round(x / Math.max(1e-9, A.r * 1e-8))).join(',')
        if (!vertices.has(key)) vertices.set(key, { p, id: nextId++ })
        return vertices.get(key)
      }
      const surface = (f) => lift(sphereSurface(f, r, keep)),
        uvCurve = ([a, b, c]) => lift(arc(r, [...a, 0], [...b, 0], [...c, 0], keep, 2))
      function trim(f, s) {
        const u = [0, 0.5, 1].map((t) => planarPosition(s, t)),
          [a, b, c] = u.map((v) => image(f, v)),
          vx = vertex(a),
          vy = vertex(c),
          key = [s.source, Math.min(vx.id, vy.id), Math.max(vx.id, vy.id)].join('/')
        if (!edges.has(key)) {
          const e = { a: vx, b: vy, c: lift(arc(r, a, b, c, keep)), mid: b }
          edges.set(key, e)
          if (s.source >= 0) rings[s.source].push(e)
        }
        const e = edges.get(key)
        return { e, c: uvCurve(u), rev: e.a !== vx }
      }
      for (const n of [
        [0, 0, 1],
        [0, 0, -1],
      ]) {
        const f = frame(A, n),
          source = projectedCuts(f, caps),
          resolution = Math.min(0.00025, tol / (A.r * 2)),
          sub = planarArrangement(source, resolution),
          surf = surface(f)
        for (const face of sub.faces) {
          // A small left-hand displacement gives an interior point for each bounded cell.
          const s = face.outer.loop[0],
            a = planarPosition(s, 0.5),
            b = planarPosition(s, 0.501),
            t = [b[0] - a[0], b[1] - a[1]],
            d = Math.hypot(...t),
            eps = resolution * 0.55
          const pair = [a[0] - (eps * t[1]) / d, a[1] + (eps * t[0]) / d],
            direction = V.mul(V.sub(image(f, pair), A.center), 1 / A.r)
          if (Math.hypot(...pair) > 1 || caps.some((c) => V.dot(c.axis, direction) > c.h)) continue
          const loops = [face.outer, ...face.holes].map((l, j) => ({
            type: j ? k.BrepLoopType.Inner : k.BrepLoopType.Outer,
            trims: l.loop.map((s) => trim(f, s)),
          }))
          faces.push({ s: surf, rev: false, loops })
        }
      }
      const capFaces = []
      for (const [i, cap] of caps.entries()) {
        const list = rings[i]
        if (list.length < 3) throw Error('La rodanxa esfèrica no té una frontera rodona completa.')
        const f = split ? frame(A, cap.axis) : frame(cap.B, V.mul(cap.axis, -1)),
          left = new Set(list),
          sequence = []
        let vertex = list[0].a
        while (left.size) {
          const e = [...left].find((e) => e.a === vertex || e.b === vertex)
          if (!e) throw Error('Falta un segment al contorn entre les esferes.')
          const forward = e.a === vertex
          sequence.push({
            e,
            rev: !forward,
            uv: [projection(f, vertex.p), projection(f, e.mid), projection(f, (forward ? e.b : e.a).p)],
          })
          vertex = forward ? e.b : e.a
          left.delete(e)
        }
        let area = 0
        for (const {
          uv: [a, b, c],
        } of sequence)
          area += a[0] * b[1] - a[1] * b[0] + b[0] * c[1] - b[1] * c[0]
        if (area < 0) {
          sequence.reverse()
          for (const tr of sequence) {
            tr.uv.reverse()
            tr.rev = !tr.rev
          }
        }
        const trims = sequence.map((t) => ({ e: t.e, rev: t.rev, c: uvCurve(t.uv) }))
        capFaces.push({ s: surface(f), rev: !split, loops: [{ type: k.BrepLoopType.Outer, trims }] })
      }
      function built(fs, solid) {
        const b = writeTopology(m, fs, keep, tol * 0.1)
        if (!b.isValid || (solid && !b.isSolid))
          throw Error('La diferència esfèrica no ha produït una frontera tancada i vàlida.')
        return shape('Native', [b.encode()])
      }
      return split
        ? [[built(faces, false)], capFaces.map((f) => built([f], false))]
        : [[built(faces.concat(capFaces), true)]]
    })
  } finally {
    m.dispose()
  }
}
function circlesOnSphere([count, input]) {
  const s = sphere(input),
    pl = input.plane ?? world
  if (!Number.isSafeInteger(count) || count < 0 || count > 8000)
    throw Error('Nombre de cercles esfèrics fora de rang.')
  const dirs = Array.from({ length: count }, (_, i) => {
    const phi = (twopi * i) / ((1 + Math.sqrt(5)) / 2),
      z = 1 - (2 * (i + 0.5)) / count,
      h = Math.sqrt(Math.max(0, 1 - z * z))
    return V.add(V.add(V.mul(pl.x, h * Math.cos(phi)), V.mul(pl.y, h * Math.sin(phi))), V.mul(pl.n, z))
  })
  return [
    dirs.map((v, i) => {
      let radius = 1
      for (let j = 0; j < dirs.length; j++) if (j !== i) radius = Math.min(radius, V.dist(v, dirs[j]) / 2)
      const center = V.add(s.center, V.mul(v, s.r * Math.sqrt(Math.max(0, 1 - radius * radius)))),
        from = pl.n,
        ax = V.cross(from, v),
        sin = Math.hypot(...ax),
        cos = V.dot(from, v)
      const normal = sin > 1e-12 ? V.mul(ax, 1 / sin) : pl.x
      const x = V.add(
        V.add(V.mul(pl.x, cos), V.mul(V.cross(normal, pl.x), sin)),
        V.mul(normal, V.dot(normal, pl.x) * (1 - cos)),
      )
      return shape('Circle', [center, radius * s.r], {
        kind: 'plane',
        origin: center,
        x,
        y: V.cross(v, x),
        n: v,
      })
    }),
  ]
}
export const spherical17Ops = {
  gh2SolidDifference: (v, p) => sphericalCSG(v, p, false),
  gh2TrimSolid: (v, p) => sphericalCSG(v, p, true),
  gh2CirclesOnSphere: circlesOnSphere,
}
