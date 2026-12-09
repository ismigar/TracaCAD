import { V } from './math.js'

const eps = Number.EPSILON
const norm = v => Math.hypot(...v)
const plus = (p, v, a) => V.add(p, V.mul(v, a))

// A chord and its initial tangent determine a circle in their common plane.
// The middle point works for minor and major arcs, including semicircles.
function tangentArc(start, tangent, end) {
  const chord = V.sub(end, start), length = norm(chord)
  const along = V.dot(chord, tangent), lateral = V.sub(chord, V.mul(tangent, along)), height = norm(lateral)
  if (!(length > 0 && height > length * 1e-12)) return null
  const halfAngle = Math.atan2(height, along), radius = length * length / (2 * height)
  const sag = along >= 0 ? height / (length + along) : (length - along) / height
  const mid = plus(plus(start, tangent, length / 2), lateral, (length * sag) / (2 * height))
  return { start, mid, end, radius, length: 2 * halfAngle * radius, angle: 2 * halfAngle }
}

// The two tangent control polygons meet on the line through their interior
// controls. If a and b are the tangent distances, the control-to-control
// distance is |a+b|. Solving its square supplies both possible circular blends.
export function biarcSolutions(start, tangent0, end, tangent1, ratio) {
  const chord = V.sub(end, start), length = norm(chord), n0 = norm(tangent0), n1 = norm(tangent1)
  if (!(Number.isFinite(ratio) && ratio > 0 && length > 0 && n0 > 0 && n1 > 0)) return []
  const t0 = V.mul(tangent0, 1 / n0), t1 = V.mul(tangent1, 1 / n1)
  const w = ratio / (1 + ratio), u = 1 / (1 + ratio), diff = V.sub(t0, t1)
  const A = w * u * V.dot(diff, diff), B = 2 * V.dot(chord, V.add(V.mul(t0, w), V.mul(t1, u)))
  let roots
  if (A < 32 * eps * eps) roots = Math.abs(B) > 32 * eps * length ? [length * length / B] : []
  else {
    const disc = Math.hypot(B, 2 * Math.sqrt(A) * length)
    const q = -.5 * (B + (B >= 0 ? disc : -disc))
    roots = [q / A, -(length * length) / q]
  }
  const solutions = []
  for (const size of roots) {
    const joint = plus(plus(start, chord, w), diff, w * u * size)
    const left = tangentArc(start, t0, joint), back = tangentArc(end, V.mul(t1, -1), joint)
    if (!left || !back) continue
    const right = { ...back, start: joint, end }
    solutions.push({ left, right, joint, length: left.length + right.length, difference: left.radius - right.radius, ratio })
  }
  return solutions.sort((a, b) => a.length - b.length)
}

function goldenMinimum(fn, lo, hi) {
  const phi = (Math.sqrt(5) - 1) / 2
  let b = hi - phi * (hi - lo), c = lo + phi * (hi - lo), fb = fn(b), fc = fn(c)
  for (let i = 0; i < 54; i++) {
    if (fb <= fc) {
      hi = c; c = b; fc = fb; b = hi - phi * (hi - lo); fb = fn(b)
    } else {
      lo = b; b = c; fb = fc; c = lo + phi * (hi - lo); fc = fn(c)
    }
  }
  return fb <= fc ? b : c
}

// The two useful controls are the joint and the difference of radii. Sweep
// logarithmic ratios to bracket each local minimum, then refine that bracket.
// Never extrapolate an unavailable or discontinuous circular branch.
export function optimizeBiarc(a, b, alternate, score) {
  const result = x => biarcSolutions(a.p, a.t, b.p, b.t, Math.exp(x))[alternate ? 1 : 0]
  const error = x => { const s = result(x); return s ? score(s) : Infinity }
  const xs = Array.from({ length: 81 }, (_, i) => (i - 40) * .4), scores = xs.map(error)
  let at = 40, best = scores[at]
  scores.forEach((e, i) => { if (e < best) { best = e; at = i } })
  let x = xs[at]
  const tie = 1e-13 * Math.max(1, V.dist(a.p, b.p))
  if (scores[40] <= best + tie) { x = 0; best = scores[40] }
  for (let i = 1; i < xs.length - 1; i++) {
    if (!Number.isFinite(scores[i]) || scores[i] > scores[i - 1] || scores[i] > scores[i + 1]) continue
    const q = goldenMinimum(error, xs[i-1], xs[i+1]), value = error(q)
    if (value + tie < best || Math.abs(value - best) <= tie && Math.abs(q) < Math.abs(x)) { x = q; best = value }
  }
  return result(x)
}
