import { owned } from './model.js'
import { V } from './math.js'

export const cadCommands = {
  Join: ['Uneix corbes', 'Corbes', [], 2],
  Explode: ['Descompon', 'Edició', [], 1],
  ArrayLinear: [
    'Matriu lineal',
    'Transformació',
    [
      { type: 'number', label: 'Nombre total, incloent l’original', measure: 'count' },
      { type: 'point', label: 'Origen del pas' },
      { type: 'point', label: 'Destinació del pas' },
    ],
    1,
  ],
  BoundingBox: ['Caixa delimitadora', 'Anàlisi', [], 1],
  Length: ['Longitud', 'Anàlisi', [], 1],
  Area: ['Àrea de corbes planes', 'Anàlisi', [], 1],
}

function curveParts(model, ids) {
  return ids.map((id, index) =>
    model.withObject(id, (g) => {
      if (!(g instanceof model.r.Curve)) throw Error('Uneix només corbes. Selecciona extrems adjacents.')
      return {
        id,
        index,
        closed: g.isClosed,
        points: [g.pointAtStart, g.pointAtEnd],
        mates: [null, null],
      }
    }),
  )
}
// Pair all nearby endpoints before consuming a single curve. A three-way vertex is
// ambiguous even when the first two selections happen to make a valid-looking chain.
function chains(parts, tolerance) {
  const cells = new Map()
  for (const part of parts) {
    if (part.closed) continue
    for (let side = 0; side < 2; side++) {
      const p = part.points[side],
        cell = p.map((x) => Math.floor(x / tolerance))
      let mate = null
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            const key = [cell[0] + i, cell[1] + j, cell[2] + k].join('/')
            for (const other of cells.get(key) || []) {
              if (part === other.part || V.dist(p, other.part.points[other.side]) > tolerance) continue
              if (mate || other.part.mates[other.side])
                throw Error(
                  'Hi ha una bifurcació o diversos extrems candidats dins la tolerància. Selecciona una única cadena al nus.',
                )
              mate = other
            }
          }
      const ref = { part, side }
      if (mate) {
        part.mates[side] = mate
        mate.part.mates[mate.side] = ref
      }
      const key = cell.join('/')
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(ref)
    }
  }
  const out = [],
    seen = new Set()
  function walk(part, side) {
    if (seen.has(part)) return
    const chain = []
    while (part && !seen.has(part)) {
      seen.add(part)
      chain.push({ part, reversed: !!side })
      const next = part.mates[1 - side]
      part = next?.part
      side = next?.side
    }
    out.push({ steps: chain, loop: !!part })
  }
  for (const part of parts) {
    if (!part.mates[0]) walk(part, 0)
    else if (!part.mates[1]) walk(part, 1)
  }
  for (const part of parts) walk(part, 0)
  return out
}
function joinedCurve(r, curves, loop, t) {
  if (curves.every((c) => c instanceof r.LineCurve || c instanceof r.PolylineCurve)) {
    const points = [curves[0].pointAtStart]
    for (const c of curves) {
      if (c instanceof r.LineCurve) points.push(c.pointAtEnd)
      else for (let i = 1; i < c.pointCount; i++) points.push(c.point(i))
    }
    if (loop) points[points.length - 1] = points[0]
    const poly = t(new r.PolylineCurve(points))
    if (!poly.isValid) throw Error('Els extrems de la cadena generen una polilínia degenerada.')
    return poly
  }
  const poly = t(new r.PolyCurve())
  for (const c of curves) {
    // appendCurve adjusts an endpoint only when the admitted gap is nonzero.
    const contiguous = !poly.segmentCount || V.dist(poly.pointAtEnd, c.pointAtStart) === 0
    const ok = contiguous ? poly.appendSegment(c) : poly.appendCurve(c)
    if (!ok) throw Error('No s’ha pogut construir una policorba contínua.')
  }
  if (loop && !poly.isClosed && !poly.setEndPoint(poly.pointAtStart))
    throw Error('No s’ha pogut tancar la corba dins la tolerància.')
  if (poly.isNested) poly.removeNesting()
  if (!poly.isValid || poly.hasGap || (loop && !poly.isClosed))
    throw Error('La policorba resultant no és contínua.')
  return poly
}

