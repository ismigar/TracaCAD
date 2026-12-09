import { V } from './math.js'
import { curveLengthMap, closestCurveLocation } from './graph-curves.js'
import { gridSurface } from './cad-network-surfaces.js'
import { asBoundary } from './cad-intersections.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { subdNurbs } from './cad-subd-nurbs.js'
import { mapBrep, nativeTopology } from './cad-morph-geometry.js'
const cad = (label, args = [], min = 1) => [label, 'Edició NURBS', args, min],
  opt = { type: 'confirm', optional: true, label: 'Indica les opcions i prem Retorn' },
  n = (label) => ({ type: 'number', label, measure: 'factor' }),
  p = (label) => ({ type: 'point', label }),
  hit = (label) => ({ type: 'hit', label })
export const rebuildCommands = {
  Rebuild: cad('Reconstrueix corbes o superfícies', [opt]),
  RebuildMasterCurve: cad('Reconstrueix segons una corba mestra', [
    { type: 'object', label: 'Tria la corba mestra' },
  ]),
  RebuildCrvNonUniform: cad('Reconstrueix la corba amb nusos adaptatius', [opt]),
  FitCrv: cad('Ajusta una NURBS a la corba', [opt]),
  Fair: cad('Suavitza les variacions de curvatura', [
    { ...n('Tolerància de canvi o Retorn'), optional: true },
  ]),
  Weight: cad('Modifica el pes d’un punt de control', [
    p('Tria el punt de control més proper'),
    n('Nou pes'),
  ]),
  ToNurbs: cad('Converteix a geometria NURBS', [opt]),
  EvaluateUVPt: cad(
    'Coordenades UV del punt de la superfície',
    [{ ...hit('Clica la superfície al punt que vols avaluar'), facePick: true }],
    0,
  ),
  PointsFromUV: cad(
    'Punt a partir de coordenades UV',
    [
      { ...hit('Selecciona la cara de superfície'), facePick: true },
      n('Coordenada U'),
      n('Coordenada V'),
    ],
    0,
  ),
}
export const rebuildVariants = { 'rebuild pause selectmastercurve': 'RebuildMasterCurve' }
export function rebuildOption(cmd, s) {
  if (!Object.hasOwn(rebuildCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    num = Number(v)
  if (
    ['Rebuild', 'FitCrv', 'RebuildCrvNonUniform'].includes(cmd) &&
    [
      'pointcount',
      'pointcountu',
      'pointcountv',
      'degree',
      'degreeu',
      'degreev',
      'maxpointcount',
    ].includes(key) &&
    Number.isInteger(num) &&
    num >= 1 &&
    num <= (key.startsWith('degree') ? 9 : 128)
  )
    return { key, value: num }
  if (
    ['Rebuild', 'FitCrv', 'RebuildCrvNonUniform', 'Fair', 'ToNurbs'].includes(cmd) &&
    key === 'tolerance' &&
    Number.isFinite(num) &&
    num > 0
  )
    return { key, value: num }
  if (
    ((['Rebuild', 'FitCrv', 'RebuildCrvNonUniform'].includes(cmd) && key === 'deleteinput') ||
      (cmd === 'ToNurbs' && ['deleteinputobjects', 'trimtriangularfaces'].includes(key)) ||
      (['PointsFromUV', 'EvaluateUVPt'].includes(cmd) && ['normalized', 'createpoint'].includes(key))) &&
    ['yes', 'no'].includes(value)
  )
    return { key, value }
  if (
    (cmd === 'ToNurbs' && key === 'outputlayer' && ['inputlayer', 'currentlayer'].includes(value)) ||
    (cmd === 'Fair' &&
      key === 'preserveends' &&
      ['position', 'tangency', 'curvature'].includes(value)) ||
    (cmd === 'ToNurbs' && key === 'faces' && value === 'unpacked')
  )
    return { key, value }
  throw Error('Opció NURBS invàlida.')
}
const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (x) => Math.min(1, Math.max(0, x)),
  hom = (p, w) => [...p.map((x) => x * w), w],
  xyz = (h) => h.slice(0, 3).map((x) => x / h[3]),
  range = (a, b, N) => Array.from({ length: N }, (_, i) => lerp(a, b, i / (N - 1)))
function basis(U, p, n, u) {
  const a = Array(n).fill(0)
  if (u >= U[n]) {
    a[n - 1] = 1
    return a
  }
  let span = p
  while (span < n - 1 && U[span + 1] <= u) span++
  const r = [1],
    left = [],
    right = []
  for (let j = 1; j <= p; j++) {
    left[j] = u - U[span + 1 - j]
    right[j] = U[span + j] - u
    let saved = 0
    for (let i = 0; i < j; i++) {
      const den = right[i + 1] + left[j - i],
        tmp = den ? r[i] / den : 0
      r[i] = saved + right[i + 1] * tmp
      saved = left[j - i] * tmp
    }
    r[j] = saved
  }
  for (let j = 0; j <= p; j++) a[span - p + j] = r[j]
  return a
}
function solve(A, B) {
  const n = A.length
  for (let i = 0; i < n; i++) {
    let j = i
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[j][i])) j = k
    if (Math.abs(A[j][i]) < 1e-13) throw Error('L’ajust NURBS no té prou restriccions independents.')
    ;[A[i], A[j]] = [A[j], A[i]]
    ;[B[i], B[j]] = [B[j], B[i]]
    for (let k = i + 1; k < n; k++) {
      const f = A[k][i] / A[i][i]
      for (let z = i + 1; z < n; z++) A[k][z] -= f * A[i][z]
      B[k] = V.sub(B[k], V.mul(B[i], f))
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) B[i] = V.sub(B[i], V.mul(B[j], A[i][j]))
    B[i] = V.mul(B[i], 1 / A[i][i])
  }
  return B
}
function clamped(n, p) {
  return [
    ...Array(p + 1).fill(0),
    ...Array.from({ length: n - p - 1 }, (_, i) => (i + 1) / (n - p)),
    ...Array(p + 1).fill(1),
  ]
}
function fitting(r, c, p, n, U, values, t) {
  const closed = c.isClosed,
    unknown = closed ? n - 1 : n - 2,
    end = [values[0], values.at(-1)],
    A = Array.from({ length: unknown }, () => new Float64Array(unknown)),
    B = Array.from({ length: unknown }, () => [0, 0, 0])
  for (let i = 0; i < values.length; i++) {
    const u = i / (values.length - 1),
      row = basis(U, p, n, u),
      w = closed ? [row[0] + row[n - 1], ...row.slice(1, -1)] : row.slice(1, -1),
      v = closed ? values[i] : V.sub(values[i], V.add(V.mul(end[0], row[0]), V.mul(end[1], row[n - 1])))
    for (let j = 0; j < unknown; j++)
      if (w[j]) {
        for (let k = 0; k < unknown; k++) if (w[k]) A[j][k] += w[j] * w[k]
        B[j] = V.add(B[j], V.mul(v, w[j]))
      }
  }
  const C = solve(A, B),
    pts = closed ? [...C, C[0]] : [end[0], ...C, end[1]],
    g = t(new r.NurbsCurve(3, false, p + 1, n)),
    cv = t(g.points()),
    kn = t(g.knots())
  pts.forEach((pt, i) => cv.set(i, [...pt, 1]))
  U.slice(1, -1).forEach((k, i) => kn.set(i, k))
  if (!g.isValid) throw Error('Corba reconstruïda invàlida.')
  return g
}
function rebuildCurve(m, g, cmd, master, o, t) {
  const r = m.r,
    src = t(g.toNurbsCurve()),
    template = master?.(t),
    p = template?.degree ?? o.degree ?? 3,
    count = template
      ? t(template.points()).count
      : (o.pointcount ?? Math.max(p + 1, Math.min(10, t(src.points()).count))),
    fit = cmd === 'FitCrv' || cmd === 'RebuildCrvNonUniform',
    max = o.maxpointcount ?? 64
  if (count <= p || max <= p) throw Error('El nombre de controls ha de superar el grau.')
  const map = curveLengthMap(g),
    L = map.total,
    samples = Math.max(129, Math.min(1025, count * 8 + 1)),
    values = range(0, L, samples).map((l) => g.pointAt(map.parameter(l))),
    tolerance = o.tolerance ?? m.settings.modelAbsoluteTolerance
  let n = fit ? p + 1 : count,
    U
  if (template) {
    const kn = t(template.knots()).toList(),
      [a, b] = template.domain
    U = [kn[0], ...kn, kn.at(-1)].map((x) => (x - a) / (b - a))
    if (U[0] !== 0 || U.at(-1) !== 1) throw Error('La corba mestra necessita un vector de nusos pinçat.')
  } else U = clamped(n, p)
  for (;;) {
    const q = fitting(r, g, p, n, U, values, t)
    if (!fit) {
      q.domain = src.domain
      return q
    }
    const spans = [...new Set(U)].slice(1).map((b, i) => ({ a: [...new Set(U)][i], b, err: 0 }))
    let err = 0,
      w = 0,
      slot = 0
    for (let i = 0; i < values.length - 1; i++) {
      const u = (i + 0.5) / (values.length - 1),
        D = V.dist(q.pointAt(u), g.pointAt(map.parameter(L * u)))
      while (slot < spans.length - 1 && u > spans[slot].b) slot++
      spans[slot].err = Math.max(spans[slot].err, D)
      err = Math.max(err, D)
    }
    const good = spans.filter((x) => x.b - x.a > 2 / (samples - 1)).sort((a, b) => b.err - a.err)[0]
    w = good ? (good.a + good.b) / 2 : 0
    if (err <= tolerance * 0.9) {
      q.domain = src.domain
      return q
    }
    if (!w || n >= max) throw Error('El màxim de controls no permet assolir la tolerància.')
    if (U.some((k) => Math.abs(k - w) < 1e-8)) {
      const i = U.findIndex((k) => k > w)
      w = (U[i - 1] + U[i]) / 2
    }
    U.push(w)
    U.sort((a, b) => a - b)
    n++
  }
}
function fair(m, c, o, args, t) {
  const tol = args[0] ?? o.tolerance ?? m.settings.modelAbsoluteTolerance
  if (!(tol > 0)) throw Error('La tolerància ha de ser positiva.')
  const n = t(c.toNurbsCurve()),
    cv = t(n.points()),
    P = Array.from({ length: cv.count }, (_, i) => cv.get(i)),
    pts = P.map(xyz),
    keep = { position: 1, tangency: 2, curvature: 3 }[o.preserveends || 'position']
  if (pts.length <= 2 * keep) throw Error('La corba no té prou controls interiors.')
  const move = pts.map((q, i) => {
      if (i < keep || i >= pts.length - keep) return [0, 0, 0]
      const stencil =
        i >= 2 && i < pts.length - 2
          ? V.mul(
              V.add(
                V.sub(V.add(V.mul(pts[i - 1], 4), V.mul(pts[i + 1], 4)), V.add(pts[i - 2], pts[i + 2])),
                V.mul(q, -6),
              ),
              1 / 6,
            )
          : V.sub(V.mul(V.add(pts[i - 1], pts[i + 1]), 0.5), q)
      return stencil
    }),
    max = Math.max(...move.map((v) => Math.hypot(...v)))
  if (max < 1e-14) throw Error('La corba ja és equilibrada dins la tolerància.')
  const scale = Math.min(0.5, tol / max)
  P.forEach((p, i) => cv.set(i, hom(V.add(pts[i], V.mul(move[i], scale)), p[3])))
  return n
}
function rebuildSurface(m, g, o, t) {
  let s = g
  if (g instanceof m.r.Brep || g instanceof m.r.Extrusion) {
    const b = asBoundary(m, g, t)
    if (!b.isSurface || t(b.faces()).count !== 1)
      throw Error('La reconstrucció de superfície requereix una cara sense retalls.')
    s = t(t(b.faces()).get(0))
  }
  const du = o.degreeu ?? o.degree ?? 3,
    dv = o.degreev ?? o.degree ?? 3,
    nu = o.pointcountu ?? o.pointcount ?? Math.max(du + 1, 6),
    nv = o.pointcountv ?? o.pointcount ?? Math.max(dv + 1, 6)
  if (nu <= du || nv <= dv) throw Error('Cada grau ha de ser inferior al nombre de controls.')
  const U = s.domain(0),
    W = s.domain(1),
    pts = range(...U, nu).flatMap((u) => range(...W, nv).map((v) => s.pointAt(u, v))),
    q = gridSurface(m.r, nu, nv, pts, { degreeu: du, degreev: dv }, true, t)
  q.setDomain(0, U)
  q.setDomain(1, W)
  return q
}
function uv(m, cmd, args, o) {
  const pick = args[0]
  return m.withObject(pick.id, (g, a, t) => {
    const b = asBoundary(m, g, t)
    if (!b) throw Error('Selecciona una cara de superfície.')
    const f = t(b.faces()),
      i = Number.isInteger(pick.face) ? pick.face : 0
    if (f.count > 1 && !Number.isInteger(pick.face))
      throw Error('Clica la cara concreta de la polisuperfície.')
    const s = t(f.get(i)),
      U = s.domain(0),
      W = s.domain(1)
    let u = args[1],
      v = args[2],
      pt
    if (cmd === 'EvaluateUVPt') {
      const n = nearestUV(s, pick.p)
      u = n.u
      v = n.v
      pt = s.pointAt(u, v)
      if (o.normalized === 'yes') {
        u = (u - U[0]) / (U[1] - U[0])
        v = (v - W[0]) / (W[1] - W[0])
      }
    } else {
      if (o.normalized === 'yes') {
        u = lerp(...U, u)
        v = lerp(...W, v)
      }
      if (u < U[0] || u > U[1] || v < W[0] || v > W[1])
        throw Error('Les coordenades UV són fora del domini de la cara.')
      pt = s.pointAt(u, v)
    }
    const output = o.createpoint === 'yes' || (cmd === 'PointsFromUV' && o.createpoint !== 'no')
    return {
      ids: output ? [m.make('Point', [pt])] : [],
      message:
        'UV ' +
        [u, v].map((v) => Number(v.toPrecision(8))).join(', ') +
        ' · Punt ' +
        pt.map((v) => Number(v.toPrecision(8))).join(', '),
    }
  })
}
import { nearestSurface as nearestUV } from './cad-curve-edit.js'
export function executeRebuild(m, cmd, ids, args, o = {}) {
  if (['PointsFromUV', 'EvaluateUVPt'].includes(cmd)) return uv(m, cmd, args, o)
  if (o.deleteinput !== 'no' && o.deleteinputobjects !== 'no') m.editable(ids)
  return ids.map((id) =>
    m.withObject(id, (g, a, t) => {
      const r = m.r
      let q
      if (cmd === 'ToNurbs') {
        if (g instanceof r.SubD) {
          if (o.tolerance && o.tolerance !== m.settings.modelAbsoluteTolerance) {
            const ctx = Object.create(m)
            Object.defineProperty(ctx, 'settings', { value: { modelAbsoluteTolerance: o.tolerance } })
            q = subdNurbs(ctx, g, t).shape
          } else q = subdNurbs(m, g, t).shape
        } else if (g instanceof r.Mesh) {
          const mesh = toNewKernel(m, g, t),
            raw = t(m.subdKernel.Brep.createFromMesh(mesh, o.trimtriangularfaces !== 'no'))
          if (!raw) throw Error('No s’ha pogut convertir la malla.')
          q = nativeTopology(
            m,
            raw,
            (p) => p,
            (ed) => t(ed.duplicateCurve()),
            (f) => t(f.underlyingSurface()),
            t,
          )
        } else if (g instanceof r.Curve) q = t(g.toNurbsCurve())
        else if (g instanceof r.Extrusion || g instanceof r.Brep)
          q = mapBrep(
            m,
            g,
            (p) => p,
            (c, i, k) => k(c.toNurbsCurve()),
            (s, i, k) => k(s.toNurbsSurface()),
            t,
          )
        else if (g instanceof r.Surface) q = t(g.toNurbsSurface())
        else throw Error('Aquest objecte no es pot convertir a NURBS.')
      } else if (cmd === 'Weight') {
        const anchor = args[0],
          weight = args[1]
        if (!(weight > 0)) throw Error('El pes ha de ser positiu.')
        if (!(g instanceof r.Curve)) throw Error('Selecciona una corba per editar els pesos.')
        const n = t(g.toNurbsCurve()),
          cv = t(n.points()),
          h = Array.from({ length: cv.count }, (_, i) => cv.get(i)),
          i = h.reduce(
            (best, P, j) => (V.dist(xyz(P), anchor) < V.dist(xyz(h[best]), anchor) ? j : best),
            0,
          ),
          out = t(new r.NurbsCurve(3, true, n.degree + 1, cv.count)),
          C = t(out.points()),
          K = t(out.knots())
        h.forEach((P, j) => C.set(j, j === i ? hom(xyz(P), weight) : P))
        t(n.knots())
          .toList()
          .forEach((u, j) => K.set(j, u))
        q = out
      } else if (cmd === 'Fair') {
        if (!(g instanceof r.Curve)) throw Error('Selecciona una corba per equilibrar.')
        q = fair(m, g, o, args, t)
      } else if (g instanceof r.Curve) {
        const master =
          cmd === 'RebuildMasterCurve'
            ? (t) => {
                const record = t(m.objects.findId(args[0])),
                  c = t(record.geometry())
                if (!(c instanceof r.Curve)) throw Error('La referència mestra ha de ser una corba.')
                return t(c.toNurbsCurve())
              }
            : null
        q = rebuildCurve(m, g, cmd, master, o, t)
      } else if (cmd === 'Rebuild') q = rebuildSurface(m, g, o, t)
      else throw Error('Selecciona una corba per a aquest ajust.')
      if (!q?.isValid) throw Error('La reconstrucció NURBS no és vàlida.')
      const preserve = o.deleteinput !== 'no' && o.deleteinputobjects !== 'no'
      if (preserve) m.objects.delete(id)
      const attr = cmd === 'ToNurbs' && o.outputlayer === 'currentlayer' ? t(m.attr(a.name)) : a
      return m.checkId(m.objects.add(q, attr))
    }),
  )
}
