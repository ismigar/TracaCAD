import { filletCompound } from './gh2-compound-fillets.js'
import { owned } from './model.js'
import { V } from './math.js'
import { shape, unit } from './graph-gh2-geometry.js'
import { scalarAt } from './gh2-fields.js'

const segment = (a, b) => [a, b]
function filletAt(pts, i, radius) {
  const n = pts.length,
    B = pts[i],
    A = pts[(i + n - 1) % n],
    C = pts[(i + 1) % n]
  const u = unit(V.sub(A, B)),
    v = unit(V.sub(C, B)),
    angle = Math.acos(Math.max(-1, Math.min(1, V.dot(u, v))))
  if (Math.PI - angle < 1e-9) return null
  if (angle < 1e-8) throw Error('Un revolt de 180° impedeix construir l’arrodoniment.')
  const d = radius / Math.tan(angle / 2),
    centre = V.add(B, V.mul(unit(V.add(u, v)), radius / Math.sin(angle / 2)))
  return {
    before: V.add(B, V.mul(u, d)),
    after: V.add(B, V.mul(v, d)),
    mid: V.add(centre, V.mul(unit(V.sub(B, centre)), radius)),
    centre,
    d,
  }
}
function fromSegments(segs, p) {
  const r = p.kernel ?? p.model?.r
  if (!r) throw Error('Cal el nucli geomètric per unir trams i arcs.')
  return owned((keep) => {
    const c = keep(new r.PolyCurve())
    for (const seg of segs) {
      if (seg.length === 2) {
        if (V.dist(...seg) < 1e-10) continue
        if (!c.appendLine(keep(new r.Line(...seg))))
          throw Error('No s’han pogut unir els segments tangents.')
      } else if (!c.appendArc(keep(r.Arc.createFromPoints(...seg))))
        throw Error('No s’han pogut unir els arcs tangents.')
    }
    if (!c.isValid) throw Error('El resultat de l’arrodoniment és degenerat.')
    return shape('Native', [c.encode()])
  })
}
function pointsOf(g) {
  if (g?.op !== 'Polyline') throw Error('L’arrodoniment GH2 d’aquesta corba necessita segments rectes.')
  const raw = g.args[0],
    closed = V.dist(raw[0], raw.at(-1)) < 1e-9,
    pts = closed ? raw.slice(0, -1) : raw
  if (pts.length < 3) throw Error('Calen almenys tres vèrtexs per fer l’arrodoniment.')
  return { pts, closed }
}
export function filletAll([g, radius], p) {
  if (g?.op === 'Native') {
    if (!Number.isFinite(radius)) throw Error('El radi de l’arrodoniment ha de ser finit.')
    return [radius ? filletCompound(g, Math.abs(radius), p) : g]
  }
  const { pts, closed } = pointsOf(g),
    r = Math.abs(radius),
    n = pts.length
  if (!Number.isFinite(r)) throw Error('El radi de l’arrodoniment ha de ser finit.')
  if (!r) return [g]
  const cuts = pts.map((_, i) => (closed || (i > 0 && i < n - 1) ? filletAt(pts, i, r) : null)),
    parts = []
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n,
      a = cuts[i],
      b = cuts[j]
    if ((a?.d ?? 0) + (b?.d ?? 0) > V.dist(pts[i], pts[j]) + 1e-9)
      throw Error('Aquest costat obliga a reduir el radi d’un o més arrodoniments.')
    parts.push(segment(a?.after ?? pts[i], b?.before ?? pts[j]))
    if (b) parts.push([b.before, b.mid, b.after])
  }
  return [fromSegments(parts, p)]
}
export function filletOne([g, locus, field], p) {
  const { pts, closed } = pointsOf(g),
    n = pts.length,
    lengths = [0],
    last = closed ? n : n - 1
  for (let i = 0; i < last; i++) lengths.push(lengths.at(-1) + V.dist(pts[i], pts[(i + 1) % n]))
  const mode = locus?.mode ?? 0,
    loc = locus?.value ?? locus
  if (![0, 1, 2].includes(mode) || !Number.isFinite(loc))
    throw Error('El locus d’arrodoniment és invàlid.')
  const value = mode === 2 ? loc * lengths.at(-1) : loc,
    keys = mode ? lengths : lengths.map((_, i) => i)
  let i = keys.findIndex((x) => Math.abs(x - value) <= 1e-8)
  if (i === n && closed) i = 0
  if (i < 0 || (!closed && (!i || i === n - 1)))
    throw Error('El locus ha de coincidir amb un vèrtex interior de la polilínia.')
  const radius = Math.abs(scalarAt(field, pts[i]))
  if (!radius) return [null, g, null]
  const arc = filletAt(pts, i, radius),
    pre = pts[(i + n - 1) % n],
    post = pts[(i + 1) % n]
  if (!arc || arc.d > Math.min(V.dist(pre, pts[i]), V.dist(pts[i], post)) + 1e-9)
    throw Error('Aquest radi no cap entre els segments adjacents.')
  const { before, mid, after, centre } = arc,
    small = [before, mid, after],
    parts = []
  if (closed) {
    const path = [after, ...Array.from({ length: n - 1 }, (_, k) => pts[(i + k + 1) % n]), before]
    for (let k = 1; k < path.length; k++) parts.push(segment(path[k - 1], path[k]))
    parts.push(small)
  } else {
    const front = [...pts.slice(0, i), before],
      back = [after, ...pts.slice(i + 1)]
    for (let k = 1; k < front.length; k++) parts.push(segment(front[k - 1], front[k]))
    parts.push(small)
    for (let k = 1; k < back.length; k++) parts.push(segment(back[k - 1], back[k]))
  }
  const alternate = [
    segment(before, pts[i]),
    segment(pts[i], after),
    [after, V.sub(V.mul(centre, 2), mid), before],
  ]
  return [shape('Arc', small), fromSegments(parts, p), fromSegments(alternate, p)]
}
