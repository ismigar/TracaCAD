import Delaunator from 'delaunator'
import { V } from './math.js'
import { owned } from './model.js'
import { interpolation } from './cad-curve-edit.js'
import { simplifyPolyline } from './gh2-curve-diagrams.js'

export const cloudSectionDefaults = Object.freeze({
  createspline: 'yes',
  createpolyline: 'yes',
  type: 'open',
  maximumpointdistancetoplane: 0.1,
  minimuminterpointdistance: 0.05,
  splinefittingtolerance: 0.01,
})

export const cloudContourDefaults = Object.freeze({...cloudSectionDefaults,contourdistance:1,mode:'boundingbox'})
export const isCloudSectionCommand = cmd => cmd==='PointCloudSection' || cmd==='PointCloudContour'

export function cloudSectionOption(cmd, token) {
  if (!isCloudSectionCommand(cmd)) return null
  const defaults = cmd==='PointCloudContour' ? cloudContourDefaults : cloudSectionDefaults
  const match = /^_?([a-z]+)=_?(.+)$/i.exec(token)
  if (!match) return null
  const [,rawKey,rawValue] = match, key = rawKey.toLowerCase(), value = rawValue.toLowerCase()
  if (!Object.hasOwn(defaults,key)) return null
  if (typeof defaults[key]==='number') {
    const n = Number(value)
    if (!Number.isFinite(n) || n<0 || (['splinefittingtolerance','contourdistance'].includes(key) && n===0))
      throw Error('Distància o tolerància de secció invàlida.')
    return {key,value:n}
  }
  if (!(key==='type' ? ['open','closed'] : key==='mode' ? ['boundingbox','range'] : ['yes','no']).includes(value))
    throw Error('Opció de secció de punts invàlida.')
  return {key,value}
}

function sampleAccumulator(distance) {
  const min = Math.max(distance,1e-10)
  const cells = new Map(), points = []
  function add(a,b) {
    if (!Number.isFinite(a+b)) return
    const i = Math.floor(a/min), j = Math.floor(b/min)
    for (let u=-1;u<=1;u++) for (let v=-1;v<=1;v++) {
      const other = cells.get((i+u)+','+(j+v))
      if (other?.some(([s,d])=>Math.hypot(s-a,d-b)<min)) return
    }
    const key = i+','+j, uv = [a,b]
    if (!cells.has(key)) cells.set(key,[])
    cells.get(key).push(uv)
    points.push(uv)
  }
  return {add,sorted:()=>points.sort((a,b)=>a[0]-b[0] || a[1]-b[1])}
}

function visitCloudSamples(m, ids, add) {
  for (const id of ids) m.withObject(id,g=>{
    if (g instanceof m.r.Point) {
      add(g.location)
      return
    }
    if (!(g instanceof m.r.PointCloud)) throw Error('Selecciona punts o núvols de punts.')
    if (!g.containsHiddenFlags) {
      for (const p of g.getPoints()) add(p)
      return
    }
    // The primary kernel exposes the hidden count but has no indexed flags.
    // Removing only the last item of a duplicate reveals each flag.
    const visible = [], copy = g.duplicate()
    try {
      let hidden = copy.hiddenPointCount
      for (let i=copy.count-1;i>=0;i--) {
        const point = copy.pointAt(i)
        copy.removeAt(i)
        const remaining = copy.hiddenPointCount
        if (remaining===hidden) visible.push(point)
        hidden = remaining
      }
    } finally { copy.delete() }
    for (let i=visible.length-1;i>=0;i--) add(visible[i])
  })
}

