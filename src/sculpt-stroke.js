import { Triangle,Vector3 } from 'three'
import { readControlCage, editedControlCage,refinementRequest,cageFingerprint } from './sculpt-subd.js'
import { elasticBrush } from './kangaroo-solver.js'
import { V } from './math.js'
import { SculptContactRemesher, contactDragStyle } from './sculpt-drag-remesh.js'
import { AdaptiveRemesher, LocalRemesher, rawTopology } from './sculpt-remesh.js'
import { sculptStyles, localPatch, curvatureDirection } from './sculpt-styles.js'
import { brushEnvelope, reliefBrushes, reliefDisplacement, dragDisplacement, paintedMask, contactFrame, twistPoint, scalePoint, normalTravel } from './sculpt-kernels.js'

export const sculptBrushes = {
  Brush: 'Relleu',
  Inflate: 'Infla',
  Smooth: 'Suavitza',
  Move: 'Mou',
  Drag: 'Arrossega',
  MoveInfinite: 'Mou en profunditat',
  Flatten: 'Aplana',
  Pinch: 'Pinça',
  Crease: 'Solc',
  Twist: 'Gira',
  Scale: 'Escala',
  Masking: 'Màscara',
  Remesh: 'Remalla',
}
export const dragStyles = {
  contactRemesh: 'Contacte amb remallat',
  contactInflate: 'Contacte amb remallat i normals',
  directional: 'Direcció del traç',
  normal: 'Normals dels vèrtexs',
}
const maskKey = 'traca.sculpt.mask.v1'
const fixedMaskKey = 'traca.sculpt.fixed-mask.v1'
const maskAlpha = (w) => Math.round(180 * w)
const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const faceNormal = (points, [a, b, c]) => V.cross(V.sub(points[b], points[a]), V.sub(points[c], points[a]))
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

function struckShell(data, contact) {
  const p = new Vector3(...contact), nearest = new Vector3(), triangle = new Triangle()
  let seed, distance = Infinity
  for (const [a, b, c] of data.triangles) {
    triangle.a.fromArray(data.points[a]); triangle.b.fromArray(data.points[b]); triangle.c.fromArray(data.points[c])
    const d = triangle.closestPointToPoint(p, nearest).distanceToSquared(p)
    if (d >= distance) continue
    seed = a
    distance = d
    if (!d) break
  }
  const shell = new Set(), stack = seed === undefined ? [] : [seed]
  while (stack.length) {
    const i = stack.pop()
    if (shell.has(i)) continue
    shell.add(i)
    for (const j of data.neighbors[i]) if (!shell.has(j)) stack.push(j)
  }
  return shell
}

function loadMesh(model, id, readNormals = false) {
  model.editable([id])
  return model.withObject(id, (mesh, att, own) => {
    const subd=mesh instanceof model.r.SubD
    if ((!subd && !(mesh instanceof model.r.Mesh)) || !mesh.isValid)
      throw Error('Selecciona una malla o una superfície SubD vàlida per esculpir.')
    const cage=subd?readControlCage(model,mesh,own):null
    const vertices=subd?null:own(mesh.vertices()), faces=subd?null:own(mesh.faces())
    const nfaces=cage?.faces.length??faces.count
    if ((cage?.source.length??vertices.count) > 150000 || nfaces > 300000)
      throw Error('El pinzell interactiu admet fins a 150.000 vèrtexs i 300.000 cares.')
    const source = cage?.source??vertices.toPoint3dArray(),
      points = [],
      byLocation = new Map(),
      members = [],
      neighbors = [],
      adjacent = [],
      edges = new Map(),
      triangles = [],
      displayFaces = []
    const groups = source.map((p, i) => {
      if (!vector(p)) throw Error('Coordenades de malla invàlides.')
      const key = cage ? cage.ids[i] : p.join(',')
      if (!byLocation.has(key)) {
        byLocation.set(key, points.length)
        points.push(p)
        members.push([])
        neighbors.push(new Set())
        adjacent.push([])
      }
      const group = byLocation.get(key)
      members[group].push(i)
      return group
    })
    let fingerprint = 2166136261
    const add = (a, b, c) => {
      const tri = [groups[a], groups[b], groups[c]]
      if (new Set(tri).size < 3) return
      const i = triangles.length
      triangles.push(tri)
      displayFaces.push(a, b, c)
      for (const g of tri) adjacent[g].push(i)
    }
    for (let i = 0; i < nfaces; i++) {
      const indices=cage?cage.faces[i]:faces.get(i)
      const face=!cage&&indices[2]===indices[3]?indices.slice(0,3):indices
      for (const k of indices) fingerprint = Math.imul(fingerprint ^ k, 16777619)
      for(let j=1;j+1<face.length;j++)add(face[0],face[j],face[j+1])
      for (let j = 0; j < face.length; j++) {
        const g = groups[face[j]],
          h = groups[face[(j + 1) % face.length]]
        if (g === h) continue
        neighbors[g].add(h)
        neighbors[h].add(g)
        const key = g < h ? g + ',' + h : h + ',' + g
        edges.set(key, (edges.get(key) || 0) + 1)
      }
    }
    const boundary = new Set(),
      lineIndices = []
    for (const [key, n] of edges) {
      const [a, b] = key.split(',').map(Number)
      lineIndices.push(members[a][0], members[b][0])
      if (n === 1) {
        boundary.add(a)
        boundary.add(b)
      }
    }
    const topology = (cage?'subd-':'') + source.length + '-' + nfaces + '-' + (fingerprint >>> 0),
      mask = new Float32Array(points.length)
    let rawMask = null
    const saved = att.getUserString(maskKey)
    if (saved) {
      let parsed
      try {
        parsed = JSON.parse(saved)
      } catch {}
      if (parsed?.topology === topology && Array.isArray(parsed.values)) {
        if (parsed.perVertex) rawMask = new Float32Array(groups.length)
        for (const item of parsed.values) {
          if (!Array.isArray(item)) continue
          const [vertex, value] = item
          if (Number.isInteger(vertex) && vertex >= 0 && vertex < groups.length && Number.isFinite(value)) {
            const w = clamp(value, 0, 1)
            if (rawMask) rawMask[vertex] = w
            mask[groups[vertex]] = Math.max(mask[groups[vertex]], w)
          }
        }
      }
    }
    const sign = new Float32Array(points.length).fill(1)
    // Each connected closed shell can have a different winding. Preserve the outward inflation direction.
    if (cage ? cage.closed : mesh.isClosed) {
      const seen = new Set()
      for (let g = 0; g < points.length; g++) {
        if (seen.has(g)) continue
        const todo = [g],
          component = [],
          facesInComponent = new Set(),
          origin = points[g]
        seen.add(g)
        while (todo.length) {
          const q = todo.pop()
          component.push(q)
          for (const f of adjacent[q]) facesInComponent.add(f)
          for (const h of neighbors[q])
            if (!seen.has(h)) {
              seen.add(h)
              todo.push(h)
            }
        }
        let vol = 0
        for (const f of facesInComponent) {
          const [a, b, c] = triangles[f]
          vol += V.dot(V.sub(points[a], origin), V.cross(V.sub(points[b], origin), V.sub(points[c], origin)))
        }
        if (vol < 0) for (const q of component) sign[q] = -1
      }
    }
    let vertexNormals
    if (readNormals && !subd) {
      const normals = own(mesh.normals())
      if (normals.count === source.length) vertexNormals = members.map(indices => {
        if (indices.length === 1) return normals.get(indices[0])
        return V.unit(indices.reduce((sum, i) => V.add(sum, normals.get(i)), [0, 0, 0]))
      })
    }
    return {
      vertexNormals,
      controlIds: cage?.ids,
      cage,
      points,
      members,
      groups,
      neighbors,
      adjacent,
      triangles,
      displayFaces,
      lineIndices,
      boundary,
      mask,
      rawMask,
      rawBaseline: rawMask && mask.slice(),
      topology,
      sign,
    }
  })
}

