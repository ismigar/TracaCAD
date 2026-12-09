import { V } from './math.js'
import { positive } from './jewelry-shapes.js'

// Keep the existing vertex and face indices. Coincident vertices on unwelded render seams share a stroke.
function meshData(mesh, own) {
  const vertices = own(mesh.vertices()),
    faces = own(mesh.faces())
  const points = vertices.toPoint3dArray(),
    polygons = [],
    triangles = []
  for (let i = 0; i < faces.count; i++) {
    const [a, b, c, d] = faces.get(i)
    polygons.push(c === d ? [a, b, c] : [a, b, c, d])
    triangles.push([a, b, c])
    if (c !== d) triangles.push([a, c, d])
  }
  return { vertices, points, polygons, triangles }
}
function signedVolume(points, triangles) {
  const ref = points[triangles[0][0]]
  let sum = 0,
    compensation = 0
  for (const [i, j, k] of triangles) {
    const x = V.dot(V.sub(points[i], ref), V.cross(V.sub(points[j], ref), V.sub(points[k], ref))) / 6
    const corrected = x - compensation,
      next = sum + corrected
    compensation = next - sum - corrected
    sum = next
  }
  return sum
}

function connectedShells(points, triangles) {
  const pointKeys = new Map()
  const identifiers = points.map((p) => {
    const key = p.join(',')
    if (!pointKeys.has(key)) pointKeys.set(key, pointKeys.size)
    return pointKeys.get(key)
  })
  const parent = Int32Array.from(triangles, (_, i) => i),
    firstFace = new Map()
  function root(face) {
    while (parent[face] !== face) {
      parent[face] = parent[parent[face]]
      face = parent[face]
    }
    return face
  }
  triangles.forEach((tri, face) => {
    for (let i = 0; i < 3; i++) {
      const a = identifiers[tri[i]],
        b = identifiers[tri[(i + 1) % 3]],
        key = a < b ? a + ',' + b : b + ',' + a
      if (firstFace.has(key)) parent[root(face)] = root(firstFace.get(key))
      else firstFace.set(key, face)
    }
  })
  const shells = new Map()
  triangles.forEach((tri, i) => {
    const key = root(i)
    if (!shells.has(key)) shells.set(key, [])
    shells.get(key).push(tri)
  })
  return [...shells.values()]
}

function meshVolume(points, triangles) {
  const shells = connectedShells(points, triangles)
  if (shells.length === 1) return positive(Math.abs(signedVolume(points, triangles)))
  // Separate solids may wind in opposite directions. Nested or touching shells need an explicit solid union.
  const extents = shells
    .map((faces) => {
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity]
      for (const face of faces)
        for (const vertex of face)
          for (let d = 0; d < 3; d++) {
            min[d] = Math.min(min[d], points[vertex][d])
            max[d] = Math.max(max[d], points[vertex][d])
          }
      return { min, max, volume: positive(Math.abs(signedVolume(points, faces))) }
    })
    .sort((a, b) => a.min[0] - b.min[0])
  extents.forEach((a, i) => {
    for (let j = i + 1; j < extents.length && extents[j].min[0] <= a.max[0]; j++) {
      const b = extents[j]
      if ([1, 2].every((d) => a.min[d] <= b.max[d] && b.min[d] <= a.max[d]))
        throw Error(
          'La malla conté closques amb límits superposats. Defineix un únic sòlid abans de pesar-la.',
        )
    }
  })
  return positive(extents.reduce((sum, shape) => sum + shape.volume, 0))
}

const millimetersPerUnit = {
  Angstroms: 1e-7,
  Nanometers: 1e-6,
  µm: 0.001,
  mm: 1,
  cm: 10,
  Decimeters: 100,
  m: 1000,
  Dekameters: 1e4,
  Hectometers: 1e5,
  Kilometers: 1e6,
  Megameters: 1e9,
  Gigameters: 1e12,
  Microinches: 25.4e-6,
  Mils: 0.0254,
  in: 25.4,
  ft: 304.8,
  Yards: 914.4,
  Miles: 1609344,
  PrinterPoints: 25.4 / 72,
  PrinterPicas: 25.4 / 6,
  NauticalMiles: 1852000,
  AstronomicalUnits: 149597870700000,
  LightYears: 9.4607304725808e18,
  Parsecs: 3.085677581491367e19,
}
export const jewelryQueries = new Set(['MetalWeight'])
export function measureJewelry(model, cmd, ids, [density]) {
  if (cmd !== 'MetalWeight') throw Error('Consulta de joieria desconeguda.')
  positive(density)
  const scale = millimetersPerUnit[model.units]
  if (!scale) throw Error('El document necessita unitats de longitud conegudes per obtenir grams.')
  if (!ids.length) throw Error('Selecciona els sòlids de metall.')
  const volume = [...new Set(ids)].reduce(
    (total, id) =>
      total +
      model.withObject(id, (g, attrs, t) => {
        if (g instanceof model.r.Mesh) {
          const [manifold, oriented, boundary] = g.isManifold()
          if (!g.isClosed || !g.isValid || !manifold || !oriented || boundary)
            throw Error('El pes necessita malles tancades i orientades.')
          const { points, triangles } = meshData(g, t)
          return meshVolume(points, triangles)
        }
        if (g instanceof model.r.Extrusion && g.isSolid && !g.isMiteredAtStart && !g.isMiteredAtEnd) {
          let v = 0
          for (let i = 0; i < g.profileCount; i++) {
            const c = t(g.profile3d(i, 0)),
              circle = c && t(c.tryGetCircle())
            if (!circle) throw Error('El pes d’una extrusió requereix perfils circulars.')
            const thickness = Math.abs(V.dot(V.sub(g.pathEnd, g.pathStart), circle.plane.zAxis))
            v += (i === 0 ? 1 : -1) * Math.PI * circle.radius ** 2 * thickness
          }
          return positive(v)
        }
        throw Error('El pes admet malles tancades i extrusions rectes de perfils circulars.')
      }),
    0,
  )
  const volumeCm3 = volume * (scale / 10) ** 3,
    grams = volumeCm3 * density
  if (!Number.isFinite(grams)) throw Error('El pes calculat supera el rang numèric.')
  const fmt = new Intl.NumberFormat('ca', { maximumSignificantDigits: 7 })
  return {
    value: grams,
    volumeCm3,
    message:
      'Pes del metall · ' +
      fmt.format(grams) +
      ' g · ' +
      fmt.format(volumeCm3) +
      ' cm³ · ' +
      fmt.format(density) +
      ' g/cm³',
  }
}

