import { sphericalBoolean } from './cad-spherical-booleans.js'
import { V } from './math.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { asBoundary } from './cad-intersections.js'
import { parseFaceIndices } from './cad-face-tools.js'
import { ShapeUtils, Vector2 } from 'three'
import { triangleTree, modelTree, segmentClosest } from './cad-spatial-query.js'
import { splitTrees, nearestRegion, planeCutterTree } from './cad-cut-mesh.js'
const point = (p) => [p.X, p.Y, p.Z],
  key = (a, b) => (a < b ? a + '/' + b : b + '/' + a),
  normal = (pts) =>
    V.unit(
      pts.reduce(
        (n, p, i) => V.add(n, V.cross(V.sub(p, pts[0]), V.sub(pts[(i + 1) % pts.length], pts[0]))),
        [0, 0, 0],
      ),
    )
export function polyData(m, g, t) {
  const r = m.r
  if (g instanceof r.Mesh) {
    const v = t(g.vertices()),
      f = t(g.faces())
    return {
      mesh: true,
      pts: Array.from({ length: v.count }, (_, i) => v.get(i)),
      faces: Array.from({ length: f.count }, (_, i) => {
        const r = f.get(i)
        if (r[3] === r[2]) r.pop()
        return [r]
      }),
    }
  }
  const b = asBoundary(m, g, t)
  if (!b) throw Error('Selecciona una polisuperfície de cares planes.')
  const k = m.subdKernel,
    src = toNewKernel(m, b, t),
    fs = t(src.faces),
    v = t(src.vertices),
    pts = Array.from({ length: v.count }, (_, i) => point(t(v.get(i)).location)),
    faces = []
  for (let i = 0; i < fs.count; i++) {
    const f = t(fs.get(i))
    if (!f.isPlanar(m.settings.modelAbsoluteTolerance * 0.05))
      throw Error('Aquesta operació requereix cares planes.')
    const loops = [],
      ls = t(f.loops)
    for (let j = 0; j < ls.count; j++) {
      const l = t(ls.get(j)),
        tr = t(l.trims),
        row = []
      for (let h = 0; h < tr.count; h++) {
        const trim = t(tr.get(h)),
          ed = t(trim.edge)
        if (!ed) throw Error('El contorn inclou una aresta singular.')
        if (ed.isLinear(m.settings.modelAbsoluteTolerance * 0.05)) {
          row.push(t(trim.startVertex).vertexIndex)
          continue
        }
        const result = ed.tryGetPolyline()
        if (!result[0]) throw Error('Aquest mode necessita contorns d’arestes rectes.')
        const line = t(result[1]),
          pv = line.toArray().map(point)
        if (trim.isReversed()) pv.reverse()
        for (const p of pv.slice(0, -1)) {
          let ix = pts.findIndex((q) => V.dist(p, q) < m.settings.modelAbsoluteTolerance * 0.01)
          if (ix < 0) ix = pts.push(p) - 1
          row.push(ix)
        }
      }
      if (l.loopType.value === k.BrepLoopType.Outer.value) loops.unshift(row)
      else loops.push(row)
    }
    if (f.orientationIsReversed) loops.forEach((e) => e.reverse())
    faces.push(loops)
  }
  return { pts, faces }
}
export function planarBrep(m, data, t) {
  const r = m.subdKernel,
    { pts, faces } = data,
    b = t(new r.Brep()),
    vs = t(b.vertices),
    es = t(b.edges),
    fs = t(b.faces),
    ls = t(b.loops),
    ts = t(b.trims),
    P = (p) => new r.Point3d(...p),
    D = (p) => new r.Vector3d(...p),
    vertices = new Map(),
    edges = new Map(),
    tol = m.settings.modelAbsoluteTolerance * 0.01
  for (const loops of faces)
    for (const row of loops)
      for (const id of row)
        if (!vertices.has(id)) vertices.set(id, t(vs.add(P(pts[id]), tol)).vertexIndex)
  for (const loops of faces) {
    const data = loops[0].map((i) => pts[i]),
      o = data[0],
      n = normal(data),
      x = V.unit(V.sub(data[1], o)),
      y = V.cross(n, x),
      uv = (p) => [V.dot(V.sub(p, o), x), V.dot(V.sub(p, o), y)],
      projected = loops.flatMap((row) => row.map((i) => uv(pts[i]))),
      u = projected.map((p) => p[0]),
      v = projected.map((p) => p[1]),
      range = (a) => new r.Interval(Math.min(...a), Math.max(...a)),
      plane = new r.Plane(P(o), D(x), D(y)),
      surface = t(new r.PlaneSurface(plane, range(u), range(v))),
      sid = b.addSurface(surface),
      face = t(fs.add(sid))
    for (const [j, row] of loops.entries()) {
      const l = t(ls.add(j ? r.BrepLoopType.Inner : r.BrepLoopType.Outer, face))
      for (let i = 0; i < row.length; i++) {
        const a = row[i],
          e = row[(i + 1) % row.length],
          k = key(a, e)
        if (!edges.has(k)) {
          const c = t(new r.LineCurve(P(pts[a]), P(pts[e]))),
            idx = b.addEdgeCurve(c),
            edge = t(es.add(t(vs.get(vertices.get(a))), t(vs.get(vertices.get(e))), idx, tol))
          edges.set(k, { index: edge.edgeIndex, a })
        }
        const rec = edges.get(k),
          pa = uv(pts[a]),
          pe = uv(pts[e]),
          c = t(new r.LineCurve(P([...pa, 0]), P([...pe, 0])))
        c.changeDimension(2)
        const id = b.addTrimCurve(c)
        const trim = t(ts.add(t(es.get(rec.index)), rec.a !== a, l, id))
        if (!trim) throw Error('No s’ha pogut construir una retallada plana.')
        trim.setTolerances(tol, tol)
      }
    }
  }
  b.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!b.isValid) {
    const log = b.isValidWithLog?.()
    throw Error(
      'La topologia plana resultant no és vàlida. ' + (Array.isArray(log) ? log[1]?.slice(0, 180) : ''),
    )
  }
  return toEditorKernel(m, b, t)
}
export function triangulate(data, loops) {
  const pts = data.pts,
    o = pts[loops[0][0]],
    n = normal(loops[0].map((i) => pts[i])),
    x = V.unit(V.sub(pts[loops[0][1]], o)),
    y = V.cross(n, x),
    flat = loops.map((row) =>
      row.map((i) => new Vector2(V.dot(V.sub(pts[i], o), x), V.dot(V.sub(pts[i], o), y))),
    ),
    indices = loops.flat()
  return ShapeUtils.triangulateShape(flat[0], flat.slice(1)).map((r) => {
    const q = r.map((i) => indices[i])
    if (V.dot(normal(q.map((i) => pts[i])), n) < 0) q.reverse()
    return q
  })
}
export function meshFromPoly(m, data, t) {
  const r = m.r,
    g = t(new r.Mesh()),
    vs = t(g.vertices()),
    fs = t(g.faces()),
    used = new Map(),
    idx = (i) => {
      if (!used.has(i)) used.set(i, vs.add(...data.pts[i]))
      return used.get(i)
    }
  for (const loops of data.faces) {
    const r = loops[0]
    if (loops.length === 1 && r.length === 3) fs.addTriFace(...r.map(idx))
    else if (loops.length === 1 && r.length === 4) fs.addQuadFace(...r.map(idx))
    else for (const f of triangulate(data, loops)) fs.addTriFace(...f.map(idx))
  }
  t(g.normals()).computeNormals()
  if (!g.isValid) throw Error('La malla resultant no és vàlida.')
  return g
}
function boundaryLoops(faces) {
  const left = new Map()
  for (const loops of faces)
    for (const row of loops)
      for (let i = 0; i < row.length; i++) {
        const a = row[i],
          b = row[(i + 1) % row.length],
          k = key(a, b)
        if (left.has(k)) {
          const prev = left.get(k)
          if (prev[0] === a) throw Error('Les cares comparteixen una aresta amb sentit inconsistent.')
          left.delete(k)
        } else left.set(k, [a, b])
      }
  const next = new Map()
  for (const [a, b] of left.values()) {
    if (next.has(a)) throw Error('El contorn té una bifurcació no manifold.')
    next.set(a, b)
  }
  const out = []
  while (next.size) {
    const a = next.keys().next().value
    let i = a
    const r = []
    do {
      r.push(i)
      const j = next.get(i)
      if (j === undefined) throw Error('Contorn incomplet.')
      next.delete(i)
      i = j
    } while (i !== a)
    if (r.length >= 3) out.push(r)
  }
  return out
}
const dot = V.dot
function frames(d) {
  return d.faces.map((ls) => {
    const points = ls[0].map((i) => d.pts[i]),
      n = normal(points)
    return { n, o: points[0] }
  })
}
export function mergeFaces(data, selected = null, tol = 1e-7) {
  const groups = Array.from({ length: data.faces.length }, (_, i) => i),
    root = (i) => {
      while (groups[i] !== i) i = groups[i]
      return i
    },
    edges = new Map(),
    plane = frames(data)
  let merged = 0
  data.faces.forEach((loops, i) =>
    loops.forEach((row) =>
      row.forEach((a, j) => {
        const b = row[(j + 1) % row.length],
          k = key(a, b),
          old = edges.get(k)
        if (old === undefined) {
          edges.set(k, i)
          return
        }
        if (selected && (!selected.has(i) || !selected.has(old))) return
        if (
          dot(plane[i].n, plane[old].n) > 1 - 1e-9 &&
          Math.abs(dot(V.sub(plane[i].o, plane[old].o), plane[i].n)) < tol &&
          root(i) !== root(old)
        ) {
          groups[root(i)] = root(old)
          merged++
        }
      }),
    ),
  )
  const all = new Map()
  groups.forEach((_, i) => {
    const r = root(i)
    if (!all.has(r)) all.set(r, [])
    all.get(r).push(i)
  })
  const faces = []
  for (const list of all.values()) {
    if (list.length === 1) {
      faces.push(data.faces[list[0]])
      continue
    }
    const rings = boundaryLoops(list.map((i) => data.faces[i])),
      n = plane[list[0]].n,
      outer = rings.filter((r) => dot(normal(r.map((i) => data.pts[i])), n) > 0),
      inner = rings.filter((r) => dot(normal(r.map((i) => data.pts[i])), n) < 0)
    if (outer.length !== 1) throw Error('Les cares no formen una regió plana connectada simple.')
    faces.push([outer[0], ...inner])
  }
  return { ...data, faces, merged }
}
const choose = { type: 'faces', label: 'Clica les cares o indica’n els índexs i prem Retorn' },
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  p = (label) => ({ type: 'point', label }),
  hit = (label) => ({ type: 'hit', label }),
  ref = { type: 'objects', label: 'Selecciona el segon conjunt de sòlids i prem Retorn' },
  cad = (label, spec = [], min = 1) => [label, 'Sòlids', spec, min]
