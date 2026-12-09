import { triRemesh } from './gh2-remesh17.js'
import { thickness, cooling } from './gh2-thermal17.js'
import { multiPipe } from './gh2-multipipe17.js'
import { trajectory } from './gh2-trace17.js'
import { populateGeometry } from './gh2-sampling17.js'
import { joinCurves, curveMinimum } from './gh2-join17.js'
import { spherical17Ops } from './gh2-spheres17.js'
import { resolveGH2Index } from './gh2-indexing.js'
import { region17Ops } from './gh2-regions17.js'
import { isovistField } from './gh2-isovist17.js'
import { V, planes } from './math.js'
import { Model, owned } from './model.js'
import { withNative, withCurve } from './graph-curves.js'
import { shape, point, unit } from './graph-gh2-geometry.js'
import { refitCurve, refitSurface, morphObject } from './cad-morph-geometry.js'
import { addGraphGeometry } from './graph-geometry.js'
import { executePipe } from './cad-pipes.js'
import { geometryKernel9 } from './gh2-kernel17.js'
import { meshShape } from './gh2-mesh-data.js'

export function originalBend(arc, p) {
  return withCurve(arc, p, (c) =>
    owned((keep) => {
      const a = keep(c.tryGetArc(1e-8))
      if (!a?.isValid) throw Error('La deformació necessita un arc circular no degenerat.')
      const A = a.startPoint,
        T = a.tangentAt(a.startAngle),
        C = a.center,
        radial = V.sub(A, C),
        N = unit(V.cross(radial, T))
      return {
        kind: 'gh2Deform',
        type: 'bend',
        start: A,
        center: C,
        tangent: T,
        normal: N,
        radius: a.radius,
        angle: a.length / a.radius,
      }
    }),
  )
}
function rotated(v, n, t) {
  return V.add(
    V.add(V.mul(v, Math.cos(t)), V.mul(V.cross(n, v), Math.sin(t))),
    V.mul(n, V.dot(n, v) * (1 - Math.cos(t))),
  )
}
export function bendPoint(field, p) {
  const { start, center, tangent, normal, radius, angle } = field,
    s = V.dot(V.sub(p, start), tangent)
  if (s <= 0) return p.slice()
  const t = Math.min(angle, s / radius),
    station = V.add(start, V.mul(tangent, radius * t))
  return V.add(V.add(center, rotated(V.sub(start, center), normal, t)), rotated(V.sub(p, station), normal, t))
}
function bendLoftSections(g, f, tol, p) {
  const rows = g.gh2LoftSections
  if (!rows?.every((s) => s.gh2Type === 'ellipse' && Math.abs(V.dot(s.plane.n, f.tangent)) > 1 - 1e-8)) return
  const ab = rows.map((s) => {
    const { center, a, b } = s.ellipse
    return [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
    ].map(([x, y]) => V.add(center, V.add(V.mul(s.plane.x, x * a), V.mul(s.plane.y, y * b))))
  })
  const dist = rows.map((s) => V.dot(V.sub(s.ellipse.center, f.start), f.tangent)),
    end = f.angle * f.radius
  const cuts = [0, 1]
  for (const z of [0, end]) {
    const t = (z - dist[0]) / (dist[1] - dist[0])
    if (t > 1e-11 && t < 1 - 1e-11) cuts.push(t)
  }
  cuts.sort((a, b) => a - b)
  const sections = [],
    spans = [],
    r = p.kernel ?? p.model.r
  const evalAt = (t) => ab[0].map((v, i) => bendPoint(f, V.add(v, V.mul(V.sub(ab[1][i], v), t))))
  function piece(lo, hi, depth) {
    const h = hi - lo,
      d = h * 1e-6,
      A = evalAt(lo),
      B = evalAt(hi),
      nearA = evalAt(lo + d),
      nearB = evalAt(hi - d)
    const C = A.map((v, i) => V.add(v, V.mul(V.sub(nearA[i], v), h / (3 * d)))),
      D = B.map((v, i) => V.add(v, V.mul(V.sub(nearB[i], v), h / (3 * d))))
    const ok = [0.25, 0.5, 0.75].every((t) =>
      evalAt(lo + t * h).every(
        (v, i) =>
          V.dist(
            v,
            V.add(
              V.add(V.mul(A[i], (1 - t) ** 3), V.mul(C[i], 3 * t * (1 - t) ** 2)),
              V.add(V.mul(D[i], 3 * t * t * (1 - t)), V.mul(B[i], t ** 3)),
            ),
          ) <=
          tol * 0.25,
      ),
    )
    if (!ok) {
      if (depth > 14) throw Error('La flexió de les seccions no assoleix la tolerància.')
      const m = (lo + hi) / 2
      piece(lo, m, depth + 1)
      piece(m, hi, depth + 1)
      return
    }
    if (!sections.length) {
      sections.push(A)
      spans.push(lo)
    }
    sections.push(C, D, B)
    spans.push(hi)
  }
  for (let j = 1; j < cuts.length; j++) piece(cuts[j - 1], cuts[j], 0)
  return owned((keep) => {
    const n = keep(r.NurbsSurface.create(3, true, 3, 4, 9, sections.length)),
      ku = keep(n.knotsU()),
      kv = keep(n.knotsV()),
      pts = keep(n.points())
    ;[0, 0, 1, 1, 2, 2, 3, 3, 4, 4].forEach((u, i) => ku.set(i, u))
    for (let j = 0; j < spans.length; j++) for (let i = 0; i < 3; i++) kv.set(3 * j + i, spans[j])
    sections.forEach((row, j) =>
      row.forEach((v, i) => {
        const w = i % 2 ? Math.SQRT1_2 : 1
        pts.set(i, j, [...V.mul(v, w), w])
      }),
    )
    const brep = keep(r.Brep.createFromSurface(n))
    if (!brep?.isValid) throw Error('La flexió de la superfície no és vàlida.')
    return shape('Native', [brep.encode()])
  })
}
function bend([g, arc], p) {
  const f = originalBend(arc, p),
    map = (v) => bendPoint(f, v),
    tol = p.model?.settings?.modelAbsoluteTolerance ?? 0.001
  if (!g) return [null, f]
  const loft = bendLoftSections(g, f, tol, p)
  if (loft) return [loft, f]
  if (g.kind === 'point') return [point(map(g.p)), f]
  if (g.op === 'PolygonMesh')
    return [meshShape({ ...g.args[0], vertices: g.args[0].vertices.map(map), normals: [] }), f]
  const bent = withNative(g, p, (n, r) =>
    owned((keep) => {
      let bent
      if (n instanceof r.Curve) bent = refitCurve(r, n, map, false, tol, keep)
      else if (n instanceof r.Surface || (n instanceof r.Brep && n.isSurface)) {
        const face = n instanceof r.Brep ? keep(keep(n.faces()).get(0)) : n
        bent = keep(r.Brep.createFromSurface(refitSurface(r, face, map, false, tol, keep)))
      } else {
        const model = new Model(r)
        try {
          model.subdKernel = geometryKernel9()
          model.settings.modelAbsoluteTolerance = tol
          bent = morphObject(model, n, map, false, keep)
        } finally {
          model.dispose()
        }
      }
      if (!bent?.isValid) throw Error('El resultat de la deformació és invàlid.')
      return shape('Native', [bent.encode()])
    }),
  )
  return [bent, f]
}
export function ellipseFromRectangle([g], p) {
  if (g?.gh2Type !== 'rectangle') throw Error('Cal un rectangle per inscriure-hi una el·lipse.')
  const [a, b] = [g.x, g.y].map((d) => Math.abs(d.max - d.min) / 2)
  if (Math.min(a, b) <= 0) throw Error('El rectangle és degenerat.')
  const pl = g.plane,
    center = V.mul(V.add(g.args[0][0], g.args[0][2]), 0.5)
  const r = p.kernel ?? p.model.r
  return owned((keep) => {
    const c = keep(new r.NurbsCurve(3, true, 3, 9)),
      cp = keep(c.points()),
      kv = keep(c.knots())
    const pairs = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
    ]
    for (let i = 0; i < 9; i++) {
      const [u, v] = pairs[i],
        w = i % 2 ? Math.SQRT1_2 : 1
      const pos = V.add(center, V.add(V.mul(pl.x, a * u), V.mul(pl.y, b * v)))
      cp.set(i, [...V.mul(pos, w), w])
    }
    ;[0, 0, 1, 1, 2, 2, 3, 3, 4, 4].forEach((v, i) => kv.set(i, v))
    if (!c.isValid) throw Error('L’el·lipse no és vàlida.')
    return [{ ...shape('Native', [c.encode()], pl), gh2Type: 'ellipse', ellipse: { center, a, b } }]
  })
}
function loft([curves, options], p) {
  const fields = options?.fields ?? {}
  if (
    curves.length !== 2 ||
    Object.keys(fields).some((k) => !['type', 'closed'].includes(k)) ||
    fields.closed ||
    !['Normal', 'Straight', 'Loose', 'Tight', 'Uniform', undefined].includes(fields.type)
  )
    throw Error(
      'El loft verificat admet dues seccions compatibles, obertes a la direcció del loft, sense reconstrucció.',
    )
  return withCurve(curves[0], p, (a, r) =>
    withCurve(curves[1], p, (b) =>
      owned((keep) => {
        const s = keep(r.NurbsSurface.createRuledSurface(a, b)),
          brep = s && keep(r.Brep.createFromSurface(s))
        if (!brep?.isValid) throw Error('Les seccions no defineixen un loft vàlid.')
        return [{ ...shape('Native', [brep.encode()]), gh2LoftSections: curves }]
      }),
    ),
  )
}
function cullIndices([items, indices], p = {}) {
  const removed = new Set(
    indices.filter((x) => x != null).map((i) => resolveGH2Index(i, items.length, p.gh2Indexing?.[1] ?? 0)),
  )
  if ([...removed].some((i) => !Number.isSafeInteger(i) || i < 0 || i >= items.length))
    throw Error('Índex de supressió fora dels elements.')
  return [items.filter((_, i) => !removed.has(i)), items.map((_, i) => removed.has(i))]
}
function pipe([rail, radius, fit, cap], p) {
  if (!Number.isFinite(radius) || radius <= 0 || ![0, 1, 2].includes(cap))
    throw Error('El tub necessita radi positiu i una tapa coneguda.')
  if (fit && !['Line', 'Circle', 'Arc'].includes(rail.op))
    throw Error('El reajustament automàtic d’aquesta guia no és disponible.')
  const model = new Model(p.kernel ?? p.model.r)
  try {
    const id = addGraphGeometry(model, rail, p.model ?? model),
      result = executePipe(model, 'Pipe', [id], [radius, radius], planes.Top, {
        cap: ['none', 'flat', 'round'][cap],
      })
    if (result?.length !== 1) throw Error('No s’ha obtingut un sol tub.')
    return model.withObject(result[0], (g) => [shape('Native', [g.encode()])])
  } finally {
    model.dispose()
  }
}
export const geometry17Ops = {
  gh2TriRemesh: triRemesh,
  gh2ThicknessShader: thickness,
  gh2VolumeCooling: cooling,
  gh2Multipipe: multiPipe,
  gh2FieldLine: trajectory,
  gh2PopulateGeometry: populateGeometry,
  gh2JoinCurves: joinCurves,
  gh2CurveClosestPoints: curveMinimum,
  ...region17Ops,
  ...spherical17Ops,
  gh2IsovistField3D: isovistField,
  gh2BendDeform: bend,
  gh2EllipseFromRectangle: ellipseFromRectangle,
  gh2LoftFromCurves: loft,
  gh2CullByIndex: cullIndices,
  gh2PipeSurface: pipe,
}
