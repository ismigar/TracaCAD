import { V } from './math.js'
import { meshTopology, replaceMesh, separateFaces, faceSubset } from './cad-mesh-edit.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { parseFaceIndices } from './cad-face-tools.js'
import { ShapeUtils, Vector2 } from 'three'
const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  angle = n('Angle de tolerància en graus'),
  distance = n('Distància'),
  choice = { type: 'faces', label: 'Clica les cares o escriu-ne els números' },
  edge = p('Punt sobre l’aresta de la malla'),
  cmd = (label, args = [], min = 1) => [label, 'Malles', args, min]
export const mesh15 = {
  Weld: cmd('Solda la malla per angle', [angle]),
  Unweld: cmd('Dessolda la malla per angle', [angle]),
  WeldEdge: cmd('Solda una aresta coincident', [edge]),
  UnweldEdge: cmd('Dessolda una aresta de malla', [edge]),
  UnweldVertex: cmd('Dessolda un vèrtex de malla', [p('Vèrtex de malla')]),
  WeldVertices: cmd('Solda els vèrtexs coincidents', [p('Vèrtexs de malla coincidents')]),
  CollapseMeshEdge: cmd('Col·lapsa una aresta de malla', [edge]),
  SwapMeshEdge: cmd('Intercanvia la diagonal de la malla', [edge]),
  SplitMeshEdge: cmd('Divideix una aresta de malla', [edge]),
  DupMeshEdge: cmd('Duplica una aresta de malla', [edge]),
  CollapseMeshFace: cmd('Col·lapsa les cares de malla', [choice]),
  CollapseMeshVertex: cmd('Col·lapsa un vèrtex al seu veí', [
    p('Vèrtex que vols moure'),
    p('Vèrtex adjacent de destinació'),
  ]),
  ExtractMeshFacesByAspectRatio: cmd('Extreu cares per proporció', [
    n('Proporció mínima longitud/amplada'),
  ]),
  ExtractMeshFacesByEdgeLength: cmd('Extreu cares per longitud d’aresta', [distance]),
  ExtractMeshFacesByDraftAngle: cmd('Extreu cares per angle respecte a la vista', [
    n('Angle inicial'),
    n('Angle final'),
  ]),
  ExtractConnectedMeshFaces: cmd('Extreu cares connectades per angle', [choice, angle]),
  ExtractMeshEdges: cmd('Extreu arestes per angle', [angle]),
  CollapseMeshFacesByArea: cmd('Col·lapsa cares per àrea', [n('Àrea mínima'), n('Àrea màxima')]),
  CollapseMeshFacesByAspectRatio: cmd('Col·lapsa cares per proporció', [n('Proporció mínima')]),
  CollapseMeshFacesByEdgeLength: cmd('Col·lapsa cares per longitud d’aresta', [distance]),
  OffsetMesh: cmd('Desplaça una malla per les normals', [distance]),
  MeshPolyline: cmd('Triangula polilínies tancades'),
  RemovePerFaceColors: cmd('Esborra els colors assignats a les cares de la polisuperfície'),
}
export function advancedMeshOption(cmd, token) {
  if (!Object.hasOwn(mesh15, cmd) || !token.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    (key === 'direction' &&
      ['ExtractMeshFacesByEdgeLength', 'CollapseMeshFacesByEdgeLength'].includes(cmd) &&
      ['shorter', 'longer'].includes(value)) ||
    (cmd === 'OffsetMesh' && key === 'solid' && ['yes', 'no'].includes(value)) ||
    (cmd === 'ExtractMeshEdges' && key === 'mode' && ['angle', 'unwelded'].includes(value))
  )
    return { key, value }
  throw Error('Opció topològica de malla desconeguda.')
}
const avg = (p) =>
    V.mul(
      p.reduce((a, b) => V.add(a, b), [0, 0, 0]),
      1 / p.length,
    ),
  deg = (a, b) => (Math.acos(Math.max(-1, Math.min(1, V.dot(a, b)))) * 180) / Math.PI
