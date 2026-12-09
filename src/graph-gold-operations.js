import { railFirstSurface } from './gold-rail-sweeps.js'
import { goldDifference } from './gold-brep-boolean.js'
import { meshShape } from './gh2-mesh-data.js'
import { frameOnCurve, loftNurbs, sweepSurface } from './cad-surface17.js'
import { executeTangents } from './cad-tangent-tools.js'
import { V, planes } from './math.js'
import { Model, owned } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { withEntity, withSurface, transform } from './graph-gold-geometry.js'
import { withCurve, curveLengthMap, curveBreakpoints } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
import { segmentClosest } from './cad-spatial-query.js'
import { executeRail } from './cad-rails.js'
import { executeExtend } from './cad-extend.js'
import { executeRebuild } from './cad-rebuild.js'
import { executeMorph } from './cad-space-morph.js'

const origin = [0, 0, 0]
const xyz = (v) => {
  const q = v?.p || v?.v || v?.origin || v
  if (!Array.isArray(q) || q.length !== 3 || !q.every(Number.isFinite))
    throw Error('Calen tres coordenades finites.')
  return q
}
const native = (g) => {
  if (!g?.isValid) throw Error('El nucli no ha produït geometria vàlida.')
  return { kind: 'shape', op: 'Native', args: [g.encode()], typeName: 'Rhino.Geometry.' + g.constructor.name }
}
function inScratch(values, p, fn) {
  const m = new Model(p.kernel || p.model?.r)
  m.subdKernel = p.model?.subdKernel
  try {
    const ids = values.map((g) => addGraphGeometry(m, g, p.model || m)),
      out = fn(m, ids)
    return m.withObject(out, (g) => (g instanceof m.r.Point ? { kind: 'point', p: g.location } : native(g)))
  } finally {
    m.dispose()
  }
}
const at = (c, f) => c.pointAt(c.domain[0] + (c.domain[1] - c.domain[0]) * f)
const tol = (p) => p.model?.settings.modelAbsoluteTolerance || 0.001
const unit = (v) => {
  if (Math.hypot(...v) < 1e-12) throw Error('El vector és nul.')
  return V.unit(v)
}
const linearAxis = (g, p) =>
  withCurve(g, p, (c) => {
    if (!c.isLinear(tol(p))) throw Error('Cal una línia recta com a eix.')
    return [c.pointAtStart, c.pointAtEnd]
  })
