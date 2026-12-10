import { V } from './math.js'
import { asBoundary } from './cad-intersections.js'
import { closestCurveLocation } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
const H = { type: 'hit', label: 'Clica l’objecte de referència' },
  P = (label) => ({ type: 'point', label, optional: true }),
  name = { type: 'text', label: 'Nom del pla de construcció' },
  cfg = (label, ...spec) => [label, 'Plans de construcció', spec]
export const objectPlaneCommands = {
  CPlaneCurve: cfg('Pla perpendicular a una corba', H, P('Punt sobre la corba o Retorn')),
  CPlaneObject: cfg('Pla intrínsec de l’objecte', { ...H, facePick: true }),
  CPlaneSurface: cfg(
    'Pla tangent a una superfície',
    { ...H, facePick: true },
    P('Origen sobre la superfície o Retorn'),
    P('Punt sobre l’eix X o Retorn'),
  ),
  NamedCPlaneSave: cfg('Desa el pla de construcció amb nom', name),
  NamedCPlaneRestore: cfg('Recupera un pla de construcció desat', name),
}
export const objectPlaneVariants = {
  'cplane curve': 'CPlaneCurve',
  'cplane object': 'CPlaneObject',
  'cplane surface': 'CPlaneSurface',
  'namedcplane save pause enter': 'NamedCPlaneSave',
  'namedcplane restore pause enter': 'NamedCPlaneRestore',
}
const frame = (origin, N, X) => {
  const n = V.unit(N)
  let x = V.sub(X, V.mul(n, V.dot(X, n)))
  if (Math.hypot(...x) < 1e-9) {
    const guide = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]
    x = V.sub(guide, V.mul(n, V.dot(guide, n)))
  }
  x = V.unit(x)
  return { origin, x, y: V.cross(n, x), n }
}
const units = (p) => [p.X, p.Y, p.Z]
const storedFrame = p => ({origin:units(p.Origin),x:units(p.XAxis),y:units(p.YAxis),n:units(p.ZAxis)})
export function namedConstructionFrames(model) {
  const kernel=model.subdKernel
  if (!kernel) throw Error('Cal el nucli 3DM per llegir els plans desats.')
  const doc=kernel.File3dm.fromByteArray(model.bytes())
  if (!doc) throw Error('No s’ha pogut llegir el document 3DM.')
  const table=doc.allNamedConstructionPlanes
  try {
    return Array.from({length:table.count},(_,i)=>{
      const record=table.get(i)
      try { return {name:record.name,...storedFrame(record.plane)} }
      finally { record.delete() }
    })
  } finally { doc.delete.call(table);doc.delete() }
}

