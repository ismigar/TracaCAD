import { planesForClip, sectionPolygon, sectionSegment } from './viewport-clipping.js'
import { createDrawingBlock } from './cad-blocks.js'
import { V } from './math.js'
import { owned } from './model.js'
import { modelTree } from './cad-spatial-query.js'
import { curveSegments } from './cad-intersections.js'
import { objectAt } from './cad-surface17.js'
import { readTopology } from './cad-brep-topology.js'
import { toEditorKernel } from './cad-kernel-bridge.js'
const q = (l, s = [], m = 1) => [l, 'Projecció i seccions', s, m],
  mark = (label) => ({ type: 'point', label })
export const lineworkCommands = {
  MeshOutline: q('Contorn projectat de malla'),
  Silhouette: q('Siluetes originals de la geometria'),
  Make2D: q('Projecta la geometria visible a un dibuix 2D'),
  ClippingDrawings: q('Crea dibuixos de secció', [mark('Origen del dibuix al pla XY')]),
  EditClippingDrawings: q('Edita les opcions dels dibuixos de secció', [
    { type: 'confirm', label: 'Opcions (AddBackground, AddHidden) o Retorn', optional: true },
  ]),
  UpdateClippingDrawings: q('Actualitza els dibuixos de secció'),
  AlignClippingDrawings: q('Alinea dos dibuixos de secció', [
    { type: 'object', label: 'Dibuix de secció de referència' },
  ]),
  ZoomClippingDrawings: q('Enquadra els dibuixos de secció', [], 0),
  NestedClippingDrawing: q('Distribueix les seccions al pla XY', [mark('Primer origen del conjunt')]),
  CreateClippingDrawingTemplate: q('Crea les capes de dibuix de secció', [], 0),
  PurgeOrphanDrawings: q('Elimina dibuixos amb plans de secció suprimits', [], 0),
  SelOrphanDrawings: q('Selecciona dibuixos sense pla de secció', [], 0),
}
export function lineworkOption(cmd, s) {
  if (!Object.hasOwn(lineworkCommands, cmd) || !s.includes('=')) return null
  const [k, v] = s
    .toLowerCase()
    .split('=')
    .map((x) => x.replace(/^_/, ''))
  if (cmd === 'NestedClippingDrawing' && k === 'spacing' && v && Number.isFinite(+v) && +v >= 0)
    return { key: k, value: +v }
  if (cmd === 'NestedClippingDrawing' && k === 'arrangement' && ['worldx', 'worldy'].includes(v))
    return { key: k, value: v }
  if (
    ((cmd === 'Make2D' && ['hiddenlines'].includes(k)) ||
      ((cmd === 'ClippingDrawings' || cmd === 'EditClippingDrawings') && ['addbackground', 'addhidden'].includes(k))) &&
    ['yes', 'no'].includes(v)
  )
    return { key: k, value: v }
  throw Error('Opció de dibuix no admesa.')
}
const dot = V.dot,
  sub = V.sub,
  add = V.add,
  mul = V.mul,
  lerp = (a, b, u) => add(a, mul(sub(b, a), u)),
  len = (a) => Math.hypot(...a),
  Z = [0, 0, 1],
  key = (a, b) => (a < b ? a + '/' + b : b + '/' + a),
  tag = 'tracacad.sectiondrawing.v1'