function revolve([g, axis, d], p) {
  const [a, b] = linearAxis(axis, p),
    lo = Number(d?.min),
    hi = Number(d?.max)
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi === lo)
    throw Error('El domini angular de la revolució és buit.')
  return withCurve(g, p, (c, r) =>
    owned((t) => [native(t(r.RevSurface.create(c, t(new r.Line(a, b)), lo, hi)))]),
  )
}
function extend([g, style, start, end], p) {
  const first = Number(start),
    last = Number(end)
  if (!Number.isFinite(first) || !Number.isFinite(last)) throw Error('Calen dues longituds finites.')
  if (Math.abs(first) < 1e-32 && Math.abs(last) < 1e-32) return [g]
  return [
    inScratch([g], p, (m, [id]) => {
      const length = m.withObject(id, (c) => curveLengthMap(c).total)
      if (length + first + last <= 1e-64) throw Error('La longitud negativa elimina tota la corba.')
      const ends =
        first < 0 && last >= 0
          ? [
              [false, last],
              [true, first],
            ]
          : [
              [true, first],
              [false, last],
            ]
      for (const [fromStart, distance] of ends) {
        if (Math.abs(distance) < 1e-32) continue
        const pick = m.withObject(id, (c) => (fromStart ? c.pointAtStart : c.pointAtEnd))
        id = executeExtend(
          m,
          style === 1 ? 'ExtendArcPoint' : style === 2 ? 'ExtendSmooth' : 'ExtendLine',
          [id],
          [{ id, p: pick }, distance],
        )[0]
      }
      return id
    }),
  ]
}
function polyline([g, dist = 0, angle = 0, lo = 0, hi], p) {
  const min = Math.max(0, +lo || 0),
    max = Math.max(0, hi == null ? min : +hi),
    error = +dist > 0 ? +dist : tol(p)
  if (max < min) throw Error('La longitud màxima de l’aresta és inferior a la mínima.')
  return withCurve(g, p, (c) => {
    const br = curveBreakpoints(c),
      path = [c.pointAtStart]
    function span(a, b, A, B, depth) {
      if (path.length > 18000) throw Error('La discretització supera 18.000 arestes.')
      const chord = V.dist(A, B),
        points = [0.25, 0.5, 0.75].map((f) => c.pointAt(a + (b - a) * f))
      const deviation = Math.max(...points.map((P) => segmentClosest(A, B, P, P).d))
      const ts = [a + (b - a) * 1e-8, (a + b) / 2, b - (b - a) * 1e-8],
        tangents = angle > 0 ? ts.map((x) => c.tangentAt(x)) : []
      const turn = tangents.length ? Math.acos(Math.max(-1, Math.min(1, V.dot(tangents[0], tangents[2])))) : 0
      const divide = deviation > error || turn > angle || (max > 0 && chord > max)
      if (divide) {
        if (depth >= 22 || (min > 0 && chord > 0 && chord / 2 < min))
          throw Error('No es poden complir simultàniament les toleràncies de la polilínia.')
        const mid = (a + b) / 2
        span(a, mid, A, points[1], depth + 1)
        span(mid, b, points[1], B, depth + 1)
      } else if (chord > 1e-12) path.push(B)
    }
    for (let i = 1; i < br.length; i++) span(br[i - 1], br[i], c.pointAt(br[i - 1]), c.pointAt(br[i]), 0)
    if (path.length < 2) throw Error('La discretització no conté cap aresta.')
    return [{ kind: 'shape', op: 'Polyline', args: [path] }, path.length - 1]
  })
}
function flip([g, guide], p) {
  const shouldFlip =
    guide == null ||
    withSurface(g, p, (s) =>
      withSurface(guide, p, (d) => {
        const a = s.domain(0),
          b = s.domain(1),
          nu = 3 * s.spanCount(0),
          nv = 3 * s.spanCount(1)
        if (nu * nv > 18000) throw Error('La comparació de normals supera el límit de mostres.')
        let best
        for (let i = 0; i <= nu; i++)
          for (let j = 0; j <= nv; j++) {
            const u = a[0] + ((a[1] - a[0]) * i) / nu,
              v = b[0] + ((b[1] - b[0]) * j) / nv,
              q = nearestSurface(d, s.pointAt(u, v))
            if (!best || q.d < best.d) best = { u, v, other: q, d: q.d }
          }
        const n = (s, u, v) => V.mul(s.normalAt(u, v), s.orientationIsReversed ? -1 : 1)
        return V.dot(n(s, best.u, best.v), n(d, best.other.u, best.other.v)) < 0
      }),
    )
  if (!shouldFlip) return [g, false]
  return withEntity(g, p, (e, r) =>
    owned((t) => {
      const b = t(e instanceof r.Brep ? e.duplicate() : r.Brep.createFromSurface(e))
      if (!b?.isValid || t(b.faces()).count !== 1) throw Error('Cal una única superfície.')
      b.flip()
      return [native(b), true]
    }),
  )
}
function flow([g, a, b, revA, revB, stretch, rigid], p) {
  if (g?.kind === 'goldGroup')
    return [
      { kind: 'goldGroup', members: g.members.map((v) => flow([v, a, b, revA, revB, stretch, rigid], p)[0]) },
    ]
  return [
    inScratch([g, a, b], p, (m, [id, base, target]) => {
      const pick = (key, reverse) => m.withObject(key, (c) => ({ id: key, p: at(c, reverse ? 0.99 : 0) }))
      return executeMorph(m, 'Flow', [id], [pick(base, revA), pick(target, revB)], planes.Top, {
        copy: 'yes',
        rigid: rigid ? 'yes' : 'no',
        stretch: stretch ? 'yes' : 'no',
        preservestructure: 'no',
      })[0]
    }),
  ]
}
const point3 = ([X, Y, Z]) => ({ X, Y, Z })
const list3 = ({ X, Y, Z }) => [X, Y, Z]
function normalPlane(c, u, p) {
  const o = c.pointAt(u),
    n = unit(c.tangentAt(u)),
    k = p.model?.subdKernel
  if (!k) throw Error('El pla perpendicular necessita el nucli de topologia.')
  const pl = k.Plane.createFromNormal(point3(o), point3(n))
  return { kind: 'plane', origin: o, n, x: list3(pl.XAxis), y: list3(pl.YAxis) }
}
function transported(c, params, p) {
  if (!params.length) return []
  const first = normalPlane(c, params[0], p),
    out = [first]
  let prev = { ...first, o: first.origin }
  for (const u of params.slice(1)) {
    prev = frameOnCurve(c, u, first.y, prev)
    out.push({ kind: 'plane', origin: prev.o, n: prev.n, x: prev.x, y: prev.y })
  }
  return out
}
function perpFrames([g, count, align], p) {
  const n = Math.trunc(Number(count))
  if (n < 1 || n > 5000) throw Error('Calen entre 1 i 5.000 divisions.')
  return withCurve(g, p, (c) => {
    const map = curveLengthMap(c),
      us = Array.from({ length: c.isClosed ? n : n + 1 }, (_, j) => map.parameter((j / n) * map.total))
    if (!align) return [us.map((u) => normalPlane(c, u, p)), us]
    const fs = transported(c, us, p)
    if (c.isClosed && fs.length > 1) {
      const a = fs[0],
        last = fs.at(-1),
        projection = V.sub(last.x, V.mul(a.n, V.dot(a.n, last.x))),
        len = Math.hypot(...projection)
      if (len > 1e-12) {
        const turn = 2 * Math.asin(Math.min(1, V.dist(a.x, V.mul(projection, 1 / len)) / 2))
        for (let i = 1; i < fs.length; i++) {
          const f = fs[i],
            w = (turn * i) / fs.length,
            x = V.add(V.mul(f.x, Math.cos(w)), V.mul(f.y, Math.sin(w)))
          f.x = x
          f.y = V.cross(f.n, x)
        }
      }
    }
    return [fs, us]
  })
}
function perpFrame([g, parameter], p) {
  return withCurve(g, p, (c) => {
    const u = Number(parameter),
      cuts = curveBreakpoints(c),
      us = []
    if (u < c.domain[0] || u > c.domain[1]) throw Error('El paràmetre cau fora del domini de la corba.')
    for (let i = 1; i < cuts.length; i++)
      for (const f of [0, 0.25, 0.5, 0.75]) {
        const x = cuts[i - 1] + f * (cuts[i] - cuts[i - 1])
        if (x < u - 1e-12) us.push(x)
      }
    us.push(u)
    return [transported(c, us, p).at(-1)]
  })
}
function sphereMesh([pl, radius, count]) {
  const n = Math.max(1, Math.trunc(Number(count))),
    r = Math.max(Math.abs(Number(radius)), 1.401298464324817e-42)
  if (!Number.isFinite(r) || !Number.isSafeInteger(n) || 6 * n * n > 180000)
    throw Error('La malla esfèrica supera el límit de cares.')
  const base = pl?.kind === 'plane' ? pl : { kind: 'plane', origin: xyz(pl), ...planes.Top }
  const vertices = [],
    faces = [],
    normals = [],
    top = []
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) top.push(unit([(2 * i) / n - 1, (2 * j) / n - 1, 1]))
  // The original appends six independent quad patches. Vertex normals stay radial at duplicated seams.
  for (const map of [
    ([x, y, z]) => [x, y, z],
    ([x, y, z]) => [z, y, -x],
    ([x, y, z]) => [-x, y, -z],
    ([x, y, z]) => [-z, y, x],
    ([x, y, z]) => [-y, -z, x],
    ([x, y, z]) => [y, z, x],
  ]) {
    const offset = vertices.length
    for (const q of top) {
      const [x, y, z] = map(q),
        v = V.add(V.mul(base.x, x), V.add(V.mul(base.y, y), V.mul(base.n, z)))
      normals.push(v)
      vertices.push(V.add(base.origin, V.mul(v, r)))
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = offset + i + j * (n + 1)
        faces.push([a, a + 1, a + n + 2, a + n + 1])
      }
  }
  return [meshShape({ vertices, faces, normals })]
}
export function registerGoldOperations(def) {
  const set = (type, label, ins, outs, fn, extra = {}) =>
    def(type, label, 'Geometria', ins, outs, [], fn, { gold: true, ...extra })
  set('goldMeshSphereEx', 'Esfera de sis malles', ['Pla', 'Radi', 'Divisions'], ['Malla'], sphereMesh)
  set('goldPerpFrame', 'Pla perpendicular', ['Corba', 'Paràmetre'], ['Pla'], perpFrame)
  set(
    'goldPerpFrames',
    'Plans perpendiculars',
    ['Corba', 'Divisions', 'Alinea'],
    ['Plans', 'Paràmetres'],
    perpFrames,
    { listOutputs: [0, 1] },
  )
  set('goldEntwine', 'Entrellaça arbres', ['0', '1', '2'], ['Arbre'], null, {
    computeTree: (trees, p) => [
      {
        branches: trees.flatMap((tree, i) =>
          p.flattenInputs !== false
            ? tree.branches.length
              ? [{ path: [0, i], items: tree.branches.flatMap((b) => b.items) }]
              : []
            : tree.branches.map((b) => ({ path: [i, ...b.path], items: b.items })),
        ),
      },
    ],
  })
  set(
    'goldTextSplit',
    'Separa text',
    ['Text', 'Separadors'],
    ['Fragments'],
    ([s, seps]) => {
      const cs = new Set(String(seps)),
        chunks = ['']
      for (const c of String(s)) {
        if (cs.size ? cs.has(c) : /\s/u.test(c)) chunks.push('')
        else chunks[chunks.length - 1] += c
      }
      return [chunks]
    },
    { listOutputs: [0] },
  )
  set(
    'goldPointList',
    'Índexs dels punts',
    ['Punts', 'Mida'],
    [],
    ([pts, size], p) => {
      if (!(Number(size) > 0)) return []
      pts.forEach((pt, i) =>
        p.collectPreview?.({
          kind: 'textTag',
          text: String(i),
          plane: { kind: 'plane', origin: xyz(pt), ...planes.Top },
          height: Number(size),
          pixel: true,
          justification: 0,
        }),
      )
      return []
    },
    { listInputs: [0] },
  )
  set(
    'goldTangentThree',
    'Cercle tangent a tres corbes',
    ['A', 'B', 'C', 'Centre guia'],
    ['Cercle'],
    ([a, b, c, guide], p) => [
      inScratch(
        [a, b, c],
        p,
        (m, ids) =>
          executeTangents(
            m,
            'CircleTangentThree',
            [],
            ids.map((id) => ({ id, p: xyz(guide) })),
            planes.Top,
          )[0],
      ),
    ],
  )
  set(
    'goldLoft',
    'Superfície per seccions',
    ['Corbes', 'Opcions'],
    ['Superfície'],
    ([gs, opt], p) => {
      if (!gs.length) return [[]]
      if (opt != null && (opt.kind !== 'goldLoftOptions' || opt.Adjust !== false || opt.Closed !== false ||
          opt.LoftEnds !== 0 || opt.LoftSimp !== 0 || ![0, 1, 3].includes(opt.LoftType)))
        throw Error('El loft requereix una simplificació, ajust de costures o tancament encara no disponible.')
      const style = ({0: 'normal', 1: 'loose', 3: 'straight'})[opt?.LoftType ?? 0]
      return owned((t) => {
        const curves = gs.map((v) => withCurve(v, p, (c) => t(c.duplicate()))),
          m = p.model || { r: p.kernel },
          s = loftNurbs(m, curves, t, style)
        return [[native(t(m.r.Brep.createFromSurface(s)))]]
      })
    },
    { listInputs: [0], listOutputs: [0], optional: [1] },
  )
  set(
    'goldSweepOne',
    'Escombratge amb una guia',
    ['Guia', 'Seccions', 'Inglet'],
    ['B-reps'],
    ([g, gs, miter], p) => {
      if (!gs.length) return [[]]
      return owned((t) => {
        const rail = withCurve(g, p, (c) => t(c.duplicate())),
          sections = gs.map((v) => withCurve(v, p, (c) => t(c.duplicate())))
        for (const u of curveBreakpoints(rail).slice(1, -1)) {
          const h = (rail.domain[1] - rail.domain[0]) * 1e-8
          if (V.dot(rail.tangentAt(u - h), rail.tangentAt(u + h)) < 0.9999)
            throw Error('L’escombratge sobre una guia amb cantonades requereix resoldre els inglets.')
        }
        return [
          [
            native(
              t(p.model.r.Brep.createFromSurface(railFirstSurface(p.model.r, sweepSurface(p.model,[rail],sections,planes.Top.n,t), t))),
            ),
          ],
        ]
      })
    },
    { listInputs: [1], listOutputs: [0] },
  )
  for (const [id, fn] of [
    ['goldBelow3', (x) => 3 > x],
    ['goldBelow4', (x) => 4 > x],
    ['goldPositive', (x) => 0 < x],
  ])
    set(id, 'Comparació numèrica', ['x'], ['a'], ([x]) => {
      if (!Number.isFinite(x)) throw Error('La comparació requereix un nombre finit.')
      return [fn(x)]
    })
  set('goldEmptySketch', 'Esbós buit', [], [], () => [])
  set(
    'goldSolidDifference',
    'Diferència de sòlids',
    ['B-reps A', 'B-reps B'],
    ['Resultat'],
    (v, p) => goldDifference(v, p),
    { listInputs: [0, 1], listOutputs: [0] },
  )
  set(
    'goldMeshDifference',
    'Diferència de malles',
    ['Malles A', 'Malles B'],
    ['Resultat'],
    (v, p) => goldDifference(v, p, true),
    { listInputs: [0, 1], listOutputs: [0] },
  )
  set('goldRevolution', 'Revolució', ['Corba', 'Eix', 'Domini'], ['Superfície'], revolve)
  set('goldExtrudePoint', 'Extrusió fins a un punt', ['Base', 'Punt'], ['Extrusió'], ([g, tip], p) => {
    const isCurve = withEntity(g, p, (obj, r) => obj instanceof r.Curve)
    return [
      inScratch(
        [g],
        p,
        (m, ids) =>
          executeRail(m, isCurve ? 'ProfileToPointOpen' : 'SurfaceToPointSolid', ids, [xyz(tip)])[0],
      ),
    ]
  })
  set('goldMergeGroup', 'Combina grups', ['Grup A', 'Grup B'], ['Grup'], ([a, b]) => {
    if (a?.kind !== 'goldGroup' || b?.kind !== 'goldGroup') throw Error('Calen dos grups.')
    return [{ kind: 'goldGroup', members: [...a.members, ...b.members] }]
  })
  set('goldSeam', 'Costura de corba', ['Corba', 'Paràmetre'], ['Corba'], ([g, u], p) =>
    withCurve(g, p, (c) =>
      owned((t) => {
        if (!c.isClosed) return [g]
        const q = t(c.duplicate()),
          domain = c.domain
        if (!q.changeClosedCurveSeam(+u))
          throw Error('No s’ha pogut canviar la costura al paràmetre sol·licitat.')
        q.domain = domain
        return [native(q)]
      }),
    ),
  )
  set(
    'goldToPolyline',
    'Corba a polilínia',
    ['Corba', 'Distància', 'Angle', 'Mínim', 'Màxim'],
    ['Polilínia', 'Segments'],
    polyline,
  )
  set('goldExtendCurve', 'Allarga la corba', ['Corba', 'Tipus', 'Inici', 'Final'], ['Corba'], extend)
  set('goldFitCurve', 'Ajusta la corba', ['Corba', 'Grau', 'Tolerància'], ['Corba'], ([g, deg, ep], p) => {
    const degree = Number(deg ?? withCurve(g, p, (c) => c.degree)),
      tolerance = Number(ep) > 0 ? Number(ep) : tol(p)
    const analytic = withCurve(g,p,(c,r)=>owned(t=>{
      if (!(c instanceof r.PolyCurve) || !Number.isInteger(degree) || degree < 1 || degree > 11) return null
      // Coalesce collinear line spans before converting exact lines and conics to one NURBS.
      const segments = [], epsilon = Math.min(tolerance*.001,1e-8)
      let start, end
      const finish = () => {
        if (start) segments.push(t(new r.LineCurve(start,end)))
        start = end = undefined
      }
      for (let i=0;i<c.segmentCount;i++) {
        const part=t(c.segmentCurve(i))
        if (part.isLinear(epsilon)) {
          const a=part.pointAtStart, b=part.pointAtEnd
          if (V.dist(a,b)<1e-12) continue
          if (end && (V.dist(end,a)>epsilon || V.dot(V.unit(V.sub(end,start)),V.unit(V.sub(b,a)))<1-1e-12)) finish()
          start ??= a
          end = b
        } else {
          if (!part.isArc(epsilon)) return null
          finish()
          segments.push(part)
        }
      }
      finish()
      if (!segments.length) return null
      const joined=t(new r.PolyCurve())
      for (const segment of segments) if(!joined.appendCurve(segment)) return null
      const curve=t(joined.toNurbsCurve())
      if (!curve?.isValid || curve.degree>degree || (curve.degree<degree && !curve.increaseDegree(degree))) return null
      return native(curve)
    }))
    if (analytic) return [analytic]
    return [
      inScratch(
        [g],
        p,
        (m, ids) => executeRebuild(m, 'FitCrv', ids, [], { degree, tolerance, deleteinput: 'no' })[0],
      ),
    ]
  })
  set('goldTweenCurve', 'Corba intermèdia', ['Corba A', 'Corba B', 'Factor'], ['Corba'], ([a, b, f], p) => {
    if (!Number.isFinite(f) || f < -0.000001 || f > 1.000001)
      throw Error('El factor ha d’estar entre zero i u.')
    if (f <= 0) return [a]
    if (f >= 1) return [b]
    if (p.blendType)
      throw Error('La interpolació perpendicular entre aquestes corbes requereix un altre ajust.')
    return withCurve(a, p, (ca, r) =>
      withCurve(b, p, (cb) =>
        owned((t) => {
          const s = t(r.NurbsSurface.createRuledSurface(ca, cb))
          if (!s?.isValid) throw Error('No es pot construir la superfície reglada intermèdia.')
          const v = s.domain(1)
          return [native(t(s.isoCurve(0, v[0] + f * (v[1] - v[0]))))]
        }),
      ),
    )
  })
  set('goldFourPoint', 'Superfície de cantonades', ['A', 'B', 'C', 'D'], ['Superfície'], ([a, b, c, d], p) =>
    owned((t) => {
      const r = p.kernel || p.model.r,
        aa = xyz(a),
        bb = xyz(b),
        cc = xyz(c)
      const s = t(r.NurbsSurface.create(3, false, 2, 2, 2, 2)),
        pts = t(s.points())
      for (const [i, j, q] of [
        [0, 0, aa],
        [1, 0, bb],
        [1, 1, cc],
        [0, 1, d ? xyz(d) : cc],
      ])
        pts.set(i, j, [...q, 1])
      for (const knots of [t(s.knotsU()), t(s.knotsV())]) {
        knots.set(0, 0)
        knots.set(1, 1)
      }
      return [native(t(r.Brep.createFromSurface(s)))]
    }),
  )
  set('goldFlipSurface', 'Inverteix la superfície', ['Superfície', 'Guia'], ['Superfície', 'Invertida'], flip)
  set(
    'goldRotate3D',
    'Rotació 3D',
    ['Geometria', 'Angle', 'Centre', 'Eix'],
    ['Geometria', 'Transformació'],
    ([g, a, c, axis], p) => transform(g, p, (r) => r.Transform.rotation(+a, unit(xyz(axis)), xyz(c))),
  )
  set(
    'goldRotateVector',
    'Rotació del vector',
    ['Vector', 'Eix', 'Angle'],
    ['Vector'],
    ([v, axis, angle], p) => [
      transform({ kind: 'vector', v: xyz(v) }, p, (r) =>
        r.Transform.rotation(+angle, unit(xyz(axis)), origin),
      )[0],
    ],
  )
  set('goldDeArc', 'Descompon arc', ['Arc'], ['Pla', 'Radi', 'Angle'], ([g], p) =>
    withCurve(g, p, (c) =>
      owned((t) => {
        if (!c.isArc(tol(p))) throw Error('Cal un arc o un cercle.')
        const a = t(c.tryGetArc(tol(p))),
          pl = a.plane
        return [
          { kind: 'plane', origin: pl.origin, x: pl.xAxis, y: pl.yAxis, n: pl.zAxis },
          a.radius,
          { kind: 'domain', min: a.angleDomain[0], max: a.angleDomain[1] },
        ]
      }),
    ),
  )
  set(
    'goldFlow',
    'Deforma al llarg de la corba',
    ['Geometria', 'Base', 'Destí', 'Inverteix base', 'Inverteix destí', 'Estira', 'Rígid'],
    ['Geometria'],
    flow,
  )
}
