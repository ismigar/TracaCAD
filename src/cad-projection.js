import { Triangle, Vector3 } from 'three'
import { V } from './math.js'
import { owned } from './model.js'
import { geometryFor } from './display.js'
import { nearestSurface } from './cad-curve-edit.js'
const refs = {
    type: 'objects',
    label: 'Selecciona les superfícies o malles de destinació i prem Retorn',
  },
  cfg = (label) => [label, 'Transformació', [refs], 1]
export const projectCommands = {
  Project: cfg('Projecta sobre superfícies i malles'),
  ProjectLoose: cfg('Projecta els punts de control'),
  Pull: cfg('Porta la geometria a la superfície més propera'),
  PullLoose: cfg('Porta els controls a la superfície més propera'),
}
export const projectVariants = { 'project loose=yes': 'ProjectLoose', 'pull loose': 'PullLoose' }
const vec = (p) => new Vector3(...p),
  xyz = (a) => a.toArray(),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x))
function rayHit(p, n, f) {
  const e1 = V.sub(f.b, f.a),
    e2 = V.sub(f.c, f.a),
    h = V.cross(n, e2),
    det = V.dot(e1, h)
  if (Math.abs(det) < 1e-15) return null
  const q = V.sub(p, f.a),
    u = V.dot(q, h) / det
  if (u < -1e-8 || u > 1 + 1e-8) return null
  const v = V.cross(q, e1),
    w = V.dot(n, v) / det
  if (w < -1e-8 || w + u > 1 + 1e-8) return null
  const d = V.dot(e2, v) / det
  return { p: V.add(p, V.mul(n, d)), d }
}
function solve3(a, b, c, q) {
  const det = V.dot(a, V.cross(b, c))
  if (Math.abs(det) < 1e-15) return null
  return [V.dot(q, V.cross(b, c)) / det, V.dot(a, V.cross(q, c)) / det, V.dot(a, V.cross(b, q)) / det]
}
function surfRay(s, p, n, seed, tol) {
  const near = nearestSurface(s, seed),
    ud = s.domain(0),
    vd = s.domain(1)
  let u = near.u,
    v = near.v,
    k = V.dot(V.sub(seed, p), n)
  for (let i = 0; i < 16; i++) {
    const at = s.pointAt(u, v),
      res = V.sub(V.add(p, V.mul(n, k)), at)
    if (Math.hypot(...res) < tol * 0.1) return { p: at, d: k }
    const du = (ud[1] - ud[0]) * 1e-5,
      dv = (vd[1] - vd[0]) * 1e-5,
      u1 = clamp(u - du, ...ud),
      u2 = clamp(u + du, ...ud),
      v1 = clamp(v - dv, ...vd),
      v2 = clamp(v + dv, ...vd),
      U = V.mul(V.sub(s.pointAt(u2, v), s.pointAt(u1, v)), 1 / (u2 - u1)),
      Vv = V.mul(V.sub(s.pointAt(u, v2), s.pointAt(u, v1)), 1 / (v2 - v1)),
      step = solve3(U, Vv, V.mul(n, -1), res)
    if (!step) return null
    u = clamp(u + step[0], ...ud)
    v = clamp(v + step[1], ...vd)
    k += step[2]
  }
  return null
}
function makeTargets(m, ids, t) {
  const out = []
  for (const id of ids) {
    const ob = t(m.objects.findId(id))
    if (!ob) throw Error('Superfície de destinació desconeguda.')
    const g = t(ob.geometry()),
      r = m.r,
      b =
        g instanceof r.Brep
          ? g
          : g instanceof r.Extrusion
            ? t(g.toBrep(true))
            : g instanceof r.Surface
              ? t(r.Brep.createFromSurface(g))
              : null
    if (!b && !(g instanceof r.Mesh))
      throw Error('Les destinacions han de ser superfícies, polisuperfícies o malles.')
    const faces = b ? t(b.faces()) : null,
      lookup = new Map(),
      data = geometryFor(m, id)
    if (data.partial || !data.meshes.length)
      throw Error('La destinació no disposa d’una triangulació completa.')
    for (const buf of data.meshes) {
      const faceId = buf.faceIndex ?? (faces?.count === 1 ? 0 : null)
      if (faceId !== null && !lookup.has(faceId)) {
        const s = t(faces.get(faceId))
        lookup.set(faceId, s.isPlanar(m.settings.modelAbsoluteTolerance * 0.01) ? null : s)
      }
      const surf = lookup.get(faceId),
        verts = Array.from({ length: buf.position.length / 3 }, (_, i) => [
          buf.position[3 * i],
          buf.position[3 * i + 1],
          buf.position[3 * i + 2],
        ])
      for (let i = 0; i < buf.index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => verts[buf.index[i + k]])
        out.push({ a, b, c, s: surf, tri: new Triangle(vec(a), vec(b), vec(c)) })
      }
    }
  }
  if (out.length > 350000) throw Error('Les destinacions superen els 350.000 triangles.')
  return out
}
function hits(p, faces, n, pull, tol) {
  if (pull) {
    let best = Infinity,
      hit = null
    const source = vec(p),
      q = new Vector3()
    for (const f of faces) {
      f.tri.closestPointToPoint(source, q)
      const d = q.distanceToSquared(source)
      if (d < best) {
        best = d
        hit = { q: xyz(q), s: f.s }
      }
    }
    if (!hit) return []
    return [{ p: hit.s ? nearestSurface(hit.s, p).p : hit.q, d: Math.sqrt(best) }]
  }
  const out = []
  for (const f of faces) {
    const h = rayHit(p, n, f)
    if (!h) continue
    const q = f.s ? surfRay(f.s, p, n, h.p, tol) : h
    if (q && !out.some((a) => V.dist(a.p, q.p) < tol * 0.1)) out.push(q)
  }
  return out.sort((a, b) => a.d - b.d)
}
export function executeProjection(m, cmd, ids, [targets], axes) {
  m.editable(ids)
  if (!targets?.length) throw Error('Selecciona almenys una destinació.')
  if (targets.some((id) => ids.includes(id)))
    throw Error('La destinació ha de ser diferent de l’entrada.')
  const pull = cmd.startsWith('Pull'),
    loose = cmd.endsWith('Loose'),
    tol = m.settings.modelAbsoluteTolerance
  return owned((t) => {
    const dst = makeTargets(m, targets, t),
      out = [],
      at = (p) => hits(p, dst, axes.n, pull, tol)
    for (const id of ids)
      m.withObject(id, (g, attr, keep) => {
        const add = (c) => out.push(m.checkId(m.objects.add(c, attr)))
        if (g instanceof m.r.Point) {
          for (const h of at(g.location)) out.push(m.checkId(m.objects.addPoint(h.p, attr)))
          return
        }
        if (!(g instanceof m.r.Curve)) throw Error('Selecciona punts o corbes com a entrada.')
        if (loose) {
          const src = keep(g.toNurbsCurve()),
            cv = keep(src.points()),
            inputs = Array.from({ length: cv.count }, (_, i) => cv.get(i)),
            dest = inputs.map(([x, y, z, w]) => at([x / w, y / w, z / w])),
            count = Math.min(...dest.map((a) => a.length))
          if (!count) throw Error('Almenys un control no es pot projectar sobre la destinació.')
          for (let j = 0; j < count; j++) {
            const q = keep(src.duplicate()),
              v = keep(q.points())
            inputs.forEach(([x, y, z, w], i) => v.set(i, [...V.mul(dest[i][j].p, w), w]))
            if (!q.isValid) throw Error('La corba projectada és invàlida.')
            add(q)
          }
          return
        }
        const [a, b] = g.domain,
          cache = new Map(),
          samples = []
        const hit = (t) => {
          if (!cache.has(t)) cache.set(t, at(g.pointAt(t)))
          return cache.get(t)
        }
        const recurse = (l, r, L, R, k) => {
          const mid = (l + r) / 2,
            M = hit(mid),
            diff =
              Math.max(L.length, M.length, R.length) > 0 &&
              (L.length !== M.length ||
                M.length !== R.length ||
                M.some(
                  (v, j) => L[j] && R[j] && V.dist(v.p, V.mul(V.add(L[j].p, R[j].p), 0.5)) > tol * 0.5,
                ))
          if (diff && k < 10) {
            recurse(l, mid, L, M, k + 1)
            recurse(mid, r, M, R, k + 1)
          } else samples.push(L)
        }
        const n = Math.min(256, Math.max(20, g.spanCount * 4))
        for (let i = 0; i < n; i++) {
          const l = a + ((b - a) * i) / n,
            r = a + ((b - a) * (i + 1)) / n
          recurse(l, r, hit(l), hit(r), 0)
        }
        samples.push(hit(b))
        const branches = Math.max(...samples.map((s) => s.length))
        for (let j = 0; j < branches; j++) {
          let run = []
          const flush = () => {
            if (run.length > 1) out.push(m.checkId(m.objects.addPolyline(run, attr)))
            run = []
          }
          for (const s of samples) {
            if (!s[j]) flush()
            else if (!run.length || V.dist(run.at(-1), s[j].p) > tol * 0.01) run.push(s[j].p)
          }
          flush()
        }
      })
    if (!out.length) throw Error('La geometria no té cap projecció sobre les destinacions.')
    return out
  })
}
