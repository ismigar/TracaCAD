import { editorArchive } from './cad-kernel-bridge.js'
import { V } from './math.js'
import { owned } from './model.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { curveAt, loftNurbs, sweepSurface, objectAt } from './cad-surface17.js'
import { segmentClosest } from './cad-spatial-query.js'
import { curveLengthMap } from './graph-curves.js'
const H = (label) => ({ type: 'hit', label }),
  P = (label) => ({ type: 'point', label }),
  N = (label, measure = 'height') => ({ type: 'number', label, measure }),
  O = (label) => ({ type: 'object', label }),
  S = { type: 'objects', label: 'Seccions ordenades · Retorn per crear el SubD' },
  f = (label, s = [], min = 0) => [label, 'SubD i malla', s, min]
export const native17 = {
  AddNgonsToMesh: f('Agrupa cares soldades planes en n-gons natius', [], 1),
  DeleteMeshNgons: f('Desagrupa els n-gons i conserva les cares de malla', [], 1),
  SetPerFaceColorByFacePack: f('Aplica els colors natius dels paquets de cares SubD', [], 1),
  Crease: f('Crea una cresta SubD dura', [H('Tria l’aresta SubD')]),
  RemoveCrease: f('Suavitza una cresta SubD', [H('Tria la cresta SubD')]),
  SubDCone: f('Con SubD', [P('Centre de la base'), N('Radi', 'radius'), N('Alçada')]),
  LoftSubD: f('Loft de subdivisió', [], 2),
  Sweep1SubD: f('Escombratge SubD sobre una guia', [O('Guia'), S]),
  Sweep2SubD: f('Escombratge SubD entre dues guies', [O('Primera guia'), O('Segona guia'), S]),
  RevolveSubD: f('Revolució de la corba en SubD', [P('Inici de l’eix'), P('Fi de l’eix')], 1),
  InsertEdgeRing: f('Insereix arestes al llarg d’un anell', [
    H('Tria una aresta transversal'),
    N('Fracció de la longitud (0–1)', 'factor'),
  ]),
  InsertEdgeLoop: f('Insereix una nova fila al costat del bucle', [
    H('Tria una aresta del bucle'),
    P('Punt al costat on inserir'),
    N('Fracció de la longitud (0–1)', 'factor'),
  ]),
  SpinSubDEdge: f('Gira una aresta entre cares SubD', [H('Tria l’aresta entre dues cares')]),
  SubDAppendFace: f('Afegeix una cara a un SubD', [
    O('SubD de destinació'),
    { type: 'polyline', minimum: 3, label: 'Tres o quatre punts de la nova cara' },
  ]),
  OffsetSubD: f('Desplaça la xarxa SubD al llarg de les normals', [N('Distància normal')], 1),
  ExtrudeSubD: f('Extrudeix una cara SubD', [H('Tria la cara que vols extrudir'), N('Distància')]),
  MergeFacesSubD: f('Fusiona cares adjacents de malla o SubD', [H('Punt sobre l’aresta comuna')]),
  Subdivide: f('Subdivideix una superfície SubD', [], 1),
}
export const nativeVariants17 = {
  'revolve pause pause pause output=subd': 'RevolveSubD',
  '3dface output=subd append': 'SubDAppendFace',
  'insertedge type=ring': 'InsertEdgeRing',
  'insertedge type=loop': 'InsertEdgeLoop',
  mergefaces: 'MergeFacesSubD',
}
export function nativeOption17(cmd, raw) {
  if (!Object.hasOwn(native17, cmd) || !raw.includes('=')) return null
  const [k, v] = raw
    .toLowerCase()
    .split('=')
    .map((s) => s.replace(/^_/, ''))
  if (
    ['SubDCone', 'RevolveSubD'].includes(cmd) &&
    ['aroundfaces', 'verticalfaces'].includes(k) &&
    Number.isInteger(+v) &&
    +v >= (k === 'aroundfaces' ? 3 : 1) &&
    +v <= 128
  )
    return { key: k, value: +v }
  if (
    ((cmd === 'SubDCone' && k === 'solid') || (cmd === 'OffsetSubD' && k === 'deleteinput')) &&
    ['yes', 'no'].includes(v)
  )
    return { key: k, value: v }
  if (cmd.startsWith('InsertEdge') && k === 'offsetmode' && v === 'proportional')
    return { key: k, value: v }
  throw Error('Opció de topologia SubD no admesa.')
}
const V3 = (p) => [p.X, p.Y, p.Z],
  key = (a, b) => (a < b ? a + '/' + b : b + '/' + a),
  ring = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)),
  lerp = (a, b, f) => V.add(a, V.mul(V.sub(b, a), f))
