import { V } from './math.js'
import { owned } from './model.js'

export function positive(n) {
  if (!Number.isFinite(n) || n <= 0) throw Error('Cal una mida positiva i finita.')
  return n
}
export function integer(n, lo, hi, label) {
  if (!Number.isInteger(n) || n < lo || n > hi)
    throw Error(label + ' ha de ser entre ' + lo + ' i ' + hi + '.')
  return n
}
export function localPoint(p, axes, x, y, z = 0) {
  return p.map((v, i) => v + x * axes.x[i] + y * axes.y[i] + z * axes.n[i])
}
export function meshSolid(model, name, points, faces) {
  return owned((t) => {
    const mesh = t(new model.r.Mesh()),
      vertices = t(mesh.vertices()),
      polygons = t(mesh.faces())
    vertices.useDoublePrecisionVertices = true
    for (const p of points) vertices.addPoint3d(...p)
    for (const f of faces) {
      if (f.length === 4) polygons.addQuadFace(...f)
      else polygons.addTriFace(...f)
    }
    t(mesh.normals()).computeNormals()
    const [manifold, oriented, boundary] = mesh.isManifold()
    if (!mesh.isClosed || !mesh.isValid || !manifold || !oriented || boundary)
      throw Error('El perfil no genera una malla tancada i orientada.')
    return model.checkId(model.objects.addMesh(mesh, t(model.attr(name))))
  })
}

// The closed section walks up the outside and down the inside. Stations on the axis share one vertex.
function radialSolid(model, name, center, axes, section, sides = 96) {
  const points = [],
    faces = []
  const rings = section.map(([radius, z]) => {
    if (radius === 0) {
      points.push(localPoint(center, axes, 0, 0, z))
      return [points.length - 1]
    }
    return Array.from({ length: sides }, (_, i) => {
      const angle = (i * 2 * Math.PI) / sides
      points.push(localPoint(center, axes, radius * Math.cos(angle), radius * Math.sin(angle), z))
      return points.length - 1
    })
  })
  rings.forEach((a, k) => {
    const b = rings[(k + 1) % rings.length]
    if (a.length === 1 && b.length === 1) return
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (a.length === 1) faces.push([a[0], b[j], b[i]])
      else if (b.length === 1) faces.push([a[i], a[j], b[0]])
      else faces.push([a[i], a[j], b[j], b[i]])
    }
  })
  return meshSolid(model, name, points, faces)
}

