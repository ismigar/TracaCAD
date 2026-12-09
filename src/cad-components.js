import { V } from './math.js'
import { owned } from './model.js'
import { topologyOf, closestEdge } from './cad-native17.js'
import { objectAt } from './cad-surface17.js'
import { polyData, planarBrep } from './cad-polyhedral.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { writeShape } from './cad-construction17.js'
import { asBoundary } from './cad-intersections.js'
import { curveControlFrame, surfaceControlFrame } from './cad-curve-edit.js'
const h = (label) => ({ type: 'hit', label }),
  P = (label, optional = false) => ({ type: 'point', label, optional }),
  T = (label) => ({ type: 'text', label }),
  N = (label) => ({ type: 'number', label, measure: 'factor' }),
  q = (label, args = [], min = 0) => [label, 'Selecció de components', args, min],
  ptcmd = ['SelControlPoint', 'SelNakedMeshEdgePt', 'SolidPtOn'],
  walk = [
    'NextU',
    'NextV',
    'PrevU',
    'PrevV',
    'AddNextU',
    'AddPrevU',
    'AddNextV',
    'AddPrevV',
    'SelU',
    'SelV',
    'SelUV',
    'SelConnected',
  ],
  perEdge = ['SelEdgeRing', 'SelEdgeLoop', 'SelFaceLoop', 'SelFacesToBoundary', 'SelSubDEdges'],
  filter = [
    'SelectionFilterEdges',
    'SelectionFilterFaces',
    'SelectionFilterVertices',
    'ToggleSubDFaceEdgeVertex',
  ]
export const componentCommands = {
  ...Object.fromEntries(walk.map((k) => [k, q(k)])),
  ...Object.fromEntries(ptcmd.map((k) => [k, q(k, [], 1)])),
  ...Object.fromEntries(perEdge.map((k) => [k, q(k, [h('Clica la xarxa a seleccionar')])])),
  ...Object.fromEntries(filter.map((k) => [k, q(k)])),
  SelControlPointRegion: q('Rang de controls', [h('Primer control'), P('Darrer control')]),
  HidePt: q('Amaga els controls seleccionats'),
  HideOtherControls: q('Amaga els controls visibles que queden fora de la selecció'),
  DeselectConnectedControls: q('Desselecciona els controls adjacents al límit de la selecció'),
  ShowPt: q('Mostra els controls amagats'),
  PtOffSelected: q('Desactiva controls de la selecció', [], 1),
  InvertPt: q('Inverteix la selecció de controls visibles'),
  InvertSubObjects: q('Inverteix la selecció de components'),
  SoftTransform: q('Transformació suau'),
  SoftTransformPanelToggle: q('Mostra o amaga el panell de transformació suau'),
  SoftTransformEnable: q('Activa la transformació suau'),
  DragStrength: q('Força d’arrossegament', [N('Percentatge entre 0 i 100')]),
  DragMode: q('Restringeix el moviment de punts', [T('Mode CPlane, World, View, UVN o ControlPolygon')]),
  ...Object.fromEntries(
    ['CPlane', 'World', 'View', 'UVN', 'ControlPolygon'].map((mode) => [
      'DragMode' + mode,
      q('Arrossegament ' + mode),
    ]),
  ),
}
export const componentVariants = {
  '-softtransform enable enter': 'SoftTransformEnable',
  'softtransform enable enter': 'SoftTransformEnable',
  '-softtransform visibility=toggle enter': 'SoftTransformPanelToggle',
  'softtransform visibility=toggle enter': 'SoftTransformPanelToggle',
  ...Object.fromEntries(
    ['CPlane', 'World', 'View', 'UVN', 'ControlPolygon'].map((m) => [
      'dragmode ' + m.toLowerCase(),
      'DragMode' + m,
    ]),
  ),
}
export const componentTransparent = [
  ...walk,
  ...perEdge,
  ...filter,
  'SelControlPointRegion',
  'SelControlPoint',
]
export function componentOption(cmd, s) {
  if (!Object.hasOwn(componentCommands, cmd) || !s.includes('=')) return null
  const [key, v] = s.toLowerCase().replace(/_/g, '').split('=')
  if (cmd === 'SelSubDEdges' && key === 'type' && ['all', 'smooth', 'crease', 'boundary'].includes(v))
    return { key, value: v }
  throw Error('Opció de selecció de components no admesa.')
}
const plus = V.add,
  minus = V.sub,
  times = V.mul,
  mag = (p) => Math.hypot(...p),
  key = (i, j) => (i < j ? i + '/' + j : j + '/' + i),
  seq = (n) => Array.from({ length: n }, (_, i) => i),
  around = (a, i) => a[(i + a.length) % a.length],
  average = (p) => times(p.reduce(plus, [0, 0, 0]), 1 / p.length),
  nearest = (p, ps) => ps.reduce((i, v, j) => (V.dist(p, v) < V.dist(p, ps[i]) ? j : i), 0),
  cartesian = (p) => p.slice(0, 3).map((v) => v / (p[3] || 1))
