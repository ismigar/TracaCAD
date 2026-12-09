import { V } from './math.js'
import { owned } from './model.js'
const point = (label) => ({ type: 'point', label }),
  num = (label, measure = 'radius') => ({ type: 'number', label, measure })
const center = point('Centre'),
  radius = num('Radi'),
  height = num('Alçada', 'height'),
  a = point('Primer vèrtex'),
  b = point('Vèrtex oposat')
const spec = (label, ...args) => [label, 'Malles', args]
export const meshPrimitiveCommands = {
  MeshPlane: spec('Pla de malla', a, b),
  MeshBox: spec('Caixa de malla', a, b, { ...height, optional: true }),
  MeshSphere: spec('Esfera de malla', center, radius),
  MeshEllipsoid: spec(
    'El·lipsoide de malla',
    center,
    point('Extrem del primer semieix'),
    point('Extrem del segon semieix'),
    height,
  ),
  MeshCylinder: spec('Cilindre de malla', center, radius, height),
  MeshCone: spec('Con de malla', center, radius, height),
  MeshTruncatedCone: spec('Tronc de con de malla', center, radius, height, num('Radi superior')),
  MeshTorus: spec('Tor de malla', center, num('Radi de la corona'), num('Radi del tub')),
}
const optionRules = {
  MeshBox: { xcount: [1, 100], ycount: [1, 100], zcount: [1, 100] },
  MeshPlane: { xcount: [1, 256], ycount: [1, 256] },
  MeshSphere: { aroundfaces: [3, 512], verticalfaces: [2, 256] },
  MeshEllipsoid: { aroundfaces: [3, 512], verticalfaces: [2, 256] },
  MeshCone: {
    aroundfaces: [3, 512],
    verticalfaces: [1, 256],
    solid: ['yes', 'no'],
    capfacestyle: ['tri'],
  },
  MeshCylinder: {
    aroundfaces: [3, 512],
    verticalfaces: [1, 256],
    solid: ['yes', 'no'],
    capfacestyle: ['tri'],
  },
  MeshTruncatedCone: {
    aroundfaces: [3, 512],
    verticalfaces: [1, 256],
    solid: ['yes', 'no'],
    capfacestyle: ['tri'],
  },
  MeshTorus: { aroundfaces: [3, 512], verticalfaces: [3, 256] },
}
export function meshPrimitiveOption(cmd, raw) {
  const match = /^_?([a-z]+)=_?(\w+)$/i.exec(raw)
  if (!Object.hasOwn(meshPrimitiveCommands, cmd) || !match) return null
  const key = match[1].toLowerCase(),
    rule = optionRules[cmd][key],
    value = match[2].toLowerCase()
  if (!rule) throw Error('Opció de malla desconeguda «' + match[1] + '».')
  if (typeof rule[0] === 'number') {
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < rule[0] || n > rule[1])
      throw Error('Subdivisions fora del rang admès per ' + key + '.')
    return { key, value: n }
  }
  if (!rule.includes(value)) throw Error('Valor de malla incompatible per ' + key + '.')
  return { key, value }
}
function nonzero(v, label) {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-9) throw Error(label + ' ha de ser diferent de zero.')
  return v
}
function positive(v, label) {
  if (!(v > 0) || !Number.isFinite(v)) throw Error(label + ' ha de ser positiu.')
  return v
}
const framePoint = (origin, axes, x, y, z) =>
  V.add(origin, V.add(V.add(V.mul(axes.x, x), V.mul(axes.y, y)), V.mul(axes.n, z)))