const tableNames = ['Section', 'Visible', 'Hidden', 'Tangent', 'Tangent Hidden', 'Silhouette']
function layer(m, name, color) {
  const old = m.layerList().find((x) => x.name === name)
  return old?.index ?? m.addLayer(name, color)
}
function templates(m) {
  const parent = layer(m, 'Clipping Drawings', '#607380'),
    root = m.layerList().find((l) => l.index === parent)
  return tableNames.map((name, i) => {
    const old = m.layerList().find((l) => l.name === name && l.parent === root.id)
    if (old) return old.index
    return owned((t) => {
      const child = t(new m.r.Layer())
      child.name = name
      child.parentLayerId = root.id
      const v = [0x24, 0x60, 0x9b, 0x7b, 0x9b, 0x24][i]
      child.color = { r: v, g: v, b: v, a: 255 }
      const k = m.layers.add(child)
      if (k < 0) throw Error('No s’ha pogut crear la capa de dibuix.')
      return k
    })
  })
}
const oriented = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
function project(v, p) {
  const q = sub(p, v.origin),
    z = dot(q, v.n),
    w = v.perspective ? (v.distance - z) / v.distance : 1
  if (w <= 1e-7) throw Error('La geometria travessa el pla de l’ull. Reenquadra la vista.')
  return [dot(q, v.x) / w, dot(q, v.y) / w, v.perspective ? 1 / w : z]
}
function triangleSet(m, ids, view, planes) {
  const space = [],
    wire = []
  const face = (e) => {
    const polygon = sectionPolygon(planes, e.p).map((p) => project(view, p))
    for (let j = 1; j < polygon.length - 1; j++) {
      const tri = [polygon[0], polygon[j], polygon[j + 1]]
      if (Math.abs(oriented(...tri)) > 1e-12) space.push(tri)
    }
  }
  for (const id of ids) {
    const geom = m.withObject(id, (g, a, t) => {
      if (g instanceof m.r.Curve) {
        const seg = curveSegments(g, m.settings.modelAbsoluteTolerance * 0.4)
        wire.push(...seg.map((s) => [s.p, s.q]))
        return false
      }
      return true
    })
    if (!geom) continue
    const tr = modelTree(m, id)
    for (const tri of tr.triangles) face(tri)
  }
  return { space, wire }
}
function silhouetteEdges(m, id, view, t, wire, all) {
  const r = m.r,
    g = objectAt(m, id, t).g,
    tol = m.settings.modelAbsoluteTolerance
  if (g instanceof r.Curve) return
  if (
    g instanceof r.Mesh ||
    g instanceof r.SubD ||
    g instanceof r.Surface ||
    g instanceof r.Brep ||
    g instanceof r.Extrusion
  ) {
    const tree = modelTree(m, id),
      edges = new Map(),
      idof = (p) => p.map((x) => Math.round(x / (tol * 0.01))).join(',')
    for (const tr of tree.triangles)
      for (let j = 0; j < 3; j++) {
        const a = tr.p[j],
          b = tr.p[(j + 1) % 3],
          k = key(idof(a), idof(b)),
          e = edges.get(k) || { a, b, n: [] }
        e.n.push(tr.n)
        edges.set(k, e)
      }
    for (const { a, b, n } of edges.values()) {
      const dir = view.perspective ? sub(view.eye, lerp(a, b, 0.5)) : view.n,
        sign = n.map((v) => dot(v, dir))
      if (
        n.length === 1 ||
        (sign.some((x) => x > 1e-9) && sign.some((x) => x <= 1e-9)) ||
        (all && g instanceof r.Mesh && n.length === 2 && dot(n[0], n[1]) < 0.999)
      )
        wire.push([a, b])
    }
    if (all && (g instanceof r.Brep || g instanceof r.Extrusion)) {
      const data = readTopology(m, g, t)
      for (const e of data.es) {
        const c = toEditorKernel(m, e.c, t)
        wire.push(...curveSegments(c, tol * 0.4).map((s) => [s.p, s.q]))
      }
    }
  }
}
function hiddenInterval(a, b, tri, eps) {
  const sign = Math.sign(oriented(...tri))
  let lo = 0,
    hi = 1
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      h0 = sign * oriented(tri[i], tri[j], a),
      h1 = sign * oriented(tri[i], tri[j], b)
    if (h0 < -eps && h1 < -eps) return null
    if (h0 < 0 !== h1 < 0) {
      const u = h0 / (h0 - h1)
      if (h0 < 0) lo = Math.max(lo, u)
      else hi = Math.min(hi, u)
    }
  }
  if (hi - lo < 1e-9) return null
  const area = oriented(...tri),
    height = (p) =>
      [0, 1, 2].reduce(
        (s, i) => s + (tri[i][2] * oriented(tri[(i + 1) % 3], tri[(i + 2) % 3], p)) / area,
        0,
      ),
    z = (p) => height(p) - p[2] - eps,
    z0 = z(a),
    z1 = z(b),
    s = z0 + (z1 - z0) * lo,
    e = z0 + (z1 - z0) * hi
  if (s <= 0 && e <= 0) return null
  if (s > 0 !== e > 0) {
    const u = z0 / (z0 - z1)
    if (s <= 0) lo = Math.max(lo, u)
    else hi = Math.min(hi, u)
  }
  return hi > lo ? [lo, hi] : null
}
export function visibleLinework(m, ids, view, t, all = true, planes = []) {
  const { space, wire } = triangleSet(m, ids, view, planes)
  for (const id of ids) silhouetteEdges(m, id, view, t, wire, all)
  const projectSeg = wire
      .map((v) => sectionSegment(planes, ...v))
      .filter(Boolean)
      .map((v) => v.map((p) => project(view, p))),
    eps = m.settings.modelAbsoluteTolerance * 0.015,
    visible = [],
    hidden = [],
    seen = new Set()
  if (projectSeg.length * space.length > 30000000)
    throw Error('El dibuix de línies ocultes excedeix els 30 milions de comparacions.')
  for (const [A, B] of projectSeg) {
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) < eps) continue
    const k = key(...[A, B].map((v) => v.map((x) => Math.round(x / eps)).join(',')))
    if (seen.has(k)) continue
    seen.add(k)
    const times = space
        .map((f) => hiddenInterval(A, B, f, view.perspective ? eps / Math.max(1, view.distance) : eps))
        .filter(Boolean)
        .sort((a, b) => a[0] - b[0]),
      merged = []
    for (const p of times) {
      const last = merged.at(-1)
      if (last && p[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], p[1])
      else merged.push(p)
    }
    const out = (dst, a, b) => {
      if (b - a > 1e-7) dst.push([lerp(A, B, a), lerp(A, B, b)])
    }
    let start = 0
    for (const interval of merged) {
      out(visible, start, interval[0])
      out(hidden, ...interval)
      start = interval[1]
    }
    out(visible, start, 1)
  }
  return { visible, hidden }
}
const dataOf = (a) => {
  try {
    return JSON.parse(a.getUserString(tag) || 'null')
  } catch {
    return null
  }
}
function addPath(m, p, li, meta, t, base) {
  if (p.length < 2) return []
  const a = t(m.attr(meta ? 'Dibuix de secció' : 'Projecció 2D'))
  a.layerIndex = li
  if (meta) {
    a.setUserString('Section Plane', meta.source)
    a.setUserString('Drawing Type', meta.drawingType || 'Section')
  }
  const pts = p.map((q) => [q[0] + base[0], q[1] + base[1], base[2]])
  return [m.checkId(m.objects.addPolyline(pts, a))]
}
function sectionImage(m, w, base, opts, t, token, staticSnapshot = false) {
  const state = { source: w.id, group: token || globalThis.crypto.randomUUID(), base, opts },
    levels = staticSnapshot ? [m.activeLayer] : templates(m),
    targets = m
      .entries()
      .filter(
        (a) =>
          a.visible &&
          ['Brep', 'Curve', 'Extrusion', 'Mesh', 'Surface', 'SubD'].includes(a.kind) &&
          appliesClipping(w, a.id, a.layerId) &&
          !m.withObject(a.id, (g, a) => dataOf(a)),
      )
      .map((a) => a.id),
    out = []
  const frame = { origin: w.origin, x: w.x, y: w.y, n: w.normal, perspective: false }
  const epsilon = m.settings.modelAbsoluteTolerance,
    segments = []
  for (const id of targets) {
    const tr = modelTree(m, id)
    for (const tri of tr.triangles) {
      const cut = planeTriangle(tri, w.origin, w.normal, epsilon * 0.02)
      if (cut.p.length === 2) segments.push(cut.p)
    }
  }
  for (const p of stitchedPaths(segments, epsilon * 0.2))
    out.push(
      ...addPath(
        m,
        p.map((q) => project(frame, q)),
        levels[0],
        state,
        t,
        base,
      ),
    )
  if (opts.addbackground === 'yes') {
    const planes = planesForClip(w)
    const n = mul(planes[0].normal.toArray(), -1)
    const l = visibleLinework(m, targets, { ...frame, n }, t, true, planes)
    for (const p of l.visible)
      out.push(...addPath(m, p, levels[1], { ...state, drawingType: 'Visible' }, t, base))
    if (opts.addhidden === 'yes')
      for (const p of l.hidden)
        out.push(...addPath(m, p, levels[2], { ...state, drawingType: 'Hidden' }, t, base))
  }
  if (!out.length) throw Error('Les seccions no produeixen línies.')
  if (staticSnapshot) return out
  const attr = t(m.attr('Dibuix de secció'))
  attr.setUserString(tag, JSON.stringify(state))
  return [
    createDrawingBlock(m, 'Section_' + globalThis.crypto.randomUUID().slice(0, 14), base, out, attr, t),
  ]
}
import { planeTriangle } from './cad-intersections.js'
import { stitchedPaths } from './cad-spatial-query.js'
import { appliesClipping, clipWidget } from './cad-clipping.js'
function drawings(m) {
  return m.entries().flatMap((i) =>
    m.withObject(i.id, (g, a) => {
      const d = dataOf(a)
      return d ? [{ ...d, id: i.id }] : []
    }),
  )
}
export function executeLinework(m, cmd, ids, args, ax, o, view, h, manifold) {
  return owned((t) => {
    const proj = h.viewProjection?.(view) || {
        ...ax,
        origin: ax.origin || [0, 0, 0],
        perspective: false,
      },
      all = drawings(m)
    if (cmd === 'CreateClippingDrawingTemplate') {
      templates(m)
      return { ids, message: 'Capes de contorns, fons i línies ocultes preparades.' }
    }
    if (cmd === 'ZoomClippingDrawings') {
      if (!all.length) throw Error('El document no té dibuixos de secció.')
      h.select?.(all.map((x) => x.id))
      if (!h.action) throw Error('La vista no està disponible.')
      h.action('ZoomSelected')
      return {}
    }
    if (cmd === 'PurgeOrphanDrawings' || cmd === 'SelOrphanDrawings') {
      const valid = new Set(
          m
            .entries()
            .filter((e) => e.kind === 'ClipPlane')
            .map((e) => e.id),
        ),
        orphan = all.filter((r) => !valid.has(r.source)).map((r) => r.id)
      if (cmd === 'PurgeOrphanDrawings') {
        if (orphan.length) m.remove(orphan)
        return { ids: [], message: orphan.length + ' línies òrfenes eliminades.' }
      }
      return { ids: orphan }
    }
    if (cmd === 'AlignClippingDrawings') {
      const src = all.find((x) => ids.includes(x.id)),
        dest = all.find((x) => x.id === args[0])
      if (!src || !dest || src.group === dest.group) throw Error('Tria dos dibuixos diferents.')
      const dx = src.base[0] - dest.base[0],
        dy = src.base[1] - dest.base[1],
        delta = Math.abs(dx) < Math.abs(dy) ? [-dx, 0, 0] : [0, -dy, 0],
        selected = all.filter((x) => x.group === src.group),
        moved = m.modify(
          'Move',
          selected.map((z) => z.id),
          [[0, 0, 0], delta],
          ax,
        )
      for (const id of moved)
        m.withObject(id, (g, a) => {
          const x = dataOf(a)
          a.setUserString(tag, JSON.stringify({ ...x, base: add(x.base, delta) }))
        })
      return moved
    }
    if (cmd === 'UpdateClippingDrawings' || cmd === 'EditClippingDrawings') {
      const selected = all.filter((d) => ids.includes(d.id) || ids.includes(d.source)),
        groups = new Map(selected.map((d) => [d.group, d]))
      if (!groups.size) throw Error('Tria dibuixos o plans de secció.')
      const out = []
      for (const [key, d] of groups) {
        const w = clipWidget(m, d.source)
        if (!w) throw Error('El pla associat al dibuix ja no existeix.')
        m.remove(all.filter((z) => z.group === key).map((z) => z.id))
        const nextOpts = cmd === 'EditClippingDrawings' ? { ...d.opts, ...o } : d.opts
        out.push(...sectionImage(m, w, d.base, nextOpts, t, key))
      }
      return out
    }
    if (cmd === 'ClippingDrawings' || cmd === 'NestedClippingDrawing') {
      const out = [],
        base = [...args[0]]
      for (const id of ids) {
        const w = clipWidget(m, id)
        if (!w) throw Error('Selecciona plans de secció.')
        const made = sectionImage(
          m,
          w,
          base,
          { ...o, addbackground: cmd === 'NestedClippingDrawing' ? 'no' : o.addbackground || 'yes' },
          t,
          null,
          cmd === 'NestedClippingDrawing',
        )
        out.push(...made)
        if (cmd === 'NestedClippingDrawing') {
          const xs = made.flatMap((id) =>
            m.withObject(id, (g, a, t) => {
              const b = t(g.getBoundingBox())
              const axis = o.arrangement === 'worldy' ? 1 : 0
              return [b.min[axis], b.max[axis]]
            }),
          )
          base[o.arrangement === 'worldy' ? 1 : 0] +=
            Math.max(...xs) - Math.min(...xs) + (o.spacing ?? m.settings.modelAbsoluteTolerance * 100)
        }
      }
      return out
    }
    if (cmd === 'MeshOutline') {
      const out = []
      for (const id of ids) {
        const g = objectAt(m, id, t).g
        if (!(g instanceof m.r.Mesh)) throw Error('Selecciona malles per al contorn.')
        const polys = modelTree(m, id)
          .triangles.map((f) => f.p.map((p) => project(proj, p).slice(0, 2)))
          .filter((f) => Math.abs(oriented(...f)) > 1e-12)
        for (const f of polys) if (oriented(...f) < 0) f.reverse()
        if (!polys.length) continue
        const cross = t(new manifold.CrossSection(polys, 'Positive'))
        for (const loop of cross.toPolygons()) {
          const p = [...loop, loop[0]].map((q) =>
            add(proj.origin, add(mul(proj.x, q[0]), mul(proj.y, q[1]))),
          )
          out.push(m.checkId(m.objects.addPolyline(p, t(m.attr('Contorn de malla')))))
        }
      }
      return out
    }
    if (cmd === 'Silhouette') {
      const s = []
      for (const id of ids) silhouetteEdges(m, id, proj, t, s, false)
      return stitchedPaths(s, m.settings.modelAbsoluteTolerance * 0.1).map((p) =>
        m.checkId(m.objects.addPolyline(p, t(m.attr('Silueta')))),
      )
    }
    const lines = visibleLinework(m, ids, proj, t),
      base = [0, 0, 0],
      visible = layer(m, 'Make2D · Visible', '#334454'),
      hidden = o.hiddenlines === 'yes' ? layer(m, 'Make2D · Oculta', '#9a9a9a') : null,
      out = lines.visible.flatMap((s) => addPath(m, s, visible, null, t, base))
    if (hidden !== null) for (const s of lines.hidden) out.push(...addPath(m, s, hidden, null, t, base))
    return out
  })
}