export function topologyOf(m, id, t) {
  const { g } = objectAt(m, id, t)
  let P = [],
    F = [],
    native = [],
    vertexIds = [],
    faceIds = [],
    hard = [],
    soft = false
  if (g instanceof m.r.SubD) {
    const s = toNewKernel(m, g, t),
      vs = t(s.vertices),
      verts = new Map()
    for (const v of vs) {
      verts.set(v.id, P.length)
      vertexIds.push(v.id)
      P.push(V3(v.controlNetPoint))
      v.delete()
    }
    const fs = t(s.faces)
    for (const f of fs) {
      const row = ring(f.vertexCount, (i) => {
        const v = f.vertexAt(i)
        try {
          return verts.get(v.id)
        } finally {
          v.delete()
        }
      })
      F.push(row)
      faceIds.push(f.id)
      f.delete()
    }
    const es = t(s.edges)
    for (const e of es) {
      const a = t(e.vertexFrom),
        b = t(e.vertexTo),
        ij = [verts.get(a.id), verts.get(b.id)]
      native.push([key(...ij), e.id, ij])
      if (e.isCrease && e.faceCount === 2) hard.push(ij)
      if (e.isSharp) soft = true
      e.delete()
    }
  } else if (g instanceof m.r.Mesh) {
    const v = t(g.vertices()),
      f = t(g.faces())
    P = ring(v.count, (i) => v.get(i))
    F = ring(f.count, (i) => {
      const a = f.get(i)
      return a[2] === a[3] ? a.slice(0, 3) : a
    })
  } else throw Error('Tria una malla o una superfície SubD.')
  if (F.length > 100000) throw Error('La xarxa supera 100.000 cares.')
  const edges = new Map()
  for (const [fi, row] of F.entries())
    for (let i = 0; i < row.length; i++) {
      const a = row[i],
        b = row[(i + 1) % row.length],
        k = key(a, b)
      if (!edges.has(k)) edges.set(k, { a, b, faces: [] })
      edges.get(k).faces.push(fi)
    }
  for (const [k, id, endpoints] of native) Object.assign(edges.get(k), {id,endpoints})
  return { P, F, edges, vertexIds, faceIds, hard, soft, isSubD: g instanceof m.r.SubD }
}
export function closestEdge(d, p) {
  let best = null,
    dist = Infinity
  for (const e of d.edges.values()) {
    const a = d.P[e.a],
      b = d.P[e.b],
      ab = V.sub(b, a),
      u = Math.max(0, Math.min(1, V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1))),
      s = V.dist(p, lerp(a, b, u))
    if (s < dist) {
      dist = s
      best = e
    }
  }
  return best
}
export function cageMesh(r, d, t) {
  const m = t(new r.Mesh()),
    v = t(m.vertices()),
    f = t(m.faces())
  for (const p of d.P) v.add(...p)
  for (const row of d.F) {
    if (row.length === 3) f.addTriFace(...row)
    else if (row.length === 4) f.addQuadFace(...row)
    else throw Error('La conversió a malla admet cares de tres o quatre costats.')
  }
  t(m.normals()).computeNormals()
  m.compact()
  if (!m.isValid) throw Error('La nova xarxa conté cares degenerades.')
  return m
}
export { archive as documentGeometryArchive }
function archive(m) {
  return documentBytesArchive(m.bytes())
}
export function documentBytesArchive(b) {
  const pieces = []
  for (let i = 0; i < b.length; i += 16384) pieces.push(String.fromCharCode(...b.subarray(i, i + 16384)))
  return { archive3dm: 80, opennurbs: 0, data: btoa(pieces.join('')) }
}
function quadRing(d, start, fraction) {
  if (fraction <= 0 || fraction >= 1) throw Error('La fracció ha de ser superior a zero i inferior a u.')
  const touched = new Map(),
    cuts = new Map(),
    mapped = new Set(),
    q = [[start.a, start.b]]
  while (q.length) {
    const [a, b] = q.pop(),
      ek = key(a, b),
      old = cuts.get(ek)
    if (old) {
      if (old.a !== a && fraction !== 0.5) throw Error('L’anell inverteix el sentit de l’aresta.')
      continue
    }
    const mid = d.P.push(lerp(d.P[a], d.P[b], fraction)) - 1
    cuts.set(ek, { a, b, mid })
    for (const fi of d.edges.get(ek).faces) {
      const f = d.F[fi]
      if (f.length !== 4) throw Error('L’anell arriba a una cara no quadrangular.')
      const ia = f.indexOf(a),
        step = f[(ia + 1) % 4] === b ? 1 : 3,
        opA = f[(ia + 3 * step) % 4],
        opB = f[(ia + 2 * step) % 4]
      if (!mapped.has(fi)) {
        q.push([opA, opB])
        mapped.add(fi)
        touched.set(fi, [a, b, opB, opA])
      }
    }
  }
  const rows = []
  for (const [fi, f] of d.F.entries()) {
    const uv = touched.get(fi)
    if (!uv) {
      rows.push(f)
      continue
    }
    const [a, b, c, e] = uv,
      M = cuts.get(key(a, b)).mid,
      N = cuts.get(key(e, c)).mid
    let parts = [
      [a, M, N, e],
      [M, b, c, N],
    ]
    if (f[(f.indexOf(a) + 1) % 4] !== b) parts = parts.map((v) => v.reverse())
    rows.push(...parts)
  }
  d.F = rows
  return d
}
function topologyEdit(m, cmd, args, t) {
  const h = args[0],
    id = typeof h === 'string' ? h : h.id,
    d = topologyOf(m, id, t),
    e = h.p && closestEdge(d, h.p)
  if ((d.hard.length || d.soft) && d.isSubD)
    throw Error(
      'L’edició de la connectivitat requereix una xarxa amb arestes interiors suaus; les crestes es conserven al document.',
    )
  if (cmd === 'SubDAppendFace') {
    const row = args[1].map((p) => {
      const i = d.P.findIndex((q) => V.dist(p, q) <= m.settings.modelAbsoluteTolerance)
      return i >= 0 ? i : d.P.push(p) - 1
    })
    if (
      new Set(row).size !== row.length ||
      row.length > 4 ||
      !row.some((a, i) => d.edges.has(key(a, row[(i + 1) % row.length])))
    )
      throw Error('La cara ha de compartir una aresta i tenir tres o quatre vèrtexs diferents.')
    d.F.push(row)
  } else if (cmd.startsWith('InsertEdge')) {
    let across = e
    if (cmd === 'InsertEdgeLoop') {
      const side = args[1],
        adj = e.faces
          .map((i) => d.F[i])
          .sort((a, b) => V.dist(center(d, a), side) - V.dist(center(d, b), side))[0]
      if (adj.length !== 4) throw Error('La cara al costat del bucle ha de ser quadrangular.')
      const j = adj.indexOf(e.a),
        c = adj[(j + 1) % 4] === e.b ? adj[(j + 3) % 4] : adj[(j + 1) % 4]
      across = { a: e.a, b: c }
    }
    quadRing(d, across, args.at(-1))
  } else if (cmd === 'ExtrudeSubD') {
    const fi = nearestFace(d, h.p),
      f = d.F[fi],
      n = norm(d, f),
      D = args[1],
      add = f.map((i) => d.P.push(V.add(d.P[i], V.mul(n, D))) - 1)
    if (Math.abs(D) < 1e-10) throw Error('Cal una distància no nul·la.')
    d.F[fi] = add
    f.forEach((a, i) => {
      const j = (i + 1) % f.length
      d.F.push([a, f[j], add[j], add[i]])
    })
  } else {
    if (e.faces.length !== 2) throw Error('Selecciona una aresta interior.')
    const rings = e.faces.map((i) => [...d.F[i]]),
      A = around(rings[0], e.a, e.b),
      B = around(rings[1], e.b, e.a)
    if (!A || !B) throw Error('Les cares no tenen orientació compatible.')
    const edgeBoundary = [...A.slice(0, -1), ...B.slice(0, -1)]
    let faces
    if (cmd === 'MergeFacesSubD') {
      if (edgeBoundary.length > 4) throw Error('La fusió està disponible per a dos triangles adjacents.')
      faces = [edgeBoundary]
    } else {
      const n = edgeBoundary.length
      if (n !== 4 && n !== 6) throw Error('Tria dues cares triangulars o dues quadrangulars.')
      const boundary = [...edgeBoundary.slice(1), edgeBoundary[0]],
        h = n / 2
      faces = [boundary.slice(0, h + 1), [...boundary.slice(h), boundary[0]]]
    }
    d.F = d.F.filter((f, i) => !e.faces.includes(i))
    d.F.push(...faces)
  }
  return { id, geometry: cageMesh(m.r, d, t).encode(), preset: 0, replace: true, mesh: !d.isSubD }
}
function around(row, a, b) {
  let i = row.indexOf(a)
  if (i < 0 || row[(i + 1) % row.length] !== b) return null
  return ring(row.length, (j) => row[(i + 1 + j) % row.length])
}
const center = (d, f) => V.mul(f.map((i) => d.P[i]).reduce(V.add, [0, 0, 0]), 1 / f.length),
  norm = (d, f) =>
    V.unit(f.map((i, j) => V.cross(d.P[i], d.P[f[(j + 1) % f.length]])).reduce(V.add, [0, 0, 0]))
