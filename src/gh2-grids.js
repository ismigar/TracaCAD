import { at, plane, point, shape } from './graph-gh2-geometry.js'
import { mapTrees } from './gh2-point-groups.js'
import { owned } from './model.js'
const tau = 2 * Math.PI
const flat = (items) => [{ path: [], items }]
const metadata = (g, meta) => ({ ...g, gh2Meta: meta })
function grouped(items, structure, keys) {
  if (structure === 0) return flat(items)
  const key = keys[structure - 1]
  if (!key) throw Error('L’estructura de les branques de la graella és desconeguda.')
  const groups = new Map()
  for (const item of items) {
    const id = item.gh2Meta[key]
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(item)
  }
  return [...groups].sort(([a], [b]) => a - b).map(([id, group]) => ({ path: [id], items: group }))
}
function gridRange(d) {
  const a = d?.min ?? 0,
    b = d?.max ?? d
  if (![a, b].every(Number.isFinite)) throw Error('Cal un interval finit per a la graella.')
  return [Math.floor(Math.min(a, b)), Math.ceil(Math.max(a, b))]
}
export function hexagons([base, du, dv, size, metric], params = {}) {
  const pl = plane(base),
    [u0, u1] = gridRange(du),
    [v0, v1] = gridRange(dv),
    s = Math.sqrt(3),
    r = [size, (2 * size) / s, size / 6, size / s, Math.sqrt((2 * size) / (3 * s))][metric]
  if (!(r > 0) || (u1 - u0 + 1) * (v1 - v0 + 1) > 50000) throw Error('Mida o nombre d’hexàgons invàlid.')
  const points = new Map(),
    cells = []
  for (let i = u0; i <= u1; i++)
    for (let j = v0; j <= v1; j++) {
      const odd = Math.abs(i) % 2,
        x = 1.5 * i * r,
        y = (j + odd / 2) * s * r,
        poly = []
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3,
          p = at(pl, x + r * Math.cos(a), y + r * Math.sin(a)),
          key = p.map((v) => Math.round(v * 1e8)).join(',')
        poly.push(p)
        if (!points.has(key))
          points.set(
            key,
            metadata(point(p), {
              U: i + [1, 1, 0, 0, 0, 1][k],
              V: 2 * j + (odd ? [2, 3, 3, 2, 1, 1] : [1, 2, 2, 1, 0, 0])[k],
            }),
          )
      }
      poly.push(poly[0])
      cells.push(metadata(shape('Polyline', [poly], pl), { U: i, V: j }))
    }
  return [[...points.values()], cells].map((items) => grouped(items, params.structure ?? 0, ['U', 'V']))
}
function arcCell(pl, r, inner, outer, i, n) {
  if (!r) throw Error('Cal el nucli de geometria per construir els sectors amb arcs exactes.')
  const a = (tau * i) / n,
    b = (tau * (i + 1)) / n
  const polar = (radius, t) => at(pl, radius * Math.cos(t), radius * Math.sin(t))
  return owned((keep) => {
    const c = keep(new r.PolyCurve())
    const arc = (radius, u, v) => {
      const a = keep(
        r.Arc.createFromPoints(polar(radius, u), polar(radius, (u + v) / 2), polar(radius, v)),
      )
      if (!c.appendArc(a)) throw Error('No s’ha pogut unir l’arc del sector.')
    }
    const line = (from, to) => {
      if (!c.appendLine(keep(new r.Line(from, to))))
        throw Error('No s’ha pogut unir el radi del sector.')
    }
    if (n === 1 && inner === 0) return shape('Circle', [pl.origin, outer], pl)
    line(polar(inner, a), polar(outer, a))
    if (n === 1) {
      arc(outer, a, Math.PI)
      arc(outer, Math.PI, b)
    } else arc(outer, a, b)
    line(polar(outer, b), polar(inner, b))
    if (inner > 1e-12) {
      if (n === 1) {
        arc(inner, b, Math.PI)
        arc(inner, Math.PI, a)
      } else arc(inner, b, a)
    }
    if (!c.isValid || !c.isClosed) throw Error('El sector radial no tanca en el nucli de geometria.')
    return shape('Native', [c.encode()], pl)
  })
}
export function radial([base, lines, rings, size, metric], params = {}) {
  const pl = plane(base),
    r = params.kernel ?? params.model?.r
  if (
    !Number.isSafeInteger(lines) ||
    lines < 1 ||
    !(rings > 0) ||
    !(size > 0) ||
    lines * Math.ceil(rings) > 20000 ||
    ![0, 1].includes(metric)
  )
    throw Error('Dimensions invàlides per a la graella radial.')
  const pts = [metadata(point(pl.origin), { R: 0, C: 0 })],
    cells = [],
    spokes = [],
    circles = []
  let prev = 0
  for (let j = 0; j < rings; j++) {
    const width = size * Math.min(1, rings - j),
      radius = metric ? Math.sqrt(prev ** 2 + (width * lines) / Math.PI) : prev + width
    circles.push(metadata(shape('Circle', [pl.origin, radius], pl), { C: j + 1 }))
    for (let i = 0; i < lines; i++) {
      const a = (tau * i) / lines
      pts.push(metadata(point(at(pl, radius * Math.cos(a), radius * Math.sin(a))), { C: j + 1, R: i }))
      cells.push(metadata(arcCell(pl, r, prev, radius, i, lines), { C: j, R: i }))
    }
    prev = radius
  }
  for (let i = 0; i < lines; i++) {
    const a = (tau * i) / lines
    spokes.push(
      metadata(shape('Line', [pl.origin, at(pl, prev * Math.cos(a), prev * Math.sin(a))], pl), { R: i }),
    )
  }
  const group = (items) => grouped(items, params.structure ?? 0, ['R', 'C'])
  return [group(pts), group(cells), flat(spokes), flat(circles)]
}
export const gridTreeOps = {
  gh2HexagonGrid: (ts, p, w) => mapTrees(ts, [], 2, hexagons, w, p),
  gh2RadialGrid: (ts, p, w) => mapTrees(ts, [], 4, radial, w, p),
}
