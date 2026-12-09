import { V } from './math.js'

// Sew matching naked boundaries geometrically. Interior trims keep their original
// p-curves and seams. Refuse ambiguous/non-orientable seams before changing any topology.
const xyz = ({X,Y,Z}) => [X,Y,Z]
const tuple = ([X,Y,Z]) => ({X,Y,Z})
function samples(c, divisions = 16) {
  const {T0:a,T1:b} = c.domain
  return Array.from({ length: divisions + 1 }, (_, i) => xyz(c.pointAt(a + (b-a)*i/divisions)))
}
function edgeRecord(e, owner, keep) {
  const first = keep(e.startVertex), last = keep(e.endVertex)
  return { owner, index:e.edgeIndex, e, a:first.vertexIndex, b:last.vertexIndex, curve:e, points:samples(e) }
}
function equallyPlaced(a,b,tol,reverse) {
  return a.points.every((p,i) => V.dist(p,b.points[reverse ? b.points.length-1-i : i]) <= tol)
}
// A periodic boundary may be one edge on a ruled surface and a chain on the
// neighbouring patch. Split only at original span knots with a complete,
// unambiguous matching chain. Keep both the precise 3-D edge and its UV trim.
function partitionClosedBoundaries(breps, original, tolerance, keep) {
  const exposed = original.flat().filter(record => record.e.trimCount === 1)
  if (exposed.length > 2500) throw Error('Massa vores obertes per a la unió interactiva.')
  const added = breps.map(() => [])
  const base = breps.map(b => keep(b.vertices).count)
  const pieces = original.map(row => row.map(record => {
    const e = record.e, n = e.spanCount
    if (!e.isClosed || e.trimCount !== 1 || n < 2 || n >= exposed.length) return [record]
    const other = exposed.filter(peer => peer.owner !== record.owner && !peer.e.isClosed)
    if (other.length < n) return [record]
    const trim = keep(keep(breps[record.owner].trims).get(e.trimIndices()[0]))
    if (!trim.isLinear(tolerance * 0.1)) return [record]
    const face = keep(trim.face), reversed = trim.isReversed(), used = new Set(), spans = []
    const edgeDomain = e.domain, uvDomain = trim.domain
    function trimParameter(u) {
      const ratio = (u - edgeDomain.T0) / (edgeDomain.T1 - edgeDomain.T0)
      return uvDomain.T0 + (uvDomain.T1 - uvDomain.T0) * (reversed ? 1 - ratio : ratio)
    }
    for (let i = 0; i < n; i++) {
      const { T0: lo, T1: hi } = e.spanDomain(i)
      const ulo = trimParameter(lo), uhi = trimParameter(hi)
      const points = []
      for (let j = 0; j <= 16; j++) {
        const u = lo + (hi - lo) * j / 16, p = xyz(e.pointAt(u))
        const uv = trim.pointAt(trimParameter(u))
        if (V.dist(p, xyz(face.pointAt(uv.X, uv.Y))) > tolerance * 0.25) return [record]
        points.push(p)
      }
      const matches = other.filter(peer =>
        equallyPlaced({points}, peer, tolerance, false) || equallyPlaced({points}, peer, tolerance, true)
      )
      if (matches.length !== 1 || used.has(matches[0]) || !matches[0].e.isLinear(tolerance * 0.1)) return [record]
      used.add(matches[0])
      spans.push({ lo, hi, ulo:Math.min(ulo,uhi), uhi:Math.max(ulo,uhi), points })
    }
    const trimmed = spans.map(({ lo, hi, ulo, uhi, points }) => ({
      ...record, curve:keep(e.trim(lo,hi)), uvTrim:keep(trim.trim(ulo,uhi)), points,
    }))
    if (trimmed.some(part => !part.curve?.isValid || !part.curve.isLinear(tolerance * 0.1) || !part.uvTrim?.isValid)) return [record]
    const vertices = added[record.owner], start = base[record.owner] + vertices.length
    for (let i = 0; i < n; i++) {
      trimmed[i].a = i === 0 ? record.a : start + i - 1
      trimmed[i].b = i === n - 1 ? record.b : start + i
      if (i !== n - 1) vertices.push(e.pointAt(spans[i].hi))
    }
    return trimmed
  }))
  return { pieces, added }
}
// A pair of circular boundaries can have different seam vertices. Split both
// edges and both UV trims at the other seam so their original vertices survive.
function alignCircularSeams(breps, pieces, added, tolerance, keep) {
  const records=pieces.flatMap(row=>row.filter(parts=>parts.length===1).map(parts=>parts[0]))
    .filter(r=>r.e.trimCount===1 && r.e.isClosed && r.e.isArc(tolerance*0.1))
  const near=(a,b)=>V.dist(a,b)<=tolerance*0.1
  function parameter(domain,pointAt,target) {
    const at=f=>domain.T0+(domain.T1-domain.T0)*f
    const dist=f=>V.dist(pointAt(at(f)),target)
    let best=0
    for(let i=1;i<=32;i++)if(dist(i/32)<dist(best/32))best=i
    let lo=Math.max(0,(best-1)/32),hi=Math.min(1,(best+1)/32)
    for(let i=0;i<52;i++){
      const x=(2*lo+hi)/3,y=(lo+2*hi)/3
      if(dist(x)<dist(y))hi=y;else lo=x
    }
    const f=(lo+hi)/2
    return f>1e-8 && f<1-1e-8 && dist(f)<=tolerance*0.1 ? at(f) : null
  }
  function split(rec,target) {
    const e=rec.e,trim=keep(keep(breps[rec.owner].trims).get(e.trimIndices()[0])),face=keep(trim.face)
    const u=parameter(e.domain,t=>xyz(e.pointAt(t)),target)
    const v=parameter(trim.domain,t=>{const uv=trim.pointAt(t);return xyz(face.pointAt(uv.X,uv.Y))},target)
    if(u===null || v===null)return null
    const boundaries=[e.domain.T0,u,e.domain.T1],uv=[trim.domain.T0,v,trim.domain.T1]
    const vertex=keep(breps[rec.owner].vertices).count+added[rec.owner].length
    const parts=[0,1].map(i=>{
      const j=trim.isReversed()?1-i:i
      const curve=keep(e.trim(boundaries[i],boundaries[i+1])), uvTrim=keep(trim.trim(uv[j],uv[j+1]))
      if(!curve?.isValid || !uvTrim?.isValid)return null
      return {...rec,curve,uvTrim,points:samples(curve),a:i===0?rec.a:vertex,b:i===0?vertex:rec.b}
    })
    return parts.every(Boolean)?{parts,vertex:e.pointAt(u)}:null
  }
  const circles=records.map(rec=>{const [ok,c]=rec.e.tryGetCircle(tolerance*0.1);return ok?c:null})
  const sameCircle=(a,b)=>a && b && near(xyz(a.Plane.Origin),xyz(b.Plane.Origin))
    && Math.abs(a.Radius-b.Radius)<=tolerance*0.1
    && Math.abs(V.dot(xyz(a.Plane.ZAxis),xyz(b.Plane.ZAxis)))>=1-1e-9
  for(let i=0;i<records.length;i++)for(let j=i+1;j<records.length;j++) {
    const a=records[i],b=records[j],ca=circles[i],cb=circles[j]
    if(a.owner===b.owner || !ca || !cb || near(a.points[0],b.points[0]))continue
    if(!sameCircle(ca,cb))continue
    if(circles.some((c,index)=>index!==i && index!==j && sameCircle(ca,c)))
      throw Error('Més de dues cares coincideixen en una vora circular de la unió.')
    if(pieces[a.owner][a.index].length!==1 || pieces[b.owner][b.index].length!==1)continue
    const first=split(a,b.points[0]),second=split(b,a.points[0])
    if(!first || !second)continue
    if(!first.parts.every(x=>second.parts.some(y=>equallyPlaced(x,y,tolerance,false)||equallyPlaced(x,y,tolerance,true))))continue
    for(const [rec,cut] of [[a,first],[b,second]]) {
      added[rec.owner].push(cut.vertex)
      pieces[rec.owner][rec.index]=cut.parts
    }
  }
}
function valid(b) {
  if (!b?.isValid) throw Error('Topologia B-rep invàlida. ' + (b?.isValidWithLog()?.[1] || ''))
  return b
}
function faceIndices(face) {
  const result=[]
  for(let i=0;i<face.count;i++) result.push(i)
  return result
}
export function sewGoldBreps(k, breps, tolerance, keep) {
  if (!breps.length) return []
  const sets=breps.map((_,i)=>i)
  const root=i=>{ while(sets[i]!==i) i=sets[i]; return i }
  const original=breps.map((b,owner)=>{
    const list=keep(b.edges)
    return faceIndices(list).map(i=>edgeRecord(keep(list.get(i)),owner,keep))
  })
  const {pieces,added} = partitionClosedBoundaries(breps,original,tolerance,keep)
  alignCircularSeams(breps,pieces,added,tolerance,keep)
  const edges=pieces.map(row=>row.flat())
  const open=edges.flat().filter(rec=>rec.e.trimCount===1), neighbours=breps.map(()=>[])
  if(open.length>2500) throw Error('Massa vores obertes per a la unió interactiva.')
  for(let i=0;i<open.length;i++) {
    const a=open[i]
    for(let j=i+1;j<open.length;j++) {
      const b=open[j]
      if(a.owner===b.owner)continue
      const reverse=equallyPlaced(a,b,tolerance,true)
      if(!reverse&&!equallyPlaced(a,b,tolerance,false))continue
      if(a.match||b.match) throw Error('Més de dues cares coincideixen en una vora de la unió.')
      a.match=b; b.match=a; a.reverse=b.reverse=reverse
      const orientation=rec=>{
        const trims=keep(breps[rec.owner].trims), trim=keep(trims.get(rec.e.trimIndices()[0]))
        return trim.isReversed() !== keep(trim.face).orientationIsReversed
      }
      const flip=orientation(a) === (orientation(b) !== reverse)
      neighbours[a.owner].push([b.owner,flip]); neighbours[b.owner].push([a.owner,flip])
      sets[root(b.owner)]=root(a.owner)
    }
  }
  const output=[]
  for(const parent of new Set(sets.map((_,i)=>root(i)))) {
    const group=sets.map((_,i)=>i).filter(i=>root(i)===parent)
    if(group.length===1){output.push(breps[group[0]]);continue}
    const flip=new Map([[parent,false]]), pending=[parent]
    while(pending.length) {
      const from=pending.pop()
      for(const [next,opposite] of neighbours[from]) {
        const value=flip.get(from)!==opposite
        if(!flip.has(next)){flip.set(next,value);pending.push(next)}
        else if(flip.get(next)!==value)throw Error('Les cares no admeten una orientació coherent.')
      }
    }
    const out=keep(new k.Brep()), vs=keep(out.vertices), es=keep(out.edges), fs=keep(out.faces), ls=keep(out.loops), ts=keep(out.trims)
    const vertices=new Map(), parents=new Map(), mapped=new Map()
    const vk=(owner,i)=>owner+'/'+i
    const rep=v=>{while(parents.has(v))v=parents.get(v);return v}
    const merge=(a,b)=>{a=rep(a);b=rep(b);if(a!==b)parents.set(b,a)}
    for(const i of group)for(const a of edges[i])if(a.match){
      const b=a.match;merge(vk(i,a.a),vk(b.owner,a.reverse?b.b:b.a));merge(vk(i,a.b),vk(b.owner,a.reverse?b.a:b.b))
    }
    for(const i of group) {
      const list=keep(breps[i].vertices)
      for(let j=0;j<list.count+added[i].length;j++){
        const key=rep(vk(i,j))
        if(!vertices.has(key))vertices.set(key,keep(vs.add(j<list.count ? keep(list.get(j)).location : added[i][j-list.count],tolerance)).vertexIndex)
      }
    }
    for(const i of group)for(const a of edges[i]){
      if(mapped.has(a))continue
      const c=keep(a.curve.toNurbsCurve()), ci=out.addEdgeCurve(c)
      const e=keep(es.add(vertices.get(rep(vk(i,a.a))),vertices.get(rep(vk(i,a.b))),ci,tolerance))
      mapped.set(a,[e.edgeIndex,false])
      if(a.match)mapped.set(a.match,[e.edgeIndex,a.reverse])
    }
    for(const i of group) {
      const faces=keep(breps[i].faces)
      for(let j=0;j<faces.count;j++) {
        const old=keep(faces.get(j)), surf=keep(old.duplicateSurface())
        const fresh=keep(fs.add(out.addSurface(surf)))
        fresh.orientationIsReversed=old.orientationIsReversed!==flip.get(i)
        const loops=keep(old.loops)
        for(let l=0;l<loops.count;l++) {
          const loop=keep(loops.get(l)), next=keep(ls.add(loop.loopType,fresh)), trims=keep(loop.trims)
          for(let ti=0;ti<trims.count;ti++) {
            const t=keep(trims.get(ti)), e=keep(t.edge)
            if(e){
              const row=pieces[i][e.edgeIndex], order=t.isReversed() ? [...row].reverse() : row
              for(const part of order) {
                const [ei,rev]=mapped.get(part), c2=keep((part.uvTrim || t).toNurbsCurve())
                const nt=keep(ts.add(keep(es.get(ei)),t.isReversed()!==rev,next,out.addTrimCurve(c2)))
                nt.isoStatus=t.isoStatus;nt.setTolerances(tolerance,tolerance)
              }
            }else{
              const v=keep(t.startVertex), ci=out.addTrimCurve(keep(t.toNurbsCurve()))
              const nt=keep(ts.addSingularTrim(keep(vs.get(vertices.get(rep(vk(i,v.vertexIndex))))),next,t.isoStatus,ci))
              nt.isoStatus=t.isoStatus;nt.setTolerances(tolerance,tolerance)
            }
          }
        }
      }
    }
    out.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
    valid(out)
    if(out.isSolid && out.solidOrientation.value===-1)out.flip()
    output.push(out)
  }
  return output
}

