import { V, planes } from './math.js'
import { morphObject } from './cad-morph-geometry.js'
import { curveLengthMap, closestCurveLocation } from './graph-curves.js'
import { asBoundary } from './cad-intersections.js'
import { Quaternion, Vector3 } from 'three'
const p = (label) => ({ type: 'point', label }),
  num = (label) => ({ type: 'pointOrNumber', label }),
  hit = (label) => ({ type: 'hit', label }),
  a = p('Inici de l’eix'),
  b = p('Final de l’eix'),
  cfg = (label, ...args) => [label, 'Deformació', args, 1]
export const morphCommands = {
  Twist: cfg('Torsió al voltant d’un eix', a, b, {
    type: 'number',
    label: 'Angle de torsió en graus',
    measure: 'angle',
  }),
  Taper: cfg('Deforma amb conicitat', a, b, num('Distància inicial'), num('Distància final')),
  Bend: cfg('Corba al voltant d’una espina', a, b, num('Punt per on passa l’arc o angle')),
  Flow: cfg(
    'Adapta des d’una corba a una altra',
    hit('Corba base prop de l’extrem'),
    hit('Corba destinació prop de l’extrem corresponent'),
  ),
  FlowAlongSrf: cfg(
    'Adapta entre dues superfícies',
    { ...hit('Superfície base prop d’una cantonada'), facePick: true },
    { ...hit('Superfície de destinació prop de la cantonada corresponent'), facePick: true },
  ),
}
export function morphOption(cmd, s) {
  if (!Object.hasOwn(morphCommands, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    keys = [
      'copy',
      'rigid',
      'preservestructure',
      ...{
        Twist: ['infinite'],
        Taper: ['infinite', 'flat'],
        Bend: ['limittospine', 'symmetric', 'nonattenuated'],
        Flow: ['stretch'],
        FlowAlongSrf: ['autoadjust', 'preservenormal'],
      }[cmd],
    ]
  if (keys.includes(key) && ['yes', 'no'].includes(value)) return { key, value }
  throw Error('Opció de deformació invàlida.')
}
const dot = V.dot,
  norm = (a) => Math.hypot(...a),
  unit = (v) => {
    const n = norm(v)
    if (!n || n < 1e-13) throw Error('L’eix o la tangent no determina una direcció.')
    return V.mul(v, 1 / n)
  },
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  rot = (v, n, s) =>
    V.add(
      V.add(V.mul(v, Math.cos(s)), V.mul(V.cross(n, v), Math.sin(s))),
      V.mul(n, dot(n, v) * (1 - Math.cos(s))),
    ),
  smooth = (t) => t * t * (3 - 2 * t)
const stable = (n, up) => {
  let c = V.sub(up, V.mul(n, dot(up, n)))
  if (norm(c) < 1e-5) {
    const ref = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]
    c = V.sub(ref, V.mul(n, dot(ref, n)))
  }
  return unit(c)
}
function axial(cmd, args, o, ax) {
  const [a, b, c, d] = args,
    W = V.sub(b, a),
    L = norm(W),
    N = unit(W),
    perp = (p) => {
      const v = V.sub(p, a)
      return V.sub(v, V.mul(N, dot(v, N)))
    },
    rad = (v) => (typeof v === 'number' ? v : norm(perp(v)))
  if (cmd === 'Twist') {
    const ang = (c * Math.PI) / 180
    return (p) => {
      const v = V.sub(p, a),
        u = dot(v, N) / L,
        theta = ang * (1 - (o.infinite === 'no' ? smooth(clamp(u, 0, 1)) : u))
      return V.add(a, rot(v, N, theta))
    }
  }
  if (cmd === 'Taper') {
    const begin = rad(c),
      end = rad(d)
    if (!(begin > 0) || end < 0)
      throw Error('La distància inicial ha de ser positiva i la final no pot ser negativa.')
    const X = typeof c === 'number' ? stable(N, ax.x) : unit(perp(c))
    return (p) => {
      const v = V.sub(p, a),
        h = dot(v, N),
        r = o.flat === 'yes' ? V.mul(X, dot(v, X)) : V.sub(v, V.mul(N, h)),
        s = end / begin - 1,
        f = o.infinite === 'yes' ? h / L : clamp(h / L, 0, 1)
      return V.add(p, V.mul(r, s * f))
    }
  }
  let M, angle, R, arcLength
  if (typeof c === 'number') {
    angle = (c * Math.PI) / 180
    if (!angle || Math.abs(angle) >= 2 * Math.PI)
      throw Error('L’angle ha d’estar entre −360 i 360 graus.')
    M = stable(N, ax.y)
    R = L / angle
    arcLength = L
  } else {
    const v = V.sub(c, a),
      h = norm(perp(c)),
      s = dot(v, N)
    if (h < 1e-11) throw Error('El punt de flexió és sobre l’eix.')
    M = unit(perp(c))
    R = (h * h + s * s) / (2 * h)
    angle = 2 * Math.atan2(h, s)
    arcLength = o.limittospine === 'yes' ? L : angle * R
    if (o.limittospine === 'yes') R = L / angle
  }
  const Z = V.cross(N, M)
  return (p) => {
    const v = V.sub(p, a),
      u = dot(v, N),
      h = dot(v, M),
      z = dot(v, Z),
      sym = o.symmetric === 'yes',
      s = clamp(u, sym ? -arcLength : 0, arcLength),
      t = s / arcLength,
      theta = t * angle,
      sign = s < 0 ? -1 : 1,
      atten = o.nonattenuated === 'no' ? smooth(Math.abs(t)) * sign : t,
      dtheta = atten * angle,
      extra = u - s,
      center = V.add(a, V.add(V.mul(N, R * Math.sin(theta)), V.mul(M, R * (1 - Math.cos(theta)))))
    return V.add(
      center,
      V.add(V.mul(Z, z), V.add(V.mul(rot(M, Z, dtheta), h), V.mul(rot(N, Z, theta), extra))),
    )
  }
}
const oldPoint = (m, id, t) => {
  const o = t(m.objects.findId(id))
  if (!o) throw Error('Objecte de referència desconegut.')
  return t(o.geometry())
}
function path(m, h, t, up) {
  const g = oldPoint(m, h.id, t)
  if (!(g instanceof m.r.Curve)) throw Error('Selecciona dues corbes de referència.')
  const c = t(g.duplicate()),
    q = closestCurveLocation(c, h.p)[1]
  if (q > (c.domain[0] + c.domain[1]) / 2) c.reverse()
  const map = curveLengthMap(c),
    [lo, hi] = c.domain,
    steps = 96,
    pts = [],
    tans = [],
    ups = [],
    N = new Vector3(),
    prev = new Vector3(),
    Q = new Quaternion()
  for (let i = 0; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps,
      v = unit(c.tangentAt(x))
    tans.push(v)
    pts.push(c.pointAt(x))
    if (!i) ups.push(stable(v, up))
    else {
      Q.setFromUnitVectors(prev.fromArray(tans[i - 1]), N.fromArray(v))
      ups.push(new Vector3(...ups[i - 1]).applyQuaternion(Q).toArray())
    }
  }
  const lengthAt = (u) => {
      if (u === lo) return 0
      if (u === hi) return map.total
      let a = 0,
        b = map.total
      for (let i = 0; i < 31; i++) {
        const s = (a + b) / 2
        if (map.parameter(s) < u) a = s
        else b = s
      }
      return (a + b) / 2
    },
    frame = (u) => {
      const f = clamp(((u - lo) / (hi - lo)) * steps, 0, steps),
        i = Math.min(steps - 1, Math.floor(f)),
        x = unit(c.tangentAt(u)),
        z = stable(x, V.add(V.mul(ups[i], i + 1 - f), V.mul(ups[i + 1], f - i)))
      return { o: c.pointAt(u), x, z, y: V.cross(z, x) }
    }
  return { c, map, frame, lengthAt }
}
function surface(m, h, t) {
  const g = oldPoint(m, h.id, t),
    brep = asBoundary(m, g, t)
  if (!brep) throw Error('Cal una superfície de referència.')
  const fs = t(brep.faces())
  let idx = Number.isInteger(h.face) ? h.face : 0
  if (idx >= fs.count) throw Error('La cara no existeix.')
  if (fs.count > 1 && !Number.isInteger(h.face))
    throw Error('Clica directament la cara de la polisuperfície.')
  const s = t(fs.get(idx)),
    U = s.domain(0),
    W = s.domain(1),
    point = (u, v) => s.pointAt(U[0] + (U[1] - U[0]) * u, W[0] + (W[1] - W[0]) * v),
    samples = Array.from({ length: 81 }, (_, i) => {
      const u = (i % 9) / 8,
        v = Math.floor(i / 9) / 8
      return { u, v, p: point(u, v) }
    })
  function project(p) {
    let { u, v } = samples.reduce((a, b) => (V.dist(a.p, p) < V.dist(b.p, p) ? a : b))
    for (let i = 0; i < 22; i++) {
      const P = point(u, v),
        h = 1e-5,
        du = V.mul(V.sub(point(u + h, v), point(u - h, v)), 1 / (2 * h)),
        dv = V.mul(V.sub(point(u, v + h), point(u, v - h)), 1 / (2 * h)),
        gap = V.sub(p, P),
        aa = dot(du, du),
        bb = dot(du, dv),
        cc = dot(dv, dv),
        den = aa * cc - bb * bb
      if (Math.abs(den) < 1e-24) break
      const x = dot(gap, du),
        y = dot(gap, dv),
        a = clamp(u + (x * cc - y * bb) / den, 0, 1),
        b = clamp(v + (y * aa - x * bb) / den, 0, 1)
      if (Math.abs(a - u) + Math.abs(b - v) < 1e-10) break
      u = a
      v = b
    }
    return [u, v]
  }
  const normal = (u, v) => {
      const a = s.normalAt(U[0] + (U[1] - U[0]) * u, W[0] + (W[1] - W[0]) * v)
      return unit(s.orientationIsReversed ? V.mul(a, -1) : a)
    },
    near = project(h.p),
    corner = near.map((x) => x > 0.5),
    edge = near.map((x, i) => (corner[i] ? 1 - x : x)),
    swap = edge[0] < edge[1]
  function orient(xy, inv) {
    let [u, v] = xy
    if (inv && swap) [u, v] = [v, u]
    u = corner[0] ? 1 - u : u
    v = corner[1] ? 1 - v : v
    return !inv && swap ? [v, u] : [u, v]
  }
  return { point, normal, project, orient }
}
function flow(m, cmd, args, opts, t, ax) {
  const [one, two] = args
  if (one.id === two.id) throw Error('Les referències han de ser diferents.')
  if (cmd === 'Flow') {
    const a = path(m, one, t, ax.n),
      b = path(m, two, t, ax.n)
    return (p) => {
      const u = closestCurveLocation(a.c, p)[1],
        f = a.frame(u),
        local = V.sub(p, f.o),
        sa = a.lengthAt(u),
        sb = opts.stretch === 'no' ? sa : (sa * b.map.total) / a.map.total,
        base = b.frame(b.map.parameter(sb)),
        dx = dot(local, f.x) + Math.max(0, sb - b.map.total)
      return V.add(
        base.o,
        V.add(V.mul(base.x, dx), V.add(V.mul(base.y, dot(local, f.y)), V.mul(base.z, dot(local, f.z)))),
      )
    }
  }
  const a = surface(m, one, t),
    b = surface(m, two, t)
  return (p) => {
    const uv = a.project(p),
      dest = opts.autoadjust === 'no' ? uv : b.orient(a.orient(uv, false), true),
      P = a.point(...uv),
      n = a.normal(...uv),
      N = b.normal(...dest),
      vertical = dot(V.sub(p, P), n)
    return V.add(b.point(...dest), V.mul(opts.preservenormal === 'yes' ? n : N, vertical))
  }
}
function rigidMap(map, c, scale) {
  const h = Math.max(scale * 1e-5, 1e-6),
    q = map(c),
    diff = (i) => {
      const a = [...c],
        b = [...c]
      a[i] += h
      b[i] -= h
      return V.sub(map(a), map(b))
    },
    x = unit(diff(0)),
    y = stable(x, diff(1)),
    z = unit(V.cross(x, y))
  return (p) => {
    const v = V.sub(p, c)
    return V.add(q, V.add(V.mul(x, v[0]), V.add(V.mul(y, v[1]), V.mul(z, v[2]))))
  }
}
export function executeMorph(m, cmd, ids, args, axes, opts) {
  if (opts.copy !== 'yes') m.editable(ids)
  return m.withObject(ids[0], (_, a, t) => {
    const map = cmd.startsWith('Flow')
      ? flow(m, cmd, args, opts, t, axes || planes.Top)
      : axial(cmd, args, opts, axes || planes.Top)
    return ids.map((id) =>
      m.withObject(id, (g, attr, k) => {
        const box = g.getBoundingBox(),
          P =
            opts.rigid === 'yes'
              ? rigidMap(map, V.mul(V.add(box.min, box.max), 0.5), V.dist(box.min, box.max))
              : map,
          result = morphObject(m, g, P, opts.preservestructure === 'yes', k)
        if (!result?.isValid) throw Error('La geometria deformada no és vàlida.')
        if (opts.copy !== 'yes') m.objects.delete(id)
        return m.checkId(m.objects.add(result, attr))
      }),
    )
  })
}
