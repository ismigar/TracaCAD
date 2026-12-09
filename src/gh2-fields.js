import { sampleIsovist } from './gh2-isovist17.js'
import {thinVectorAt} from './gh2-surface-queries.js'
import { functionAt } from './gh2-functions.js'
import { withCurve, closestCurveLocation } from './graph-curves.js'
import { item } from './gh2-archive.js'

// Ken Perlin's published reference permutation, also distributed with Three.js's ImprovedNoise.
// The simplex lattice uses Stefan Gustavson's three-dimensional corner ordering.
const permutation = [
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225, 140, 36, 103, 30, 69, 142, 8,
  99, 37, 240, 21, 10, 23, 190, 6, 148, 247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35,
  11, 32, 57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175, 74, 165, 71, 134, 139,
  48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122, 60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245,
  40, 244, 102, 143, 54, 65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169, 200, 196,
  135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64, 52, 217, 226, 250, 124, 123, 5, 202,
  38, 147, 118, 126, 255, 82, 85, 212, 207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183,
  170, 213, 119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9, 129, 22, 39, 253,
  19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104, 218, 246, 97, 228, 251, 34, 242, 193, 238,
  210, 144, 12, 191, 179, 162, 241, 81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106,
  157, 184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93, 222, 114, 67, 29, 24,
  72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180,
]

