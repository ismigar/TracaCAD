import Delaunator from 'delaunator'
import Constrainautor from '@kninnug/constrainautor'
import { V } from './math.js'
import { owned } from './model.js'
import { bestPlane, fitLinear } from './cad-conics.js'
import { curveSegments } from './cad-intersections.js'
import { rayHits, modelTree } from './cad-spatial-query.js'
import { gridSurface, decompose } from './cad-network-surfaces.js'
import { cageMesh, topologyOf, closestEdge } from './cad-native17.js'
import { writeShape } from './cad-construction17.js'
import { objectAt } from './cad-surface17.js'
const q = (l, sp = [], min = 0) => [l, 'Malles i relleu', sp, min],
  p = (label) => ({ type: 'point', label }),
  n = (label, measure = 'factor') => ({ type: 'number', measure, label }),
  obs = {
    type: 'objects',
    label: 'Selecciona els contorns interiors dels forats o prem Retorn',
    optional: true,
  },
  poly = { type: 'polyline', minimum: 3, label: 'Tres o quatre vèrtexs · Retorn per afegir la cara' }
export const terrainCommands = {
  MeshPatch: q('Malla de punts i corbes de contorn', [obs], 1),
  MeshFromPoints: q('Triangula punts 3D', [], 3),
  Patch: q('Ajusta una superfície a punts i corbes', [], 1),
  Drape: q('Superfície projectada sobre el model', [p('Primer vèrtex de la regió'), p('Vèrtex oposat')]),
  DrapePt: q('Punts projectats sobre el model', [p('Primer vèrtex de la regió'), p('Vèrtex oposat')]),
  InflateCrv: q('Infla el contorn pla en una malla oberta', [n('Alçada màxima', 'height')], 1),
  ReduceMesh: q('Redueix els triangles de la malla', [n('Nombre de cares objectiu')], 1),
  PolygonCount: q('Compta cares triangulars i quadrangulars', [], 1),
  MeshAppendFace: q('Afegeix una cara a una malla', [
    { type: 'object', label: 'Malla de destinació' },
    poly,
  ]),
  PolylineOnMesh: q('Polilínia projectada sobre una malla', [
    { type: 'object', label: 'Malla de suport' },
    { type: 'polyline', label: 'Punts sobre la malla' },
  ]),
  ExtrudeMesh: q('Extrudeix la malla', [n('Distància normal', 'height')], 1),
}
export const terrainVariants = { '3dface output=mesh append': 'MeshAppendFace' }
export function terrainOption(cmd, s) {
  if (!Object.hasOwn(terrainCommands, cmd) || !s.includes('=')) return null
  const [k, v] = s
      .toLowerCase()
      .split('=')
      .map((x) => x.replace(/^_/, '')),
    d = +v
  if (
    (['Drape', 'DrapePt'].includes(cmd) && k === 'spacing' && d > 0) ||
    (cmd === 'InflateCrv' && k === 'flattening' && d >= 0 && d <= 1) ||
    (cmd === 'InflateCrv' && k === 'resolution' && Number.isInteger(d) && d >= 1 && d <= 20) ||
    (cmd === 'InflateCrv' && k === 'draftangle' && d >= 0 && d < 90) ||
    (cmd === 'Patch' && ['uspans', 'vspans'].includes(k) && Number.isInteger(d) && d >= 1 && d <= 50)
  )
    return { key: k, value: d }
  if (
    (cmd === 'InflateCrv' && k === 'output' && v === 'mesh') ||
    (cmd === 'ExtrudeMesh' && k === 'solid' && ['yes', 'no'].includes(v))
  )
    return { key: k, value: v }
  throw Error('Opció de malla o de relleu no admesa.')
}
const add = V.add,
  sub = V.sub,
  mul = V.mul,
  dot = V.dot,
  length = (p) => Math.hypot(...p),
  rng = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)),
  pointIn = (p, loop) => {
    let inside = false
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i],
        b = loop[j]
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
        inside = !inside
    }
    return inside
  }
