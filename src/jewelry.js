import { V } from './math.js'
import { createPrimitive } from './cad-primitives.js'
import { jewelryCommands } from './jewelry-tools.js'
import { positive, ringOrSetting, fancyGem, meshSolid } from './jewelry-shapes.js'
import { paveLocations } from './jewelry-pave.js'
import { sculptJewelry } from './jewelry-mesh.js'
export { jewelryCommands } from './jewelry-tools.js'
export { jewelryQueries, measureJewelry } from './jewelry-mesh.js'

function cutGem(model, name, center, axes, length, width, step) {
  const a = positive(length) / 2,
    b = positive(width) / 2,
    height = Math.min(a, b)
  const points = [],
    faces = []
  const at = (x, y, z) => {
    points.push(
      V.add(center, V.add(V.mul(axes.x, x * a), V.add(V.mul(axes.y, y * b), V.mul(axes.n, z * height)))),
    )
    return points.length - 1
  }
  const loop = (count, r, z, shift = 0) =>
    Array.from({ length: count }, (_, i) => {
      if (step) {
        const oct = [
          [1, 0.68],
          [0.71, 1],
          [-0.71, 1],
          [-1, 0.68],
          [-1, -0.68],
          [-0.71, -1],
          [0.71, -1],
          [1, -0.68],
        ]
        return at(oct[i][0] * r, oct[i][1] * r, z)
      }
      const angle = ((i + shift) * 2 * Math.PI) / count
      return at(r * Math.cos(angle), r * Math.sin(angle), z)
    })
  // Clockwise winding on the lower rim, counter-clockwise on the crown.
  function band(lower, upper) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      if (lower.length === upper.length) {
        faces.push([lower[i], lower[j], upper[j]], [lower[i], upper[j], upper[i]])
      } else if (lower.length === 16) {
        faces.push(
          [lower[2 * i], lower[2 * i + 1], upper[i]],
          [lower[2 * i + 1], lower[2 * j], upper[j]],
          [lower[2 * i + 1], upper[j], upper[i]],
        )
      } else {
        faces.push(
          [lower[i], lower[j], upper[2 * i + 1]],
          [lower[i], upper[2 * i + 1], upper[2 * i]],
          [lower[j], upper[2 * j], upper[2 * i + 1]],
        )
      }
    }
  }
  const bottom = at(0, 0, -0.85),
    lower = loop(8, step ? 0.48 : 0.7, -0.35)
  for (let i = 0; i < 8; i++) faces.push([bottom, lower[(i + 1) % 8], lower[i]])
  const m = step ? 8 : 16,
    lo = loop(m, 1, -0.028),
    hi = loop(m, 1, 0.028)
  band(lower, lo)
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m
    faces.push([lo[i], lo[j], hi[j]], [lo[i], hi[j], hi[i]])
  }
  const star = loop(8, step ? 0.82 : 0.81, 0.19, step ? 0 : 0.5),
    table = loop(8, 0.54, 0.34)
  band(hi, star)
  band(star, table)
  for (let i = 1; i < 7; i++) faces.push([table[0], table[i], table[i + 1]])
  return meshSolid(model, name, points, faces)
}
export function createJewelry(model, cmd, args, axes, ids = []) {
  const [p, a, b, c] = args
  if (!Object.hasOwn(jewelryCommands, cmd) || cmd === 'MetalWeight')
    throw Error('Ordre de construcció de joieria desconeguda.')
  if (['SculptBrush', 'SurfaceGemGuide', 'SurfaceProngGuide'].includes(cmd))
    throw Error('Aquesta eina de joieria requereix la vista interactiva.')
  if (cmd.startsWith('Wax')) return sculptJewelry(model, cmd, ids, args, axes)
  if (cmd === 'RingRail') {
    const id = model.make('Circle', [p, positive(a) / (2 * Math.PI)], axes)
    model.withObject(id, (_, attr) => {
      attr.name = 'Guia de talla'
    })
    return [id]
  }
  if (['ProngSetting', 'BezelSetting', 'SeatCutter', 'PilotCutter', 'HalfRoundBand'].includes(cmd))
    return ringOrSetting(model, cmd, args, axes)
  if (['PearGem', 'MarquiseGem', 'PrincessGem'].includes(cmd))
    return [fancyGem(model, cmd, jewelryCommands[cmd][0], args, axes)]
  if (cmd === 'RingBand') {
    const inside = positive(a) / 2,
      outer = inside + positive(b)
    const id = createPrimitive(model, 'Tube', [p, outer, inside, positive(c)], axes)
    model.withObject(id, (_, attr) => {
      attr.name = 'Anella'
    })
    return [id]
  }
  if (cmd.startsWith('Pave')) {
    const { centers, diameter } = paveLocations(model, cmd, args, axes, ids)
    return centers.map((loc, i) => cutGem(model, 'Gemma ' + (i + 1), loc, axes, diameter, diameter, false))
  }
  return [cutGem(model, jewelryCommands[cmd][0], p, axes, a, cmd === 'RoundGem' ? a : b, cmd === 'StepGem')]
}
