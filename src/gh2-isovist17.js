import { V } from './math.js'
import { principal } from './gh2-covariance17.js'
import { plane, world, xyz } from './graph-gh2-geometry.js'
import { meshData } from './gh2-mesh-data.js'

function obstacle(g, p) {
  if (g?.op === 'DomainBox')
    return {
      type: 'box',
      plane: g.plane ?? world,
      intervals: g.args.map((d) => [Math.min(...d), Math.max(...d)]),
    }
  if (g?.op === 'Sphere') return { type: 'sphere', center: g.args[0], radius: g.args[1] }
  if (g?.kind === 'plane') return { type: 'plane', plane: g }
  const m = meshData(g, p),
    triangles = m.faces
      .flatMap((f) =>
        f.length === 4
          ? [
              [f[0], f[1], f[2]],
              [f[0], f[2], f[3]],
            ]
          : [f],
      )
      .map(([a, b, c]) => [
        m.vertices[a],
        V.sub(m.vertices[b], m.vertices[a]),
        V.sub(m.vertices[c], m.vertices[a]),
      ])
  if (!triangles.length || triangles.length > 12000)
    throw Error('La malla d’obstacles no té triangles o excedeix el límit de mostreig.')
  return { type: 'triangles', triangles }
}
function hit(o, q, v, epsilon) {
  if (o.type === 'box') {
    const d = V.sub(q, o.plane.origin),
      axes = [o.plane.x, o.plane.y, o.plane.n]
    let lo = -Infinity,
      hi = Infinity
    for (let i = 0; i < 3; i++) {
      const t = V.dot(v, axes[i]),
        a = V.dot(d, axes[i]),
        [m, M] = o.intervals[i]
      if (Math.abs(t) < 1e-14) {
        if (a < m || a > M) return Infinity
        continue
      }
      const x = (m - a) / t,
        y = (M - a) / t
      lo = Math.max(lo, Math.min(x, y))
      hi = Math.min(hi, Math.max(x, y))
      if (lo > hi) return Infinity
    }
    return lo >= epsilon ? lo : hi >= epsilon ? hi : Infinity
  }
  if (o.type === 'sphere') {
    const delta = V.sub(q, o.center),
      b = V.dot(v, delta),
      det = b * b - V.dot(delta, delta) + o.radius ** 2
    if (det < 0) return Infinity
    const root = Math.sqrt(det)
    return -b - root >= epsilon ? -b - root : -b + root >= epsilon ? -b + root : Infinity
  }
  if (o.type === 'plane') {
    const den = V.dot(o.plane.n, v),
      t = V.dot(V.sub(o.plane.origin, q), o.plane.n) / den
    return Math.abs(den) > 1e-14 && t >= epsilon ? t : Infinity
  }
  let best = Infinity
  for (const [a, e, f] of o.triangles) {
    const h = V.cross(v, f),
      det = V.dot(e, h)
    if (Math.abs(det) < 1e-14) continue
    const z = V.sub(q, a),
      u = V.dot(z, h) / det
    if (u < 0 || u > 1) continue
    const k = V.cross(z, e),
      b = V.dot(v, k) / det
    if (b < 0 || u + b > 1) continue
    const t = V.dot(f, k) / det
    if (t >= epsilon && t < best) best = t
  }
  return best
}
export function isovistField([base, n, radius, shapes, domain, metric, transition], p = {}) {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 8192 ||
    !(radius > 0) ||
    !shapes.length ||
    ![0, 1].includes(domain) ||
    ![0, 1, 2, 11, 12, 13, 14].includes(metric)
  )
    throw Error('El domini, la mètrica o la resolució de la isovista 3D no són compatibles.')
  if (metric === 12 && !(transition >= 0 && transition < radius))
    throw Error('La transició ha de cabre dins el radi de mostreig.')
  const pl = plane(base ?? world),
    golden = Math.PI * (3 - Math.sqrt(5)),
    directions = Array.from({ length: n }, (_, i) => {
      const z = domain === 1 ? 1 - (2 * (i + 0.5)) / n : (i + 0.5) / n,
        r = Math.sqrt(1 - z * z),
        a = i * golden
      return V.add(V.add(V.mul(pl.x, r * Math.cos(a)), V.mul(pl.y, r * Math.sin(a))), V.mul(pl.n, z))
    })
  return [
    {
      kind: 'gh2Field',
      type: 'isovist3D',
      metric,
      domain,
      transition,
      radius,
      directions,
      obstacles: shapes.map((g) => obstacle(g, p)),
      tolerance: p.model?.settings?.modelAbsoluteTolerance ?? 0.001,
    },
  ]
}
export function sampleIsovist(f, pos) {
  const q = xyz(pos),
    ds = f.directions.map((v) =>
      f.obstacles.reduce((d, o) => Math.min(d, hit(o, q, v, f.tolerance)), f.radius),
    ),
    hits = ds.filter((x) => x < f.radius)
  switch (f.metric) {
    case 0:
      return hits.length
    case 1:
      return hits.length / ds.length
    case 2:
      return ((f.domain === 1 ? 4 : 2) * Math.PI * (180 / Math.PI) ** 2 * hits.length) / ds.length
    case 11:
      return hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0
    case 12: {
      const x = Math.max(0, (Math.min(...ds) - f.transition) / (f.radius - f.transition)) * 0.5
      return 2 * x * x * (3 - 2 * x)
    }
    case 13:
      return (
        Math.hypot(...f.directions.reduce((s, v, i) => V.add(s, V.mul(v, ds[i] / ds.length)), [0, 0, 0])) /
        f.radius
      )
    case 14: {
      const eigen = principal(ds.map((d, i) => V.mul(f.directions[i], d))).eigen
      return eigen[0] > 0 ? 1 - Math.max(0, eigen[2]) / eigen[0] : 0
    }
  }
  throw Error('Mètrica d’isovista 3D desconeguda.')
}
