import { V, planes } from './math.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { asBoundary, nearestObject } from './cad-intersections.js'
import { bestPlane } from './cad-conics.js'
import { meshFromPoly } from './cad-polyhedral.js'
import { curveLengthMap } from './graph-curves.js'
const yes = ['yes', 'no'],
  P = (label) => ({ type: 'point', label }),
  N = (label) => ({ type: 'number', label, measure: 'factor' }),
  options = { type: 'confirm', optional: true, label: 'Indica les opcions i prem Retorn' },
  cfg = (label, args = [], min = 1) => [label, 'Edició geomètrica', args, min]
export const pointEditCommands = {
  Smooth: cfg('Suavitza les posicions de control', [options]),
  AlignVertices: cfg('Alinea vèrtexs per proximitat', [options]),
  MeshFromLines: cfg('Construeix malles des de regions de línies', [options], 3),
  RebuildMesh: cfg('Reconstrueix els canals i les normals de la malla', [options]),
  PointCloud: cfg('Crea un núvol a partir dels punts', [options]),
  PointCloudAdd: cfg('Afegeix punts al núvol', [
    { type: 'objects', label: 'Selecciona els punts per afegir i prem Retorn' },
  ]),
  PointCloudRemove: cfg('Extreu punts individuals del núvol', [
    { type: 'polyline', minimum: 1, label: 'Clica els punts del núvol i prem Retorn' },
  ]),
  PointDeviation: cfg('Mesura la desviació dels punts', [
    { type: 'objects', label: 'Selecciona els objectes de comparació' },
  ]),
  SetPt: cfg('Estableix coordenades dels punts de control', [P('Posició de referència')]),
}
export const pointVariants = {
  'pointcloud add': 'PointCloudAdd',
  'pointcloud remove': 'PointCloudRemove',
}
export function pointEditOption(cmd, s) {
  if (!Object.hasOwn(pointEditCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    x = Number(v),
    switches = {
      Smooth: ['smoothx', 'smoothy', 'smoothz', 'fixboundaries'],
      AlignVertices: ['averageverticestoadjust', 'onlynakeds'],
      MeshFromLines: ['deleteinput', 'currentlayer'],
      RebuildMesh: ['preservetexturecoordinates', 'preservevertexcolors'],
      PointCloud: ['deleteinput'],
      PointCloudAdd: ['deleteinput'],
      PointDeviation: ['createlines'],
      SetPt: ['x', 'y', 'z'],
    }
  if (switches[cmd]?.includes(key) && yes.includes(value)) return { key, value }
  if (['Smooth', 'SetPt'].includes(cmd) && key === 'coordinates' && ['world', 'cplane'].includes(value))
    return { key, value }
  if (
    (cmd === 'Smooth' && key === 'smoothfactor' && Number.isFinite(x) && Math.abs(x) <= 10) ||
    (cmd === 'Smooth' &&
      ['steps', 'numberofsteps'].includes(key) &&
      Number.isInteger(x) &&
      x >= 1 &&
      x <= 100) ||
    (cmd === 'AlignVertices' && key === 'distancetoadjust' && x > 0 && Number.isFinite(x)) ||
    (cmd === 'MeshFromLines' && key === 'maxsidesperface' && Number.isInteger(x) && x >= 3 && x <= 12)
  )
    return { key, value: x }
  throw Error('Opció d’edició de punts invàlida.')
}
const avg = (a) => V.mul(a.reduce(V.add, [0, 0, 0]), 1 / a.length),
  point = (p) => [p.X, p.Y, p.Z],
  ek = (a, b) => (a < b ? a + '/' + b : b + '/' + a)
function lattice(m, g, t) {
  const r = m.r,
    pts = [],
    adj = [],
    boundary = new Set()
  function add(p) {
    pts.push(p)
    adj.push(new Set())
    return pts.length - 1
  }
  function link(a, b) {
    adj[a].add(b)
    adj[b].add(a)
  }
  function wire(rows) {
    const each = new Map()
    for (const row of rows)
      for (let i = 0; i < row.length; i++) {
        const a = row[i],
          b = row[(i + 1) % row.length],
          k = ek(a, b)
        link(a, b)
        each.set(k, each.has(k) ? null : [a, b])
      }
    for (const ab of each.values()) if (ab) ab.forEach((v) => boundary.add(v))
  }
  let out,
    store,
    seal = () => out
  if (g instanceof r.Point) {
    add(g.location)
    out = t(g.duplicate())
    store = (i, p) => {
      out.location = p
    }
  } else if (g instanceof r.PointCloud) {
    out = t(g.duplicate())
    g.getPoints().forEach(add)
    store = (i, p) => {
      const v = t(out.get(i))
      v.location = p
    }
  } else if (g instanceof r.Mesh) {
    out = t(g.duplicate())
    const v = t(out.vertices()),
      f = t(out.faces())
    for (let i = 0; i < v.count; i++) add(v.get(i))
    wire(
      Array.from({ length: f.count }, (_, i) => {
        const q = f.get(i)
        return q[2] === q[3] ? q.slice(0, 3) : q
      }),
    )
    store = (i, q) => v.set(i, q)
    seal = () => {
      t(out.normals()).computeNormals()
      return out
    }
  } else if (g instanceof r.SubD) {
    const k = m.subdKernel,
      q = toNewKernel(m, g, t),
      vs = t(q.vertices),
      fs = t(q.faces),
      map = new Map(),
      real = []
    for (const v of vs) {
      try {
        map.set(v.id, add(point(v.controlNetPoint)))
        real.push(v.id)
      } finally {
        v.delete()
      }
    }
    const faces = []
    for (const f of fs) {
      try {
        faces.push(
          Array.from({ length: f.vertexCount }, (_, i) => {
            const v = f.vertexAt(i)
            try {
              return map.get(v.id)
            } finally {
              v.delete()
            }
          }),
        )
      } finally {
        f.delete()
      }
    }
    wire(faces)
    store = (i, p) => {
      const v = vs.find(real[i])
      try {
        if (!v.setControlNetPoint(new k.Point3d(...p), false))
          throw Error('No s’ha pogut editar el vèrtex SubD.')
      } finally {
        v.delete()
      }
    }
    seal = () => {
      q.clearEvaluationCache()
      return toEditorKernel(m, q, t)
    }
  } else if (g instanceof r.Curve) {
    out = t(g.toNurbsCurve())
    const cv = t(out.points()),
      weights = []
    for (let i = 0; i < cv.count; i++) {
      const h = cv.get(i),
        w = h[3]
      weights.push(w)
      add(h.slice(0, 3).map((v) => v / w))
      if (i) link(i - 1, i)
    }
    if (g.isClosed) {
      link(0, cv.count - 2)
      link(1, cv.count - 1)
    } else {
      boundary.add(0)
      boundary.add(cv.count - 1)
    }
    store = (i, p) => cv.set(i, [...p.map((v) => v * weights[i]), weights[i]])
  } else {
    const b = asBoundary(m, g, t)
    if (!b || !b.isSurface || t(b.faces()).count !== 1)
      throw Error('Selecciona una superfície sense retalls, una corba, una malla, un SubD o punts.')
    out = t(t(t(b.faces()).get(0)).toNurbsSurface())
    const cv = t(out.points()),
      weights = [],
      nv = cv.countV
    for (let i = 0; i < cv.countU; i++)
      for (let j = 0; j < nv; j++) {
        const h = cv.get(i, j),
          w = h[3],
          id = add(h.slice(0, 3).map((v) => v / w))
        weights.push(w)
        if (i) link(id, id - nv)
        if (j) link(id, id - 1)
        if (!i || !j || i === cv.countU - 1 || j === nv - 1) boundary.add(id)
      }
    store = (id, p) =>
      cv.set(Math.floor(id / nv), id % nv, [...p.map((v) => v * weights[id]), weights[id]])
  }
  return { pts, adj, boundary, store, seal }
}
function smooth(grid, o, axes) {
  const ax = o.coordinates === 'cplane' ? axes : planes.Top,
    flags = [o.smoothx, o.smoothy, o.smoothz].map((v) => v !== 'no'),
    basis = [ax.x, ax.y, ax.n]
  let pts = grid.pts
  for (let k = 0; k < (o.numberofsteps ?? o.steps ?? 1); k++)
    pts = pts.map((p, i) => {
      if (!grid.adj[i].size || (o.fixboundaries !== 'no' && grid.boundary.has(i))) return p
      const mean = avg([...grid.adj[i]].map((k) => pts[k])),
        d = V.sub(mean, p),
        v = basis.map((a, j) => V.mul(a, flags[j] ? V.dot(d, a) : 0)).reduce(V.add, [0, 0, 0])
      return V.add(p, V.mul(v, o.smoothfactor ?? 0.5))
    })
  return pts
}
function clusters(items, d) {
  const cells = new Map(),
    root = items.map((_, i) => i),
    own = (i) => {
      while (root[i] !== i) {
        root[i] = root[root[i]]
        i = root[i]
      }
      return i
    }
  items.forEach(({ p }, i) => {
    const base = p.map((v) => Math.floor(v / d))
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const list = cells.get([base[0] + x, base[1] + y, base[2] + z].join('/'))
          if (list) for (const j of list) if (V.dist(p, items[j].p) <= d) root[own(i)] = own(j)
        }
    const k = base.join('/')
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k).push(i)
  })
  const sets = new Map()
  items.forEach((q, i) => {
    const k = own(i)
    if (!sets.has(k)) sets.set(k, [])
    sets.get(k).push(q)
  })
  return [...sets.values()]
}
function edit(m, cmd, ids, args, o, axes, t) {
  m.editable(ids)
  const layers = ids.map((id) => {
    const obj = t(m.objects.findId(id)),
      g = t(obj.geometry())
    if (cmd === 'Smooth' && (g instanceof m.r.Point || g instanceof m.r.PointCloud))
      throw Error('El suavitzat necessita controls o vèrtexs connectats.')
    return { id, attr: t(obj.attributes()), grid: lattice(m, g, t) }
  })
  if (cmd === 'AlignVertices') {
    const pts = layers.flatMap(({ grid }) =>
      grid.pts
        .map((p, i) => ({ grid, p, i }))
        .filter((h) => o.onlynakeds !== 'yes' || !grid.adj[h.i].size || grid.boundary.has(h.i)),
    )
    let moved = 0
    for (const group of clusters(pts, o.distancetoadjust ?? m.settings.modelAbsoluteTolerance)) {
      if (group.length < 2) continue
      const v = o.averageverticestoadjust === 'yes' ? avg(group.map((x) => x.p)) : group[0].p
      for (const item of group) {
        if (V.dist(item.p, v) > 1e-13) {
          item.grid.store(item.i, v)
          moved++
        }
      }
    }
    if (!moved) throw Error('Cap parella de vèrtexs necessita ajust dins la distància indicada.')
  } else
    for (const { grid } of layers) {
      if (cmd === 'Smooth') smooth(grid, o, axes).forEach((p, i) => grid.store(i, p))
      else {
        const ax = o.coordinates === 'cplane' ? axes : planes.Top,
          dirs = [ax.x, ax.y, ax.n],
          chosen = [o.x, o.y, o.z].map((v) => v !== 'no')
        grid.pts.forEach((p, i) => {
          const d = V.sub(args[0], p),
            offset = dirs.map((v, j) => V.mul(v, chosen[j] ? V.dot(v, d) : 0)).reduce(V.add, [0, 0, 0])
          grid.store(i, V.add(p, offset))
        })
      }
    }
  return layers.map(({ grid, attr, id }) => {
    const out = grid.seal()
    if (!out.isValid) throw Error('El canvi generaria geometria invàlida.')
    m.objects.delete(id)
    return m.checkId(m.objects.add(out, attr))
  })
}
function linesMesh(m, ids, o, t) {
  const tol = m.settings.modelAbsoluteTolerance,
    pts = [],
    index = (p) => {
      const i = pts.findIndex((v) => V.dist(p, v) <= tol)
      return i < 0 ? pts.push(p) - 1 : i
    },
    edges = ids.map((id) =>
      m.withObject(id, (g) => {
        if (!(g instanceof m.r.Curve) || !g.isLinear(tol * 0.01) || g.spanCount !== 1)
          throw Error('Selecciona només segments de recta individuals.')
        return [index(g.pointAtStart), index(g.pointAtEnd)]
      }),
    ),
    adj = pts.map(() => new Set())
  edges.forEach(([a, b]) => {
    if (a !== b) {
      adj[a].add(b)
      adj[b].add(a)
    }
  })
  const found = new Map(),
    max = o.maxsidesperface ?? 4
  let visited = 0
  function walk(path) {
    if (++visited > 1200000)
      throw Error('La xarxa de segments conté massa cicles per al límit de costats.')
    const first = path[0],
      last = path.at(-1)
    for (const next of adj[last]) {
      if (next === first && path.length >= 3) {
        const n = path.length
        if (path[1] > last) continue
        if (
          path.some((a, i) =>
            path.some((b, j) => j > i + 1 && !(i === 0 && j === n - 1) && adj[a].has(b)),
          )
        )
          continue
        const q = path.map((i) => pts[i])
        let f
        try {
          f = bestPlane(q)
        } catch {
          continue
        }
        if (q.some((p) => Math.abs(V.dot(V.sub(p, f.o), f.n)) > tol)) continue
        found.set(path.join('/'), [...path])
      } else if (next > first && !path.includes(next) && path.length < max) walk([...path, next])
    }
  }
  for (let i = 0; i < pts.length; i++) walk([i])
  const faces = [...found.values()]
  if (!faces.length) throw Error('Els segments no delimiten cap cara plana.')
  const seen = new Map(),
    incident = faces.map(() => [])
  faces.forEach((row, i) =>
    row.forEach((a, j) => {
      const b = row[(j + 1) % row.length],
        k = ek(a, b),
        other = seen.get(k)
      if (other) {
        if (other.length > 2) throw Error('Més de dues regions comparteixen la mateixa aresta.')
        incident[i].push([other[0], other[1] === a])
        incident[other[0]].push([i, other[1] === a])
        other.push(i)
      } else seen.set(k, [i, a])
    }),
  )
  const sign = new Map()
  for (let i = 0; i < faces.length; i++) {
    if (sign.has(i)) continue
    sign.set(i, false)
    const q = [i]
    for (let j = 0; j < q.length; j++)
      for (const [b, same] of incident[q[j]]) {
        const expected = sign.get(q[j]) !== same
        if (!sign.has(b)) {
          sign.set(b, expected)
          q.push(b)
        } else if (sign.get(b) !== expected) throw Error('Les regions no formen una malla orientable.')
      }
  }
  faces.forEach((r, i) => {
    if (sign.get(i)) r.reverse()
  })
  const g = meshFromPoly(m, { pts, faces: faces.map((r) => [r]) }, t),
    attr = t(m.attr('Malla des de línies'))
  if (o.currentlayer === 'no') attr.layerIndex = m.withObject(ids[0], (g, a) => a.layerIndex)
  if (o.deleteinput === 'yes') {
    m.editable(ids)
    ids.forEach((id) => m.objects.delete(id))
  }
  return [m.checkId(m.objects.addMesh(g, attr))]
}
function rebuildMesh(m, id, o) {
  return m.withObject(id, (g, a, t) => {
    const r = m.r
    if (!(g instanceof r.Mesh)) throw Error('Selecciona malles.')
    const out = t(new r.Mesh()),
      vs = t(g.vertices()),
      Vx = t(out.vertices()),
      fs = t(g.faces()),
      Fx = t(out.faces())
    for (let i = 0; i < vs.count; i++) Vx.add(...vs.get(i))
    for (let i = 0; i < fs.count; i++) {
      const q = fs.get(i)
      if (q[2] === q[3]) Fx.addTriFace(...q.slice(0, 3))
      else Fx.addQuadFace(...q)
    }
    if (o.preservetexturecoordinates === 'yes') {
      const src = t(g.textureCoordinates()),
        uv = t(out.textureCoordinates())
      for (let i = 0; i < src.count; i++) uv.add(...src.get(i))
    }
    if (o.preservevertexcolors === 'yes') {
      const src = t(g.vertexColors()),
        cv = t(out.vertexColors())
      for (let i = 0; i < src.count; i++) {
        const c = src.get(i)
        cv.add(c.r, c.g, c.b)
      }
    }
    t(out.normals()).computeNormals()
    if (!out.isValid) throw Error('Les cares de la malla no són vàlides.')
    m.objects.delete(id)
    return m.checkId(m.objects.addMesh(out, a))
  })
}
function points(m, id) {
  return m.withObject(id, (g) => {
    if (g instanceof m.r.Point) return [g.location]
    if (g instanceof m.r.PointCloud) return g.getPoints()
    throw Error('Selecciona punts o núvols de punts.')
  })
}
function cloud(m, cmd, ids, args, o, t) {
  const r = m.r,
    make = cmd === 'PointCloud',
    all = make ? ids : args[0]
  if (!make && ids.length !== 1) throw Error('Selecciona un únic núvol.')
  return m.withObject(ids[0], (src, attr, k) => {
    if (!make && !(src instanceof r.PointCloud)) throw Error('El primer objecte ha de ser un núvol.')
    const out = make ? k(new r.PointCloud()) : k(src.duplicate()),
      newIds = []
    if (cmd === 'PointCloudRemove') {
      const orig = out.getPoints(),
        pick = new Set()
      for (const p of args[0]) {
        let best = 0
        for (let i = 1; i < orig.length; i++) if (V.dist(p, orig[i]) < V.dist(p, orig[best])) best = i
        pick.add(best)
      }
      if (pick.size === orig.length) throw Error('Cal conservar almenys un punt al núvol.')
      for (const i of [...pick].sort((a, b) => b - a)) {
        newIds.push(m.make('Point', [orig[i]]))
        out.removeAt(i)
      }
    } else
      for (const id of all)
        m.withObject(id, (g, a) => {
          if (g instanceof r.Point) out.add(g.location)
          else if (g instanceof r.PointCloud) out.merge(g)
          else throw Error('Selecciona punts o núvols de punts.')
        })
    if (cmd !== 'PointCloudRemove' && o.deleteinput !== 'no') {
      m.editable(all)
      all.forEach((id) => m.objects.delete(id))
    }
    if (!make) {
      m.editable(ids)
      m.objects.delete(ids[0])
    }
    return [
      m.checkId(m.objects.addPointCloud(out, make ? k(m.attr('Núvol de punts')) : attr)),
      ...newIds,
    ]
  })
}
export function executePointEdit(m, cmd, ids, args, axes, o = {}) {
  return m.withObject(ids[0], (_, __, t) => {
    if (['Smooth', 'AlignVertices', 'SetPt'].includes(cmd)) return edit(m, cmd, ids, args, o, axes, t)
    if (cmd === 'MeshFromLines') return linesMesh(m, ids, o, t)
    if (cmd === 'RebuildMesh') {
      m.editable(ids)
      return ids.map((id) => rebuildMesh(m, id, o))
    }
    if (cmd !== 'PointDeviation') return cloud(m, cmd, ids, args, o, t)
    const pts = ids.flatMap((id) => points(m, id))
    if (pts.length * args[0].length > 150000) throw Error('Hi ha massa comparacions.')
    const vals = [],
      out = []
    for (const p of pts) {
      const q = args[0]
        .map((id) => nearestObject(m, id, p))
        .reduce((a, b) => (V.dist(a, p) < V.dist(b, p) ? a : b))
      vals.push(V.dist(p, q))
      if (o.createlines === 'yes' && V.dist(p, q) > 1e-9) out.push(m.make('Line', [p, q]))
    }
    const min = vals.reduce((a, b) => Math.min(a, b)),
      max = vals.reduce((a, b) => Math.max(a, b)),
      mean = vals.reduce((a, b) => a + b, 0) / vals.length
    return {
      ids: out,
      message:
        'Desviació de ' +
        vals.length +
        ' punts · mínim ' +
        min.toPrecision(5) +
        ' · màxim ' +
        max.toPrecision(5) +
        ' · mitjana ' +
        mean.toPrecision(5) +
        ' ' +
        m.units,
    }
  })
}
