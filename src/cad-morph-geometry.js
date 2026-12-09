import { V } from './math.js'
import { fitGoldSurface } from './gold-sporph-surface.js'
import { curveBreakpoints } from './graph-curves.js'
import { gridSurface } from './cad-network-surfaces.js'
import { asBoundary } from './cad-intersections.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
const point = (p) => [p.X, p.Y, p.Z],
  mix = (a, b, f) => a.map((n, i) => n + (b[i] - n) * f),
  at = (q, u) =>
    q.length === 1
      ? q[0]
      : at(
          q.slice(1).map((x, i) => mix(q[i], x, u)),
          u,
        )
function homogeneous(value, map) {
  const w = value[3]
  return [...map(value.slice(0, 3).map((v) => v / w)).map((n) => n * w), w]
}
export function refitCurve(r, c, map, keep, tol, t) {
  if (keep) {
    const n = t(c.toNurbsCurve()),
      cv = t(n.points())
    for (let i = 0; i < cv.count; i++) cv.set(i, homogeneous(cv.get(i), map))
    return n
  }
  const cuts = curveBreakpoints(c),
    out = [],
    ends = [cuts[0]],
    f = (u) => map(c.pointAt(u))
  function segment(a, b, depth) {
    if (out.length > 4096)
      throw Error('La corba deformada necessita massa trams per a la tolerància del document.')
    const h = b - a,
      e = h * 1e-5,
      p = f(a),
      q = f(b),
      L = V.mul(V.sub(f(a + e), p), h / (3 * e)),
      R = V.mul(V.sub(q, f(b - e)), h / (3 * e)),
      controls = [p, V.add(p, L), V.sub(q, R), q]
    if ([0.2, 0.4, 0.6, 0.8].some((s) => V.dist(at(controls, s), f(a + h * s)) > tol * 0.4)) {
      if (depth >= 14) throw Error('No s’ha assolit la tolerància de deformació.')
      const mid = (a + b) / 2
      segment(a, mid, depth + 1)
      segment(mid, b, depth + 1)
    } else {
      out.push(controls)
      ends.push(b)
    }
  }
  for (let i = 1; i < cuts.length; i++) segment(cuts[i - 1], cuts[i], 0)
  const cv = [...out[0], ...out.slice(1).flatMap((x) => x.slice(1))],
    n = t(new r.NurbsCurve(3, false, 4, cv.length)),
    P = t(n.points()),
    K = t(n.knots())
  cv.forEach((p, i) => P.set(i, [...p, 1]))
  let j = 0
  for (const v of ends) for (let i = 0; i < 3; i++) K.set(j++, v)
  if (!n.isValid) throw Error('La corba deformada no és vàlida.')
  return n
}
export function refitSurface(r, s, map, keep, tol, t) {
  if (keep) {
    const n = t(s.toNurbsSurface()),
      cv = t(n.points())
    for (let i = 0; i < cv.countU; i++)
      for (let j = 0; j < cv.countV; j++) cv.set(i, j, homogeneous(cv.get(i, j), map))
    return n
  }
  const U = s.domain(0),
    W = s.domain(1),
    v = (a, i, n) => a[0] + ((a[1] - a[0]) * i) / (n - 1),
    point = (u, w) => map(s.pointAt(u, w))
  for (const count of [4, 7, 13, 25, 49]) {
    const pts = Array.from({ length: count }, (_, i) =>
        Array.from({ length: count }, (_, j) => point(v(U, i, count), v(W, j, count))),
      ).flat(),
      n = gridSurface(r, count, count, pts, { degreeu: 3, degreev: 3 }, true, t)
    n.setDomain(0, U)
    n.setDomain(1, W)
    let err = 0
    for (let i = 0; i < count - 1 && err <= tol * 0.38; i++)
      for (let j = 0; j < count - 1 && err <= tol * 0.38; j++)
        for (const [a, b] of [
          [0.5, 0.5],
          [0.25, 0.75],
          [0.75, 0.25],
          [0, 0.5],
          [0.5, 0],
          [1, 0.5],
          [0.5, 1],
        ]) {
          const u = v(U, i + a, count),
            w = v(W, j + b, count)
          err = Math.max(err, V.dist(n.pointAt(u, w), point(u, w)))
        }
    if (err <= tol * 0.38) return n
  }
  // A circular seam or an original section knot may fall between uniform samples.
  // Fit within the original parameter spans so unchanged UV trims stay on the surface.
  const nurbs=t(s.toNurbsSurface()), domains=[U,W], middle=[0,1].map(i=>{
    const a=nurbs.domain(i);return (a[0]+a[1])*.5
  })
  const cuts=[t(nurbs.knotsU()),t(nurbs.knotsV())].map((knots,axis)=>{
    const [lo,hi]=domains[axis], values=[lo,hi]
    for(const knot of new Set(knots.toList())){
      const uv=[...middle];uv[axis]=knot
      const [ok,u,v]=s.getSurfaceParameterFromNurbsFormParameter(...uv), mapped=axis?v:u
      if(ok && mapped>lo && mapped<hi)values.push(mapped)
    }
    return [...new Set(values)].sort((a,b)=>a-b)
  })
  return fitGoldSurface(r,cuts,point,tol*.8,t)
}
export function mapBrep(m, g, vertexMap, edgeMap, surfaceMap, t) {
  const old = asBoundary(m, g, t),
    source = toNewKernel(m, old, t),
    oldE = t(old.edges()),
    oldF = t(old.faces())
  return nativeTopology(
    m,
    source,
    vertexMap,
    (ed, i) => toNewKernel(m, edgeMap(t(oldE.get(i)), i, t), t),
    (f, i) => toNewKernel(m, surfaceMap(t(oldF.get(i)), i, t), t),
    t,
  )
}
export function nativeTopology(m, source, vertexMap, edgeMap, surfaceMap, t) {
  const k = m.subdKernel,
    dest = t(new k.Brep()),
    vertices = t(source.vertices),
    edges = t(source.edges),
    faces = t(source.faces),
    Vx = t(dest.vertices),
    Ex = t(dest.edges),
    Fx = t(dest.faces),
    Lx = t(dest.loops),
    Tx = t(dest.trims),
    tol = m.settings.modelAbsoluteTolerance
  for (let i = 0; i < vertices.count; i++) {
    const v = t(vertices.get(i)),
      p = vertexMap(point(v.location))
    t(Vx.add(new k.Point3d(...p), tol))
  }
  for (let i = 0; i < edges.count; i++) {
    const orig = t(edges.get(i)),
      c = edgeMap(orig, i),
      id = dest.addEdgeCurve(c),
      a = t(orig.startVertex).vertexIndex,
      b = t(orig.endVertex).vertexIndex
    t(Ex.add(t(Vx.get(a)), t(Vx.get(b)), id, tol))
  }
  for (let i = 0; i < faces.count; i++) {
    const sourceFace = t(faces.get(i)),
      s = surfaceMap(sourceFace, i),
      f = t(Fx.add(dest.addSurface(s)))
    f.orientationIsReversed = sourceFace.orientationIsReversed
    const ls = t(sourceFace.loops)
    for (let j = 0; j < ls.count; j++) {
      const srcLoop = t(ls.get(j)),
        l = t(Lx.add(srcLoop.loopType, f)),
        rs = t(srcLoop.trims)
      for (let z = 0; z < rs.count; z++) {
        const tr = t(rs.get(z)),
          c = t(tr.duplicateCurve()),
          ed = t(tr.edge),
          i2 = dest.addTrimCurve(c),
          trim = ed
            ? t(Tx.add(t(Ex.get(ed.edgeIndex)), tr.isReversed(), l, i2))
            : t(Tx.addSingularTrim(t(Vx.get(t(tr.startVertex).vertexIndex)), l, tr.isoStatus, i2))
        if (!trim) throw Error('No s’ha pogut preservar el contorn del B-rep.')
        trim.setTolerances(tol, tol)
      }
    }
  }
  dest.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!dest.isValid || (source.isSolid && !dest.isSolid)) {
    const diag = dest.isValidWithLog?.()
    throw Error(
      'La deformació no manté una frontera vàlida. ' +
        (Array.isArray(diag) ? diag[1]?.slice(0, 180) : ''),
    )
  }
  return toEditorKernel(m, dest, t)
}
export function morphObject(m, g, map, keep, t) {
  const r = m.r,
    tol = m.settings.modelAbsoluteTolerance
  if (g instanceof r.Curve) return refitCurve(r, g, map, keep, tol, t)
  if (g instanceof r.Point) return t(new r.Point(map(g.location)))
  if (g instanceof r.PointCloud) {
    const q = t(g.duplicate())
    for (let i = 0; i < q.count; i++) {
      const v = t(q.get(i))
      v.location = map(v.location)
    }
    return q
  }
  if (g instanceof r.Mesh) {
    const q = t(g.duplicate()),
      vs = t(q.vertices())
    for (let i = 0; i < vs.count; i++) vs.set(i, map(vs.get(i)))
    t(q.normals()).computeNormals()
    return q
  }
  if (g instanceof r.SubD) {
    const k = m.subdKernel,
      q = toNewKernel(m, g, t),
      vs = t(q.vertices)
    for (const v of vs) {
      try {
        const p = map(point(v.controlNetPoint))
        if (!v.setControlNetPoint(new k.Point3d(...p), false))
          throw Error('No s’ha pogut deformar la gàbia SubD.')
      } finally {
        v.delete()
      }
    }
    q.clearEvaluationCache()
    return toEditorKernel(m, q, t)
  }
  if (g instanceof r.Brep || g instanceof r.Extrusion)
    return mapBrep(
      m,
      g,
      map,
      (c, i, t) => refitCurve(r, c, map, false, tol * 0.5, t),
      (s, i, t) => refitSurface(r, s, map, false, tol * 0.5, t),
      t,
    )
  if (g instanceof r.Surface) return refitSurface(r, g, map, keep, tol, t)
  throw Error('Aquest tipus d’objecte no admet deformació.')
}