function lattice(P, nu, nv, faces = null) {
  const F = faces || [],
    edges = new Map(),
    edge = (a, b, face) => {
      const k = key(a, b)
      if (!edges.has(k)) edges.set(k, { a, b, faces: [] })
      if (face !== undefined) edges.get(k).faces.push(face)
    }
  if (!faces) {
    for (let i = 0; i < nu - 1; i++)
      for (let j = 0; j < nv - 1; j++) {
        const n = i * nv + j
        F.push([n, n + nv, n + nv + 1, n + 1])
      }
    if (nv === 1) for (let i = 1; i < nu; i++) edge(i - 1, i)
  }
  F.forEach((row, i) => row.forEach((v, j) => edge(v, around(row, j + 1), i)))
  return { P, F, edges, nu, nv }
}
function componentData(m, id) {
  return owned((t) => {
    const { g } = objectAt(m, id, t),
      r = m.r
    if (g instanceof r.SubD || g instanceof r.Mesh)
      return { ...topologyOf(m, id, t), kind: g instanceof r.SubD ? 'subd' : 'mesh' }
    if (g instanceof r.Curve) {
      const c = t(g.toNurbsCurve()),
        v = t(c.points())
      return {
        ...lattice(
          seq(v.count).map((i) => cartesian(v.get(i))),
          v.count,
          1,
        ),
        kind: 'curve',
      }
    }
    let surf = g instanceof r.Surface ? g : null
    if (!surf) {
      const b = asBoundary(m, g, t)
      if (!b) throw Error('L’objecte no té una xarxa de control editable.')
      const f = t(b.faces())
      if (f.count === 1 && b.isSurface) surf = t(f.get(0))
      else {
        const d = polyData(m, g, t)
        return { ...lattice(d.pts, 0, 0, d.faces.flat()), kind: 'solid' }
      }
    }
    const s = t(surf.toNurbsSurface()),
      v = t(s.points()),
      P = seq(v.countU).flatMap((i) => seq(v.countV).map((j) => cartesian(v.get(i, j))))
    return { ...lattice(P, v.countU, v.countV), kind: 'surface' }
  })
}
function editVertices(m, id, d, offset) {
  return m.withObject(id, (g, a, t) => {
    const r = m.r,
      after = (p, i) => plus(p, offset(i))
    let z
    if (d.kind === 'subd') {
      const s = toNewKernel(m, g, t),
        vs = t(s.vertices)
      let j = 0
      for (const v of vs) {
        const p = after(d.P[j], j++)
        v.setControlNetPoint(new m.subdKernel.Point3d(...p), true)
        v.delete()
      }
      z = toEditorKernel(m, s, t)
    } else if (d.kind === 'mesh') {
      z = t(g.duplicate())
      const v = t(z.vertices())
      d.P.forEach((p, i) => v.setPoint3dAt(i, after(p, i)))
      t(z.normals()).computeNormals()
    } else if (d.kind === 'solid') {
      const data = polyData(m, g, t)
      data.pts = data.pts.map(after)
      z = planarBrep(m, data, t)
    } else if (d.kind === 'curve') {
      z = t(g.toNurbsCurve())
      const v = t(z.points())
      for (let i = 0; i < v.count; i++) {
        const w = v.get(i)[3]
        v.set(i, [...times(after(d.P[i], i), w), w])
      }
    } else {
      let sf = g
      if (!(sf instanceof r.Surface)) {
        const b = asBoundary(m, g, t)
        sf = t(t(b.faces()).get(0))
      }
      z = t(sf.toNurbsSurface())
      const v = t(z.points())
      for (let i = 0; i < d.nu; i++)
        for (let j = 0; j < d.nv; j++) {
          const k = i * d.nv + j,
            w = v.get(i, j)[3]
          v.set(i, j, [...times(after(d.P[k], k), w), w])
        }
    }
    return writeShape(m, id, z, a)
  })
}
function ringOf(d, start) {
  const seen = new Set(),
    faceSet = new Set(),
    todo = [key(start.a, start.b)]
  while (todo.length) {
    const k = todo.pop()
    if (seen.has(k)) continue
    seen.add(k)
    const e = d.edges.get(k)
    for (const fi of e.faces) {
      const f = d.F[fi]
      if (f.length !== 4) continue
      faceSet.add(fi)
      const i = f.findIndex((a, i) => key(a, around(f, i + 1)) === k)
      todo.push(key(around(f, i + 2), around(f, i + 3)))
    }
  }
  return { edges: seen, faces: faceSet }
}
function loopOf(d, start) {
  const edges = new Set([key(start.a, start.b)]),
    to = [
      [start.a, start],
      [start.b, start],
    ]
  while (to.length) {
    const [v, prior] = to.pop(),
      adj = [...d.edges.entries()].filter(
        ([k, e]) => k !== key(prior.a, prior.b) && (e.a === v || e.b === v),
      ),
      candidates = adj.filter(([k, e]) => e.faces.every((fi) => !prior.faces.includes(fi)))
    if (candidates.length !== 1) continue
    const [k, e] = candidates[0]
    if (edges.has(k)) continue
    edges.add(k)
    to.push([e.a === v ? e.b : e.a, e])
  }
  return edges
}
export class CadComponents {
  constructor(m, ui = {}) {
    this.m = m
    this.ui = ui
    this.reset()
  }
  reset() {
    this.entries = new Map()
    this.filter = null
    this.soft = { enabled: false, radius: 5, falloff: 'smooth' }
    this.dragMode = 'CPlane'
    this.strength = 1
    this.cache = null
    this.panel?.remove()
    this.panel = null
    this.direction = null
  }
  invalidate() {
    this.cache = null
    this.ui.draw?.()
  }
  state(id) {
    if (!this.entries.has(id))
      this.entries.set(id, {
        vertices: new Set(),
        edges: new Set(),
        faces: new Set(),
        hidden: new Set(),
        display: true,
      })
    return this.entries.get(id)
  }
  visibleIds(ids) {
    return [...new Set([...this.entries.keys(), ...ids])].filter((id) =>
      this.m.entries().some((e) => e.id === id && e.visible && !e.locked),
    )
  }
  pick(id, p, add = false, force = false) {
    if (!id || !p || (!this.filter && !force)) return false
    const mode = this.filter || 'vertex'
    let d
    try {
      d = componentData(this.m, id)
    } catch {
      return false
    }
    const s = this.state(id)
    if (!add)
      for (const v of this.entries.values()) {
        v.vertices.clear()
        v.edges.clear()
        v.faces.clear()
      }
    const toggle = (set, k) => (add && set.has(k) ? set.delete(k) : set.add(k))
    if (mode === 'face' && d.F.length) {
      const f = nearest(
        p,
        d.F.map((row) => average(row.map((i) => d.P[i]))),
      )
      toggle(s.faces, f)
    } else if (mode === 'edge') {
      const e = closestEdge(d, p)
      if (!e) return false
      toggle(s.edges, key(e.a, e.b))
    } else toggle(s.vertices, nearest(p, d.P))
    this.invalidate()
    return true
  }
  selected(s, d) {
    return new Set([
      ...s.vertices,
      ...Array.from(s.edges).flatMap((k) => k.split('/').map(Number)),
      ...Array.from(s.faces).flatMap((i) => d.F[i] || []),
    ])
  }
  apply(cmd, ids, args, o, view) {
    if (cmd === 'SoftTransformPanelToggle') {
      if (this.panel) {
        this.panel.remove()
        this.panel = null
      } else this.openPanel()
      return
    }
    if (cmd === 'SoftTransform' || cmd === 'SoftTransformEnable') {
      this.soft.enabled = cmd === 'SoftTransformEnable' ? !this.soft.enabled : true
      if (cmd === 'SoftTransform') this.openPanel()
      this.invalidate()
      return
    }
    if (cmd.startsWith('DragMode')) {
      const name = cmd === 'DragMode' ? args[0] : cmd.slice(8)
      if (!['cplane', 'world', 'view', 'uvn', 'controlpolygon'].includes(name.toLowerCase()))
        throw Error('Mode d’arrossegament desconegut.')
      this.dragMode = name
      this.invalidate()
      return
    }
    if (cmd === 'DragStrength') {
      if (!Number.isFinite(args[0]) || args[0] < 0 || args[0] > 100)
        throw Error('Indica un percentatge entre 0 i 100.')
      this.strength = args[0] / 100
      return
    }
    if (filter.includes(cmd)) {
      const value = {
        SelectionFilterEdges: 'edge',
        SelectionFilterFaces: 'face',
        SelectionFilterVertices: 'vertex',
      }[cmd]
      this.filter = value
        ? this.filter === value
          ? null
          : value
        : { edge: 'vertex', vertex: 'face', face: 'edge' }[this.filter] || 'face'
      this.invalidate()
      return
    }
    if (cmd === 'PtOffSelected') {
      for (const id of ids) this.entries.delete(id)
      this.invalidate()
      return
    }
    if (perEdge.includes(cmd)) {
      const { id, p } = args[0],
        d = componentData(this.m, id),
        s = this.state(id)
      if (!['subd', 'mesh'].includes(d.kind)) throw Error('Tria una malla o un SubD.')
      const e = closestEdge(d, p)
      if (!e) throw Error('L’objecte no té arestes.')
      if (cmd === 'SelEdgeLoop') for (const k of loopOf(d, e)) s.edges.add(k)
      else if (cmd === 'SelEdgeRing') for (const k of ringOf(d, e).edges) s.edges.add(k)
      else if (cmd === 'SelFaceLoop') for (const f of ringOf(d, e).faces) s.faces.add(f)
      else if (cmd === 'SelSubDEdges') {
        if (d.kind !== 'subd') throw Error('Tria un SubD.')
        const hard = new Set(d.hard.map((a) => key(...a)))
        for (const [k, edge] of d.edges)
          if (
            !o.type ||
            o.type === 'all' ||
            (o.type === 'crease' && (hard.has(k) || edge.faces.length === 1)) ||
            (o.type === 'smooth' && !hard.has(k) && edge.faces.length === 2) ||
            (o.type === 'boundary' && edge.faces.length === 1)
          )
            s.edges.add(k)
      } else {
        if (!s.edges.size) throw Error('Selecciona primer les arestes de frontera.')
        const seed = nearest(
            p,
            d.F.map((row) => average(row.map((i) => d.P[i]))),
          ),
          q = [seed]
        while (q.length) {
          const i = q.pop()
          if (s.faces.has(i)) continue
          s.faces.add(i)
          const f = d.F[i]
          for (let j = 0; j < f.length; j++) {
            const k = key(f[j], around(f, j + 1))
            if (!s.edges.has(k)) q.push(...d.edges.get(k).faces.filter((x) => !s.faces.has(x)))
          }
        }
      }
      this.invalidate()
      return
    }
    if (cmd === 'SelControlPointRegion') {
      const { id, p } = args[0],
        s = this.state(id),
        d = componentData(this.m, id)
      if (!d.nu) throw Error('Tria controls NURBS.')
      const i = nearest(p, d.P),
        j = nearest(args[1], d.P),
        ax = [Math.floor(i / d.nv), i % d.nv],
        bx = [Math.floor(j / d.nv), j % d.nv]
      for (let u = Math.min(ax[0], bx[0]); u <= Math.max(ax[0], bx[0]); u++)
        for (let v = Math.min(ax[1], bx[1]); v <= Math.max(ax[1], bx[1]); v++)
          s.vertices.add(u * d.nv + v)
      this.invalidate()
      return
    }
    const activeControlsOnly = cmd === 'HideOtherControls' || cmd === 'DeselectConnectedControls'
    const targets = ptcmd.includes(cmd) ? ids : this.visibleIds(activeControlsOnly ? [] : ids)
    if (!targets.length && cmd !== 'ShowPt' && !activeControlsOnly)
      throw Error('Activa o selecciona els punts de control.')
    for (const id of targets) {
      const s = this.state(id),
        d = componentData(this.m, id),
        old = this.selected(s, d)
      if (cmd === 'SolidPtOn') {
        if (d.kind !== 'solid') throw Error('Tria una polisuperfície de cares planes.')
        continue
      }
      if (cmd === 'SelControlPoint') {
        for (let i = 0; i < d.P.length; i++) if (!s.hidden.has(i)) s.vertices.add(i)
        continue
      }
      if (cmd === 'SelNakedMeshEdgePt') {
        if (d.kind !== 'mesh') throw Error('Tria una malla.')
        for (const e of d.edges.values())
          if (e.faces.length === 1) {
            s.vertices.add(e.a)
            s.vertices.add(e.b)
          }
        continue
      }
      if (cmd === 'DeselectConnectedControls') {
        const interior = new Set([...old].filter(i=>!s.hidden.has(i)))
        for (const {a, b} of d.edges.values()) {
          if (s.hidden.has(a) || s.hidden.has(b)) continue
          if (!old.has(a)) interior.delete(b)
          if (!old.has(b)) interior.delete(a)
        }
        s.vertices = interior
        s.edges.clear()
        s.faces.clear()
        continue
      }
      if (cmd === 'HidePt' || cmd === 'HideOtherControls') {
        if (cmd === 'HidePt') old.forEach((i) => s.hidden.add(i))
        else for (let i = 0; i < d.P.length; i++) if (!old.has(i)) s.hidden.add(i)
        s.vertices.clear()
        s.edges.clear()
        s.faces.clear()
        continue
      }
      if (cmd === 'ShowPt') {
        s.hidden.clear()
        continue
      }
      if (cmd === 'InvertSubObjects') {
        const mode = this.filter || 'vertex'
        if (mode === 'face') s.faces = new Set(seq(d.F.length).filter((i) => !s.faces.has(i)))
        else if (mode === 'edge') s.edges = new Set([...d.edges.keys()].filter((i) => !s.edges.has(i)))
        else s.vertices = new Set(seq(d.P.length).filter((i) => !s.vertices.has(i)))
        continue
      }
      if (cmd === 'InvertPt') {
        s.vertices = new Set(seq(d.P.length).filter((i) => !s.hidden.has(i) && !old.has(i)))
        s.edges.clear()
        s.faces.clear()
        continue
      }
      if (!old.size) throw Error('Cal un punt de control seleccionat.')
      const next = new Set(cmd.startsWith('Add') || cmd === 'SelConnected' ? old : [])
      if (cmd === 'SelConnected') {
        for (const e of d.edges.values()) {
          if (old.has(e.a)) next.add(e.b)
          if (old.has(e.b)) next.add(e.a)
        }
      } else {
        if (!d.nu || !d.nv) throw Error('Aquesta selecció necessita una graella NURBS.')
        for (const i of old) {
          const u = Math.floor(i / d.nv),
            v = i % d.nv
          if (['SelU', 'SelUV'].includes(cmd)) for (let j = 0; j < d.nu; j++) next.add(j * d.nv + v)
          if (['SelV', 'SelUV'].includes(cmd)) for (let j = 0; j < d.nv; j++) next.add(u * d.nv + j)
          if (!cmd.startsWith('Sel')) {
            const change = cmd.includes('Prev') ? -1 : 1,
              du = cmd.endsWith('U') ? u + change : u,
              dv = cmd.endsWith('V') ? v + change : v
            if (du >= 0 && du < d.nu && dv >= 0 && dv < d.nv) next.add(du * d.nv + dv)
          }
        }
      }
      s.vertices = new Set([...next].filter((i) => !s.hidden.has(i)))
    }
    this.invalidate()
  }
  geometry() {
    if (this.cache?.revision === this.m.revision && this.cache.doc === this.m.doc) return this.cache.data
    const paths = [],
      points = [],
      valid = new Set(
        this.m
          .entries()
          .filter((e) => e.visible)
          .map((e) => e.id),
      )
    for (const [id, s] of this.entries) {
      if (!valid.has(id)) continue
      let d
      try {
        d = componentData(this.m, id)
      } catch {
        continue
      }
      const selected = this.selected(s, d)
      for (const [k, e] of d.edges)
        if (!s.hidden.has(e.a) && !s.hidden.has(e.b))
          paths.push({ points: [d.P[e.a], d.P[e.b]], color: s.edges.has(k) ? '#ffbd27' : '#668bb2' })
      for (const fi of s.faces) {
        const f = d.F[fi]
        if (f) paths.push({ points: [...f, f[0]].map((i) => d.P[i]), color: '#ffbd27' })
      }
      for (let i = 0; i < d.P.length; i++)
        if (!s.hidden.has(i))
          points.push({
            p: d.P[i],
            color: selected.has(i) ? '#ffd03d' : '#63adf1',
            grip: { role: 'cad17', id, index: i },
          })
    }
    const data = { points, paths }
    this.cache = { revision: this.m.revision, doc: this.m.doc, data }
    return data
  }
  clickGrip(grip, add = false) {
    const d = componentData(this.m, grip.id),
      s = this.state(grip.id)
    if (!add) {
      s.vertices.clear()
      s.edges.clear()
      s.faces.clear()
    }
    if (add && s.vertices.has(grip.index)) s.vertices.delete(grip.index)
    else s.vertices.add(grip.index)
    this.invalidate()
    return true
  }
  dragPlane(axes, projection) {
    const mode = this.dragMode.toLowerCase()
    if (mode === 'world') return [0, 0, 1]
    if (mode === 'cplane') return axes?.n
    return projection?.n
  }
  moveGrip(grip, p) {
    const d = componentData(this.m, grip.id),
      s = this.state(grip.id)
    if (!this.selected(s, d).has(grip.index)) {
      s.vertices.clear()
      s.edges.clear()
      s.faces.clear()
      s.vertices.add(grip.index)
    }
    let delta = minus(p, d.P[grip.index])
    if (this.dragMode.toLowerCase() === 'controlpolygon') {
      const joined = [...d.edges.values()]
        .filter((e) => e.a === grip.index || e.b === grip.index)
        .map((e) => V.unit(minus(d.P[e.a === grip.index ? e.b : e.a], d.P[grip.index])))
        .sort((a, b) => Math.abs(V.dot(delta, b)) - Math.abs(V.dot(delta, a)))
      if (joined.length) delta = times(joined[0], V.dot(joined[0], delta))
    } else if (this.dragMode.toLowerCase() === 'uvn' && d.kind === 'surface') {
      const i = grip.index,
        du = minus(d.P[Math.min(d.P.length - 1, i + d.nv)], d.P[Math.max(0, i - d.nv)]),
        dv = minus(d.P[Math.min(d.P.length - 1, i + 1)], d.P[Math.max(0, i - 1)]),
        n = V.unit(V.cross(du, dv))
      if (mag(n) > 0) delta = times(n, V.dot(n, delta))
    }
    return this.moveBy(delta)
  }
  moveBy(delta) {
    return this.moveControls(()=>()=>delta,this.soft.enabled,this.strength)
  }
  showSurfaceControls(id) {
    if (componentData(this.m,id).kind!=='surface') return false
    this.state(id)
    this.invalidate()
    return true
  }
  hasSelectedControls() {
    return [...this.entries.values()].some(s=>s.vertices.size || s.edges.size || s.faces.size)
  }
  nudge(axis, amount, axes, local) {
    const delta=times(axes[axis],amount)
    return this.moveControls((id,data,indices)=>{
      if (!local || !['curve','surface'].includes(data.kind)) return ()=>delta
      return this.m.withObject(id,(g,_,keep)=>{
        let frame
        if (data.kind==='curve') {
          const curve=keep(g.toNurbsCurve())
          frame=i=>curveControlFrame(curve,i,axes.n)
        } else {
          const face=g instanceof this.m.r.Surface ? g : keep(keep(asBoundary(this.m,g,keep).faces()).get(0))
          const surface=keep(face.toNurbsSurface())
          frame=i=>surfaceControlFrame(surface,data.P[i])
        }
        const offsets=new Map(indices.map(i=>[i,times(frame(i)[axis],amount)]))
        return i=>offsets.get(i)
      })
    },false,1)
  }
  moveControls(displacement, softEnabled, strength) {
    const ids = [...this.entries]
      .filter(([id, s]) => s.vertices.size || s.edges.size || s.faces.size)
      .map((x) => x[0])
    if (!ids.length) return null
    this.m.editable(ids)
    const output = this.m.change(() =>
      ids.map((id) => {
        const d = componentData(this.m, id),
          s = this.state(id),
          sel = this.selected(s, d),
          entries = [...sel].filter((i) => d.P[i])
        const offset=displacement(id,d,entries)
        return editVertices(this.m, id, d, (i) => {
          let f = sel.has(i) ? 1 : 0
          if (!f && softEnabled && entries.length) {
            const u = Math.max(
              0,
              1 - Math.min(...entries.map((j) => V.dist(d.P[i], d.P[j]))) / this.soft.radius,
            )
            f =
              this.soft.falloff === 'linear'
                ? u
                : this.soft.falloff === 'sharp'
                  ? u * u
                  : u * u * (3 - 2 * u)
          }
          return f ? times(offset(i), f * strength) : [0,0,0]
        })
      }),
    )
    this.invalidate()
    return output
  }
  openPanel() {
    if (typeof document === 'undefined') return
    this.panel?.remove()
    const panel = document.createElement('aside')
    panel.className = 'component17panel'
    Object.assign(panel.style, {
      position: 'fixed',
      right: '16px',
      bottom: '56px',
      zIndex: 25,
      background: 'var(--panel, #263747)',
      color: 'white',
      padding: '14px',
      borderRadius: '6px',
      display: 'grid',
      gap: '8px',
    })
    const title = document.createElement('strong')
    title.textContent = 'Transformació suau'
    panel.append(title)
    const make = (name, input) => {
      const l = document.createElement('label')
      l.append(name + ' ', input)
      panel.append(l)
    }
    const en = document.createElement('input')
    en.type = 'checkbox'
    en.checked = this.soft.enabled
    en.onchange = () => {
      this.soft.enabled = en.checked
      this.invalidate()
    }
    make('Activada', en)
    const rad = document.createElement('input')
    rad.type = 'number'
    rad.min = '.000001'
    rad.step = 'any'
    rad.value = this.soft.radius
    rad.onchange = () => {
      if (+rad.value > 0) this.soft.radius = +rad.value
      this.invalidate()
    }
    make('Radi', rad)
    const sel = document.createElement('select')
    for (const [v, l] of [
      ['smooth', 'Suau'],
      ['linear', 'Lineal'],
      ['sharp', 'Aguda'],
    ]) {
      const opt = document.createElement('option')
      opt.value = v
      opt.textContent = l
      sel.append(opt)
    }
    sel.value = this.soft.falloff
    sel.onchange = () => (this.soft.falloff = sel.value)
    make('Caiguda', sel)
    const close = document.createElement('button')
    close.textContent = 'Tanca'
    close.onclick = () => {
      this.soft.enabled = false
      panel.remove()
      this.panel = null
      this.invalidate()
    }
    panel.append(close)
    document.body.append(panel)
    this.panel = panel
  }
}
export function mergeOverlays(...layers) {
  return { paths: layers.flatMap((a) => a?.paths || []), points: layers.flatMap((a) => a?.points || []) }
}
