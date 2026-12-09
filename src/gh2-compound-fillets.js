import { V } from './math.js'
import { owned } from './model.js'
import { withCurve } from './graph-curves.js'
import { shape, unit, point } from './graph-gh2-geometry.js'
import { closestGeometry } from './graph-gh2-spatial.js'
const norm = (v) => Math.hypot(...v),
  plus = (a, b, k) => V.add(a, V.mul(b, k))
function intersect(a, b, n) {
  if (a.dir && b.dir) {
    const d = V.dot(V.cross(a.dir, b.dir), n)
    return Math.abs(d) < 1e-12 ? [] : [plus(a.p, a.dir, V.dot(V.cross(V.sub(b.p, a.p), b.dir), n) / d)]
  }
  if (!a.dir && b.dir) return intersect(b, a, n)
  if (a.dir) {
    const v = V.sub(b.p, a.p),
      centre = plus(a.p, a.dir, V.dot(v, a.dir)),
      half2 = b.radius ** 2 - V.dist(centre, b.p) ** 2
    return half2 < -1e-9
      ? []
      : [
          plus(centre, a.dir, Math.sqrt(Math.max(0, half2))),
          plus(centre, a.dir, -Math.sqrt(Math.max(0, half2))),
        ]
  }
  const offset = V.sub(b.p, a.p),
    d = norm(offset)
  if (d <= 1e-12) return []
  const axis = V.mul(offset, 1 / d),
    dist = (a.radius ** 2 - b.radius ** 2 + d * d) / (2 * d),
    sq = a.radius * a.radius - dist * dist
  if (sq < -1e-9) return []
  const central = plus(a.p, axis, dist),
    t = V.cross(n, axis),
    h = Math.sqrt(Math.max(0, sq))
  return [plus(central, t, h), plus(central, t, -h)]
}
export function filletCompound(g, radius, p) {
  return withCurve(g, p, (curve, r) =>
    owned((keep) => {
      if (!curve.segmentCount || curve.segmentCount > 500)
        throw Error('L’arrodoniment de policorbes GH2 requereix trams de recta o arc.')
      const segs = Array.from({ length: curve.segmentCount }, (_, i) => {
        const c = keep(curve.segmentCurve(i)),
          [lo, hi] = c.domain,
          a = c.pointAtStart,
          b = c.pointAtEnd,
          m = c.pointAt((lo + hi) / 2)
        if (c.isLinear(1e-8)) return { c, a, b, lo, hi, g: shape('Line', [a, b]), dir: unit(V.sub(b, a)) }
        if (!c.isArc(1e-8)) throw Error('Hi ha un tram sense representació analítica de recta o arc.')
        const arc = keep(c.tryGetArc(1e-8))
        return {
          c,
          a,
          b,
          lo,
          hi,
          center: arc.center,
          radius: arc.radius,
          g: { ...shape('Arc', [a, m, b]), gh2Domain: [lo, hi] },
        }
      })
      const origin = segs[0].a,
        vectors = segs.flatMap((s) => [V.sub(s.b, origin), V.sub(s.c.pointAt((s.lo + s.hi) / 2), origin)])
      let n
      for (const a of vectors) {
        for (const b of vectors) {
          const cross = V.cross(a, b)
          if (norm(cross) > 1e-7) {
            n = unit(cross)
            break
          }
        }
        if (n) break
      }
      if (!n || vectors.some((v) => Math.abs(V.dot(v, n)) > 1e-6))
        throw Error('La policorba a arrodonir ha de ser plana.')
      const round = new Map(),
        bounds = segs.map((s) => [s.lo, s.hi])
      function offset(s, rad) {
        if (s.dir) return { p: plus(s.a, V.cross(n, s.dir), rad), dir: s.dir }
        const radial = V.sub(s.a, s.center),
          sense = Math.sign(V.dot(V.cross(radial, s.c.tangentAt(s.lo)), n))
        return { p: s.center, radius: s.radius - sense * rad }
      }
      function touch(s, center) {
        const projected = closestGeometry(s.g, point(center), p)
        const param = s.dir ? s.lo + projected[1] * (s.hi - s.lo) : projected[1]
        return { p: projected[0].p, t: param, d: projected[2] }
      }
      const nk = curve.isClosed ? segs.length : segs.length - 1
      for (let i = 0; i < nk; i++) {
        const j = (i + 1) % segs.length,
          a = segs[i],
          b = segs[j],
          u = a.c.tangentAt(a.hi),
          v = b.c.tangentAt(b.lo),
          signed = V.dot(V.cross(u, v), n)
        if (V.dot(u, v) > 1 - 1e-10) continue
        if (Math.abs(signed) < 1e-9) throw Error('Cantonada amb tangents oposades.')
        const d = radius * Math.sign(signed),
          oa = offset(a, d),
          ob = offset(b, d)
        if (oa.radius <= 0 || ob.radius <= 0) throw Error('El radi de l’arrodoniment supera el radi local.')
        const centers = intersect(oa, ob, n).sort((x, y) => V.dist(x, a.b) - V.dist(y, a.b))
        let valid = false
        for (const center of centers) {
          const x = touch(a, center),
            y = touch(b, center)
          if (Math.abs(x.d - radius) > 1e-6 || Math.abs(y.d - radius) > 1e-6) continue
          bounds[i][1] = x.t
          bounds[j][0] = y.t
          const mid = plus(center, unit(V.add(V.sub(x.p, center), V.sub(y.p, center))), radius)
          round.set(i, [x.p, mid, y.p])
          valid = true
          break
        }
        if (!valid) throw Error('Cap arc del radi donat és tangent als dos trams.')
      }
      const result = keep(new r.PolyCurve())
      for (const [i, s] of segs.entries()) {
        const [lo, hi] = bounds[i]
        if (hi < lo - 1e-9) throw Error('Els arrodoniments se superposen.')
        if (hi - lo > 1e-9) {
          const part = keep(s.c.trim(lo, hi))
          if (!part || !result.appendCurve(part)) throw Error('No s’ha pogut unir un tram de la policorba.')
        }
        if (round.has(i) && !result.appendArc(keep(r.Arc.createFromPoints(...round.get(i)))))
          throw Error('No s’ha pogut unir l’arc tangent.')
      }
      if (!result.isValid) throw Error('La policorba arrodonida no és vàlida.')
      return shape('Native', [result.encode()])
    }),
  )
}
