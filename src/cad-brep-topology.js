import { documentBytesArchive } from './cad-native17.js'
import { V } from './math.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { asBoundary } from './cad-intersections.js'
import { closestCurveLocation, curveLengthMap } from './graph-curves.js'
const point = (p) => [p.X, p.Y, p.Z],
  end = (g) => [g.domain.T0, g.domain.T1],
  d3 = (a, b) => V.dist(point(a), point(b))
export function readTopology(m, g, t) {
  const b = asBoundary(m, g, t)
  if (!b) throw Error('Cal una superfície o una polisuperfície.')
  const k = m.subdKernel,
    raw = toNewKernel(m, b, t),
    vr = t(raw.vertices),
    er = t(raw.edges),
    fr = t(raw.faces),
    vs = [],
    es = [],
    faces = []
  for (let i = 0; i < vr.count; i++) {
    const v = t(vr.get(i))
    vs.push({ p: point(v.location) })
  }
  for (let i = 0; i < er.count; i++) {
    const e = t(er.get(i))
    es.push({
      a: vs[t(e.startVertex).vertexIndex],
      b: vs[t(e.endVertex).vertexIndex],
      c: t(e.duplicateCurve()),
    })
  }
  for (let i = 0; i < fr.count; i++) {
    const f = t(fr.get(i)),
      ls = t(f.loops),
      loops = []
    for (let j = 0; j < ls.count; j++) {
      const l = t(ls.get(j)),
        ts = t(l.trims),
        trims = []
      for (let h = 0; h < ts.count; h++) {
        const s = t(ts.get(h)),
          e = t(s.edge)
        trims.push({
          e: e ? es[e.edgeIndex] : null,
          v: e ? null : vs[t(s.startVertex).vertexIndex],
          rev: s.isReversed(),
          iso: s.isoStatus,
          c: t(s.duplicateCurve()),
        })
      }
      loops.push({ type: l.loopType, trims })
    }
    faces.push({ s: t(f.underlyingSurface()), rev: f.orientationIsReversed, loops })
  }
  return { vs, es, faces }
}
export function writeTopology(m, faces, t, tol = m.settings.modelAbsoluteTolerance) {
  const k = m.subdKernel,
    b = t(new k.Brep()),
    vs = t(b.vertices),
    es = t(b.edges),
    fs = t(b.faces),
    ls = t(b.loops),
    ts = t(b.trims),
    verts = new Map(),
    edges = new Map(),
    Vx = (v) => {
      if (!verts.has(v)) verts.set(v, t(vs.add(new k.Point3d(...v.p), tol)).vertexIndex)
      return t(vs.get(verts.get(v)))
    },
    Ex = (e) => {
      if (!edges.has(e)) {
        const ix = b.addEdgeCurve(e.c)
        edges.set(e, t(es.add(Vx(e.a), Vx(e.b), ix, tol)).edgeIndex)
      }
      return t(es.get(edges.get(e)))
    }
  // Reserve all vertices before fetching any edge endpoint proxy. Both tables may reallocate on Add.
  for (const f of faces)
    for (const l of f.loops)
      for (const r of l.trims) {
        if (r.e) {
          Vx(r.e.a)
          Vx(r.e.b)
        } else Vx(r.v)
      }
  for (const f of faces) {
    const i = b.addSurface(f.s),
      F = t(fs.add(i))
    F.orientationIsReversed = f.rev
    for (const l of f.loops) {
      const L = t(ls.add(l.type, F))
      for (const x of l.trims) {
        const c = b.addTrimCurve(x.c),
          R = x.e ? t(ts.add(Ex(x.e), x.rev, L, c)) : t(ts.addSingularTrim(Vx(x.v), L, x.iso, c))
        if (!R) throw Error('La retallada no és vàlida.')
        R.setTolerances(tol, tol)
      }
    }
  }
  b.setTolerancesBoxesAndFlags(false, false, false, false, true, true, true, true)
  if (!b.isValid) {
    const d = b.isValidWithLog()
    throw Error('Les vores resultants no defineixen una frontera vàlida. ' + d[1].slice(0, 150))
  }
  return toEditorKernel(m, b, t)
}
export const allTrims = (data) => data.faces.flatMap((f) => f.loops.flatMap((l) => l.trims))
function incident(data, e) {
  const pair = []
  for (const f of data.faces)
    for (const l of f.loops) for (const trim of l.trims) if (trim.e === e) pair.push({ f, l, trim })
  return pair
}
export function closestEdge(m, data, h, t) {
  const candidates =
    Number.isInteger(h.face) && data.faces[h.face]
      ? [...new Set(data.faces[h.face].loops.flatMap((l) => l.trims.map((z) => z.e).filter(Boolean)))]
      : data.es
  let best = null
  for (const e of candidates) {
    const c = toEditorKernel(m, e.c, t),
      [near, u, d] = closestCurveLocation(c, h.p)
    if (!best || d < best.d) best = { e, c, p: near.p, u, d }
  }
  if (!best) throw Error('No hi ha cap aresta per seleccionar.')
  return best
}
function overrideVertex(data, old, v) {
  if (old === v) return
  for (const e of data.es) {
    if (e.a === old) e.a = v
    if (e.b === old) e.b = v
  }
  for (const t of allTrims(data)) if (t.v === old) t.v = v
}
export function joinTopology(data, a, b, tol) {
  if (a === b || incident(data, a).length !== 1 || incident(data, b).length !== 1)
    throw Error('Tria dues arestes nues diferents.')
  const cost = (v, w) => V.dist(v.p, w.p),
    distSame = cost(a.a, b.a) + cost(a.b, b.b),
    distReverse = cost(a.a, b.b) + cost(a.b, b.a),
    rev =
      Math.abs(distReverse - distSame) < tol * 0.01
        ? (() => {
            const [l, h] = end(a.c),
              [u, v] = end(b.c),
              p = a.c.pointAt(l + (h - l) * 0.22)
            return d3(p, b.c.pointAt(u + 0.78 * (v - u))) < d3(p, b.c.pointAt(u + 0.22 * (v - u)))
          })()
        : distReverse < distSame
  const A = rev ? b.b : b.a,
    B = rev ? b.a : b.b
  if (Math.max(cost(A, a.a), cost(B, a.b)) > tol)
    throw Error('Els extrems excedeixen la tolerància d’unió.')
  for (let i = 0; i <= 20; i++) {
    const span = end(a.c),
      p = a.c.pointAt(span[0] + ((span[1] - span[0]) * i) / 20),
      range = end(b.c),
      f = rev ? 1 - i / 20 : i / 20,
      q = b.c.pointAt(range[0] + (range[1] - range[0]) * f)
    if (d3(p, q) > tol) throw Error('Les arestes excedeixen la tolerància d’unió.')
  }
  overrideVertex(data, A, a.a)
  overrideVertex(data, B, a.b)
  for (const t of allTrims(data))
    if (t.e === b) {
      t.e = a
      t.rev = t.rev !== rev
    }
  data.es = data.es.filter((e) => e !== b)
}
function components(data) {
  const groups = [],
    done = new Set(),
    links = new Map()
  for (const f of data.faces)
    for (const l of f.loops)
      for (const tr of l.trims)
        if (tr.e) {
          if (!links.has(tr.e)) links.set(tr.e, [])
          links.get(tr.e).push(f)
        }
  for (const f of data.faces) {
    if (done.has(f)) continue
    const q = [f]
    done.add(f)
    for (let i = 0; i < q.length; i++)
      for (const l of q[i].loops)
        for (const tr of l.trims)
          for (const n of links.get(tr.e) || [])
            if (!done.has(n)) {
              done.add(n)
              q.push(n)
            }
    const members = new Set(q)
    groups.push(data.faces.filter((f) => members.has(f)))
  }
  return groups
}
const Kp = (s, uv) => point(s.pointAt(uv.X, uv.Y))
export function trimAt(trim, face, p) {
  const [a, b] = end(trim.c),
    value = (u) => V.dist(Kp(face.s, trim.c.pointAt(u)), p)
  let best = 0
  for (let i = 1; i <= 32; i++)
    if (value(a + ((b - a) * i) / 32) < value(a + ((b - a) * best) / 32)) best = i
  let l = a + ((b - a) * Math.max(0, best - 1)) / 32,
    r = a + ((b - a) * Math.min(32, best + 1)) / 32
  for (let i = 0; i < 48; i++) {
    const u = (2 * l + r) / 3,
      v = (l + 2 * r) / 3
    if (value(u) < value(v)) r = v
    else l = u
  }
  return (l + r) / 2
}
function split(m, data, hit, p, t) {
  const { e, c } = hit,
    [near, u] = closestCurveLocation(c, p),
    r = m.subdKernel,
    [lo, hi] = c.domain,
    tol = m.settings.modelAbsoluteTolerance
  if (u <= lo + (hi - lo) * 1e-9 || u >= hi - (hi - lo) * 1e-9)
    throw Error('El punt ja és un extrem de l’aresta.')
  const v = { p: near.p },
    a = { a: e.a, b: v, c: t(e.c.trim(lo, u)) },
    b = { a: v, b: e.b, c: t(e.c.trim(u, hi)) }
  if (!a.c?.isValid || !b.c?.isValid) throw Error('No s’ha pogut dividir l’aresta.')
  const rows = incident(data, e)
  for (const { f, l, trim } of rows) {
    const w = trimAt(trim, f, v.p),
      [x, y] = end(trim.c),
      z = Kp(f.s, trim.c.pointAt(w))
    if (V.dist(z, v.p) > tol * 2) throw Error('La posició no coincideix amb la retallada UV.')
    const c = t(trim.c.trim(x, w)),
      d = t(trim.c.trim(w, y))
    if (!c?.isValid || !d?.isValid) throw Error('No s’ha pogut dividir la retallada.')
    l.trims.splice(
      l.trims.indexOf(trim),
      1,
      { ...trim, e: trim.rev ? b : a, c },
      { ...trim, e: trim.rev ? a : b, c: d },
    )
  }
  data.es.splice(data.es.indexOf(e), 1, a, b)
  data.vs.push(v)
}
function mergeK(m, a, da, b, db, t) {
  const k = m.subdKernel,
    A = t(a.duplicateCurve()),
    B = t(b.duplicateCurve())
  if (da) A.reverse()
  if (db) B.reverse()
  if (A.dimension !== B.dimension) throw Error('Les vores tenen dimensions incompatibles.')
  if (A.isLinear(1e-10) && B.isLinear(1e-10)) {
    const line = t(new k.LineCurve(A.pointAtStart, B.pointAtEnd))
    if (A.dimension === 2) line.changeDimension(2)
    return line
  }
  const g = t(new k.PolyCurve())
  if (!g.append(A) || !g.append(B)) throw Error('No es poden unir els segments exactes.')
  if (A.dimension === 2) g.changeDimension(2)
  return g
}
function smoothPair(data, a, b, m, t) {
  if (a === b) return null
  const shared = [a.a, a.b].find((v) => v === b.a || v === b.b)
  if (!shared || data.es.some((e) => e !== a && e !== b && (e.a === shared || e.b === shared)))
    return null
  const da = a.a === shared,
    db = b.b === shared,
    refs = incident(data, a)
  if (refs.length !== incident(data, b).length || !refs.length) return null
  const A = da ? a.c.tangentAtStart : a.c.tangentAtEnd,
    B = db ? b.c.tangentAtEnd : b.c.tangentAtStart,
    n = (v) => [v.X, v.Y, v.Z]
  if (
    V.dot(n(A), n(B)) * (da ? -1 : 1) * (db ? -1 : 1) <
    Math.cos(m.settings.modelAngleToleranceRadians ?? 0.01745)
  )
    return null
  const matches = []
  for (const { l, trim } of refs) {
    const i = l.trims.indexOf(trim),
      j = (i + 1) % l.trims.length,
      k = (i - 1 + l.trims.length) % l.trims.length
    if (l.trims[j].e === b) matches.push([l, trim, l.trims[j], true])
    else if (l.trims[k].e === b) matches.push([l, l.trims[k], trim, false])
    else return null
  }
  const e = { a: da ? a.b : a.a, b: db ? b.a : b.b, c: mergeK(m, a.c, da, b.c, db, t) }
  for (const [l, x, y, forward] of matches) {
    const c = mergeK(m, x.c, false, y.c, false, t),
      start = x.rev ? x.e.b : x.e.a,
      z = { ...x, c, e, rev: start === e.b }
    if (l.trims.at(-1) === x) {
      l.trims.pop()
      l.trims[0] = z
    } else l.trims.splice(l.trims.indexOf(x), 2, z)
  }
  data.es = data.es.filter((q) => q !== a && q !== b)
  data.es.push(e)
  return e
}
const hit = (label) => ({ type: 'hit', label, facePick: true }),
  pick = hit('Clica l’aresta'),
  other = hit('Clica l’altra aresta'),
  config = (label, args = [], min = 0) => [label, 'Topologia de superfícies', args, min]
