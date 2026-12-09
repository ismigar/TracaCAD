import { V } from './math.js'

// Original modeling nodes. Dimensions are document units, and settings stand along +Z.
// Outputs are closed meshes; they do not depend on third-party files or component IDs.
const TAU = Math.PI * 2
const SIDES = 24
const EPS = 1e-8
const mesh = (vertices, faces) => ({ kind: 'shape', op: 'PolygonMesh', args: [{ vertices, faces }] })
const point = (p) => ({ kind: 'point', p })
const xyz = (v) => {
  const p = v?.p ?? v
  if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
    throw Error('Cal un punt amb tres coordenades finites.')
  return p
}
const scalar = (v, name) => {
  if ((typeof v !== 'number' && !(typeof v === 'string' && v.trim())) || !Number.isFinite(Number(v)))
    throw Error('Cal indicar un valor numèric per a ' + name + '.')
  return Number(v)
}
const positive = (v, name) => {
  const n = scalar(v, name)
  if (n <= EPS || n > 1e6) throw Error('Dimensió fora del rang admès: ' + name + '.')
  return n
}
const integer = (v, min, max, name) => {
  const n = scalar(v, name)
  if (!Number.isInteger(n) || n < min || n > max) throw Error(name + ': cal un enter entre ' + min + ' i ' + max + '.')
  return n
}

function ring(vertices, center, radius, z, sides, phase = 0) {
  const first = vertices.length
  for (let i = 0; i < sides; i++) {
    const a = phase + TAU * i / sides
    vertices.push(V.add(center, [radius * Math.cos(a), radius * Math.sin(a), z]))
  }
  return first
}
function band(faces, a, b, sides) {
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    faces.push([a + i, a + j, b + j, b + i])
  }
}
function cap(vertices, faces, center, start, sides, z, top) {
  const c = vertices.push(V.add(center, [0, 0, z])) - 1
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    faces.push(top ? [c, start + i, start + j] : [c, start + j, start + i])
  }
}
function gemstone(center, radius) {
  const vertices = [], faces = []
  const a = ring(vertices, center, radius * 0.1, -radius * 0.72, 12)
  const b = ring(vertices, center, radius, 0, 12)
  const c = ring(vertices, center, radius * 0.58, radius * 0.36, 12)
  band(faces, a, b, 12)
  band(faces, b, c, 12)
  cap(vertices, faces, center, a, 12, -radius * 0.72, false)
  cap(vertices, faces, center, c, 12, radius * 0.36, true)
  return mesh(vertices, faces)
}

export function stoneRow(guide, count, diameter) {
  count = integer(count, 1, 128, 'Nombre de pedres')
  const radius = positive(diameter, 'diàmetre') / 2
  if (!Array.isArray(guide) || guide.length < 2 || guide.length > 2048)
    throw Error('La guia necessita entre 2 i 2048 punts.')
  const points = guide.map(xyz), segments = []
  let length = 0
  for (let i = 1; i < points.length; i++) {
    const size = V.dist(points[i - 1], points[i])
    if (!Number.isFinite(size) || size > 1e9) throw Error('La guia és massa gran.')
    if (size <= EPS) continue
    segments.push({ a: points[i - 1], b: points[i], start: length, size })
    length += size
  }
  if (length <= EPS) throw Error('La guia té longitud zero.')
  const closed = V.dist(points[0], points.at(-1)) <= EPS
  if (!closed && length + EPS < 2 * radius) throw Error('La pedra no cap dins la guia.')
  const positions = []
  let index = 0
  for (let i = 0; i < count; i++) {
    const distance = closed ? i * length / count : count === 1 ? length / 2 :
      radius + i * (length - 2 * radius) / (count - 1)
    while (index < segments.length - 1 && distance > segments[index].start + segments[index].size) index++
    const { a, b, start, size } = segments[index]
    const p = V.add(a, V.mul(V.sub(b, a), Math.min(1, Math.max(0, (distance - start) / size))))
    if (positions.some((prev) => V.dist(prev, p) + EPS < radius * 2))
      throw Error('Les pedres se solapen: redueix la quantitat o el diàmetre.')
    positions.push(p)
  }
  return [positions.map(point), positions.map((p) => gemstone(p, radius))]
}