function metrics(d) {
  return d.rows.map((row) => {
    const pts = row.map((i) => d.points[i]),
      center = avg(pts),
      lengths = pts.map((p, i) => V.dist(p, pts[(i + 1) % pts.length])),
      normal = pts.reduce(
        (sum, p, i) => V.add(sum, V.cross(V.sub(p, center), V.sub(pts[(i + 1) % pts.length], center))),
        [0, 0, 0],
      ),
      area = Math.hypot(...normal) / 2,
      max = Math.max(...lengths),
      width = (area / (max || 1)) * (pts.length === 3 ? 2 : 1)
    return { n: V.unit(normal), area, lengths, aspect: width ? max / width : Infinity }
  })
}
function distanceSq(p, a, b) {
  const d = V.sub(b, a),
    v = V.dot(d, d),
    s = v ? Math.max(0, Math.min(1, V.dot(V.sub(p, a), d) / v)) : 0
  return { distance: V.dist(p, V.add(a, V.mul(d, s))), s }
}
function closestEdge(d, p) {
  let best, key
  for (const [k, refs] of d.geo) {
    const e = refs[0],
      dist = distanceSq(p, d.points[e.x], d.points[e.y])
    if (!best || dist.distance < best.distance) {
      best = dist
      key = k
    }
  }
  return { key, ...best, refs: d.geo.get(key) }
}
function closestVertex(d, p) {
  let best = Infinity,
    index = -1
  d.points.forEach((v, i) => {
    const n = V.dist(v, p)
    if (n < best) {
      best = n
      index = i
    }
  })
  return index
}
function unionFind(count) {
  const data = Array.from({ length: count }, (_, i) => i)
  const root = (i) => {
    while (data[i] !== i) {
      data[i] = data[data[i]]
      i = data[i]
    }
    return i
  }
  return {
    root,
    join(a, b) {
      const p = root(a),
        q = root(b)
      if (p !== q) data[q] = p
    },
  }
}
function faceList(faces, row) {
  if (row.length === 3) faces.addTriFace(...row)
  else if (row.length === 4) faces.addQuadFace(...row)
  else throw Error('Cara de malla sense tres o quatre vèrtexs.')
}
function copyVertex(mesh, d, source, p, t) {
  const v = t(mesh.vertices()),
    c = t(mesh.vertexColors()),
    uv = t(mesh.textureCoordinates()),
    N = v.count,
    hasColor = c.count === N,
    hasUV = uv.count === N,
    i = v.add(...p)
  if (hasColor) {
    const col = c.get(source)
    c.add(col.r, col.g, col.b)
  }
  if (hasUV) {
    const q = uv.get(source)
    uv.add(q[0], q[1])
  }
  return i
}
function reindex(m, g, d, mapping, extra, t) {
  const out = t(g.duplicate()),
    f = t(out.faces()),
    v = t(out.vertices())
  for (const [src, p] of extra) copyVertex(out, d, src, p, t)
  f.clear()
  for (const [i, row] of d.rows.entries()) {
    const mapped = [...new Set(row.map((j, k) => mapping(j, i, k)))]
    if (mapped.length >= 3) faceList(f, mapped)
  }
  if (!f.count) throw Error('L’operació eliminaria tota la malla.')
  v.cullUnused()
  t(out.normals()).computeNormals()
  out.compact()
  if (!out.isValid) throw Error('La malla resultant és invàlida.')
  return out
}
function weld(m, g, d, cmd, args, t) {
  const normals = metrics(d),
    limit = Number(args[0]),
    point = cmd.includes('Vertex') || cmd === 'WeldVertices' ? closestVertex(d, args[0]) : null,
    picked = cmd.endsWith('Edge') ? closestEdge(d, args[0]).key : null,
    merge = cmd === 'Weld' || cmd === 'WeldEdge' || cmd === 'WeldVertices'
  if ((cmd === 'Weld' || cmd === 'Unweld') && !(limit >= 0 && limit <= 180))
    throw Error('L’angle ha d’estar entre 0 i 180 graus.')
  if (cmd === 'UnweldEdge') {
    const refs = d.geo.get(picked)
    if (!refs || refs.length !== 2) throw Error('Tria una aresta compartida per dues cares.')
    const [a, b] = refs,
      extra = [],
      replace = new Map()
    for (const i of [b.x, b.y])
      if (i === a.x || i === a.y) {
        replace.set(i, d.points.length + extra.length)
        extra.push([i, d.points[i]])
      }
    if (!extra.length) throw Error('L’aresta ja està dessoldada.')
    return reindex(m, g, d, (v, j) => (j === b.i ? (replace.get(v) ?? v) : v), extra, t)
  }
  if (merge) {
    const sets = unionFind(d.points.length)
    for (const [key, refs] of d.geo)
      if (refs.length >= 2) {
        const a = refs[0]
        for (const b of refs.slice(1)) {
          for (const i of [a.x, a.y]) {
            const j = d.canonical[i] === d.canonical[b.x] ? b.x : b.y
            if (
              cmd === 'WeldVertices'
                ? d.canonical[i] === d.canonical[point]
                : cmd === 'WeldEdge'
                  ? key === picked
                  : deg(normals[a.i].n, normals[b.i].n) <= limit + 1e-8
            )
              sets.join(i, j)
          }
        }
      }
    return reindex(m, g, d, (i) => sets.root(i), [], t)
  }
  const offsets = []
  let total = 0
  for (const row of d.rows) {
    offsets.push(total)
    total += row.length
  }
  const faces = unionFind(total),
    rev = (face, idx) => offsets[face] + d.rows[face].indexOf(idx)
  for (const refs of d.welded.values())
    if (refs.length === 2) {
      const [a, b] = refs
      for (const i of [a.x, a.y]) {
        const keep =
          cmd === 'UnweldVertex'
            ? d.canonical[i] !== d.canonical[point]
            : deg(normals[a.i].n, normals[b.i].n) < limit
        if (keep) faces.join(rev(a.i, i), rev(b.i, i))
      }
    }
  const group = new Map(),
    used = new Set(),
    extra = [],
    lookup = []
  for (let i = 0; i < d.rows.length; i++) {
    lookup.push([])
    d.rows[i].forEach((v, k) => {
      const id = faces.root(offsets[i] + k)
      if (!group.has(id)) {
        const idx = used.has(v) ? d.points.length + extra.length : v
        if (used.has(v)) extra.push([v, d.points[v]])
        used.add(v)
        group.set(id, idx)
      }
      lookup[i].push(group.get(id))
    })
  }
  return reindex(m, g, d, (_, i, k) => lookup[i][k], extra, t)
}
function meshPlanarPolyline(m, g, t) {
  if (!(g instanceof m.r.Curve) || !g.isClosed || !g.isPlanar(m.settings.modelAbsoluteTolerance))
    throw Error('Selecciona polilínies planes i tancades.')
  const p = t(g.tryGetPolyline())
  if (!p || p.count < 4) throw Error('Cal una polilínia tancada.')
  const pts = Array.from({ length: p.count - 1 }, (_, i) => p.get(i)),
    o = pts[0],
    x = V.unit(V.sub(pts[1], o)),
    n = V.unit(
      pts.reduce(
        (n, p, i) => V.add(n, V.cross(V.sub(p, o), V.sub(pts[(i + 1) % pts.length], o))),
        [0, 0, 0],
      ),
    ),
    y = V.cross(n, x),
    flat = pts.map((p) => new Vector2(V.dot(V.sub(p, o), x), V.dot(V.sub(p, o), y))),
    ix = ShapeUtils.triangulateShape(flat, []),
    mesh = t(new m.r.Mesh()),
    vs = t(mesh.vertices()),
    fs = t(mesh.faces())
  if (ix.length !== pts.length - 2) throw Error('La polilínia conté autocreuaments o trams degenerats.')
  pts.forEach((p) => vs.add(...p))
  ix.forEach((f) => fs.addTriFace(...f))
  t(mesh.normals()).computeNormals()
  return mesh
}
export function executeMesh15(m, cmd, ids, args, opts = {}, viewNormal) {
  const map = args[0] instanceof Map ? args[0] : null,
    objects = map ? [...map.keys()] : ids
  m.editable(objects)
  const out = []
  for (const id of objects)
    m.withObject(id, (g, attr, t) => {
      if (cmd === 'MeshPolyline') {
        out.push(m.checkId(m.objects.addMesh(meshPlanarPolyline(m, g, t), attr)))
        return
      }
      if (cmd === 'RemovePerFaceColors') {
        const src = g instanceof m.r.Extrusion ? t(g.toBrep(true)) : g
        if (!(src instanceof m.r.Brep) && !(src instanceof m.r.SubD))
          throw Error('Selecciona una polisuperfície o una SubD.')
        const b = toNewKernel(m, src, t),
          faces = t(b.faces)
        faces.clearPerFaceColors()
        if (faces.hasPerFaceColors) throw Error('No s’han pogut esborrar els colors de les cares.')
        const obj = toEditorKernel(m, b, t)
        m.objects.delete(id)
        out.push(m.checkId(m.objects.add(obj, attr)))
        return
      }
      if (!(g instanceof m.r.Mesh)) throw Error('Selecciona una malla.')
      const d = meshTopology(g, t),
        rows = d.rows,
        normals = metrics(d),
        add = (mesh) => out.push(replaceMesh(m, id, attr, mesh))
      if (/^(Unweld|Weld)/.test(cmd)) {
        add(weld(m, g, d, cmd, args, t))
        return
      }
      if (['CollapseMeshEdge', 'SwapMeshEdge', 'DupMeshEdge', 'SplitMeshEdge'].includes(cmd)) {
        const e = closestEdge(d, args[0]),
          edge = e.refs[0],
          a = d.points[edge.x],
          b = d.points[edge.y]
        if (cmd === 'DupMeshEdge') {
          out.push(m.checkId(m.objects.addLine(a, b, attr)))
          return
        }
        if (cmd === 'SplitMeshEdge') {
          const mesh = t(g.duplicate()),
            faces = t(mesh.faces()),
            pos = V.add(a, V.mul(V.sub(b, a), Math.min(0.999999, Math.max(0.000001, e.s)))),
            v = copyVertex(mesh, d, edge.x, pos, t),
            map = new Map(e.refs.map((x) => [x.i, x]))
          faces.clear()
          for (const [i, row] of rows.entries()) {
            const cut = map.get(i)
            if (!cut) {
              faceList(faces, row)
              continue
            }
            const k = row.indexOf(cut.x),
              ordered = row.map((_, j) => row[(k + j) % row.length])
            faceList(faces, [ordered[0], v, ordered.at(-1)])
            faceList(faces, [v, ...ordered.slice(1)])
          }
          t(mesh.normals()).computeNormals()
          if (!mesh.isValid) throw Error('La malla dividida és invàlida.')
          add(mesh)
          return
        }
        const mesh = toNewKernel(m, g, t),
          edges = t(mesh.topologyEdges)
        let best = -1,
          dist = Infinity
        for (let i = 0; i < edges.count; i++) {
          const l = edges.edgeLine(i),
            p = l.From || l.from,
            q = l.To || l.to,
            xyz = (x) => [x.X, x.Y, x.Z],
            D = distanceSq(args[0], xyz(p), xyz(q)).distance
          if (D < dist) {
            dist = D
            best = i
          }
        }
        if (best < 0 || !(cmd === 'SwapMeshEdge' ? edges.swapEdge(best) : edges.collapseEdge(best)))
          throw Error('La topologia no admet aquesta operació sobre l’aresta.')
        add(toEditorKernel(m, mesh, t))
        return
      }
      if (cmd === 'ExtractMeshEdges') {
        const limit = args[0]
        if (!(limit >= 0 && limit <= 180)) throw Error('Angle de malla fora de rang.')
        for (const refs of d.geo.values()) {
          if (refs.length !== 2) continue
          const [a, b] = refs,
            unwelded = new Set([a.x, a.y, b.x, b.y]).size > 2
          if (opts.mode === 'unwelded' ? unwelded : deg(normals[a.i].n, normals[b.i].n) >= limit)
            out.push(m.checkId(m.objects.addLine(d.points[a.x], d.points[a.y], attr)))
        }
        if (!out.length) throw Error('Cap aresta compleix el criteri.')
        return
      }
      if (cmd === 'OffsetMesh') {
        if (!Number.isFinite(args[0]) || !args[0]) throw Error('La distància ha de ser no nul·la.')
        const mesh = t(g.duplicate()),
          vs = t(mesh.vertices()),
          fs = t(mesh.faces()),
          norm = t(mesh.normals())
        norm.computeNormals()
        const delta = d.points.map((p, i) => V.mul(norm.get(i), args[0])),
          offset = d.points.map((p, i) => V.add(p, delta[i]))
        if (opts.solid === 'yes') {
          const N = d.points.length
          for (let i = 0; i < N; i++) copyVertex(mesh, d, i, offset[i], t)
          fs.clear()
          for (const row of rows) {
            faceList(fs, [...row].reverse())
            faceList(
              fs,
              row.map((i) => i + N),
            )
          }
          for (const refs of d.geo.values())
            if (refs.length === 1) {
              const { x, y } = refs[0]
              fs.addQuadFace(x, y, y + N, x + N)
            }
        } else offset.forEach((p, i) => vs.setPoint3dAt(i, p))
        norm.computeNormals()
        if (!mesh.isValid) throw Error('La malla desplaçada és invàlida.')
        out.push(m.checkId(m.objects.addMesh(mesh, attr)))
        return
      }
      if (cmd === 'CollapseMeshVertex') {
        const a = closestVertex(d, args[0]),
          b = closestVertex(d, args[1])
        if (
          ![...d.geo.values()].some((refs) =>
            refs.some((e) => (e.x === a && e.y === b) || (e.x === b && e.y === a)),
          )
        )
          throw Error('Els vèrtexs han de ser adjacents.')
        add(reindex(m, g, d, (i) => (i === a ? b : i), [], t))
        return
      }
      let set = new Set(),
        limit = args[0]
      if (cmd === 'ExtractConnectedMeshFaces' || cmd === 'CollapseMeshFace')
        set = new Set(parseFaceIndices(map ? map.get(id) : args[0], rows.length))
      if (cmd === 'ExtractConnectedMeshFaces') {
        const angle = args[1]
        if (!(angle >= 0 && angle <= 180)) throw Error('Angle de malla fora de rang.')
        const adjacency = rows.map(() => [])
        for (const refs of d.geo.values())
          if (refs.length === 2) {
            const [a, b] = refs
            if (deg(normals[a.i].n, normals[b.i].n) <= angle) {
              adjacency[a.i].push(b.i)
              adjacency[b.i].push(a.i)
            }
          }
        const queue = [...set]
        for (let i = 0; i < queue.length; i++)
          for (const other of adjacency[queue[i]])
            if (!set.has(other)) {
              queue.push(other)
              set.add(other)
            }
      } else if (cmd.endsWith('ByAspectRatio')) {
        if (!(limit >= 1)) throw Error('La proporció ha de ser almenys 1.')
        normals.forEach((v, i) => {
          if (v.aspect >= limit) set.add(i)
        })
      } else if (cmd.endsWith('ByEdgeLength')) {
        if (!(limit > 0)) throw Error('La longitud ha de ser positiva.')
        normals.forEach((v, i) => {
          if (v.lengths.some((x) => (opts.direction === 'longer' ? x > limit : x < limit))) set.add(i)
        })
      } else if (cmd.endsWith('ByArea')) {
        if (!(args[0] >= 0 && args[1] >= args[0])) throw Error('Interval d’àrees invàlid.')
        normals.forEach((v, i) => {
          if (v.area >= args[0] && v.area <= args[1]) set.add(i)
        })
      } else if (cmd.endsWith('ByDraftAngle')) {
        if (!viewNormal || args[1] < args[0])
          throw Error('Cal un interval d’angles i una direcció de càmera.')
        normals.forEach((v, i) => {
          const a = 90 - deg(v.n, V.unit(viewNormal))
          if (a >= args[0] && a <= args[1]) set.add(i)
        })
      }
      if (cmd.startsWith('Extract')) {
        out.push(...separateFaces(m, id, attr, g, d, set, t))
        return
      }
      if (!set.size) throw Error('Cap cara compleix el criteri.')
      const sets = unionFind(d.points.length)
      for (const i of set) {
        const [a, ...others] = rows[i]
        for (const b of others) sets.join(a, b)
      }
      const groups = new Map()
      for (const v of new Set([...set].flatMap((i) => rows[i]))) {
        const root = sets.root(v),
          list = groups.get(root) || []
        list.push(v)
        groups.set(root, list)
      }
      const added = new Map(),
        extra = []
      for (const [root, list] of groups) {
        added.set(root, d.points.length + extra.length)
        extra.push([root, avg(list.map((i) => d.points[i]))])
      }
      add(reindex(m, g, d, (i) => added.get(sets.root(i)) ?? i, extra, t))
    })
  return out
}
