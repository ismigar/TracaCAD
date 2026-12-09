import { gradientAt } from './gh2-gradient-evaluate.js'
import { V } from './math.js'
import { shape, point, xyz } from './graph-gh2-geometry.js'
import { generator, engine } from './gh2-random-values.js'
import { scalarAt } from './gh2-fields.js'
import { arithmetic } from './graph-math.js'
import { meshData } from './gh2-mesh-data.js'
import { withCurve } from './graph-curves.js'
const number = (v) => (v?.kind === 'gh2Datum' ? v.value : v)
const index = (v, n) => {
  const i = number(v)
  if (!Number.isSafeInteger(i) || i < 0 || i >= n)
    throw Error('Índex de node del graf GH2 fora de límits.')
  return i
}
const network = () => ({ kind: 'gh2Network', nodes: [], edges: [] })
function checked(g) {
  if (g?.kind !== 'gh2Network') throw Error('Cal un graf espacial GH2.')
  return g
}
function node(g, p, meta) {
  g.nodes.push({ p, meta: meta ?? {} })
  return g.nodes.length - 1
}
function edge(g, a, b, both, meta = {}) {
  if (a !== b) g.edges.push({ a, b, both, meta })
}
function complete(points) {
  if (points.length > 450) throw Error('El graf complet supera cent mil arestes.')
  const g = network()
  for (const p of points) if (p != null) node(g, xyz(p), p.gh2Meta)
  for (let a = 1; a < g.nodes.length; a++) for (let b = 0; b < a; b++) edge(g, a, b, true)
  return g
}
function linearPoints(g, p, tol) {
  if (g.op === 'Line') return g.args
  if (g.op === 'Polyline') return g.args[0]
  if (!(tol > 0)) throw Error('Cal una tolerància positiva per discretitzar la corba del graf.')
  return withCurve(g, p, (c) => {
    const [t0, t1] = c.domain,
      out = [c.pointAt(t0)]
    function split(a, b, depth) {
      const m = (a + b) / 2,
        A = c.pointAt(a),
        B = c.pointAt(b),
        M = c.pointAt(m),
        target = V.mul(V.add(A, B), 0.5),
        maxError = Math.max(
          V.dist(target, M),
          V.dist(c.pointAt((a + m) / 2), V.add(V.mul(A, 0.75), V.mul(B, 0.25))),
          V.dist(c.pointAt((m + b) / 2), V.add(V.mul(A, 0.25), V.mul(B, 0.75))),
        )
      if (maxError <= tol) {
        out.push(B)
        return
      }
      if (depth >= 15 || out.length > 16000)
        throw Error('La corba supera el límit de discretització del graf.')
      split(a, m, depth + 1)
      split(m, b, depth + 1)
    }
    split(t0, t1, 0)
    return out
  })
}
// Compute mutual line-segment intersections in 3D. Collinear spans are split at both
// shared endpoints. A crossing in projection alone does not connect skew segments.
export function segmentJunctions(a, b, c, d, tol = 1e-8) {
  const u = V.sub(b, a),
    v = V.sub(d, c),
    w = V.sub(a, c),
    uu = V.dot(u, u),
    uv = V.dot(u, v),
    vv = V.dot(v, v)
  if (uu < tol * tol || vv < tol * tol) return []
  const den = uu * vv - uv * uv,
    hit = []
  const insert = (s, t) => {
    if (s < -tol || s > 1 + tol || t < -tol || t > 1 + tol) return
    s = Math.max(0, Math.min(1, s))
    t = Math.max(0, Math.min(1, t))
    const p = V.add(a, V.mul(u, s)),
      q = V.add(c, V.mul(v, t))
    if (V.dist(p, q) <= tol && !hit.some((h) => Math.abs(h[0] - s) < tol))
      hit.push([s, t, V.mul(V.add(p, q), 0.5)])
  }
  if (den > 1e-14 * uu * vv) {
    const wu = V.dot(w, u),
      wv = V.dot(w, v)
    insert((uv * wv - vv * wu) / den, (uu * wv - uv * wu) / den)
  } else {
    for (const [s, p] of [
      [0, a],
      [1, b],
    ])
      insert(s, V.dot(V.sub(p, c), v) / vv)
    for (const [t, p] of [
      [0, c],
      [1, d],
    ])
      insert(V.dot(V.sub(p, a), u) / uu, t)
  }
  return hit
}
function connect([one, two, tol], p, curves) {
  const g = network(),
    map = new Map(),
    segments = [],
    tolerance = 1e-7,
    step = tol ?? 0.01
  const n = (q) => {
    const key = q.map((x) => Math.round(x / tolerance)).join(',')
    if (!map.has(key)) map.set(key, node(g, q))
    return map.get(key)
  }
  for (const [both, inputs] of [
    [false, one],
    [true, two],
  ])
    for (const src of inputs ?? []) {
      if (src == null) continue
      if (!curves && src?.op !== 'Line') throw Error('El graf de línies necessita segments rectes.')
      const pts = linearPoints(src, p, step)
      for (let i = 1; i < pts.length; i++)
        if (V.dist(pts[i - 1], pts[i]) > tolerance) {
          const a = pts[i - 1],
            b = pts[i]
          segments.push({
            a,
            b,
            both,
            meta: src.gh2Meta,
            cuts: [
              [0, a],
              [1, b],
            ],
            bounds: a.map((x, j) => [Math.min(x, b[j]) - tolerance, Math.max(x, b[j]) + tolerance]),
          })
        }
    }
  if (curves) {
    if (segments.length > 3500)
      throw Error('Massa segments per resoldre les interseccions entre corbes.')
    for (let i = 0; i < segments.length; i++)
      for (let j = 0; j < i; j++) {
        const a = segments[i],
          b = segments[j]
        if (a.bounds.some(([lo, hi], k) => lo > b.bounds[k][1] || hi < b.bounds[k][0])) continue
        for (const [t, s, pt] of segmentJunctions(a.a, a.b, b.a, b.b, tolerance)) {
          a.cuts.push([t, pt])
          b.cuts.push([s, pt])
        }
      }
  }
  for (const seg of segments) {
    seg.cuts.sort((x, y) => x[0] - y[0])
    let prev
    for (const [, pt] of seg.cuts) {
      const i = n(pt)
      if (prev !== undefined && prev !== i) edge(g, prev, i, seg.both, seg.meta)
      prev = i
    }
  }
  return g
}
function nearest(g, p) {
  checked(g)
  const q = xyz(p)
  return g.nodes.map((node, i) => ({ i, d: V.dist(node.p, q) })).sort((a, b) => a.d - b.d || a.i - b.i)
}
function cost(g, source, vars, edgeExpression, nodeExpression) {
  checked(g)
  const n = g.nodes.length,
    start = index(source, n)
  if (vars?.filter((v) => v != null).length)
    throw Error('El graf conté variables de cost dinàmiques sense conversió.')
  const costFor = (expr, meta, length) => {
    const v = number(expr)
    if (Number.isFinite(v)) {
      if (v < 0) throw Error('El cost del graf ha de ser no negatiu.')
      return v
    }
    if (typeof v !== 'string') throw Error('L’expressió de cost GH2 no és numèrica.')
    const scope = {
      length,
      ...Object.fromEntries(
        Object.entries(meta ?? {})
          .filter(([, v]) => Number.isFinite(number(v)))
          .map(([k, v]) => [k, number(v)]),
      ),
    }
    const c = arithmetic(v, scope)
    if (!Number.isFinite(c) || c < 0) throw Error('El cost del graf ha de ser finit i no negatiu.')
    return c
  }
  const adj = g.nodes.map(() => []),
    values = g.edges.map((e, i) => {
      const len = V.dist(g.nodes[e.a].p, g.nodes[e.b].p),
        c = costFor(edgeExpression ?? 'length', e.meta, len)
      adj[e.a].push([e.b, i, c])
      if (e.both) adj[e.b].push([e.a, i, c])
      return c
    })
  const vert = g.nodes.map((v) => costFor(nodeExpression ?? '0', v.meta, 0)),
    dist = Array(n).fill(Infinity),
    previous = Array(n),
    closed = new Set()
  dist[start] = 0
  while (closed.size < n) {
    let u = -1
    for (let i = 0; i < n; i++)
      if (!closed.has(i) && Number.isFinite(dist[i]) && (u < 0 || dist[i] < dist[u])) u = i
    if (u < 0) break
    closed.add(u)
    for (const [v, i, w] of adj[u]) {
      const d = dist[u] + w + vert[v]
      if (d < dist[v]) {
        dist[v] = d
        previous[v] = [u, i]
      }
    }
  }
  return { dist, values, previous, start }
}
function route([g, start, end, vars, ee, ne]) {
  const c = cost(g, start, vars, ee, ne),
    finish = index(end, g.nodes.length)
  if (!Number.isFinite(c.dist[finish])) throw Error('Els dos nodes no estan connectats.')
  const ns = [finish],
    es = []
  while (ns.at(-1) !== c.start) {
    const [u, e] = c.previous[ns.at(-1)]
    ns.push(u)
    es.push(e)
  }
  ns.reverse()
  es.reverse()
  return [
    shape('Polyline', [ns.map((i) => g.nodes[i].p)]),
    c.dist[finish],
    ns,
    es,
    ns.map((i) => c.dist[i]),
  ]
}
function dissect([g]) {
  checked(g)
  const incident = g.nodes.map(() => ({ incoming: [], outgoing: [], both: [] }))
  g.edges.forEach((e, i) => {
    if (e.both) {
      incident[e.a].both.push(i)
      incident[e.b].both.push(i)
    } else {
      incident[e.a].outgoing.push(i)
      incident[e.b].incoming.push(i)
    }
  })
  const degree = (n) => n.incoming.length + n.outgoing.length + n.both.length
  const nodeTypes = incident.map((n) => {
    const d = degree(n)
    if (!d) return 'isolated'
    const type = d === 1 ? 'tip' : d === 2 ? 'chain' : 'joint'
    const flow =
      !n.incoming.length && !n.both.length
        ? 'source'
        : !n.outgoing.length && !n.both.length
          ? 'sink'
          : !n.incoming.length && !n.outgoing.length && n.both.length === 1
            ? 'cul-de-sac'
            : 'transit'
    return type + ',' + flow
  })
  const edgeTypes = g.edges.map((e) => {
    const ends = [incident[e.a], incident[e.b]],
      rest = ends.map((n) => degree(n) - 1),
      names = [e.both ? 'two-way' : 'one-way']
    if (!e.both && !ends[1].outgoing.length && !ends[1].both.length) names.push('dead-end')
    if (rest.includes(0)) names.push('tip')
    else if (rest.every((d) => d === 1)) names.push('chain')
    else if (rest.some((d) => d >= 2)) names.push('joint')
    return names.join(',')
  })
  return [
    g.nodes.map((n) => ({ ...point(n.p), gh2Meta: n.meta })),
    nodeTypes,
    incident.map((n) => [...n.incoming, ...n.outgoing, ...n.both].join(',')),
    g.edges.map((e) => ({ ...shape('Line', [g.nodes[e.a].p, g.nodes[e.b].p]), gh2Meta: e.meta })),
    edgeTypes,
    g.edges.map((e) => e.a),
    g.edges.map((e) => e.b),
  ]
}

