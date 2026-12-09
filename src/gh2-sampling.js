import { packDisc } from './gh2-disc-packing.js'
import { engine, generator } from './gh2-random-values.js'
import { scalarAt } from './gh2-fields.js'
import { V } from './math.js'
import { at, world, point, shape, unit } from './graph-gh2-geometry.js'
const tau = 2 * Math.PI
const random = (val) => generator(val?.kind === 'gh2Random' ? val : engine(1, Number(val ?? 0)))
const count = (n) => {
  if (!Number.isSafeInteger(n) || n < 0 || n > 100000) throw Error('El nombre de mostres és invàlid.')
  return n
}
export function avoid([n, domain, radii, rng]) {
  count(n)
  const low = Math.min(domain.min, domain.max),
    high = Math.max(domain.min, domain.max),
    span = high - low,
    r = random(rng)
  const rs = radii.filter((v) => v != null).map(Math.abs)
  if (!rs.length) rs.push(0)
  if (!rs.every(Number.isFinite) || rs.reduce((a, b) => a + b, 0) >= span)
    throw Error('La suma de les distàncies d’exclusió excedeix el domini.')
  const chosen = [],
    valid = [],
    recent = []
  for (let i = 0; i < n; i++) {
    const exclusions = i
      ? recent.flatMap((x, j) => (Number.isFinite(x) ? [[x - rs[j], x + rs[j]]] : []))
      : rs[0] >= span / 2
        ? [[(low + high - rs[0]) / 2, (low + high + rs[0]) / 2]]
        : []
    let start = low
    const intervals = []
    for (const [a, b] of exclusions.sort((s, t) => s[0] - t[0])) {
      if (a > start) intervals.push([start, Math.min(a, high)])
      start = Math.max(start, b)
      if (start >= high) break
    }
    if (start < high) intervals.push([start, high])
    let sample = NaN
    if (intervals.length) {
      let d = r.double() * intervals.reduce((s, [a, b]) => s + b - a, 0)
      for (const [a, b] of intervals) {
        if (d <= b - a) {
          sample = a + d
          break
        }
        d -= b - a
      }
    }
    chosen.push(sample)
    valid.push(Number.isFinite(sample))
    recent.unshift(sample)
    if (recent.length > rs.length) recent.pop()
  }
  return [chosen, valid, valid.filter((v) => !v).length]
}
// Rectangle coordinates and radius are expressed in the rectangle's local plane.
export function poisson2d([rect, field, rng]) {
  if (rect?.gh2Type !== 'rectangle') throw Error('Cal un rectangle de mostreig Poisson.')
  const x0 = Math.min(rect.x.min, rect.x.max),
    x1 = Math.max(rect.x.min, rect.x.max),
    y0 = Math.min(rect.y.min, rect.y.max),
    y1 = Math.max(rect.y.min, rect.y.max),
    pl = rect.plane
  const fixed = typeof field === 'number' || field?.kind === 'vector',
    at2 = (x, y) => scalarAt(field, at(pl, x, y))
  if (!(x1 > x0 && y1 > y0)) throw Error('El domini de mostreig és degenerat.')
  const first = [(x0 + x1) / 2, (y0 + y1) / 2],
    initial = at2(...first)
  if (!(initial > 0)) throw Error('El radi de la llavor Poisson ha de ser positiu.')
  const rngs = random(rng),
    cell = fixed ? initial / Math.SQRT2 : Math.max(x1 - x0, y1 - y0) / 64
  const coords = [[...first]],
    radii = [initial],
    active = [0],
    bins = new Map(),
    key = (x, y) => x + ',' + y
  const locate = ([x, y]) => [Math.floor((x - x0) / cell), Math.floor((y - y0) / cell)]
  function record(v, i) {
    const [a, b] = locate(v),
      k = key(a, b)
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k).push(i)
  }
  function collision(v, rad, exclude) {
    const [x, y] = locate(v),
      reach = Math.ceil(rad / cell),
      r2 = rad * rad
    const near = (id) => id !== exclude && (v[0] - coords[id][0]) ** 2 + (v[1] - coords[id][1]) ** 2 < r2
    if (reach > 20) return coords.some((_, i) => near(i))
    for (let i = x - reach; i <= x + reach; i++)
      for (let j = y - reach; j <= y + reach; j++)
        for (const id of bins.get(key(i, j)) ?? []) if (near(id)) return true
    return false
  }
  record(first, 0)
  while (active.length) {
    const slot = rngs.integer(0, active.length - 1),
      id = active[slot],
      [x, y] = coords[id],
      phase = tau * rngs.double()
    let accepted = false
    for (let k = 0; k < 40; k++) {
      const angle = phase + k * 2.3999673478323627,
        dx = Math.cos(angle),
        dy = Math.sin(angle),
        scale = fixed ? 1 + rngs.double() : 0.999 + k / 39
      let d = scale * radii[id],
        rr = radii[id],
        target,
        fit = false
      for (let refine = 0; refine < (fixed ? 1 : 5); refine++) {
        target = [x + dx * d, y + dy * d]
        if (target[0] < x0 || target[0] > x1 || target[1] < y0 || target[1] > y1) break
        if (fixed) {
          fit = true
          break
        }
        rr = at2(...target)
        if (!(rr > 0 && Number.isFinite(rr)))
          throw Error('El camp Poisson té un radi no positiu o no finit.')
        if (rr * rr <= (target[0] - x) ** 2 + (target[1] - y) ** 2) {
          fit = true
          break
        }
        d = rr * scale
      }
      if (!fit || collision(target, rr, fixed ? id : -1)) continue
      const index = coords.length
      coords.push(target)
      radii.push(rr)
      active.push(index)
      record(target, index)
      accepted = true
      break
    }
    if (!accepted) active.splice(slot, 1)
    if (coords.length >= 100000)
      throw Error('El mostreig Poisson ha arribat al límit de cent mil punts.')
  }
  return [coords.map(([x, y]) => point(at(pl, x, y)))]
}
function chords([n, g, rng], type) {
  count(n)
  const rand = random(rng)
  let pl, r, poly
  if (type === 'Circle') {
    if (g?.op !== 'Circle') throw Error('Cal un cercle per a les cordes.')
    pl = { ...(g.plane ?? world), origin: g.args[0] }
    r = g.args[1]
  } else if (type === 'rectangle' && g?.gh2Type === type) {
    poly = g.args[0].slice(0, 4)
    pl = { ...g.plane, origin: V.mul(V.add(poly[0], poly[2]), 0.5) }
    r = V.dist(pl.origin, poly[0])
  } else if (type === 'triangle' && g?.gh2Type === type) {
    poly = g.points
    const x = unit(V.sub(poly[1], poly[0])),
      n = unit(V.cross(x, V.sub(poly[0], poly[2])))
    pl = {
      kind: 'plane',
      origin: poly.reduce((s, v) => V.add(s, V.mul(v, 1 / 3)), [0, 0, 0]),
      x,
      y: V.cross(n, x),
      n,
    }
    r = Math.max(...poly.map((v) => V.dist(v, pl.origin)))
  } else throw Error('Tipus de regió de cordes incompatible.')
  const lines = []
  for (let i = 0; i < n; i++) {
    let pair
    for (let j = 0; j < 5000 && !pair; j++) {
      const ang = tau * rand.double(),
        dist = (1e-64 + (1 - 1e-64) * rand.double()) * r
      if (!poly) {
        const delta = Math.acos(dist / r),
          angles = [ang + delta, ang - delta]
        pair = angles.map((a) => at(pl, r * Math.cos(a), r * Math.sin(a)))
        break
      }
      const normal = V.add(V.mul(pl.x, Math.cos(ang)), V.mul(pl.y, Math.sin(ang))),
        offset = V.dot(pl.origin, normal) + dist,
        hit = []
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k],
          b = poly[(k + 1) % poly.length],
          aa = V.dot(a, normal) - offset,
          bb = V.dot(b, normal) - offset
        if (aa * bb <= 0 && aa !== bb) {
          const t = aa / (aa - bb),
            pt = V.add(a, V.mul(V.sub(b, a), t))
          if (!hit.some((q) => V.dist(q, pt) < 1e-10)) hit.push(pt)
        }
      }
      if (hit.length === 2) pair = hit
    }
    if (!pair) throw Error('No s’ha trobat una corda de la regió.')
    lines.push(shape('Line', pair))
  }
  return [lines]
}
export const samplingOps = {
  gh2CirclesOnDisc: packDisc,
  gh2PoissonDistribution: poisson2d,
  gh2RandomAvoidance: avoid,
  gh2RandomChordsInTriangle: (v) => chords(v, 'triangle'),
  gh2RandomChordsInRectangle: (v) => chords(v, 'rectangle'),
  gh2RandomChordsInCircle: (v) => chords(v, 'Circle'),
}