export class SculptStroke {
  constructor(model, id, options = {}) {
    this.model = model
    this.id = id
    this.revision = model.revision
    this.doc = model.doc
    const { brush = 'Brush', radius = 1, strength = 0.35, invert = false } = options
    if (
      !Object.hasOwn(sculptBrushes, brush) ||
      !Number.isFinite(radius) ||
      radius <= 0 ||
      !Number.isFinite(strength) ||
      strength < 0 ||
      strength > 1
    )
      throw Error('Paràmetres del pinzell invàlids.')
    const style = options.style ?? { Remesh: 'refine', Flatten: 'contact', Smooth: 'local', Scale: 'uniform' }[brush] ?? 'free'
    if (sculptStyles[brush] && !Object.hasOwn(sculptStyles[brush], style))
      throw Error('Estil de pinzell desconegut.')
    if (brush === 'Drag' && style !== 'free' && !Object.hasOwn(dragStyles, style))
      throw Error('Estil d’arrossegament desconegut.')
    const mirror = options.mirror ?? 'none'
    if (!['none', 'x', 'y', 'z','cplane','custom'].includes(mirror)) throw Error('Pla de simetria desconegut.')
    this.options = { brush, style, radius, strength, mirror, invert: Boolean(invert) }
    const axis=['x','y','z'].indexOf(mirror)
    this.mirrorPlane=axis>=0?{n:[0,1,2].map(i=>Number(i===axis)),origin:[0,0,0]}:null
    if(mirror==='cplane' || mirror==='custom'){
      const {n,origin=[0,0,0]}=options.mirrorPlane||{}
      if(!vector(n)||!vector(origin)||Math.hypot(...n)<1e-12)throw Error('El pla de treball del mirall no és vàlid.')
      this.mirrorPlane={n:V.unit(n),origin:[...origin]}
    }
    this.data = loadMesh(model, id, ['Inflate', 'Drag', 'Flatten'].includes(brush))
    if (brush === 'Drag' && contactDragStyle(style)) {
      if (this.data.cage) throw Error('L’arrossegament amb remallat necessita una malla. Tria un altre estil per a SubD.')
      this.remesher = new SculptContactRemesher(model, id, loadMesh, commitRemesh, [maskKey, fixedMaskKey])
    } else if (brush === 'Drag' && style !== 'free' && !this.data.cage) {
      this.dragContacts = []
      this.dragGroups = new Set()
    }
    if (brush === 'Remesh' && this.data.controlIds) {
      if(style!=='refine')throw Error('Tria «Subdivideix les cares» per refinar la gàbia SubD.')
      this.refineFaces=new Set();this.refineVertices=new Set()
      const d=this.data, blocked=new Set()
      for(const [i,m] of d.mask.entries())if(m>0){blocked.add(i);for(const j of d.neighbors[i])blocked.add(j)}
      this.refineCandidates=d.cage.faces.flatMap((face,f)=>face.some(i=>blocked.has(i))?[]:[{id:d.cage.faceIds[f],face}])
    } else if (brush === 'Remesh' && style === 'target')
      this.remesher = new SculptContactRemesher(model, id, loadMesh, commitRemesh, [maskKey, fixedMaskKey])
    else if (brush === 'Remesh')
      this.remesher =
        style === 'refine'
          ? new LocalRemesher(model, id, this.data)
          : new AdaptiveRemesher(model, id, this.data, !['facets','targetFacets'].includes(style), ['target','targetFacets'].includes(style))
    this.positionsChanged = false
    this.maskChanged = false
    this.lastHit = null
    this.moveStart = null
    this.previewDirty = new Set()
  }
  get changed() {
    return this.positionsChanged || this.maskChanged || Boolean(this.remesher?.plan || this.refineFaces?.size)
  }
  get live() {
    return this.model.doc === this.doc && this.model.revision === this.revision
  }
  positions() {
    if (this.remesher?.plan) return Float32Array.from(this.remesher.plan.points.flat())
    const { groups, points } = this.data
    return Float32Array.from(groups.flatMap((g) => points[g]))
  }
  vertexMask() {
    if (this.remesher?.plan) return Float32Array.from(this.remesher.plan.mask)
    const { groups, mask, rawMask, rawBaseline } = this.data
    return Float32Array.from(groups, (g, i) => {
      if (this.refineVertices?.has(g)) return 1
      return rawMask ? clamp(rawMask[i] + (mask[g] - rawBaseline[g]), 0, 1) : mask[g]
    })
  }
  changeMask(operation) {
    if (!['clear', 'invert', 'blur', 'sharpen'].includes(operation)) throw Error('Operació de màscara desconeguda.')
    const { groups, members, mask, neighbors } = this.data
    const weights = this.vertexMask()
    // The toolbar filters use the original vertex order and an 8-bit alpha with a maximum of 180.
    const alpha = operation === 'blur' ? Uint8Array.from(weights, maskAlpha) : null
    let changed = false
    for (let i = 0; i < groups.length; i++) {
      const old = weights[i]
      let next
      if (operation === 'blur') {
        let sum = alpha[i], count = 1
        for (const g of neighbors[groups[i]]) for (const j of members[g]) {
          sum += alpha[j]
          count++
        }
        // Earlier vertices already carry the filtered value. Quad diagonals do not belong to the one-ring.
        alpha[i] = Math.floor(sum / count)
        next = alpha[i] / 180
      } else if (operation === 'sharpen') {
        const a = maskAlpha(old)
        next = (a > 40 ? Math.min(180, a + 10) : Math.max(0, a - 10)) / 180
      } else next = operation === 'clear' ? 0 : 1 - old
      weights[i] = next
      if (weights[i] !== old) {
        changed = true
        this.previewDirty.add(groups[i])
      }
    }
    if (changed) {
      mask.fill(0)
      groups.forEach((g, i) => { mask[g] = Math.max(mask[g], weights[i]) })
      this.data.rawMask = weights
      this.data.rawBaseline = mask.slice()
      this.maskChanged = true
    }
    return changed
  }
  maskedPoints() {
    const { points, mask } = this.data,
      result = []
    for (let i = 0; i < points.length; i++) if (mask[i] > 0.01) result.push({ p: points[i], w: mask[i] })
    return result
  }
  takeUpdates() {
    const { members, points, mask } = this.data
    const updates = []
    for (const g of this.previewDirty)
      for (const i of members[g]) updates.push({ index: i, point: points[g], mask: this.refineVertices?.has(g)?1:mask[g] })
    this.previewDirty.clear()
    return updates
  }
  sample(hit, pressure = 1, temporaryInvert = false, smoothOverride = false) {
    if (!this.mirrorPlane) return this.sampleSingle(hit, pressure, temporaryInvert, smoothOverride)
    if (!vector(hit?.point) || !vector(hit?.normal)) throw Error('El mirall necessita un contacte 3D.')
    const {n,origin}=this.mirrorPlane
    const reflectVector=p=>V.sub(p,V.mul(n,2*V.dot(p,n)))
    const reflectPoint=p=>V.add(origin,reflectVector(V.sub(p,origin)))
    const mirrorHit={...hit,point:reflectPoint(hit.point),normal:reflectVector(hit.normal)}
    if (['Twist', 'Scale'].includes(this.options.brush) || (this.options.brush === 'Move' && this.options.style === 'cone')) {
      const f = hit.frame || contactFrame(hit.normal)
      mirrorHit.frame = {x: reflectVector(f.x), y: reflectVector(f.y), n: reflectVector(f.n)}
      mirrorHit.reflected = true
    }
    if(hit.screenUp)mirrorHit.screenUp=reflectVector(hit.screenUp)
    if(hit.viewDirection)mirrorHit.viewDirection=reflectVector(hit.viewDirection)
    const state = () => ({
      lastHit: this.lastHit,
      moveStart: this.moveStart,
      grab: this.grab,
      flattenPlane: this.flattenPlane,
      dragIsland: this.dragIsland,
    })
    const other = () => {
      const direct = state()
      Object.assign(
        this,
        this.reflectedPath || { lastHit: null, moveStart: null, grab: null, flattenPlane: null, dragIsland: null },
      )
      // A curvature drag keeps one direction per stroke, reflected with the source contact even on an asymmetric object.
      if (direct.grab?.movement) mirrorHit.curvatureAxis = reflectVector(direct.grab.movement)
      try {
        return this.sampleSingle(mirrorHit, pressure, temporaryInvert, smoothOverride)
      } finally {
        this.reflectedPath = state()
        Object.assign(this, direct)
      }
    }
    if (this.remesher || this.refineFaces) {
      const a = this.sampleSingle(hit, pressure, temporaryInvert, smoothOverride)
      if (this.remesher instanceof SculptContactRemesher && V.dist(hit.point, mirrorHit.point) <= this.options.radius * 1e-12) {
        this.reflectedPath = state()
        return a
      }
      const b = other()
      return a || b
    }
    // Compute both dabs from the same initial surface. Overlapping footprints deform each vertex just once.
    const before = this.data.points,
      weights = this.data.mask,
      wasMoved = this.positionsChanged,
      wasMasked = this.maskChanged
    this.data.points = [...before]
    this.data.mask = weights.slice()
    this.sampleSingle(hit, pressure, temporaryInvert, smoothOverride)
    const first = this.data.points,
      maskA = this.data.mask
    this.data.points = [...before]
    this.data.mask = weights.slice()
    other()
    const second = this.data.points,
      maskB = this.data.mask
    this.data.points = before
    this.data.mask = weights
    this.positionsChanged = wasMoved
    this.maskChanged = wasMasked
    const moves = []
    const hitSide = V.dot(V.sub(hit.point, origin), n) || 1
    let masked = false
    for (let i = 0; i < before.length; i++) {
      const p = before[i],
        a = first[i],
        b = second[i],
        da = maskA[i] - weights[i],
        db = maskB[i] - weights[i]
      if (da || db) {
        weights[i] = Math.abs(da) >= Math.abs(db) ? maskA[i] : maskB[i]
        masked = true
      }
      if (a === p && b === p) continue
      const side = V.dot(V.sub(p, origin), n)
      let result = a === p ? b : b === p ? a : side * hitSide >= 0 ? a : b
      if (Math.abs(side) < this.options.radius * 1e-10) {
        const average = V.mul(V.add(a, b), 0.5)
        result = V.sub(average, V.mul(n, V.dot(V.sub(average, p), n)))
      }
      const delta = V.sub(result, p)
      if (delta.some((x) => x)) moves.push([i, p, delta])
    }
    this.maskChanged ||= masked
    return (
      this.applyMoves(moves, ['Twist', 'Scale'].includes(this.options.brush) || (this.options.brush === 'MoveInfinite' && this.options.style !== 'curvature')) || masked
    )
  }
  sampleSingle(hit, pressure = 1, temporaryInvert = false, smoothOverride = false) {
    if (!this.live) throw Error('El model ha canviat durant el traç.')
    if (!vector(hit?.point) || !vector(hit?.normal) || Math.hypot(...hit.normal) < 1e-12)
      throw Error('El pinzell necessita un contacte 3D amb la superfície.')
    const input = { point: [...hit.point], normal: V.unit(hit.normal) },
      old = this.lastHit
    const { radius, brush } = this.options
    pressure = Number.isFinite(pressure) ? clamp(pressure, 0, 1) : 1
    if (!pressure) return false
    input.pressure = pressure
    if (this.remesher instanceof SculptContactRemesher) {
      this.lastHit = input
      if (brush === 'Remesh') return this.remesher.sample(input.point, radius, this.options.strength * pressure, null)
      if (!old) return false
      const normal = (this.options.style === 'contactInflate') !== (this.options.invert !== temporaryInvert)
      return this.remesher.sample(input.point, radius, this.options.strength * pressure, normal)
    }
    if(this.refineFaces) {
      const pos=new Vector3(...input.point),closest=new Vector3(),r2=radius*radius
      if(!pressure||!this.options.strength)return false
      const coords=this.data.points,minimum=radius*(1-.8*this.options.strength*pressure)*.45
      let changed=false
      for(const {face,id} of this.refineCandidates) {
        if(this.refineFaces.has(id))continue
        if(!face.some((v,i)=>V.dist(coords[v],coords[face[(i+1)%face.length]])>minimum))continue
        for(let j=1;j+1<face.length;j++){
          const tri=new Triangle(...[face[0],face[j],face[j+1]].map(i=>new Vector3(...coords[i])))
          if(tri.closestPointToPoint(pos,closest).distanceToSquared(pos)>r2)continue
          this.refineFaces.add(id)
          for(const i of face){this.refineVertices.add(i);this.previewDirty.add(i)}
          changed=true;break
        }
      }
      this.lastHit=input;return changed
    }
    if (this.remesher) {
      const distance = old ? V.dist(old.point, input.point) : 0
      const n = old && distance < 6 * radius ? Math.max(1, Math.ceil(distance / (radius * 0.55))) : 1
      let changed = false
      for (let i = 1; i <= n; i++) {
        const point = n === 1 ? input.point : old.point.map((a, j) => a + ((input.point[j] - a) * i) / n)
        changed = this.remesher.sample({ point }, radius, this.options.strength * pressure) || changed
      }
      if (changed) this.remesher.finishSample()
      this.lastHit = input
      return changed
    }
    const cone = brush === 'Move' && this.options.style === 'cone'
    if ((brush === 'Twist' || brush === 'Scale') && (!smoothOverride || this.grab)) {
      if (!this.grab) {
        const picked = []
        for (const [i, p] of this.data.points.entries()) {
          const ratio = V.dist(p, input.point) / radius
          if (ratio <= 1 && this.data.mask[i] < 1) picked.push([i, V.sub(p, input.point), ratio])
        }
        this.grab = {origin: input.point, frame: hit.frame || contactFrame(input.normal), picked, reflected: !!hit.reflected}
        return false
      }
      const {origin, frame, picked, reflected} = this.grab
      const travel = V.sub(input.point, origin)
      const x = V.dot(travel, frame.x), y = V.dot(travel, frame.y)
      const angle = (reflected ? 1 : -1) * Math.atan2(x, y)
      const moves = []
      for (const [i, base, ratio] of picked) {
        const intensity = this.options.strength * pressure * (1 - this.data.mask[i])
        const local = brush === 'Scale'
          ? scalePoint(base, frame, travel, radius, ratio, intensity, this.options.style === 'normalAxis')
          : twistPoint(base, frame, angle, ratio, intensity, Boolean(temporaryInvert) !== this.options.invert)
        const cur = this.data.points[i], delta = V.sub(V.add(origin, local), cur)
        if (delta.some(d => d)) moves.push([i, cur, delta])
      }
      return this.applyMoves(moves, true)
    }
    if ((cone || brush === 'MoveInfinite') && (!smoothOverride || this.grab)) {
      if (!this.grab) {
        const axis = V.unit(this.options.style === 'surfaceAxis' ? hit.normal : hit.viewDirection || hit.normal)
        const picked = []
        const movement = cone
          ? input.normal
          : this.options.style === 'curvature'
            ? hit.curvatureAxis || curvatureDirection(this.data, input.point, radius)
            : null
        this.data.points.forEach((p, i) => {
          const relative = V.sub(p, input.point)
          const d = cone
            ? Math.hypot(...relative)
            : V.dist(relative, V.mul(axis, V.dot(relative, axis)))
          if (d < radius && this.data.mask[i] < 1)
            picked.push([
              i,
              [...p],
              brushEnvelope('MoveInfinite', d / radius) * (1 - this.data.mask[i]),
            ])
        })
        this.grab = { origin: input.point, picked, movement, frame: hit.frame || contactFrame(input.normal), up: V.unit(hit.screenUp || [0, 1, 0]) }
        if (!cone && this.options.style === 'free') {
          this.grab.source = [...this.data.points]
          this.grab.axis = axis
        }
        return false
      }
      const travel = V.sub(input.point, this.grab.origin)
      const vector = V.mul(
        cone ? normalTravel(this.grab.frame, travel) : this.grab.movement ? V.mul(this.grab.movement, V.dot(travel, this.grab.up)) : travel,
        this.options.strength * pressure * (Boolean(temporaryInvert) !== this.options.invert ? -1 : 1),
      )
      const moves = []
      if (this.grab.source && hit.viewDirection) {
        const axis = V.unit(hit.viewDirection)
        if (V.dist(this.grab.axis, axis) > 1e-12) {
          const weights = new Map(this.grab.picked.map(([i]) => [i, 0]))
          this.grab.source.forEach((p, i) => {
            if (this.data.mask[i] === 1) return
            const v = V.sub(p, this.grab.origin)
            const d = V.dist(v, V.mul(axis, V.dot(v, axis)))
            if (d < radius) weights.set(i, brushEnvelope('MoveInfinite', d / radius) * (1 - this.data.mask[i]))
          })
          this.grab.picked = [...weights].map(([i, w]) => [i, this.grab.source[i], w])
          this.grab.axis = axis
        }
      }
      for (const [i, base, w] of this.grab.picked) {
        const p = this.data.points[i],
          delta = V.sub(V.add(base, V.mul(vector, w)), p)
        if (delta.some((x) => x !== 0)) moves.push([i, p, delta])
      }
      if (this.grab.source) this.grab.picked = this.grab.picked.filter(([, , w]) => w > 0)
      return this.applyMoves(moves, cone || !this.grab.movement)
    }
    if (brush === 'Drag' && !smoothOverride) {
      if (!old) this.dragIsland = struckShell(this.data, input.point)
      this.lastHit = input
      if (!old) return false
      const travel = V.sub(input.point, old.point),
        d = Math.hypot(...travel)
      if (!(d > 1e-10)) return false
      if (d > 8 * radius) return false
      const n = Math.max(1, Math.ceil(d / (radius * 0.2))),
        delta = V.mul(travel, 1 / n)
      let changed = false
      for (let k = 0; k < n; k++)
        changed =
          this.dab(
            V.add(old.point, V.mul(delta, k)),
            input.normal,
            pressure,
            temporaryInvert,
            false,
            delta,
          ) || changed
      return changed
    }
    if (brush === 'Move' && !smoothOverride) {
      if (!this.moveStart) {
        this.moveStart = input.point
        this.lastHit = input
        return false
      }
      const moved = this.dab(
        this.moveStart,
        input.normal,
        pressure,
        temporaryInvert,
        false,
        V.sub(input.point, old.point),
      )
      this.moveStart = input.point
      this.lastHit = input
      return moved
    }
    const distance = old ? V.dist(old.point, input.point) : 0
    if (old && distance < radius * 0.075 && old.pressure === pressure) return false
    // Treat a jump across a missed surface as a fresh dab, preserving disconnected parts.
    const n = old && distance < radius * 6 ? Math.max(1, Math.ceil(distance / (radius * 0.22))) : 1
    let moved = false
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        center = old && n > 1 ? old.point.map((a, j) => a + (input.point[j] - a) * t) : input.point
      const normal =
        old && n > 1 ? V.unit(old.normal.map((v, j) => v + (input.normal[j] - v) * t)) : input.normal
      moved = this.dab(center, normal, pressure, temporaryInvert, smoothOverride) || moved
    }
    this.lastHit = input
    return moved
  }
  breakPath() {
    this.lastHit = null
    this.moveStart = null
    if (this.reflectedPath) {
      this.reflectedPath.lastHit = null
      this.reflectedPath.moveStart = null
    }
  }
  dab(center, normal, pressure, inverted, smoothOverride, motion) {
    const { points, neighbors, adjacent, sign, triangles, boundary, mask } = this.data
    const { radius, strength } = this.options,
      brush = smoothOverride ? 'Smooth' : this.options.brush
    // The fixed plane uses the first sample while Option is held. The explicit invert control still reverses the deformation.
    const meanFlatten = brush === 'Flatten' && this.options.style !== 'contact'
    const project = meanFlatten && ['project', 'projectFixed'].includes(this.options.style)
    const direction = Boolean(inverted && !meanFlatten) !== this.options.invert ? -1 : 1
    const vertexNormal = i => {
      const original = !this.positionsChanged && this.data.vertexNormals?.[i]
      if (original) return V.mul(original, sign[i])
      const sum = adjacent[i].reduce((v, f) => V.add(v, faceNormal(points, triangles[f])), [0, 0, 0])
      return V.mul(V.unit(sum), sign[i])
    }
    const affected = [],
      effective = strength * pressure
    if (!effective) return false
    for (let i = 0; i < points.length; i++) {
      const d = V.dist(points[i], center)
      if (d < radius || (meanFlatten && d === radius)) affected.push([i, brushEnvelope(brush, d / radius)])
    }
    if (brush === 'Masking') {
      let changed = false
      for (const [i, w] of affected) {
        const next = Math.fround(paintedMask(mask[i], effective, w, direction < 0))
        if (next !== mask[i]) {
          mask[i] = next
          this.previewDirty.add(i)
          changed = true
        }
      }
      this.maskChanged ||= changed
      return changed
    }
    if ((brush === 'Smooth' && ['elastic','tangent','soapFilm'].includes(this.options.style)) ||
      (brush === 'Flatten' && this.options.style==='onPlane')) {
      const kind=this.options.style
      const surfaceGoal=kind==='soapFilm'?{kind}:kind==='onPlane'?{kind,origin:center,normal}:null
      return this.applyMoves(elasticBrush(this.data,localPatch(this.data,center,radius),new Map(affected),direction*effective,kind==='tangent',surfaceGoal))
    }
    let planeOrigin = center,
      planeNormal = normal
    let local = null
    if (meanFlatten && affected.length) {
      const fixed = this.options.style === 'fixed' || this.options.style === 'projectFixed' || inverted
      if (fixed) {
        this.flattenPlane ||= { origin: center, normal }
        planeOrigin = project ? center : this.flattenPlane.origin
        planeNormal = this.flattenPlane.normal
      } else {
        this.flattenPlane = null
        const sum = affected.reduce((total, [i]) => V.add(total, points[i]), [0, 0, 0])
        planeOrigin = V.mul(sum, 1 / affected.length)
        const normals = affected.reduce((total, [i]) => V.add(total, vertexNormal(i)), [0, 0, 0])
        if (!Math.hypot(...normals)) return false
        planeNormal = V.unit(normals)
      }
    }
    if (brush === 'Drag' && affected.length) {
      // Follow the connected surface under the cursor, leaving nearby separate shells untouched.
      const touched = this.dragIsland ? affected.filter(([i]) => this.dragIsland.has(i)) : affected
      if (!touched.length) return false
      const inside = new Set(touched.map((x) => x[0]))
      const seed = touched.reduce((a, b) => (a[1] > b[1] ? a : b))[0],
        stack = [seed]
      local = new Set([seed])
      while (stack.length) {
        const a = stack.pop()
        for (const b of neighbors[a])
          if (inside.has(b) && !local.has(b)) {
            local.add(b)
            stack.push(b)
          }
      }
    }
    const moves = []
    for (const [i, w] of affected) {
      const weight = project ? Number(mask[i] < 1) : w * effective * (1 - mask[i]),
        p = points[i],
        rel = V.sub(p, center)
      if (!weight || (local && !local.has(i))) continue
      let move
      if (reliefBrushes.has(brush)) {
        let axis = brush === 'Move' ? motion : normal
        if (brush === 'Inflate') axis = vertexNormal(i)
        const delta = reliefDisplacement(brush, rel, axis, radius, effective, w * (1 - mask[i]), direction < 0)
        if (delta.some(x => x !== 0)) moves.push([i, p, delta])
        continue
      }
      if (brush === 'Drag') {
        const useNormal = (this.options.style === 'normal') !== (direction < 0)
        let axis = motion
        if (useNormal) axis = vertexNormal(i)
        if (this.options.style !== 'free') {
          // The remeshing wrapper sends both deformation kernels a fixed intensity of .25.
          const delta = dragDisplacement(useNormal, axis, radius, .25 * pressure, w * (1 - mask[i]))
          if (delta.some(x => x !== 0)) moves.push([i, p, delta])
          continue
        }
        move = V.mul(axis, (useNormal ? Math.hypot(...motion) : 1) * Math.sqrt(w))
      }
      else if (brush === 'Smooth') {
        if ((direction > 0 && boundary.has(i)) || !neighbors[i].size) continue
        let total = [0, 0, 0]
        for (const j of neighbors[i]) total = V.add(total, V.sub(points[j], p))
        move = V.mul(total, 1 / neighbors[i].size)
      } else if (brush === 'Flatten')
        move = V.mul(planeNormal, -direction * V.dot(V.sub(p, planeOrigin), planeNormal))
      if (!move) continue
      const delta = V.mul(move, weight)
      if (!delta.some((x) => x !== 0)) continue
      moves.push([i, p, delta])
    }
    const moved = this.applyMoves(moves, brush === 'Move')
    if (moved && brush === 'Drag' && this.dragContacts) {
      for (const group of local) this.dragGroups.add(group)
      const last = this.dragContacts.at(-1)
      if (!last || V.dist(last, center) >= radius * .15) this.dragContacts.push(center)
    }
    return moved
  }
  applyMoves(moves, allowFolds = false) {
    if (!moves.length) return false
    const { points, adjacent, triangles } = this.data,
      touched = new Set()
    for (const [i] of moves) for (const f of adjacent[i]) touched.add(f)
    const before = new Map([...touched].map((f) => [f, faceNormal(points, triangles[f])]))
    for (let attempt = 0; attempt < 7; attempt++) {
      const scale = 2 ** -attempt
      for (const [i, p, d] of moves) points[i] = V.add(p, V.mul(d, scale))
      const valid = [...touched].every((f) => {
        const n = before.get(f),
          a = V.dot(n, n)
        const after = faceNormal(points, triangles[f])
        return a === 0 || (allowFolds ? V.dot(after, after) : V.dot(n, after)) > 1e-8 * a
      })
      if (valid) {
        this.positionsChanged = true
        for (const [i] of moves) this.previewDirty.add(i)
        return true
      }
    }
    for (const [i, p] of moves) points[i] = p
    throw Error('El traç plegaria la malla. Redueix la intensitat.')
  }
  async commitSubdivision(bridge,valid=()=>true) {
    if(!this.refineFaces?.size)return false
    if(!bridge)throw Error('Cal obrir Traca CAD al Mac per subdividir cares SubD.')
    const result=await bridge(refinementRequest(this.model,this.id,this.refineFaces))
    if(!valid())return false
    if(!this.live)throw Error('El model ha canviat durant la subdivisió.')
    this.model.editable([this.id])
    this.model.change(()=>this.model.withObject(this.id,(_,attr,keep)=>{
      const g=keep(this.model.r.CommonObject.decode(result))
      if(!(g instanceof this.model.r.SubD)||!g.isValid)throw Error('La subdivisió no ha produït un SubD vàlid.')
      const cage=readControlCage(this.model,g,keep)
      if(cage.faces.length<=this.data.cage.faces.length)throw Error('La subdivisió no ha refinat cap cara.')
      const byId=new Map(cage.ids.map((id,i)=>[id,i])),values=[]
      this.data.mask.forEach((weight,i)=>{
        if(!weight)return
        let next=byId.get(this.data.controlIds[i]);const original=this.data.points[i]
        if(next===undefined||V.dist(cage.source[next],original)>1e-9)next=cage.source.findIndex(p=>V.dist(p,original)<=1e-9)
        if(next<0)throw Error('El refinament modificaria un vèrtex protegit.')
        values.push([next,weight])
      })
      if(values.length||attr.getUserString(maskKey))attr.setUserString(maskKey,values.length?JSON.stringify({topology:cageFingerprint(cage),values}):'')
      this.model.objects.delete(this.id)
      if(this.model.checkId(this.model.objects.add(g,attr))!==this.id)throw Error('No s’ha conservat la identitat del SubD.')
    }))
    this.refineFaces.clear()
    return true
  }
  commit() {
    if(this.refineFaces?.size)throw Error('La subdivisió de cares necessita el nucli natiu.')
    if (!this.changed) return false
    if (!this.live) throw Error('El model ha canviat durant el traç.')
    this.model.editable([this.id])
    this.model.change(() =>
      this.model.withObject(this.id, (mesh, attr, t) => {
        const { groups, points, mask, members, topology } = this.data
        if (this.remesher instanceof SculptContactRemesher && this.remesher.plan) {
          this.remesher.replace(attr, t)
          return
        }
        if (this.remesher?.plan) {
          commitRemesh(this.remesher, mesh, attr, t)
          return
        }
        if (this.positionsChanged && !this.data.controlIds) {
          const v = t(mesh.vertices())
          if (v.count !== groups.length) throw Error('La topologia de la malla ha canviat.')
          groups.forEach((g, i) => v.setPoint3dAt(i, points[g]))
          mesh.destroyTopology()
          mesh.destroyTree()
          t(mesh.normals()).computeNormals()
          if (!mesh.isValid) throw Error('El traç ha produït una malla invàlida.')
          if (this.dragContacts?.length) {
            const data = loadMesh(this.model, this.id)
            const remesh = new AdaptiveRemesher(this.model, this.id, data, true)
            const onStroke = face => face.some(i => this.dragGroups.has(groups[i]))
            let changed = false
            for (const point of this.dragContacts)
              changed = remesh.sample({ point }, this.options.radius, this.options.strength, onStroke) || changed
            if (changed) {
              remesh.finishSample()
              if (remesh.plan) commitRemesh(remesh, mesh, attr, t)
            }
          }
        }
        if (this.maskChanged) {
          const values = []
          const perVertex = Boolean(this.data.rawMask)
          if (perVertex) this.vertexMask().forEach((w, i) => { if (w > 0) values.push([i, w]) })
          else for (let g = 0; g < mask.length; g++) if (mask[g] > 0) values.push([members[g][0], mask[g]])
          attr.setUserString(maskKey, values.length ? JSON.stringify({ topology, values, perVertex }) : '')
        }
        if(this.positionsChanged && this.data.controlIds) {
          const edited=editedControlCage(this.model,mesh,this.data,t)
          this.model.objects.delete(this.id)
          if(this.model.checkId(this.model.objects.add(edited,attr))!==this.id)
            throw Error('No s’ha conservat la identitat del SubD.')
        }
      }),
    )
    this.positionsChanged = false
    this.maskChanged = false
    if (this.remesher) this.remesher.plan = null
    return true
  }
}