function samplePaths(points) {
  const n = points.length
  if (n<2) return []
  if (n===2) return [points]
  const triangulation = Delaunator.from(points)
  const {triangles,halfedges,hull} = triangulation
  const edges = [], local = new Float64Array(n).fill(Infinity)
  function add(a,b) {
    const [x,y] = points[a], [u,v] = points[b], d = Math.hypot(x-u,y-v)
    edges.push({a,b,d})
    local[a] = Math.min(d,local[a])
    local[b] = Math.min(d,local[b])
  }
  for (let i=0;i<triangles.length;i++) if (i>halfedges[i]) {
    const next = i%3===2 ? i-2 : i+1
    add(triangles[i],triangles[next])
  }
  // The collinear Delaunay hull is an ordered chain, with no triangle edges.
  if (!triangles.length) for (let i=1;i<hull.length;i++) add(hull[i-1],hull[i])
  edges.sort((a,b)=>a.d-b.d || a.a-b.a || a.b-b.b)
  const parent = Int32Array.from(points,(_,i)=>i), size = new Int32Array(n).fill(1)
  const graph = Array.from({length:n},()=>[])
  function root(i) {
    while (parent[i]!==i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (const {a,b,d} of edges) {
    // A long Delaunay bridge across a gap in either sampling neighbourhood
    // must not join two otherwise independent profiles.
    if (d>3*Math.min(local[a],local[b])) continue
    let x = root(a), y = root(b)
    if (x===y) continue
    if (size[x]<size[y]) [x,y] = [y,x]
    parent[y] = x
    size[x] += size[y]
    graph[a].push(b)
    graph[b].push(a)
  }
  const used = new Set(), paths = []
  for (let i=0;i<n;i++) if (graph[i].length!==2) for (const adjacent of graph[i]) {
    const path = [points[i]]
    let a = i, b = adjacent
    while (true) {
      const key = Math.min(a,b)*n+Math.max(a,b)
      if (used.has(key)) break
      used.add(key)
      path.push(points[b])
      if (graph[b].length!==2) break
      const next = graph[b][0]===a ? graph[b][1] : graph[b][0]
      a = b
      b = next
    }
    if (path.length>1) paths.push(path)
  }
  return paths
}

function closedSpline(r, points, t) {
  const n = points.length-1, steps = [], times = [0]
  for (let i=0;i<n;i++) {
    steps[i]=V.dist(points[i],points[i+1])
    times.push(times[i]+steps[i])
  }
  const slope = steps.map((step,i)=>V.mul(V.sub(points[i+1],points[i]),1/step))
  const tangents = slope.map((after,i)=>{
    const j = (i+n-1)%n
    return V.mul(V.add(V.mul(slope[j],steps[i]),V.mul(after,steps[j])),1/(steps[i]+steps[j]))
  })
  const curve = t(new r.NurbsCurve(3,false,4,3*n+1)), cv = t(curve.points()), knots = t(curve.knots())
  for (let i=0;i<=n;i++) for (let j=0;j<3;j++) knots.set(3*i+j,times[i])
  cv.set(0,[...points[0],1])
  for (let i=0;i<n;i++) {
    cv.set(3*i+1,[...V.add(points[i],V.mul(tangents[i],steps[i]/3)),1])
    cv.set(3*i+2,[...V.sub(points[i+1],V.mul(tangents[(i+1)%n],steps[i]/3)),1])
    cv.set(3*i+3,[...points[i+1],1])
  }
  if (!curve.isValid) throw Error('No s’ha pogut ajustar la corba tancada.')
  return curve
}

function fitOpen(r, points, t) {
  if (points.length===2) {
    const line = t(new r.PolylineCurve(points))
    line.domain = [0,V.dist(...points)]
    return line
  }
  if (points.length>3) return interpolation(r,points,{knots:'chord'},t)
  const [a,b,c] = points
  const first = V.dist(a,b), length = first+V.dist(b,c), u = first/length, v = 1-u
  const control = V.mul(V.sub(V.sub(b,V.mul(a,v*v)),V.mul(c,u*u)),1/(2*u*v))
  const curve = t(new r.NurbsCurve(3,false,3,3)), cv = t(curve.points()), knots = t(curve.knots())
  const controls = [a,control,c]
  controls.forEach((p,i)=>cv.set(i,[...p,1]))
  for (let i=0;i<4;i++) knots.set(i,i<2 ? 0 : length)
  return curve
}

function fitSection(r, points, closed, tolerance, t) {
  const fit = p => closed ? closedSpline(r,p,t) : fitOpen(r,p,t)
  const reduced = simplifyPolyline(points,tolerance)
  if (points.length<=3 || reduced.length===points.length || (closed && reduced.length<4)) return fit(points)
  const guide = fit(reduced)
  // Verify original samples on the fitted section, using the chord parameter
  // in each retained span. If simplification was excessive, retain the samples.
  let start=0, time=0
  for (let j=1;j<reduced.length;j++) {
    let end=start+1, length=V.dist(points[start],points[end])
    while (points[end]!==reduced[j]) { end++; length+=V.dist(points[end-1],points[end]) }
    const step=V.dist(points[start],points[end])
    let distance=0
    for (let i=start+1;i<end;i++) {
      distance+=V.dist(points[i-1],points[i])
      if (V.dist(guide.pointAt(time+step*distance/length),points[i])>tolerance) return fit(points)
    }
    time+=step
    start=end
  }
  return guide
}

function confirmOutput(options) {
  if (options.createspline==='no' && options.createpolyline==='no')
    throw Error('Activa la creació de polilínies o de corbes suaus.')
}

function addProfiles(m, samples, origin, x, y, options, t) {
  const closed = options.type==='closed'
  const points = samples.sorted()
  let paths = samplePaths(points)
  if (options.mode && !closed && points.length>=2 &&
      (paths.length!==1 || paths[0].length!==points.length)) {
    // Open contours span the sampled profiles on each cut, even across a gap.
    paths = [points]
  }
  return paths.filter(path=>!closed || path.length>=3).flatMap(path=>{
    const world=path.map(([u,v])=>V.add(origin,V.add(V.mul(x,u),V.mul(y,v))))
    if (closed) world.push(world[0])
    const results = []
    if (options.createpolyline==='yes') results.push(m.checkId(m.objects.addPolyline(world,t(m.attr('Polilínia de secció')))))
    if (options.createspline==='yes') {
      const c = fitSection(m.r,world,closed,options.splinefittingtolerance,t)
      results.push(m.checkId(m.objects.addCurve(c,t(m.attr('Corba de secció')))))
    }
    return results
  })
}

export function executeCloudSection(m, ids, [a,b], axes, parsed) {
  const options = {...cloudSectionDefaults,...parsed}
  confirmOutput(options)
  const y = V.unit(axes.n), travel = V.sub(b,a)
  const chord = V.sub(travel,V.mul(y,V.dot(travel,y)))
  if (Math.hypot(...chord)<1e-10) throw Error('Tria dos punts diferents al pla de construcció.')
  const x = V.unit(chord), n = V.cross(x,y)
  const samples = sampleAccumulator(options.minimuminterpointdistance)
  visitCloudSamples(m,ids,p=>{
    const q = V.sub(p,a)
    if (Math.abs(V.dot(q,n))<=options.maximumpointdistancetoplane+1e-10)
      samples.add(V.dot(q,x),V.dot(q,y))
  })
  const results = owned(t=>addProfiles(m,samples,a,x,y,options,t))
  if (!results.length) throw Error('No hi ha prou mostres a prop del pla de secció.')
  return results
}

export function executeCloudContour(m, ids, [a,b], axes, parsed) {
  const options = {...cloudContourDefaults,...parsed}
  confirmOutput(options)
  const chord = V.sub(b,a), length = Math.hypot(...chord)
  if (length<1e-10) throw Error('Tria dos punts diferents per indicar la direcció.')
  const n = V.mul(chord,1/length), side = V.cross(n,axes.n)
  let x = Math.hypot(...side)<1e-10 ? axes.x : V.unit(side)
  // Reversing the normal reverses the traversal of planes but preserves curve direction.
  if ((Math.abs(V.dot(x,axes.x))>1e-10 ? V.dot(x,axes.x) : V.dot(x,axes.y))<0) x = V.mul(x,-1)
  let y = V.cross(x,n)
  if (V.dot(y,axes.n)<0) y = V.mul(y,-1)
  const step = options.contourdistance, slab = options.maximumpointdistancetoplane+1e-10
  const range = options.mode==='range', slices = new Map()
  const limit = 10000
  visitCloudSamples(m,ids,p=>{
    const q = V.sub(p,a), depth = V.dot(q,n)
    const first = Math.max(range ? 0 : -Infinity,Math.ceil((depth-slab)/step))
    const last = Math.min(range ? Math.floor((length+1e-10)/step) : Infinity,Math.floor((depth+slab)/step))
    if (first>last) return
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last-first>=limit)
      throw Error('Hi ha massa plans de contorn. Augmenta la distància entre contorns.')
    const u = V.dot(q,x), v = V.dot(q,y)
    for (let i=first;i<=last;i++) {
      if (!slices.has(i)) {
        if (slices.size>=limit) throw Error('Hi ha massa plans de contorn. Augmenta la distància entre contorns.')
        slices.set(i,sampleAccumulator(options.minimuminterpointdistance))
      }
      slices.get(i).add(u,v)
    }
  })
  const results = []
  for (const [i,samples] of [...slices].sort(([i],[j])=>j-i)) {
    const origin = V.add(a,V.mul(n,i*step))
    results.push(...owned(t=>addProfiles(m,samples,origin,x,y,options,t)))
  }
  if (!results.length) throw Error('No hi ha prou mostres a prop dels plans de contorn.')
  return results
}
