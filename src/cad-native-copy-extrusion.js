import { V } from './math.js'

// Transform.Mirror defines R = I - 2nnᵀ and t = 2(P·n)n. The same
// native command envelope is also used for ordinary copy transforms.
export function planeReflection(matrix) {
  if (!Array.isArray(matrix) || matrix.length !== 16 || !matrix.every(Number.isFinite) ||
      matrix.slice(12).some((n,i)=>n !== (i===3 ? 1 : 0))) return null
  const indices=[0,5,10], diagonal=indices.map(i=>matrix[i])
  const axis=diagonal.indexOf(Math.min(...diagonal))
  const component=Math.sqrt(Math.max(0,(1-diagonal[axis])/2))
  if (component<0.5) return null
  const normal=[0,1,2].map(i=>i===axis ? component : -matrix[i*4+axis]/(2*component))
  const translation=[matrix[3],matrix[7],matrix[11]], projection=V.dot(translation,normal)
  if (Math.abs(V.dot(normal,normal)-1)>1e-10 ||
      [0,1,2].some(i=>[0,1,2].some(j=>Math.abs(matrix[i*4+j]-(Number(i===j)-2*normal[i]*normal[j]))>1e-10)) ||
      V.dist(translation,V.mul(normal,projection))>1e-10*Math.max(1,Math.hypot(...translation))) return null
  return {normal, origin:V.mul(normal,projection/2)}
}

export function validNativeSimpleArgs(r) {
  if (!Array.isArray(r.args)) return false
  if (r.cmd==='Mirror') return r.args.length===1 && Boolean(planeReflection(r.args[0]))
  const [height,cap,both]=r.args
  return r.cmd==='ExtrudeCrv' && (r.args.length===1 || r.args.length===3 &&
    typeof cap==='boolean' && typeof both==='boolean') &&
    Number.isFinite(height) && Math.abs(height)>1e-8 && Math.abs(height)<1e10
}

function isMirrorCurve(k,g) {
  return g instanceof k.LineCurve || g instanceof k.PolylineCurve || g instanceof k.NurbsCurve ||
    g instanceof k.ArcCurve
}

function near(a,b) { return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<1e-8 }
function samePoint(a,b) { return a.length===b.length && a.every((v,i)=>near(v,b[i])) }
function sameCurve(k,a,b,keep) {
  if (a instanceof k.LineCurve && b instanceof k.LineCurve)
    return samePoint(a.pointAtStart,b.pointAtStart) && samePoint(a.pointAtEnd,b.pointAtEnd)
  if (a instanceof k.PolylineCurve && b instanceof k.PolylineCurve && a.pointCount===b.pointCount) {
    for(let i=0;i<a.pointCount;i++) if (!samePoint(a.point(i),b.point(i))) return false
    return true
  }
  if (a instanceof k.ArcCurve && b instanceof k.ArcCurve)
    return sameCurve(k,keep(a.toNurbsCurve()),keep(b.toNurbsCurve()),keep)
  if (!(a instanceof k.NurbsCurve) || !(b instanceof k.NurbsCurve) ||
      a.isRational!==b.isRational || a.order!==b.order) return false
  const p=keep(a.points()), q=keep(b.points()), x=keep(a.knots()), y=keep(b.knots())
  if (p.count!==q.count || x.count!==y.count) return false
  for(let i=0;i<p.count;i++) if(!samePoint(p.get(i),q.get(i))) return false
  for(let i=0;i<x.count;i++) if(!near(x.get(i),y.get(i))) return false
  return true
}

function linearProfile(k,g,keep) {
  if (g instanceof k.PolylineCurve)
    return Array.from({length:g.pointCount},(_,i)=>g.point(i))
  if (!(g instanceof k.PolyCurve) || g.isNested || g.hasGap || !g.segmentCount) return null
  const points=[]
  for(let i=0;i<g.segmentCount;i++){
    const c=keep(g.segmentCurve(i))
    if (!(c instanceof k.LineCurve) && (!(c instanceof k.NurbsCurve) ||
        c.order!==2 || c.isRational || keep(c.points()).count!==2)) return null
    if (points.length && !samePoint(points.at(-1),c.pointAtStart)) return null
    if (!points.length) points.push(c.pointAtStart)
    points.push(c.pointAtEnd)
  }
  return points
}

function solidEdges(k,g,keep) {
  // For now only single-loop, six-planar-faced solids with a simple
  // twelve-segment boundary are checked. Do not equate arbitrary B-reps
  // from bounding boxes or tessellation.
  if (!(g instanceof k.Brep) || !g.isSolid || !g.isManifold) return null
  const faces=keep(g.faces()), edges=keep(g.edges()), vertices=keep(g.vertices())
  if (faces.count!==6 || edges.count!==12 || vertices.count!==8) return null
  for(let i=0;i<faces.count;i++) {
    const f=keep(faces.get(i))
    if (!f.isPlanar(1e-8) || keep(f.loops).count!==1) return null
  }
  for(let i=0;i<vertices.count;i++) if (keep(vertices.get(i)).edgeCount!==3) return null
  const segments=[]
  for(let i=0;i<edges.count;i++){
    const e=keep(edges.get(i))
    if (!e.isLinear(1e-8)) return null
    segments.push([e.pointAtStart,e.pointAtEnd])
  }
  return segments
}

