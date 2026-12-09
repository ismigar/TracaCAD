import { V } from './math.js'
import { positive, integer, localPoint } from './jewelry-shapes.js'

function curveStations(model, id, diameter, count) {
  return model.withObject(id, (curve, attrs, t) => {
    if (!(curve instanceof model.r.Curve)) throw Error('Selecciona una única corba per al pavé.')
    const closed = curve.isClosed
    if (closed && count < 3) throw Error('Una filera tancada necessita almenys tres gemmes.')
    const divisor = closed ? count : count - 1
    const circle = t(curve.tryGetCircle())
    if (closed && circle) {
      const origin = circle.center,
        first = V.unit(V.sub(curve.pointAtStart, origin))
      const cross = V.unit(V.cross(circle.plane.zAxis, first))
      const sense = V.dot(curve.tangentAt(curve.domain[0]), cross) >= 0 ? 1 : -1
      return Array.from({ length: count }, (_, i) => {
        const ang = (i * 2 * Math.PI) / divisor
        return V.add(
          origin,
          V.add(
            V.mul(first, circle.radius * Math.cos(ang)),
            V.mul(cross, sense * circle.radius * Math.sin(ang)),
          ),
        )
      })
    }
    // Polyline lengths are exact. A smooth curve is sampled to a tolerance relative to gem size.
    const samples = [],
      polyline = t(curve.tryGetPolyline())
    if (polyline) {
      for (let i = 0; i < polyline.count; i++) samples.push({ p: polyline.get(i) })
    } else {
      const [start, end] = curve.domain,
        tolerance = diameter * 1e-4
      const spans = Math.min(256, Math.max(16, curve.spanCount * 3))
      let visits = 0
      const sample = (a, b, pa, pb, depth) => {
        if (++visits > 32768) throw Error('La corba necessita més mostres per respectar la separació.')
        const fractions = [0.25, 0.5, 0.75],
          middle = fractions.map((f) => curve.pointAt(a + (b - a) * f))
        const error = Math.max(
          ...middle.map((p, i) => V.dist(p, V.add(pa, V.mul(V.sub(pb, pa), fractions[i])))),
        )
        if (!Number.isFinite(error)) throw Error('No s’ha pogut avaluar la corba.')
        if (error > tolerance) {
          if (depth >= 16) throw Error('La corba supera la tolerància de distribució del pavé.')
          const mid = (a + b) / 2
          sample(a, mid, pa, middle[1], depth + 1)
          sample(mid, b, middle[1], pb, depth + 1)
        } else samples.push({ p: pb, u: b })
      }
      samples.push({ p: curve.pointAtStart, u: start })
      for (let i = 0; i < spans; i++) {
        const last = samples.at(-1),
          u = start + ((end - start) * (i + 1)) / spans
        sample(last.u, u, last.p, curve.pointAt(u), 0)
      }
    }
    const stations = [{ ...samples[0], along: 0 }]
    for (const s of samples.slice(1)) {
      const last = stations.at(-1),
        step = V.dist(s.p, last.p)
      if (step > 0) stations.push({ ...s, along: last.along + step })
    }
    if (stations.length < 2) throw Error('La corba ha de tenir longitud positiva.')
    const total = stations.at(-1).along
    let next = 1
    return Array.from({ length: count }, (_, i) => {
      const target = (i * total) / divisor
      while (next < stations.length - 1 && stations[next].along < target) next++
      const a = stations[next - 1],
        b = stations[next],
        s = (target - a.along) / (b.along - a.along)
      return polyline ? V.add(a.p, V.mul(V.sub(b.p, a.p), s)) : curve.pointAt(a.u + (b.u - a.u) * s)
    })
  })
}
export function paveLocations(model, cmd, args, axes, ids) {
  let centers, diameter
  if (cmd === 'PaveGrid') {
    const [center, d, gap, columns, rows] = args
    diameter = positive(d)
    if (!Number.isFinite(gap) || gap < 0) throw Error('La separació lliure ha de ser positiva o zero.')
    integer(columns, 1, 400, 'El nombre de columnes')
    integer(rows, 1, 400, 'El nombre de files')
    if (columns * rows > 400) throw Error('Un pavé hexagonal admet fins a 400 gemmes.')
    const pitch = diameter + gap,
      rowPitch = (pitch * Math.sqrt(3)) / 2,
      totalWidth = (columns - 1 + (rows > 1 ? 0.5 : 0)) * pitch
    centers = Array.from({ length: columns * rows }, (_, i) => {
      const row = Math.floor(i / columns),
        col = i % columns
      return localPoint(
        center,
        axes,
        (col + (row % 2) / 2) * pitch - totalWidth / 2,
        (row - (rows - 1) / 2) * rowPitch,
      )
    })
  } else if (cmd === 'PaveCircle') {
    const [center, r, d, n] = args
    const radius = positive(r)
    diameter = positive(d)
    integer(n, 3, 360, 'El nombre de gemmes')
    centers = Array.from({ length: n }, (_, i) =>
      localPoint(
        center,
        axes,
        radius * Math.cos((i * 2 * Math.PI) / n),
        radius * Math.sin((i * 2 * Math.PI) / n),
      ),
    )
  } else if (cmd === 'PaveLine') {
    const [start, end, d, n] = args
    diameter = positive(d)
    integer(n, 2, 360, 'El nombre de gemmes')
    centers = Array.from({ length: n }, (_, i) => V.add(start, V.mul(V.sub(end, start), i / (n - 1))))
  } else {
    const [d, n] = args
    diameter = positive(d)
    integer(n, 2, 360, 'El nombre de gemmes')
    if (ids.length !== 1) throw Error('Selecciona una única corba per al pavé.')
    centers = curveStations(model, ids[0], diameter, n)
  }
  // All pairs matter for paths that cross or bend back on themselves.
  for (let i = 1; i < centers.length; i++)
    for (let j = 0; j < i; j++)
      if (V.dist(centers[i], centers[j]) < diameter * (1 - 1e-10))
        throw Error('Les gemmes se solapen. Redueix-ne el diàmetre o el nombre.')
  return { centers, diameter }
}
