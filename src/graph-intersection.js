import { V, planes } from './math.js'
import { Model, owned } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { withCurve } from './graph-curves.js'

const roundoff = 64 * Number.EPSILON
const point = (p) => ({ kind: 'point', p })
const overlapError =
  'La línia se solapa amb una cara plana. El càlcul local no resol els esdeveniments de solapament del B-rep.'
const nearError =
  'La línia queda dins de la tolerància d’una vora o tangència. No es pot determinar l’esdeveniment amb certesa.'

function xyz(p) {
  if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
    throw Error('Calen tres coordenades finites per a la intersecció.')
  return p
}

function lineEndpoints(g, params) {
  const ends =
    g?.op === 'Line'
      ? g.args
      : withCurve(g, params, (curve, r) => {
          if (!(curve instanceof r.LineCurve)) throw Error('La intersecció requereix una línia recta.')
          return [curve.pointAtStart, curve.pointAtEnd]
        })
  const a = xyz(ends[0]),
    b = xyz(ends[1]),
    direction = V.sub(b, a)
  if (!direction.every(Number.isFinite) || !(Math.hypot(...direction) > 0))
    throw Error('La línia té longitud nul·la o invàlida.')
  return { a, b, direction }
}

function sphereHits(shape, line, kernel, tolerance) {
  const [center, radius] = shape.args
  if (!Number.isFinite(radius) || radius <= 0) throw Error('L’esfera necessita un radi positiu.')
  return owned((keep) => {
    const sphere = keep(new kernel.Sphere(xyz(center), radius)),
      l = keep(new kernel.Line(line.a, line.b))
    const [kind, a, b] = kernel.Intersection.lineSphere(l, sphere)
    if (kind === kernel.LineSphereIntersection.None) {
      // openNURBS can also return coincident closest points for an exact tangency.
      if (V.dist(a, b) === 0 && Math.abs(V.dist(center, a) - radius) <= roundoff * radius)
        return [xyz(a)]
      if (V.dist(a, b) <= tolerance) throw Error(nearError)
      return []
    }
    if (kind === kernel.LineSphereIntersection.Single) return [xyz(a)]
    if (kind === kernel.LineSphereIntersection.Multiple) {
      if (V.dist(a, b) <= tolerance) throw Error(nearError)
      return [xyz(a), xyz(b)]
    }
    throw Error('El nucli no ha resolt la intersecció amb l’esfera.')
  })
}

function boxHits(shape, line, tolerance) {
  const axes = shape.plane || planes.Top
  const origin = axes.origin ?? [0, 0, 0],
    local = V.sub(line.a, origin)
  let enter = -Infinity,
    exit = Infinity,
    outerEnter = -Infinity,
    outerExit = Infinity,
    inFace = false
  for (const [i, axis] of [axes.x, axes.y, axes.n].entries()) {
    const limits = shape.args[i]
    if (
      !Array.isArray(limits) ||
      limits.length !== 2 ||
      !limits.every(Number.isFinite) ||
      limits[0] === limits[1]
    )
      throw Error('Els tres dominis de la caixa han de tenir longitud positiva.')
    const low = Math.min(...limits),
      high = Math.max(...limits)
    const p = V.dot(local, axis),
      d = V.dot(line.direction, axis)
    if (d === 0) {
      if (p < low - tolerance || p > high + tolerance) return []
      if (p < low || p > high) enter = Infinity
      inFace ||= p === low || p === high
      continue
    }
    const t1 = (low - p) / d,
      t2 = (high - p) / d
    enter = Math.max(enter, Math.min(t1, t2))
    exit = Math.min(exit, Math.max(t1, t2))
    const padding = tolerance / Math.abs(d)
    outerEnter = Math.max(outerEnter, Math.min(t1, t2) - padding)
    outerExit = Math.min(outerExit, Math.max(t1, t2) + padding)
  }
  if (enter > exit) {
    if (outerEnter <= outerExit) throw Error(nearError)
    return []
  }
  if (!Number.isFinite(enter) || !Number.isFinite(exit))
    throw Error('No s’ha pogut acotar la línia a la caixa.')
  const at = (t) => xyz(V.add(line.a, V.mul(line.direction, t)))
  if (enter === exit) return [at(enter)]
  if (inFace) throw Error(overlapError)
  if ((exit - enter) * Math.hypot(...line.direction) <= tolerance) throw Error(nearError)
  return [at(enter), at(exit)]
}

