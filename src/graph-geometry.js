import { owned, nativePlane } from './model.js'
import { planes, V } from './math.js'
import { materializeMeshSpray } from './graph-mesh-spray.js'
import { gh2GeometryEncoding } from './gh2-geometry.js'
import {createPrimitive} from './cad-primitives.js'
import { bakeMesh } from './gh2-mesh-data.js'

export function addGraphGeometry(m, g, source = m) {
  if (g?.kind === 'textTag')
    return owned((t) => {
      const a = t(m.attr('Etiqueta · ' + g.text))
      a.setUserString(
        'tracacad.text-tag.v1',
        JSON.stringify({
          x: g.plane.x,
          y: g.plane.y,
          height: g.height,
          color: g.color,
          justification: g.justification,
          verticalAlign: g.verticalAlign, font:g.font, bold:g.bold, italic:g.italic,
        }),
      )
      return m.checkId(m.objects.addTextDot(g.text, g.plane.origin, a))
    })
  if (g?.kind === 'point') return m.make('Point', [g.p])
  if (g?.kind !== 'shape') throw Error('La sortida no és geometria editable.')
  const r = m.r,
    a = g.args,
    plane = g.plane || planes.Top
  if (g.op === 'Native')
    return owned((t) => {
      const geom = t(r.CommonObject.decode(gh2GeometryEncoding(g)))
      if (!geom?.isValid || !(geom instanceof r.GeometryBase))
        throw Error('El nucli no pot llegir la geometria incrustada.')
      return m.checkId(m.objects.add(geom, t(m.attr('Geometria Grasshopper'))))
    })
  if (g.op === 'MeshSpray') return materializeMeshSpray(m, g, source, addGraphGeometry)
  if (g.op === 'Torus') return createPrimitive(m,'Torus',a,plane)
  if (g.op === 'PolygonMesh') return bakeMesh(m, a[0])
  if (g.op === 'NurbsCurve')
    return owned((t) => {
      const [pts, degree, periodic] = a,
        curve = t(r.NurbsCurve.create(periodic, degree, pts))
      return m.checkId(curve && m.objects.addCurve(curve, t(m.attr('Corba NURBS paramètrica'))))
    })
  if (g.op === 'Reference')
    return source.withObject(a[0], (geom, old, t) =>
      m.checkId(m.objects.add(geom, t(m.attr(old.name || 'Geometria referenciada')))),
    )
  if (g.op === 'Polyline' || g.op === 'Curve') return m.make(g.op, a[0], plane)
  if (['Circle', 'Line', 'Arc', 'Sphere', 'Cylinder'].includes(g.op)) return m.make(g.op, a, plane)
  if (g.op === 'DomainBox') {
    return owned((t) => {
      const min = a.map((xs) => Math.min(...xs)),
        max = a.map((xs) => Math.max(...xs))
      const axes = [0, 1, 2].filter(i => max[i] - min[i] > 2.3283064365386963e-10)
      if (axes.length < 2) throw Error('Calen dues dimensions positives per crear una cara de caixa.')
      let b
      if (axes.length === 2) {
        // Grasshopper converts a flat box to one rectangular face in its plane.
        const flat = [0,1,2].find(i => !axes.includes(i))
        min[flat] = max[flat] = (min[flat] + max[flat]) / 2
        const [u, v] = axes
        const oppositeU = min.slice(), oppositeV = min.slice()
        oppositeU[u] = max[u]
        oppositeV[v] = max[v]
        const lower = t(new r.LineCurve(min, oppositeU)), upper = t(new r.LineCurve(oppositeV, max))
        b = t(r.Brep.createFromSurface(t(r.NurbsSurface.createRuledSurface(lower, upper))))
      } else {
        b = t(r.Brep.createFromBoundingBox(t(new r.BoundingBox(min, max))))
      }
      const xf = t(r.Transform.planeToPlane(r.Plane.worldXY(), nativePlane(plane, plane.origin)))
      if (!b?.isValid || !b.transform(xf)) throw Error('Pla de caixa invàlid.')
      return m.checkId(m.objects.addBrep(b, t(m.attr('Caixa paramètrica'))))
    })
  }
  if (g.op === 'GridMesh') {
    const [[x1, x2], [y1, y2], nu, nv] = a
    return owned((t) => {
      const mesh = t(new r.Mesh()),
        verts = t(mesh.vertices()),
        faces = t(mesh.faces())
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++)
          verts.add(
            ...V.add(
              plane.origin,
              V.add(
                V.mul(plane.x, x1 + ((x2 - x1) * i) / nu),
                V.mul(plane.y, y1 + ((y2 - y1) * j) / nv),
              ),
            ),
          )
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const k = j * (nu + 1) + i
          faces.addQuadFace(k, k + 1, k + nu + 2, k + nu + 1)
        }
      t(mesh.normals()).computeNormals()
      mesh.compact()
      return m.checkId(m.objects.addMesh(mesh, t(m.attr('Malla paramètrica'))))
    })
  }
  if (['Move', 'Rotate', 'Scale', 'Mirror', 'ProjectPlane'].includes(g.op)) {
    const id = addGraphGeometry(m, a[0], source)
    return owned((t) => {
      let xf
      if (g.op === 'Move') xf = t(r.Transform.translationVector(a[1]))
      else if (g.op === 'Scale') xf = t(r.Transform.scale(a[1], a[2]))
      else if (g.op === 'Mirror') xf = t(r.Transform.mirror(plane.origin, plane.n))
      else if (g.op === 'ProjectPlane') {
        xf = t(r.Transform.identity())
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) xf['m' + i + j] = (i === j ? 1 : 0) - plane.n[i] * plane.n[j]
          xf['m' + i + '3'] = plane.n[i] * V.dot(plane.n, plane.origin)
        }
      } else xf = t(r.Transform.rotation(a[2], plane.n, a[1]))
      m.withObject(id, (geom) => {
        if (!geom.transform(xf)) throw Error('Transformació invàlida.')
      })
      return id
    })
  }
  if (g.op === 'Extrude') {
    const id = addGraphGeometry(m, a[0], source)
    try {
      return m.withObject(id, (curve, _, t) => {
        if (m.types.get(curve.objectType.value) !== 'Curve' || Math.hypot(...a[1]) < 1e-9)
          throw Error('Cal una corba i un vector d’extrusió diferent de zero.')
        const end = t(curve.duplicate())
        if (!end.translate(a[1])) throw Error('Direcció invàlida.')
        const surface = t(r.NurbsSurface.createRuledSurface(curve, end))
        return m.checkId(surface && m.objects.addSurface(surface, t(m.attr('Extrusió paramètrica'))))
      })
    } finally {
      m.objects.delete(id)
    }
  }
  if (g.op === 'Loft') {
    const ids = []
    try {
      for (const c of a) ids.push(addGraphGeometry(m, c, source))
      return m.surface('Loft', ids, [], planes.Top)[0]
    } finally {
      for (const id of ids) m.objects.delete(id)
    }
  }
  throw Error('Geometria pendent · ' + g.op)
}