export const topologyCommands = {
  SplitEdge: config('Divideix una aresta de superfície', [
    pick,
    { type: 'point', label: 'Punt de divisió sobre l’aresta' },
  ]),
  MergeEdge: config('Fusiona arestes tangents adjacents', [pick]),
  MergeAllEdges: config('Fusiona totes les arestes tangents', [], 1),
  JoinEdge: config('Uneix dues arestes nues', [pick, other]),
  OrientCrvToEdge: config('Orienta una corba sobre una aresta', [
    {type:'hit',label:'Clica la corba prop de l’extrem d’origen'},
    hit('Clica l’aresta de la superfície de destinació'),
    {type:'point',label:'Tria una posició al llarg de l’aresta',facePick:true},
  ]),
  SrfSeam: config('Canvia la costura d’una superfície tancada', [
    {type:'point', label:'Tria una posició nova per a la costura', facePick:true},
  ], 1),
  DivideAlongCreases: config('Divideix superfícies per plecs i tangències', [], 1),
  RebuildEdges: config('Reconstrueix arestes a partir dels retalls', [], 1),
  UnjoinEdge: config('Separa una aresta compartida', [pick]),
}
export function topologyOption(cmd, s) {
  if (!Object.hasOwn(topologyCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = Number(v)
  if (cmd==='DivideAlongCreases' && ['splitatkinks','splitattangents'].includes(key) && /^(yes|no)$/i.test(v))
    return {key,value:v.toLowerCase()}
  if (cmd==='OrientCrvToEdge' && ['copy','flipsurface','reversecurve'].includes(key) && /^(yes|no)$/i.test(v))
    return {key,value:v.toLowerCase()}
  if (['JoinEdge', 'RebuildEdges'].includes(cmd) && key === 'tolerance' && Number.isFinite(value) && value > 0)
    return { key, value }
  throw Error('Opció topològica invàlida.')
}
export async function rebuildNativeEdges(model, ids, tolerance, bridge, stillCurrent) {
  model.editable(ids)
  const targets = ids.filter(id => model.withObject(id, geometry => geometry instanceof model.r.Brep))
  if (!targets.length) throw Error('Selecciona una superfície retallada o una polisuperfície.')
  const channel = globalThis.webkit?.messageHandlers?.geometryKernel
  if (!bridge && !channel) throw Error('Cal el nucli del Mac per reconstruir les arestes.')
  const doc = model.doc, revision = model.revision
  const request = {
    operation: 'rebuild-brep-edges',
    geometry: documentBytesArchive(model.bytes()),
    ids: targets,
    tolerance: tolerance ?? model.settings.modelAbsoluteTolerance,
  }
  const encoded = await (bridge ? bridge(request) : channel.postMessage(request))
  if (!stillCurrent()) return false
  if (model.doc !== doc || model.revision !== revision)
    throw Error('El document ha canviat durant la reconstrucció de les arestes.')
  if (!encoded) return false
  const next = model.r.File3dm.fromByteArray(Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0)))
  if (!next) throw Error('El nucli no ha retornat un model vàlid.')
  model.change(() => {
    const layer = model.activeLayer
    model.swap(next)
    model.activeLayer = layer
  })
  return true
}
export function executeTopology(m, cmd, ids, args, o) {
  const targets =
    cmd === 'MergeAllEdges' ? ids : [...new Set(args.filter((a) => a?.id).map((g) => g.id))]
  m.editable(targets)
  return m.withObject(targets[0], (g, a, t) => {
    if (cmd === 'MergeAllEdges') {
      return ids.map((id) =>
        m.withObject(id, (g, a, z) => {
          const d = readTopology(m, g, z)
          let total = 0,
            more = true
          while (more) {
            more = false
            for (const e of d.es) {
              if (d.es.some((other) => smoothPair(d, e, other, m, z))) {
                more = true
                total++
                break
              }
            }
          }
          if (!total) throw Error('Les arestes ja estan fusionades.')
          const q = writeTopology(m, d.faces, z)
          m.objects.delete(id)
          return m.checkId(m.objects.addBrep(q, a))
        }),
      )
    }
    const records = targets.map((id) => {
        const ob = t(m.objects.findId(id))
        return readTopology(m, t(ob.geometry()), t)
      }),
      A = closestEdge(m, records[0], args[0], t),
      data = {
        vs: records.flatMap((x) => x.vs),
        es: records.flatMap((x) => x.es),
        faces: records.flatMap((x) => x.faces),
      },
      tol = o.tolerance ?? m.settings.modelAbsoluteTolerance
    if (cmd === 'JoinEdge') {
      const B = closestEdge(m, records.at(-1), args[1], t)
      joinTopology(data, A.e, B.e, tol)
    } else if (cmd === 'UnjoinEdge') {
      const rec = incident(data, A.e)
      if (rec.length !== 2) throw Error('Selecciona una aresta compartida per dues cares.')
      const copy = { ...A.e }
      rec[1].trim.e = copy
      data.es.push(copy)
    } else if (cmd === 'SplitEdge') split(m, data, A, args[1], t)
    else if (!data.es.some((e) => smoothPair(data, A.e, e, m, t)))
      throw Error('L’aresta no té cap extensió tangent adjacent per fusionar.')
    const pieces = components(data).map((fs) => writeTopology(m, fs, t, tol))
    targets.forEach((id) => m.objects.delete(id))
    return pieces.map((shape) => m.checkId(m.objects.addBrep(shape, a)))
  })
}