function sameSolid(k,a,b,keep) {
  const x=solidEdges(k,a,keep), y=solidEdges(k,b,keep)
  if (!x || !y) return false
  for (const [u,v] of x) {
    const i=y.findIndex(([s,t])=>samePoint(u,s)&&samePoint(v,t)||samePoint(u,t)&&samePoint(v,s))
    if(i<0) return false
    y.splice(i,1)
  }
  return true
}

function curvedProfile(k,a,b,keep) {
  if (!(a instanceof k.NurbsCurve || a instanceof k.ArcCurve) ||
      !(b instanceof k.NurbsCurve || b instanceof k.ArcCurve)) return false
  return sameCurve(k,keep(a.toNurbsCurve()),keep(b.toNurbsCurve()),keep)
}

function periodicWallProfile(curve,keep) {
  // OpenNURBS endpoint insertion clamps the end knots in the
  // duplicate, preserving the original domain and rational geometry.
  // Keep the editable input periodic; Rhino only clamps the wall profile.
  const profile=keep(curve.duplicate()), knots=keep(profile.knots())
  const [start,end]=curve.domain, degree=curve.degree
  if (!Number.isFinite(start) || !Number.isFinite(end) || !(start<end) || degree<2 || !knots.insertKnot(start,degree) ||
      !knots.insertKnot(end,degree) || !knots.isClampedStart || !knots.isClampedEnd ||
      profile.isPeriodic || !profile.isClosed || !profile.isValid ||
      profile.domain[0]!==start || profile.domain[1]!==end) return null
  return profile
}

function shape(model,r,parent,keep) {
  const k=model.r
  if (!parent?.isValid) return null
  if (r.cmd==='Mirror') {
    const solid=parent instanceof k.Brep
    if (solid ? !solidEdges(k,parent,keep) : !isMirrorCurve(k,parent)) return null
    const {origin,normal}=planeReflection(r.args[0]), result=keep(parent.duplicate())
    if (!result.transform(keep(k.Transform.mirror(origin,normal)))) return null
    // Reflection reverses face orientation; keep the volume outward.
    if (solid) result.flip()
    return result
  }
  const [height,cap=false,both=false]=r.args
  const curved=parent instanceof k.ArcCurve && parent.isCompleteCircle ||
    parent instanceof k.NurbsCurve && parent.isClosed
  if (!(parent instanceof k.PolylineCurve || curved) || cap && !parent.isClosed) return null
  const box=keep(parent.getBoundingBox(true))
  if (Math.abs(box.max[2]-box.min[2])>1e-9) return null
  // Rhino archives the circular wall profile as an exact rational NURBS.
  const profile=parent instanceof k.ArcCurve ? keep(parent.toNurbsCurve()) :
    parent.isPeriodic && parent instanceof k.NurbsCurve ? periodicWallProfile(parent,keep) : parent
  if (!profile) return null
  const distance=both ? Math.abs(height) : height
  const result=keep(k.Extrusion.createWithPlane(profile,{
    origin:parent.pointAtStart, xAxis:[1,0,0], yAxis:[0,1,0], zAxis:[0,0,1]
  },both ? 2*distance : distance,cap))
  return result && (!both || result.translate([0,0,-distance])) ? result : null
}

export function nativeSimpleObjects(model,r) {
  if (!validNativeSimpleArgs(r)) return false
  return model.withObject(r.inputs[0],(parent,_,keep)=>{
    const expected=shape(model,r,parent,keep)
    if (!expected?.isValid) return false
    return model.withObject(r.output,(child,_,own)=>{
      if (!child.isValid) return false
      if (r.cmd==='Mirror') return parent instanceof model.r.Brep ? sameSolid(model.r,child,expected,own) :
        isMirrorCurve(model.r,child) && sameCurve(model.r,child,expected,own)
      if (!(child instanceof model.r.Extrusion) || child.capCount!==expected.capCount || child.isMiteredAtStart || child.isMiteredAtEnd || child.profileCount!==1 ||
          V.dist(child.pathStart,expected.pathStart)>1e-8 || V.dist(child.pathEnd,expected.pathEnd)>1e-8) return false
      const a=own(child.profile3d(0,0)),b=own(expected.profile3d(0,0))
      if (!(parent instanceof model.r.PolylineCurve)) return curvedProfile(model.r,a,b,own)
      const points=linearProfile(model.r,a,own), predicted=linearProfile(model.r,b,own)
      return Boolean(points && predicted && points.length===predicted.length &&
        points.every((v,i)=>samePoint(v,predicted[i])))
    })
  })
}

export function regenerateNativeSimple(model,r) {
  return model.withObject(r.inputs[0],(parent,_,keep)=>{
    const result=shape(model,r,parent,keep)
    if (!result?.isValid) throw Error('L’entrada modificada ja no admet el recàlcul natiu de Traça.')
    return model.withObject(r.output,(_,attrs)=>{
      model.objects.delete(r.output)
      const id=model.checkId(model.objects.add(result,attrs))
      if (id!==r.output) throw Error('No s’ha pogut conservar la identitat del resultat.')
      return id
    })
  })
}