function capLoops(b,tol,keep) {
  const es=keep(b.edges), ts=keep(b.trims), starts=new Map(), unused=new Set()
  for(let i=0;i<es.count;i++){
    const e=keep(es.get(i))
    if(e.trimCount!==1)continue
    const t=keep(ts.get(e.trimIndices()[0])), face=keep(t.face)
    const rev=t.isReversed()===face.orientationIsReversed
    const a=keep(e.startVertex).vertexIndex, z=keep(e.endVertex).vertexIndex
    const part={e,rev,start:rev?z:a,end:rev?a:z}
    const list=starts.get(part.start)||[];list.push(part);starts.set(part.start,list);unused.add(part)
  }
  const loops=[]
  while(unused.size) {
    const first=unused.values().next().value, parts=[], points=[]
    let edge=first
    do {
      if(!unused.delete(edge))break
      parts.push(edge)
      const pts=samples(edge.e);if(edge.rev)pts.reverse()
      points.push(...pts.slice(0,-1))
      const choices=starts.get(edge.end)||[]
      if(choices.length!==1 || (choices[0]!==first && !unused.has(choices[0])))throw Error('El contorn obert es ramifica.')
      edge=choices[0]
    }while(edge!==first)
    const origin=points[0]
    let area=[0,0,0]
    for(let i=0;i<points.length;i++)area=V.add(area,V.cross(V.sub(points[i],origin),V.sub(points[(i+1)%points.length],origin)))
    if(Math.hypot(...area)<=tol*tol)continue
    const normal=V.unit(area)
    if(points.some(p=>Math.abs(V.dot(normal,V.sub(p,origin)))>tol))continue
    loops.push({parts,points,origin,normal,area:Math.hypot(...area)/2})
  }
  return loops
}
function contains(poly,point) {
  let inside=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [x,y]=poly[i],[u,v]=poly[j]
    if((y>point[1])!==(v>point[1]) && point[0] < (u-x)*(point[1]-y)/(v-y)+x)inside=!inside
  }
  return inside
}
export function capGoldBrep(k,b,tol,keep) {
  if(b.isSolid)return b
  const out=keep(b.duplicateBrep()), loops=capLoops(out,tol,keep).sort((a,b)=>b.area-a.area)
  if(!loops.length)return out
  const faces=keep(out.faces), loopList=keep(out.loops), trims=keep(out.trims)
  for(const outer of loops) {
    if(outer.used)continue
    const pl=k.Plane.create(tuple(outer.origin),tuple(outer.normal)), xf=keep(k.Transform.planeToPlane(pl,k.Plane.worldXY))
    const xy=p=>[V.dot(V.sub(p,outer.origin),xyz(pl.XAxis)),V.dot(V.sub(p,outer.origin),xyz(pl.YAxis))]
    const polygon=outer.points.map(xy)
    const planeGroup=loops.filter(l=>l!==outer&&!l.used && Math.abs(V.dot(l.normal,outer.normal))>1-1e-8 && l.points.every(p=>Math.abs(V.dot(outer.normal,V.sub(p,outer.origin)))<=tol) && contains(polygon,xy(l.origin)))
    const inner=planeGroup.filter(l=>V.dot(l.normal,outer.normal)<0 && !planeGroup.some(o=>o!==l&&o.area>l.area&&contains(o.points.map(xy),xy(l.origin))))
    const min=[Infinity,Infinity],max=[-Infinity,-Infinity]
    for(const pt of polygon)for(let j=0;j<2;j++){min[j]=Math.min(min[j],pt[j]);max[j]=Math.max(max[j],pt[j])}
    const surface=keep(new k.PlaneSurface(pl,{T0:min[0]-tol,T1:max[0]+tol},{T0:min[1]-tol,T1:max[1]+tol}))
    const face=keep(faces.add(out.addSurface(surface)))
    for(const boundary of [outer,...inner]){
      const loop=keep(loopList.add(boundary===outer?k.BrepLoopType.Outer:k.BrepLoopType.Inner,face))
      for(const {e,rev} of boundary.parts){
        const c=keep(e.toNurbsCurve())
        if(rev)c.reverse()
        if(!c.transform(xf)||!c.changeDimension(2))throw Error('No es pot projectar una vora al pla de la tapa.')
        const trim=keep(trims.add(e,rev,loop,out.addTrimCurve(c)));trim.setTolerances(tol,tol)
      }
      boundary.used=true
    }
  }
  out.setTolerancesBoxesAndFlags(false,false,false,false,true,true,true,true)
  valid(out)
  if(out.isSolid&&out.solidOrientation.value===-1)out.flip()
  return out
}
