import { V } from './math.js'
import { asBoundary } from './cad-intersections.js'
import { curveLengthMap } from './graph-curves.js'
const P = (label) => ({ type: 'point', label }),
  base = P('Punt base'),
  target = P('Nova posició'),
  cfg = (label, ...args) => [label, 'Deformació', args, 1]
export const softCommands = {
  SoftEditCrv: cfg('Edició amb caiguda al llarg de la corba', base, target),
  SoftEditSrf: cfg('Edició amb caiguda en U i V', base, target),
  SoftMove: cfg(
    'Desplaçament amb zona d’influència',
    base,
    { type: 'number', measure: 'radius', label: 'Radi d’influència' },
    target,
  ),
  Angle: [
    'Angle entre dos segments',
    'Mesura',
    [
      P('Inici del primer segment'),
      P('Final del primer segment'),
      P('Inici del segon segment'),
      P('Final del segon segment'),
    ],
    0,
  ],
  What: ['Detalls dels objectes', 'Mesura', [], 1],
}
export function softOption(cmd, s) {
  if (!Object.hasOwn(softCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    n = Number(v),
    keys = {
      SoftEditCrv: ['distance', 'fixends'],
      SoftEditSrf: ['u_distance', 'v_distance', 'fixedges', 'dirconstraint'],
      SoftMove: ['vertical'],
    }
  if (![...(keys[cmd] || []), 'copy'].includes(key)) throw Error('Opció d’edició suau invàlida.')
  if (
    (['vertical', 'fixends', 'fixedges', 'copy'].includes(key) && ['yes', 'no'].includes(value)) ||
    (key === 'dirconstraint' && ['none', 'srfnormal', 'utangent', 'vtangent'].includes(value))
  )
    return { key, value }
  if (['distance', 'u_distance', 'v_distance'].includes(key) && Number.isFinite(n) && n > 0)
    return { key, value: n }
  throw Error('Opció d’edició suau invàlida.')
}
function fade(d, r) {
  const u = Math.min(1, Math.abs(d) / r)
  return 1 - u * u * (3 - 2 * u)
}
function stations(c, params, t) {
  let total = 0,
    old = c.domain[0]
  return params.map((s) => {
    const u = Math.min(c.domain[1], Math.max(c.domain[0], s))
    if (u > old + 1e-11) {
      const a = t(c.trim(old, u))
      total += curveLengthMap(a).total
    }
    old = u
    return total
  })
}
const hom = (P, d, k) => [P[0] + d[0] * P[3] * k, P[1] + d[1] * P[3] * k, P[2] + d[2] * P[3] * k, P[3]]
function moveCV(out, pick, target, items, sample, influence, fixed) {
  const near = items.reduce((a, b) => (V.dist(a.p, pick) < V.dist(b.p, pick) ? a : b)),
    delta = typeof target === 'function' ? target(near) : V.sub(target, near.p),
    weights = items.map((item) => (fixed(item) ? 0 : influence(item, near))),
    position = sample(near)
  if (Math.hypot(...delta) < 1e-12) throw Error('El desplaçament és nul.')
  for (let i = 0; i < items.length; i++) items[i].set(hom(items[i].raw, [1, 0, 0], weights[i]))
  const gain = sample(near)[0] - position[0]
  if (Math.abs(gain) < 1e-10) throw Error('L’ancoratge està fix o no té cap control amb influència.')
  for (let i = 0; i < items.length; i++) items[i].set(hom(items[i].raw, delta, weights[i] / gain))
  return out
}
function curveEdit(m, g, args, o, t) {
  if (!(g instanceof m.r.Curve)) throw Error('Selecciona una corba.')
  const out = t(g.toNurbsCurve()),
    cv = t(out.points()),
    range = out.domain,
    params = Array.from({ length: cv.count }, (_, i) =>
      Math.max(range[0], Math.min(range[1], out.grevilleParameter(i))),
    ),
    u = stations(out, params, t),
    L = curveLengthMap(out).total,
    R = o.distance ?? L / 4,
    items = params.map((s, i) => ({ i, s, p: out.pointAt(s), raw: cv.get(i), set: (q) => cv.set(i, q) }))
  return moveCV(
    out,
    ...args,
    items,
    (n) => out.pointAt(n.s),
    (q, n) => {
      const l = Math.abs(u[q.i] - u[n.i])
      return fade(out.isClosed ? Math.min(l, L - l) : l, R)
    },
    (q) => o.fixends === 'yes' && !out.isClosed && (q.i === 0 || q.i === cv.count - 1),
  )
}
function surfEdit(m, g, args, o, t) {
  const b = asBoundary(m, g, t)
  if (!b || !b.isSurface || t(b.faces()).count !== 1)
    throw Error('L’edició suau necessita una superfície sense retalls.')
  const out = t(t(t(b.faces()).get(0)).toNurbsSurface()),
    cv = t(out.points()),
    U = t(out.knotsU()).toList(),
    W = t(out.knotsV()).toList(),
    deg = [out.degree(0), out.degree(1)],
    at = (kn, p, n) =>
      Array.from({ length: n }, (_, i) => kn.slice(i, i + p).reduce((a, b) => a + b, 0) / p),
    us = at(U, deg[0], cv.countU),
    vs = at(W, deg[1], cv.countV),
    items = []
  const u = stations(t(out.isoCurve(0, vs[Math.floor(vs.length / 2)])), us, t),
    v = stations(t(out.isoCurve(1, us[Math.floor(us.length / 2)])), vs, t),
    ru = o.u_distance ?? u.at(-1) / 4,
    rv = o.v_distance ?? v.at(-1) / 4
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < vs.length; j++)
      items.push({
        i,
        j,
        u: us[i],
        v: vs[j],
        p: out.pointAt(us[i], vs[j]),
        raw: cv.get(i, j),
        set: (q) => cv.set(i, j, q),
      })
  return moveCV(
    out,
    args[0],
    (n) => {
      const delta = V.sub(args[1], n.p),
        axis =
          o.dirconstraint === 'srfnormal'
            ? out.normalAt(n.u, n.v)
            : o.dirconstraint === 'utangent'
              ? t(out.isoCurve(0, n.v)).tangentAt(n.u)
              : o.dirconstraint === 'vtangent'
                ? t(out.isoCurve(1, n.u)).tangentAt(n.v)
                : null
      return axis ? V.mul(axis, V.dot(delta, axis)) : delta
    },
    items,
    (n) => out.pointAt(n.u, n.v),
    (q, n) => fade(u[q.i] - u[n.i], ru) * fade(v[q.j] - v[n.j], rv),
    (q) =>
      o.fixedges === 'yes' && (q.i === 0 || q.j === 0 || q.i === us.length - 1 || q.j === vs.length - 1),
  )
}
export function measureExtra(m, cmd, ids, args) {
  if (cmd === 'What')
    return ids
      .map((id) =>
        m.withObject(id, (g, a, t) => {
          const b = g.getBoundingBox(),
            kind = m.entries().find((i) => i.id === id)?.kind,
            detail =
              g instanceof m.r.Curve
                ? 'grau ' + g.degree + ', ' + g.spanCount + ' trams'
                : g instanceof m.r.Brep
                  ? t(g.faces()).count + ' cares, ' + t(g.edges()).count + ' arestes'
                  : g instanceof m.r.Mesh
                    ? t(g.vertices()).count + ' vèrtexs, ' + t(g.faces()).count + ' cares'
                    : g instanceof m.r.SubD
                      ? g.faceCount + ' cares'
                      : ''
          return [
            a.name || kind,
            kind,
            id,
            detail,
            g.isValid ? 'vàlid' : 'invàlid',
            'límits ' +
              b.min.map((x) => Number(x.toPrecision(7))).join(', ') +
              ' a ' +
              b.max.map((x) => Number(x.toPrecision(7))).join(', '),
          ]
            .filter(Boolean)
            .join(' · ')
        }),
      )
      .join('\n')
  const [a, b, c, d] = args,
    x = V.sub(b, a),
    y = V.sub(d, c),
    den = Math.hypot(...x) * Math.hypot(...y)
  if (!den) throw Error('Els dos segments han de tenir longitud.')
  return (
    'Angle ' +
    Number(((Math.acos(Math.max(-1, Math.min(1, V.dot(x, y) / den))) * 180) / Math.PI).toPrecision(9)) +
    '°'
  )
}
export function executeSoft(m, cmd, ids, args, ax, o) {
  if (o.copy !== 'yes') m.editable(ids)
  return ids.map((id) =>
    m.withObject(id, (g, a, t) => {
      let q
      if (cmd === 'SoftMove') {
        const [anchor, R, dest] = args
        if (!(R > 0)) throw Error('El radi ha de ser positiu.')
        const b = g.getBoundingBox(),
          P = V.mul(V.add(b.min, b.max), 0.5),
          f = fade(V.dist(P, anchor), R),
          delta = V.sub(dest, anchor),
          v = o.vertical === 'yes' ? V.mul(ax.n, V.dot(delta, ax.n)) : delta
        q = t(g.duplicate())
        if (!q.translate(V.mul(v, f))) throw Error('No s’ha pogut aplicar el desplaçament.')
      } else q = cmd === 'SoftEditCrv' ? curveEdit(m, g, args, o, t) : surfEdit(m, g, args, o, t)
      if (!q.isValid) throw Error('El canvi donaria geometria invàlida.')
      if (o.copy !== 'yes') m.objects.delete(id)
      return m.checkId(m.objects.add(q, a))
    }),
  )
}