function nearestFace(d, p) {
  return d.F.map((f, i) => [V.dist(center(d, f), p), i]).sort((a, b) => a[0] - b[0])[0][1]
}
export function prepare17(m, cmd, ids, args, axes, o = {}) {
  return owned((t) => {
    const r = m.r
    const groups={AddNgonsToMesh:'mesh-add-ngons',DeleteMeshNgons:'mesh-delete-ngons',SetPerFaceColorByFacePack:'subd-color-packs'}
    if(Object.hasOwn(groups,cmd)){
      m.editable(ids)
      const geometry=archive(m),mesh=cmd!=='SetPerFaceColorByFacePack'
      return ids.map(id=>m.withObject(id,g=>{
        if(!(g instanceof (mesh?m.r.Mesh:m.r.SubD)))throw Error(mesh?'Selecciona malles.':'Selecciona SubD amb paquets de cares.')
        return {id,mesh,replace:true,request:{operation:groups[cmd],geometry,objectId:id,tolerance:m.settings.modelAbsoluteTolerance}}
      }))
    }
    if (cmd === 'Crease' || cmd === 'RemoveCrease') {
      const h = args[0],
        g = objectAt(m, h.id, t).g
      if (!(g instanceof r.SubD)) throw Error('Selecciona una aresta interior SubD.')
      const d = topologyOf(m, h.id, t),
        edge = closestEdge(d, h.p)
      if (edge.faces.length !== 2) throw Error('Les vores externes són sempre crestes.')
      const isHard = d.hard.some((ab) => key(...ab) === key(edge.a, edge.b))
      if ((cmd === 'Crease') === isHard) throw Error('L’aresta ja té el tipus demanat.')
      return [
        {
          id: h.id,
          replace: true,
          expectEdge: { id: edge.id, hard: cmd === 'Crease' },
          request: {
            operation: cmd === 'Crease' ? 'crease-subd' : 'smooth-subd',
            geometry: archive(m),
            objectId: h.id,
            edges: [edge.id],
          },
        },
      ]
    }
    if (cmd === 'Subdivide') {
      m.editable(ids)
      return ids.map((id) => {
        const src = objectAt(m, id, t).g
        if (!(src instanceof r.SubD)) throw Error('Selecciona un SubD.')
        const z = toNewKernel(m, src, t)
        if (!z.subdivide()) throw Error('No s’ha pogut subdividir el control net.')
        return { id, replace: true, archive: editorArchive(m, z, t) }
      })
    }
    if (cmd === 'OffsetSubD') {
      m.editable(ids)
      return ids.map((id) => {
        const d = topologyOf(m, id, t),
          z = toNewKernel(m, objectAt(m, id, t).g, t)
        if (!d.isSubD) throw Error('L’offset requereix un SubD.')
        const ns = d.P.map(() => [0, 0, 0])
        for (const f of d.F) {
          const n = norm(d, f)
          for (const i of f) ns[i] = V.add(ns[i], n)
        }
        let i = 0
        const vs = t(z.vertices)
        for (const v of vs) {
          const p = V.add(d.P[i], V.mul(V.unit(ns[i++]), args[0]))
          if (!v.setControlNetPoint(new m.subdKernel.Point3d(...p), true))
            throw Error('El nucli ha rebutjat el vèrtex.')
          v.delete()
        }
        return { id, archive: editorArchive(m, z, t), replace: o.deleteinput === 'yes' }
      })
    }
    if (cmd === 'SubDCone') {
      const [at, rad, h] = args,
        around = o.aroundfaces || 8,
        Vc = o.verticalfaces || 3
      if (!(rad > 0 && Math.abs(h) > 1e-9)) throw Error('Con degenerat.')
      const P = [],
        F = []
      for (let j = 0; j < Vc; j++)
        for (let i = 0; i < around; i++) {
          const a = (i * 2 * Math.PI) / around,
            rr = rad * (1 - j / Vc)
          P.push(
            V.add(
              at,
              V.add(
                V.mul(axes.n, (h * j) / Vc),
                V.add(V.mul(axes.x, rr * Math.cos(a)), V.mul(axes.y, rr * Math.sin(a))),
              ),
            ),
          )
        }
      const tip = P.push(V.add(at, V.mul(axes.n, h))) - 1,
        base = o.solid === 'no' ? null : P.push(at) - 1
      for (let j = 0; j < Vc; j++)
        for (let i = 0; i < around; i++) {
          const n = (i + 1) % around,
            a = j * around + i,
            b = j * around + n
          F.push(j === Vc - 1 ? [a, b, tip] : [a, b, b + around, a + around])
          if (j === 0 && base != null) F.push([b, a, base])
        }
      if (h < 0) F.forEach((f) => f.reverse())
      return [{ geometry: cageMesh(r, { P, F }, t).encode(), preset: 1 }]
    }
    if (['LoftSubD', 'Sweep1SubD', 'Sweep2SubD', 'RevolveSubD'].includes(cmd)) {
      let surface
      if (cmd === 'LoftSubD')
        surface = loftNurbs(
          m,
          ids.map((id) => curveAt(m, id, t)),
          t,
        )
      else if (cmd === 'RevolveSubD') {
        if (ids.length !== 1) throw Error('Selecciona una sola corba per revolució.')
        const c = curveAt(m, ids[0], t),
          start = args[0],
          dir = V.unit(V.sub(args[1], start)),
          N = o.aroundfaces || 12,
          M = Math.max(4, Math.min(64, t(c.toNurbsCurve()).points().count)),
          P = [],
          F = [],
          idx = []
        for (let j = 0; j < M; j++) {
          const p = c.pointAt(c.domain[0] + ((c.domain[1] - c.domain[0]) * j) / (M - 1)),
            v = V.sub(p, start),
            center = V.add(start, V.mul(dir, V.dot(v, dir))),
            x = V.sub(p, center),
            y = V.cross(dir, x)
          if (Math.hypot(...x) < m.settings.modelAbsoluteTolerance) {
            const k = P.push(center) - 1
            idx.push(ring(N, () => k))
          } else
            idx.push(
              ring(
                N,
                (i) =>
                  P.push(
                    V.add(
                      center,
                      V.add(
                        V.mul(x, Math.cos((i * 2 * Math.PI) / N)),
                        V.mul(y, Math.sin((i * 2 * Math.PI) / N)),
                      ),
                    ),
                  ) - 1,
              ),
            )
        }
        for (let j = 1; j < M; j++)
          for (let i = 0; i < N; i++) {
            const q = (i + 1) % N,
              face = [...new Set([idx[j - 1][i], idx[j - 1][q], idx[j][q], idx[j][i]])]
            if (face.length >= 3) F.push(face)
          }
        return [{ geometry: cageMesh(r, { P, F }, t).encode(), preset: 0 }]
      } else
        surface = sweepSurface(
          m,
          args.slice(0, -1).map((id) => curveAt(m, id, t)),
          args.at(-1).map((id) => curveAt(m, id, t)),
          axes.n,
          t,
        )
      const s = toNewKernel(m, surface, t),
        mesh = t(m.subdKernel.Mesh.createFromSurfaceControlNet(s))
      if (!mesh?.isValid) throw Error('Els perfils no determinen una xarxa SubD.')
      return [{ geometry: toEditorKernel(m, mesh, t).encode(), preset: 0 }]
    }
    return [topologyEdit(m, cmd, args, t)]
  })
}
export function verifyCrease(m, geometry, expected, t) {
  if (!expected) return
  const s = toNewKernel(m, geometry, t),
    es = t(s.edges),
    e = t(es.find(expected.id))
  if (!e || e.isCrease !== expected.hard) throw Error('El nucli no ha canviat la cresta SubD.')
}
