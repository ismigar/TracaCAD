import * as T from 'three'
import { V } from './math.js'
import { modelTree, rayHits } from './cad-spatial-query.js'
import { toNewKernel } from './cad-kernel-bridge.js'
import { nearestSurface } from './cad-curve-edit.js'
const confirm = { type: 'confirm', label: 'Opcions d’anàlisi o Retorn per aplicar', optional: true }
const labels = {
  CurvatureAnalysis: 'Anàlisi de curvatura',
  ThicknessAnalysis: 'Anàlisi de gruix',
  EMap: 'Anàlisi amb mapa de reflexió',
  Zebra: 'Anàlisi amb franges reflectides',
}
export const surfaceAnalysisCommands = Object.fromEntries(
  Object.entries(labels).flatMap(([cmd, label]) => [
    [cmd, [label, 'Anàlisi', [confirm], 1]],
    [cmd + 'Off', ['Desactiva ' + label.toLowerCase(), 'Anàlisi', [], 0]],
  ]),
)
export function surfaceAnalysisOption(cmd, s) {
  if (!Object.hasOwn(labels, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.+)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    n = Number(v)
  if (
    cmd === 'CurvatureAnalysis' &&
    key === 'style' &&
    ['gaussian', 'mean', 'minradius', 'maxradius'].includes(value)
  )
    return { key, value }
  if (
    ['CurvatureAnalysis', 'ThicknessAnalysis'].includes(cmd) &&
    ['min', 'max'].includes(key) &&
    Number.isFinite(n) &&
    (cmd !== 'ThicknessAnalysis' || n >= 0)
  )
    return { key, value: n }
  if (cmd === 'Zebra' && key === 'stripes' && Number.isInteger(n) && n >= 2 && n <= 80)
    return { key, value: n }
  if (cmd === 'Zebra' && key === 'direction' && ['vertical', 'horizontal'].includes(value))
    return { key, value }
  throw Error('Opció d’anàlisi de superfície no admesa.')
}
const xyz = (p) => [p.X, p.Y, p.Z],
  of = (p) => [p.x, p.y, p.z]
export function curvatureAtFace(face, u, v) {
  const val = face.evaluate(u, v, 2)
  if (!val[0] || val[2].length < 5) return null
  const [su, sv, suu, suv, svv] = val[2].map(xyz),
    cross = V.cross(su, sv),
    len = Math.hypot(...cross)
  if (len < 1e-15) return null
  const n = V.mul(cross, (face.orientationIsReversed ? -1 : 1) / len),
    E = V.dot(su, su),
    F = V.dot(su, sv),
    G = V.dot(sv, sv),
    L = V.dot(suu, n),
    M = V.dot(suv, n),
    N = V.dot(svv, n),
    den = E * G - F * F
  if (den <= 0) return null
  const K = (L * N - M * M) / den,
    H = (E * N - 2 * F * M + G * L) / (2 * den),
    delta = Math.sqrt(Math.max(0, H * H - K)),
    major = Math.max(Math.abs(H + delta), Math.abs(H - delta)),
    minor = Math.min(Math.abs(H + delta), Math.abs(H - delta))
  return {
    gaussian: K,
    mean: H,
    minradius: major > 1e-12 ? 1 / major : Infinity,
    maxradius: minor > 1e-12 ? 1 / minor : Infinity,
    n,
  }
}
function discreteCurvature(tree) {
  const vertices = new Map(),
    key = (p) => p.join('/'),
    at = (p) => {
      const k = key(p)
      if (!vertices.has(k))
        vertices.set(k, { angle: 0, area: 0, lap: [0, 0, 0], n: [0, 0, 0], edges: new Map() })
      return vertices.get(k)
    }
  for (const f of tree.triangles) {
    const p = f.p,
      vec = p.map((p, i) => V.sub(f.p[(i + 1) % 3], p)),
      A = Math.hypot(...V.cross(vec[0], vec[1])) / 2
    const angles = p.map((x, i) =>
      Math.acos(
        Math.max(
          -1,
          Math.min(1, V.dot(V.unit(V.sub(p[(i + 1) % 3], x)), V.unit(V.sub(p[(i + 2) % 3], x)))),
        ),
      ),
    )
    for (let i = 0; i < 3; i++) {
      const v = at(p[i])
      v.angle += angles[i]
      v.area += A / 3
      v.n = V.add(v.n, V.mul(f.n, A))
      for (const j of [(i + 1) % 3, (i + 2) % 3]) {
        const z = 3 - i - j,
          weight = 1 / Math.tan(angles[z])
        v.lap = V.add(v.lap, V.mul(V.sub(p[j], p[i]), weight))
        const k = key(p[j])
        v.edges.set(k, (v.edges.get(k) || 0) + 1)
      }
    }
  }
  const values = new Map()
  for (const [k, v] of vertices) {
    const K = ((Array.from(v.edges.values()).includes(1) ? Math.PI : 2 * Math.PI) - v.angle) / v.area,
      H = V.dot(v.lap, V.unit(v.n)) / (4 * v.area),
      delta = Math.sqrt(Math.max(0, H * H - K)),
      m = Math.max(Math.abs(H + delta), Math.abs(H - delta)),
      l = Math.min(Math.abs(H + delta), Math.abs(H - delta))
    values.set(k, {
      gaussian: K,
      mean: H,
      minradius: m ? 1 / m : Infinity,
      maxradius: l ? 1 / l : Infinity,
    })
  }
  return values
}
export function thicknessAt(tree, p, n, tolerance) {
  const length = Math.hypot(...n)
  if (!length) return NaN
  let best = Infinity
  for (const s of [-1, 1]) {
    const d = V.mul(n, s / length),
      hit = rayHits(tree, p, d, Math.max(1e-8, tolerance * 0.03))[0]
    if (hit) best = Math.min(best, hit.k)
  }
  return best
}
const vertex =
  'varying vec3 n; varying vec3 eye; attribute float tracaPhysical; varying float scalar; void main(){vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal);eye=p.xyz;scalar=tracaPhysical;gl_Position=projectionMatrix*p;}'
const renderStart =
  'varying vec3 n; varying vec3 eye; varying float scalar; uniform vec2 limits; uniform float bands; uniform float orientation; void main(){vec3 normal=normalize(n);vec3 incident=isOrthographic?vec3(0.,0.,-1.):normalize(eye);vec3 r=reflect(incident,normal);'
const shaders = {
  Zebra:
    'float phase=(orientation<.5?r.x:r.y)*bands;float d=max(fwidth(phase),0.001);float light=smoothstep(-d,d,sin(phase*3.14159265));gl_FragColor=vec4(vec3(mix(.035,.94,light)),1.);',
  EMap: 'float sky=.09+.42*(r.y*.5+.5);vec3 color=mix(vec3(.035,.06,.1),vec3(.48,.55,.62),sky);float key=smoothstep(.49,.52,r.y)*smoothstep(.03,.06,r.x)*(1.-smoothstep(.75,.78,r.x));float rim=smoothstep(.84,.87,-r.x)*smoothstep(-.12,-.08,r.y);color+=vec3(.85,.81,.7)*key+vec3(.61,.72,.85)*rim;gl_FragColor=vec4(color,1.);',
  CurvatureAnalysis:
    'float f=clamp((scalar-limits.x)/max(limits.y-limits.x,1e-10),0.,1.);vec3 rgb=clamp(1.5-abs(4.*f-vec3(3.,2.,1.)),0.,1.);gl_FragColor=vec4(rgb,1.);',
  ThicknessAnalysis:
    'float f=(scalar-limits.x)/max(limits.y-limits.x,1e-10);vec3 rgb=f>1.?vec3(1.):mix(vec3(.92,.035,.07),vec3(.06,.22,.96),clamp(f,0.,1.));gl_FragColor=vec4(rgb,1.);',
}
export class CadSurfaceAnalysis {
  constructor(m) {
    this.m = m
    this.items = new Map()
    this.version = 0
    this.cache = new WeakMap()
  }
  apply(cmd, ids = [], args = [], opts = {}) {
    if (!surfaceAnalysisCommands[cmd]) return false
    const mode = cmd.replace(/Off$/, '')
    if (cmd.endsWith('Off')) {
      for (const [key, val] of this.items) if (val.mode === mode) this.items.delete(key)
    } else {
      if (!ids.length) throw Error('Selecciona objectes per analitzar.')
      if (opts.max !== undefined && opts.min !== undefined && !(opts.max > opts.min))
        throw Error('El màxim ha de ser superior al mínim.')
      for (const id of ids)
        this.m.withObject(id, (g, a, t) => {
          const r = this.m.r
          if (
            !(
              g instanceof r.Surface ||
              g instanceof r.Brep ||
              g instanceof r.Mesh ||
              g instanceof r.SubD ||
              g instanceof r.Extrusion
            )
          )
            throw Error('Selecciona una superfície, un sòlid o una malla.')
          if (mode === 'ThicknessAnalysis') {
            const closed = g.isSolid ?? g.isClosed ?? false
            if (!closed) throw Error('L’anàlisi de gruix requereix un sòlid tancat.')
          }
        })
      for (const id of ids) this.items.set(id, { mode, opts: { ...opts } })
    }
    this.version++
    return true
  }
  scalars(id, mode, object, opts) {
    const m = this.m,
      g = object.geometry,
      p = g.getAttribute('position'),
      norm = g.getAttribute('normal'),
      tree = modelTree(m, id),
      kind = m.entries().find((x) => x.id === id)?.kind,
      values = new Float32Array(p.count),
      style = opts.style || 'gaussian'
    if (mode === 'ThicknessAnalysis') {
      for (let i = 0; i < p.count; i++)
        values[i] = thicknessAt(
          tree,
          [p.getX(i), p.getY(i), p.getZ(i)],
          [norm.getX(i), norm.getY(i), norm.getZ(i)],
          m.settings.modelAbsoluteTolerance,
        )
    } else if (kind === 'Mesh' || kind === 'SubD') {
      const field = discreteCurvature(tree)
      for (let i = 0; i < p.count; i++) {
        const a = [p.getX(i), p.getY(i), p.getZ(i)]
        values[i] = field.get(a.join('/'))?.[style] ?? NaN
      }
    } else
      m.withObject(id, (g, attr, t) => {
        const r = m.r,
          b =
            g instanceof r.Brep
              ? g
              : g instanceof r.Extrusion
                ? t(g.toBrep(true))
                : t(r.Brep.createFromSurface(g)),
          idx = object.userData.faceIndex ?? 0,
          old = t(t(b.faces()).get(idx)),
          newer = toNewKernel(m, b, t),
          face = t(t(newer.faces).get(idx)),
          U = old.domain(0),
          W = old.domain(1),
          seen = new Map()
        const sphere = face.tryGetSphere(m.settings.modelAbsoluteTolerance * 0.001),
          flat = old.isPlanar(m.settings.modelAbsoluteTolerance * 0.001),
          constant = flat
            ? ['minradius', 'maxradius'].includes(style)
              ? Infinity
              : 0
            : sphere[0]
              ? curvatureAtFace(face, (U[0] + U[1]) / 2, (W[0] + W[1]) / 2)?.[style]
              : undefined
        if (constant !== undefined) {
          values.fill(constant)
          return
        }
        for (let i = 0; i < p.count; i++) {
          const point = [p.getX(i), p.getY(i), p.getZ(i)],
            key = point.join('/')
          if (!seen.has(key)) {
            const { u, v } = nearestSurface(old, point),
              clip = (x, [a, b]) => Math.min(b - (b - a) * 1e-8, Math.max(a + (b - a) * 1e-8, x))
            seen.set(key, curvatureAtFace(face, clip(u, U), clip(v, W))?.[style] ?? NaN)
          }
          values[i] = seen.get(key)
        }
      })
    const finite = Array.from(values)
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
      min = opts.min ?? (finite[0] || 0),
      max = opts.max ?? finite.at(-1) ?? 1,
      pad = Math.max(1e-5, Math.abs(min) * 1e-3)
    for (let i = 0; i < values.length; i++)
      if (!Number.isFinite(values[i])) values[i] = (max + pad) * 2 + 1
    return { values, min: min === max ? min - pad : min, max: min === max ? max + pad : max }
  }
  materialFor(id, o) {
    const item = this.items.get(id)
    if (!item || !o?.geometry || !o.userData.face) return null
    const key = item.mode + JSON.stringify(item.opts),
      cached = this.cache.get(o)
    if (cached?.version === this.version && cached.rev === this.m.revision && cached.key === key)
      return cached.material
    const store = (o.userData.displayMaterials ??= new Map())
    let material = store.get(item.mode)
    if (!material) {
      material = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {
          limits: { value: new T.Vector2(0, 1) },
          bands: { value: 9 },
          orientation: { value: 0 },
        },
        clipping: true,
        vertexShader: '#include <clipping_planes_pars_vertex>\n' + vertex.replace('gl_Position=projectionMatrix*p;', 'gl_Position=projectionMatrix*p;vec4 mvPosition=p;\n#include <clipping_planes_vertex>\n'),
        fragmentShader: '#include <clipping_planes_pars_fragment>\n' + renderStart.replace('void main(){', 'void main(){\n#include <clipping_planes_fragment>\n') + shaders[item.mode] + '}',
      })
      store.set(item.mode, material)
    }
    if (item.mode === 'CurvatureAnalysis' || item.mode === 'ThicknessAnalysis') {
      const data = this.scalars(id, item.mode, o, item.opts)
      o.geometry.setAttribute('tracaPhysical', new T.BufferAttribute(data.values, 1))
      material.uniforms.limits.value.set(data.min, data.max)
    } else if (!o.geometry.hasAttribute('tracaPhysical'))
      o.geometry.setAttribute(
        'tracaPhysical',
        new T.BufferAttribute(new Float32Array(o.geometry.getAttribute('position').count), 1),
      )
    material.uniforms.bands.value = item.opts.stripes ?? 9
    material.uniforms.orientation.value = item.opts.direction === 'horizontal' ? 1 : 0
    this.cache.set(o, { rev: this.m.revision, version: this.version, key, material })
    return material
  }
}
