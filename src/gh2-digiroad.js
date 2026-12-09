// Rebuild a local directed spatial network from Digiroad road links, EPSG:3067.
import { unzlibSync } from 'three/addons/libs/fflate.module.js'
import { hailuotoRoads } from './gh2-digiroad-data.js'
import { metresPerUnit } from './gh2-cities.js'

const centre = [392991, 7211913]
const coverage = [390750, 7209750, 395000, 7214000]
const sources = [
  'Digiroad, Finnish Transport Infrastructure Agency (Väylävirasto)',
  'Location search by OpenStreetMap Nominatim, © OpenStreetMap contributors',
]
const licences = ['CC BY 4.0', 'ODbL 1.0']
const kinds = [
  '',
  'Motorway',
  'Main Road',
  'Street',
  'Residential Zone',
  'Cycle Path',
  'Footpath',
  'Public Transport',
  'Car Park',
  'Ferry',
  'Other',
]
const validAttributes = [1, 2, 3, 10, 11, 12, 13, 14]
let cache

function roads() {
  if (cache) return cache
  const bytes = Uint8Array.from(atob(hailuotoRoads), (c) => c.charCodeAt(0))
  cache = JSON.parse(new TextDecoder().decode(unzlibSync(bytes))).map(
    ([category, cls, direction, street, road, authority, speed, packed]) => {
      let x = centre[0] * 1000,
        y = centre[1] * 1000,
        z = 0
      const points = []
      for (let i = 0; i < packed.length; i += 3) {
        x += packed[i]
        y += packed[i + 1]
        z += packed[i + 2]
        points.push([x / 1000, y / 1000, z / 1000])
      }
      if (direction === 3) points.reverse()
      return {
        category,
        cls,
        oneWay: direction === 3 || direction === 4,
        street,
        road,
        authority: ['Other', 'National', 'Municipal', 'Private'][authority] || 'Other',
        speed,
        points,
      }
    },
  )
  return cache
}
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const roundEven = (n) => {
  const i = Math.floor(n)
  return n - i === 0.5 ? i + Math.abs(i % 2) : Math.round(n)
}
const joinKey = (p) =>
  p
    .slice(0, 2)
    .map((v) => roundEven(v * 100))
    .join(',')