function releaseMaskColors(colors, backup) {
  if (!backup.hadColors) { colors.clear(); return }
  const alpha = new Map(backup.alpha)
  for (let i = 0; i < colors.count; i++) colors.set(i, { ...colors.get(i), a: alpha.get(i) ?? 255 })
}

function commitRemesh(remesher, mesh, attr, own) {
  const pinned = attr.getUserString(fixedMaskKey)
  if (pinned) {
    releaseMaskColors(own(mesh.vertexColors()), JSON.parse(pinned))
    attr.setUserString(fixedMaskKey, '')
  }
  remesher.apply(mesh, own)
  const { mask, points, faces } = remesher.plan, values = []
  mask.forEach((w, i) => { if (w > 0) values.push([i, w]) })
  if (values.length || attr.getUserString(maskKey))
    attr.setUserString(maskKey, values.length ? JSON.stringify({ topology: rawTopology(points.length, faces), values, perVertex: true }) : '')
}

// File3dm copies both the native geometry and its attributes, allocating a fresh UUID
// because the source already owns the supplied UUID in this document.
export function duplicateSculptTarget(model, id) {
  model.editable([id])
  return model.change(() => model.withObject(id, (geometry, attributes) => {
    if (!(geometry instanceof model.r.Mesh || geometry instanceof model.r.SubD) || !geometry.isValid)
      throw Error('Tria una malla o un SubD vàlid per duplicar.')
    const copy = model.checkId(model.objects.add(geometry, attributes))
    if (copy === id) throw Error('El nucli no ha creat un objecte independent.')
    return copy
  }))
}

