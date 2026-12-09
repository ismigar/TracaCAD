import { V } from './math.js'
import { owned } from './model.js'
import { bestPlane } from './cad-conics.js'
import { closestCurveLocation, curveLengthMap } from './graph-curves.js'
import { curveIntersections } from './cad-intersections.js'
const hit = (label) => ({ type: 'hit', label }),
  p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  cad = (label, ...args) => [label, 'Corbes', args, 0],
  a = hit('Primera corba, prop de la tangència'),
  b = hit('Segona corba, prop de la tangència'),
  c = hit('Tercera corba, prop de la tangència'),
  radius = n('Radi'),
  opt = { type: 'confirm', label: 'Opcions de cantonada o Retorn', optional: true }
export const tangentCommands = {
  CircleTangentRadius: cad('Cercle tangent a dues corbes per radi', a, b, radius),
  CircleTangentThree: cad('Cercle tangent a tres corbes', a, b, c),
  ArcTangentRadius: cad('Arc tangent a dues corbes per radi', a, b, radius),
  ArcTangentThree: cad('Arc tangent a tres corbes', a, b, c),
  LineTangentTwo: cad('Tangent comuna a dues corbes', a, b),
  LineTangentPerp: cad('Línia tangent a una corba i perpendicular a l’altra', a, b),
  LinePerpPoint: cad('Perpendicular a una corba per un punt', a, p('Punt exterior a la corba')),
  Fillet: cad('Arrodoneix entre dues corbes', a, b),
  FilletRepeat: cad('Arrodoneix parelles repetidament', a, b),
  Chamfer: cad('Bisella entre dues corbes', a, b),
  ChamferRepeat: cad('Bisella parelles repetidament', a, b),
  FilletCorners: ['Arrodoneix les cantonades', 'Corbes', [radius], 1],
}
export const tangentVariants = {
  'circle tangent pause pause radius': 'CircleTangentRadius',
  'circle tangent': 'CircleTangentThree',
  'arc tangent pause pause radius': 'ArcTangentRadius',
  'arc tangent': 'ArcTangentThree',
  'line tangent 2curves': 'LineTangentTwo',
  'line tangent pause': 'LineTangentPerp',
  'line perpendicular point': 'LinePerpPoint',
  'repeat fillet': 'FilletRepeat',
  'repeat chamfer': 'ChamferRepeat',
}
export function tangentOption(cmd, raw) {
  if (!Object.hasOwn(tangentCommands, cmd) || !raw.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(raw) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    num = Number(v)
  if (
    (cmd.startsWith('Fillet') || cmd.startsWith('Chamfer')) &&
    ['join', 'trim'].includes(key) &&
    ['yes', 'no'].includes(value)
  )
    return { key, value }
  if (
    ((cmd.startsWith('Fillet') && key === 'radius') ||
      (cmd.startsWith('Chamfer') && ['distance', 'distance1', 'distance2'].includes(key))) &&
    num >= 0 &&
    Number.isFinite(num)
  )
    return { key, value: num }
  throw Error('Opció de tangent o de cantonada invàlida.')
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  length = (v) => Math.hypot(...v),
  unit = (v) => {
    const l = length(v)
    if (l < 1e-12) throw Error('Direcció nul·la.')
    return V.mul(v, 1 / l)
  }
function frame(curves, tol) {
  const pts = curves.flatMap((c) => {
      const [a, b] = c.domain
      return Array.from({ length: 8 }, (_, i) => c.pointAt(a + ((b - a) * i) / 7))
    }),
    pl = bestPlane(pts)
  if (pts.some((p) => Math.abs(V.dot(V.sub(p, pl.o), pl.n)) > tol))
    throw Error('Les corbes no són coplanàries.')
  return pl
}
function object(m, h, t, extra = false) {
  if (!h?.id) throw Error('Clica una corba prop de la tangència.')
  const row = t(m.objects.findId(h.id)),
    g = t(row.geometry())
  if (!(g instanceof m.r.Curve)) throw Error('Selecciona una corba.')
  return ref(g, h.p, m.settings.modelAbsoluteTolerance, extra)
}
function ref(g, p, tol, extra) {
  const [a, b] = g.domain,
    span = b - a,
    linear = extra && g.isLinear(tol * 0.02),
    param = (s) => a + span * s,
    point = (s) =>
      linear
        ? V.add(g.pointAtStart, V.mul(V.sub(g.pointAtEnd, g.pointAtStart), s))
        : g.pointAt(param(s)),
    tangent = (s) => (linear ? unit(V.sub(g.pointAtEnd, g.pointAtStart)) : unit(g.tangentAt(param(s))))
  return { g, p, linear, point, tangent, param, guess: (closestCurveLocation(g, p)[1] - a) / span }
}
function solve(A, b) {
  const n = b.length
  for (let i = 0; i < n; i++) {
    let j = i
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[j][i])) j = k
    if (Math.abs(A[j][i]) < 1e-13) return null
    ;[A[i], A[j]] = [A[j], A[i]]
    ;[b[i], b[j]] = [b[j], b[i]]
    for (let j = i + 1; j < n; j++) {
      const f = A[j][i] / A[i][i]
      for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]
      b[j] -= f * b[i]
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j]
    b[i] /= A[i][i]
  }
  return b
}
function roots(fn, start, refs, tol) {
  let z = [...start],
    norm = Infinity
  for (let i = 0; i < 38; i++) {
    const f = fn(z),
      old = length(f)
    if (!Number.isFinite(old)) return null
    if (old < tol * 0.015) return z
    const cols = z.map((v, j) => {
        const d = 2e-6 * Math.max(1, Math.abs(v)),
          a = [...z],
          b = [...z]
        a[j] -= d
        b[j] += d
        const low = fn(a),
          hi = fn(b)
        return low.map((x, i) => (hi[i] - x) / (2 * d))
      }),
      step = solve(
        f.map((_, i) => cols.map((c) => c[i])),
        f.map((v) => -v),
      )
    if (!step) return null
    let found = false
    for (let size = 1; size > 1e-4; size /= 2) {
      const next = z.map((x, j) => {
        const y = x + size * step[j]
        return j >= refs.length ? y : refs[j].linear ? clamp(y, -100, 101) : clamp(y, 0, 1)
      })
      norm = length(fn(next))
      if (norm < old) {
        z = next
        found = true
        break
      }
    }
    if (!found) break
  }
  return norm < tol * 0.12 ? z : null
}
function tangencies(refs, pl, radius, tol) {
  const three = refs.length === 3,
    initial = three ? Math.max(tol * 3, V.dist(refs[0].p, refs[1].p) * 0.6) : radius
  if (!(initial > 0)) throw Error('El radi ha de ser positiu.')
  const coord = (v) => [V.dot(v, pl.x), V.dot(v, pl.y)],
    starts = refs.map((r) => r.guess),
    seedSets = [
      starts,
      starts.map((x) => clamp(x + 0.15, 0, 1)),
      starts.map((x) => clamp(x - 0.15, 0, 1)),
      ...(!three
        ? [
            [0.18, 0.18],
            [0.82, 0.18],
            [0.18, 0.82],
            [0.82, 0.82],
            [0.5, 0.5],
          ]
        : []),
    ]
  let best = null
  for (let mask = 0; mask < 1 << refs.length; mask++) {
    const signs = refs.map((_, i) => (mask & (1 << i) ? 1 : -1)),
      center = (i, z) =>
        V.add(
          refs[i].point(z[i]),
          V.mul(V.cross(pl.n, refs[i].tangent(z[i])), signs[i] * (three ? z[3] : radius)),
        ),
      f = (z) => refs.slice(1).flatMap((_, j) => coord(V.sub(center(j + 1, z), center(0, z))))
    for (const start of seedSets) {
      const z = roots(f, three ? [...start, initial] : start, refs, tol)
      if (!z) continue
      const rad = three ? z[3] : radius
      if (!(rad > tol * 0.1)) continue
      const pts = refs.map((r, i) => r.point(z[i])),
        o = center(0, z),
        score = pts.reduce((s, p, i) => s + V.dist(p, refs[i].p), 0)
      if (pts.some((p, i) => pts.some((q, j) => j < i && V.dist(q, p) < tol))) continue
      if (!best || score < best.score) best = { z, pts, o, r: rad, score }
    }
  }
  if (!best) throw Error('No s’ha trobat una tangència vàlida prop dels punts seleccionats.')
  return best
}
function arc3(r, p, q, s, t) {
  const a = t(r.Arc.createFromPoints(p, q, s))
  if (!a?.isValid) throw Error('No s’ha pogut construir un arc tangent.')
  return t(a.toNurbsCurve())
}
function circular(r, pl, tan, full, t) {
  const [a, b, c] = tan.pts
  if (full) {
    const g = t(r.NurbsCurve.createFromCircle(t(new r.Circle([0, 0, 0], tan.r)))),
      mat = t(r.Transform.identity())
    for (let i = 0; i < 3; i++) {
      mat['m' + i + '0'] = pl.x[i]
      mat['m' + i + '1'] = pl.y[i]
      mat['m' + i + '2'] = pl.n[i]
      mat['m' + i + '3'] = tan.o[i]
    }
    g.transform(mat)
    return g
  }
  if (c) return arc3(r, a, b, c, t)
  const dir = V.add(V.sub(a, tan.o), V.sub(b, tan.o)),
    half = length(dir) > 1e-10 ? unit(dir) : unit(V.cross(pl.n, V.sub(a, tan.o)))
  return arc3(r, a, V.add(tan.o, V.mul(half, tan.r)), b, t)
}
function keepSide(r, ref, z, t) {
  const nearStart = ref.guess < 0.5,
    other = nearStart ? ref.g.pointAtEnd : ref.g.pointAtStart,
    point = ref.point(z)
  if (ref.linear) return nearStart ? t(new r.LineCurve(point, other)) : t(new r.LineCurve(other, point))
  const [a, b] = ref.g.domain,
    l = nearStart ? ref.param(z) : a,
    h = nearStart ? b : ref.param(z),
    piece = t(ref.g.trim(l, h))
  if (!piece?.isValid) throw Error('El radi o la distància elimina tota una corba.')
  return piece
}
function chamfer(refs, opts, tol, t) {
  const [a, b] = refs,
    hit = curveIntersections(a.g, b.g, tol).sort(
      (p, q) => V.dist(a.p, p.p) + V.dist(b.p, p.p) - V.dist(a.p, q.p) - V.dist(b.p, q.p),
    )[0]
  let joint = hit?.p
  if (!joint && refs.every((r) => r.linear)) {
    const u = unit(a.tangent(0)),
      v = unit(b.tangent(0)),
      dot = V.dot(u, v),
      den = 1 - dot * dot
    if (den > 1e-10) {
      const gap = V.sub(b.point(0), a.point(0)),
        s = (V.dot(gap, u) - V.dot(gap, v) * dot) / den
      joint = V.add(a.point(0), V.mul(u, s))
    }
  }
  if (!joint) throw Error('Les corbes no tenen una cantonada comuna.')
  const z = refs.map((ref, i) => {
    const dist = (i ? opts.distance2 : opts.distance1) ?? opts.distance ?? 1
    if (!(dist > 0)) throw Error('Les distàncies han de ser positives.')
    const [lo, hi] = ref.g.domain,
      far = ref.guess < 0.5 ? hi : lo,
      pFar = ref.g.pointAt(far)
    if (ref.linear) {
      const q = V.add(joint, V.mul(unit(V.sub(pFar, joint)), dist)),
        d = V.sub(ref.g.pointAtEnd, ref.g.pointAtStart)
      return V.dot(V.sub(q, ref.g.pointAtStart), d) / V.dot(d, d)
    }
    const at = closestCurveLocation(ref.g, joint)[1],
      piece = t(ref.g.trim(Math.min(at, far), Math.max(at, far)))
    if (!piece?.isValid) throw Error('No queda recorregut per al bisell.')
    const map = curveLengthMap(piece)
    if (dist >= map.total) throw Error('La distància del bisell supera la longitud disponible.')
    return (map.parameter(far > at ? dist : map.total - dist) - lo) / (hi - lo)
  })
  return { z, pts: refs.map((r, i) => r.point(z[i])) }
}
function cornerPolyline(m, id, radius) {
  return m.withObject(id, (g, attr, t) => {
    const r = m.r
    if (!(g instanceof r.Curve) || radius <= 0)
      throw Error('Selecciona una policorba i un radi positiu.')
    let segments
    if (g instanceof r.PolyCurve)
      segments = Array.from({ length: g.segmentCount }, (_, i) => t(t(g.segmentCurve(i)).duplicate()))
    else {
      const p = t(g.tryGetPolyline())
      if (!p || p.count < 3) throw Error('Cal una polilínia o una policorba.')
      segments = Array.from({ length: p.count - 1 }, (_, i) =>
        t(new r.LineCurve(p.get(i), p.get(i + 1))),
      )
    }
    const arcs = [],
      bounds = segments.map((c) => [...c.domain]),
      N = segments.length,
      tol = m.settings.modelAbsoluteTolerance
    for (let i = 0; i < (g.isClosed ? N : N - 1); i++) {
      const j = (i + 1) % N,
        a = segments[i],
        b = segments[j]
      if (V.dot(a.tangentAtEnd, b.tangentAtStart) > 1 - 1e-10) continue
      const refs = [ref(a, a.pointAtEnd, tol, false), ref(b, b.pointAtStart, tol, false)],
        pl = frame([a, b], tol),
        q = tangencies(refs, pl, radius, tol)
      bounds[i][1] = refs[0].param(q.z[0])
      bounds[j][0] = refs[1].param(q.z[1])
      arcs[i] = circular(r, pl, q, false, t)
    }
    const poly = t(new r.PolyCurve())
    for (let i = 0; i < N; i++) {
      const [a, b] = bounds[i]
      if (a > b + 1e-10) throw Error('El radi consumeix un costat sencer.')
      if (b > a + 1e-10 && !poly.appendSegment(t(segments[i].trim(a, b))))
        throw Error('No es pot unir la cantonada.')
      if (arcs[i] && !poly.appendSegment(arcs[i])) throw Error('No es pot unir l’arc de la cantonada.')
    }
    if (!poly.isValid) throw Error('La policorba arrodonida és invàlida.')
    m.objects.delete(id)
    return m.checkId(m.objects.addCurve(poly, attr))
  })
}
export function executeTangents(m, cmd, ids, args, axes, opts = {}) {
  if (cmd === 'FilletCorners') {
    m.editable(ids)
    return ids.map((id) => cornerPolyline(m, id, args[0]))
  }
  return owned((t) => {
    const r = m.r,
      tol = m.settings.modelAbsoluteTolerance,
      round = cmd.startsWith('Fillet'),
      bevel = cmd.startsWith('Chamfer'),
      refs = args.filter((h) => h?.id).map((h) => object(m, h, t, round || bevel)),
      attr = t(m.attr(tangentCommands[cmd][0])),
      add = (g) => m.checkId(m.objects.add(g, attr))
    if (new Set(args.filter((h) => h?.id).map((h) => h.id)).size !== refs.length)
      throw Error('Tria corbes diferents.')
    if (cmd === 'LinePerpPoint') {
      const [p, u] = closestCurveLocation(refs[0].g, args[1]),
        dir = V.sub(args[1], p.p)
      if (length(dir) < tol || Math.abs(V.dot(unit(dir), refs[0].g.tangentAt(u))) > 1e-4)
        throw Error('El peu de la perpendicular queda fora de la corba.')
      return [add(t(new r.LineCurve(p.p, args[1])))]
    }
    const pl = frame(
      refs.map((r) => r.g),
      tol,
    )
    if (cmd === 'LineTangentTwo' || cmd === 'LineTangentPerp') {
      const [a, b] = refs
      let best = null
      const fn = (z) => {
        const d = V.sub(b.point(z[1]), a.point(z[0]))
        return [
          V.dot(d, V.cross(pl.n, a.tangent(z[0]))),
          V.dot(d, cmd === 'LineTangentTwo' ? V.cross(pl.n, b.tangent(z[1])) : b.tangent(z[1])),
        ]
      }
      for (const x of [a.guess, 0.1, 0.5, 0.9])
        for (const y of [b.guess, 0.1, 0.5, 0.9]) {
          const z = roots(fn, [x, y], refs, tol)
          if (!z) continue
          const p = a.point(z[0]),
            q = b.point(z[1]),
            score = V.dist(a.p, p) + V.dist(b.p, q)
          if (V.dist(p, q) > tol && (!best || score < best.score)) best = { p, q, score }
        }
      if (!best) throw Error('No hi ha una solució de tangència prop de les seleccions.')
      return [add(t(new r.LineCurve(best.p, best.q)))]
    }
    let tan, result
    if (bevel) {
      tan = chamfer(refs, opts, tol, t)
      result = t(new r.LineCurve(...tan.pts))
    } else {
      tan = tangencies(
        refs,
        pl,
        round ? (opts.radius ?? 1) : cmd.endsWith('Radius') ? args[2] : null,
        tol,
      )
      result = circular(r, pl, tan, cmd.startsWith('Circle'), t)
    }
    if ((!round && !bevel) || opts.trim === 'no') return [add(result)]
    const sources = args.slice(0, 2).map((h) => h.id)
    m.editable(sources)
    const pieces = refs.map((ref, i) => keepSide(r, ref, tan.z[i], t))
    if (opts.join === 'yes') {
      if (refs[0].guess < 0.5) pieces[0].reverse()
      if (refs[1].guess >= 0.5) pieces[1].reverse()
      const all = t(new r.PolyCurve())
      for (const g of [pieces[0], result, pieces[1]])
        if (!all.appendSegment(g)) throw Error('Els trams no es poden unir.')
      sources.forEach((id) => m.objects.delete(id))
      return [add(all)]
    }
    sources.forEach((id, i) =>
      m.withObject(id, (g, a) => {
        m.objects.delete(id)
        if (m.checkId(m.objects.addCurve(pieces[i], a)) !== id)
          throw Error('No s’ha conservat la identitat de la corba.')
      }),
    )
    return [...sources, add(result)]
  })
}
