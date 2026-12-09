import { toNewKernel } from './cad-kernel-bridge.js'
import { owned } from './model.js'
import { V } from './math.js'
import { sampleCurve } from './display.js'
const spec = (label, args = [], min = 0) => [label, 'Anàlisi', args, min]
const edgePrompt = {
  type: 'confirm',
  label: 'Tipus de vora (Edges=All, Naked o NonManifold), o Retorn',
  optional: true,
}
export const overlayCommands = {
  ShowEdges: spec('Mostra les vores', [edgePrompt], 1),
  ShowEdgesOff: spec('Amaga les vores analitzades'),
  ShowDir: spec('Mostra les direccions', [], 1),
  ShowDirOff: spec('Amaga les direccions'),
  ShowEnds: spec('Mostra els extrems oberts', [], 1),
  ShowEndsOff: spec('Amaga els extrems'),
  CurvatureGraph: spec('Pinta de curvatura', [], 1),
  CurvatureGraphOff: spec('Amaga la pinta de curvatura'),
  EditPtOn: spec('Mostra els punts d’edició de les corbes', [], 1),
  ZoomNakedAll: spec('Enquadra totes les vores nues'),
  ZoomNakedCurrent: spec('Enquadra la vora nua actual'),
  ZoomNakedNext: spec('Vora nua següent'),
  ZoomNakedPrevious: spec('Vora nua anterior'),
  ZoomNakedMark: spec('Enquadra i marca les vores nues', [], 1),
}
export const overlayVariants = {
  'zoomnaked all': 'ZoomNakedAll',
  'zoomnaked current': 'ZoomNakedCurrent',
  'zoomnaked next': 'ZoomNakedNext',
  'zoomnaked previous': 'ZoomNakedPrevious',
  'zoomnaked pause all mark enter': 'ZoomNakedMark',
}
export function overlayOption(cmd, token) {
  if (cmd !== 'ShowEdges' || !token.includes('=')) return null
  const m = /^_?edges=_?(all|naked|nonmanifold)$/i.exec(token)
  if (!m) throw Error('Tria Edges=All, Naked o NonManifold.')
  return { key: 'edges', value: m[1].toLowerCase() }
}
const hot = '#ff3892',
  cyan = '#00b4db',
  green = '#55bd61',
  orange = '#f49a15'
const key = (p) => p.join(','),
  unit = (x) => {
    const n = Math.hypot(...x)
    return n > 1e-12 ? V.mul(x, 1 / n) : null
  }
