import { meshData, meshShape } from './gh2-mesh-data.js'
import { gradientAt } from './gh2-gradient-evaluate.js'
import { V } from './math.js'

const symbols = [
  'square',
  'controlpoint',
  'activepoint',
  'cross',
  'circle',
  'roundcontrolpoint',
  'roundactivepoint',
  'triangle',
  'heart',
  'chevron',
  'clover',
  'tag',
  'asterisk',
  'pin',
  'arrowtail',
  'arrowtip',
  'diamond',
  'diamondcontrolpoint',
]
const alias = {
  x: 'cross',
  plus: 'plus',
  '+': 'plus',
  '*': 'asterisk',
  star: 'asterisk',
  round: 'circle',
  o: 'circle',
  disc: 'circle',
  dot: 'circle',
  simple: 'square',
  solidsquare: 'square',
  lozenge: 'diamond',
  rounddot: 'circle',
  roundsimple: 'circle',
}
function setMeta(value, key, val) {
  const meta = { ...value?.gh2Meta }
  if (val == null) delete meta[key]
  else meta[key] = val
  return value && typeof value === 'object'
    ? { ...value, gh2Meta: meta }
    : { kind: 'gh2Datum', value, gh2Meta: meta }
}
function displaySymbol(val) {
  if (typeof val === 'number' || (typeof val === 'string' && /^\d+$/.test(val))) {
    const n = Number(val)
    if (n === 50) return 'square'
    if (n === 51) return 'circle'
    if (symbols[n]) return symbols[n]
  }
  const k = String(val).trim().toLowerCase()
  if (symbols.includes(k) || alias[k]) return alias[k] ?? k
  throw Error('Símbol de punt GH2 desconegut.')
}
function automatic(g, min, max) {
  if (!g?.autoBounds?.some(Boolean)) return g
  const domain = [g.autoBounds[0] ? min : g.domain[0], g.autoBounds[1] ? max : g.domain[1]]
  if (domain[0] === domain[1]) domain[1] = domain[0] + 1
  return { ...g, domain }
}
export const displayMetadataOperators = {
  gh2CreateMetaDatum: ([name, value]) => {
    if (typeof name !== 'string' || !name.trim() || value == null)
      throw Error('Cal un nom i un valor de metadades.')
    return [{ kind: 'gh2Metadata', entries: { [name.trim().replace(/[.·]/g, '·')]: value } }]
  },
  gh2AssignDisplaySymbol: ([shape, val]) => {
    if (val != null) displaySymbol(val)
    return [setMeta(shape, 'Display·Symbol', val)]
  },
  gh2AssignDisplayWidth: ([shape, amount]) => {
    if (amount != null && !Number.isFinite(amount)) throw Error('El gruix de traç ha de ser un nombre.')
    return [setMeta(shape, 'Display·Stroke', amount)]
  },
  gh2ElevationShader: ([shape, plane, above, below], params) => {
    if (!plane?.origin || !plane.n) throw Error('Cal el pla de cota zero.')
    const m = meshData(shape, params),
      axis = V.unit(plane.n),
      h = m.vertices.map((v) => V.dot(V.sub(v, plane.origin), axis))
    if (!h.length) throw Error('La malla no té vèrtexs.')
    let lo = Infinity,
      hi = -Infinity
    for (const z of h) {
      lo = Math.min(lo, z)
      hi = Math.max(hi, z)
    }
    above = automatic(above, below ? Math.max(lo, 0) : lo, hi)
    if (below) below = automatic(below, lo, Math.min(0, hi))
    return [meshShape({ ...m, colours: h.map((z) => gradientAt(z < 0 && below ? below : above, z)) })]
  },
}
export function drawGH2Point(c, pos, raw, color, radius, angle) {
  let k
  try {
    k = displaySymbol(raw)
  } catch {
    return
  }
  const r = 5,
    x = pos.x,
    y = pos.y
  c.save()
  c.translate(x, y)
  if (Number.isFinite(angle)) c.rotate(-angle)
  if (Number.isFinite(radius) && radius > 0) c.scale(radius / r, radius / r)
  c.lineWidth = 1.5
  c.strokeStyle = color
  c.fillStyle = color
  c.beginPath()
  const poly = (pts) => {
    c.moveTo(...pts[0])
    for (const p of pts.slice(1)) c.lineTo(...p)
    c.closePath()
  }
  if (k === 'cross' || k === 'plus' || k === 'asterisk') {
    if (k === 'cross') c.rotate(Math.PI / 4)
    c.moveTo(-r, 0)
    c.lineTo(r, 0)
    c.moveTo(0, -r)
    c.lineTo(0, r)
    if (k === 'asterisk') {
      c.moveTo(-r, -r)
      c.lineTo(r, r)
      c.moveTo(-r, r)
      c.lineTo(r, -r)
    }
    c.stroke()
  } else {
    if (['circle', 'roundcontrolpoint', 'roundactivepoint'].includes(k)) c.arc(0, 0, r, 0, Math.PI * 2)
    else if (k === 'heart') {
      c.moveTo(0, r)
      c.bezierCurveTo(-12, -2, -4, -10, 0, -4)
      c.bezierCurveTo(4, -10, 12, -2, 0, r)
    } else if (k === 'clover') {
      for (const [a, b] of [
        [-2, -1],
        [2, -1],
        [0, 2],
      ]) {
        c.moveTo(a + 3, b)
        c.arc(a, b, 3, 0, 2 * Math.PI)
      }
    } else if (k === 'pin') {
      c.arc(0, -2, r, Math.PI * 0.8, Math.PI * 2.2)
      c.lineTo(0, 7)
      c.closePath()
    } else if (k === 'chevron' || k === 'arrowtail')
      poly([
        [-5, -4],
        [0, 0],
        [5, -4],
        [5, 0],
        [0, 5],
        [-5, 0],
      ])
    else if (k === 'triangle' || k === 'arrowtip')
      poly([
        [0, -6],
        [5, 4],
        [-5, 4],
      ])
    else if (k === 'tag')
      poly([
        [-5, -4],
        [2, -4],
        [6, 0],
        [2, 4],
        [-5, 4],
      ])
    else if (k.includes('diamond'))
      poly([
        [0, -6],
        [6, 0],
        [0, 6],
        [-6, 0],
      ])
    else c.rect(-4, -4, 8, 8)
    if (k.includes('controlpoint')) c.stroke()
    else c.fill()
  }
  c.restore()
}
