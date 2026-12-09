import { geometryFor } from './display.js'
import { selectionVolume } from './cad-select-volume-object.js'
import { V } from './math.js'
import { historyOutputs } from './surface-history.js'
const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'radius', label }),
  obj = (label) => ({ type: 'object', label }),
  cmd = (label, args = []) => [label, 'Selecció', args]
export const selection15 = {
  SelLast: cmd('Selecció dels darrers objectes modificats'),
  SelPrev: cmd('Selecció anterior'),
  SelParents: cmd('Selecciona els pares de l’historial'),
  SelChildren: cmd('Selecciona els fills de l’historial'),
  SelObjectsWithHistory: cmd('Selecciona objectes amb historial'),
  SelDup: cmd('Selecciona duplicats'),
  SelDupAll: cmd('Selecciona tots els objectes duplicats'),
  SelSmall: cmd('Selecciona objectes petits', [n('Longitud màxima de la diagonal de la caixa')]),
  SelCircular: cmd('Selecció circular en pantalla', [
    p('Centre de la selecció'),
    p('Punt de la circumferència'),
  ]),
  SelRectangular: cmd('Selecció rectangular en pantalla', [p('Primer vèrtex'), p('Vèrtex oposat')]),
  SelBox: cmd('Selecció per caixa', [
    p('Primer vèrtex'),
    p('Vèrtex oposat de la base'),
    { type: 'number', measure: 'height', label: 'Alçada' },
  ]),
  SelVolumeObject: cmd('Selecció per objecte tancat', [obj('Selecciona el volum de selecció')]),
  SelVolumeSphere: cmd('Selecció per esfera', [p('Centre'), n('Radi')]),
  SelBoundary: cmd('Selecciona dins d’una corba de contorn', [
    obj('Selecciona una corba plana tancada'),
  ]),
  SelFence: cmd('Selecciona els objectes que travessen la línia', [
    p('Inici de la tanca'),
    p('Final de la tanca'),
  ]),
}
const modeCommands = new Set([
  'SelCircular',
  'SelRectangular',
  'SelBox',
  'SelVolumeSphere',
  'SelVolumeObject',
  'SelBoundary',
])
export function select15Option(cmd, token) {
  if (!Object.hasOwn(selection15, cmd) || !token.includes('=')) return null
  const [, k, v] = /^_?(selectionmode|deselectothersbeforeselect)=_?(\w+)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    (key === 'selectionmode' &&
      modeCommands.has(cmd) &&
      ['window', 'crossing', 'invertwindow', 'invertcrossing'].includes(value)) ||
    (key === 'deselectothersbeforeselect' &&
      ['SelParents', 'SelChildren', 'SelLast', 'SelPrev'].includes(cmd) &&
      ['yes', 'no'].includes(value))
  )
    return { key, value }
  throw Error('Opció de selecció invàlida.')
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
  between = (x, a, b) => x >= Math.min(a, b) - 1e-9 && x <= Math.max(a, b) + 1e-9
