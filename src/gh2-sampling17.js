import { V } from './math.js'
import { owned } from './model.js'
import { withNative, withCurve, curveBreakpoints } from './graph-curves.js'
import { point, xyz } from './graph-gh2-geometry.js'
import { meshData } from './gh2-mesh-data.js'
import { engine, generator } from './gh2-random-values.js'
const squared = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f)

// A checked tessellation of the underlying NURBS. Preserve periodic seams as common vertices.
export function surfaceMesh17(shape, p, maxEdge = 1, chord = 0.1) {
  if (shape?.op === 'PolygonMesh') return meshData(shape, p)
  return withNative(shape, p, (native, r) =>
    owned((keep) => {
      let s = native
      if (s instanceof r.Mesh) return meshData(shape, p)
      if (s instanceof r.Brep) {
        if (!s.isSurface)
          throw Error('La malla de mostreig exigeix una superfície sense retallades o una malla explícita.')
        s = keep(keep(s.faces()).get(0))
      }
      if (!(s instanceof r.Surface)) throw Error('La geometria no permet un mostreig paramètric.')
      const bounds = [s.domain(0), s.domain(1)],
        wrap = [s.isClosed(0), s.isClosed(1)]
      let count = [8, 8]
      const at = (u, v) =>
        s.pointAt(
          bounds[0][0] + (bounds[0][1] - bounds[0][0]) * u,
          bounds[1][0] + (bounds[1][1] - bounds[1][0]) * v,
        )
      for (let pass = 0; pass < 9; pass++) {
        const refine = [false, false],
          rows = []
        for (let j = 0; j <= count[1]; j++) {
          const row = []
          for (let i = 0; i <= count[0]; i++) row.push(at(i / count[0], j / count[1]))
          rows.push(row)
        }
        for (let j = 0; j <= count[1]; j++)
          for (let i = 0; i <= count[0]; i++) {
            const A = rows[j][i]
            for (let k = 0; k < 2; k++) {
              if (refine[k] || (!k && i === count[0]) || (k && j === count[1])) continue
              const B = k ? rows[j + 1][i] : rows[j][i + 1]
              if (
                squared(A, B) > maxEdge ** 2 ||
                squared(at((i + (k ? 0 : 0.5)) / count[0], (j + (k ? 0.5 : 0)) / count[1]), mix(A, B, 0.5)) >
                  chord ** 2
              )
                refine[k] = true
            }
          }
        if (refine.some(Boolean)) {
          count = count.map((v, k) => (refine[k] ? v * 2 : v))
          if (count[0] * count[1] > 120000) throw Error('La tessellació excedeix el límit de mostreig.')
          continue
        }
        const nu = count[0] + (wrap[0] ? 0 : 1),
          nv = count[1] + (wrap[1] ? 0 : 1),
          vertices = [],
          normals = [],
          faces = []
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            vertices.push(rows[j][i])
            normals.push(
              s.normalAt(
                bounds[0][0] + ((bounds[0][1] - bounds[0][0]) * i) / count[0],
                bounds[1][0] + ((bounds[1][1] - bounds[1][0]) * j) / count[1],
              ),
            )
          }
        for (let j = 0; j < count[1]; j++)
          for (let i = 0; i < count[0]; i++) {
            const id = (k, l) => (l % nv) * nu + (k % nu)
            faces.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)])
          }
        return { vertices, normals, faces }
      }
      throw Error('La tessellació no ha convergit a la tolerància.')
    }),
  )
}
export function triangles17(mesh) {
  const out = [],
    vs = mesh.vertices
  for (const f of mesh.faces) {
    const [a, b, c, d] = f
    if (f.length === 3) out.push(f)
    else if (f.length === 4) {
      if (squared(vs[a], vs[c]) <= squared(vs[b], vs[d])) out.push([a, b, c], [a, c, d])
      else out.push([a, b, d], [b, c, d])
    } else throw Error('La faceta ha de tenir tres o quatre vèrtexs.')
  }
  return out
}
function alias(weights) {
  const n = weights.length,
    total = weights.reduce((a, b) => a + b, 0),
    prob = weights.map((w) => (w * n) / total),
    aliases = weights.map((_, i) => i),
    small = [],
    large = []
  prob.forEach((p, i) => (p < 1 ? small : large).push(i))
  while (small.length && large.length) {
    const a = small.pop(),
      b = large.pop()
    aliases[a] = b
    prob[b] += prob[a] - 1
    ;(prob[b] < 1 ? small : large).push(b)
  }
  for (const k of [...small, ...large]) prob[k] = 1
  return {
    total,
    select: (r) => {
      const i = r.integer(0, n - 1)
      return r.double() < prob[i] ? i : aliases[i]
    },
  }
}
function tree() {
  let root
  function add(p) {
    let v = root,
      d = 0
    if (!v) {
      root = { p }
      return
    }
    while (true) {
      const k = d % 3,
        side = p[k] < v.p[k] ? 'left' : 'right'
      if (!v[side]) {
        v[side] = { p }
        return
      }
      v = v[side]
      d++
    }
  }
  function nearest(q) {
    let best = Infinity
    function walk(v, d) {
      if (!v) return
      best = Math.min(best, squared(q, v.p))
      const k = d % 3,
        apart = q[k] - v.p[k],
        near = apart < 0 ? 'left' : 'right',
        far = apart < 0 ? 'right' : 'left'
      walk(v[near], d + 1)
      if (apart * apart < best) walk(v[far], d + 1)
    }
    walk(root, 0)
    return best
  }
  return { add, nearest }
}
export function populateGeometry([shapes, count, seeds, random], p) {
  if (!Number.isSafeInteger(count) || count < 0 || count > 15000)
    throw Error('El nombre de mostres de geometria ha de ser entre 0 i 15000.')
  if (!count) return [[]]
  const lines = [],
    faces = [],
    weightsL = [],
    weightsF = [],
    tol = Math.max(0.01, p.model?.settings?.modelAbsoluteTolerance ?? 0.001)
  const addLine = (a, b) => {
    const l = V.dist(a, b)
    if (l > 1e-14) {
      lines.push([a, b])
      weightsL.push(l)
    }
  }
  for (const g of shapes) {
    if (g?.op === 'Line') {
      addLine(...g.args)
      continue
    }
    if (g?.op === 'Polyline') {
      g.args[0].slice(1).forEach((b, i) => addLine(g.args[0][i], b))
      continue
    }
    const kind = withNative(g, p, (n, r) => (n instanceof r.Curve ? 'curve' : 'surface'))
    if (kind === 'curve') {
      withCurve(g, p, (c) => {
        const ts = curveBreakpoints(c),
          part = (a, b, A, B, n) => {
            const m = (a + b) / 2,
              M = c.pointAt(m)
            if ((squared(A, B) > (100 * tol) ** 2 || squared(mix(A, B, 0.5), M) > tol * tol) && n < 16) {
              part(a, m, A, M, n + 1)
              part(m, b, M, B, n + 1)
            } else addLine(A, B)
          }
        for (let i = 1; i < ts.length; i++) part(ts[i - 1], ts[i], c.pointAt(ts[i - 1]), c.pointAt(ts[i]), 0)
      })
    } else {
      const mesh = surfaceMesh17(g, p, 100 * tol, 10 * tol)
      for (const f of triangles17(mesh)) {
        const [a, b, c] = f.map((i) => mesh.vertices[i]),
          s = Math.hypot(...V.cross(V.sub(b, a), V.sub(c, a))) / 2
        if (s > 1e-14) {
          faces.push([a, b, c])
          weightsF.push(s)
        }
      }
    }
  }
  if (!lines.length && !faces.length) throw Error('Les geometries no tenen àrea ni longitud per mostrejar.')
  const wraps = [alias(weightsL), alias(weightsF)],
    L = wraps[0].total,
    A = wraps[1].total,
    r = generator(random ?? engine(1, 0)),
    near = tree(),
    pts = []
  for (const s of seeds.filter(Boolean)) near.add(xyz(s))
  function next() {
    const n = Math.max(1, pts.length),
      space = (L + Math.sqrt(L * L + 4 * n * A)) / (2 * n),
      wl = L / space,
      wf = A / (space * space)
    const mode = r.double() * (wl + wf) < wl ? 0 : 1,
      j = wraps[mode].select(r)
    if (!mode) return mix(...lines[j], r.double())
    const [a, b, c] = faces[j]
    let u = r.double(),
      v = r.double()
    if (u + v > 1) {
      u = 1 - u
      v = 1 - v
    }
    return a.map((x, i) => x + u * (b[i] - x) + v * (c[i] - x))
  }
  for (let i = 0; i < count; i++) {
    const n = seeds.length + i
    let pick,
      score = -1
    for (let j = 0; j < (n ? Math.max(16, Math.floor(Math.sqrt(n))) : 1); j++) {
      const q = next(),
        d = n ? near.nearest(q) : 0
      if (d > score) {
        pick = q
        score = d
      }
    }
    near.add(pick)
    pts.push(pick)
  }
  return [pts.map(point)]
}
