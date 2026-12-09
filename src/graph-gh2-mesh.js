import { triangulate, edgeConstraint } from './gh2-triangulation.js'
import { V } from './math.js'
import { gradientAt } from './graph-gh2-colour.js'
import { scalarAt, vectorAt } from './gh2-fields.js'
import { primitiveMeshOperators, boxPoint } from './gh2-mesh-primitives.js'
import {
  meshData,
  meshShape,
  xyz,
  pointValue,
  vectorValue,
  lineValue,
  polylineValue,
  normalOf,
  meshNormals,
  geometricMeshNormals,
  topology,
} from './gh2-mesh-data.js'

function moved(data, vectors, recompute) {
  const out = { ...data, vertices: data.vertices.map((p, i) => V.add(p, vectors(p, i))) }
  if (recompute) {
    delete out.normals
    out.normals = meshNormals(out)
  }
  return [meshShape(out)]
}
function connected(data) {
  const { ids, locations, edges } = topology(data),
    adj = locations.map(() => new Set()),
    copies = locations.map(() => [])
  ids.forEach((id, i) => copies[id].push(i))
  for (const e of edges) {
    adj[e.a].add(e.b)
    adj[e.b].add(e.a)
  }
  return ids.map((id) => [...adj[id]].flatMap((i) => copies[i]))
}
function neighbours(data, i) {
  if (!Number.isInteger(i) || !data.vertices[i]) throw Error('Índex de vèrtex fora de la malla.')
  const { ids } = topology(data),
    edge = new Set(),
    opposite = new Set()
  for (const f of data.faces) {
    const j = f.findIndex((k) => ids[k] === ids[i])
    if (j < 0) continue
    edge.add(f[(j + 1) % f.length])
    edge.add(f[(j + f.length - 1) % f.length])
    if (f.length === 4) opposite.add(f[(j + 2) % 4])
  }
  return [[...edge].sort((a, b) => a - b), [...opposite].sort((a, b) => a - b)]
}
const clear = { kind: 'colour', r: 0, g: 0, b: 0, a: 0 }
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const byte = (c) => Math.min(255, Math.max(0, Math.round(c * 255)))
const channels = ['r', 'g', 'b']
function blur(data, fixed, iterations) {
  if (!data.colours?.length || !iterations) return [meshShape(data)]
  if (data.colours.length !== data.vertices.length) throw Error('Cal un color per vèrtex.')
  const adj = connected(data),
    pins = new Set(fixed || [])
  if (!Number.isSafeInteger(iterations) || iterations < 0 || iterations * data.vertices.length > 3e7)
    throw Error('Nombre d’iteracions de difuminat fora del rang executable.')
  let source = data.colours.map((c) => {
    const a = (c.a ?? 255) / 255
    return [...channels.map((k) => linear(c[k] / 255) * a), a]
  })
  for (let j = 0; j < iterations; j++) {
    const next = source.map((s, i) => {
      if (pins.has(i) || !adj[i].length) return s
      const values = [0, 0, 0, 0]
      for (const v of adj[i]) for (let k = 0; k < 4; k++) values[k] += source[v][k] / adj[i].length
      return values
    })
    source = next
  }
  const colours = source.map((c) =>
    c[3] <= 0
      ? clear
      : {
          kind: 'colour',
          ...Object.fromEntries(channels.map((k, j) => [k, byte(srgb(c[j] / c[3]))])),
          a: byte(c[3]),
        },
  )
  return [meshShape({ ...data, colours })]
}
const gAuto = (g, i) => g.autoBounds?.[i] === true || !Number.isFinite(g.domain[i])
function withGradient(data, values, gradient, mode) {
  if (values.length !== data.vertices.length) throw Error('Cal un nombre per vèrtex de la malla.')
  const finite = values.filter(Number.isFinite)
  let domain = gradient.domain
  if (finite.length && (mode === 1 || mode === -1)) {
    let low = Infinity,
      high = -Infinity
    for (const v of finite) {
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
    domain =
      mode === 1 ? [low, high] : [gAuto(gradient, 0) ? low : domain[0], gAuto(gradient, 1) ? high : domain[1]]
  } else if (finite.length && mode >= 2 && mode <= 6) {
    const mean = finite.reduce((s, n) => s + n / finite.length, 0)
    const sigma =
      Math.sqrt(finite.reduce((s, n) => s + (n - mean) ** 2 / Math.max(1, finite.length - 1), 0)) * (mode - 1)
    domain = [mean - sigma, mean + sigma]
  }
  const colours = values.map((v) =>
    !Number.isFinite(v)
      ? { ...clear, r: 255, g: 255, b: 255 }
      : domain[0] === domain[1]
        ? gradientAt({ ...gradient, domain: [0, 1] }, 0.5)
        : gradientAt({ ...gradient, domain }, v),
  )
  return [meshShape({ ...data, colours })]
}
function wireframe([surface, density]) {
  if (surface?.op !== 'DomainBox')
    throw Error('La classificació de les arestes d’aquesta superfície encara no està implementada.')
  if (!Number.isInteger(density) || density > 256) throw Error('Densitat de les isocorbes no vàlida.')
  const edges = [],
    uLines = [],
    vLines = []
  for (let axis = 0; axis < 3; axis++) {
    const a = (axis + 1) % 3,
      b = (axis + 2) % 3
    for (const s of [0, 1])
      for (const t of [0, 1]) {
        const lo = [0, 0, 0]
        lo[a] = s
        lo[b] = t
        const hi = [...lo]
        hi[axis] = 1
        edges.push(lineValue(boxPoint(surface, ...lo), boxPoint(surface, ...hi)))
      }
    for (const side of [0, 1])
      for (let i = 1; i < density; i++)
        for (const [fixed, across, list] of [
          [a, b, vLines],
          [b, a, uLines],
        ]) {
          const lo = [0, 0, 0]
          lo[axis] = side
          lo[fixed] = i / density
          const hi = [...lo]
          hi[across] = 1
          list.push(lineValue(boxPoint(surface, ...lo), boxPoint(surface, ...hi)))
        }
  }
  const creases = density >= -1 ? edges : []
  return [[...creases, ...uLines, ...vLines], [], creases, [], uLines, vLines]
}
function facets(data) {
  const boundaries = [],
    areas = [],
    aspects = []
  for (const f of data.faces) {
    const pts = f.map((i) => data.vertices[i])
    boundaries.push(polylineValue([...pts, pts[0]]))
    const twice = (a, b, c) => Math.hypot(...V.cross(V.sub(b, a), V.sub(c, a)))
    const [a, b, c, d] = pts
    areas.push(
      d
        ? V.dist(a, c) <= V.dist(b, d)
          ? (twice(a, b, c) + twice(a, c, d)) / 2
          : (twice(a, b, d) + twice(b, c, d)) / 2
        : twice(a, b, c) / 2,
    )
    let aspect = 0
    for (let i = 0; i < (d ? 4 : 1); i++) {
      const x = pts[i],
        y = pts[(i + 1) % pts.length],
        z = pts[(i + 2) % pts.length]
      const side = Math.max(V.dist(x, y), V.dist(y, z), V.dist(z, x))
      aspect = Math.max(aspect, side ** 2 / twice(x, y, z))
    }
    aspects.push(aspect)
  }
  return [boundaries, areas, aspects]
}
function stackMesh(data) {
  // Project each triangle to XY and find the upper intersection above each mesh vertex.
  // This gives the smallest vertical displacement that places a copy on top of the input.
  const triangles = data.faces
    .flatMap((f) =>
      f.length === 3
        ? [f]
        : [
            [f[0], f[1], f[2]],
            [f[0], f[2], f[3]],
          ],
    )
    .map((f) => f.map((i) => data.vertices[i]))
  if (triangles.length * data.vertices.length > 2e7)
    throw Error('La prova d’apilament supera el pressupost d’interseccions.')
  let lift = 0
  for (const [x, y, z] of data.vertices)
    for (const [a, b, c] of triangles) {
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        vx = c[0] - a[0],
        vy = c[1] - a[1],
        det = ux * vy - uy * vx
      if (Math.abs(det) < 1e-15) continue
      const u = ((x - a[0]) * vy - (y - a[1]) * vx) / det,
        v = (ux * (y - a[1]) - uy * (x - a[0])) / det
      if (u >= -1e-10 && v >= -1e-10 && u + v <= 1 + 1e-10)
        lift = Math.max(lift, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]) - z)
    }
  return moved(data, () => [0, 0, lift], false)
}
function fieldDeform([g, f, motion], params) {
  const transform = { kind: 'gh2Deform', field: f, distance: motion ?? null }
  if (g == null || motion === 0) return [g, transform]
  if (motion != null && Number.isFinite(motion))
    throw Error('El seguiment integrat del camp amb distància fixada encara no està disponible.')
  const at = (p) => V.add(p, vectorAt(f, p))
  if (g.kind === 'point') return [pointValue(at(g.p)), transform]
  if (g.op === 'Line') return [lineValue(...g.args.map(at)), transform]
  if (g.op === 'Polyline') return [polylineValue(g.args[0].map(at)), transform]
  const mesh = meshData(g, params)
  return [moved(mesh, (p) => vectorAt(f, p), true)[0], transform]
}
export const meshOperators = {
  ...primitiveMeshOperators,
  gh2MeshFromPoints: triangulate,
  gh2MeshFromConstraints: triangulate,
  gh2PolylineTesselationConstraint: edgeConstraint,
  gh2SurfaceWireframe: wireframe,
  gh2MeshFacetBoundaries: ([m], p) => facets(meshData(m, p)),
  gh2DebugUpperVertices: ([m], p) => {
    const d = meshData(m, p),
      normals = geometricMeshNormals(d,p?.kernel??p?.model?.r)
    if(p?.mutateShared && m.op==='PolygonMesh' && d.normals?.length!==d.vertices.length){
      d.normals=normals
      d.withoutNormals=false
      p.debugNote('El component ha escrit '+normals.length+' normals de vèrtex a la malla d’origen.')
    }
    return [d.vertices.filter((_, i) => normals[i][2] > 0).map(pointValue)]
  },
  gh2MeshVertices: ([s], p) => {
    const d = meshData(s, p)
    return [d.vertices.map(pointValue), meshNormals(d).map(vectorValue), d.colours || []]
  },
  gh2DissectMesh: ([s], p) => {
    const d = meshData(s, p)
    return [
      d.vertices.map(pointValue),
      d.faces.map((indices) => ({ kind: 'gh2Facet', indices })),
      meshNormals(d).map(vectorValue),
      d.colours || [],
      d.faces.map((f) => vectorValue(normalOf(d.vertices, f))),
      (d.uv || []).map(([u, v]) => pointValue([u, v, 0])),
    ]
  },
  gh2FieldDeform: fieldDeform,
  gh2DebugStackMesh: ([s], p) => {
    const data=meshData(s,p),result=stackMesh(data)
    if(p?.mutateShared && s.op==='PolygonMesh'){
      const dz=result[0].args[0].vertices[0][2]-data.vertices[0][2]
      s.args[0]=result[0].args[0]
      p.debugNote('La malla d’origen s’ha desplaçat '+Number(dz.toPrecision(7))+' en Z.')
      return [s]
    }
    return result
  },
  gh2MeshEdges: ([s], p) => {
    const { locations, edges } = topology(meshData(s, p))
    return [
      edges.map((e) => lineValue(locations[e.a], locations[e.b])),
      edges.map((e) => e.pairs.every(([a, b]) => a === e.pairs[0][0] && b === e.pairs[0][1])),
      edges.map((e) => e.faces.length),
    ]
  },
  gh2VertexNeighbours_Obsolete: ([s, i], p) => neighbours(meshData(s, p), i),
  gh2MoveMeshVertices: ([s, list, recompute], p) =>
    list.length
      ? moved(
          meshData(s, p),
          (_, i) => (list[i % list.length] == null ? [0, 0, 0] : xyz(list[i % list.length])),
          recompute,
        )
      : [s],
  gh2WarpMeshVertices: ([s, field, recompute], p) =>
    moved(meshData(s, p), (v) => vectorAt(field, v), recompute),
  gh2SetMeshColours: ([s, colours], p) => {
    const d = meshData(s, p)
    return [
      meshShape({
        ...d,
        colours: colours.length ? d.vertices.map((_, i) => colours[i % colours.length] ?? clear) : [],
      }),
    ]
  },
  gh2SetMeshGradient: ([s, g, f], p) => {
    const d = meshData(s, p)
    return withGradient(
      d,
      d.vertices.map((v) => scalarAt(f, v)),
      g,
      -1,
    )
  },
  gh2SetMeshColoursFromNumbers: ([s, values, g, mode], p) =>
    values.length ? withGradient(meshData(s, p), values, g, mode) : [s],
  gh2BlurMeshVertexColours: ([s, fixed, it], p) => blur(meshData(s, p), fixed, it),
}