function intersects(a, b, c, d) {
  const q = [cross(a, b, c), cross(a, b, d), cross(c, d, a), cross(c, d, b)]
  if (q[0] * q[1] < 0 && q[2] * q[3] < 0) return true
  return [
    [q[0], c, a, b],
    [q[1], d, a, b],
    [q[2], a, c, d],
    [q[3], b, c, d],
  ].some(([v, p, l, r]) => Math.abs(v) < 1e-9 && between(p[0], l[0], r[0]) && between(p[1], l[1], r[1]))
}
function inside(p, ring) {
  let hit = false
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const v = ring[a],
      w = ring[b]
    if (Math.abs(cross(v, w, p)) < 1e-8 && between(p[0], v[0], w[0]) && between(p[1], v[1], w[1]))
      return true
    if (v[1] > p[1] !== w[1] > p[1] && p[0] < ((w[0] - v[0]) * (p[1] - v[1])) / (w[1] - v[1]) + v[0])
      hit = !hit
  }
  return hit
}
function geometrySamples(data) {
  const pts = [...data.points],
    segments = [],
    tris = []
  for (const path of data.paths) {
    const base = pts.length
    pts.push(...path)
    for (let j = 1; j < path.length; j++) segments.push([base + j - 1, base + j])
  }
  for (const b of data.meshes) {
    const base = pts.length,
      p = b.position
    for (let i = 0; i < p.length; i += 3) pts.push([p[i], p[i + 1], p[i + 2]])
    for (let i = 0; i < b.index.length; i += 3) {
      const v = [base + b.index[i], base + b.index[i + 1], base + b.index[i + 2]]
      tris.push(v)
      segments.push([v[0], v[1]], [v[1], v[2]], [v[2], v[0]])
    }
  }
  return { pts, segments, tris }
}
function keyGeometry(m, g, t) {
  const r = m.r
  if (g instanceof r.Point) return 'P:' + g.location.join('/')
  if (g instanceof r.Curve) {
    const c = t(g.toNurbsCurve()),
      cv = t(c.points()),
      kn = t(c.knots()),
      p = Array.from({ length: cv.count }, (_, i) => cv.get(i)),
      t0 = kn.get(0),
      length = kn.get(kn.count - 1) - t0,
      knots = Array.from({ length: kn.count }, (_, i) =>
        Number(((kn.get(i) - t0) / (length || 1)).toPrecision(12)),
      ),
      ways = [
        JSON.stringify([c.degree, knots, p]),
        JSON.stringify([
          c.degree,
          knots.map((x) => Number((1 - x).toPrecision(12))).reverse(),
          [...p].reverse(),
        ]),
      ]
    return 'C:' + ways.sort()[0]
  }
  return String(g.objectType.value) + ':' + g.encode().data
}
export function runSelect15(m, name, ids, args, axes, opts, h, view) {
  const valid = m.entries().filter((x) => x.visible && !x.locked),
    allowed = new Set(valid.map((e) => e.id)),
    result = new Set(),
    extend = () => opts.deselectothersbeforeselect === 'no' && ids.forEach((id) => result.add(id))
  if (name === 'SelLast' || name === 'SelPrev') {
    const list = name === 'SelLast' ? h.lastChangedIds?.() : h.previousSelection?.()
    if (!list) throw Error('El visor no té cap historial de selecció.')
    extend()
    for (const id of list) if (allowed.has(id)) result.add(id)
    return [...result]
  }
  if (['SelParents', 'SelChildren', 'SelObjectsWithHistory'].includes(name)) {
    let records = []
    try {
      records = JSON.parse(m.documentText('tracacad.surface-history.v1') || '[]')
    } catch {}
    extend()
    for (const r of records) {
      const outputs=historyOutputs(r).filter(id=>allowed.has(id))
      if (!r.inputs?.length || !outputs.length) continue
      if (
        name === 'SelObjectsWithHistory' ||
        (name === 'SelChildren' && (!ids.length || r.inputs.some((id) => ids.includes(id))))
      )
        for (const id of outputs) result.add(id)
      if (name === 'SelParents' && (!ids.length || outputs.some(id=>ids.includes(id))))
        for (const id of r.inputs) if (allowed.has(id)) result.add(id)
    }
    return [...result]
  }
  if (name === 'SelDup' || name === 'SelDupAll') {
    const groups = new Map()
    for (const e of valid)
      m.withObject(e.id, (g, _, t) => {
        const k = keyGeometry(m, g, t)
        if (groups.has(k)) {
          result.add(e.id)
          if (name === 'SelDupAll') result.add(groups.get(k))
        } else groups.set(k, e.id)
      })
    return [...result]
  }
  if (name === 'SelSmall') {
    if (!(args[0] > 0)) throw Error('La mida màxima ha de ser positiva.')
    for (const e of valid)
      m.withObject(e.id, (g, _, t) => {
        const b = t(g.getBoundingBox())
        if (V.dist(b.min, b.max) < args[0]) result.add(e.id)
      })
    return [...result]
  }
  const project = h.screenPoint
      ? (p) => h.screenPoint(view, p)
      : (p) => [V.dot(p, axes.x), V.dot(p, axes.y)],
    [a, b, c] = args,
    mode = opts.selectionmode || 'window',
    volume = ['SelBox', 'SelVolumeSphere'].includes(name),
    fence = name === 'SelFence'
  if (name === 'SelVolumeObject') {
    const matches = selectionVolume(m,a)
    return valid.filter(e => e.id !== a && matches(geometrySamples(geometryFor(m,e.id)),e.id,mode)).map(e => e.id)
  }
  let ring, pointInside, segmentCross
  if (volume) {
    if (name === 'SelBox') {
      const local = (p) => [
          V.dot(V.sub(p, a), axes.x),
          V.dot(V.sub(p, a), axes.y),
          V.dot(V.sub(p, a), axes.n),
        ],
        B = local(b)
      if (Math.abs(B[0] * B[1] * c) < 1e-10) throw Error('Caixa de selecció degenerada.')
      pointInside = (p) => local(p).every((v, i) => between(v, 0, [B[0], B[1], c][i]))
    } else {
      if (!(b > 0)) throw Error('El radi ha de ser positiu.')
      pointInside = (p) => V.dist(a, p) <= b
    }
  } else {
    if (name === 'SelBoundary') {
      m.withObject(a, (g) => {
        if (!(g instanceof m.r.Curve) || !g.isClosed) throw Error('Cal una corba de contorn tancada.')
      })
      ring = geometryFor(m, a).paths[0].map(project).filter(Boolean)
    } else if (name === 'SelCircular') {
      const A = project(a),
        B = project(b),
        r = Math.hypot(B[0] - A[0], B[1] - A[1])
      if (!r) throw Error('El cercle de selecció necessita un radi.')
      ring = Array.from({ length: 160 }, (_, i) => [
        A[0] + r * Math.cos((2 * Math.PI * i) / 160),
        A[1] + r * Math.sin((2 * Math.PI * i) / 160),
      ])
      pointInside = (p) => Math.hypot(p[0] - A[0], p[1] - A[1]) <= r + 1e-9
      segmentCross = (p, q) => {
        const d = [q[0] - p[0], q[1] - p[1]],
          k = Math.max(
            0,
            Math.min(1, ((A[0] - p[0]) * d[0] + (A[1] - p[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)),
          )
        return pointInside([p[0] + k * d[0], p[1] + k * d[1]])
      }
    } else {
      const A = project(a),
        B = project(b)
      ring = fence ? [A, B] : [A, [B[0], A[1]], B, [A[0], B[1]]]
    }
    if (!ring?.length) throw Error('No s’ha pogut projectar el contorn de selecció.')
    pointInside ||= (p) => !fence && inside(p, ring)
    segmentCross ||= (p, q) => ring.some((v, i) => intersects(p, q, v, ring[(i + 1) % ring.length]))
  }
  for (const e of valid) {
    if (name === 'SelBoundary' && e.id === a) continue
    const data = geometrySamples(geometryFor(m, e.id)),
      pts = volume ? data.pts : data.pts.map(project)
    if (!pts.length) continue
    const states = pts.map((p) => !!p && pointInside(p)),
      all = states.every(Boolean)
    let overlaps = states.some(Boolean)
    if (!volume && !overlaps && (mode !== 'window' || fence)) {
      overlaps = data.segments.some(([i, j]) => pts[i] && pts[j] && segmentCross(pts[i], pts[j]))
      if (!overlaps && !fence)
        overlaps = data.tris.some(
          (tri) =>
            tri.every((i) => pts[i]) &&
            inside(
              ring[0],
              tri.map((i) => pts[i]),
            ),
        )
    }
    if (
      fence
        ? data.segments.some(([i, j]) => pts[i] && pts[j] && segmentCross(pts[i], pts[j]))
        : mode === 'window'
          ? all
          : mode === 'crossing'
            ? overlaps
            : mode === 'invertwindow'
              ? !overlaps
              : !all
    )
      result.add(e.id)
  }
  return [...result]
}
