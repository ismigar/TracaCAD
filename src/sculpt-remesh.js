import { V } from './math.js'
import { balanceMesh } from './sculpt-halfedge.js'

const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a)
const mix = (a, b, fraction) => a.map((v, i) => v + (b[i] - v) * fraction)
const parts = (f) =>
  f.length === 3
    ? [f]
    : [
        [f[0], f[1], f[2]],
        [f[0], f[2], f[3]],
      ]
const squared = (v) => V.dot(v, v)
// A Plankton patch transfers painted channels from its closest source vertex.
// Keep the point search on the same disjoint piece when two sheets overlap.
function patchColorSources(raw, edges, plan, parents) {
  const roots = new Map()
  function root(i) {
    if (!roots.has(i)) roots.set(i, i)
    while (roots.get(i) !== i) {
      const parent = roots.get(i), grandparent = roots.get(parent)
      roots.set(i, grandparent)
      i = grandparent
    }
    return i
  }
  for (const {a, b, opposites} of edges.values()) {
    const first = root(a)
    for (const i of [b, ...opposites]) roots.set(root(i), first)
  }
  const pieces = new Map()
  for (const i of roots.keys()) {
    const piece = root(i)
    if (!pieces.has(piece)) pieces.set(piece, [])
    pieces.get(piece).push(i)
  }
  function tree(indices, axis = 0) {
    if (indices.length <= 12) return {indices}
    indices.sort((a,b) => raw[a][axis] - raw[b][axis] || a-b)
    const mid = indices.length >> 1, split = raw[indices[mid]][axis], next = (axis+1)%3
    return {axis, split, low:tree(indices.slice(0,mid),next), high:tree(indices.slice(mid),next)}
  }
  const trees = new Map()
  return plan.sources.map((source, index) => {
    const p = plan.points[index]
    const start = source < raw.length ? source : parents[source-raw.length][0]
    let nearest = start, limit = squared(V.sub(p,raw[start]))
    if (!limit || !roots.has(start)) return start
    const piece = root(start)
    if (!trees.has(piece)) trees.set(piece, tree(pieces.get(piece)))
    function visit(node) {
      if (node.indices) {
        for (const i of node.indices) {
          const d = squared(V.sub(p,raw[i]))
          if (d < limit || (d === limit && i < nearest)) { nearest=i; limit=d }
        }
        return
      }
      const d=p[node.axis]-node.split
      visit(d<0 ? node.low : node.high)
      if (d*d <= limit) visit(d<0 ? node.high : node.low)
    }
    visit(trees.get(piece))
    return nearest
  })
}
export function patchTriangles(face, points) {
  if (face.length === 4 && V.dist(points[face[1]], points[face[3]]) < V.dist(points[face[0]], points[face[2]]))
    return [[face[0],face[1],face[3]], [face[1],face[2],face[3]]]
  return parts(face)
}
function distanceToSegment(p, a, b) {
  const u = V.sub(b, a),
    t = Math.max(0, Math.min(1, V.dot(V.sub(p, a), u) / (squared(u) || 1)))
  return V.dist(p, V.add(a, V.mul(u, t)))
}
function touch(p, a, b, c, r) {
  const ab = V.sub(b, a),
    ac = V.sub(c, a),
    n = V.cross(ab, ac),
    pa = V.sub(p, a),
    nb = squared(n)
  if (nb) {
    const u = V.dot(V.cross(pa, ac), n) / nb,
      v = V.dot(V.cross(ab, pa), n) / nb
    if (u >= 0 && v >= 0 && u + v <= 1) return Math.abs(V.dot(pa, n)) / Math.sqrt(nb) <= r
  }
  return Math.min(distanceToSegment(p, a, b), distanceToSegment(p, b, c), distanceToSegment(p, c, a)) <= r
}
export function splitTriangle(triangle, mid, points) {
  const m = triangle.map((a, i) => mid(a, triangle[(i + 1) % 3])),
    n = m.filter((x) => x != null).length
  if (!n) return [triangle]
  if (n === 3) {
    const [a, b, c] = triangle
    return [
      [a, m[0], m[2]],
      [m[0], b, m[1]],
      [m[2], m[1], c],
      [m[0], m[1], m[2]],
    ]
  }
  const i = n === 1 ? m.findIndex((x) => x != null) : (m.findIndex((x) => x == null) + 1) % 3,
    a = triangle[i],
    b = triangle[(i + 1) % 3],
    c = triangle[(i + 2) % 3],
    u = m[i],
    v = m[(i + 1) % 3]
  if (n === 1)
    return [
      [a, u, c],
      [u, b, c],
    ]
  const shorter = V.dist(points[a], points[v]) < V.dist(points[u], points[c])
  return [
    [u, b, v],
    ...(shorter
      ? [
          [a, u, v],
          [a, v, c],
        ]
      : [
          [a, u, c],
          [u, v, c],
        ]),
  ]
}
export function rawTopology(vertexCount, faces) {
  let h = 2166136261
  for (const f of faces) for (const n of [f[0], f[1], f[2], f[3] ?? f[2]]) h = Math.imul(h ^ n, 16777619)
  return vertexCount + '-' + faces.length + '-' + (h >>> 0)
}

