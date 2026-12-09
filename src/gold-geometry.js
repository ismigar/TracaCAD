import { owned } from './model.js'

export function flipObjects(m, ids) {
  m.editable(ids)
  return ids.map((id) =>
    m.withObject(id, (g, attr, own) => {
      const r = m.r
      let result = own(g.duplicate())
      if (result instanceof r.Curve) {
        if (!result.reverse()) throw Error('No s’ha pogut invertir la corba.')
      } else if (result instanceof r.Mesh) {
        const faces = own(result.faces())
        for (let i = 0; i < faces.count; i++) {
          const [a, b, c, d] = faces.get(i)
          const ok = c === d ? faces.setTriFace(i, a, c, b) : faces.setQuadFace(i, a, d, c, b)
          if (!ok) throw Error('No s’ha pogut invertir la cara de la malla.')
        }
        const normals = own(result.normals())
        if (normals.count) normals.flip()
      } else {
        if (g instanceof r.Extrusion) result = own(g.toBrep(true))
        else if (g instanceof r.Surface) result = own(r.Brep.createFromSurface(g))
        if (!(result instanceof r.Brep)) throw Error('Selecciona corbes, superfícies o malles.')
        if (result.isSolid) throw Error('Una polisuperfície tancada conserva l’orientació exterior.')
        result.flip()
      }
      if (!result.isValid) throw Error('L’objecte invertit no és vàlid.')
      m.objects.delete(id)
      if (m.checkId(m.objects.add(result, attr)) !== id)
        throw Error('No s’ha preservat la identitat de l’objecte.')
      return id
    }),
  )
}

export function exportRhino5(m, ids) {
  if (!ids.length) throw Error('Selecciona els objectes que vols exportar.')
  const include = new Set(ids),
    r = m.r
  return owned((own) => {
    const copy = own(r.File3dm.fromByteArray(m.bytes())),
      objects = copy.objects()
    own({ delete: () => copy.delete.call(objects) })
    const removals = []
    for (let i = 0; i < objects.count; i++) {
      const object = own(objects.get(i)),
        attr = own(object.attributes())
      if (!include.has(attr.id) && !attr.isInstanceDefinitionObject) removals.push(attr.id)
      else if (r.SubD && own(object.geometry()) instanceof r.SubD)
        throw Error('La versió 5 del format 3DM requereix convertir abans les SubD.')
    }
    for (const id of removals) objects.delete(id)
    const opts = own(new r.File3dmWriteOptions())
    opts.version = 5
    const bytes = copy.toByteArrayOptions(opts)
    if (
      !bytes?.length ||
      !/^3D Geometry File Format\s+50/.test(new TextDecoder().decode(bytes.slice(0, 32)))
    )
      throw Error('El nucli no ha pogut escriure la versió 5 del 3DM.')
    return bytes
  })
}

import { nativePlane } from './model.js'
import { V } from './math.js'
import { executeExtraEdit } from './cad-transform.js'
import { nearestSurface } from './cad-curve-edit.js'
import { guideContact } from './jewelry-surface-guides.js'
import { geometryFor } from './display.js'

export function mirrorQuadrants(model, ids, axes) {
  const o = axes.origin ?? [0, 0, 0],
    x = V.add(o, axes.x),
    y = V.add(o, axes.y)
  const first = executeExtraEdit(model, 'MirrorCopy', ids, [o, x], axes)
  return [...first, ...executeExtraEdit(model, 'MirrorCopy', [...ids, ...first], [o, y], axes)]
}
export function orientOnGoldSurface(m, ids, hit, axes, copy) {
  m.editable(ids)
  const contact = guideContact(m, hit),
    n = contact.normal
  const tangent = m.withObject(hit.id, (g, attr, own) => {
    if (g instanceof m.r.Extrusion) g = own(g.toBrep(true))
    if (g instanceof m.r.Brep) {
      const faces = own(g.faces())
      if (!Number.isInteger(hit.faceIndex) && faces.count !== 1)
        throw Error('Selecciona una cara de la superfície.')
      g = own(faces.get(hit.faceIndex ?? 0))
    }
    if (!(g instanceof m.r.Surface)) throw Error('Selecciona una superfície com a destinació.')
    const { u, v } = nearestSurface(g, contact.point),
      d = g.domain(0),
      delta = (d[1] - d[0]) * 1e-5
    const direction = V.sub(
      g.pointAt(Math.min(d[1], u + delta), v),
      g.pointAt(Math.max(d[0], u - delta), v),
    )
    return V.unit(V.sub(direction, V.mul(n, V.dot(direction, n))))
  })
  if (!(Math.hypot(...tangent) > 0.99)) throw Error('La superfície té una singularitat en aquest punt.')
  return owned((own) => {
    const xf = own(
      m.r.Transform.planeToPlane(
        nativePlane(axes, axes.origin ?? [0, 0, 0]),
        nativePlane({ x: tangent, y: V.cross(n, tangent), n }, contact.point),
      ),
    )
    return ids.map((id) =>
      m.withObject(id, (g, a, t) => {
        const out = copy ? t(g.duplicate()) : g
        if (!out.transform(xf)) throw Error('No s’ha pogut orientar la geometria.')
        return copy ? m.checkId(m.objects.add(out, a)) : id
      }),
    )
  })
}

