import {subdivideMesh19} from './cad-mesh-subdivide19.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js'
import { V } from './math.js'
import { owned } from './model.js'
import boxes from './subd-boxes.json' with { type: 'json' }

const point = (label) => ({ type: 'point', label })
export const subdCommands = {
  SubDBox: [
    'Caixa SubD',
    'SubD',
    [
      point('Primer vèrtex · XCount, YCount, ZCount de 1 a 3'),
      point('Vèrtex oposat de la base'),
      { type: 'number', measure: 'height', label: 'Alçada o Retorn per usar l’amplada', optional: true },
    ],
  ],
  Subdivide: [
    'Subdivideix un SubD complet',
    'SubD',
    [
      {
        type: 'number',
        measure: 'count',
        label: 'Iteracions (1–4) · Retorn per fer-ne una',
        optional: true,
      },
    ],
    1,
  ],
  ExtractSubDControlNet: ['Extreu la malla de control SubD', 'SubD', [], 1],
  ExtractControlPolygon: ['Extreu el polígon de control', 'SubD', [], 1],
}
const decoded = new Map()
function boxGeometry(r, counts, first, opposite, height, axes, own) {
  if (!counts.every((v) => Number.isInteger(v) && v >= 1 && v <= 3))
    throw Error('Tria d’1 a 3 cares per a cada eix de la caixa SubD.')
  const step = V.sub(opposite, first),
    sizes = [V.dot(step, axes.x), V.dot(step, axes.y), height ?? Math.abs(V.dot(step, axes.x))]
  if (sizes.some((n) => !Number.isFinite(n) || Math.abs(n) < 1e-9))
    throw Error('Els tres costats de la caixa han de tenir longitud.')
  const order = [0, 1, 2].sort((i, j) => counts[i] - counts[j]),
    key = order.map((i) => counts[i]).join('')
  if (!decoded.has(key)) {
    const { archive3dm, opennurbs, deflate } = boxes[key],
      bytes = unzlibSync(Uint8Array.from(atob(deflate), (c) => c.charCodeAt(0)))
    decoded.set(key, {
      version: 10000,
      archive3dm,
      opennurbs,
      data: btoa(String.fromCharCode(...bytes)),
    })
  }
  const shape = own(r.CommonObject.decode(decoded.get(key)))
  if (!(shape instanceof r.SubD)) throw Error('No s’ha pogut carregar la topologia SubD.')
  const axes3 = [axes.x, axes.y, axes.n],
    basis = order.map((i) => V.mul(axes3[i], sizes[i]))
  let origin = first
  // For odd axis permutations reflect the symmetric input box to retain outward face orientation.
  if (V.dot(V.cross(basis[0], basis[1]), basis[2]) < 0) {
    origin = V.add(origin, basis[0])
    basis[0] = V.mul(basis[0], -1)
  }
  const xf = own(r.Transform.identity())
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) xf['m' + i + j] = basis[j][i]
    xf['m' + i + '3'] = origin[i]
  }
  if (!shape.transform(xf) || !shape.isSolid || !shape.isValid)
    throw Error('La caixa SubD resultant és invàlida.')
  return shape
}
function nonrational(pt) {
  const [x, y, z, w] = pt
  if (!Number.isFinite(w) || w === 0) throw Error('Punt de control amb pes invàlid.')
  return [x / w, y / w, z / w]
}
function curvePolygons(model, g, attr, own) {
  const r = model.r
  if (g instanceof r.PolyCurve) {
    const ids = []
    for (let i = 0; i < g.segmentCount; i++)
      ids.push(...curvePolygons(model, own(g.segmentCurve(i)), attr, own))
    return ids
  }
  const curve = own(g.toNurbsCurve()),
    controls = own(curve.points())
  const points = Array.from({ length: controls.count }, (_, i) => nonrational(controls.get(i)))
  return [model.checkId(model.objects.addPolyline(points, attr))]
}
function surfacePolygon(model, g, attr, own) {
  const surface = own(g.toNurbsSurface()),
    controls = own(surface.points()),
    mesh = own(new model.r.Mesh()),
    vertices = own(mesh.vertices()),
    faces = own(mesh.faces())
  const nu = controls.countU,
    nv = controls.countV
  if (nu * nv > 400000) throw Error('La malla de control supera els 400.000 vèrtexs.')
  for (let u = 0; u < nu; u++)
    for (let v = 0; v < nv; v++) vertices.add(...nonrational(controls.get(u, v)))
  for (let u = 0; u < nu - 1; u++)
    for (let v = 0; v < nv - 1; v++) {
      const i = u * nv + v
      faces.addQuadFace(i, i + nv, i + nv + 1, i + 1)
    }
  // Periodic seams and singularities can share control locations.
  vertices.combineIdentical(true, true)
  faces.cullDegenerateFaces()
  own(mesh.normals()).computeNormals()
  mesh.compact()
  if (!mesh.isValid) throw Error('La superfície no té una malla de control vàlida.')
  return model.checkId(model.objects.addMesh(mesh, attr))
}
function subdivideWithNewKernel(model, source, level, own) {
  const shape = toNewKernel(model, source, own)
  if (!shape?.isValid)
    throw Error('El nucli 3DM considera invàlid el SubD d’origen. Es conserva la geometria.')
  if (!shape.subdivide(level) || !shape.isValid)
    throw Error('El nucli 3DM no ha validat la subdivisió. Es conserva la geometria.')
  const geometry = toEditorKernel(model, shape, own)
  if (
    !(geometry instanceof model.r.SubD) ||
    geometry.faceCount !== own(shape.faces).count ||
    geometry.sharpEdgeCount !== shape.sharpEdgeCount()
  )
    throw Error('El nucli 3DM no ha validat la geometria transferida.')
  return geometry
}
export function executeSubD(model, cmd, ids, args, axes, counts = [2, 2, 2]) {
  const r = model.r
  if (cmd === 'SubDBox')
    return owned((t) => {
      const shape = boxGeometry(r, counts, args[0], args[1], args[2], axes, t)
      return [model.checkId(model.objects.add(shape, t(model.attr('Caixa SubD'))))]
    })
  model.editable(ids)
  const output = []
  for (const id of ids)
    model.withObject(id, (g, attr, t) => {
      if (cmd === 'Subdivide') {
        const level = args[0] ?? 1
        if (!Number.isSafeInteger(level) || level < 1 || level > 4)
          throw Error('Tria entre una i quatre iteracions.')
        if(g instanceof r.Mesh){
          const mesh=subdivideMesh19(model,g,level,t);model.objects.delete(id)
          const kept=model.checkId(model.objects.addMesh(mesh,attr));if(kept!==id)throw Error('No s’ha conservat la identitat de la malla.');output.push(kept);return
        }
        if(!(g instanceof r.SubD))throw Error('Selecciona malles o objectes SubD complets.')
        if (g.faceCount * 4 ** level > 400000) throw Error('La subdivisió supera les 400.000 cares.')
        const initialIsValid = g.isValid,
          original = model.subdKernel && t(g.duplicate())
        if (!initialIsValid || !g.subdivide(level) || !g.isValid) {
          if (!model.subdKernel) {
            if (!initialIsValid)
              throw Error('El nucli 3DM considera invàlid el SubD d’origen. Es conserva la geometria.')
            throw Error('El nucli 3DM no ha validat la subdivisió. Es conserva la geometria.')
          }
          const replacement = subdivideWithNewKernel(model, original, level, t)
          model.objects.delete(id)
          if (model.checkId(model.objects.add(replacement, attr)) !== id)
            throw Error('No s’ha pogut preservar la identitat del SubD.')
        }
        output.push(id)
        return
      }
      if (g instanceof r.SubD) {
        const mesh = t(r.Mesh.createFromSubDControlNet(g, false))
        if (!mesh?.isValid) throw Error('No s’ha pogut extreure la malla de control.')
        output.push(model.checkId(model.objects.addMesh(mesh, attr)))
        return
      }
      if (cmd === 'ExtractSubDControlNet') throw Error('Selecciona un objecte SubD.')
      if (g instanceof r.Curve) {
        output.push(...curvePolygons(model, g, attr, t))
        return
      }
      if (g instanceof r.Brep || g instanceof r.Extrusion) {
        const brep = g instanceof r.Brep ? g : t(g.toBrep(true)),
          faces = t(brep.faces())
        for (let i = 0; i < faces.count; i++)
          output.push(surfacePolygon(model, t(t(faces.get(i)).underlyingSurface()), attr, t))
        return
      }
      if (g instanceof r.Surface) {
        output.push(surfacePolygon(model, g, attr, t))
        return
      }
      throw Error('Tria corbes, superfícies o SubD per extreure el polígon de control.')
    })
  return output
}