export function joinSectionBoundaries(r, curves, tol, t) {
  const parts = curves.map(curve => ({
    curve, closed: curve.isClosed, points: [curve.pointAtStart, curve.pointAtEnd], mates: [null,null],
  }))
  return chains(parts,tol).map(({steps,loop}) => {
    if (steps.length === 1 && steps[0].part.closed) return steps[0].part.curve
    if (!loop) throw Error('El contorn de la secció ha quedat obert.')
    const parts = steps.map(({part,reversed}) => {
      if (reversed && !part.curve.reverse()) throw Error('No s’ha pogut invertir la vora de secció.')
      return part.curve
    })
    return joinedCurve(r, parts, true, t)
  })
}

function joinOne(model, chain) {
  const source = chain.steps.reduce(
    (earliest, { part }) => (part.index < earliest.index ? part : earliest),
    chain.steps[0].part,
  )
  return model.withObject(source.id, (_, attrs) =>
    owned((t) => {
      const curves = chain.steps.map(({ part, reversed }) =>
        model.withObject(part.id, (g) => {
          const c = t(g.duplicate())
          if (reversed && !c.reverse()) throw Error('No s’ha pogut invertir una corba.')
          return c
        }),
      )
      return model.checkId(model.objects.addCurve(joinedCurve(model.r, curves, chain.loop, t), attrs))
    }),
  )
}
export function joinCurves(model, ids, requireJoin = true, keepInputs = false) {
  if (ids.length < 2) throw Error('Selecciona almenys dues corbes.')
  const tol = model.settings.modelAbsoluteTolerance
  if (!Number.isFinite(tol) || tol <= 0) throw Error('La tolerància absoluta del document és invàlida.')
  const groups = chains(curveParts(model, ids), tol),
    replaced = [],
    output = []
  for (const chain of groups) {
    if (chain.steps.length === 1) {
      if (!keepInputs) output.push(chain.steps[0].part.id)
      continue
    }
    output.push(joinOne(model, chain))
    replaced.push(...chain.steps.map((s) => s.part.id))
  }
  if (requireJoin && !replaced.length)
    throw Error('Cap parella d’extrems cau dins la tolerància de ' + tol + ' ' + model.units + '.')
  if (!keepInputs && replaced.length) model.remove(replaced)
  return output
}

function explode(model, ids) {
  const r = model.r,
    result = [],
    replaced = []
  for (const id of ids)
    model.withObject(id, (g, attr, t) => {
      const pieces = []
      if (g instanceof r.PolyCurve && g.segmentCount > 1) {
        for (let i = 0; i < g.segmentCount; i++)
          pieces.push(
            owned((own) => model.checkId(model.objects.addCurve(own(g.segmentCurve(i)), attr))),
          )
      } else if (g instanceof r.PolylineCurve && g.pointCount > 2) {
        for (let i = 1; i < g.pointCount; i++)
          pieces.push(model.checkId(model.objects.addLine(g.point(i - 1), g.point(i), attr)))
      } else if (g instanceof r.Brep || g instanceof r.Extrusion) {
        const b = g instanceof r.Brep ? g : t(g.toBrep(true))
        if (!b) throw Error('No s’ha pogut convertir l’extrusió.')
        const faces = t(b.faces())
        if (faces.count > 1)
          for (let i = 0; i < faces.count; i++)
            pieces.push(
              owned((own) => {
                const f = own(faces.get(i)),
                  piece = own(f.duplicateFace(true))
                if (!piece?.isValid) throw Error('La cara descomposta és invàlida.')
                return model.checkId(model.objects.addBrep(piece, attr))
              }),
            )
      }
      if (pieces.length) {
        replaced.push(id)
        result.push(...pieces)
      } else result.push(id)
    })
  if (!replaced.length)
    throw Error(
      'Selecciona una policorba, una polilínia amb diversos trams o un objecte amb diverses cares.',
    )
  model.remove(replaced)
  return result
}
function linearArray(model, ids, args) {
  const [count, from, to] = args
  if (!Number.isSafeInteger(count) || count < 2)
    throw Error('La matriu ha de tenir almenys dos elements comptant l’original.')
  if ((count - 1) * ids.length > 10000)
    throw Error('Una matriu admet fins a 10.000 objectes nous per operació.')
  if (![from, to].every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)))
    throw Error('Calen dos punts vàlids per establir el pas.')
  const step = V.sub(to, from)
  if (!Math.hypot(...step)) throw Error('Els dos punts de la matriu han de ser diferents.')
  const output = [...ids]
  for (const id of ids)
    model.withObject(id, (g, attrs) => {
      for (let n = 1; n < count; n++)
        owned((t) => {
          const copy = t(g.duplicate()),
            delta = V.mul(step, n)
          if (!delta.every(Number.isFinite) || !copy?.translate(delta))
            throw Error('No s’ha pogut situar una còpia de la matriu.')
          output.push(model.checkId(model.objects.add(copy, attrs)))
        })
    })
  return output
}
function boundingBox(model, ids) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const id of ids)
    model.withObject(id, (g, _, t) => {
      const b = t(g.getBoundingBox(true))
      if (!b?.isValid || ![...b.min, ...b.max].every(Number.isFinite))
        throw Error('Un objecte no té una caixa delimitadora vàlida.')
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], b.min[i])
        hi[i] = Math.max(hi[i], b.max[i])
      }
    })
  const dims = [0, 1, 2].filter((i) => hi[i] > lo[i]),
    r = model.r
  return owned((t) => {
    const attr = t(model.attr('Caixa delimitadora'))
    let id
    if (dims.length === 3) {
      const b = t(r.Brep.createFromBoundingBox(t(new r.BoundingBox(lo, hi))))
      id = b && model.objects.addBrep(b, attr)
    } else if (dims.length === 2) {
      const c1 = lo.slice(),
        c2 = lo.slice()
      c1[dims[0]] = hi[dims[0]]
      c2[dims[1]] = hi[dims[1]]
      id = model.objects.addPolyline([lo, c1, hi, c2, lo], attr)
    } else if (dims.length === 1) id = model.objects.addLine(lo, hi, attr)
    else id = model.objects.addPoint(lo, attr)
    return [model.checkId(id)]
  })
}