function withSurface(shape, params, kernel, fn) {
  const use = (geometry) =>
    owned((keep) => {
      let surface = geometry
      if (geometry instanceof kernel.Brep) {
        if (!geometry.isSurface)
          throw Error('La intersecció local requereix un B-rep amb una sola cara sense retalls.')
        surface = keep(keep(geometry.faces()).get(0))
      }
      if (!(surface instanceof kernel.Surface))
        throw Error('L’entrada ha de ser un B-rep o una superfície.')
      const nurbs = keep(surface.toNurbsSurface())
      if (!nurbs?.isValid) throw Error('No es pot recuperar una superfície NURBS vàlida del B-rep.')
      return fn(nurbs, keep)
    })
  if (shape?.op === 'Native')
    return owned((keep) => use(keep(kernel.CommonObject.decode(shape.args[0]))))
  if (shape?.op === 'Reference') {
    if (!params.model) throw Error('Cal obrir el document que conté el B-rep referenciat.')
    return params.model.withObject(shape.args[0], use)
  }
  const temporary = new Model(kernel)
  try {
    const id = addGraphGeometry(temporary, shape, params.model || temporary)
    return temporary.withObject(id, use)
  } finally {
    temporary.dispose()
  }
}

// A bilinear patch whose fourth corner closes the parallelogram is exactly affine.
function planarHits(corners, line, epsilon, tolerance) {
  const [p, uEnd, vEnd, opposite] = corners
  const u = V.sub(uEnd, p),
    v = V.sub(vEnd, p)
  if (V.dist(opposite, V.add(uEnd, v)) > epsilon) return null
  const normal = V.cross(u, v),
    area = Math.hypot(...normal)
  if (!(area > 0)) throw Error('La cara plana és degenerada.')
  const n = V.unit(normal),
    distance = V.dot(V.sub(p, line.a), n),
    projection = V.dot(line.direction, n)
  if (projection === 0) {
    if (Math.abs(distance) <= epsilon) throw Error(overlapError)
    if (Math.abs(distance) <= tolerance) throw Error(nearError)
    return []
  }
  if (Math.abs(projection) <= roundoff * Math.hypot(...line.direction))
    throw Error(
      'La línia és massa a prop del paral·lelisme per resoldre aquesta intersecció amb precisió.',
    )
  const hit = xyz(V.add(line.a, V.mul(line.direction, distance / projection))),
    d = V.sub(hit, p)
  const pu = V.dot(V.cross(d, v), n) / area,
    pv = V.dot(V.cross(u, d), n) / area
  if (pu < -roundoff || pu > 1 + roundoff || pv < -roundoff || pv > 1 + roundoff) {
    const outsideU = (Math.max(0, -pu, pu - 1) * area) / Math.hypot(...v)
    const outsideV = (Math.max(0, -pv, pv - 1) * area) / Math.hypot(...u)
    if (Math.max(outsideU, outsideV) <= tolerance) throw Error(nearError)
    return []
  }
  if (Math.abs(V.dot(d, n)) > epsilon * 4)
    throw Error('La intersecció no satisfà la tolerància del pla.')
  return [hit]
}

function monotone(values, epsilon) {
  const sign = Math.sign(values.at(-1) - values[0])
  return sign !== 0 && values.slice(1).every((v, i) => sign * (v - values[i]) > epsilon)
}

function invertCoordinate(domain, at, value, epsilon, tolerance) {
  let [a, b] = domain
  const first = at(a),
    last = at(b)
  if (![first, last].every(Number.isFinite) || !(b > a)) throw Error('Domini NURBS invàlid.')
  const outside = Math.max(Math.min(first, last) - value, value - Math.max(first, last))
  if (outside > epsilon) {
    if (outside <= tolerance) throw Error(nearError)
    return null
  }
  if (Math.abs(value - first) <= epsilon) return a
  if (Math.abs(value - last) <= epsilon) return b
  const increasing = last > first
  for (let i = 0; i < 64; i++) {
    const mid = a + (b - a) * 0.5,
      x = at(mid)
    if (!Number.isFinite(x)) break
    if (Math.abs(x - value) <= epsilon * 0.25) return mid
    if (x < value === increasing) a = mid
    else b = mid
  }
  throw Error('No s’ha pogut invertir la coordenada de la superfície amb la precisió requerida.')
}

