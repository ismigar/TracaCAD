import { V } from './math.js'
import { gridSurface } from './cad-network-surfaces.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
const P = (p) => [p.X, p.Y, p.Z],
  mid = (a, b) => a.map((n, i) => (n + b[i]) / 2),
  uv = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  pos = (a, b) => a + '/' + b
function each(collection, fn) {
  try {
    for (const item of collection)
      try {
        fn(item)
      } finally {
        item.delete()
      }
  } finally {
    collection.delete()
  }
}
function corners(f) {
  const v = []
  for (let i = 0; i < f.vertexCount; i++) {
    const item = f.vertexAt(i)
    try {
      v.push(item.id)
    } finally {
      item.delete()
    }
  }
  return v
}
function readLevel(s) {
  const faces = [],
    cps = new Map(),
    limit = new Map(),
    edgePts = new Map(),
    creases = new Set(),
    sharp = new Set(),
    cornersSet = new Set()
  each(s.vertices, (v) => {
    cps.set(v.id, P(v.controlNetPoint))
    if (v.isCorner) cornersSet.add(v.id)
    limit.set(v.id, P(v.surfacePoint()))
  })
  each(s.edges, (e) => {
    edgePts.set(e.id, P(e.subdivisionPoint))
    if (e.isCrease) creases.add(e.id)
    if (e.isSharp) sharp.add(e.id)
  })
  each(s.faces, (f) => {
    const ids = []
    for (let i = 0; i < f.edgeCount; i++) {
      const e = f.edgeAt(i)
      try {
        ids.push(e.id)
      } finally {
        e.delete()
      }
    }
    faces.push({ id: f.id, v: corners(f), edges: ids, center: P(f.subdivisionPoint) })
  })
  return { faces, cps, limit, edgePts, creases, sharp, cornersSet }
}
function patchDeviation(s, q, u, v, tol) {
  const lockU = u === 0 || u === 1,
    lockV = v === 0 || v === 1,
    clamp = (x) => Math.max(0, Math.min(1, x)),
    d = 1e-5
  for (let i = 0; i < 9; i++) {
    const p = s.pointAt(u, v),
      delta = V.sub(q, p),
      dist = Math.hypot(...delta)
    if (dist <= tol) return dist
    const du = V.mul(
        V.sub(s.pointAt(clamp(u + d), v), s.pointAt(clamp(u - d), v)),
        1 / (clamp(u + d) - clamp(u - d)),
      ),
      dv = V.mul(
        V.sub(s.pointAt(u, clamp(v + d)), s.pointAt(u, clamp(v - d))),
        1 / (clamp(v + d) - clamp(v - d)),
      ),
      a = V.dot(du, du),
      b = V.dot(du, dv),
      c = V.dot(dv, dv),
      x = V.dot(delta, du),
      y = V.dot(delta, dv),
      det = a * c - b * b
    if ((lockU && lockV) || (!lockU && !lockV && Math.abs(det) < 1e-23)) break
    const U = lockU ? u : clamp(u + (lockV ? x / a : (x * c - y * b) / det)),
      W = lockV ? v : clamp(v + (lockU ? y / c : (y * a - x * b) / det))
    if (Math.abs(u - U) + Math.abs(v - W) < 1e-12) break
    u = U
    v = W
  }
  return V.dist(q, s.pointAt(u, v))
}
function samplePatches(m, sub, t) {
  let level = readLevel(sub),
    classic = !level.sharp.size
  if (classic) level = classicLevel(level)
  if (level.faces.some((f) => f.v.length !== 4)) {
    if (classic) level = classicRefine(level)
    else {
      if (!sub.subdivide(1)) throw Error('No s’ha pogut subdividir la cara no quadrilàtera.')
      level = readLevel(sub)
    }
  }
  const base = level,
    original = base.faces,
    patches = new Map(original.map((f, i) => [f.id, { i, xy: uv }])),
    tol = m.settings.modelAbsoluteTolerance
  const pts = [...base.cps.values()],
    low = pts.reduce((a, b) => a.map((v, i) => Math.min(v, b[i]))),
    high = pts.reduce((a, b) => a.map((v, i) => Math.max(v, b[i]))),
    scale = Math.max(1, V.dist(low, high)),
    epsilon = scale * 1e-10,
    quant = (p) => p.map((v, i) => Math.round((v - low[i]) / epsilon)).join('/')
  let size = 1,
    previous = null,
    lastError = Infinity
  function levelGrid() {
    const grids = original.map(() => Array((size + 1) ** 2))
    for (const f of level.faces) {
      const cell = patches.get(f.id)
      for (let j = 0; j < 4; j++) {
        const [u, v] = cell.xy[j].map((x) => Math.round(x * size))
        grids[cell.i][u * (size + 1) + v] = level.limit.get(f.v[j])
      }
    }
    return grids
  }
  function advance() {
    if (level.faces.length * 4 > 110000)
      throw Error(
        'El límit de 110.000 cares refinades no permet assolir la tolerància per a aquest SubD.',
      )
    const centers = new Map()
    for (const f of level.faces) {
      const key = quant(f.center)
      if (centers.has(key))
        throw Error('Dues cares SubD tenen centres coincidents i no es pot resoldre la correspondència.')
      centers.set(key, f)
    }
    const prev = level
    if (classic) level = classicRefine(prev)
    else {
      if (!sub.subdivide(1) || !sub.isValid)
        throw Error('No s’ha pogut validar el nivell de subdivisió.')
      level = readLevel(sub)
    }
    const next = new Map()
    for (const f of level.faces) {
      let par,
        j = -1
      for (let i = 0; i < 4; i++) {
        const hit = centers.get(quant(level.cps.get(f.v[i])))
        if (hit) {
          par = hit
          j = i
          break
        }
      }
      if (!par) throw Error('No s’ha pogut identificar una cara filla del SubD.')
      const parent = patches.get(par.id),
        xy = parent.xy,
        pred = (E) =>
          par.edges.findIndex((id) => V.dist(prev.edgePts.get(id), level.cps.get(E)) <= epsilon * 3),
        i1 = pred(f.v[(j + 1) % 4]),
        i2 = pred(f.v[(j + 3) % 4])
      if (i1 < 0 || i2 < 0) throw Error('No s’ha pogut identificar la direcció UV de la cara filla.')
      const k = (i1 + 1) % 4 === i2 ? i2 : (i2 + 1) % 4 === i1 ? i1 : -1
      if (k < 0) throw Error('La cara refinada té arestes no consecutives.')
      const coords = []
      coords[j] = mid(xy[0], xy[2])
      coords[(j + 1) % 4] = mid(xy[i1], xy[(i1 + 1) % 4])
      coords[(j + 3) % 4] = mid(xy[i2], xy[(i2 + 1) % 4])
      coords[(j + 2) % 4] = xy[k]
      next.set(f.id, { i: parent.i, xy: coords })
    }
    patches.clear()
    for (const [id, c] of next) patches.set(id, c)
    size *= 2
  }
  while (size < 4) advance()
  while (size <= 64) {
    const grids = levelGrid()
    if (previous) {
      let error = 0
      for (const [j, grid] of grids.entries())
        for (let u = 0; u <= size; u++)
          for (let v = 0; v <= size; v++)
            if (u % 2 || v % 2)
              error = Math.max(
                error,
                patchDeviation(previous[j], grid[u * (size + 1) + v], u / size, v / size, tol * 0.6),
              )
      lastError = error
      if (error <= tol * 0.6) return { faces: original, vertices: base.limit, surfaces: previous, error }
    }
    if (size >= 64) break
    previous = grids.map((q) => {
      const s = gridSurface(m.r, size + 1, size + 1, q, { degreeu: 3, degreev: 3 }, true, t)
      s.setDomain(0, [0, 1])
      s.setDomain(1, [0, 1])
      return s
    })
    advance()
  }
  throw Error(
    'La conversió SubD no assoleix la tolerància amb 64 subdivisions per costat (' +
      lastError +
      '; tolerància ' +
      tol +
      ').',
  )
}
export function subdNurbs(m, g, t) {
  const sub = toNewKernel(m, g, t),
    { faces, vertices, surfaces, error } = samplePatches(m, sub, t),
    k = m.subdKernel,
    B = t(new k.Brep()),
    vs = t(B.vertices),
    es = t(B.edges),
    fs = t(B.faces),
    ls = t(B.loops),
    ts = t(B.trims),
    VIndex = new Map(),
    EIndex = new Map(),
    mark = (id) => t(vs.get(VIndex.get(id))),
    tol = m.settings.modelAbsoluteTolerance,
    q = (p) => new k.Point3d(...p)
  for (const [id, p] of vertices) VIndex.set(id, t(vs.add(q(p), tol)).vertexIndex)
  for (const [i, rec] of faces.entries()) {
    const s = surfaces[i],
      f = t(fs.add(B.addSurface(toNewKernel(m, s, t)))),
      l = t(ls.add(k.BrepLoopType.Outer, f))
    for (let j = 0; j < 4; j++) {
      const a = rec.v[j],
        b = rec.v[(j + 1) % 4],
        ek = rec.edges[j]
      if (!EIndex.has(ek)) {
        const c = t(s.isoCurve(j % 2, [0, 1, 1, 0][j]))
        if (j >= 2) c.reverse()
        const ix = B.addEdgeCurve(toNewKernel(m, c, t)),
          e = t(es.add(mark(a), mark(b), ix, tol))
        EIndex.set(ek, { id: e.edgeIndex, a })
      }
      const e = EIndex.get(ek),
        c = t(new k.LineCurve(q([...uv[j], 0]), q([...uv[(j + 1) % 4], 0])))
      c.changeDimension(2)
      const tr = t(ts.add(t(es.get(e.id)), e.a !== a, l, B.addTrimCurve(c)))
      tr.setTolerances(tol, tol)
    }
  }
  B.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!B.isValid || (sub.isSolid && !B.isSolid))
    throw Error('La conversió SubD no dona una frontera NURBS vàlida.')
  return { shape: toEditorKernel(m, B, t), error }
}
const add = V.add,
  scale = V.mul,
  avg = (ps) => scale(ps.reduce(add, [0, 0, 0]), 1 / ps.length),
  edgeKey = (a, b) => (a < b ? a + '/' + b : b + '/' + a)
