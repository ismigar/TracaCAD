import { ShapeUtils, Vector2 } from 'three'
import { owned } from './model.js'
import { geometryFor } from './display.js'
import { V } from './math.js'
import { parseFaceIndices } from './cad-face-tools.js'
const command = (label, args = [], min = 1) => [label, 'Malles', args, min],
  choice = { type: 'faces', label: 'Clica les cares o escriu-ne els números' },
  distance = (label) => ({ type: 'number', measure: 'factor', label }),
  location = { type: 'point', label: 'Punt al contorn del forat' },
  second = { type: 'objects', label: 'Selecciona el segon conjunt de tall i prem Retorn' }
export const meshEditCommands = {
  TessellateObjects: command('Malla a partir de superfícies'),
  ExtractRenderMesh: command('Extreu la malla de renderització'),
  ExtractMeshFaces: command('Extreu les cares de malla seleccionades', [choice]),
  ExtractMeshPart: command('Extreu la part soldada de la malla', [choice]),
  ExtractDuplicateMeshFaces: command('Extreu cares de malla duplicades'),
  ExtractMeshFacesByArea: command('Extreu cares per àrea', [
    distance('Àrea mínima'),
    distance('Àrea màxima'),
  ]),
  SplitDisjointMesh: command('Separa les parts disjuntes de la malla'),
  UnifyMeshNormals: command('Unifica les normals de la malla'),
  FillMeshHole: command('Omple un forat de malla', [location]),
  FillMeshHoles: command('Omple els forats de la malla'),
  DupMeshHoleBoundary: command('Duplica el contorn de forat', [location]),
  TriangulateNonPlanarQuads: command('Triangula les cares quadrangulars no planes'),
  MeshSetUnion: command('Unió booleana d’un conjunt de malles', [], 2),
  MeshSetDifference: command('Resta dos conjunts de malles', [second]),
  MeshSetIntersection: command('Interseca dos conjunts de malles', [second]),
  MeshSetSplit: command('Divideix dos conjunts de malles', [second]),
}
export const meshEditVariants = {
  mesh: 'TessellateObjects',
  meshbooleanunion: 'MeshSetUnion',
  meshbooleandifference: 'MeshSetDifference',
  meshbooleanintersection: 'MeshSetIntersection',
  meshbooleansplit: 'MeshSetSplit',
}
export function meshEditOption(cmd, token) {
  if (!token.includes('=') || !Object.hasOwn(meshEditCommands, cmd)) return null
  const [, raw, value] = /^_?([a-z]+)=_?(.+)$/i.exec(token) || [],
    key = raw?.toLowerCase()
  if (cmd.startsWith('MeshSet') && key === 'deleteinput' && /^(yes|no)$/i.test(value))
    return { key, value: value.toLowerCase() }
  throw Error('Opció de malla no admesa «' + token + '».')
}
function topology(g, t) {
  const vs = t(g.vertices()),
    fs = t(g.faces()),
    points = Array.from({ length: vs.count }, (_, i) => vs.get(i)),
    rows = [],
    geo = new Map(),
    welded = new Map(),
    canonical = [],
    byPoint = new Map()
  for (const p of points) {
    const key = p.join('/')
    if (!byPoint.has(key)) byPoint.set(key, byPoint.size)
    canonical.push(byPoint.get(key))
  }
  const edge = (map, a, b, i, x, y) => {
    const key = a < b ? a + '/' + b : b + '/' + a,
      refs = map.get(key) || []
    refs.push({ i, x, y, forward: a < b })
    map.set(key, refs)
  }
  for (let i = 0; i < fs.count; i++) {
    const f = fs.get(i)
    if (f[2] === f[3]) f.pop()
    rows.push(f)
    for (let j = 0; j < f.length; j++) {
      const x = f[j],
        y = f[(j + 1) % f.length]
      edge(geo, canonical[x], canonical[y], i, x, y)
      edge(welded, x, y, i, x, y)
    }
  }
  return { points, rows, geo, welded, canonical }
}
function parts(rows, map, strict = false) {
  const links = rows.map(() => [])
  for (const list of map.values())
    if (list.length > 1 && (!strict || list.length === 2))
      for (const ref of list.slice(1)) {
        links[list[0].i].push(ref.i)
        links[ref.i].push(list[0].i)
      }
  const seen = new Set(),
    groups = []
  for (let i = 0; i < rows.length; i++)
    if (!seen.has(i)) {
      const group = [i]
      seen.add(i)
      for (let j = 0; j < group.length; j++)
        for (const next of links[group[j]])
          if (!seen.has(next)) {
            seen.add(next)
            group.push(next)
          }
      groups.push(group)
    }
  return groups
}
function subset(g, rows, indices, t) {
  const out = t(g.duplicate()),
    faces = t(out.faces()),
    vs = t(out.vertices())
  faces.clear()
  for (const i of indices) {
    const f = rows[i]
    if (f.length === 3) faces.addTriFace(...f)
    else faces.addQuadFace(...f)
  }
  vs.cullUnused()
  t(out.normals()).computeNormals()
  out.compact()
  if (!out.isValid) throw Error('La malla resultant té cares invàlides.')
  return out
}
function setShape(m, id, a, g) {
  m.objects.delete(id)
  if (m.checkId(m.objects.addMesh(g, a)) !== id)
    throw Error('No s’ha pogut conservar la identitat de la malla.')
  return id
}
function separate(m, id, a, g, data, sel, t) {
  const all = data.rows.map((_, i) => i),
    cut = all.filter((i) => sel.has(i)),
    keep = all.filter((i) => !sel.has(i))
  if (!cut.length) throw Error('Cap cara compleix el criteri.')
  if (!keep.length) throw Error('Totes les cares estan seleccionades; no hi ha una part per separar.')
  const result = m.checkId(m.objects.addMesh(subset(g, data.rows, cut, t), a))
  setShape(m, id, a, subset(g, data.rows, keep, t))
  return [result]
}
function loops(data) {
  const boundary = [...data.geo.values()].filter((e) => e.length === 1).map((e) => e[0]),
    adjacent = new Map()
  for (const e of boundary)
    for (const i of [e.x, e.y]) {
      const key = data.canonical[i],
        edges = adjacent.get(key) || []
      edges.push(e)
      adjacent.set(key, edges)
    }
  if ([...adjacent.values()].some((e) => e.length !== 2))
    throw Error('La vora oberta de la malla es ramifica.')
  const seen = new Set(),
    out = []
  for (const e of boundary)
    if (!seen.has(e)) {
      const ring = [e.y],
        start = data.canonical[e.y]
      let at = data.canonical[e.x],
        previous = e
      seen.add(e)
      while (at !== start) {
        const next = adjacent.get(at).find((x) => x !== previous)
        if (!next || seen.has(next)) throw Error('La vora no forma un bucle simple.')
        const i = data.canonical[next.x] === at ? next.x : next.y
        ring.push(i)
        at = data.canonical[next.x] === at ? data.canonical[next.y] : data.canonical[next.x]
        previous = next
        seen.add(next)
      }
      out.push(ring)
    }
  return out
}
function nearestRing(rings, pts, p) {
  const d = (j) => {
    const a = pts[j[0]],
      v = V.sub(pts[j[1]], a),
      s = Math.max(0, Math.min(1, V.dot(V.sub(p, a), v) / (V.dot(v, v) || 1)))
    return V.dist(p, V.add(a, V.mul(v, s)))
  }
  return rings
    .map((r) => [r, Math.min(...r.map((i, j) => d([i, r[(j + 1) % r.length]])))])
    .sort((a, b) => a[1] - b[1])[0][0]
}
function fillRing(ring, points, faces, tol) {
  const p = ring.map((i) => points[i]),
    o = p[0]
  let normal = [0, 0, 0]
  for (let i = 0; i < p.length; i++)
    normal = V.add(normal, V.cross(V.sub(p[i], o), V.sub(p[(i + 1) % p.length], o)))
  const n = V.unit(normal),
    x = V.unit(V.sub(p[1], o)),
    y = V.cross(n, x)
  if (p.some((v) => Math.abs(V.dot(V.sub(v, o), n)) > tol))
    throw Error('El contorn del forat supera la tolerància de planaritat.')
  const contour = p.map((v) => new Vector2(V.dot(V.sub(v, o), x), V.dot(V.sub(v, o), y)))
  const tris = ShapeUtils.triangulateShape(contour, [])
  if (tris.length !== ring.length - 2) throw Error('No s’ha pogut triangular el contorn del forat.')
  for (const tri of tris) {
    let [a, b, c] = tri.map((i) => ring[i])
    if (V.dot(V.cross(V.sub(points[b], points[a]), V.sub(points[c], points[a])), n) < 0) [b, c] = [c, b]
    faces.addTriFace(a, b, c)
  }
}
function oriented(data) {
  const links = data.rows.map(() => []),
    sign = new Map()
  for (const list of data.geo.values()) {
    if (list.length > 2) throw Error('La malla té una aresta no varietat.')
    if (list.length === 2) {
      const [a, b] = list,
        flip = a.forward === b.forward
      links[a.i].push([b.i, flip])
      links[b.i].push([a.i, flip])
    }
  }
  for (let seed = 0; seed < links.length; seed++)
    if (!sign.has(seed)) {
      const q = [seed]
      sign.set(seed, false)
      for (let i = 0; i < q.length; i++)
        for (const [next, flip] of links[q[i]]) {
          const v = sign.get(q[i]) !== flip
          if (sign.has(next) && sign.get(next) !== v)
            throw Error('La malla no es pot orientar coherentment.')
          if (!sign.has(next)) {
            sign.set(next, v)
            q.push(next)
          }
        }
    }
  return data.rows.map((row, i) => (sign.get(i) ? [...row].reverse() : row))
}
function meshFromBuffers(m, data, t) {
  if (data.partial || !data.meshes.length)
    throw Error('El nucli no disposa d’una triangulació completa de l’objecte.')
  const mesh = t(new m.r.Mesh()),
    v = t(mesh.vertices()),
    f = t(mesh.faces())
  for (const buffer of data.meshes) {
    const start = v.count
    for (let i = 0; i < buffer.position.length; i += 3) v.add(...buffer.position.subarray(i, i + 3))
    for (let i = 0; i < buffer.index.length; i += 3)
      f.addTriFace(start + buffer.index[i], start + buffer.index[i + 1], start + buffer.index[i + 2])
  }
  t(mesh.normals()).computeNormals()
  mesh.compact()
  if (!mesh.isValid) throw Error('El nucli ha retornat una malla invàlida.')
  return mesh
}
function manifoldOf(m, module, id, t) {
  const d = geometryFor(m, id)
  if (d.partial || !d.meshes.length)
    throw Error('Cal una triangulació completa i orientable de tots els objectes.')
  const vs = [],
    fs = []
  for (const q of d.meshes) {
    const base = vs.length / 3
    for (const x of q.position) vs.push(x)
    for (const i of q.index) fs.push(base + i)
  }
  const mesh = new module.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(vs),
    triVerts: Uint32Array.from(fs),
  })
  mesh.merge()
  const s = t(module.Manifold.ofMesh(mesh))
  if (s.status() !== 'NoError' || s.isEmpty())
    throw Error('La malla no forma un sòlid tancat orientable.')
  return s
}
function booleanSets(m, module, cmd, ids, cutters, opts) {
  if (!module) throw Error('El nucli de booleans de malla encara no està disponible.')
  const right = cutters || []
  m.editable([...ids, ...right])
  if (right.some((id) => ids.includes(id)))
    throw Error('Un objecte no pot aparèixer en els dos conjunts.')
  return owned((t) => {
    const list = ids.map((id) => manifoldOf(m, module, id, t)),
      a = list.length === 1 ? list[0] : t(module.Manifold.union(list))
    const b = right.length
      ? t(module.Manifold.union(right.map((id) => manifoldOf(m, module, id, t))))
      : null
    const result =
      cmd === 'MeshSetUnion'
        ? [a]
        : cmd === 'MeshSetIntersection'
          ? [t(a.intersect(b))]
          : cmd === 'MeshSetDifference'
            ? [t(a.subtract(b))]
            : a.split(b).map(t)
    const out = []
    for (const part of result) {
      if (part.status() !== 'NoError') throw Error('Ha fallat l’operació booleana.')
      if (part.isEmpty()) continue
      const parts = cmd === 'MeshSetSplit' ? part.decompose().map(t) : [part]
      for (const one of parts) {
        const x = one.getMesh(),
          positions = []
        for (let i = 0; i < x.vertProperties.length; i += x.numProp)
          positions.push(x.vertProperties[i], x.vertProperties[i + 1], x.vertProperties[i + 2])
        const mesh = meshFromBuffers(
          m,
          { meshes: [{ position: Float32Array.from(positions), index: x.triVerts }] },
          t,
        )
        out.push(m.withObject(ids[0], (_, attr) => m.checkId(m.objects.addMesh(mesh, attr))))
      }
    }
    if (!out.length) throw Error('No hi ha volum en el resultat.')
    if (opts.deleteinput !== 'no') m.remove(cmd === 'MeshSetSplit' ? ids : [...ids, ...right])
    return out
  })
}
export function executeMeshEdit(m, cmd, ids, args, opts = {}, module = null) {
  if (cmd.startsWith('MeshSet')) return booleanSets(m, module, cmd, ids, args[0], opts)
  const map = args[0] instanceof Map ? args[0] : null,
    objects = map ? [...map.keys()] : ids
  m.editable(objects)
  const all = []
  for (const id of objects)
    m.withObject(id, (g, attr, t) => {
      if (['TessellateObjects', 'ExtractRenderMesh'].includes(cmd)) {
        if (
          !(
            g instanceof m.r.Brep ||
            g instanceof m.r.Surface ||
            g instanceof m.r.Extrusion ||
            g instanceof m.r.SubD
          )
        )
          throw Error('Selecciona una superfície, polisuperfície, extrusió o SubD.')
        all.push(m.checkId(m.objects.addMesh(meshFromBuffers(m, geometryFor(m, id), t), attr)))
        return
      }
      if (!(g instanceof m.r.Mesh)) throw Error('Selecciona una malla poligonal.')
      const d = topology(g, t),
        index = d.rows.map((_, i) => i)
      if (cmd === 'SplitDisjointMesh') {
        const sets = parts(d.rows, d.geo)
        if (sets.length < 2) throw Error('La malla consta d’una sola part.')
        const pieces = sets.map((part) => subset(g, d.rows, part, t))
        all.push(setShape(m, id, attr, pieces[0]))
        for (const p of pieces.slice(1)) all.push(m.checkId(m.objects.addMesh(p, attr)))
        return
      }
      if (cmd === 'UnifyMeshNormals') {
        const rows = oriented(d)
        all.push(setShape(m, id, attr, subset(g, rows, index, t)))
        return
      }
      if (cmd === 'TriangulateNonPlanarQuads') {
        const mesh = t(g.duplicate()),
          f = t(mesh.faces())
        if (!f.convertNonPlanarQuadsToTriangles(m.settings.modelAbsoluteTolerance, Math.PI / 180, 1))
          throw Error('La malla no té cares quadrangulars fora de tolerància.')
        t(mesh.normals()).computeNormals()
        all.push(setShape(m, id, attr, mesh))
        return
      }
      if (['FillMeshHole', 'FillMeshHoles', 'DupMeshHoleBoundary'].includes(cmd)) {
        const rings = loops(d)
        if (!rings.length) throw Error('La malla no té forats.')
        const picked = cmd === 'FillMeshHoles' ? rings : [nearestRing(rings, d.points, args[0])]
        if (cmd === 'DupMeshHoleBoundary') {
          const pts = picked[0].map((i) => d.points[i])
          all.push(m.checkId(m.objects.addPolyline([...pts, pts[0]], attr)))
          return
        }
        const mesh = t(g.duplicate()),
          f = t(mesh.faces())
        for (const ring of picked) fillRing(ring, d.points, f, m.settings.modelAbsoluteTolerance)
        t(mesh.normals()).computeNormals()
        if (!mesh.isValid) throw Error('La triangulació resultant és invàlida.')
        all.push(setShape(m, id, attr, mesh))
        return
      }
      let sel
      if (cmd === 'ExtractMeshFaces' || cmd === 'ExtractMeshPart') {
        sel = new Set(parseFaceIndices(map ? map.get(id) : args[0], d.rows.length))
        if (cmd === 'ExtractMeshPart')
          sel = new Set(
            parts(d.rows, d.welded, true)
              .filter((gr) => gr.some((i) => sel.has(i)))
              .flat(),
          )
      } else if (cmd === 'ExtractDuplicateMeshFaces') {
        const seen = new Set()
        sel = new Set(
          index.filter((i) => {
            const key = d.rows[i]
              .map((v) => d.canonical[v])
              .sort((a, b) => a - b)
              .join('/')
            if (seen.has(key)) return true
            seen.add(key)
            return false
          }),
        )
      } else if (cmd === 'ExtractMeshFacesByArea') {
        const [min, max] = args
        if (!(min >= 0 && max >= min)) throw Error('Interval d’àrees invàlid.')
        const area = (a, b, c) => Math.hypot(...V.cross(V.sub(b, a), V.sub(c, a))) / 2
        sel = new Set(
          index.filter((i) => {
            const p = d.rows[i].map((v) => d.points[v]),
              s = area(p[0], p[1], p[2]) + (p.length === 4 ? area(p[0], p[2], p[3]) : 0)
            return s >= min && s <= max
          }),
        )
      } else throw Error('Ordre de malla desconeguda.')
      all.push(...separate(m, id, attr, g, d, sel, t))
    })
  return all
}

export {topology as meshTopology,subset as faceSubset,setShape as replaceMesh,separate as separateFaces}
