import { V } from './math.js'
import { owned } from './model.js'

export const guideKinds = {
  SurfaceGemGuide: { label: 'Guia de gemma', diameter: 1, spacing: 0.1 },
  SurfaceProngGuide: { label: 'Guia de grapa', diameter: 0.5, spacing: 0 },
}
export function tangentAxes(normal) {
  const n = V.unit(normal),
    axis = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0],
    x = V.unit(V.cross(axis, n))
  if (!n.every(Number.isFinite) || Math.hypot(...n) < 0.9) throw Error('La superfície no té una normal vàlida.')
  return { x, y: V.cross(n, x), n }
}
const clip = (x) => Math.min(1, Math.max(0, x))
function projectToSurface(s, aim, tol) {
  const [ua, ub] = s.domain(0),
    [va, vb] = s.domain(1)
  const at = (u, v) => s.pointAt(ua + (ub - ua) * u, va + (vb - va) * v)
  let u = 0.5,
    v = 0.5,
    best = Infinity
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      const d = V.dist(at(i / 12, j / 12), aim)
      if (d < best) {
        u = i / 12
        v = j / 12
        best = d
      }
    }
  if (!Number.isFinite(best)) throw Error('No s’ha trobat un punt vàlid a la superfície.')
  const h = 1e-5
  for (let pass = 0; pass < 32; pass++) {
    const p = at(u, v),
      r = V.sub(aim, p),
      lo = clip(u - h),
      hi = clip(u + h),
      bot = clip(v - h),
      top = clip(v + h)
    const a = V.mul(V.sub(at(hi, v), at(lo, v)), 1 / (hi - lo)),
      b = V.mul(V.sub(at(u, top), at(u, bot)), 1 / (top - bot))
    const aa = V.dot(a, a),
      ab = V.dot(a, b),
      bb = V.dot(b, b),
      det = aa * bb - ab * ab
    if (!(det > 1e-15 * aa * bb)) {
      if (V.dist(p, aim) <= tol) break
      throw Error('La superfície és singular en aquest punt.')
    }
    const ar = V.dot(a, r),
      br = V.dot(b, r),
      du = (bb * ar - ab * br) / det,
      dv = (aa * br - ab * ar) / det
    const un = clip(u + du),
      vn = clip(v + dv)
    if (Math.abs(un - u) + Math.abs(vn - v) < 1e-11) {
      u = un
      v = vn
      break
    }
    let improved = false
    for (let k = 0; k < 9; k++) {
      const weight = 2 ** -k,
        nextU = u + (un - u) * weight,
        nextV = v + (vn - v) * weight,
        d = V.dist(at(nextU, nextV), aim)
      if (d < best) {
        u = nextU
        v = nextV
        best = d
        improved = true
        break
      }
    }
    if (!improved) break
  }
  const point = at(u, v),
    normal = s.normalAt(ua + (ub - ua) * u, va + (vb - va) * v)
  if (!point.every(Number.isFinite) || !normal.every(Number.isFinite) || Math.hypot(...normal) < 1e-10)
    throw Error('Normal o punt de la superfície invàlids.')
  const d = V.sub(aim, point),
    n = V.unit(normal),
    tangentError = V.dist(d, V.mul(n, V.dot(d, n)))
  if (tangentError > Math.max(tol, 1e-7 * Math.max(1, Math.hypot(...point))))
    throw Error('La projecció a la superfície no ha convergit.')
  return { point, normal: n }
}
export function guideContact(model, hit) {
  if (!hit?.id || !Array.isArray(hit.point) || !hit.point.every(Number.isFinite))
    throw Error('Indica un punt sobre una superfície.')
  return model.withObject(hit.id, (g, a, t) => {
    let s = g
    if (g instanceof model.r.Mesh) return { point: [...hit.point], normal: tangentAxes(hit.normal).n }
    if (g instanceof model.r.Extrusion) s = t(g.toBrep(true))
    if (s instanceof model.r.Brep) {
      const faces = t(s.faces())
      const index = hit.faceIndex ?? (faces.count === 1 ? 0 : -1)
      if (index < 0 || index >= faces.count) throw Error('Selecciona una cara visible per orientar la guia.')
      s = t(faces.get(index))
    }
    if (!(s instanceof model.r.Surface)) throw Error('Cal una superfície, una cara o una malla.')
    const result = projectToSurface(s, hit.point, model.settings.modelAbsoluteTolerance || 1e-5)
    if (hit.normal && V.dot(result.normal, hit.normal) < 0) result.normal = V.mul(result.normal, -1)
    return result
  })
}
export function guideCircle(model, id) {
  return model.withObject(id, (g, a, t) => {
    if (!(g instanceof model.r.Curve)) return null
    const c = t(g.tryGetCircle())
    return c ? { id, center: [...c.center], radius: c.radius, normal: [...c.plane.zAxis] } : null
  })
}
function assignGroup(model, id, label) {
  const table = model.doc.groups()
  try {
    owned((t) => {
      let grp = t(table.findName(label))
      if (!grp) {
        const newGroup = t(new model.r.Group())
        newGroup.name = label
        table.add(newGroup)
        grp = t(table.findName(label))
      }
      if (!grp) throw Error('No s’ha pogut crear el grup de guies.')
      model.withObject(id, (_, attr) => attr.addToGroup(grp.index))
    })
  } finally {
    model.doc.delete.call(table)
  }
}
// The 2020 commands store one analytic circle per placement. The larger spacing circle is only displayed.
export function placeSurfaceGuide(
  model,
  cmd,
  hit,
  { diameter = guideKinds[cmd]?.diameter, moveId = null, groupName = null } = {},
) {
  if (!Object.hasOwn(guideKinds, cmd) || !Number.isFinite(diameter) || diameter <= 0)
    throw Error('Cal un diàmetre positiu.')
  const { point, normal } = guideContact(model, hit),
    axes = tangentAxes(normal),
    spec = guideKinds[cmd]
  if (moveId) model.editable([moveId])
  return model.change(() => {
    if (moveId) {
      const old = guideCircle(model, moveId)
      if (!old) throw Error('Selecciona un cercle que es pugui moure.')
      return model.withObject(moveId, (_, attr, t) => {
        const c = t(new model.r.Circle(point, old.radius))
        c.plane = { origin: point, xAxis: axes.x, yAxis: axes.y, zAxis: axes.n }
        model.objects.delete(moveId)
        const id = model.checkId(model.objects.addCircle(c, attr))
        if (id !== moveId) throw Error('No s’ha pogut conservar la identitat de la guia.')
        if (groupName) assignGroup(model, id, groupName)
        return id
      })
    }
    const id = model.make('Circle', [point, diameter / 2], axes)
    model.withObject(id, (_, a) => {
      a.name = spec.label
      a.setUserString('traca.jewelry.guide', cmd)
    })
    if (groupName) assignGroup(model, id, groupName)
    return id
  })
}
export function deleteSurfaceGuide(model, id) {
  model.editable([id])
  if (!guideCircle(model, id)) throw Error('Selecciona un cercle que es pugui esborrar.')
  model.change(() => model.remove([id]))
}