function classicLevel(input) {
  const { faces, cps, creases, cornersSet } = input,
    edge = new Map(),
    links = new Map([...cps.keys()].map((id) => [id, { near: new Set(), faces: [], creases: [] }])),
    get = (id) => cps.get(id),
    edgePts = new Map(),
    limit = new Map(),
    smooth = new Map(),
    eMap = new Map()
  for (const f of faces) {
    f.center = avg(f.v.map(get))
    for (let j = 0; j < f.v.length; j++) {
      const a = f.v[j],
        b = f.v[(j + 1) % f.v.length],
        k = f.edges[j]
      if (!edge.has(k)) edge.set(k, { a, b, faces: [] })
      edge.get(k).faces.push(f)
      eMap.set(edgeKey(a, b), k)
      links.get(a).near.add(b)
      links.get(b).near.add(a)
      links.get(a).faces.push([f, j])
    }
  }
  for (const [k, e] of edge) {
    if (e.faces.length > 2) throw Error('El SubD conté arestes no manifold.')
    if (e.faces.length === 1 || creases.has(k)) {
      edgePts.set(k, mid(get(e.a), get(e.b)))
      links.get(e.a).creases.push(e.b)
      links.get(e.b).creases.push(e.a)
    } else edgePts.set(k, avg([get(e.a), get(e.b), e.faces[0].center, e.faces[1].center]))
  }
  for (const [i, s] of links) {
    const p = get(i),
      n = s.near.size,
      neigh = [...s.near].map(get)
    if (!n) throw Error('El SubD conté un vèrtex aïllat.')
    if (s.creases.length >= 3 || cornersSet.has(i)) {
      smooth.set(i, p)
      limit.set(i, p)
    } else if (s.creases.length === 2) {
      const sum = add(get(s.creases[0]), get(s.creases[1]))
      smooth.set(i, scale(add(scale(p, 6), sum), 1 / 8))
      limit.set(i, scale(add(scale(p, 4), sum), 1 / 6))
    } else {
      const F = avg(s.faces.map(([f]) => f.center)),
        neighbors = avg(neigh)
      smooth.set(i, scale(add(add(F, neighbors), scale(p, n - 2)), 1 / n))
      limit.set(
        i,
        s.faces.every(([f]) => f.v.length === 4)
          ? scale(
              add(
                add(scale(p, n * n), scale(neighbors, 4 * n)),
                s.faces.map(([f, j]) => get(f.v[(j + 2) % 4])).reduce(add, [0, 0, 0]),
              ),
              1 / (n * (n + 5)),
            )
          : p,
      )
    }
  }
  return { ...input, faces, cps, limit, edgePts, smooth, eMap }
}
function classicRefine(L) {
  const cps = new Map(),
    faces = [],
    creases = new Set(),
    cornersSet = new Set(),
    olds = new Map(),
    eids = new Map(),
    add = (p) => {
      const id = cps.size + 1
      cps.set(id, p)
      return id
    },
    edgeIds = new Map(),
    edge = (a, b) => {
      const q = edgeKey(a, b)
      if (!edgeIds.has(q)) edgeIds.set(q, edgeIds.size + 1)
      return edgeIds.get(q)
    }
  for (const [i, v] of L.smooth) {
    const id = add(v)
    olds.set(i, id)
    if (L.cornersSet.has(i)) cornersSet.add(id)
  }
  for (const [k, p] of L.edgePts) eids.set(k, add(p))
  for (const f of L.faces) {
    const c = add(f.center)
    for (let j = 0; j < f.v.length; j++) {
      const i = (j + f.v.length - 1) % f.v.length,
        v = [olds.get(f.v[j]), eids.get(f.edges[j]), c, eids.get(f.edges[i])],
        edges = v.map((a, k) => edge(a, v[(k + 1) % 4]))
      if (L.creases.has(f.edges[j])) creases.add(edges[0])
      if (L.creases.has(f.edges[i])) creases.add(edges[3])
      faces.push({ id: faces.length + 1, v, edges })
    }
  }
  return classicLevel({ faces, cps, creases, cornersSet, sharp: new Set() })
}