function samples(m, ids, t) {
  return ids.map((id) => {
    const { g } = objectAt(m, id, t)
    if (g instanceof m.r.Point) return { p: [g.location] }
    if (g instanceof m.r.PointCloud) return { p: g.getPoints() }
    if (g instanceof m.r.Curve) {
      const s = curveSegments(g, m.settings.modelAbsoluteTolerance * 0.65),
        p = s.map((v) => v.p)
      if (!g.isClosed) p.push(g.pointAtEnd)
      return { p, curve: true, closed: g.isClosed }
    }
    if (g instanceof m.r.Mesh) {
      const v = t(g.vertices())
      return { p: rng(v.count, (i) => v.get(i)) }
    }
    throw Error('Selecciona punts, núvols de punts, corbes o malles.')
  })
}
function planarCoords(pts, ax = null) {
  const f = ax ? { o: pts[0], ...ax } : bestPlane(pts),
    o = f.o || f.origin
  const uv = (p) => [dot(sub(p, o), f.x), dot(sub(p, o), f.y)],
    toWorld = (u, v, h = 0) => add(o, add(mul(f.x, u), add(mul(f.y, v), mul(f.n, h))))
  return { o, ...f, uv, toWorld }
}
const minMax = (p, k) => {
  let lo = Infinity,
    hi = -Infinity
  for (const q of p) {
    lo = Math.min(lo, q[k])
    hi = Math.max(hi, q[k])
  }
  return [lo, hi]
}
function delaunay(groups, frame, holes, mode, o, height, tol) {
  const P = [],
    uv = [],
    segments = [],
    loops = [],
    buckets = new Map(),
    make = (p) => {
      const z = frame.uv(p),
        k = z.map((v) => Math.round(v / (tol * 0.1))).join('/'),
        ex = buckets.get(k)
      if (ex != null) {
        if (V.dist(P[ex], p) > tol)
          throw Error('La projecció conté punts superposats a alçades diferents.')
        return ex
      }
      const i = P.push(p) - 1
      uv.push(z)
      buckets.set(k, i)
      return i
    }
  for (const g of groups) {
    const row = g.p.map(make)
    if (g.curve) {
      for (let i = 1; i < row.length; i++) if (row[i] !== row[i - 1]) segments.push([row[i - 1], row[i]])
      if (g.closed) {
        if (row.at(-1) !== row[0]) segments.push([row.at(-1), row[0]])
        loops.push({ idx: row, uv: row.map((i) => uv[i]), hole: g.hole })
      }
    }
  }
  if (P.length < 3 || P.length > 55000) throw Error('Cal una projecció amb entre 3 i 55.000 vèrtexs.')
  const inside = (p) => {
    if (!loops.length) return true
    if (mode === 'inflate') return loops.filter((l) => pointIn(p, l.uv)).length % 2 === 1
    return (
      (!loops.some((l) => !l.hole) || loops.some((l) => !l.hole && pointIn(p, l.uv))) &&
      !loops.some((l) => l.hole && pointIn(p, l.uv))
    )
  }
  if (mode === 'inflate') {
    if (
      !loops.length ||
      groups.some((g) => !g.closed) ||
      P.some((p) => Math.abs(dot(sub(p, frame.o), frame.n)) > tol)
    )
      throw Error('Selecciona corbes coplanàries tancades.')
    const [a, b] = minMax(uv, 0),
      [c, d] = minMax(uv, 1),
      size = Math.max(b - a, d - c),
      N = 12 + 3 * (o.resolution || 5),
      h = size / N
    for (let j = 1; j <= Math.ceil((d - c) / h); j++)
      for (let i = 0; i <= Math.ceil((b - a) / h); i++) {
        const u = a + (i + (j % 2) * 0.5) * h,
          v = c + j * h * 0.866
        if (inside([u, v])) make(frame.toWorld(u, v))
      }
  }
  const del = Delaunator.from(uv)
  if (!del.triangles.length) throw Error('Els punts alineats no poden formar cares.')
  if (segments.length) {
    const con = new Constrainautor(del)
    for (const [a, b] of segments) {
      try {
        const A = uv[a],
          B = uv[b],
          x = B[0] - A[0],
          y = B[1] - A[1],
          len = x * x + y * y
        const collinear = uv
          .map((p, i) => ({
            i,
            u: ((p[0] - A[0]) * x + (p[1] - A[1]) * y) / len,
            off: Math.abs((p[0] - A[0]) * y - (p[1] - A[1]) * x),
          }))
          .filter((v) => v.u >= 0 && v.u <= 1 && v.off < 1e-10 * Math.sqrt(len))
          .sort((a, b) => a.u - b.u)
        for (let j = 1; j < collinear.length; j++) con.constrainOne(collinear[j - 1].i, collinear[j].i)
      } catch {
        throw Error('Els contorns de la malla es creuen.')
      }
    }
  }
  const F = []
  for (let j = 0; j < del.triangles.length; j += 3) {
    const row = Array.from(del.triangles.slice(j, j + 3)),
      c = [0, 1].map((k) => row.reduce((s, i) => s + uv[i][k], 0) / 3)
    if (inside(c)) {
      const [a, b, c] = row.map((i) => uv[i])
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) row.reverse()
      F.push(row)
    }
  }
  if (!F.length) throw Error('Cap cara queda dins del contorn.')
  if (mode === 'inflate') {
    const shortest = (p, a, b) => {
        const v = [b[0] - a[0], b[1] - a[1]],
          u = Math.max(
            0,
            Math.min(
              1,
              ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / (v[0] * v[0] + v[1] * v[1] || 1),
            ),
          )
        return Math.hypot(p[0] - a[0] - u * v[0], p[1] - a[1] - u * v[1])
      },
      ds = uv.map((p) =>
        segments.reduce((n, [a, b]) => Math.min(n, shortest(p, uv[a], uv[b])), Infinity),
      ),
      mx = ds.reduce((a, b) => Math.max(a, b), 0)
    if (mx < tol) throw Error('El contorn no disposa d’interior inflable.')
    const f = o.flattening || 0,
      limit = Math.tan(((90 - (o.draftangle || 0)) * Math.PI) / 180)
    for (let i = 0; i < P.length; i++) {
      const u = Math.min(1, ds[i] / (mx * Math.max(0.02, 1 - f))),
        z = Math.min(Math.abs(height) * Math.sqrt(Math.max(0, 2 * u - u * u)), ds[i] * limit)
      P[i] = add(P[i], mul(frame.n, z * Math.sign(height)))
    }
  }
  return { P, F }
}
function thinPlate(m, groups, t, o) {
  const input = groups.flatMap((g) => g.p),
    frame = planarCoords(input),
    sample = []
  for (const g of groups) {
    const max = Math.max(2, Math.floor(240 / groups.length))
    for (const p of g.p.length <= max
      ? g.p
      : rng(max, (j) => g.p[Math.round((j * (g.p.length - 1)) / (max - 1))])) {
      const x = frame.uv(p),
        h = dot(sub(p, frame.o), frame.n),
        dup = sample.find((v) => Math.hypot(v[0] - x[0], v[1] - x[1]) < 1e-8)
      if (dup) {
        if (Math.abs(dup[2] - h) > m.settings.modelAbsoluteTolerance)
          throw Error('El relleu ha de ser unívoc a la projecció.')
      } else sample.push([...x, h])
    }
  }
  if (sample.length < 3 || sample.length > 600)
    throw Error('Calen entre 3 i 600 restriccions independents.')
  const [a, b] = minMax(sample, 0),
    [c, d] = minMax(sample, 1),
    scale = Math.max(b - a, d - c),
    uv = sample.map((p) => [(p[0] - a) / scale, (p[1] - c) / scale]),
    n = sample.length,
    U = (x) => (x <= 1e-18 ? 0 : (x * Math.log(x)) / 2),
    phi = (p, q) => U((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2),
    A = rng(n + 3, () => new Float64Array(n + 3))
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = phi(uv[i], uv[j])
    ;[1, ...uv[i]].forEach((v, k) => (A[i][n + k] = A[n + k][i] = v))
  }
  const coeff = decompose(A)([...sample.map((p) => [p[2]]), [0], [0], [0]]).flat(),
    z = (u, v) => {
      const q = [(u - a) / scale, (v - c) / scale]
      return (
        coeff[n] +
        q[0] * coeff[n + 1] +
        q[1] * coeff[n + 2] +
        uv.reduce((s, p, i) => s + coeff[i] * phi(q, p), 0)
      )
    }
  for (const N of [8, 15, 27, 47]) {
    const nu = o.uspans ? Math.min(64, o.uspans + 3) : N,
      nv = o.vspans ? Math.min(64, o.vspans + 3) : N,
      s = gridSurface(
        m.r,
        nu,
        nv,
        rng(nu, (i) =>
          rng(nv, (j) => {
            const u = a + ((b - a) * i) / (nu - 1),
              v = c + ((d - c) * j) / (nv - 1)
            return frame.toWorld(u, v, z(u, v))
          }),
        ).flat(),
        {},
        true,
        t,
      )
    s.setDomain(0, [a, b])
    s.setDomain(1, [c, d])
    if (
      sample.every(
        (p) =>
          Math.abs(dot(sub(s.pointAt(p[0], p[1]), frame.o), frame.n) - p[2]) <
          m.settings.modelAbsoluteTolerance,
      )
    )
      return s
  }
  throw Error('La superfície no compleix la tolerància als punts de control.')
}
function drape(m, args, ax, o, view, h, t) {
  const [first, second] = args,
    projection = h.viewProjection?.(view),
    basis = projection || { x: ax.x, y: ax.y, n: ax.n, origin: ax.origin || [0, 0, 0] },
    eligible = m
      .entries()
      .filter((e) => e.visible && ['Brep', 'Surface', 'Extrusion', 'Mesh', 'SubD'].includes(e.kind))
      .map((e) => modelTree(m, e.id))
      .filter((t) => t.triangles.length)
  if (!eligible.length) throw Error('Cal almenys un objecte amb superfície.')
  const O = basis.origin,
    N = basis.n,
    X = basis.x,
    Y = basis.y,
    D = basis.distance,
    uv0 = (p) => {
      const v = sub(p, O),
        factor = basis.perspective ? D / (D - dot(v, N)) : 1
      return [dot(v, X) * factor, dot(v, Y) * factor]
    },
    [a, b] = [uv0(first), uv0(second)],
    w = Math.abs(a[0] - b[0]),
    ht = Math.abs(a[1] - b[1]),
    spacing = o.spacing || Math.max(w, ht) / 12,
    nu = 1 + Math.ceil(w / spacing),
    nv = 1 + Math.ceil(ht / spacing)
  if (nu < 2 || nv < 2 || Math.max(nu, nv) > 64)
    throw Error('La quadrícula projectada admet entre 2 i 64 punts per costat.')
  const hit = (u, v) => {
    const p = add(O, add(mul(X, u), mul(Y, v))),
      start = basis.perspective
        ? basis.eye
        : add(
            p,
            mul(
              N,
              Math.max(
                ...eligible.map((t) => {
                  const B = t.root
                  return dot(
                    sub(
                      B.max.map((v, i) => (N[i] > 0 ? v : B.min[i])),
                      p,
                    ),
                    N,
                  )
                }),
              ) + 1,
            ),
          ),
      dir = basis.perspective ? V.unit(sub(p, start)) : mul(N, -1),
      all = eligible.flatMap((t) => rayHits(t, start, dir, 0)).sort((a, b) => a.k - b.k)
    return [p, all[0]?.p || null]
  }
  const grid = rng(nu, (i) =>
      rng(nv, (j) => hit(a[0] + ((b[0] - a[0]) * i) / (nu - 1), a[1] + ((b[1] - a[1]) * j) / (nv - 1))),
    ).flat(),
    real = grid.filter((q) => q[1]).map((q) => q[1])
  if (!real.length) throw Error('Cap raig ha trobat la geometria.')
  const depth = Math.min(...real.map((p) => dot(sub(p, O), N)))
  return { nu, nv, real, points: grid.map(([p, q]) => q || add(p, mul(N, depth))) }
}
function normals(d) {
  const out = d.P.map(() => [0, 0, 0])
  for (const f of d.F) {
    const n = f.map((v, j) => V.cross(d.P[v], d.P[f[(j + 1) % f.length]])).reduce(add, [0, 0, 0])
    for (const i of f) out[i] = add(out[i], n)
  }
  return out.map((n) => V.unit(n))
}
function decimate(d, goal) {
  let P = d.P.map((p) => [...p]),
    F = d.F.flatMap((f) =>
      f.length === 4
        ? [
            [f[0], f[1], f[2]],
            [f[0], f[2], f[3]],
          ]
        : [f],
    )
  if (!Number.isSafeInteger(goal) || goal < 1 || goal >= F.length || F.length > 16000)
    throw Error('El recompte objectiu ha de ser positiu i inferior a les cares actuals (màxim 16.000).')
  while (F.length > goal) {
    const edges = new Map(),
      adj = P.map(() => new Set()),
      vfaces = P.map(() => []),
      Qs = P.map(() => new Float64Array(10))
    for (const [fi, f] of F.entries()) {
      const [a, b, c] = f.map((i) => P[i]),
        n = V.unit(V.cross(sub(b, a), sub(c, a))),
        v = [...n, -dot(n, a)]
      for (let j = 0; j < 3; j++) {
        const x = f[j],
          y = f[(j + 1) % 3],
          key = x < y ? x + '/' + y : y + '/' + x
        if (!edges.has(key)) edges.set(key, { x, y, faces: [] })
        edges.get(key).faces.push(fi)
        vfaces[x].push(fi)
        adj[x].add(y)
        adj[y].add(x)
        let k = 0
        for (let l = 0; l < 4; l++) for (let h = l; h < 4; h++) Qs[x][k++] += v[l] * v[h]
      }
    }
    const boundary = new Set(
      [...edges.values()].filter((e) => e.faces.length === 1).flatMap((e) => [e.x, e.y]),
    )
    const rows = []
    for (const e of edges.values()) {
      const { x, y, faces } = e
      if (
        faces.length > 2 ||
        Number(boundary.has(x)) + Number(boundary.has(y)) === 1 ||
        (boundary.has(x) && faces.length !== 1)
      )
        continue
      if (
        [...adj[x]].filter((i) => adj[y].has(i)).length !== faces.length ||
        F.length - faces.length < goal
      )
        continue
      const Q = Qs[x].map((v, i) => v + Qs[y][i]),
        a = P[x],
        b = P[y],
        mid = mul(add(a, b), 0.5),
        candidates = [mid, a, b]
      let picked = null,
        cost = Infinity
      for (const p of candidates) {
        const v = [...p, 1]
        let q = 0,
          k = 0
        for (let l = 0; l < 4; l++)
          for (let h = l; h < 4; h++) q += (h !== l ? 2 : 1) * v[l] * v[h] * Q[k++]
        if (q < cost) {
          cost = q
          picked = p
        }
      }
      rows.push({ ...e, p: picked, cost: cost + V.dist(a, b) ** 2 * 1e-10 })
    }
    rows.sort((a, b) => a.cost - b.cost)
    const done = new Set(),
      targets = new Map()
    let left = F.length
    for (const e of rows) {
      const { x, y, p } = e
      if (done.has(x) || done.has(y) || left - e.faces.length < goal) continue
      const touched = [...new Set([...vfaces[x], ...vfaces[y]])].filter((i) => !e.faces.includes(i))
      const normal = (z, a, b) => V.cross(sub(a, z), sub(b, z))
      if (
        touched.some((i) => {
          const f = F[i],
            a = f.map((j) => P[j]),
            b = f.map((j) => (j === x || j === y ? p : P[j]))
          return dot(normal(...a), normal(...b)) <= 1e-15
        })
      )
        continue
      P[x] = p
      targets.set(y, x)
      for (const a of [...adj[x], ...adj[y], x, y]) done.add(a)
      left -= e.faces.length
      if (left === goal) break
    }
    if (!targets.size) throw Error('El recompte demanat faria desaparèixer o invertiria cares.')
    F = F.map((f) => f.map((i) => targets.get(i) ?? i)).filter((f) => new Set(f).size === 3)
  }
  const used = [...new Set(F.flat())],
    index = new Map(used.map((i, j) => [i, j]))
  return { P: used.map((i) => P[i]), F: F.map((f) => f.map((i) => index.get(i))) }
}
export function executeTerrain(m, cmd, ids, args, ax, o, view, h) {
  return owned((t) => {
    const r = m.r,
      store = (g) => m.checkId(m.objects.add(g, t(m.attr(cmd))))
    if (cmd === 'PolygonCount') {
      let tr = 0,
        qu = 0
      for (const i of ids) {
        const g = objectAt(m, i, t).g
        if (g instanceof r.Mesh) {
          const f = t(g.faces())
          for (let j = 0; j < f.count; j++) {
            const row = f.get(j)
            if (row[2] === row[3]) tr++
            else qu++
          }
        } else tr += modelTree(m, i).triangles.length
      }
      return { message: `${tr} triangles · ${qu} quadrilàters · ${tr + qu} polígons` }
    }
    if (cmd === 'Drape' || cmd === 'DrapePt') {
      const b = drape(m, args, ax, o, view, h, t)
      return cmd === 'DrapePt'
        ? b.real.map((p) => m.checkId(m.objects.addPoint(p, t(m.attr(cmd)))))
        : [store(gridSurface(r, b.nu, b.nv, b.points, {}, false, t))]
    }
    if (['Patch', 'MeshPatch', 'MeshFromPoints', 'InflateCrv'].includes(cmd)) {
      const groups = samples(m, ids, t),
        hole = cmd === 'MeshPatch' ? samples(m, args[0] || [], t).map((r) => ({ ...r, hole: true })) : []
      if (cmd === 'Patch') return [store(thinPlate(m, groups, t, o))]
      if (cmd === 'MeshFromPoints' && groups.some((g) => g.curve))
        throw Error('Selecciona punts o núvols.')
      const all = [...groups, ...hole],
        p = all.flatMap((g) => g.p),
        frame = planarCoords(p)
      return [
        store(
          cageMesh(
            r,
            delaunay(
              all,
              frame,
              hole,
              cmd === 'InflateCrv' ? 'inflate' : 'patch',
              o,
              args[0],
              m.settings.modelAbsoluteTolerance,
            ),
            t,
          ),
        ),
      ]
    }
    if (cmd === 'PolylineOnMesh') {
      const id = args[0],
        g = objectAt(m, id, t).g
      if (!(g instanceof r.Mesh)) throw Error('Selecciona una malla.')
      const tree = modelTree(m, id),
        pts = args[1].map((p) => closestMeshPoint(tree, p))
      return [m.checkId(m.objects.addPolyline(pts, t(m.attr(cmd))))]
    }
    if (cmd === 'MeshAppendFace') {
      const id = args[0],
        { g, a } = objectAt(m, id, t)
      if (!(g instanceof r.Mesh)) throw Error('Tria una malla.')
      const z = t(g.duplicate()),
        v = t(z.vertices()),
        f = t(z.faces()),
        idx = args[1].map((p) => {
          for (let i = 0; i < v.count; i++)
            if (V.dist(p, v.get(i)) < m.settings.modelAbsoluteTolerance) return i
          return v.add(...p)
        })
      if (idx.length > 4 || new Set(idx).size !== idx.length)
        throw Error('Calen 3 o 4 vèrtexs diferents.')
      if (idx.length === 3) f.addTriFace(...idx)
      else f.addQuadFace(...idx)
      t(z.normals()).computeNormals()
      return [writeShape(m, id, z, a)]
    }
    m.editable(ids)
    return ids.map((id) => {
      const { g, a } = objectAt(m, id, t)
      if (!(g instanceof r.Mesh)) throw Error('Tria una malla.')
      const d = topologyOf(m, id, t)
      if (cmd === 'ReduceMesh') return writeShape(m, id, cageMesh(r, decimate(d, args[0]), t), a)
      const n = normals(d),
        N = d.P.length,
        open = [...d.edges.values()].filter((e) => e.faces.length === 1)
      if (!open.length) throw Error('Selecciona una malla oberta per extrudir.')
      const P = [...d.P, ...d.P.map((p, i) => add(p, mul(n[i], args[0])))],
        F = d.F.map((f) => f.map((i) => i + N))
      if (o.solid !== 'no') F.push(...d.F.map((f) => [...f].reverse()))
      for (const e of open) F.push([e.a, e.b, e.b + N, e.a + N])
      return writeShape(m, id, cageMesh(r, { P, F }, t), a)
    })
  })
}
import { closestTriangle } from './cad-spatial-query.js'
const closestMeshPoint = (tree, p) => {
  const hit = closestTriangle(tree, p)
  if (!hit) throw Error('La malla no té cares.')
  return hit.p
}