const rectangle = (p) => [
  Math.min(...p.map((v) => v[0])),
  Math.min(...p.map((v) => v[1])),
  Math.max(...p.map((v) => v[0])),
  Math.max(...p.map((v) => v[1])),
]
const cross = (x, y, u, v) => x * v - y * u
function inPolygon(p, polygon) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j],
      b = polygon[i]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside
  }
  return inside
}
function clipRoad(points, boundary, isConvex) {
  const runs = []
  let current,
    previousInside = inPolygon(points[0], boundary)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      inB = inPolygon(b, boundary)
    if (isConvex && previousInside && inB) {
      if (!current) runs.push((current = [a]))
      current.push(b)
    } else {
      const cuts = [0, 1]
      for (let k = 0, j = boundary.length - 1; k < boundary.length; j = k++) {
        const c = boundary[j],
          d = boundary[k],
          ex = d[0] - c[0],
          ey = d[1] - c[1],
          det = cross(dx, dy, ex, ey)
        if (Math.abs(det) < 1e-12) continue
        const nx = c[0] - a[0],
          ny = c[1] - a[1],
          t = cross(nx, ny, ex, ey) / det,
          u = cross(nx, ny, dx, dy) / det
        if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) cuts.push(t)
      }
      cuts.sort((v, w) => v - w)
      const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + t * dx, a[1] + t * dy, a[2] + t * (b[2] - a[2])])
      for (let j = 1; j < cuts.length; j++) {
        if (cuts[j] - cuts[j - 1] < 1e-12) continue
        if (inPolygon(at((cuts[j] + cuts[j - 1]) / 2), boundary)) {
          if (!current) runs.push((current = [at(cuts[j - 1])]))
          current.push(at(cuts[j]))
        } else current = null
      }
    }
    previousInside = inB
  }
  return runs
}
function rawGraph(selection, attrs, boundary, isConvex, speedMode) {
  const nodes = [],
    edges = [],
    junctions = new Map(),
    tags = new Map()
  function add(p, terminal) {
    if (terminal) {
      const key = joinKey(p)
      if (junctions.has(key)) return junctions.get(key)
      junctions.set(key, nodes.length)
    }
    nodes.push(p)
    return nodes.length - 1
  }
  for (const road of selection) {
    const p = road.points
    const meta = {}
    if (attrs.includes(10)) meta.Kind = kinds[road.category]
    if (attrs.includes(11) && road.street) meta.Street = road.street
    if (attrs.includes(12) && road.road) meta.Road = road.road
    if (attrs.includes(13)) meta.Authority = road.authority
    if (attrs.includes(14) && Number.isInteger(road.cls)) meta.Class = road.cls
    const key = JSON.stringify(meta)
    if (!tags.has(key)) tags.set(key, meta)
    const tag = tags.get(key)
    for (const chain of clipRoad(p, boundary, isConvex)) {
      const indices = chain.map((v, i) =>
        add(v, (i === 0 && v === p[0]) || (i === chain.length - 1 && v === p.at(-1))),
      )
      for (let i = 1; i < indices.length; i++)
        if (indices[i - 1] !== indices[i])
          edges.push({
            a: indices[i - 1],
            b: indices[i],
            both: !road.oneWay,
            tag,
            speed: speedMode ? road.speed : 0,
          })
    }
  }
  return { nodes, edges }
}
function incidence(g) {
  const list = g.nodes.map(() => [])
  g.edges.forEach((e, i) => {
    list[e.a].push(i)
    list[e.b].push(i)
  })
  return list
}
function compact(g, edges, dedupe = true) {
  if (dedupe) {
    const map = new Map()
    for (const e of edges) {
      if (e.a === e.b) continue
      const lo = Math.min(e.a, e.b),
        hi = Math.max(e.a, e.b),
        key = lo + ',' + hi,
        r = map.get(key) || { lo, hi, tag: e.tag, speed: e.speed, forward: false, backward: false }
      r.forward ||= e.both || e.a === lo
      r.backward ||= e.both || e.a === hi
      r.speed = Math.max(r.speed, e.speed)
      map.set(key, r)
    }
    edges = [...map.values()].map((r) => ({
      a: r.forward ? r.lo : r.hi,
      b: r.forward ? r.hi : r.lo,
      both: r.forward && r.backward,
      tag: r.tag,
      speed: r.speed,
    }))
  }
  const remap = new Map(),
    nodes = []
  const index = (i) => {
    if (!remap.has(i)) {
      remap.set(i, nodes.length)
      nodes.push(g.nodes[i])
    }
    return remap.get(i)
  }
  return { nodes, edges: edges.map((e) => ({ ...e, a: index(e.a), b: index(e.b) })) }
}
function pointSegment(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = dx * dx + dy * dy,
    t = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}