function named(m, cmd, label, current) {
  const name = String(label || '').trim()
  if (!name || name.length > 128) throw Error('Indica un nom d’entre 1 i 128 caràcters.')
  const k = m.subdKernel
  if (!k) throw Error('Cal el nucli 3DM per a la taula de plans desats.')
  const transfer = () => {
    const d = k.File3dm.fromByteArray(m.bytes()),
      list = d.allNamedConstructionPlanes
    try {
      let at = -1
      for (let i = 0; i < list.count; i++) {
        const c = list.get(i)
        try {
          if (c.name.toLocaleLowerCase() === name.toLocaleLowerCase()) at = i
        } finally {
          c.delete()
        }
      }
      if (cmd === 'NamedCPlaneRestore') {
        if (at < 0) throw Error('No hi ha cap pla desat amb aquest nom.')
        const obj = list.get(at)
        try {
          return storedFrame(obj.plane)
        } finally {
          obj.delete()
        }
      }
      const obj = new k.ConstructionPlane()
      try {
        const { x, y, origin } = current
        obj.name = name
        obj.plane = new k.Plane(
          new k.Point3d(...(origin || [0, 0, 0])),
          new k.Vector3d(...x),
          new k.Vector3d(...y),
        )
        if (at >= 0) list.delete(at)
        list.add(obj)
        const opt = new k.File3dmWriteOptions()
        try {
          opt.version = 8
          opt.saveUserData = true
          const next = m.r.File3dm.fromByteArray(d.toByteArray(opt))
          if (!next) throw Error('No s’ha pogut desar la taula 3DM de plans.')
          m.swap(next)
        } finally {
          opt.delete()
        }
      } finally {
        obj.delete()
      }
    } finally {
      d.delete.call(list)
      d.delete()
    }
  }
  return cmd === 'NamedCPlaneSave' ? m.change(transfer) : transfer()
}
// The feature runs on Traça's geometry and retains the user's manual plane as fallback.
export function planeFromAutoSelection(model, id, basis, contact) {
  return model.withObject(id, (g, _a, keep) => {
    const { r } = model
    if (g instanceof r.Curve) {
      if (!g.isPlanar()) return null
      const [a, b] = g.domain, p = g.pointAt(a)
      const points = g instanceof r.PolylineCurve
        ? Array.from({length: g.pointCount}, (_, i) => g.point(i))
        : Array.from({length: 32}, (_, k) => g.pointAt(a + (b-a)*(k+1)/32))
      const differences = points.map(q => V.sub(q, p))
      differences.sort((u, v) => Math.hypot(...v) - Math.hypot(...u))
      if (Math.hypot(...differences[0]) < 1e-10) return null
      const tangent = V.unit(differences[0])
      const normals = differences.map(d => V.cross(tangent, d))
      normals.sort((u, v) => Math.hypot(...v) - Math.hypot(...u))
      let normal = normals[0]
      if (Math.hypot(...normal) < 1e-10) {
        const guide = Math.abs(V.dot(tangent, basis.n)) < 0.95 ? basis.n : basis.y
        normal = V.sub(guide, V.mul(tangent, V.dot(tangent, guide)))
      }
      const n = V.unit(V.dot(normal, basis.n) < 0 ? V.mul(normal, -1) : normal)
      const tolerance = Math.max(1e-10, Math.hypot(...differences[0]) * 1e-9)
      if (differences.some(d => Math.abs(V.dot(n, d)) > tolerance)) return null
      const origin = basis.origin || [0,0,0]
      return frame(V.add(origin, V.mul(n, V.dot(V.sub(p, origin), n))), n, basis.x)
    }
    const b = asBoundary(model, g, keep)
    if (!b) return null
    const faces = keep(b.faces())
    const clicked = contact?.id === id && Number.isInteger(contact.face)
    if (!clicked && faces.count !== 1) return null
    const index = clicked ? contact.face : 0
    if (index < 0 || index >= faces.count) return null
    const face = keep(faces.get(index))
    if (face.isClosed(0) || face.isClosed(1)) return null
    const u = face.domain(0), v = face.domain(1)
    const uv = clicked ? nearestSurface(face, contact.point) : {u:(u[0]+u[1])/2,v:(v[0]+v[1])/2}
    const p = face.pointAt(uv.u, uv.v), raw = face.normalAt(uv.u, uv.v)
    if (!p?.every(Number.isFinite) || !raw?.every(Number.isFinite) || Math.hypot(...raw) < 1e-10) return null
    const n = V.unit(face.orientationIsReversed ? V.mul(raw, -1) : raw)
    return frame(p, n, basis.x)
  })
}
export function planeFromObject(m, cmd, args, cur) {
  if (cmd.startsWith('Named')) return named(m, cmd, args[0], cur)
  const [hit, o, guide] = args
  return m.withObject(hit.id, (g, a, t) => {
    const r = m.r
    if (g instanceof r.Curve) {
      if (cmd === 'CPlaneSurface') throw Error('Selecciona una superfície.')
      if (cmd === 'CPlaneCurve') {
        const [near, u] = closestCurveLocation(g, o || hit.p)
        return frame(near.p, g.tangentAt(u), cur.x)
      }
      const arc = t(g.tryGetArc()),
        circle = arc || t(g.tryGetCircle())
      if (circle) {
        const x = V.unit(V.sub(g.pointAtStart, circle.center)),
          y = g.tangentAt(g.domain[0])
        return frame(circle.center, V.cross(x, y), x)
      }
      const sample = g.pointAt((g.domain[0] + g.domain[1]) / 2),
        tangent = g.tangentAt(g.domain[0])
      let n = V.cross(tangent, V.sub(sample, g.pointAtStart))
      if (Math.hypot(...n) < 1e-9) n = V.cross(tangent, cur.y)
      return frame(g.pointAtStart, n, tangent)
    }
    if (cmd === 'CPlaneCurve') throw Error('Selecciona una corba.')
    if (g instanceof r.Mesh) {
      if (cmd !== 'CPlaneObject' || !Number.isInteger(hit.face)) throw Error('Clica una cara de malla.')
      const fs = t(g.faces()),
        vs = t(g.vertices()),
        row = fs.get(hit.face)
      if (row[2] === row[3]) row.pop()
      const pts = row.map((i) => vs.get(i)),
        center = V.mul(pts.reduce(V.add, [0, 0, 0]), 1 / pts.length),
        n = V.unit(V.cross(V.sub(pts[1], pts[0]), V.sub(pts[2], pts[0])))
      return frame(center, n, [1, 0, 0])
    }
    const b = asBoundary(m, g, t)
    if (!b) throw Error('Selecciona una cara de superfície.')
    const fs = t(b.faces())
    if (fs.count > 1 && !Number.isInteger(hit.face)) throw Error('Clica una cara de la polisuperfície.')
    const f = t(fs.get(hit.face ?? 0)),
      U = f.domain(0),
      W = f.domain(1),
      uv =
        cmd === 'CPlaneObject'
          ? { u: (U[0] + U[1]) / 2, v: (W[0] + W[1]) / 2 }
          : nearestSurface(f, o || hit.p),
      origin = f.pointAt(uv.u, uv.v),
      epsilon = (U[1] - U[0]) * 1e-5,
      x = guide
        ? V.sub(guide, origin)
        : V.sub(
            f.pointAt(Math.min(U[1], uv.u + epsilon), uv.v),
            f.pointAt(Math.max(U[0], uv.u - epsilon), uv.v),
          ),
      normal = f.normalAt(uv.u, uv.v)
    return frame(origin, f.orientationIsReversed ? V.mul(normal, -1) : normal, x)
  })
}