function addArrow(list, p, d, scale, color) {
  const n = unit(d)
  if (!n) return
  const end = V.add(p, V.mul(n, scale)),
    back = V.mul(n, -scale * 0.31),
    cross = unit(V.cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0])),
    side = V.mul(cross, scale * 0.13)
  list.push(
    { points: [p, end], color },
    { points: [V.add(end, V.add(back, side)), end, V.add(end, V.sub(back, side))], color },
  )
}
function surfaceOf(m, g, t) {
  const r = m.r
  if (g instanceof r.Brep) return g
  if (g instanceof r.Extrusion) return t(g.toBrep(true))
  if (g instanceof r.Surface) return t(r.Brep.createFromSurface(g))
  return null
}
function meshEdges(mesh, t) {
  const v = t(mesh.vertices()),
    f = t(mesh.faces()),
    p = Array.from({ length: v.count }, (_, i) => v.get(i)),
    table = new Map()
  for (let i = 0; i < f.count; i++) {
    const row = f.get(i)
    if (row[3] === row[2]) row.pop()
    for (let j = 0; j < row.length; j++) {
      const a = row[j],
        b = row[(j + 1) % row.length],
        k = [key(p[a]), key(p[b])].sort().join('|')
      let e = table.get(k)
      if (!e) {
        e = { points: [p[a], p[b]], count: 0, indices: new Set() }
        table.set(k, e)
      }
      e.count++
      e.indices.add(Math.min(a, b) + '/' + Math.max(a, b))
    }
  }
  return [...table.values()].map((e) => ({ ...e, unwelded: e.indices.size > 1 }))
}
function edgesOf(m, g, t) {
  const r = m.r,
    brep = surfaceOf(m, g, t)
  if (brep) {
    const edges = t(brep.edges())
    return Array.from({ length: edges.count }, (_, i) => {
      const e = t(edges.get(i))
      return { points: sampleCurve(e), count: e.trimCount }
    })
  }
  if (g instanceof r.Mesh)
    return meshEdges(g, t).map((e) => ({ ...e, showAll: e.count === 1 || e.unwelded }))
  if (g instanceof r.SubD) {
    const sub = toNewKernel(m, g, t),
      out = [],
      edges = t(sub.edges),
      at = (v) => {
        const p = v.surfacePoint()
        return [p.X, p.Y, p.Z]
      }
    for (const edge of edges) {
      try {
        const a = t(edge.vertexFrom),
          b = t(edge.vertexTo)
        out.push({
          points: [at(a), at(b)],
          count: edge.faceCount,
          showAll: edge.faceCount === 1 || edge.isCrease || edge.isSharp,
        })
      } finally {
        edge.delete()
      }
    }
    return out
  }
  throw Error('Selecciona superfícies, polisuperfícies, malles o SubD.')
}
function comb(paths, c, size) {
  const [lo, hi] = c.domain,
    ridge = []
  for (let i = 0; i <= 36; i++) {
    const u = lo + ((hi - lo) * i) / 36,
      p = c.pointAt(u),
      v = c.curvatureAt(u)
    if (!v.every(Number.isFinite)) continue
    const end = V.add(p, V.mul(v, -size * size * 4))
    paths.push({ points: [p, end], color: green })
    ridge.push(end)
  }
  if (ridge.length > 1) paths.push({ points: ridge, color: green })
}
function greaseCurve(g, t) {
  const c = t(g.toNurbsCurve()),
    cv = t(c.points()),
    seen = new Set(),
    list = []
  if (cv.count > 256)
    throw Error('Els punts d’edició interactius admeten fins a 256 controls per corba.')
  for (let i = 0; i < cv.count; i++) {
    let u = c.grevilleParameter(i)
    const [a, b] = c.domain
    while (u < a && c.isPeriodic) u += b - a
    while (u > b && c.isPeriodic) u -= b - a
    u = Math.max(a, Math.min(b, u))
    const p = c.pointAt(u),
      k = key(p.map((n) => Number(n.toPrecision(12))))
    if (c.isClosed && seen.has(k)) continue
    seen.add(k)
    list.push({ index: i, u, p })
  }
  return { c, cv, list }
}
function linearSolve(a, b) {
  const n = a.length
  for (let i = 0; i < n; i++) {
    let k = i
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[k][i])) k = j
    if (Math.abs(a[k][i]) < 1e-10) throw Error('La corba té punts d’edició dependents.')
    ;[a[i], a[k]] = [a[k], a[i]]
    ;[b[i], b[k]] = [b[k], b[i]]
    const q = a[i][i]
    for (let k = i; k < n; k++) a[i][k] /= q
    b[i] /= q
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const s = a[j][i]
        if (!s) continue
        for (let k = i; k < n; k++) a[j][k] -= s * a[i][k]
        b[j] -= s * b[i]
      }
  }
  return b
}
function moveEdit(m, id, index, p) {
  return m.withObject(id, (g, attr, t) => {
    if (!(g instanceof m.r.Curve)) throw Error('Selecciona un punt d’edició de corba.')
    const { c, cv, list } = greaseCurve(g, t),
      at = list.find((a) => a.index === index)
    if (!at || !p.every(Number.isFinite)) throw Error('Punt d’edició invàlid.')
    const groups = [],
      byPoint = new Map(),
      coords = Array.from({ length: cv.count }, (_, i) => cv.get(i))
    for (let i = 0; i < cv.count; i++) {
      const k = c.isClosed ? key(coords[i]) : String(i)
      if (!byPoint.has(k)) {
        byPoint.set(k, groups.length)
        groups.push([])
      }
      groups[byPoint.get(k)].push(i)
    }
    if (groups.length !== list.length)
      throw Error('Aquesta corba periòdica requereix una edició de controls especialitzada.')
    // Evaluate the actual rational basis with the original weights and knot vector.
    const basis = t(c.duplicate()),
      control = t(basis.points())
    for (let i = 0; i < cv.count; i++) control.set(i, [0, 0, 0, coords[i][3]])
    const a = list.map(() => new Float64Array(groups.length))
    for (let j = 0; j < groups.length; j++) {
      for (const i of groups[j]) control.set(i, [coords[i][3], 0, 0, coords[i][3]])
      for (let k = 0; k < list.length; k++) a[k][j] = basis.pointAt(list[k].u)[0]
      for (const i of groups[j]) control.set(i, [0, 0, 0, coords[i][3]])
    }
    const coeffs = linearSolve(
        a,
        list.map((v) => Number(v === at)),
      ),
      delta = V.sub(p, at.p)
    for (let j = 0; j < groups.length; j++)
      for (const i of groups[j]) {
        const [x, y, z, w] = coords[i],
          d = V.mul(delta, w * coeffs[j])
        cv.set(i, [x + d[0], y + d[1], z + d[2], w])
      }
    if (!c.isValid || V.dist(c.pointAt(at.u), p) > Math.max(1e-6, m.settings.modelAbsoluteTolerance))
      throw Error('No s’ha pogut validar la corba editada.')
    m.objects.delete(id)
    if (m.checkId(m.objects.addCurve(c, attr)) !== id)
      throw Error('No s’ha conservat la identitat de la corba.')
    return id
  })
}
export class CadOverlay {
  constructor(model) {
    this.m = model
    this.modes = new Map()
    this.edgeIds = []
    this.index = 0
    this.invalidate()
  }
  clearGrips() {
    this.modes.delete('EditPtOn')
    this.invalidate()
  }
  invalidate() {
    this.cache = null
  }
  apply(cmd, ids = [], args = [], opts = {}) {
    if (!Object.hasOwn(overlayCommands, cmd)) return { handled: false }
    if (cmd.startsWith('ZoomNaked')) {
      if ((ids.length && cmd === 'ZoomNakedMark') || !this.edgeIds.length)
        this.edgeIds = ids.length
          ? [...ids]
          : this.m
              .entries()
              .filter(
                (e) => e.visible && ['Mesh', 'Brep', 'Surface', 'Extrusion', 'SubD'].includes(e.kind),
              )
              .map((e) => e.id)
      const naked = this.edgeIds.flatMap((id) =>
        this.m.withObject(id, (g, a, t) => edgesOf(this.m, g, t).filter((e) => e.count === 1)),
      )
      if (!naked.length) throw Error('La selecció no conté vores nues.')
      this.index =
        (((this.index + (cmd === 'ZoomNakedNext' ? 1 : cmd === 'ZoomNakedPrevious' ? -1 : 0)) %
          naked.length) +
          naked.length) %
        naked.length
      const edges = cmd === 'ZoomNakedAll' || cmd === 'ZoomNakedMark' ? naked : [naked[this.index]],
        focus = edges.flatMap((e) => e.points)
      if (cmd === 'ZoomNakedMark')
        this.m.change(() => {
          const seen = new Set()
          for (const e of naked)
            for (const p of [e.points[0], e.points.at(-1)])
              if (!seen.has(key(p))) {
                this.m.make('Point', [p])
                seen.add(key(p))
              }
        })
      this.invalidate()
      return { handled: true, focus }
    }
    const mode = cmd.replace(/Off$/, '')
    if (cmd.endsWith('Off')) this.modes.delete(mode)
    else {
      if (!ids.length) throw Error('Selecciona objectes per a l’anàlisi.')
      for (const id of ids)
        this.m.withObject(id, (g, a, t) => {
          const r = this.m.r,
            isCurve = g instanceof r.Curve,
            face = g instanceof r.Surface || g instanceof r.Brep || g instanceof r.Extrusion,
            mesh = g instanceof r.Mesh,
            sub = g instanceof r.SubD
          const valid =
            cmd === 'ShowEdges'
              ? face || mesh || sub
              : cmd === 'ShowDir'
                ? isCurve || face || mesh
                : cmd === 'CurvatureGraph'
                  ? isCurve || face
                  : isCurve
          if (!valid) throw Error('L’objecte seleccionat no és compatible amb aquesta anàlisi.')
          if (cmd === 'EditPtOn') greaseCurve(g, t)
        })
      if (cmd === 'ShowEdges') {
        this.edgeIds = [...ids]
        this.index = 0
      }
      this.modes.set(mode, { ids: new Set([...(this.modes.get(mode)?.ids || []), ...ids]), opts })
    }
    this.invalidate()
    return { handled: true }
  }
  moveGrip(grip, p) {
    if (grip?.kind !== 'edit') throw Error('Punt d’edició desconegut.')
    this.m.editable([grip.id])
    const id = this.m.change(() => moveEdit(this.m, grip.id, grip.index, p))
    this.invalidate()
    return [id]
  }
  geometry() {
    const m = this.m
    if (this.cache?.doc === m.doc && this.cache.revision === m.revision) return this.cache.data
    const paths = [],
      points = [],
      visible = new Set(
        m
          .entries()
          .filter((e) => e.visible)
          .map((e) => e.id),
      )
    for (const [mode, value] of this.modes)
      for (const id of value.ids)
        if (visible.has(id))
          m.withObject(id, (g, a, t) => {
            const size = Math.max(0.001, V.dist(g.getBoundingBox().min, g.getBoundingBox().max) * 0.08)
            if (mode === 'CurvatureGraph') {
              if (g instanceof m.r.Curve) comb(paths, g, size)
              else {
                const b = surfaceOf(m, g, t)
                if (b) {
                  const faces = t(b.faces())
                  for (let i = 0; i < faces.count; i++) {
                    const f = t(faces.get(i))
                    for (const d of [0, 1]) {
                      const [a, b] = f.domain(1 - d)
                      for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
                        const crv = t(f.isoCurve(d, a + (b - a) * fraction))
                        if (crv?.isValid) comb(paths, crv, size)
                      }
                    }
                  }
                }
              }
              return
            }
            if (mode === 'ShowEdges') {
              for (const edge of edgesOf(m, g, t)) {
                const match = value.opts.edges || 'all'
                if (
                  (match === 'all' && edge.showAll === false) ||
                  (match === 'naked' && edge.count !== 1) ||
                  (match === 'nonmanifold' && edge.count <= 2)
                )
                  continue
                paths.push({ points: edge.points, color: hot })
                for (const p of [edge.points[0], edge.points.at(-1)]) points.push({ p, color: hot })
              }
              return
            }
            if (g instanceof m.r.Curve) {
              if (mode === 'ShowEnds') {
                if (!g.isClosed)
                  for (const p of [g.pointAtStart, g.pointAtEnd]) points.push({ p, color: hot })
                return
              }
              if (mode === 'EditPtOn') {
                for (const v of greaseCurve(g, t).list)
                  points.push({ p: v.p, color: orange, grip: { id, index: v.index, kind: 'edit' } })
                return
              }
              if (mode === 'ShowDir') {
                const [lo, hi] = g.domain
                for (let i = 0; i <= 4; i++) {
                  const u = lo + ((hi - lo) * i) / 4
                  addArrow(paths, g.pointAt(u), g.tangentAt(u), size, cyan)
                }
              }
              return
            }
            if (mode === 'ShowDir') {
              const b = surfaceOf(m, g, t)
              if (b) {
                const fs = t(b.faces())
                for (let i = 0; i < fs.count; i++) {
                  const f = t(fs.get(i)),
                    u = f.domain(0),
                    v = f.domain(1),
                    a = (u[0] + u[1]) / 2,
                    c = (v[0] + v[1]) / 2
                  addArrow(
                    paths,
                    f.pointAt(a, c),
                    V.mul(f.normalAt(a, c), f.orientationIsReversed ? -1 : 1),
                    size,
                    cyan,
                  )
                }
              } else if (g instanceof m.r.Mesh) {
                const f = t(g.faces()),
                  v = t(g.vertices())
                for (let i = 0; i < f.count && i < 20000; i++) {
                  const row = f.get(i),
                    p = row.slice(0, 3).map((j) => v.get(j))
                  addArrow(
                    paths,
                    f.getFaceCenter(i),
                    V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0])),
                    size,
                    cyan,
                  )
                }
              }
            }
          })
    const data = { paths, points }
    this.cache = { doc: m.doc, revision: m.revision, data }
    return data
  }
}
