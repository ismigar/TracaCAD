import {subdSymmetryCommands,prepareSubdSymmetry} from './cad-subd-symmetry.js'
import {readEditorArchive} from './cad-kernel-bridge.js'
import {nativeSubd20,prepareSubd20,subdOption20} from './cad-subd20.js'
import {native17,nativeVariants17,nativeOption17,prepare17,verifyCrease} from './cad-native17.js'
import { Model, owned } from './model.js'
import { V } from './math.js'
import { meshPrimitiveCommands, createMeshPrimitive } from './cad-mesh-primitives.js'
import { primitiveCommands, createPrimitive } from './cad-primitives.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'

const shapes = {
  Plane: 'Pla',
  Sphere: 'Esfera UV',
  Ellipsoid: 'El·lipsoide',
  Cylinder: 'Cilindre',
  TruncatedCone: 'Tronc de con',
  Torus: 'Tor',
}
export const nativeSubdCommands = {
  ...nativeSubd20,
  ...native17,
  SubDFace: ['Cara SubD', 'SubD', primitiveCommands.MeshFace[2]],
  ToSubD: [
    'Converteix a SubD',
    'SubD',
    [{ type: 'confirm', label: 'Opcions de conversió SubD o Retorn per convertir', optional: true }],
    1,
  ],
  ...Object.fromEntries(
    Object.entries(shapes).map(([shape, label]) => [
      'SubD' + shape,
      [label + ' SubD', 'SubD', meshPrimitiveCommands['Mesh' + shape][2]],
    ]),
  ),
}
export const nativeSubdVariants = { ...nativeVariants17, '3dface output=subd': 'SubDFace' }
const yesNo = ['yes', 'no']
export function nativeSubdOption(cmd, token) {
  if(Object.hasOwn(nativeSubd20,cmd))return subdOption20(cmd,token)
  if(Object.hasOwn(native17,cmd))return nativeOption17(cmd,token)
  if (!Object.hasOwn(nativeSubdCommands, cmd) || !token.includes('=')) return null
  const [, key, value] = /^_?([a-z]+)=_?([a-z0-9]+)$/i.exec(token.toLowerCase()) || []
  const rules =
    cmd === 'ToSubD'
      ? {
          usesurface: ['controlpoints'],
          usemesh: ['controlpoints'],
          meshcreases: yesNo,
          meshcorners: yesNo,
          subdcorners: yesNo,
          deleteinput: yesNo,
        }
      : cmd === 'SubDFace'
        ? { subdcorners: yesNo }
        : cmd === 'SubDPlane'
          ? { xcount: [1, 128], ycount: [1, 128], subdcorners: yesNo }
          : {
              aroundfaces: [3, 128],
              verticalfaces: [
                cmd === 'SubDTorus' ? 3 : cmd === 'SubDSphere' || cmd === 'SubDEllipsoid' ? 2 : 1,
                128,
              ],
              ...(cmd === 'SubDSphere' ? { style: ['uv'] } : {}),
              ...(['SubDCylinder', 'SubDTruncatedCone'].includes(cmd)
                ? { solid: yesNo, capfacestyle: ['tri', 'quad'] }
                : {}),
            }
  const rule = rules[key]
  if (!rule) throw Error('Opció SubD no admesa «' + token + '».')
  if (typeof rule[0] === 'number') {
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < rule[0] || n > rule[1])
      throw Error('Recompte de cares SubD fora de rang.')
    return { key, value: n }
  }
  if (!rule.includes(value)) throw Error('Valor SubD no admès per ' + key + '.')
  return { key, value }
}
function frameTransform(r, center, axes, keep, scales = [1, 1, 1]) {
  const xf = keep(r.Transform.identity()),
    vectors = [axes.x, axes.y, axes.n]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) xf['m' + i + j] = vectors[j][i] * scales[j]
    xf['m' + i + '3'] = center[i]
  }
  return xf
}
function canonicalCylinder(m, cmd, [center, radius, height, top], axes, opts, t) {
  if (
    !(radius > 0) ||
    !Number.isFinite(height) ||
    Math.abs(height) < 1e-8 ||
    (cmd === 'SubDTruncatedCone' && !(top > 0))
  )
    throw Error('Dimensions de cilindre SubD invàlides.')
  const k = m.subdKernel,
    count = opts.aroundfaces ?? 8,
    caps =
      opts.solid === 'no'
        ? 'None'
        : opts.capfacestyle === 'quad' && count % 2 === 0
          ? 'Quads'
          : 'Triangles'
  const source = t(
    k.SubD.createFromCylinder(
      new k.Cylinder(new k.Circle(radius), Math.abs(height)),
      count,
      opts.verticalfaces ?? 2,
      k.SubDEndCapStyle[caps],
      k.SubDEdgeTag.Crease,
      k.SubDComponentLocation.Surface,
    ),
  )
  if (!source?.isValid) throw Error('No s’ha pogut crear el cilindre SubD.')
  if (cmd === 'SubDTruncatedCone') {
    const vertices = t(source.vertices)
    for (const v of vertices) {
      try {
        const p = v.controlNetPoint,
          scale = 1 + ((top / radius - 1) * p.Z) / Math.abs(height)
        v.controlNetPoint = { X: p.X * scale, Y: p.Y * scale, Z: p.Z }
      } finally {
        v.delete()
      }
    }
  }
  const shape = toEditorKernel(m, source, t),
    frame = height < 0 ? { x: axes.x, y: V.mul(axes.y, -1), n: V.mul(axes.n, -1) } : axes
  if (!shape.transform(frameTransform(m.r, center, frame, t)) || !shape.isValid)
    throw Error('El cilindre SubD resultant és invàlid.')
  return shape
}
function vertexPoints(shape, visit, t) {
  const list = t(shape.vertices)
  for (const vertex of list) {
    try {
      const pt = vertex.surfacePoint()
      visit([pt.X, pt.Y, pt.Z])
    } finally {
      vertex.delete()
    }
  }
}
function surfaceMeshes(m, g, t) {
  const r = m.r
  if (g instanceof r.Mesh) return [g.encode()]
  const k = m.subdKernel,
    shape = toNewKernel(m, g, t)
  const meshFor = (s) => {
    const mesh = t(k.Mesh.createFromSurfaceControlNet(s))
    if (!mesh?.isValid) throw Error('La superfície no té una malla de control vàlida.')
    return toEditorKernel(m, mesh, t).encode()
  }
  if (shape instanceof k.Surface) return [meshFor(shape)]
  const brep = shape instanceof k.Extrusion ? t(shape.toBrep(true)) : shape
  if (!(brep instanceof k.Brep)) throw Error('Selecciona malles, extrusions o superfícies NURBS.')
  const faces = t(brep.faces)
  if (faces.count !== 1 && !(shape instanceof k.Extrusion))
    throw Error('Selecciona una superfície individual de la polisuperfície.')
  return Array.from({ length: faces.count }, (_, i) => meshFor(t(faces.get(i))))
}
function bridgeDefault(request) {
  const channel = globalThis.webkit?.messageHandlers?.geometryKernel
  if (!channel)
    throw Error('El nucli natiu de conversió a SubD requereix la versió de Traca CAD per al Mac.')
  return channel.postMessage(request)
}
export function prepareNativeSubD(m, cmd, ids, args, axes, opts = {}, projection) {
  if (!m.subdKernel) throw Error('El nucli SubD encara no està disponible.')
  if(Object.hasOwn(subdSymmetryCommands,cmd))return prepareSubdSymmetry(m,cmd,ids,args,axes,opts)
  if(Object.hasOwn(nativeSubd20,cmd))return prepareSubd20(m,cmd,ids,args,opts,projection||axes)
  if(Object.hasOwn(native17,cmd))return prepare17(m,cmd,ids,args,axes,opts)
  if (cmd === 'ToSubD') {
    m.editable(ids)
    const preset =
      opts.meshcorners === 'yes' || opts.subdcorners === 'yes' ? 3 : opts.meshcreases === 'no' ? 0 : 1
    if (preset === 3 && opts.meshcreases === 'no')
      throw Error('La combinació de cantonades amb crestes desactivades no està admesa.')
    return ids.flatMap((id) =>
      m.withObject(id, (g, a, t) =>
        surfaceMeshes(m, g, t).map((geometry) => ({ id, geometry, preset })),
      ),
    )
  }
  if (['SubDCylinder', 'SubDTruncatedCone'].includes(cmd))
    return owned((t) => [{ ready: canonicalCylinder(m, cmd, args, axes, opts, t).encode() }])
  const temp = new Model(m.r)
  try {
    const shape = cmd.slice(4),
      cage = 'Mesh' + shape
    let id, alignment
    if (cmd === 'SubDFace') id = createPrimitive(temp, 'MeshFace', args, axes)
    else if (cmd === 'SubDPlane')
      [id] = createMeshPrimitive(temp, cage, args, axes, {
        xcount: opts.xcount ?? 2,
        ycount: opts.ycount ?? 2,
      })
    else {
      const n = opts.aroundfaces ?? 8,
        v = opts.verticalfaces ?? (shape === 'Torus' ? 8 : 4),
        world = { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
        o = [0, 0, 0]
      let unit
      if (shape === 'Torus') {
        const [at, R, r] = args
        if (!(r > 0 && R > r)) throw Error('Cal un radi del tub positiu i inferior al de la corona.')
        // The uniform periodic cubic limit at a control knot averages neighbours with weights 1:4:1.
        const ku = (2 + Math.cos((2 * Math.PI) / n)) / 3,
          kv = (2 + Math.cos((2 * Math.PI) / v)) / 3
        unit = [o, R / ku, r / (ku * kv)]
        alignment = { center: at, axes, scales: [1, 1, ku] }
      } else {
        unit = shape === 'Ellipsoid' ? [o, [1, 0, 0], [0, 1, 0], 1] : [o, 1]
        if (shape === 'Sphere') {
          if (!(args[1] > 0)) throw Error('El radi ha de ser positiu.')
          alignment = { center: args[0], axes, extents: [args[1], args[1], args[1]] }
        } else {
          const ray = V.sub(args[1], args[0]),
            flat = V.sub(ray, V.mul(axes.n, V.dot(ray, axes.n))),
            x = V.unit(flat),
            y = V.cross(axes.n, x),
            extents = [
              Math.hypot(...flat),
              Math.abs(V.dot(V.sub(args[2], args[0]), y)),
              Math.abs(args[3]),
            ]
          if (extents.some((n) => !(n > 1e-8)))
            throw Error('Els tres semieixos han de tenir longitud positiva.')
          alignment = { center: args[0], axes: { x, y, n: axes.n }, extents }
        }
      }
      ;[id] = createMeshPrimitive(temp, cage, unit, world, { aroundfaces: n, verticalfaces: v })
    }
    return temp.withObject(id, (g) => [
      {
        geometry: g.encode(),
        alignment,
        preset: (shape === 'Plane' || cmd === 'SubDFace') && opts.subdcorners !== 'no' ? 2 : 0,
      },
    ])
  } finally {
    temp.dispose()
  }
}
export async function convertNativeSubD(plan, bridge = bridgeDefault) {
  const out = []
  for (const row of plan) {
    if(row.archive){out.push(row);continue}
    const encoded =
      row.ready ?? (row.request ? await bridge(row.request) : row.mesh ? row.geometry : await bridge({operation:'mesh-to-subd',geometry:row.geometry,preset:row.preset}))
    if(row.finishArchive){out.push({id:row.id,replace:row.replace,archive:row.finishArchive(encoded)});continue}
    out.push({ id: row.id, encoded:row.finishEncoded?row.finishEncoded(encoded):encoded, alignment: row.alignment, replace:row.replace, mesh:row.mesh, expectEdge:row.expectEdge })
  }
  return out
}
export function commitNativeSubD(m, cmd, rows, opts) {
  const output = []
  if(cmd==='RemoveSymmetry'||cmd==='Reflect'&&opts.removeexistingreflectsymmetry)for(const row of rows)m.removedReflections?.add(row.id)
  for (const row of rows)
    owned((t) => {
      const g = row.archive ? readEditorArchive(m,row.archive,t) : t(m.r.CommonObject.decode(row.encoded))
      if (!(row.mesh ? g instanceof m.r.Mesh : g instanceof m.r.SubD) || !g.isValid || (!row.mesh && !g.faceCount))
        throw Error('El nucli no ha retornat una subdivisió vàlida.')
      verifyCrease(m,g,row.expectEdge,t)
      const a = row.alignment
      if (a) {
        let scales = a.scales
        if (a.extents) {
          const max = [0, 0, 0]
          vertexPoints(
            toNewKernel(m, g, t),
            (p) => p.forEach((v, j) => (max[j] = Math.max(max[j], Math.abs(v)))),
            t,
          )
          if (max.some((n) => !(n > 0)))
            throw Error('No s’han pogut determinar els semieixos de la subdivisió.')
          scales = a.extents.map((n, i) => n / max[i])
        }
        if (!g.transform(frameTransform(m.r, a.center, a.axes, t, scales)) || !g.isValid)
          throw Error('Transformació SubD invàlida.')
      }
      const add = (attr) => output.push(m.checkId(m.objects.add(g, attr)))
      if (row.id) m.withObject(row.id, (_, attr) => {if(row.replace)m.objects.delete(row.id);add(attr);if(row.replace && output.at(-1)!==row.id)throw Error('No s’ha preservat la identitat del SubD.')})
      else add(t(m.attr(nativeSubdCommands[cmd][0])))
    })
  if (opts.deleteinput === 'yes') m.remove([...new Set(rows.filter(r=>!r.replace).map((r) => r.id).filter(Boolean))])
  return output
}