// One conforming local refinement per gesture. All children lie on their original mesh triangles.
export class LocalRemesher {
  constructor(model, id, data, protectMasked = true) {
    this.data = data
    this.marked = new Set()
    this.version = 0
    this.plan = null
    this.blocked = new Set()
    this.input = model.withObject(id, (mesh, _a, t) => {
      if (!model.subdKernel) throw Error('S’està carregant el nucli de remallat. Torna a iniciar el traç.')
      if (mesh.hasPrincipalCurvatures || mesh.hasCachedTextureCoordinates)
        throw Error('El remallat necessita una malla sense curvatures o mapatges en memòria cau.')
      const encoded = mesh.encode(),
        copy = t(mesh.duplicate()),
        before = copy.encode().data
      copy.clearSurfaceData()
      if (copy.encode().data !== before)
        throw Error('Aquesta malla té paràmetres de superfície que el remallat no pot interpolar.')
      const check = t(model.subdKernel.CommonObject.decode(encoded)),
        faces = t(mesh.faces()),
        verts = t(mesh.vertices())
      if (check.getNgonAndFacesCount() !== faces.count)
        throw Error(
          'El remallat local admet cares triangulars i quadrangulars. La malla conté grups de polígons.',
        )
      const source = Array.from({ length: faces.count }, (_, i) => {
        const [a, b, c, d] = faces.get(i)
        return c === d ? [a, b, c] : [a, b, c, d]
      })
      const hidden = Array.from({ length: verts.count }, (_, i) => verts.isHidden(i))
      this.hidden = hidden
      this.hasColors = t(mesh.vertexColors()).count > 0
      for (const f of source)
        if (f.some((i) => hidden[i] || (protectMasked && data.mask[data.groups[i]] > 0))) {
          for (const tri of parts(f))
            for (let j = 0; j < 3; j++)
              this.blocked.add(key(data.groups[tri[j]], data.groups[tri[(j + 1) % 3]]))
        }
      return source
    })
    this.raw = data.groups.map((g) => data.points[g])
    this.bounds = new Float64Array(this.input.length * 6)
    this.input.forEach((face, i) => {
      for (let k = 0; k < 3; k++) {
        const values = face.map((index) => this.raw[index][k])
        this.bounds[i * 6 + k] = Math.min(...values)
        this.bounds[i * 6 + k + 3] = Math.max(...values)
      }
    })
  }
  sample(hit, radius, intensity) {
    if (!(intensity > 0)) return false
    const old = this.marked.size,
      target = radius * (0.65 - 0.48 * Math.min(1, intensity))
    for (let i = 0; i < this.input.length; i++) {
      const p = hit.point,
        b = i * 6,
        bb = this.bounds
      if (
        p[0] + radius < bb[b] ||
        p[0] - radius > bb[b + 3] ||
        p[1] + radius < bb[b + 1] ||
        p[1] - radius > bb[b + 4] ||
        p[2] + radius < bb[b + 2] ||
        p[2] - radius > bb[b + 5]
      )
        continue
      for (const tri of parts(this.input[i])) {
        const ps = tri.map((i) => this.raw[i])
        if (!touch(hit.point, ...ps, radius)) continue
        for (let j = 0; j < 3; j++) {
          const k = (j + 1) % 3,
            g = key(this.data.groups[tri[j]], this.data.groups[tri[k]])
          if (!this.blocked.has(g) && V.dist(ps[j], ps[k]) > target) this.marked.add(g)
        }
      }
    }
    return this.marked.size !== old
  }
  finishSample() {
    this.plan = this.build()
    this.version++
  }
  build() {
    const points = [...this.raw],
      parents = [],
      byRaw = new Map(),
      changes = [],
      output = [...this.input],
      extra = []
    const mask = this.data.groups.map((g) => this.data.mask[g])
    const mid = (a, b) => {
      if (!this.marked.has(key(this.data.groups[a], this.data.groups[b]))) return null
      const ref = key(a, b)
      if (!byRaw.has(ref)) {
        byRaw.set(ref, points.length)
        const from = this.quarterEdges?.get(ref)
        const fraction = from == null ? .5 : (from === a ? .25 : .75)
        points.push(mix(this.raw[a], this.raw[b], fraction))
        parents.push([a, b, fraction])
        mask.push(mask[a] + (mask[b] - mask[a]) * fraction)
      }
      return byRaw.get(ref)
    }
    for (const [index, face] of this.input.entries()) {
      const triangles = this.targetMode ? patchTriangles(face, this.raw) : parts(face)
      const children = triangles.flatMap((tri) => splitTriangle(tri, mid, points))
      if (children.length === triangles.length && !(face.length === 4 && this.triangulate?.has(index)))
        continue
      changes.push([index, children])
      output[index] = children[0]
      extra.push(...children.slice(1))
    }
    const faces = output.concat(extra)
    if (points.length > 150000 || faces.length > 300000)
      throw Error('El remallat supera el límit interactiu de vèrtexs o cares.')
    const displayFaces = [],
      lineIndices = []
    for (const f of faces) {
      for (const tri of parts(f)) displayFaces.push(...tri)
      for (let j = 0; j < f.length; j++) lineIndices.push(f[j], f[(j + 1) % f.length])
    }
    return { points, parents, mask, changes, faces, displayFaces, lineIndices }
  }
  apply(mesh, t, plan = this.plan) {
    const { parents, points, changes } = plan,
      vert = t(mesh.vertices()),
      face = t(mesh.faces()),
      normals = t(mesh.normals()),
      colors = t(mesh.vertexColors()),
      uv = t(mesh.textureCoordinates())
    const count = vert.count,
      hasNormals = normals.count > 0,
      hasColors = colors.count > 0,
      hasUV = uv.count > 0,
      wasClosed = mesh.isClosed
    if (
      count !== this.raw.length ||
      face.count !== this.input.length ||
      [normals.count, colors.count, uv.count].some((n) => n !== 0 && n !== count)
    )
      throw Error('La topologia o els atributs per vèrtex no són compatibles amb aquest remallat.')
    for (const [i, [a, b, fraction]] of parents.entries()) {
      const p = points[count + i],
        index = vert.add(...p)
      if (index !== count + i || !vert.setPoint3dAt(index, p))
        throw Error('No s’ha pogut inserir un vèrtex al remallat.')
      if (hasNormals) normals.add(...V.unit(mix(normals.get(a), normals.get(b), fraction)))
      if (hasUV) uv.add(...mix(uv.get(a), uv.get(b), fraction))
      if (hasColors) {
        const x = colors.get(a),
          y = colors.get(b),
          c = {}
        for (const k of ['r', 'g', 'b', 'a']) c[k] = Math.round((x[k] ?? 255) * (1-fraction) + (y[k] ?? 255) * fraction)
        colors.add(c.r, c.g, c.b)
        colors.set(index, c)
      }
    }
    for (const [index, triangles] of changes) {
      if (!face.setTriFace(index, ...triangles[0])) throw Error('No s’ha pogut dividir una cara de la malla.')
      for (const tri of triangles.slice(1))
        if (face.addTriFace(...tri) < 0) throw Error('Error afegint una cara del remallat.')
    }
    mesh.destroyTopology()
    mesh.destroyTree()
    mesh.destroyPartition()
    if (!hasNormals) normals.computeNormals()
    if (!mesh.isValid || (wasClosed && !mesh.isClosed))
      throw Error('El remallat no ha conservat la integritat de la malla.')
  }
}