// Each render face is subdivided in its own parameter space so new vertices follow the surface.
export function meshGoldSurfaces(m, ids, maxEdge = 0.5) {
  m.editable(ids)
  if (!(maxEdge > 0)) throw Error('La longitud d’aresta ha de ser positiva.')
  return ids.map((id) =>
    m.withObject(id, (g, attr, own) => {
      if (g instanceof m.r.Extrusion) g = own(g.toBrep(true))
      const faces = g instanceof m.r.Brep ? own(g.faces()) : null
      if (!faces && !(g instanceof m.r.Surface))
        throw Error('Selecciona una superfície o polisuperfície.')
      const packets = geometryFor(m, id).meshes
      if (!packets.length) throw Error('La superfície no té triangulació disponible.')
      const out = own(new m.r.Mesh()),
        vertices = own(out.vertices()),
        outFaces = own(out.faces())
      for (const packet of packets) {
        const s = faces ? own(faces.get(packet.faceIndex ?? 0)) : g
        if (faces && !Number.isInteger(packet.faceIndex) && faces.count > 1)
          throw Error('La triangulació no identifica la cara.')
        let points = Array.from({ length: packet.position.length / 3 }, (_, i) =>
          Array.from(packet.position.slice(i * 3, i * 3 + 3)),
        )
        let tri = Array.from({ length: packet.index.length / 3 }, (_, i) =>
          Array.from(packet.index.slice(3 * i, 3 * i + 3)),
        )
        const uv = [],
          midway = new Map(),
          planar = s.isPlanar?.(1e-8)
        function mid(a, b) {
          const key = Math.min(a, b) + ',' + Math.max(a, b)
          if (midway.has(key)) return midway.get(key)
          const straight = V.mul(V.add(points[a], points[b]), 0.5)
          let pos = straight
          if (!planar) {
            const u = (uv[a] ??= nearestSurface(s, points[a])),
              v = (uv[b] ??= nearestSurface(s, points[b]))
            const coord = (dir, lo, hi) => {
              const d = s.domain(dir),
                period = d[1] - d[0]
              if (s.isClosed(dir) && Math.abs(hi - lo) > period / 2) {
                let t = ((hi + lo + period) / 2 - d[0]) % period
                return d[0] + t
              }
              return (lo + hi) / 2
            }
            const u0 = coord(0, u.u, v.u),
              v0 = coord(1, u.v, v.v)
            pos = s.pointAt(u0, v0)
            uv[points.length] = { u: u0, v: v0 }
          }
          const i = points.push(pos) - 1
          midway.set(key, i)
          return i
        }
        for (let round = 0; ; round++) {
          const marked = new Set()
          const edge = (a, b) => Math.min(a, b) + ',' + Math.max(a, b)
          for (const [a, b, c] of tri)
            for (const [i, j] of [
              [a, b],
              [b, c],
              [c, a],
            ])
              if (V.dist(points[i], points[j]) > maxEdge * (1 + 1e-7)) marked.add(edge(i, j))
          if (!marked.size) break
          if (round > 22 || tri.length + marked.size * 2 > 500000)
            throw Error('La malla supera el límit de 500.000 triangles per cara.')
          const next = []
          for (let row of tri) {
            let flags = row.map((a, i) => marked.has(edge(a, row[(i + 1) % 3]))),
              count = flags.filter(Boolean).length
            if (!count) {
              next.push(row)
              continue
            }
            while (!flags[0] || (count === 2 && !flags[1])) {
              flags.push(flags.shift())
              row = [row[1], row[2], row[0]]
            }
            const [a, b, c] = row,
              x = mid(a, b)
            if (count === 1) {
              next.push([a, x, c], [x, b, c])
              continue
            }
            const y = mid(b, c)
            next.push([x, b, y])
            if (count === 2) {
              next.push([a, x, c], [x, y, c])
              continue
            }
            const z = mid(c, a)
            next.push([a, x, z], [x, y, z], [z, y, c])
          }
          tri = next
        }
        const start = vertices.count
        for (const p of points) vertices.add(...p)
        for (const [a, b, c] of tri) outFaces.addTriFace(start + a, start + b, start + c)
      }
      own(out.normals()).computeNormals()
      if (!out.isValid) throw Error('La triangulació de la superfície és invàlida.')
      return m.checkId(m.objects.addMesh(out, attr))
    }),
  )
}