const perm = (i) => permutation[i & 255]
// Two-dimensional simplex lattice with eight signed axis gradients.
export function simplex2(x, y) {
  const F = (Math.sqrt(3)-1)/2, G=(3-Math.sqrt(3))/6
  const i=Math.floor(x+(x+y)*F),j=Math.floor(y+(x+y)*F),u=x-i+(i+j)*G,v=y-j+(i+j)*G
  const ix=u>v?1:0,iy=1-ix
  const corner=(a,b,dx,dy)=>{
    const radius=0.5-a*a-b*b
    if(radius<=0)return 0
    const h=perm(i+dx+perm(j+dy))&7,q=h<4?a:b,r=h<4?b:a
    return radius**4*((h&1?-q:q)+(h&2?-2:2)*r)
  }
  return 40*(corner(u,v,0,0)+corner(u-ix+G,v-iy+G,ix,iy)+corner(u-1+2*G,v-1+2*G,1,1))
}
export function simplex3(x, y, z) {
  const skew = (x + y + z) / 3,
    i = Math.floor(x + skew),
    j = Math.floor(y + skew),
    k = Math.floor(z + skew)
  const unskew = (i + j + k) / 6,
    rel = [x - i + unskew, y - j + unskew, z - k + unskew]
  const order = [0, 1, 2].sort((a, b) => rel[b] - rel[a])
  const offsets = [0, 0, 0]
  let sum = 0
  for (let n = 0; n < 4; n++) {
    const [a, b, c] = rel.map((v, t) => v - offsets[t] + n / 6)
    const t = 0.6 - a * a - b * b - c * c
    if (t > 0) {
      const h = perm(i + offsets[0] + perm(j + offsets[1] + perm(k + offsets[2]))) & 15
      const u = h < 8 ? a : b,
        v = h < 4 ? b : h === 12 || h === 14 ? a : c
      sum += t ** 4 * ((h & 1 ? -u : u) + (h & 2 ? -v : v))
    }
    if (n < 3) offsets[order[n]] = 1
  }
  return 32 * sum
}
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const coords = (p) => {
  const v = p?.p ?? p?.v ?? p
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    throw Error('Coordenades del camp GH2 invàlides.')
  return v
}
import { V } from './math.js'
const vector = (v) => ({ kind: 'vector', v })
const mapped = (m, [x, y, z]) => [0, 4, 8].map((i) => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3])
// The two auxiliary coordinate frames decorrelate the three samples used for a vector field.
const frames = [
  [
    [0.615117, -0.217457, -0.757855],
    [0.520828, 0.833703, 0.183512],
    [0.59192, -0.507594, 0.626083],
    [62.128645, -25.166095, 3.946882],
  ],
  [
    [-0.293315, -0.511723, -0.807531],
    [0.218409, 0.786477, -0.577712],
    [0.930733, -0.345823, -0.118921],
    [-81.664582, 59.326598, -41.00548],
  ],
].map(([x, y, z, t]) => {
  const inv = [V.cross(y, z), V.cross(z, x), V.cross(x, y)],
    det = V.dot(x, inv[0])
  return (p) => inv.map((row, i) => V.dot(p, row) / det + t[i])
})
function sampleLayers(f, position) {
  return f.weights.reduce((sum, w, i) => sum + w * simplex3(...position.map((v) => v * f.scales[i])), 0)
}
const fieldKernels = new WeakMap()
function projection(g, q, field) {
  if (g?.kind === 'point') return g.p
  if (g?.kind === 'plane') {
    const d = V.dot(V.sub(q, g.origin), g.n)
    return V.sub(q, V.mul(g.n, d))
  }
  if (g?.op === 'Sphere' || g?.op === 'Circle') {
    let delta = V.sub(q, g.args[0])
    if (g.op === 'Circle') delta = V.sub(delta, V.mul(g.plane.n, V.dot(delta, g.plane.n)))
    const d = Math.hypot(...delta)
    return V.add(g.args[0], V.mul(d ? V.mul(delta, 1 / d) : g.plane.x, g.args[1]))
  }
  if (g?.op === 'Line' || g?.op === 'Polyline') {
    const pts = g.op === 'Line' ? g.args : g.args[0]
    let best,
      dist = Infinity
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        v = V.sub(pts[i], a),
        den = V.dot(v, v),
        t = den ? Math.min(1, Math.max(0, V.dot(V.sub(q, a), v) / den)) : 0,
        p = V.add(a, V.mul(v, t)),
        d = V.dist(p, q)
      if (d < dist) {
        best = p
        dist = d
      }
    }
    if (best) return best
  }
  if (!fieldKernels.has(field)) throw Error('La forma del camp requereix un avaluador geomètric.')
  return withCurve(g, fieldKernels.get(field), (c) => closestCurveLocation(c, q)[0].p)
}
function physical(field, q, vector) {
  const p = coords(q),
    near = field.shapes.map((s) => {
      const hit = projection(s, p, field),
        d = V.dist(p, hit)
      return [hit, d]
    })
  if (!near.length) throw Error('El camp de distàncies no conté formes.')
  const points = field.nearest ? [near.reduce((best, item) => (item[1] < best[1] ? item : best))] : near
  if (!vector) return points.reduce((sum, [, d]) => sum + functionAt(field.falloff, d), 0)
  return points.reduce(
    (sum, [hit, d]) => (d ? V.add(sum, V.mul(V.sub(p, hit), functionAt(field.falloff, d) / d)) : sum),
    [0, 0, 0],
  )
}
const physicalField = (type, [shapes, falloff, nearest], p) => {
  if (!shapes.length) throw Error('Cal almenys una forma per generar el camp GH2.')
  const field = { kind: 'gh2Field', type, shapes, falloff, nearest }
  if (p?.kernel || p?.model) fieldKernels.set(field, p)
  return [field]
}
export function scalarAt(field, point) {
  if (Number.isFinite(field)) return field
  if (field?.kind === 'vector') return Math.hypot(...coords(field))
  if (field?.kind === 'gh2Field') {
    if (field.type === 'isovist3D') return sampleIsovist(field,point)
    if (field.type === 'thinVector') return Math.hypot(...thinVectorAt(field,point))
    if (field.type === 'sum') return scalarAt(field.a, point) + scalarAt(field.b, point)
    if (field.type === 'shapeDistance') return physical(field, point, false)
    if (field.type === 'shapeFlee') return Math.hypot(...physical(field, point, true))
    if (field.type === 'transition') {
      const u = scalarAt(field.factor, point)
      return (1 - u) * scalarAt(field.a, point) + u * scalarAt(field.b, point)
    }
    if (field.type === 'simplexScalar')
      return (
        field.min +
        (field.max - field.min) *
          (0.5 + 0.5 * sampleLayers(field, mapped(field.map ?? identity, coords(point))))
      )
    if (field.type === 'simplexVector') return Math.hypot(...vectorAt(field, point))
    if (field.type === 'distancePoints')
      return Math.min(...field.points.map((p) => Math.hypot(...p.map((v, i) => v - coords(point)[i]))))
  }
  throw Error('El camp GH2 no té un avaluador escalar per a aquestes dades.')
}
export function vectorAt(field, point) {
  if (field?.kind === 'vector') return coords(field)
  if (field?.type === 'thinVector') return thinVectorAt(field,point)
  if (field?.type === 'sum') return V.add(vectorAt(field.a, point), vectorAt(field.b, point))
  if (field?.type === 'shapeDistance') return [0, 0, physical(field, point, false)]
  if (field?.type === 'shapeFlee') return physical(field, point, true)
  if (field?.type === 'transition') {
    const u = scalarAt(field.factor, point)
    return V.add(V.mul(vectorAt(field.a, point), 1 - u), V.mul(vectorAt(field.b, point), u))
  }
  if (field?.type === 'simplexVector') {
    const p = mapped(field.map ?? identity, coords(point))
    return [...frames.map((frame) => sampleLayers(field, frame(p))), sampleLayers(field, p)]
  }
  if (Number.isFinite(field) || ['simplexScalar','isovist3D'].includes(field?.type)) return [0, 0, scalarAt(field, point)]
  throw Error('El camp GH2 no té un avaluador vectorial per a aquestes dades.')
}
export function readStoredField(n) {
  const guid = item(n, '__ioid')
  if (!['00000000-e73b-4f33-8902-2092d9a63a11', '00000000-a381-419c-9afd-8a1933307dc2'].includes(guid))
    return undefined
  const map = item(n, '_map'),
    weights = item(n, '_φ'),
    scales = item(n, '_λ')
  const type = guid.includes('e73b-') ? 'simplexScalar' : 'simplexVector'
  if (
    !Array.isArray(map) ||
    map.length !== 16 ||
    !map.every(Number.isFinite) ||
    !Array.isArray(weights) ||
    weights.length > 8 ||
    !weights.length ||
    !scales ||
    weights.length !== scales.length ||
    ![...weights, ...scales].every(Number.isFinite)
  )
    return { kind: 'unavailable', reason: 'Camp de soroll GH2 invàlid.' }
  return {
    kind: 'gh2Field',
    type,
    map,
    weights,
    scales,
    min: item(n, 'Minimum') ?? -1,
    max: item(n, 'Maximum') ?? 1,
  }
}
export const fieldOps = {
  gh2DistanceField: (v, p) => physicalField('shapeDistance', v, p),
  gh2FleeField: (v, p) => physicalField('shapeFlee', v, p),
  gh2TransitionField: ([a, b, factor]) => [{ kind: 'gh2Field', type: 'transition', a, b, factor }],
  gh2SimpleScalarNoise: ([min, max, wave]) => {
    if (![min, max, wave].every(Number.isFinite) || wave === 0)
      throw Error('Mides del soroll GH2 no vàlides.')
    return [{ kind: 'gh2Field', type: 'simplexScalar', min, max, weights: [1], scales: [1 / wave] }]
  },
  gh2SimpleVectorNoise: ([amplitude, wave]) => {
    if (!Number.isFinite(amplitude) || !Number.isFinite(wave) || wave === 0)
      throw Error('Paràmetres del camp vectorial GH2 invàlids.')
    return [{ kind: 'gh2Field', type: 'simplexVector', weights: [amplitude], scales: [1 / wave] }]
  },
  gh2EvaluateField: ([f, p]) => [
    scalarAt(f, p),
    { ...vector(vectorAt(f, p)), gh2Meta: { 'Display·Anchor': p } },
  ],
}