function simplifyPath(points, ids, tol) {
  if (tol <= 0 || ids.length <= 2) return ids
  const keep = new Set([0, ids.length - 1]),
    stack = [[0, ids.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let dist = tol,
      best = -1
    for (let i = a + 1; i < b; i++) {
      const d = pointSegment(points[ids[i]], points[ids[a]], points[ids[b]])
      if (d > dist) {
        dist = d
        best = i
      }
    }
    if (best >= 0) {
      keep.add(best)
      stack.push([a, best], [best, b])
    }
  }
  if (ids[0] === ids.at(-1) && keep.size < 4) return ids
  return ids.filter((_, i) => keep.has(i))
}
function simplify(g, tol) {
  const incidenceList = incidence(g),
    other = (e, i) => (e.a === i ? e.b : e.a),
    used = new Set(),
    out = []
  const chain = incidenceList.map((rec, i) => {
    if (rec.length !== 2) return false
    const a = g.edges[rec[0]],
      b = g.edges[rec[1]]
    return (
      other(a, i) !== other(b, i) &&
      a.speed === b.speed &&
      a.tag === b.tag &&
      a.both === b.both &&
      (a.both || (a.a === i) !== (b.a === i))
    )
  })
  function walk(start, first) {
    let current = start,
      edge = first
    const ids = [start],
      e = g.edges[first]
    while (!used.has(edge)) {
      used.add(edge)
      const next = other(g.edges[edge], current)
      ids.push(next)
      if (!chain[next]) break
      const candidates = incidenceList[next]
      edge = candidates[0] === edge ? candidates[1] : candidates[0]
      current = next
    }
    const path = simplifyPath(g.nodes, ids, tol),
      forward = e.both || e.a === start
    for (let i = 1; i < path.length; i++)
      out.push({ ...e, a: path[forward ? i - 1 : i], b: path[forward ? i : i - 1] })
  }
  incidenceList.forEach((rec, i) => {
    if (!chain[i]) for (const e of rec) if (!used.has(e)) walk(i, e)
  })
  g.edges.forEach((e, i) => {
    if (!used.has(i)) walk(e.a, i)
  })
  return compact(g, out)
}
function contract(g, tol) {
  const parent = g.nodes.map((_, i) => i),
    sums = g.nodes.map((p) => [p[0], p[1], 1])
  const root = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const centroid = (i) => {
    const [x, y, n] = sums[i]
    return [x / n, y / n]
  }
  const short = g.edges
    .map((e) => [distance(g.nodes[e.a], g.nodes[e.b]), e])
    .filter(([d]) => d < tol)
    .sort((a, b) => a[0] - b[0])
  for (const [, e] of short) {
    const a = root(e.a),
      b = root(e.b)
    if (a === b || distance(centroid(a), centroid(b)) >= tol) continue
    parent[b] = a
    sums[a] = sums[a].map((s, i) => s + sums[b][i])
  }
  return compact(
    { nodes: g.nodes.map((_, i) => centroid(root(i))) },
    g.edges.map((e) => ({ ...e, a: root(e.a), b: root(e.b) })),
  )
}
function largestComponent(g) {
  const n = g.nodes.length,
    next = Array.from({ length: n }, () => []),
    prev = Array.from({ length: n }, () => [])
  for (const e of g.edges) {
    next[e.a].push(e.b)
    prev[e.b].push(e.a)
    if (e.both) {
      next[e.b].push(e.a)
      prev[e.a].push(e.b)
    }
  }
  const seen = new Uint8Array(n),
    order = []
  for (let s = 0; s < n; s++)
    if (!seen[s]) {
      const stack = [[s, 0]]
      seen[s] = 1
      while (stack.length) {
        const top = stack.at(-1),
          links = next[top[0]]
        if (top[1] === links.length) {
          order.push(top[0])
          stack.pop()
          continue
        }
        const v = links[top[1]++]
        if (!seen[v]) {
          seen[v] = 1
          stack.push([v, 0])
        }
      }
    }
  seen.fill(0)
  let largest = []
  for (const s of order.reverse())
    if (!seen[s]) {
      const group = [],
        stack = [s]
      seen[s] = 1
      while (stack.length) {
        const v = stack.pop()
        group.push(v)
        for (const to of prev[v])
          if (!seen[to]) {
            seen[to] = 1
            stack.push(to)
          }
      }
      if (group.length > largest.length) largest = group
    }
  const chosen = new Set(largest)
  return compact(
    g,
    g.edges.filter((e) => chosen.has(e.a) && chosen.has(e.b)),
    false,
  )
}
function fillSpeeds(g) {
  const neighbors = incidence(g)
  for (;;) {
    const updates = []
    g.edges.forEach((e, i) => {
      if (e.speed) return
      const freq = new Map()
      for (const j of [...neighbors[e.a], ...neighbors[e.b]]) {
        const speed = g.edges[j].speed
        if (speed > 0) freq.set(speed, (freq.get(speed) || 0) + 1)
      }
      const winner = [...freq].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]
      if (winner) updates.push([i, winner[0]])
    })
    if (!updates.length) break
    for (const [i, speed] of updates) g.edges[i].speed = speed
  }
}
function heights(g, roads) {
  const cells = new Map(),
    key = (x, y) => x + ',' + y
  for (const road of roads)
    for (const p of road.points) {
      const id = key(Math.floor(p[0] / 10), Math.floor(p[1] / 10)),
        pts = cells.get(id) || []
      pts.push(p)
      cells.set(id, pts)
    }
  const values = g.nodes.map((p) => {
    const cx = Math.floor(p[0] / 10),
      cy = Math.floor(p[1] / 10)
    let best = 100,
      z = NaN
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let y = cy - 1; y <= cy + 1; y++)
        for (const v of cells.get(key(x, y)) || []) {
          const d = (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2
          if (d <= best) {
            best = d
            z = v[2]
          }
        }
    return z
  })
  const links = incidence(g)
  const gaps = values.flatMap((v, i) => (Number.isFinite(v) ? [] : [i]))
  while (values.some((v) => !Number.isFinite(v))) {
    const updates = []
    values.forEach((v, i) => {
      if (!Number.isFinite(v)) {
        const zs = links[i]
          .map((j) => (g.edges[j].a === i ? g.edges[j].b : g.edges[j].a))
          .map((j) => values[j])
          .filter(Number.isFinite)
        if (zs.length) updates.push([i, zs.reduce((s, n) => s + n, 0) / zs.length])
      }
    })
    if (!updates.length) break
    for (const [i, z] of updates) values[i] = z
  }
  for (let pass = 0; pass < 200; pass++)
    for (const i of gaps) {
      const neighbours = links[i].map((j) => values[g.edges[j].a === i ? g.edges[j].b : g.edges[j].a])
      if (neighbours.length) values[i] = neighbours.reduce((s, v) => s + v, 0) / neighbours.length
    }
  for (const i of gaps) if (!Number.isFinite(values[i])) values[i] = 0
  return values
}
// Transverse Mercator on GRS80, zone 35 with its central meridian at 27°E.
function finlandGrid(lat, lon) {
  const radians = Math.PI / 180,
    e2 = 0.006694380022900787,
    ep = e2 / (1 - e2),
    phi = lat * radians,
    sin = Math.sin(phi),
    cos = Math.cos(phi),
    tan = Math.tan(phi)
  const a = (lon - 27) * radians * cos,
    t = tan * tan,
    c = ep * cos * cos,
    n = 6378137 / Math.sqrt(1 - e2 * sin * sin)
  const m =
    6378137 *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi))
  return [
    500000 +
      0.9996 *
        n *
        (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep) * a ** 5) / 120),
    0.9996 *
      (m +
        n *
          tan *
          ((a * a) / 2 +
            ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
            ((61 - 58 * t + t * t + 600 * c - 330 * ep) * a ** 6) / 720)),
  ]
}
function sampleBoundary(shape, scale) {
  if (shape?.op === 'Circle') {
    const [o, r] = shape.args,
      x = shape.plane?.x || [1, 0, 0],
      y = shape.plane?.y || [0, 1, 0]
    if (!(r > 0) || !Array.isArray(o)) throw Error('El cercle de cobertura és invàlid.')
    return Array.from({ length: 256 }, (_, i) => {
      const a = (2 * Math.PI * i) / 256
      return [0, 1].map((k) => scale * (o[k] + r * (x[k] * Math.cos(a) + y[k] * Math.sin(a))))
    })
  }
  const pts = shape?.op === 'Polyline' ? shape.args[0] : null
  if (!pts || pts.length < 4 || pts.length > 16000 || distance(pts[0], pts.at(-1)) > 1e-6)
    throw Error('Cal una polilínia tancada o un cercle en coordenades EPSG:3067.')
  const lengths = [0]
  for (let i = 1; i < pts.length; i++)
    lengths.push(lengths.at(-1) + Math.hypot(...pts[i].map((x, k) => x - pts[i - 1][k])))
  if (!(lengths.at(-1) > 0)) throw Error('El contorn de carreteres ha de tenir longitud positiva.')
  let j = 1
  return Array.from({ length: 256 }, (_, i) => {
    const s = (lengths.at(-1) * i) / 256
    while (j < pts.length - 1 && lengths[j] <= s) j++
    const t = (s - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1)
    return [0, 1].map((k) => (pts[j - 1][k] + t * (pts[j][k] - pts[j - 1][k])) * scale)
  })
}
function locationArea(location, radius, boundary, scale) {
  const specified = boundary != null
  let origin,
    poly,
    named = false
  if (specified) {
    poly = sampleBoundary(boundary, scale)
    const b = rectangle(poly)
    origin = [roundEven((b[0] + b[2]) / 2), roundEven((b[1] + b[3]) / 2)]
  } else {
    if (typeof location === 'string' && ['hailuoto', 'karlö'].includes(location.trim().toLowerCase())) {
      origin = centre
      named = true
    } else {
      const nums =
        location?.p ??
        (typeof location === 'string' ? location.split(',').map((x) => Number(x.trim())) : null)
      if (nums?.length >= 2 && nums.every(Number.isFinite))
        origin = (
          nums[0] >= 59.5 && nums[0] <= 70.2 && nums[1] >= 19 && nums[1] <= 31.7
            ? finlandGrid(nums[0], nums[1])
            : nums.slice(0, 2)
        ).map(roundEven)
      else
        throw Error(
          'La memòria cau Digiroad cobreix Hailuoto. Introdueix el topònim o coordenades EPSG:3067 dins la zona.',
        )
    }
    if (!(radius > 0 && Number.isFinite(radius))) throw Error('Cal un radi positiu en metres.')
    poly = Array.from({ length: 128 }, (_, i) => [
      origin[0] + radius * Math.cos((2 * Math.PI * i) / 128),
      origin[1] + radius * Math.sin((2 * Math.PI * i) / 128),
    ])
  }
  const [x0, y0, x1, y1] = rectangle(poly)
  if (x0 < coverage[0] || y0 < coverage[1] || x1 > coverage[2] || y1 > coverage[3])
    throw Error(
      'L’àrea sol·licitada surt de la cobertura Digiroad local de Hailuoto (2 km al voltant del centre).',
    )
  return { origin, poly, named, convex: !specified }
}
export function digiroadGraph(
  [location, country, radius, parts, attributes, elevation, boundary, tolerance, connected],
  p = {},
) {
  if (![0, 2].includes(country)) throw Error('La memòria cau de carreteres disponible correspon a Finlàndia.')
  const selected = [parts].flat(),
    attrs = [attributes].flat().filter((v) => v != null),
    speedMode = Math.min(...attrs.filter((v) => v <= 3), Infinity)
  if (!selected.length || selected.some((v) => !(Number.isInteger(v) && v >= 1 && v <= 10)))
    throw Error('Cal triar almenys una categoria de carreteres Digiroad vàlida.')
  if (
    attrs.some((v) => !validAttributes.includes(v)) ||
    !Number.isFinite(elevation) ||
    !Number.isFinite(tolerance)
  )
    throw Error('Els atributs, l’elevació o la tolerància del graf de carreteres són invàlids.')
  const scale = metresPerUnit(p),
    area = locationArea(location, radius, boundary, scale),
    selection = roads().filter((r) => selected.includes(r.category)),
    wantSpeed = speedMode !== Infinity
  let g = rawGraph(selection, attrs, area.poly, area.convex, wantSpeed)
  if (!g.edges.length) throw Error('No hi ha carreteres de les categories seleccionades dins l’àrea.')
  if (wantSpeed) fillSpeeds(g)
  for (let i = 0; i < 32; i++) {
    const n = g.nodes.length,
      e = g.edges.length
    g = contract(simplify(g, Math.max(0, tolerance)), Math.max(0, tolerance))
    if (n === g.nodes.length && e === g.edges.length) break
  }
  if (connected) g = largestComponent(g)
  if (!g.nodes.length) throw Error('No hi ha una xarxa connectada amb aquestes entrades.')
  const zs = elevation ? heights(g, selection) : null
  return [
    {
      kind: 'gh2Network',
      nodes: g.nodes.map((v, i) => ({
        p: [
          (v[0] - area.origin[0]) / scale,
          (v[1] - area.origin[1]) / scale,
          (zs ? zs[i] * elevation : 0) / scale,
        ],
        meta: {},
      })),
      edges: g.edges.map((e) => ({
        a: e.a,
        b: e.b,
        both: e.both,
        meta:
          wantSpeed && e.speed
            ? { ...e.tag, Speed: e.speed / (speedMode === 2 ? 1.609344 : speedMode === 3 ? 3.6 : 1) }
            : { ...e.tag },
      })),
    },
    area.named ? [...sources] : [sources[0]],
    { kind: 'point', p: [...area.origin, 0] },
    undefined,
    area.named ? [...licences] : [licences[0]],
  ]
}