function boxMesh(mesh, cmd, [a, b, c], axes, opt) {
  const delta = V.sub(b, a),
    sizes = [
      nonzero(V.dot(delta, axes.x), 'L’amplada'),
      nonzero(V.dot(delta, axes.y), 'La fondària'),
      cmd === 'MeshBox' ? nonzero(c ?? Math.abs(V.dot(delta, axes.x)), 'L’alçada') : 0,
    ]
  const dims = [opt.xcount ?? 1, opt.ycount ?? 1, opt.zcount ?? 1],
    rows = new Map()
  const reverse = sizes[0] * sizes[1] * (sizes[2] || 1) < 0
  function vertex(i, j, k) {
    const key = [i, j, k].join('/')
    if (!rows.has(key))
      rows.set(
        key,
        mesh.vertex(
          framePoint(
            a,
            axes,
            (i / dims[0]) * sizes[0],
            (j / dims[1]) * sizes[1],
            (k / dims[2]) * sizes[2],
          ),
        ),
      )
    return rows.get(key)
  }
  for (const normal of cmd === 'MeshPlane' ? [2] : [0, 1, 2]) {
    const u = (normal + 1) % 3,
      v = (normal + 2) % 3
    for (const side of cmd === 'MeshPlane' ? [0] : [0, dims[normal]])
      for (let i = 0; i < dims[u]; i++)
        for (let j = 0; j < dims[v]; j++) {
          const quad = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ].map(([du, dv]) => {
            const p = [0, 0, 0]
            p[normal] = side
            p[u] = i + du
            p[v] = j + dv
            return vertex(...p)
          })
          if (reverse !== (side === 0 && cmd === 'MeshBox')) quad.reverse()
          mesh.face(quad)
        }
  }
}
function revolvedMesh(mesh, cmd, [a, b, c, d], axes, opt) {
  const sphere = cmd === 'MeshSphere' || cmd === 'MeshEllipsoid',
    torus = cmd === 'MeshTorus'
  const around = opt.aroundfaces ?? 24,
    vertical = opt.verticalfaces ?? (sphere ? 12 : torus ? 12 : 1)
  let h,
    rx,
    ry,
    top,
    local = axes
  if (cmd === 'MeshEllipsoid') {
    const vec = V.sub(b, a),
      proj = V.sub(vec, V.mul(axes.n, V.dot(vec, axes.n)))
    rx = positive(Math.hypot(...proj), 'El primer semieix')
    const x = V.mul(proj, 1 / rx),
      y = V.cross(axes.n, x)
    ry = positive(Math.abs(V.dot(V.sub(c, a), y)), 'El segon semieix')
    h = positive(Math.abs(d), 'El tercer semieix')
    local = { x, y, n: axes.n }
  } else {
    rx = ry = positive(b, 'El radi')
    if (sphere) h = rx
    else if (torus) {
      positive(c, 'El radi del tub')
      if (c >= rx) throw Error('El radi del tub ha de ser menor que el de la corona.')
    } else {
      h = nonzero(c, 'L’alçada')
      top = cmd === 'MeshCone' ? 0 : cmd === 'MeshCylinder' ? rx : positive(d, 'El radi superior')
    }
  }
  const rings = []
  function point(x, y, z) {
    return mesh.vertex(framePoint(a, local, x, y, z))
  }
  const shell = (idx, reverse) => mesh.face(reverse ? idx.reverse() : idx)
  function pole(z) {
    return [point(0, 0, z)]
  }
  for (let j = 0; j <= (torus ? vertical - 1 : vertical); j++) {
    if (sphere && (j === 0 || j === vertical)) {
      rings.push(pole(j === 0 ? -h : h))
      continue
    }
    if (top === 0 && j === vertical) {
      rings.push(pole(h))
      continue
    }
    const v = j / vertical
    rings.push(
      Array.from({ length: around }, (_, i) => {
        const ang = (2 * Math.PI * i) / around
        if (sphere) {
          const lat = Math.PI * (v - 0.5)
          return point(
            rx * Math.cos(lat) * Math.cos(ang),
            ry * Math.cos(lat) * Math.sin(ang),
            h * Math.sin(lat),
          )
        }
        if (torus) {
          const minor = 2 * Math.PI * v,
            dist = rx + c * Math.cos(minor)
          return point(dist * Math.cos(ang), dist * Math.sin(ang), c * Math.sin(minor))
        }
        const radius = rx * (1 - v) + top * v
        return point(radius * Math.cos(ang), radius * Math.sin(ang), h * v)
      }),
    )
  }
  const flip = !sphere && !torus && h < 0
  for (let j = 0; j < vertical; j++) {
    const low = rings[j],
      high = rings[(j + 1) % rings.length]
    for (let i = 0; i < around; i++) {
      const k = (i + 1) % around
      if (low.length === 1) shell([low[0], high[k], high[i]], flip)
      else if (high.length === 1) shell([low[i], low[k], high[0]], flip)
      else shell([low[i], low[k], high[k], high[i]], flip)
    }
  }
  if (!sphere && !torus && opt.solid !== 'no') {
    for (const j of [0, vertical]) {
      if (rings[j].length === 1) continue
      const center = point(0, 0, j ? h : 0)
      for (let i = 0; i < around; i++)
        shell([center, rings[j][i], rings[j][(i + 1) % around]], flip !== (j === 0))
    }
  }
}
export function createMeshPrimitive(model, cmd, args, axes, opts = {}) {
  return owned((keep) => {
    const m = keep(new model.r.Mesh()),
      v = keep(m.vertices()),
      f = keep(m.faces())
    const mesh = {
      vertex(p) {
        return v.add(...p)
      },
      face(ids) {
        if (ids.length === 3) f.addTriFace(...ids)
        else f.addQuadFace(...ids)
      },
    }
    if (cmd === 'MeshPlane' || cmd === 'MeshBox') boxMesh(mesh, cmd, args, axes, opts)
    else revolvedMesh(mesh, cmd, args, axes, opts)
    keep(m.normals()).computeNormals()
    m.compact()
    if (!m.isValid) throw Error('Les dimensions generen una malla invàlida.')
    return [model.checkId(model.objects.addMesh(m, keep(model.attr(meshPrimitiveCommands[cmd][0]))))]
  })
}