function surfaceHits(surface, keep, line, tolerance) {
  if (surface.isRational)
    throw Error('La intersecció local amb aquesta superfície NURBS racional no està implementada.')
  const controls = keep(surface.points()),
    nu = controls.countU,
    nv = controls.countV
  if (nu < 2 || nv < 2 || nu * nv > 65536)
    throw Error('La xarxa de control queda fora del rang local per a interseccions.')
  const rows = [],
    scales = [1, 1, 1]
  for (let j = 0; j < nv; j++) {
    const row = []
    for (let i = 0; i < nu; i++) {
      const p = xyz(controls.get(i, j).slice(0, 3))
      for (let k = 0; k < 3; k++) scales[k] = Math.max(scales[k], Math.abs(p[k]))
      row.push(p)
    }
    rows.push(row)
  }
  if (nu === 2 && nv === 2 && surface.degree(0) === 1 && surface.degree(1) === 1) {
    const hits = planarHits(
      [rows[0][0], rows[0][1], rows[1][0], rows[1][1]],
      line,
      roundoff * Math.max(...scales),
      tolerance,
    )
    if (hits !== null) return hits
  }
  const transverse = [0, 1, 2].filter((k) => line.direction[k] === 0)
  if (transverse.length !== 2)
    throw Error(
      'La intersecció amb aquesta superfície d’alçada requereix una línia paral·lela al seu eix.',
    )
  // A non-rational tensor-product basis preserves constants. A coordinate controlled only
  // by U (or V) with a strictly monotone control polygon has a unique inverse in that direction.
  for (const [uAxis, vAxis] of [transverse, [...transverse].reverse()]) {
    const epsU = roundoff * scales[uAxis],
      epsV = roundoff * scales[vAxis]
    const uValues = rows[0].map((p) => p[uAxis]),
      vValues = rows.map((row) => row[0][vAxis])
    if (!monotone(uValues, 8 * epsU) || !monotone(vValues, 8 * epsV)) continue
    const separable = rows.every((row, j) =>
      row.every(
        (p, i) => Math.abs(p[uAxis] - uValues[i]) <= epsU && Math.abs(p[vAxis] - vValues[j]) <= epsV,
      ),
    )
    if (!separable) continue
    const ud = surface.domain(0),
      vd = surface.domain(1)
    const u = invertCoordinate(
      ud,
      (t) => surface.pointAt(t, vd[0])[uAxis],
      line.a[uAxis],
      epsU,
      tolerance,
    )
    const v = invertCoordinate(
      vd,
      (t) => surface.pointAt(ud[0], t)[vAxis],
      line.a[vAxis],
      epsV,
      tolerance,
    )
    if (u === null || v === null) return []
    const hit = xyz(surface.pointAt(u, v))
    if (
      Math.abs(hit[uAxis] - line.a[uAxis]) > 4 * epsU ||
      Math.abs(hit[vAxis] - line.a[vAxis]) > 4 * epsV
    )
      throw Error('No s’ha pogut verificar que el punt de la superfície pertanyi a la línia.')
    return [hit]
  }
  throw Error(
    'La xarxa de control no defineix una superfície d’alçada monòtona en la direcció de la línia.',
  )
}

export function registerIntersection(def) {
  def(
    'brepLine',
    'Intersecció B-rep i línia',
    'Intersecció',
    ['B-rep', 'Línia'],
    ['Corbes', 'Punts'],
    [],
    ([brep, lineShape], params = {}) => {
      const kernel = params.kernel || params.model?.r
      if (!kernel) throw Error('Cal carregar el nucli geomètric per intersectar el B-rep.')
      const line = lineEndpoints(lineShape, params)
      const tolerance = params.model?.settings.modelAbsoluteTolerance ?? 0.01
      let xyzHits
      if (brep?.op === 'Sphere') xyzHits = sphereHits(brep, line, kernel, tolerance)
      else if (brep?.op === 'DomainBox') xyzHits = boxHits(brep, line, tolerance)
      else
        xyzHits = withSurface(brep, params, kernel, (s, keep) => surfaceHits(s, keep, line, tolerance))
      const points = xyzHits.map(point)
      return params.limitToFirst ? [undefined, points[0]] : [[], points]
    },
    { listOutputs: [0, 1], separateIterations: true },
  )
}
