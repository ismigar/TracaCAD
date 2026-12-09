import { V } from './math.js'
import { closestCurveLocation } from './graph-curves.js'
import { group, H, P, replace, surfaceOf } from './cad-geometry19.js'
import { recordSurfaces } from './surface-history.js'
import { attachNativeFrame, transformHistoryPlane } from './cad-nurbs-native-frame.js'

const sym = group('Simetria de corbes i superfícies')
const steps = [
  { ...H('Tria una corba oberta o una vora de superfície'), facePick: true },
  P('Primer punt del pla de simetria'),
  P('Segon punt · Continuity=None, Position o Smooth'),
]
export const nurbsSymmetryCommands = {
  Symmetry: sym('Simetria d’una corba o superfície', steps),
  SymmetryCrv: sym('Simetria d’una corba oberta', steps),
}
const modes = ['none', 'position', 'smooth']
export function nurbsSymmetryOption(cmd, raw) {
  const [name, value] = raw
    .toLowerCase()
    .split('=')
    .map((v) => v.replace(/^_/, ''))
  if (name === 'continuity' && modes.includes(value)) return { key: name, value }
  throw Error('Continuity admet None, Position o Smooth.')
}
export function selectedSymmetryCurve(model, ids) {
  if (ids.length !== 1) return null
  return model.withObject(ids[0], (g) => (g instanceof model.r.Curve ? { id: ids[0], p: null } : null))
}
const euclidean = (h) => h.slice(0, 3).map((x) => x / h[3])
const hom = (p, w) => [...p.map((x) => x * w), w]
const projection = (p, origin, normal) => V.sub(p, V.mul(normal, V.dot(V.sub(p, origin), normal)))
const onNormal = (p, seam, origin, normal) => V.add(seam, V.mul(normal, V.dot(V.sub(p, origin), normal)))
const frames = [
  { dir: 0, atEnd: false },
  { dir: 1, atEnd: false },
  { dir: 0, atEnd: true },
  { dir: 1, atEnd: true },
]
function nearestSide(surface, point, keep) {
  if (!point) throw Error('Tria una vora de la superfície per aplicar la continuïtat.')
  const choices = frames
    .map(({ dir, atEnd }, index) => {
      const d = surface.domain(dir),
        edge = keep(surface.isoCurve(1 - dir, d[atEnd ? 1 : 0]))
      return { index, distance: closestCurveLocation(edge, point)[2] }
    })
    .sort((a, b) => a.distance - b.distance)
  if (Math.abs(choices[1].distance - choices[0].distance) < 1e-10)
    throw Error('Tria la vora lluny d’una cantonada o d’un punt equidistant.')
  return choices[0].index + 3
}
function curveSide(c, point) {
  if (!point) return 0
  const t = closestCurveLocation(c, point)[1],
    [a, b] = c.domain
  return t > (a + b) / 2 ? 1 : 0
}
function setCurve(curve, side, mode, origin, normal, keep) {
  if (mode === 'none') return
  const points = keep(curve.points()),
    end = side ? points.count - 1 : 0,
    next = side ? end - 1 : 1
  const initial = points.get(end),
    seam = projection(euclidean(initial), origin, normal)
  points.set(end, hom(seam, initial[3]))
  if (mode === 'smooth') {
    const h = points.get(next)
    points.set(next, hom(onNormal(euclidean(h), seam, origin, normal), h[3]))
  }
}
function setSurface(surface, side, mode, origin, normal, keep) {
  if (mode === 'none') return
  const { dir, atEnd } = frames[side - 3],
    points = keep(surface.points()),
    count = [points.countU, points.countV]
  const end = atEnd ? count[dir] - 1 : 0,
    next = atEnd ? end - 1 : 1
  for (let i = 0; i < count[1 - dir]; i++) {
    const uv = dir ? [i, end] : [end, i],
      h = points.get(uv[0], uv[1]),
      seam = projection(euclidean(h), origin, normal)
    // The native surface command writes Euclidean CVs (unit weights) on the touched rows.
    // The separate curve command writes homogeneous CVs and preserves each curve weight.
    points.set(...uv, [...seam, 1])
    if (mode === 'smooth') {
      uv[dir] = next
      const h = points.get(uv[0], uv[1])
      points.set(...uv, [...onNormal(euclidean(h), seam, origin, normal), 1])
    }
  }
}
function pair(model, input, kind, side, mode, origin, normal, keep) {
  let source
  if (kind === 'curve') {
    if (!(input instanceof model.r.Curve) || input.isClosed) throw Error('Tria una corba oberta.')
    source = keep(input.toNurbsCurve())
    setCurve(source, side, mode, origin, normal, keep)
  } else {
    const s = surfaceOf(model, input, keep),
      surface = keep(s.toNurbsSurface())
    if (surface.isClosed(0) || surface.isClosed(1))
      throw Error('La simetria de vora requereix una superfície oberta en les dues direccions.')
    setSurface(surface, side, mode, origin, normal, keep)
    source = keep(model.r.Brep.createFromSurface(surface))
    if (input instanceof model.r.Brep && keep(keep(input.faces()).get(0)).orientationIsReversed)
      source.flip()
  }
  for (const [k, v] of input.getUserStrings()) source.setUserString(k, v)
  const child = keep(source.duplicate()),
    xf = keep(model.r.Transform.mirror(origin, normal))
  if (!child.transform(xf)) throw Error('La reflexió de la geometria ha fallat.')
  if (kind === 'surface') child.flip()
  if (!source.isValid || !child.isValid)
    throw Error('La continuïtat indicada produeix una geometria degenerada.')
  return { source, child }
}
export function validSymmetryArgs(args) {
  return (
    Array.isArray(args) &&
    args.length === 5 &&
    ['curve', 'surface'].includes(args[0]) &&
    Number.isInteger(args[1]) &&
    (args[0] === 'curve' ? [0, 1] : [3, 4, 5, 6]).includes(args[1]) &&
    modes.includes(args[2]) &&
    [args[3], args[4]].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) &&
    Math.abs(Math.hypot(...args[4]) - 1) < 1e-8
  )
}
export function transformNurbsHistory(model, id, xf) {
  const state = model.historyState
  if (!state) return
  for (const record of state.entries) {
    if (record.cmd !== 'Symmetry' || record.inputs[0] !== id) continue
    const m = Array.from({ length: 16 }, (_, i) => xf['m' + (i >> 2) + (i % 4)])
    transformHistoryPlane(record, m)
    state.symmetryMoved = true
  }
}
export function regenerateNurbsSymmetry(model, record) {
  const args = record.args
  return model.withObject(record.inputs[0], (g, attr, keep) => {
    const { source, child } = pair(model, g, ...args, keep)
    // Replay in Rhino updates the constrained input as well as its dependent.
    // Only replay reverses the parameter direction of a curve picked at its end.
    if (args[0] === 'curve' && args[1] === 1) child.reverse()
    replace(model, record.inputs[0], attachNativeFrame(model, source, keep), attr)
    return model.withObject(record.output, (_, target) => replace(model, record.output, child, target))
  })
}
export function executeNurbsSymmetry(model, cmd, ids, [hit, a, b], axes, opts) {
  model.editable([hit.id])
  const cross = V.cross(V.sub(b, a), axes.n),
    length = Math.hypot(...cross)
  if (!(length > 1e-12)) throw Error('Calen dos punts diferents del pla de construcció.')
  const normal = V.mul(cross, 1 / length),
    mode = opts.continuity || 'smooth'
  return model.withObject(hit.id, (g, attr, keep) => {
    const kind = g instanceof model.r.Curve ? 'curve' : 'surface'
    if (cmd === 'SymmetryCrv' && kind !== 'curve')
      throw Error('Aquesta ordre requereix una corba oberta.')
    const side =
      kind === 'curve' ? curveSide(g, hit.p) : nearestSide(surfaceOf(model, g, keep), hit.p, keep)
    const args = [kind, side, mode, [...a], normal],
      { source, child } = pair(model, g, ...args, keep)
    replace(model, hit.id, model.recordHistory ? attachNativeFrame(model, source, keep) : source, attr)
    const target = model.checkId(model.objects.add(child, attr))
    if (target === hit.id) throw Error('No s’ha pogut crear la segona meitat.')
    if (model.recordHistory) recordSurfaces(model, 'Symmetry', [hit.id], args, axes, [target])
    return { ids: [target] }
  })
}