function stroke(mesh, own, cmd, center, radius, intensity, axes) {
  const { vertices, points, triangles, polygons } = meshData(mesh, own),
    groups = [],
    indexByPoint = new Map()
  const indices = points.map((p) => {
    const key = p.join(',')
    if (!indexByPoint.has(key)) {
      indexByPoint.set(key, groups.length)
      groups.push({ point: p, normal: [0, 0, 0], neighbors: new Set(), boundary: false })
    }
    return indexByPoint.get(key)
  })
  const edges = new Map()
  for (const tri of triangles) {
    const [a, b, c] = tri.map((i) => indices[i])
    const normal = V.cross(V.sub(groups[b].point, groups[a].point), V.sub(groups[c].point, groups[a].point))
    for (const i of [a, b, c]) groups[i].normal = V.add(groups[i].normal, normal)
  }
  for (const face of polygons) {
    for (let edge = 0; edge < face.length; edge++) {
      const i = indices[face[edge]],
        j = indices[face[(edge + 1) % face.length]]
      const key = i < j ? i + ',' + j : j + ',' + i
      if (!edges.has(key)) edges.set(key, { i, j, count: 0 })
      edges.get(key).count++
      groups[i].neighbors.add(j)
      groups[j].neighbors.add(i)
    }
  }
  for (const { i, j, count } of edges.values())
    if (count === 1) {
      groups[i].boundary = true
      groups[j].boundary = true
    }
  if (cmd === 'WaxInflate' && mesh.isClosed) {
    for (const faces of connectedShells(points, triangles))
      if (signedVolume(points, faces) < 0) {
        const inward = new Set(faces.flatMap((face) => face.map((i) => indices[i])))
        for (const i of inward) groups[i].normal = V.mul(groups[i].normal, -1)
      }
  }
  let changed = false
  const next = groups.map(({ point, neighbors, boundary, normal }) => {
    const d = V.dist(point, center)
    if (d >= radius) return point
    const weight = (1 - (d / radius) ** 2) ** 2
    let delta
    if (cmd === 'WaxInflate') delta = V.mul(V.unit(normal), intensity)
    else if (cmd === 'WaxFlatten') delta = V.mul(axes.n, -intensity * V.dot(V.sub(point, center), axes.n))
    else {
      if (boundary || !neighbors.size) return point
      const mean = [...neighbors].reduce((acc, i) => V.add(acc, V.sub(groups[i].point, point)), [0, 0, 0])
      delta = V.mul(mean, intensity / neighbors.size)
    }
    const moved = V.add(point, V.mul(delta, weight))
    if (moved.some((x, i) => x !== point[i])) changed = true
    return moved
  })
  if (!changed) return false
  for (const [i, j, k] of triangles) {
    const a = points[i],
      b = points[j],
      c = points[k],
      na = next[indices[i]],
      nb = next[indices[j]],
      nc = next[indices[k]]
    const before = V.cross(V.sub(b, a), V.sub(c, a)),
      after = V.cross(V.sub(nb, na), V.sub(nc, na))
    if (!(V.dot(before, after) > 1e-10 * V.dot(before, before)))
      throw Error('El traç plegaria una cara. Redueix la intensitat o amplia el radi.')
  }
  for (let i = 0; i < points.length; i++) vertices.setPoint3dAt(i, next[indices[i]])
  mesh.destroyTopology()
  mesh.destroyTree()
  own(mesh.normals()).computeNormals()
  if (!mesh.isValid) throw Error('El traç ha produït una malla invàlida.')
  return true
}
export function sculptJewelry(model, cmd, ids, [center, radius, intensity], axes) {
  positive(radius)
  if (
    !Number.isFinite(intensity) ||
    intensity === 0 ||
    (cmd !== 'WaxInflate' && (intensity < 0 || intensity > 1))
  )
    throw Error('Cal una intensitat vàlida i diferent de zero.')
  if (!ids.length) throw Error('Selecciona una malla per esculpir.')
  model.editable(ids)
  let any = false
  for (const id of new Set(ids))
    model.withObject(id, (g, attrs, t) => {
      if (!(g instanceof model.r.Mesh)) throw Error('Els pinzells de cera requereixen una malla editable.')
      if (stroke(g, t, cmd, center, radius, intensity, axes)) any = true
    })
  if (!any) throw Error('El pinzell no ha desplaçat cap vèrtex dins del radi.')
  return [...new Set(ids)]
}
