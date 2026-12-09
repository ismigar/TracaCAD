import { V } from './math.js'
import { owned } from './model.js'
import { shape, unit } from './graph-gh2-geometry.js'
function tangentArc(a, t, b) {
  const delta = V.sub(b, a),
    normal = [-t[1], t[0], 0],
    center = V.add(a, V.mul(normal, V.dot(delta, delta) / (2 * V.dot(delta, normal))))
  const mid = V.add(center, V.mul(unit(V.add(V.sub(a, center), V.sub(b, center))), V.dist(a, center)))
  return [a, mid, b]
}
export function arch([rect, type, angle], p) {
  if (rect?.gh2Type !== 'rectangle' || ![0, 1, 2, 6].includes(type))
    throw Error('L’arc arquitectònic admet llinda plana, triangular, semicircular i Tudor.')
  const [o, a, , b] = rect.args[0],
    x = unit(V.sub(a, o)),
    y = unit(V.sub(b, o)),
    w = V.dist(a, o),
    h = V.dist(b, o),
    half = w / 2,
    theta = Math.min(Math.PI, Math.max(Math.PI / 180000, angle?.radians ?? angle))
  const place = ([u, v]) => V.add(o, V.add(V.mul(x, u), V.mul(y, v))),
    pt = (u, v) => [u, v, 0]
  let local = []
  if (type === 0) local = [[pt(0, h), pt(w, h)]]
  if (type === 1) {
    const rise = Math.min(h, half / Math.tan(theta / 2))
    local = [
      [pt(0, h - rise), pt(half, h)],
      [pt(half, h), pt(w, h - rise)],
    ]
  }
  if (type === 2) local = [[pt(0, h - half), pt(half, h), pt(w, h - half)]]
  if (type === 6) {
    const ratio = (t) => Math.sin(t / 4) / (Math.cos(t / 4) - Math.cos(t / 2))
    let t = theta
    if (h > 0 && ratio(t) > h / half) {
      let lo = t,
        hi = Math.PI
      for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2
        if (ratio(mid) > h / half) lo = mid
        else hi = mid
      }
      t = hi
    }
    if (t >= Math.PI - 1e-6) local = [[pt(0, h - half), pt(half, h), pt(w, h - half)]]
    else {
      const c = Math.cos(t / 4),
        s = Math.sin(t / 4),
        rise = half * ratio(t),
        spring = h - rise,
        knee = pt(half * (1 - c), spring + half * s)
      const left = [tangentArc(pt(0, spring), pt(0, 1), knee), tangentArc(knee, pt(s, c), pt(half, h))]
      const mirror = (part) => [...part].reverse().map(([u, v]) => pt(w - u, v))
      local = [...left, ...left.slice().reverse().map(mirror)]
    }
  }
  const parts = local.map((seg) => seg.map(place)),
    left = [o, parts[0][0]],
    right = [a, parts.at(-1).at(-1)],
    r = p.kernel ?? p.model?.r
  return owned((keep) => {
    function compound(parts) {
      const joined = keep(new r.PolyCurve())
      for (const seg of parts) {
        if (V.dist(seg[0], seg.at(-1)) < 1e-12) continue
        const ok =
          seg.length === 2
            ? joined.appendLine(keep(new r.Line(...seg)))
            : joined.appendArc(keep(r.Arc.createFromPoints(...seg)))
        if (!ok) throw Error('S’ha interromput la connexió de l’arc.')
      }
      if (!joined.isValid) throw Error('Silueta d’arc invàlida.')
      return shape('Native', [joined.encode()])
    }
    const curve =
      parts.length === 1 ? shape(parts[0].length === 2 ? 'Line' : 'Arc', parts[0]) : compound(parts)
    return [
      curve,
      shape('Line', left),
      shape('Line', right),
      compound([[right[1], right[0]], [a, o], left, ...parts]),
    ]
  })
}