export function stoneProngs(value, stoneDiameter, prongCount, prongDiameter, height, rotation = 0) {
  const center = xyz(value), stoneRadius = positive(stoneDiameter, 'diàmetre de la pedra') / 2
  const radius = positive(prongDiameter, 'diàmetre de la grapa') / 2
  const h = positive(height, 'alçada'), phase = (scalar(rotation, 'gir') % 360) / 360 * TAU
  prongCount = integer(prongCount, 3, 12, 'Nombre de grapes')
  const orbit = stoneRadius + radius * 0.35
  if (2 * orbit * Math.sin(Math.PI / prongCount) + EPS < 2 * radius)
    throw Error('Les grapes se solapen: redueix el nombre o el seu diàmetre.')
  return Array.from({ length: prongCount }, (_, i) => {
    const a = phase + TAU * i / prongCount
    const base = V.add(center, [orbit * Math.cos(a), orbit * Math.sin(a), 0])
    const vertices = [], faces = [], bottom = -h * 0.7, top = h * 0.3
    const lo = ring(vertices, base, radius, bottom, 12)
    const hi = ring(vertices, base, radius, top - Math.min(radius * 0.2, h * 0.25), 12)
    const tip = ring(vertices, base, radius * 0.8, top, 12)
    band(faces, lo, hi, 12)
    band(faces, hi, tip, 12)
    cap(vertices, faces, base, lo, 12, bottom, false)
    cap(vertices, faces, base, tip, 12, top, true)
    return mesh(vertices, faces)
  })
}

export function stoneBezel(value, diameter, wall, height, bevel = 0) {
  const center = xyz(value), inner = positive(diameter, 'diàmetre interior') / 2
  const thickness = positive(wall, 'gruix'), outer = inner + thickness, h = positive(height, 'alçada')
  const chamfer = scalar(bevel, 'bisell')
  if (chamfer < 0 || chamfer >= Math.min(h, thickness))
    throw Error('El bisell ha de ser més petit que l’alçada i el gruix.')
  const vertices = [], faces = [], bottom = -h * 0.7, top = h * 0.3
  const profile = [[outer, bottom]]
  if (chamfer > EPS) profile.push([outer, top - chamfer], [outer - chamfer, top])
  else profile.push([outer, top])
  profile.push([inner, top], [inner, bottom])
  const rings = profile.map(([r, z]) => ring(vertices, center, r, z, SIDES))
  rings.forEach((start, i) => band(faces, start, rings[(i + 1) % rings.length], SIDES))
  return mesh(vertices, faces)
}

// Charge by generated mesh size before creating geometry, including for repeated branches.
const boundedCount = (value, limit) => Math.min(limit, Math.max(1, Math.ceil(Number(value)) || 1))
export function registerTracaJewelry(def) {
  const category = 'Joieria · Traça'
  const guide = { branches: [{ path: [0], items: [point([0, 0, 0]), point([20, 0, 0])] }] }
  def('tracaStoneRow', 'Fila de pedres', category, ['Punts de la guia', 'Nombre', 'Diàmetre'],
    ['Centres', 'Pedres'], [guide, 5, 2], ([points, count, diameter]) => stoneRow(points, count, diameter),
    { listInputs: [0], listOutputs: [0, 1], workCost: ([points, count]) => Math.min(2048, points.length) + 32 * boundedCount(count, 128) })
  def('tracaStoneProngs', 'Grapes per a pedra rodona', category,
    ['Centre', 'Diàmetre de la pedra', 'Nombre', 'Diàmetre de la grapa', 'Alçada', 'Gir (graus)'],
    ['Grapes'], [point([0, 0, 0]), 2, 4, 0.6, 2, 0],
    (args) => [stoneProngs(...args)], { listOutputs: [0], workCost: ([, , count]) => 32 * boundedCount(count, 12) })
  def('tracaStoneBezel', 'Castó rodó amb bisell', category,
    ['Centre', 'Diàmetre interior', 'Gruix', 'Alçada', 'Bisell'],
    ['Castó'], [point([0, 0, 0]), 2, 0.5, 1.5, 0.2], (args) => [stoneBezel(...args)], { workCost: () => 96 })
}
