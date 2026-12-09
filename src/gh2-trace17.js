import { V } from './math.js'
import { vectorAt } from './gh2-fields.js'
import { shape, xyz } from './graph-gh2-geometry.js'
function step(f, p, h, solver) {
  const move = (delta = []) => V.mul(vectorAt(f, delta.length ? V.add(p, delta) : p), h),
    a = move()
  if (solver === 0) return a
  if (solver === 1) return V.mul(V.add(a, move(a)), 0.5)
  const b = move(V.mul(a, 0.5))
  if (solver === 2) return V.mul(V.add(V.add(a, V.mul(b, 4)), move(b)), 1 / 6)
  const c = move(V.mul(b, 0.5)),
    d = move(c)
  return V.mul(V.add(V.add(a, d), V.mul(V.add(b, c), 2)), 1 / 6)
}
export function trajectory([field, start, angle, length, solver]) {
  if (![0, 1, 2, 3].includes(solver) || !Number.isFinite(length) || length < 0)
    throw Error('La trajectòria exigeix un integrador conegut i una longitud no negativa.')
  const limit = Math.max(0.00017, angle?.radians ?? angle)
  if (!Number.isFinite(limit)) throw Error('L’angle màxim de la trajectòria no és finit.')
  const p0 = xyz(start),
    pts = [p0]
  let h = 1,
    distance = 0,
    rejected = 0,
    departed = false
  for (let i = 0; i < 120000 && distance < length; i++) {
    const a = pts.at(-1),
      v = step(field, a, h, solver),
      n = Math.hypot(...v)
    if (!Number.isFinite(n) || n === 0 || n < distance * 1e-9) break
    const b = V.add(a, v),
      left = vectorAt(field, a),
      right = vectorAt(field, b),
      den = Math.hypot(...left) * Math.hypot(...right)
    if (!den) break
    const turn = Math.acos(Math.max(-1, Math.min(1, V.dot(left, right) / den)))
    h *= Math.min(4, Math.max(0.1, turn > 0 ? (0.9 * limit) / turn : 4))
    if (turn > limit) {
      if (++rejected > 50) break
      continue
    }
    rejected = 0
    const gap = V.dist(b, p0)
    if (departed && gap < 0.1) break
    if (gap > 0.1) departed = true
    const remaining = length - distance
    if (n >= remaining) {
      pts.push(V.add(a, V.mul(v, remaining / n)))
      break
    }
    pts.push(b)
    distance += n
    if (i === 119999) throw Error('La integració de camp no ha convergit dins el límit de càlcul.')
  }
  return [pts.length > 1 ? shape('Polyline', [pts]) : null]
}
