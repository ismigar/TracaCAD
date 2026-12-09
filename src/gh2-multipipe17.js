import { V } from './math.js'
import { principal } from './gh2-covariance17.js'
import { geometryKernel9 } from './gh2-kernel17.js'
import { encodeSubDCage } from './gh2-subd17.js'
import { shape } from './graph-gh2-geometry.js'
const tau = Math.PI * 2
const add = V.add,
  sub = V.sub,
  scale = V.mul,
  dot = V.dot,
  cross = V.cross,
  unit = V.unit
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b)))))
const rotate = (v, n, a) =>
  add(add(scale(v, Math.cos(a)), scale(cross(n, v), Math.sin(a))), scale(n, dot(n, v) * (1 - Math.cos(a))))
const planar = (v, n) => sub(v, scale(n, dot(v, n)))
function orient(verts, faces) {
  const uses = new Map(),
    adj = faces.map(() => [])
  for (const [i, f] of faces.entries())
    for (const [j, a] of f.entries()) {
      const b = f[(j + 1) % f.length],
        key = a < b ? a + '/' + b : b + '/' + a
      if (!uses.has(key)) uses.set(key, [])
      uses.get(key).push([i, a])
    }
  for (const v of uses.values()) {
    if (v.length !== 2) throw Error('Un encaix del tub ha quedat obert.')
    const [[i, a], [j, b]] = v,
      flip = a === b ? 1 : 0
    adj[i].push([j, flip])
    adj[j].push([i, flip])
  }
  const signs = Array(faces.length)
  for (let i = 0; i < faces.length; i++)
    if (signs[i] === undefined) {
      signs[i] = 0
      const stack = [i],
        component = []
      while (stack.length) {
        const f = stack.pop()
        component.push(f)
        for (const [n, d] of adj[f]) {
          const s = signs[f] ^ d
          if (signs[n] === undefined) {
            signs[n] = s
            stack.push(n)
          } else if (signs[n] !== s) throw Error('La gàbia de tubs no és orientable.')
        }
      }
      let vol = 0
      for (const k of component) {
        const f = faces[k],
          a = verts[f[0]]
        for (let j = 2; j < f.length; j++)
          vol += (signs[k] ? -1 : 1) * dot(a, cross(verts[f[j - 1]], verts[f[j]]))
      }
      if (vol < 0) for (const k of component) signs[k] ^= 1
    }
  return faces.map((f, i) => (signs[i] ? f.slice().reverse() : f))
}
export function pipeNetworkCage(lines, radius, transition = 1, bulge = 1, spacing = 0) {
  const nodes = [],
    edges = [],
    lookup = new Map(),
    used = new Set(),
    vertices = [],
    faces = [],
    eps = 1e-5
  const node = (p) => {
    const key = p.map((x) => Math.round(x / eps)).join(',')
    if (!lookup.has(key)) {
      lookup.set(key, nodes.length)
      nodes.push({ p, ends: [] })
    }
    return lookup.get(key)
  }
  const vertex = (p) => {
    vertices.push(p)
    return vertices.length - 1
  }
  for (const [a, b] of lines) {
    const i = node(a),
      j = node(b),
      D = sub(b, a),
      length = Math.hypot(...D)
    if (i === j || length <= eps) throw Error('La xarxa conté un tram de tub degenerat.')
    const key = i < j ? i + '/' + j : j + '/' + i
    if (used.has(key)) continue
    used.add(key)
    const e = edges.length,
      axis = scale(D, 1 / length)
    edges.push({ i, j, axis, length, ports: [] })
    nodes[i].ends.push({ e, end: 0, axis })
    nodes[j].ends.push({ e, end: 1, axis: scale(axis, -1) })
  }
  if (!edges.length || edges.length > 8000) throw Error('La xarxa de tubs és buida o massa gran.')
  for (const { p, ends } of nodes) {
    const dirs = ends.map((v) => v.axis),
      n = ends.length
    if (n < 3 || n > 12) throw Error('La xarxa de tubs admet nusos de ventall de valència 3 a 12.')
    const fit = principal(dirs),
      normal = fit.dirs[2],
      x = unit(planar(dirs[0], normal)),
      y = cross(normal, x)
    if (Math.hypot(...x) < 0.9 || fit.eigen[2] / fit.eigen[1] > 0.04)
      throw Error('Aquest nus espacial no té un ventall de tubs compatible.')
    const around = ends
      .map((v) => ({ ...v, phi: Math.atan2(dot(v.axis, y), dot(v.axis, x)) }))
      .sort((a, b) => a.phi - b.phi)
    const scaleHub = 1.5 * radius * bulge,
      tilt = dirs.reduce((s, v) => s + angle(normal, v), 0) / n,
      h = (scaleHub * (2 * n + 2)) / (3 * n * Math.sin(tilt))
    const top = vertex(add(p, scale(normal, h))),
      bottom = vertex(sub(p, scale(normal, h))),
      between = []
    for (const [i, a] of around.entries()) {
      const b = around[(i + 1) % n],
        gap = (b.phi - a.phi + tau) % tau,
        mid = rotate(a.axis, normal, gap / 2),
        opening = (angle(mid, a.axis) + angle(mid, b.axis)) / 2
      if (gap < 0.04 || gap > Math.PI + 0.03)
        throw Error('Els eixos del nus de tubs no envolten un ventall estable.')
      between.push(vertex(add(p, scale(mid, scaleHub / Math.sin(opening)))))
    }
    for (const [i, a] of around.entries())
      edges[a.e].ports[a.end] = [top, between[i], bottom, between[(i + n - 1) % n]]
  }
  for (const { i, j, axis, length, ports } of edges) {
    const radiusRing = 1.5 * radius,
      A = ports[0],
      B = ports[1],
      P = nodes[i].p,
      Q = nodes[j].p
    const offsets = [
      Math.max(...A.map((k) => dot(sub(vertices[k], P), axis))),
      Math.max(...B.map((k) => -dot(sub(vertices[k], Q), axis))),
    ].map((x) => x + transition * radius)
    if (offsets[0] + offsets[1] >= length)
      throw Error('Dos nusos se superposen amb el radi i la transició especificats.')
    let best,
      bestCost = Infinity
    for (const dir of [-1, 1])
      for (let start = 0; start < 4; start++) {
        const b = A.map((_, k) => B[(start + dir * k + 8) % 4]),
          cost = A.reduce(
            (s, a, k) =>
              s +
              V.dist(unit(planar(sub(vertices[a], P), axis)), unit(planar(sub(vertices[b[k]], Q), axis))) **
                2,
            0,
          )
        if (cost < bestCost) {
          best = b
          bestCost = cost
        }
      }
    const angle0 = unit(planar(sub(vertices[A[0]], P), axis)),
      basis = cross(axis, angle0)
    const phi = (v) => Math.atan2(dot(v, basis), dot(v, angle0)),
      advance = dot(planar(sub(vertices[A[1]], P), axis), basis) > 0 ? 1 : -1
    const fromAngles = (ids, p) => {
      let X = 0,
        Y = 0
      for (let k = 0; k < 4; k++) {
        const ang = phi(sub(vertices[ids[k]], p)) - (advance * k * Math.PI) / 2
        X += Math.cos(ang)
        Y += Math.sin(ang)
      }
      return Math.atan2(Y, X)
    }
    const a = fromAngles(A, P),
      z = fromAngles(best, Q),
      delta = Math.atan2(Math.sin(z - a), Math.cos(z - a)),
      remaining = length - offsets[0] - offsets[1],
      div = spacing > 0 ? Math.max(1, Math.round(remaining / spacing)) : 1
    if (div > 1000) throw Error('L’espaiat genera massa anells de SubD.')
    const rings = [A]
    for (let g = 0; g <= div; g++) {
      const t = g / div,
        d = offsets[0] + remaining * t,
        center = add(P, scale(axis, d))
      rings.push(
        A.map((_, k) =>
          vertex(
            add(
              center,
              scale(rotate(angle0, axis, a + delta * (d / length) + (advance * k * Math.PI) / 2), radiusRing),
            ),
          ),
        ),
      )
    }
    rings.push(best)
    for (let z = 1; z < rings.length; z++)
      for (let k = 0; k < 4; k++) {
        const next = (k + 1) % 4
        faces.push([rings[z - 1][k], rings[z - 1][next], rings[z][next], rings[z][k]])
      }
  }
  return { vertices, faces: orient(vertices, faces) }
}
export function multiPipe([curves, radius, bulge, transition, spacing, kink, cube, caps]) {
  if (
    !(radius > 0 && bulge > 0 && transition > 0) ||
    cube !== 0 ||
    caps !== 2 ||
    (spacing != null && !(spacing > 0))
  )
    throw Error('La configuració del nus, les tapes o l’espaiat de Multipipe no és compatible.')
  const lines = curves.flatMap((c) => {
    if (c?.op === 'Line') return [c.args]
    if (c?.op === 'Polyline') return c.args[0].slice(1).map((b, i) => [c.args[0][i], b])
    throw Error('El generador de Multipipe requereix un esquelet lineal.')
  })
  const cage = pipeNetworkCage(lines, radius, transition, bulge, spacing ?? 0),
    packet = encodeSubDCage(cage.vertices, cage.faces),
    k = geometryKernel9(),
    subd = k.CommonObject.decode(packet)
  try {
    if (!subd?.isValid || !subd.isSolid) throw Error('La gàbia no forma un SubD tancat i editable.')
  } finally {
    subd?.delete()
  }
  return [shape('Native', [packet])]
}