export function ringOrSetting(model, cmd, [center, d1, d2, d3, d4], axes) {
  const radius = positive(d1) / 2
  if (cmd === 'HalfRoundBand') {
    const thickness = positive(d2),
      half = positive(d3) / 2
    const section = Array.from({ length: 25 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 24
      return [radius + thickness * Math.cos(a), half * Math.sin(a)]
    })
    return [radialSolid(model, 'Anella de mitja canya', center, axes, section)]
  }
  if (cmd === 'BezelSetting') {
    const wall = positive(d2),
      height = positive(d3),
      seatDepth = positive(d4)
    if (seatDepth >= height) throw Error('El replà ha de quedar dins l’alçada del bisell.')
    const lip = Math.min(wall * 0.6, radius * 0.25)
    // The origin lies on the bearing, so a gem can be positioned at the same centre.
    return [
      radialSolid(model, 'Encast de bisell', center, axes, [
        [radius + wall, seatDepth - height],
        [radius + wall, seatDepth],
        [radius, seatDepth],
        [radius, 0],
        [radius - lip, 0],
        [radius - lip, seatDepth - height],
      ]),
    ]
  }
  if (cmd === 'SeatCutter') {
    const depth = positive(d2),
      top = positive(d3)
    return [
      radialSolid(model, 'Tallador de seient', center, axes, [
        [0, -depth],
        [radius, 0],
        [radius, top],
        [0, top],
      ]),
    ]
  }
  if (cmd === 'PilotCutter') {
    const pilot = positive(d2) / 2,
      depth = positive(d3)
    if (pilot >= radius) throw Error('La guia ha de ser més estreta que l’entrada.')
    return [
      radialSolid(model, 'Tallador amb guia', center, axes, [
        [0, -depth],
        [pilot, -depth],
        [pilot, -depth * 0.48],
        [radius, -depth * 0.14],
        [radius, 0],
        [0, 0],
      ]),
    ]
  }
  const wire = positive(d2) / 2,
    height = positive(d3),
    n = integer(d4, 3, 12, 'El nombre de grapes')
  const footRadius = radius - wire * 0.8
  if (footRadius <= 0 || 2 * wire >= 2 * footRadius * Math.sin(Math.PI / n))
    throw Error('El diàmetre de les grapes fa que se solapin.')
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n,
      radial = V.add(V.mul(axes.x, Math.cos(a)), V.mul(axes.y, Math.sin(a)))
    const foot = V.add(center, V.add(V.mul(radial, footRadius), V.mul(axes.n, -height)))
    const shoulder = V.add(center, V.add(V.mul(radial, radius + wire * 0.24), V.mul(axes.n, wire * 0.3)))
    const nAxis = V.unit(V.sub(shoulder, foot)),
      yAxis = V.unit(V.cross(nAxis, radial)),
      xAxis = V.cross(yAxis, nAxis)
    const tall = V.dist(foot, shoulder)
    const cap = Array.from({ length: 7 }, (_, j) => {
      const arc = ((j + 1) * Math.PI) / 16
      return [wire * Math.cos(arc), tall + wire * Math.sin(arc)]
    })
    return radialSolid(
      model,
      'Grapa ' + (i + 1),
      foot,
      { x: xAxis, y: yAxis, n: nAxis },
      [[0, 0], [wire, 0], [wire, tall], ...cap, [0, tall + wire]],
      32,
    )
  })
}

const upperContours = {
  PearGem: [
    [1, 0],
    [0.61, 0.45],
    [0.22, 0.78],
    [-0.16, 0.97],
    [-0.4, 1],
    [-0.67, 0.89],
    [-0.89, 0.65],
    [-0.97, 0.34],
    [-1, 0],
  ],
  MarquiseGem: [
    [1, 0],
    [0.8, 0.45],
    [0.54, 0.78],
    [0.27, 0.95],
    [0, 1],
    [-0.27, 0.95],
    [-0.54, 0.78],
    [-0.8, 0.45],
    [-1, 0],
  ],
  PrincessGem: [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ],
}
export function fancyGem(model, cmd, name, [center, length, width = length], axes) {
  const a = positive(length) / 2,
    b = positive(width) / 2,
    h = Math.min(a, b)
  const upper = upperContours[cmd],
    outline = [
      ...upper,
      ...upper
        .slice(1, -1)
        .reverse()
        .map(([x, y]) => [x, -y]),
    ]
  const points = [],
    faces = [],
    size = outline.length
  const vertex = (x, y, z) => {
    points.push(localPoint(center, axes, x * a, y * b, z * h))
    return points.length - 1
  }
  const culet = vertex(0, 0, -0.82)
  const rings = [
    [0.57, -0.38],
    [1, -0.024],
    [1, 0.024],
    [0.8, 0.19],
    [0.57, 0.32],
  ].map(([r, z]) => outline.map(([x, y]) => vertex(x * r, y * r, z)))
  for (let i = 0; i < size; i++) {
    const j = (i + 1) % size
    faces.push([culet, rings[0][j], rings[0][i]])
    for (let k = 1; k < rings.length; k++) {
      const lo = rings[k - 1],
        hi = rings[k]
      faces.push([lo[i], lo[j], hi[j]], [lo[i], hi[j], hi[i]])
    }
  }
  // A point on the table avoids zero-area fans at collinear girdle stations.
  const tableCenter = vertex(0, 0, 0.32)
  for (let i = 0; i < size; i++) faces.push([rings.at(-1)[i], rings.at(-1)[(i + 1) % size], tableCenter])
  return meshSolid(model, name, points, faces)
}