export class AdaptiveRemesher extends LocalRemesher {
  constructor(model, id, data, smoothing, targetMode = false) {
    super(model, id, data, !targetMode)
    this.smoothing = smoothing
    this.targetMode = targetMode
    this.quarterEdges = new Map()
    this.localEdges = new Map()
    this.targetFaces = new Set()
    this.splitReserved = new Set()
    this.contractions = new Map()
    this.triangulate = new Set()
    this.influence = this.raw.map(() => ({ weight: 0, target: Infinity }))
    this.fixed = new Set()
    for (const face of this.input)
      if (face.some((i) => this.hidden[i] || (!targetMode && data.mask[data.groups[i]] > 0)))
        for (const i of face) this.fixed.add(i)
    data.groups.forEach((g, i) => {
      if (data.members[g].length > 1 || data.boundary.has(g)) this.fixed.add(i)
    })
  }
  sample(hit, radius, strength, includeFace) {
    if (!(strength > 0)) return false
    if (this.targetMode) return this.sampleTarget(hit.point, radius, strength)
    const inside = [],
      lengths = [],
      seen = new Set(),
      p = hit.point
    for (const [fi, f] of this.input.entries()) {
      if (includeFace && !includeFace(f)) continue
      const b = fi * 6
      if (p.some((v, k) => v + radius < this.bounds[b + k] || v - radius > this.bounds[b + 3 + k])) continue
      if (!parts(f).some((tri) => touch(p, ...tri.map((i) => this.raw[i]), radius))) continue
      inside.push(fi)
      for (let j = 0; j < f.length; j++) {
        const a = f[j],
          other = f[(j + 1) % f.length],
          k = key(a, other)
        if (seen.has(k)) continue
        seen.add(k)
        const length = V.dist(this.raw[a], this.raw[other])
        if (length > 0) lengths.push(length)
      }
    }
    if (!lengths.length) return false
    lengths.sort((a, b) => a - b)
    const target = lengths[Math.floor(lengths.length / 2)] * (1.05 - 0.38 * strength)
    let changed = false
    for (const fi of inside) {
      const f = this.input[fi],
        protectedFace = f.some((i) => this.hidden[i] || this.data.mask[this.data.groups[i]] > 0)
      if (protectedFace) continue
      if (f.length === 4 && !this.triangulate.has(fi)) {
        this.triangulate.add(fi)
        changed = true
      }
      for (const i of f) {
        const d = V.dist(this.raw[i], p)
        if (d >= radius || this.fixed.has(i)) continue
        const weight = (1 - (d / radius) ** 2) ** 2 * strength,
          old = this.influence[i]
        if (weight > old.weight || target < old.target) {
          this.influence[i] = { weight: Math.max(old.weight, weight), target: Math.min(old.target, target) }
          changed = true
        }
      }
      for (const triangle of parts(f))
        for (let j = 0; j < 3; j++) {
          const a = triangle[j],
            b = triangle[(j + 1) % 3],
            k = key(this.data.groups[a], this.data.groups[b])
          if (
            !this.blocked.has(k) &&
            !this.marked.has(k) &&
            V.dist(this.raw[a], this.raw[b]) > (4 * target) / 3
          ) {
            this.marked.add(k)
            changed = true
          }
        }
    }
    return changed
  }
  sampleTarget(center, radius, strength, includedVertices) {
    const target = radius * strength * .25
    const extent = radius * radius * 1.1
    const inside = includedVertices ?? this.raw.map(p => squared(V.sub(p, center)) <= extent)
    const edges = new Map(), rank = new Map()
    let changed = false
    for (const [fi, face] of this.input.entries()) {
      if (!face.every(i => inside[i] && !this.hidden[i] && this.data.members[this.data.groups[i]].length === 1)) continue
      if (this.smoothing) this.targetFaces.add(fi)
      if (face.length === 4 && !this.triangulate.has(fi)) {
        this.triangulate.add(fi)
        changed = true
      }
      for (const i of face) if (!rank.has(i)) rank.set(i,rank.size)
      for (const tri of patchTriangles(face, this.raw)) for (let j = 0; j < tri.length; j++) {
        const a = tri[j], b = tri[(j + 1) % 3], k = key(a, b)
        const edge = edges.get(k)
        const opposite = tri[(j+2)%3]
        if (edge) edge.opposites.push(opposite)
        else edges.set(k, rank.get(a) < rank.get(b) ? {a,b,opposites:[opposite]} : {a:b,b:a,opposites:[opposite]})
      }
    }
    // A cut-out patch is sewn back to the original mesh along its complete boundary.
    const rim = new Set()
    for (const edge of edges.values()) if (edge.opposites.length === 1) {
      rim.add(edge.a)
      rim.add(edge.b)
    }
    for (const i of rank.keys()) {
      if (rim.has(i)) continue
      const old = this.influence[i]
      if (old.target > target || old.weight < 1) {
        this.influence[i] = { target: Math.min(old.target, target), weight: 1 }
        changed = true
      }
    }
    // A disjoint piece numbers its vertices on first use, then visits pairs in
    // that order. A successful triangular split occupies the complete flap.
    const used = new Set(this.splitReserved), neighbors = new Map()
    for (const {a,b} of edges.values()) {
      if (!neighbors.has(a)) neighbors.set(a,new Set())
      if (!neighbors.has(b)) neighbors.set(b,new Set())
      neighbors.get(a).add(b);neighbors.get(b).add(a)
    }
    const ordered = [...edges.values()].sort((e,f) => rank.get(e.a)-rank.get(f.a) || rank.get(e.b)-rank.get(f.b))
    for (const {a, b, opposites} of ordered) {
      if (opposites.length === 2) this.localEdges.set(key(a,b),{a,b,opposites})
      if (opposites.length !== 2 || rim.has(a) || used.has(a) || used.has(b)) continue
      const k = key(this.data.groups[a], this.data.groups[b])
      if (this.blocked.has(k)) continue
      const length = V.dist(this.raw[a], this.raw[b])
      if (length < (this.smoothing ? .8 : .666) * target) {
        const shared = [...neighbors.get(a)].filter(i=>neighbors.get(b).has(i))
        if (shared.length !== 2 || !opposites.every(i=>shared.includes(i))) {
          // The slow brush moves the retained interior vertex before checking
          // the link condition. The edge stays intact when the collapse fails.
          if (this.smoothing && !rim.has(b)) {
            this.contractions.set(k,{keep:a,drop:b,move:true,positionOnly:true})
            changed = true
          }
          continue
        }
        const keep = rim.has(b) ? b : a, drop = keep === a ? b : a
        this.contractions.set(k,{keep,drop,move:!rim.has(keep)})
        // A contraction occupies the surviving vertex and its new one-ring.
        for (const i of [...neighbors.get(a),...neighbors.get(b)]) used.add(i)
        changed = true
        continue
      }
      if (length <= (this.smoothing ? 1.333333 : 1.333) * target) continue
      used.add(a)
      used.add(b)
      for (const i of opposites) used.add(i)
      if (!this.marked.has(k)) {
        this.marked.add(k)
        this.quarterEdges.set(key(a,b),a)
        changed = true
      }
    }
    for (const i of used) this.splitReserved.add(i)
    return changed
  }
  finishSample() {
    const base = super.build(),
      influence = [...this.influence],
      fixed = new Set(this.fixed)
    for (const [a, b] of base.parents) {
      if (!this.targetMode && (fixed.has(a) || fixed.has(b))) fixed.add(influence.length)
      influence.push({
        weight: (influence[a].weight + influence[b].weight) / 2,
        target: Math.min(influence[a].target, influence[b].target),
      })
    }
    let edges = null, surface = null
    if (this.targetMode) {
      const inserted=new Map(base.parents.map(([a,b],i)=>[key(a,b),this.raw.length+i]))
      if (this.smoothing) {
        const faces = [...this.targetFaces].map(i => this.input[i])
        surface = {
          strength: this.smoothStrength ?? .25,
          raw: this.raw,
          triangles: faces.flatMap(f => patchTriangles(f, this.raw)),
          vertices: new Set(faces.flat()),
          parents: base.parents,
          splitOrder: [...this.quarterEdges.keys()].map(id => inserted.get(id)).filter(i => i !== undefined),
        }
      }
      edges=[]
      const appended=[]
      for (const [id,{a,b,opposites}] of this.localEdges) {
        const mid=inserted.get(id)
        if (mid === undefined) edges.push([a,b])
        else {
          edges.push([a,mid])
          appended.push([mid,b], ...opposites.map(i=>[mid,i]))
        }
      }
      for (const e of appended) edges.push(e)
    }
    const patch = this.targetMode ? {
      collapseRatio: this.smoothing ? .8 : .666,
      originalCount: this.raw.length,
      edges,
      splitReserved: this.splitReserved,
      contractions: this.contractions,
      surface,
      contactEvents: this.contactEvents,
    } : {}
    const plan = balanceMesh(base, influence, fixed, this.smoothing, patch)
    if (!base.changes.length && !Object.values(plan.stats).some(Boolean)) return
    if (this.targetMode && (this.hasColors || this.data.mask.some(w => w > 0))) {
      plan.colorSources = patchColorSources(this.raw, this.localEdges, plan, base.parents)
      plan.mask = plan.colorSources.map(i => this.data.mask[this.data.groups[i]])
    }
    this.refinement = base
    this.plan = plan
    this.version++
  }
  apply(mesh, t) {
    const closed = mesh.isClosed
    super.apply(mesh, t, this.refinement)
    const { points, faces, changed, sources } = this.plan,
      vertices = t(mesh.vertices()),
      nativeFaces = t(mesh.faces()),
      normals = t(mesh.normals()),
      colors = t(mesh.vertexColors()),
      uv = t(mesh.textureCoordinates())
    const n = vertices.count,
      compact = sources.length < n
    const originalPoints = sources.map((i) => vertices.point3dAt(i)),
      sourceNormals = sources.map((i) => normals.get(i)),
      hidden = sources.map((i) => vertices.isHidden(i)),
      sourceUV = uv.count === n ? sources.map((i) => uv.get(i)) : null,
      sourceColors = colors.count === n ? (this.plan.colorSources || sources).map(i => colors.get(i)) : null
    nativeFaces.clear()
    for (const f of faces) {
      const verticesOfFace = compact ? f.map((i) => sources[i]) : f
      const i =
        f.length === 3
          ? nativeFaces.addTriFace(...verticesOfFace)
          : nativeFaces.addQuadFace(...verticesOfFace)
      if (i < 0) throw Error('No s’ha pogut crear una cara del remallat adaptatiu.')
    }
    // OpenNURBS compacts colours, UVs and normals alongside the native vertices while keeping texture mapping tags.
    if (compact && vertices.cullUnused() !== n - sources.length)
      throw Error('La malla conté vèrtexs aïllats. El remallat adaptatiu no els pot conservar.')
    for (let i = 0; i < points.length; i++) {
      if (vertices.point3dAt(i).some((v, j) => v !== originalPoints[i][j]))
        throw Error('El nucli de malles ha modificat l’ordre del remallat.')
      if (!vertices.setPoint3dAt(i, points[i]))
        throw Error('No s’ha pogut actualitzar un vèrtex durant el remallat.')
      if (hidden[i]) vertices.hide(i)
      else if (vertices.isHidden(i)) vertices.show(i)
      if (sourceColors) colors.set(i, sourceColors[i])
      if (sourceUV) uv.set(i, sourceUV[i])
    }
    mesh.destroyTopology()
    mesh.destroyTree()
    mesh.destroyPartition()
    normals.computeNormals()
    for (const [i, source] of sources.entries()) if (!changed.has(source)) normals.set(i, sourceNormals[i])
    if (!mesh.isValid || (closed && !mesh.isClosed))
      throw Error('El remallat adaptatiu no conserva la integritat de la malla.')
  }
}
