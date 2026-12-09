import { V } from './math.js'
import { toNewKernel } from './cad-kernel-bridge.js'
import { asBoundary } from './cad-intersections.js'
import { readTopology, writeTopology, allTrims, joinTopology } from './cad-brep-topology.js'
export function sphereData(m, g, t) {
  const b = asBoundary(m, g, t)
  if (!b || !b.isSolid || !m.subdKernel || t(b.faces()).count !== 1) return null
  const f = t(t(toNewKernel(m, b, t).faces).get(0)),
    [ok, S] = f.tryGetSphere(m.settings.modelAbsoluteTolerance * 0.005)
  if (!ok) return null
  const p = S.EquatorialPlane.Origin
  return { c: [p.X, p.Y, p.Z], r: S.Radius, b }
}
export function spherePair(A, B, tol) {
  const v = V.sub(B.c, A.c),
    d = Math.hypot(...v)
  if (d < tol * 0.02 && Math.abs(A.r - B.r) < tol * 0.02) return { kind: 'identical' }
  if (d > A.r + B.r + tol * 0.02) return { kind: 'apart' }
  if (d < Math.abs(A.r - B.r) - tol * 0.02) return { kind: 'inside', big: A.r > B.r ? 0 : 1 }
  const n = V.unit(v),
    x = (A.r * A.r - B.r * B.r + d * d) / (2 * d),
    center = V.add(A.c, V.mul(n, x)),
    radius = Math.sqrt(Math.max(0, A.r * A.r - x * x)),
    X = V.unit(V.cross(n, Math.abs(n[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0]))
  return {
    kind: radius <= tol * 0.02 ? 'tangent' : 'cross',
    n,
    x,
    X,
    center,
    radius,
    d,
    inside: d < Math.max(A.r, B.r),
  }
}
function cap(m, S, N, X, latitude, north, inward, t) {
  const r = m.r,
    lo = north ? latitude : -Math.PI / 2,
    hi = north ? Math.PI / 2 : latitude,
    p = (a) => V.add(S.c, V.add(V.mul(X, S.r * Math.cos(a)), V.mul(N, S.r * Math.sin(a)))),
    a = t(r.Arc.createFromPoints(p(lo), p((lo + hi) / 2), p(hi)))
  if (!a.isValid) throw Error('No s’ha pogut construir la meridiana esfèrica.')
  const curve = t(a.toNurbsCurve()),
    axis = t(new r.Line(S.c, V.add(S.c, N))),
    s = t(r.RevSurface.create(curve, axis, 0, Math.PI * 2)),
    b = t(r.Brep.createFromRevSurface(s, false, false)),
    f = t(t(b.faces()).get(0)),
    u = f.domain(0),
    v = f.domain(1),
    U = (u[0] + u[1]) / 2,
    W = (v[0] + v[1]) / 2,
    n = f.normalAt(U, W),
    out = V.dot(n, V.sub(f.pointAt(U, W), S.c)) * (f.orientationIsReversed ? -1 : 1) > 0
  const q = readTopology(m, b, t)
  if (out === inward) q.faces.forEach((f) => (f.rev = !f.rev))
  return q
}
function common(m, A, B, data, operation, t) {
  const N = data.n,
    X = data.X,
    alpha = Math.asin(Math.max(-1, Math.min(1, data.x / A.r))),
    beta = Math.asin(Math.max(-1, Math.min(1, (data.x - data.d) / B.r))),
    left = cap(m, A, N, X, alpha, operation === 'intersection', false, t),
    right = cap(m, B, N, X, beta, operation === 'union', operation === 'difference', t),
    naked = (q) => q.es.filter((e) => allTrims(q).filter((c) => c.e === e).length === 1),
    e = naked(left),
    f = naked(right)
  if (e.length !== 1 || f.length !== 1) throw Error('El casquet esfèric no té un sol límit circular.')
  const record = {
    es: [...left.es, ...right.es],
    vs: [...left.vs, ...right.vs],
    faces: [...left.faces, ...right.faces],
  }
  joinTopology(record, e[0], f[0], m.settings.modelAbsoluteTolerance)
  const q = writeTopology(m, record.faces, t)
  if (!q.isSolid) throw Error('Els casquets no han produït un sòlid tancat.')
  return q
}
export function sphericalBoolean(m, cmd, ids, args, opt, t) {
  const second = args[0] || [],
    all = cmd === 'SolidUnion' ? ids : [...ids, ...second]
  if (all.length !== 2 || (cmd !== 'SolidUnion' && (ids.length !== 1 || second.length !== 1)))
    return null
  const spheres = all.map((id) => {
    const obj = t(m.objects.findId(id)),
      g = t(obj.geometry())
    return sphereData(m, g, t)
  })
  if (spheres.some((q) => !q)) return null
  const [A, B] = spheres,
    tol = m.settings.modelAbsoluteTolerance,
    d = spherePair(A, B, tol),
    use = (i) => t(spheres[i].b.duplicate())
  function output(op) {
    if (d.kind === 'cross') return [common(m, A, B, d, op, t)]
    if (d.kind === 'identical') return op === 'difference' ? [] : [use(0)]
    if (d.kind === 'apart' || (d.kind === 'tangent' && !d.inside))
      return op === 'union' ? [use(0), use(1)] : op === 'difference' ? [use(0)] : []
    const big = d.big ?? (A.r >= B.r ? 0 : 1)
    if (op === 'union') return [use(big)]
    if (op === 'intersection') return [use(1 - big)]
    if (big === 1) return []
    const shell = use(0),
      hole = use(1)
    hole.flip()
    shell.append(hole)
    if (!shell.isSolid || !shell.isValid)
      throw Error('No s’ha pogut conservar la cavitat de l’esfera interior.')
    return [shell]
  }
  const op = { SolidUnion: 'union', SolidIntersection: 'intersection', SolidDifference: 'difference' },
    results =
      cmd === 'SolidSplit' ? [...output('difference'), ...output('intersection')] : output(op[cmd]),
    attr = t(t(m.objects.findId(ids[0])).attributes())
  if (opt.deleteinput !== 'no') for (const id of cmd === 'SolidSplit' ? ids : all) m.objects.delete(id)
  return results.map((g) => m.checkId(m.objects.addBrep(g, attr)))
}
