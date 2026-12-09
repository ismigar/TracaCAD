import { V } from './math.js'

const quartic = new Set(['Brush', 'Inflate', 'Pinch', 'Crease', 'Flatten', 'Drag'])
export const reliefBrushes = new Set(['Brush', 'Inflate', 'Move', 'Pinch', 'Crease'])

// GG Sculptor 1.8.1 uses the same quartic envelope for relief, inflation, a pinch
// and the two terms of a crease. Move uses a cosine envelope instead.
export function brushEnvelope(brush, t) {
  if (t >= 1) return 0
  if (brush === 'Move' || brush === 'MoveInfinite') return (1 + Math.cos(Math.PI * t)) / 2
  if (quartic.has(brush)) return 1 + t * t * t * (3 * t - 4)
  if (brush === 'Smooth') return 1 - t * t
  if (brush === 'Masking') return (1 - t) ** .8
  return (1 - t * t) ** 2
}

// Construct the tangent axes of a Rhino plane from its normal. The dominant
// coordinate and its largest neighbour avoid a singular axis near the poles.
export function contactFrame(normal) {
  const n = V.unit(normal)
  const a = n.map(Math.abs)
  const i = a.indexOf(Math.max(...a))
  const next = (i + 1) % 3, other = (i + 2) % 3
  const j = a[next] >= a[other] ? next : other
  const tangent = [0, 0, 0]
  tangent[i] = -n[j]
  tangent[j] = n[i]
  const x = V.unit(tangent)
  return { x, y: V.cross(n, x), n }
}

function rotate(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return V.add(V.add(V.mul(v, c), V.mul(V.cross(axis, v), s)), V.mul(axis, V.dot(axis, v) * (1 - c)))
}

export function twistPoint(relative, frame, angle, distanceRatio, intensity, reverse = false) {
  const a = angle * brushEnvelope('Brush', distanceRatio)
  // The primary rotation follows the gesture even at low intensity. Above
  // one tenth the secondary tilts act in Y, X order before the axial turn.
  if (intensity > .1) {
    const tilt = (reverse ? -1 : 1) * intensity * a
    relative = rotate(rotate(relative, frame.y, tilt), frame.x, tilt)
  }
  return rotate(relative, frame.n, a)
}

export function normalTravel(frame, travel) {
  const forward = Math.atan2(V.dot(travel, frame.x), V.dot(travel, frame.y)) > 0 ? -1 : 1
  return V.mul(frame.n, forward * Math.hypot(...travel))
}

export function scalePoint(relative, frame, travel, radius, ratio, intensity, normalAxis) {
  const length = Math.hypot(...travel) / radius
  if (normalAxis) return V.add(relative, V.mul(normalTravel(frame, travel), 1 / radius))
  const factor = intensity > .9 ? length : 1 + (length - 1) * intensity * (1 - ratio)
  return V.mul(relative, factor)
}

// The scalar weight passed to this function excludes intensity. Crease raises
// the masked envelope to its fifth power for the normal displacement alone.
export function reliefDisplacement(brush, relative, direction, radius, strength, weight, reverse = false) {
  const sign = reverse ? -1 : 1
  if (brush === 'Brush' || brush === 'Inflate') {
    const scale = brush === 'Brush' ? .2 : .1
    return V.mul(direction, sign * radius * scale * strength * weight)
  }
  if (brush === 'Move') return V.mul(direction, strength * weight)
  const pull = V.mul(relative, -.3 * strength * weight * (brush === 'Pinch' ? sign : 1))
  if (brush === 'Pinch') return pull
  return V.add(pull, V.mul(direction, -sign * .3 * radius * strength * weight ** 5))
}

export function dragDisplacement(normals, axis, radius, strength, weight, reverse = false) {
  const direction = normals ? axis : V.unit(axis)
  return V.mul(direction, radius * strength * weight * (normals ? (reverse ? -.1 : .1) : .5))
}

export function paintedMask(oldWeight, intensity, falloff, erase) {
  const oldAlpha = Math.round(oldWeight * 180)
  const change = Math.trunc(255 * intensity * falloff)
  return Math.max(0, Math.min(180, oldAlpha + (erase ? -change : change))) / 180
}