// A fixed mesh mask is real vertex alpha in the 3DM. Keep the prior color channel
// so releasing a mask restores colors that were present before sculpting.
export function finishSculptMasks(model, ids, pinned) {
  const entries = new Map(model.entries().map(item => [item.id, item]))
  const changes = []
  for (const id of new Set(ids)) {
    const item = entries.get(id)
    if (!item || item.kind !== 'Mesh') continue
    if (!pinned && !model.withObject(id, (_, attr) => attr.getUserString(fixedMaskKey))) continue
    const data = new SculptStroke(model, id)
    model.withObject(id, (g, a, own) => {
      const table = own(g.vertexColors()), count = data.data.groups.length
      const saved = a.getUserString(fixedMaskKey), previous = saved && JSON.parse(saved)
      if (!pinned && !previous) return
      if (table.count && table.count !== count)
        throw Error('La malla conté una taula de colors incompleta.')
      if (previous && previous.topology !== data.data.topology)
        throw Error('La topologia de la màscara fixada ha canviat.')
      const alphas = Uint8Array.from(data.vertexMask(), maskAlpha)
      if (pinned && previous && table.count === count && alphas.every((value, i) => table.get(i).a === value)) return
      const backup = previous || { topology: data.data.topology, hadColors: Boolean(table.count), alpha: [] }
      if (!previous) for (let i = 0; i < table.count; i++) {
        const alpha = table.get(i).a
        if (alpha !== 255) backup.alpha.push([i, alpha])
      }
      const rgb = parseInt(item.color.slice(1), 16)
      changes.push({ id, backup, alphas, rgb })
    })
  }
  if (!changes.length) return false
  model.change(() => {
    for (const { id, backup, alphas, rgb } of changes) model.withObject(id, (geometry, attr, own) => {
      const colors = own(geometry.vertexColors())
      if (pinned) {
        if (!colors.count) for (let i = 0; i < alphas.length; i++) colors.add(rgb >> 16, (rgb >> 8) & 255, rgb & 255)
        alphas.forEach((a, i) => colors.set(i, { ...colors.get(i), a }))
        attr.setUserString(fixedMaskKey, JSON.stringify(backup))
      } else {
        releaseMaskColors(colors, backup)
        attr.setUserString(fixedMaskKey, '')
      }
    })
  })
  return true
}

export function storedMaskPoints(model, id) {
  if (!id || !model.withObject(id, (_, a) => Boolean(a.getUserString(maskKey)))) return []
  return new SculptStroke(model, id).maskedPoints()
}