// Embedded Gauss (7) / Kronrod (15) pair on each individual nonempty NURBS knot span.
// Every probe lies strictly inside its interval so a repeated knot never supplies the
// wrong-sided derivative. Straight, circular and composite curves take exact native paths.
const nodes = [
  0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993945, 0.5860872354676911,
  0.4058451513773972, 0.20778495500789847, 0,
]
const kWeights = [
  0.022935322010529224, 0.06309209262997855, 0.10479001032225018, 0.14065325971552592,
  0.1690047266392679, 0.1903505780647854, 0.20443294007529889, 0.20948214108472783,
]
const gWeights = [0.1294849661688697, 0.27970539148927667, 0.38183005050511894, 0.4179591836734694]
function integrate(f, a, b, tol, depth = 0) {
  const mid = (a + b) / 2,
    half = (b - a) / 2,
    c = f(mid)
  let k = kWeights[7] * c,
    g = gWeights[3] * c
  for (let i = 0; i < 7; i++) {
    const delta = half * nodes[i],
      sum = f(mid - delta) + f(mid + delta)
    k += kWeights[i] * sum
    if (i % 2) g += gWeights[(i - 1) / 2] * sum
  }
  const estimate = k * half,
    error = Math.abs((k - g) * half)
  if (!Number.isFinite(estimate) || !Number.isFinite(error))
    throw Error('La corba dona una mesura indefinida.')
  if (error <= Math.max(tol, Math.abs(estimate) * 1e-10)) return estimate
  if (depth >= 14) throw Error('La mesura no ha convergit dins la tolerància.')
  return integrate(f, a, mid, tol / 2, depth + 1) + integrate(f, mid, b, tol / 2, depth + 1)
}
export function lengthOf(model, g, tolerance) {
  const r = model.r
  if (g instanceof r.PolyCurve) {
    let value = 0,
      approximate = false
    for (let i = 0; i < g.segmentCount; i++)
      owned((t) => {
        const child = lengthOf(model, t(g.segmentCurve(i)), tolerance / g.segmentCount)
        value += child.value
        approximate ||= child.approximate
      })
    return { value, approximate }
  }
  if (g instanceof r.LineCurve)
    return { value: V.dist(g.pointAtStart, g.pointAtEnd), approximate: false }
  if (g instanceof r.ArcCurve) return { value: g.radius * Math.abs(g.angleRadians), approximate: false }
  if (g instanceof r.PolylineCurve) {
    let total = 0
    for (let i = 1; i < g.pointCount; i++) total += V.dist(g.point(i - 1), g.point(i))
    return { value: total, approximate: false }
  }
  return owned((t) => {
    const arc = t(g.tryGetArc())
    if (arc) return { value: arc.length, approximate: false }
    return { value: nurbsIntegral(model, g, tolerance, (p, d) => Math.hypot(...d)), approximate: true }
  })
}
function nurbsIntegral(model, g, tolerance, integrand) {
  return owned((t) => {
    const ns = g instanceof model.r.NurbsCurve ? g : t(g.toNurbsCurve())
    if (!ns?.isValid) throw Error('Tipus de corba incompatible amb la mesura.')
    const [lo, hi] = ns.domain,
      knots = t(ns.knots()).toList()
    const endpoints = [lo, ...new Set(Array.from(knots).filter((v) => v > lo && v < hi)), hi]
    let value = 0
    for (let i = 1; i < endpoints.length; i++)
      value += integrate(
        (u) => integrand(...ns.derivativeAt(u, 1)),
        endpoints[i - 1],
        endpoints[i],
        tolerance / (endpoints.length - 1),
      )
    return value
  })
}
function areaVector(model, g, origin, tolerance) {
  const r = model.r
  return owned((t) => {
    const poly = t(g.tryGetPolyline())
    if (poly) {
      let sum = [0, 0, 0],
        a = V.sub(poly.get(0), origin)
      for (let i = 1; i < poly.count; i++) {
        const b = V.sub(poly.get(i), origin)
        sum = V.add(sum, V.cross(a, b))
        a = b
      }
      return { vector: sum, approximate: false }
    }
    if (g instanceof r.PolyCurve) {
      let sum = [0, 0, 0],
        approximate = false
      for (let i = 0; i < g.segmentCount; i++)
        owned((own) => {
          const part = areaVector(model, own(g.segmentCurve(i)), origin, tolerance / g.segmentCount)
          sum = V.add(sum, part.vector)
          approximate ||= part.approximate
        })
      return { vector: sum, approximate }
    }
    const arc = t(g.tryGetArc())
    if (arc) {
      const base = V.cross(V.sub(arc.center, origin), V.sub(arc.endPoint, arc.startPoint))
      return {
        vector: V.add(base, V.mul(arc.plane.zAxis, arc.radius ** 2 * arc.angle)),
        approximate: false,
      }
    }
    return {
      vector: [0, 1, 2].map((i) =>
        nurbsIntegral(model, g, tolerance, (p, d) => V.cross(V.sub(p, origin), d)[i]),
      ),
      approximate: true,
    }
  })
}
function areaSelection(model, ids) {
  const tol = Math.max(1e-12, model.settings.modelAbsoluteTolerance || 0.01)
  let value = 0,
    approximate = false
  for (const id of ids)
    model.withObject(id, (g) => {
      if (!(g instanceof model.r.Curve) || !g.isClosed || !g.isPlanar(tol))
        throw Error('Àrea admet únicament corbes tancades i planes dins la tolerància del document.')
      const a = areaVector(model, g, g.pointAtStart, Math.min(1e-7, (tol * tol) / 100) / ids.length)
      value += Math.hypot(...a.vector) / 2
      approximate ||= a.approximate
    })
  return measureResult(ids, value, approximate, 'Àrea algebraica plana', model.units + '²')
}
function measureResult(ids, value, approximate, label, units) {
  if (!Number.isFinite(value)) throw Error('La mesura total supera l’interval numèric.')
  const text = new Intl.NumberFormat('ca-ES', {
    maximumSignificantDigits: 10,
    useGrouping: false,
  }).format(value)
  return {
    ids: [...ids],
    value,
    approximate,
    message: label + ' · ' + (approximate ? '≈ ' : '') + text + ' ' + units,
  }
}

function lengthSelection(model, ids) {
  const tolerance = Math.max(
    1e-12,
    Math.min(1e-7, (model.settings.modelAbsoluteTolerance || 0.01) * 1e-5),
  )
  let value = 0,
    approximate = false
  for (const id of ids)
    model.withObject(id, (g) => {
      if (!(g instanceof model.r.Curve)) throw Error('Longitud admet corbes i polilínies.')
      const measured = lengthOf(model, g, tolerance / ids.length)
      value += measured.value
      approximate ||= measured.approximate
    })
  return measureResult(ids, value, approximate, 'Longitud total', model.units)
}
export function executeCAD(model, command, ids, args = [], axes) {
  model.editable(ids)
  switch (command) {
    case 'Join':
      return joinCurves(model, ids)
    case 'Explode':
      return explode(model, ids)
    case 'ArrayLinear':
      return linearArray(model, ids, args)
    case 'BoundingBox':
      return boundingBox(model, ids)
    case 'Length':
      return lengthSelection(model, ids)
    case 'Area':
      return areaSelection(model, ids)
    default:
      throw Error('Ordre CAD desconeguda «' + command + '».')
  }
}