function coloured(g,metric,gradient,isEdge) {
  checked(g)
  const selected=isEdge?g.edges:g.nodes
  if(selected.length!==metric.length)throw Error('La quantitat de valors i elements del graf difereix.')
  const vals=metric.map(number), valid=vals.filter(Number.isFinite)
  if(!valid.length)throw Error('La mètrica del graf no conté valors finits.')
  const low=valid.reduce((a,b)=>Math.min(a,b)),high=valid.reduce((a,b)=>Math.max(a,b))
  let grad=gradient
  if(gradient.autoBounds?.some(Boolean)&&low!==high)
    grad={...gradient,domain:gradient.domain.map((v,i)=>gradient.autoBounds[i]?(i?high:low):v)}
  const mapped=selected.map((n,i)=>{
    if(!Number.isFinite(vals[i]))return {...n}
    const sample=low===high&&gradient.autoBounds?.some(Boolean)?(gradient.domain[0]+gradient.domain[1])/2:vals[i]
    return {...n,meta:{...n.meta,'Display·Colour':gradientAt(grad,sample)}}
  })
  return [{...g,[isEdge?'edges':'nodes']:mapped}]
}
export const networkOps = {
  gh2ColourNodes:([g,v,c])=>coloured(g,v,c,false),
  gh2ColourEdges:([g,v,c])=>coloured(g,v,c,true),
  gh2GraphCosts:([g,start,vars,ee,ne])=>{
    if(!g?.nodes?.length)return [[],[],[]]
    const c=cost(g,start??0,vars,ee,ne)
    return [start==null?[]:c.dist.map(v=>Number.isFinite(v)?v:null),c.values,g.edges.map((e,i)=>e.both?c.values[i]:null)]
  },
  gh2DissectGraph: dissect,
  gh2GraphComplete: ([pts]) => [complete(pts)],
  gh2RandomReduce: ([list, remove, retain, eng]) => {
    if (remove == null && retain == null) throw Error('Cal un recompte per reduir la llista.')
    const k = Math.max(0, Math.min(list.length, remove ?? list.length - retain)),
      r = generator(eng?.kind === 'gh2Random' ? eng : engine(1, Number(eng ?? 0)))
    const mask = list
      .map((_, i) => [r.double(), i < k])
      .sort((a, b) => a[0] - b[0])
      .map((p) => p[1])
    return [list.filter((_, i) => !mask[i]), mask]
  },
  gh2GraphFromLines: (v, p) => [connect(v, p, false)],
  gh2GraphFromCurves: (v, p) => [connect(v, p, true)],
  gh2GraphFromPoints: ([points, count, lower, upper]) => {
    const g = network(),
      seen = new Map(),
      mutual = []
    for (const p of points) if (p != null) node(g, xyz(p), p.gh2Meta)
    if (g.nodes.length > 2500) throw Error('Massa punts per construir el graf de proximitat.')
    for (const [i, p] of g.nodes.entries()) {
      const n = Math.max(0, Math.round(scalarAt(count, p.p))),
        lo = Math.max(1e-8, lower == null ? 0 : scalarAt(lower, p.p)),
        hi = upper == null ? Infinity : scalarAt(upper, p.p)
      const nn = nearest(g, p.p)
        .filter((v) => v.i !== i && v.d >= lo && v.d <= hi)
        .slice(0, n)
      for (const { i: j } of nn) {
        const key = i < j ? i + ',' + j : j + ',' + i
        if (seen.has(key)) {
          mutual.push(seen.get(key))
          seen.delete(key)
        } else seen.set(key, [i, j])
      }
    }
    for (const [a, b] of mutual) edge(g, a, b, true)
    for (const [a, b] of seen.values()) edge(g, a, b, false)
    return [g]
  },
  gh2GraphNearestNode: ([g, p]) => {
    const v = nearest(g, p)[0]
    if (!v) throw Error('El graf no té nodes.')
    return [v.i, v.d]
  },
  gh2GraphNearestNodes: ([g, p, n, rad]) => {
    const lo = rad?.min ?? 0,
      hi = rad?.max ?? (typeof rad === 'number' ? rad : Infinity),
      v = nearest(g, p)
        .filter((q) => q.d >= lo && q.d <= hi)
        .slice(0, Math.max(0, Math.round(n)))
    return [v.map((q) => q.i), v.map((q) => q.d)]
  },
  gh2FindRoute: route,
  gh2GraphFromMesh: ([m], p) => {
    const mesh = meshData(m, p),
      g = network(),
      seen = new Set()
    for (const v of mesh.vertices) node(g, v)
    for (const face of mesh.faces) {
      for (let i = 0; i < face.length; i++) {
        const a = face[i],
          b = face[(i + 1) % face.length],
          key = a < b ? a + ',' + b : b + ',' + a
        if (!seen.has(key)) {
          seen.add(key)
          edge(g, a, b, true)
        }
      }
    }
    return [g]
  },
}
export function networkGeometry(g) {
  return [
    ...g.nodes.map((n) => ({ ...point(n.p), gh2Meta: n.meta })),
    ...g.edges.map((e) => ({ ...shape('Line', [g.nodes[e.a].p, g.nodes[e.b].p]), gh2Meta: e.meta })),
  ]
}