export const polyCommands = {
  SplitFace: cad('Divideix una cara dibuixant una polilínia', [
    choose,
    { type: 'polyline', label: 'Punts sobre la cara; Retorn per dividir' },
  ]),
  PlanarUnion: cad('Unió de superfícies planes', [], 2),
  PlanarIntersection: cad('Intersecció de superfícies planes', [], 2),
  PlanarDifference: cad('Resta de superfícies planes', [], 2),
  MergeAllCoplanarFaces: cad('Fusiona totes les cares coplanàries'),
  MergeCoplanarFace: cad('Fusiona les cares coplanàries seleccionades', [choose]),
  Cap: cad('Tapa els contorns nus plans'),
  PushPull: cad('Empeny o estira la cara plana', [choose, n('Distància al llarg de la normal')]),
  MoveFace: cad('Mou cares conservant els plans adjacents', [
    choose,
    p('Punt base'),
    p('Punt de destinació'),
  ]),
  MoveFaceToBoundary: cad('Mou la cara fins al límit', [choose, hit('Clica el límit de destinació')]),
  Inset: cad('Insereix un contorn a la cara', [choose, n('Distància interior')]),
  SolidUnion: cad('Unió de sòlids', [], 2),
  SolidDifference: cad('Diferència de dos conjunts de sòlids', [ref]),
  SolidIntersection: cad('Intersecció de dos conjunts de sòlids', [ref]),
  SolidSplit: cad('Divideix sòlids amb sòlids', [ref]),
}
export const polyVariants = {
  'pushpull pause enter': 'PushPull',
  'moveface pause toboundary': 'MoveFaceToBoundary',
  booleanunion: 'SolidUnion',
  booleandifference: 'SolidDifference',
  booleanintersection: 'SolidIntersection',
  booleansplit: 'SolidSplit',
}
export function polyOption(cmd, s) {
  if (!Object.hasOwn(polyCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    ((cmd.startsWith('Solid') || cmd.startsWith('Planar')) &&
      key === 'deleteinput' &&
      ['yes', 'no'].includes(value)) ||
    (cmd === 'Inset' && key === 'mode' && ['single', 'group'].includes(value)) ||
    (cmd === 'Inset' && key === 'split' && ['yes', 'no'].includes(value))
  )
    return { key, value }
  throw Error('Opció de sòlids no admesa.')
}
function moved(data, set, delta, tol) {
  const all = frames(data),
    touched = new Set([...set].flatMap((i) => data.faces[i].flat())),
    pts = [...data.pts]
  for (const i of touched) {
    const constraints = []
    for (let j = 0; j < data.faces.length; j++)
      if (data.faces[j].some((r) => r.includes(i))) {
        const n = all[j].n,
          amount = set.has(j) ? dot(delta, n) : 0
        if (
          !constraints.some(
            (e) => Math.abs(dot(n, e.n)) > 1 - 1e-11 && Math.abs(amount - dot(n, e.n) * e.amount) < tol,
          )
        )
          constraints.push({ n, amount })
      }
    let displacement = [...delta]
    for (let k = 0; k < 80; k++) {
      let err = 0
      for (const { n, amount } of constraints) {
        const diff = amount - dot(displacement, n)
        displacement = V.add(displacement, V.mul(n, diff))
        err = Math.max(err, Math.abs(diff))
      }
      if (err < tol * 0.01) break
    }
    if (constraints.some((c) => Math.abs(dot(displacement, c.n) - c.amount) > tol))
      throw Error('El desplaçament entra en conflicte amb els plans adjacents.')
    pts[i] = V.add(pts[i], displacement)
  }
  const out = { ...data, pts }
  if (frames(out).some((f, i) => dot(f.n, all[i].n) <= 0))
    throw Error('El desplaçament inverteix una cara adjacent.')
  return out
}
function offsetFace(d, r, dist, tol) {
  const pts = r.map((i) => d.pts[i]),
    n = normal(pts),
    out = [],
    corners = r
      .map((_, i) => i)
      .filter(
        (i) =>
          Math.hypot(
            ...V.cross(
              V.unit(V.sub(pts[i], pts[(i + r.length - 1) % r.length])),
              V.unit(V.sub(pts[(i + 1) % r.length], pts[i])),
            ),
          ) > 1e-8,
      )
  if (corners.length < 3) throw Error('La cara és degenerada.')
  if (corners.length < r.length) {
    const inner = offsetFace(
        d,
        corners.map((i) => r[i]),
        dist,
        tol,
      ),
      res = Array(r.length)
    for (let ci = 0; ci < corners.length; ci++) {
      const a = corners[ci],
        b = corners[(ci + 1) % corners.length],
        A = inner[ci],
        B = inner[(ci + 1) % inner.length]
      let j = a
      while (j !== b) {
        res[j] = V.add(A, V.mul(V.sub(B, A), V.dist(pts[j], pts[a]) / V.dist(pts[b], pts[a])))
        j = (j + 1) % r.length
      }
    }
    return res
  }
  for (let i = 0; i < r.length; i++) {
    const p = pts[i],
      a = V.unit(V.sub(p, pts[(i + r.length - 1) % r.length])),
      b = V.unit(V.sub(pts[(i + 1) % r.length], p)),
      in0 = V.cross(n, a),
      in1 = V.cross(n, b),
      den = 1 + dot(in0, in1)
    if (den < tol * 0.001 || dot(V.cross(a, b), n) < -1e-8)
      throw Error('L’offset d’aquesta cara còncava requereix resoldre canvis de topologia.')
    out.push(V.add(p, V.mul(V.add(in0, in1), dist / den)))
  }
  if (
    dot(normal(out), n) <= 0 ||
    out.some(
      (p, i) =>
        dot(V.sub(out[(i + 1) % r.length], p), V.sub(pts[(i + 1) % r.length], pts[i])) <= tol * tol,
    )
  )
    throw Error('La distància elimina la cara interior.')
  return out
}
function centerAbout(data) {
  const points = data.flatMap((d) => d.pts),
    min = points.reduce((a, b) => a.map((n, i) => Math.min(n, b[i]))),
    max = points.reduce((a, b) => a.map((n, i) => Math.max(n, b[i]))),
    o = V.mul(V.add(min, max), 0.5),
    span = Math.max(...V.sub(max, min))
  return { o, span }
}
export function clipPlanarSolid(m, module, data, normal, origin, lo, hi, t) {
  const { o, span } = centerAbout([data]), tolerance = m.settings.modelAbsoluteTolerance
  if (!(span > 0) || span * 2e-7 > tolerance)
    throw Error('L’escala de la geometria és excessiva per a la tolerància del document.')
  const mesh = new module.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(data.pts.flatMap(p => V.mul(V.sub(p, o), 1 / span))),
    triVerts: new Uint32Array(data.faces.flatMap(loops => triangulate(data, loops)).flat()),
  })
  mesh.merge()
  const solid = t(module.Manifold.ofMesh(mesh))
  if (solid.status() !== 'NoError') throw Error('L’objecte no és un sòlid manifold orientat.')
  const d = V.dot(normal, V.sub(origin, o)), lower = t(solid.trimByPlane(normal, (d + lo) / span))
  const clipped = t(lower.trimByPlane(V.mul(normal, -1), -(d + hi) / span))
  if (clipped.status() !== 'NoError') throw Error('El tall no ha produït un sòlid vàlid.')
  if (clipped.isEmpty()) return []
  return clipped.decompose().map(piece => {
    t(piece)
    const {vertProperties,triVerts,numProp} = piece.getMesh()
    const pts = Array.from({length:vertProperties.length / numProp}, (_, i) =>
      V.add(o, V.mul(Array.from(vertProperties.slice(i * numProp, i * numProp + 3)), span)))
    const faces = Array.from({length:triVerts.length / 3}, (_, i) => [[...triVerts.slice(i * 3, i * 3 + 3)]])
    return data.mesh ? meshFromPoly(m, {pts,faces}, t)
      : planarBrep(m, mergeFaces({pts,faces}, null, tolerance * 0.1), t)
  })
}
function boolean(m, module, cmd, ids, args, opts, t) {
  const second = args[0] || [],
    target = [...new Set([...ids, ...second])],
    data = target.map((id) =>
      m.withObject(id, (g, a, s) => {
        if (!g.isSolid) throw Error('Tria objectes sòlids tancats.')
        return polyData(m, g, s)
      }),
    ),
    { o, span } = centerAbout(data),
    tol = m.settings.modelAbsoluteTolerance
  if (!(span > 0) || span * 2e-7 > tol)
    throw Error('L’escala de la geometria és excessiva per a la tolerància del document.')
  const solids = data.map((q) => {
      const verts = q.pts.flatMap((p) => V.mul(V.sub(p, o), 1 / span)),
        indices = q.faces.flatMap((ls) => triangulate(q, ls)).flat(),
        mesh = new module.Mesh({
          numProp: 3,
          vertProperties: new Float32Array(verts),
          triVerts: new Uint32Array(indices),
        })
      mesh.merge()
      const s = t(module.Manifold.ofMesh(mesh))
      if (s.status() !== 'NoError') throw Error('L’objecte no és un sòlid manifold orientat.')
      return s
    }),
    map = new Map(target.map((id, i) => [id, solids[i]])),
    union = (ids) =>
      ids.length === 1 ? map.get(ids[0]) : t(module.Manifold.union(ids.map((id) => map.get(id)))),
    A = union(ids),
    B = second.length ? union(second) : null,
    results =
      cmd === 'SolidUnion'
        ? [A]
        : cmd === 'SolidIntersection'
          ? [t(A.intersect(B))]
          : cmd === 'SolidDifference'
            ? [t(A.subtract(B))]
            : [t(A.subtract(B)), t(A.intersect(B))],
    out = []
  for (const solid of results) {
    if (solid.status() !== 'NoError') throw Error('La booleana del sòlid ha fallat.')
    if (solid.isEmpty()) continue
    const parts = solid.decompose()
    for (const piece of parts) {
      t(piece)
      const mesh = piece.getMesh(),
        verts = mesh.vertProperties,
        ix = mesh.triVerts,
        pts = Array.from({ length: verts.length / mesh.numProp }, (_, i) =>
          V.add(o, V.mul(Array.from(verts.slice(i * mesh.numProp, i * mesh.numProp + 3)), span)),
        ),
        faces = Array.from({ length: ix.length / 3 }, (_, i) => [
          [ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]],
        ]),
        merged = mergeFaces({ pts, faces }, null, tol * 0.1),
        b = planarBrep(m, merged, t)
      if (!b.isSolid) throw Error('La booleana no ha retornat un sòlid tancat.')
      out.push(m.checkId(m.objects.addBrep(b, t(t(m.objects.findId(ids[0])).attributes()))))
    }
  }
  if (opts.deleteinput !== 'no')
    for (const id of cmd === 'SolidSplit' ? ids : target) m.objects.delete(id)
  return out
}
export function executePoly(m, module, cmd, ids, args, opts = {}) {
  const tol = m.settings.modelAbsoluteTolerance
  if (cmd.startsWith('Planar'))
    return m.withObject(ids[0], (g, a, t) => planarBoolean(m, module, cmd, ids, opts, a, t))
  if (cmd.startsWith('Solid'))
    return m.withObject(ids[0], (g, a, t) => {
      m.editable([...ids, ...(args[0] || [])])
      return sphericalBoolean(m, cmd, ids, args, opts, t) ?? boolean(m, module, cmd, ids, args, opts, t)
    })
  const targets = args[0] instanceof Map ? [...args[0].keys()] : ids
  m.editable(targets)
  const out = []
  for (const id of targets)
    m.withObject(id, (g, a, t) => {
      let data = polyData(m, g, t)
      const sel = [
        'MergeCoplanarFace',
        'PushPull',
        'MoveFace',
        'MoveFaceToBoundary',
        'Inset',
        'SplitFace',
      ].includes(cmd)
        ? new Set(
            parseFaceIndices(args[0] instanceof Map ? args[0].get(id) : args[0], data.faces.length),
          )
        : null
      if (cmd === 'Cap') {
        const loops = boundaryLoops(data.faces).map((r) => [...r].reverse())
        if (!loops.length) throw Error('No hi ha cap contorn nu per tapar.')
        data.faces.push(...capFaces(data.pts, loops, tol))
      } else if (cmd === 'SplitFace') {
        if (sel.size !== 1) throw Error('Selecciona una única cara.')
        data = drawFaceSplit(data, [...sel][0], args[1], tol)
      } else if (cmd.startsWith('Merge')) {
        if (sel && sel.size < 2) throw Error('Selecciona dues cares coplanàries adjacents.')
        data = mergeFaces(data, sel, tol)
        if (!data.merged) throw Error('Les cares no tenen cap aresta coplanària per fusionar.')
      } else if (cmd === 'Inset') {
        const dist = args[1]
        if (!(dist > 0)) throw Error('La distància interior ha de ser positiva.')
        if (sel.size > 1 && opts.mode !== 'single')
          throw Error('Per a diverses cares selecciona Mode=Single.')
        const add = []
        for (const i of sel) {
          const [row, ...holes] = data.faces[i]
          if (holes.length) throw Error('Selecciona una cara sense forats.')
          const ins = offsetFace(data, row, dist, tol)
          if (opts.split === 'no') {
            out.push(m.checkId(m.objects.addPolyline([...ins, ins[0]], a)))
            continue
          }
          const js = ins.map((p) => data.pts.push(p) - 1)
          data.faces[i] = [js]
          for (let j = 0; j < row.length; j++)
            add.push([[row[j], row[(j + 1) % row.length], js[(j + 1) % row.length], js[j]]])
        }
        if (opts.split === 'no') return
        data.faces.push(...add)
      } else {
        const plane = frames(data)[[...sel][0]],
          delta =
            cmd === 'PushPull'
              ? V.mul(plane.n, args[1])
              : cmd === 'MoveFace'
                ? V.sub(args[2], args[1])
                : V.mul(plane.n, dot(V.sub(args[1].p, plane.o), plane.n))
        data = cmd === 'PushPull' ? pushed(data, sel, delta, tol) : moved(data, sel, delta, tol)
      }
      const output = data.mesh ? meshFromPoly(m, data, t) : planarBrep(m, data, t)
      m.objects.delete(id)
      out.push(m.checkId(m.objects.add(output, a)))
    })
  return out
}
function faceFrame(pts, row) {
  const o = pts[row[0]],
    z = normal(row.map((i) => pts[i])),
    x = V.unit(V.sub(pts[row[1]], o)),
    y = V.cross(z, x)
  return {
    o,
    z,
    uv: (p) => [dot(V.sub(p, o), x), dot(V.sub(p, o), y)],
    point: (p) => V.add(o, V.add(V.mul(x, p[0]), V.mul(y, p[1]))),
  }
}
function inside(p, row) {
  let yes = false
  for (let i = 0, j = row.length - 1; i < row.length; j = i++) {
    const a = row[i],
      b = row[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      yes = !yes
  }
  return yes
}
function capFaces(points, rings, tol) {
  const sets = []
  for (const row of rings) {
    const f = faceFrame(points, row),
      p = row.map((i) => points[i])
    if (p.some((a) => Math.abs(dot(V.sub(a, f.o), f.z)) > tol))
      throw Error('Almenys un contorn nu no és pla.')
    let set = sets.find(
      (s) => Math.abs(dot(s.f.z, f.z)) > 1 - 1e-9 && Math.abs(dot(V.sub(s.f.o, f.o), f.z)) < tol,
    )
    if (!set) {
      set = { f, rows: [] }
      sets.push(set)
    }
    set.rows.push(row)
  }
  const faces = []
  for (const { f, rows } of sets) {
    const regions = rows.map((row) => ({ row, xy: row.map((i) => f.uv(points[i])) }))
    for (const r of regions) r.depth = regions.filter((q) => q !== r && inside(r.xy[0], q.xy)).length
    for (const r of regions.filter((x) => x.depth % 2 === 0))
      faces.push([
        r.row,
        ...regions.filter((h) => h.depth === r.depth + 1 && inside(h.xy[0], r.xy)).map((h) => h.row),
      ])
  }
  return faces
}
function pushed(d, set, delta, tol) {
  const meta = frames(d),
    list = [...set],
    f = meta[list[0]]
  if (
    list.some((i) => dot(f.n, meta[i].n) < 1 - 1e-8 || Math.abs(dot(f.n, V.sub(meta[i].o, f.o))) > tol)
  )
    throw Error('Selecciona cares coplanàries per a aquest desplaçament.')
  let coplanarNeighbor = false
  const boundary = boundaryLoops(list.map((i) => d.faces[i])),
    edges = new Set(boundary.flatMap((row) => row.map((a, i) => key(a, row[(i + 1) % row.length]))))
  for (let i = 0; i < d.faces.length; i++)
    if (
      !set.has(i) &&
      Math.abs(dot(f.n, meta[i].n)) > 1 - 1e-8 &&
      d.faces[i].some((row) => row.some((a, j) => edges.has(key(a, row[(j + 1) % row.length]))))
    )
      coplanarNeighbor = true
  if (!coplanarNeighbor) return moved(d, set, delta, tol)
  if (Math.abs(dot(delta, f.n)) <= tol * 0.01) throw Error('El desplaçament és nul.')
  const pts = [...d.pts],
    ix = new Map(),
    move = (i) => {
      if (!ix.has(i)) ix.set(i, pts.push(V.add(pts[i], delta)) - 1)
      return ix.get(i)
    },
    faces = d.faces.map((ls, i) => (set.has(i) ? ls.map((row) => row.map(move)) : ls))
  for (const row of boundary)
    for (let j = 0; j < row.length; j++) {
      const a = row[j],
        b = row[(j + 1) % row.length]
      faces.push([[a, b, move(b), move(a)]])
    }
  return { ...d, pts, faces }
}
function polyTree(data, faces = data.faces) {
  return triangleTree({
    meshes: [{ position: data.pts.flat(), index: faces.flatMap((r) => triangulate(data, r)).flat() }],
  })
}
function ribbon(points, z, depth) {
  const position = [],
    index = []
  for (const p of points) position.push(...V.add(p, V.mul(z, depth)), ...V.sub(p, V.mul(z, depth)))
  for (let i = 1; i < points.length; i++) {
    const a = 2 * i - 2
    index.push(a, a + 1, a + 3, a, a + 3, a + 2)
  }
  return triangleTree({ meshes: [{ position, index }] })
}
function conform(d, tol) {
  const pts = [],
    map = d.pts.map((p) => {
      const old = pts.findIndex((q) => V.dist(q, p) <= tol * 0.05)
      return old < 0 ? pts.push(p) - 1 : old
    }),
    faces = d.faces.map((ls) => ls.map((row) => row.map((i) => map[i]))),
    active = [...new Set(faces.flat(2))]
  const cache = new Map(),
    con = (a, b) => {
      const k = key(a, b)
      if (!cache.has(k)) {
        const i = Math.min(a, b),
          j = Math.max(a, b)
        cache.set(
          k,
          [
            { q: i, s: 0 },
            ...active
              .filter((q) => q !== i && q !== j)
              .map((q) => ({ ...segmentClosest(pts[i], pts[j], pts[q], pts[q]), q }))
              .filter((h) => h.d <= tol * 0.03 && h.s > 1e-9 && h.s < 1 - 1e-9)
              .sort((p, q) => p.s - q.s),
            { q: j, s: 1 },
          ].map((v) => v.q),
        )
      }
      const list = cache.get(k)
      return (a < b ? list : [...list].reverse()).slice(0, -1)
    }
  return {
    ...d,
    pts,
    faces: faces.map((ls) => ls.map((row) => row.flatMap((a, j) => con(a, row[(j + 1) % row.length])))),
  }
}
function drawFaceSplit(d, which, points, tol) {
  const loops = d.faces[which],
    f = faceFrame(d.pts, loops[0]),
    proj = points.map((p) => f.point(f.uv(p))),
    depth = Math.max(tol * 50, 1),
    result = splitTrees(polyTree(d, [loops]), [ribbon(proj, f.z, depth)], tol),
    pts = [...d.pts, ...result.points],
    extra = result.groups.flatMap((group) =>
      mergeFaces({ pts: result.points, faces: group.map((r) => [r]) }, null, tol * 0.05).faces.map(
        (ls) => ls.map((row) => row.map((i) => i + d.pts.length)),
      ),
    )
  return conform(
    { ...d, pts, faces: [...d.faces.slice(0, which), ...extra, ...d.faces.slice(which + 1)] },
    tol,
  )
}
export function cutPlanarObject(m, id, g, cutters, pick, t, planes = []) {
  const tol = m.settings.modelAbsoluteTolerance,
    d = polyData(m, g, t),
    src = polyTree(d),
    targetFaces = frames(d),
    plane = targetFaces[0],
    flat = targetFaces.every(
      (v) =>
        Math.abs(dot(v.n, plane.n)) > 1 - 1e-9 && Math.abs(dot(V.sub(v.o, plane.o), plane.n)) <= tol,
    ),
    soup = cutters.map((c) =>
      m.withObject(c, (geom, a, own) => {
        if (geom instanceof m.r.Curve) {
          if (!flat) throw Error('Per tallar un sòlid amb una corba, utilitza una superfície de tall.')
          const poly = own(geom.tryGetPolyline())
          if (!poly) throw Error('Aquest tall de cares planes necessita una línia o polilínia.')
          const points = Array.from({ length: poly.count }, (_, i) => poly.get(i))
          if (points.some((p) => Math.abs(dot(V.sub(p, plane.o), plane.n)) > tol))
            throw Error('La corba de tall ha d’estar sobre la cara.')
          return ribbon(points, plane.n, Math.max(1, tol * 50))
        }
        if (geom instanceof m.r.Mesh) return modelTree(m, c)
        return polyTree(polyData(m, geom, own))
      }),
    ),
    q = splitTrees(src,[...soup,...planes.map(planeCutterTree)],tol),
    drop = pick ? nearestRegion(q, pick) : -1
  return q.groups
    .filter((_, i) => i !== drop)
    .map((group) => {
      const d = mergeFaces({ pts: q.points, faces: group.map((r) => [r]) }, null, tol * 0.05)
      return planarBrep(m, conform(d, tol), t)
    })
}
function planarBoolean(m, module, cmd, ids, opts, baseAttr, t) {
  if (ids.length !== 2) throw Error('Selecciona dues superfícies planes.')
  m.editable(ids)
  const data = ids.map((id) => m.withObject(id, (g, a, z) => polyData(m, g, z)))
  if (data.some((d) => d.faces.length !== 1 || d.mesh))
    throw Error('Tria dues superfícies planes individuals.')
  const f = faceFrame(data[0].pts, data[0].faces[0][0]),
    tol = m.settings.modelAbsoluteTolerance
  const cs = data.map((d) => {
    if (d.pts.some((p) => Math.abs(dot(V.sub(p, f.o), f.z)) > tol))
      throw Error('Les dues superfícies han de ser coplanàries.')
    const ls = d.faces[0].map((row) => row.map((i) => f.uv(d.pts[i])))
    return t(module.CrossSection.ofPolygons(ls, 'EvenOdd'))
  })
  const result = t(
      cmd === 'PlanarUnion'
        ? cs[0].add(cs[1])
        : cmd === 'PlanarDifference'
          ? cs[0].subtract(cs[1])
          : cs[0].intersect(cs[1]),
    ),
    out = []
  for (const part of result.decompose()) {
    t(part)
    const pts = [],
      rows = part.toPolygons().map((p) => p.map((a) => pts.push(f.point(a)) - 1))
    for (const ls of capFaces(pts, rows, tol)) {
      const b = planarBrep(m, { pts, faces: [ls] }, t)
      out.push(m.checkId(m.objects.addBrep(b, baseAttr)))
    }
  }
  if (opts.deleteinput !== 'no') ids.forEach((id) => m.objects.delete(id))
  return out
}
