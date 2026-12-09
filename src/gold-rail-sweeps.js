import { V } from './math.js'
import { fitGoldSurface } from './gold-sporph-surface.js'
import { curveBreakpoints, closestCurveLocation, curveLengthMap } from './graph-curves.js'

const lerp = (a,b,t) => a + (b-a)*t
const pointAt = (c,t) => c.pointAt(lerp(...c.domain,t))
const unit = d => {
  const n = Math.hypot(...d)
  if (n < 1e-12) throw Error('Les dues guies no determinen un marc transversal.')
  return V.mul(d,1/n)
}
const squared = v => V.dot(v,v)
const normalizedKnots = c => curveBreakpoints(c).map(t=>(t-c.domain[0])/(c.domain[1]-c.domain[0]))

// One section can cross a bowed rail twice. Keep all local candidates until
// the section order and the other rail determine the corresponding station.
function nearestParameters(curve, residual, desired, tolerance) {
  const value = t => residual(pointAt(curve,t))
  const ns = new Set(normalizedKnots(curve))
  for (let i=0;i<=120;i++) ns.add(i/120)
  const sample = [...ns].sort((a,b)=>a-b), costs=sample.map(value)
  const result = []
  for (let i=0;i<sample.length;i++) {
    if (i && costs[i]>costs[i-1] || i+1<sample.length && costs[i]>costs[i+1]) continue
    let lo=sample[Math.max(0,i-1)], hi=sample[Math.min(i+1,sample.length-1)]
    for(let j=0;j<42;j++) {
      const a=lerp(lo,hi,1/3),b=lerp(lo,hi,2/3)
      if(value(a)<value(b))hi=b
      else lo=a
    }
    const t=(lo+hi)/2, near=costs[i]<value(t)?sample[i]:t
    if(value(near)<tolerance*tolerance&&(result.every(v=>Math.abs(v-near)>1e-7))) result.push(near)
  }
  result.sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired))
  return result
}
function stretch(stations, index, u) {
  const at=stations.findIndex((s,i)=>i && u<=s[0]+1e-12)
  const i=at<0 ? stations.length-1:at, a=stations[i-1], b=stations[i]
  return lerp(a[index],b[index],(u-a[0])/(b[0]-a[0]))
}
function railKnots(rails, stations) {
  const result=[...normalizedKnots(rails[0]),...stations.map(s=>s[0])]
  const reverse=stations.map(s=>[s[1],s[0]])
  for(const v of normalizedKnots(rails[1])) if(v>=reverse[0][0] && v<=reverse.at(-1)[0])result.push(stretch(reverse,1,v))
  return result.sort((a,b)=>a-b).filter((x,i,ls)=>!i || x-ls[i-1]>1e-9)
}
function weightedSurface(r, profile, cuts, rowAt, tolerance, keep, railFirst=false) {
  const segments=[]
  function piece(a,b,depth) {
    if(segments.length>4096) throw Error('L’escombratge supera la resolució de les seccions.')
    const h=b-a, eps=1e-5, A=rowAt(a), B=rowAt(b), L=rowAt(a+h*eps), R=rowAt(b-h*eps)
    const C=A.map((p,i)=>V.add(p,V.mul(V.sub(L[i],p),1/(3*eps))))
    const D=B.map((p,i)=>V.sub(p,V.mul(V.sub(p,R[i]),1/(3*eps))))
    for(const f of [.17,.37,.5,.67,.83]) {
      const q=rowAt(lerp(a,b,f)), k=1-f
      if(q.every((p,i)=>{
        const approx=[0,1,2].map(j=>k**3*A[i][j]+3*k*k*f*C[i][j]+3*k*f*f*D[i][j]+f**3*B[i][j])
        return V.dist(approx,p)<=tolerance*.3
      }))continue
      if(depth>=16)throw Error('Les seccions canvien de direcció massa ràpidament per a la tolerància.')
      piece(a,(a+b)/2,depth+1);piece((a+b)/2,b,depth+1);return
    }
    segments.push({a,b,A,C,D,B})
  }
  for(let i=1;i<cuts.length;i++) piece(cuts[i-1],cuts[i],0)
  const count=profile.weights.length, s=keep(r.NurbsSurface.create(3,profile.rational,profile.degree+1,4,count,3*segments.length+1))
  const ku=keep(s.knotsU()),kv=keep(s.knotsV()),net=keep(s.points())
  profile.knots.forEach((k,i)=>ku.set(i,k))
  for(const [j,seg] of segments.entries()) {
    const columns=[seg.A,seg.C,seg.D,seg.B]
    for(let col=0;col<4;col++)for(let i=0;i<count;i++){
      const w=profile.weights[i],p=columns[col][i]
      net.set(i,3*j+col,[p[0]*w,p[1]*w,p[2]*w,w])
    }
    for(let i=0;i<3;i++){kv.set(3*j+i,seg.a);if(j===segments.length-1)kv.set(3*j+3+i,seg.b)}
  }
  if(!s.isValid)throw Error('La xarxa resultant de l’escombratge no és vàlida.')
  const body=keep(r.Brep.createFromSurface(railFirst?railFirstSurface(r,s,keep):s))
  if(!body?.isValid)throw Error('La superfície escombrada no té una frontera vàlida.')
  return body
}

// Retain the complete straight section, including its extensions beyond the
// rails. Between stations the two longitudinal profile parameters vary linearly.
export function sweepCrossingLines(r,rails,sections,tol,keep) {
  if(sections.length<2 || sections.some(c=>!c.isLinear(tol*.05)))return null
  const stations=[]
  for(let i=0;i<sections.length;i++){
    const c=sections[i], start=c.pointAtStart, dir=unit(V.sub(c.pointAtEnd,start))
    const length=V.dist(start,c.pointAtEnd),residual=p=>squared(V.cross(V.sub(p,start),dir))
    const guess=i/(sections.length-1),last=stations.at(-1)
    const pair=rails.map((rail,j)=>nearestParameters(rail,residual,guess,tol*.5).find(u=>!last || u>last[j]+1e-8))
    if(pair.some(v=>v===undefined))return null
    const [a,b]=pair.map((u,j)=>V.dot(V.sub(pointAt(rails[j],u),start),dir)/length)
    if(a<-.001 || a>1.001 || b<-.001 || b>1.001 || Math.abs(a-b)<1e-7)return null
    stations.push([...pair,a,b])
  }
  // The end sections can intersect one rail just before its endpoint. The
  // intersection, rather than that unused tail, determines its matching station.
  if(stations[0][0]>1e-6 || stations.at(-1)[0]<1-1e-6)return null
  stations[0][0]=0
  stations.at(-1)[0]=1
  const evaluate=u=>{
    const a=pointAt(rails[0],u), b=pointAt(rails[1],stretch(stations,1,u))
    const t=stretch(stations,2,u), z=stretch(stations,3,u), d=V.mul(V.sub(b,a),1/(z-t))
    return [V.add(a,V.mul(d,-t)),V.add(a,V.mul(d,1-t))]
  }
  return weightedSurface(r,{degree:1,rational:false,weights:[1,1],knots:[0,1]},railKnots(rails,stations),evaluate,tol,keep)
}

// A closed profile has no distinguished endpoint. Its plane locates the
// station on each rail; the original rational section is transported intact.
export function sweepClosedSection(r,rails,profile,height,tol,keep) {
  if(!profile.isClosed || rails.some(c=>c.isClosed))return null
  const p=pointAt(profile,0), x=V.sub(pointAt(profile,.31),p), y=V.sub(pointAt(profile,.67),p)
  const n=unit(V.cross(x,y)), residual=q=>V.dot(V.sub(q,p),n)**2
  if(Array.from({length:33},(_,i)=>residual(pointAt(profile,i/32))).some(d=>d>tol*tol*.01))return null
  const contacts=rails.map(c=>nearestParameters(c,residual,.5,tol*.2)[0])
  if(contacts.some(v=>v===undefined))return null
  let [u,v]=contacts
  if((u<1e-7)!==(v<1e-7) || (u>1-1e-7)!==(v>1-1e-7))return null
  const stations=[[0,0],...(u>1e-7&&u<1-1e-7?[[u,v]]:[]),[1,1]]
  function frame(a,b) {
    const o=pointAt(rails[0],a), end=pointAt(rails[1],b),delta=V.sub(end,o),length=Math.hypot(...delta),x=unit(delta)
    const tangents=[a,b].map((f,i)=>rails[i].tangentAt(lerp(...rails[i].domain,f)))
    const z=unit(V.cross(x,V.add(...tangents))), y=V.cross(z,x)
    return {o,length,x,y,z}
  }
  const base=frame(u,v), crv=keep(profile.toNurbsCurve()), controls=keep(crv.points()), knots=keep(crv.knots()).toList()
  const weights=[],coords=[]
  for(let j=0;j<controls.count;j++){
    const h=controls.get(j),w=h[3];if(!(w>0))return null
    const v=V.sub(h.slice(0,3).map(x=>x/w),base.o)
    weights.push(w);coords.push([V.dot(v,base.x),V.dot(v,base.y),V.dot(v,base.z)])
  }
  // The two rails of a taper correspond by relative arc length. At their
  // common end every profile control has the same limiting position.
  const tip= !height && u<1e-7 && v<1e-7 && V.dist(pointAt(rails[0],1),pointAt(rails[1],1))<tol*1e-7 ? 1 :
    !height && u>1-1e-7 && v>1-1e-7 && V.dist(pointAt(rails[0],0),pointAt(rails[1],0))<tol*1e-7 ? 0 : null
  const maps=tip===null ? null : rails.map(curveLengthMap)
  const cuts=maps ? [...new Set(rails.flatMap((rail,i)=>curveBreakpoints(rail).map(t=>maps[i].lengthAt(t)/maps[i].total)))].sort((a,b)=>a-b) : railKnots(rails,stations)
  const normalized=(index,fraction)=>{
    const domain=rails[index].domain
    return (maps[index].parameter(fraction*maps[index].total)-domain[0])/(domain[1]-domain[0])
  }
  const evaluate=t=>{
    if(tip!==null && t===tip)return coords.map(()=>pointAt(rails[0],tip))
    const b=maps?frame(normalized(0,t),normalized(1,t)):frame(t,stretch(stations,1,t))
    const scale=b.length/base.length,vertical=height?1:scale
    return coords.map(([x,y,z])=>V.add(b.o,V.add(V.mul(b.x,x*scale),V.add(V.mul(b.y,y*vertical),V.mul(b.z,z*vertical)))))
  }
  return weightedSurface(r,{degree:crv.degree,rational:crv.isRational,weights,knots},cuts,evaluate,maps?tol*.1:tol,keep,true)
}

// A section of a two-rail sweep is allowed to lie above or across both rails.
// Locate its matching stations, then interpolate the transverse coordinates of
// its ends. This preserves every given section, including overhang and height.
export function sweepGuidedLines(r,rails,sections,height,tol,keep) {
  if(!sections.length || sections.some(c=>!c.isLinear(tol*.01)) || rails.some(c=>c.isClosed))return null
  const stations=[]
  function nearest(c,residual,guess,prev) {
    let sample=[...normalizedKnots(c),...Array.from({length:193},(_,i)=>i/192)]
    sample=[...new Set(sample)].filter(t=>t>=prev-1e-9).sort((a,b)=>a-b)
    const cost=t=>residual(pointAt(c,t)), vals=sample.map(cost), candidates=[]
    for(let i=0;i<sample.length;i++) {
      if((i&&vals[i]>vals[i-1])||(i+1<sample.length&&vals[i]>vals[i+1]))continue
      let a=sample[Math.max(i-1,0)],b=sample[Math.min(i+1,sample.length-1)]
      for(let j=0;j<40;j++){const x=(a*2+b)/3,y=(a+b*2)/3;if(cost(x)<cost(y))b=y;else a=x}
      const t=cost(sample[i])<=cost((a+b)/2)?sample[i]:(a+b)/2
      candidates.push({t,score:cost(t)})
    }
    candidates.sort((a,b)=>Math.abs(a.score-b.score)>tol*tol*1e-3?a.score-b.score:Math.abs(a.t-guess)-Math.abs(b.t-guess))
    return candidates[0]?.t
  }
  function frame(a,b) {
    const origin=pointAt(rails[0],a), span=V.sub(pointAt(rails[1],b),origin), length=Math.hypot(...span)
    if(length<=1e-9)return null
    const x=V.mul(span,1/length), tangent=(c,t)=>c.tangentAt(lerp(...c.domain,t))
    const cross=V.cross(x,V.add(tangent(rails[0],a),tangent(rails[1],b)))
    if(Math.hypot(...cross)<1e-8)return null
    const z=unit(cross);return {origin,length,x,y:V.cross(z,x),z}
  }
  for(const [i,c] of sections.entries()){
    const start=c.pointAtStart,end=c.pointAtEnd, direction=unit(V.sub(end,start)), lineCost=p=>squared(V.cross(V.sub(p,start),direction))
    const guess=sections.length===1?.5:i/(sections.length-1)
    const [u,v]=rails.map((c,j)=>nearest(c,lineCost,guess,stations.at(-1)?.[j]||0))
    if(u==null||v==null||stations.length&&(u-stations.at(-1)[0]<1e-7||v-stations.at(-1)[1]<1e-7))return null
    const base=frame(u,v);if(!base||Math.abs(V.dot(base.x,direction))<.25)return null
    const ends=V.dot(base.x,direction)>0?[start,end]:[end,start]
    const coords=ends.flatMap(p=>{const q=V.sub(p,base.origin);return [V.dot(q,base.x)/base.length,V.dot(q,base.y)/(height?1:base.length),V.dot(q,base.z)/(height?1:base.length)]})
    stations.push([u,v,...coords])
  }
  const first=stations[0],last=stations.at(-1)
  if(first[0]>1e-8&&first[1]>1e-8)stations.unshift([0,0,...first.slice(2)])
  if(last[0]<1-1e-8&&last[1]<1-1e-8)stations.push([1,1,...last.slice(2)])
  if(stations.length<2)return null
  const left=stations[0][0],right=stations.at(-1)[0]
  const evaluate=u=>{
    const b=frame(u,stretch(stations,1,u))
    if(!b)throw Error('Les rails del recorregut tenen una secció singular.')
    return [2,5].map(j=>V.add(b.origin,V.add(V.mul(b.x,stretch(stations,j,u)*b.length),
      V.add(V.mul(b.y,stretch(stations,j+1,u)*(height?1:b.length)),V.mul(b.z,stretch(stations,j+2,u)*(height?1:b.length))))))
  }
  const cuts=railKnots(rails,stations).filter(x=>x>=left && x<=right)
  return weightedSurface(r,{degree:1,rational:false,weights:[1,1],knots:[0,1]},cuts,evaluate,tol,keep)
}

export function sweepGuidedProfiles(r,rails,sections,height,tol,keep) {
  if(sections.length<2 || sections.some(c=>c.isLinear(tol*.01)))return null
  const periodic=rails.every(c=>c.isClosed)
  if(!periodic && rails.some(c=>c.isClosed))return null
  // In a common rail plane, the perpendicular direction is shared by every
  // station. Keeping it fixed also preserves the frame at polyline knots.
  const stations=[],origin=rails[0].pointAtStart
  const all=rails.flatMap(c=>Array.from({length:13},(_,i)=>V.sub(pointAt(c,i/12),origin)))
  const axis=all.reduce((long,p)=>squared(p)>squared(long)?p:long), cross=all.map(d=>V.cross(d,axis)).reduce((a,b)=>squared(a)>squared(b)?a:b)
  if(squared(cross)<1e-17)return null
  const z=unit(cross)
  if(all.some(d=>Math.abs(V.dot(d,z))>tol*.1))return null
  function frame(u,v) {
    const o=pointAt(rails[0],u),delta=V.sub(pointAt(rails[1],v),o),length=Math.hypot(...delta)
    if(length<tol*1e-6)throw Error('La secció del recorregut col·lapsa en una punta.')
    const x=V.mul(delta,1/length),y=unit(V.cross(z,x))
    return {o,x,y,z,length}
  }
  const near=(c,q)=>{const [,t,d]=closestCurveLocation(c,q);return [(t-c.domain[0])/(c.domain[1]-c.domain[0]),d]}
  for(const c of sections){
    let pair
    if(c.isClosed) {
      const o=pointAt(c,0),a=V.sub(pointAt(c,.27),o),b=V.sub(pointAt(c,.61),o)
      const normal=unit(V.cross(a,b)),res=q=>V.dot(V.sub(q,o),normal)**2
      if(Array.from({length:15},(_,i)=>res(pointAt(c,i/14))).some(ds=>ds>tol*tol*.01))return null
      pair=rails.map(rail=>nearestParameters(rail,res,.5,tol*.15).sort((a,b)=>V.dist(pointAt(rail,a),o)-V.dist(pointAt(rail,b),o))[0])
      if(pair.some(t=>t===undefined))return null
    } else {
      const direct=[near(rails[0],c.pointAtStart),near(rails[1],c.pointAtEnd)],reverse=[near(rails[0],c.pointAtEnd),near(rails[1],c.pointAtStart)]
      const rev=reverse[0][1]+reverse[1][1]<direct[0][1]+direct[1][1], choice=rev?reverse:direct
      if(rev)c.reverse()
      pair=choice.map(e=>e[0])
      if(periodic){
        // Pick the station cut by the section's plane. The end of an open
        // section may intentionally stop inside or extend beyond a rail.
        const a=c.pointAtStart,span=V.sub(c.pointAtEnd,a),off=V.sub(pointAt(c,.37),a),n=V.cross(span,off)
        if(squared(n)>1e-14){
          const normal=unit(n),res=q=>V.dot(V.sub(q,a),normal)**2
          const nearStation=(t,g)=>Math.min(Math.abs(t-g),1-Math.abs(t-g))
          if(Array.from({length:11},(_,i)=>res(pointAt(c,i/10))).every(ds=>ds<tol*tol*.01))
            pair=pair.map((v,j)=>nearestParameters(rails[j],res,v,tol*.1).sort((a,b)=>nearStation(a,v)-nearStation(b,v))[0]??v)
        }
        pair=pair.map(t=>t>1-1e-7?0:t)
      }
    }
    stations.push({u:pair[0],v:pair[1],curve:c,base:frame(...pair)})
  }
  stations.sort((a,b)=>a.u-b.u)
  if(stations.slice(1).some((b,i)=>b.u-stations[i].u<1e-8||b.v-stations[i].v<1e-8))return null
  const first=stations[0],last=stations.at(-1)
  if(periodic && (first.u>1e-5||first.v>1e-5))return null
  // Open rails with multiple sections end at the outermost section on each rail.
  if(periodic && first.u>1e-7)stations.unshift({...first,u:0,v:0})
  if(periodic && last.u<1-1e-7)stations.push({...first,u:1,v:1})
  const coords=(station,t)=>{
    const v=V.sub(pointAt(station.curve,t),station.base.o),f=station.base
    return [V.dot(v,f.x)/f.length,V.dot(v,f.y)/(height?1:f.length),V.dot(v,f.z)/(height?1:f.length)]
  }
  const row=(t,u)=>{
    const index=stations.findIndex((s,i)=>i&&u<=s.u+1e-12),a=stations[index-1],b=stations[index]
    const f=(u-a.u)/(b.u-a.u),basis=frame(u,lerp(a.v,b.v,f)),ca=coords(a,t),cb=coords(b,t)
    return [basis.x,basis.y,basis.z].reduce((out,dir,i)=>V.add(out,V.mul(dir,lerp(ca[i],cb[i],f)*(i>0&&height?1:basis.length))),basis.o)
  }
  const cutsU=[...new Set(sections.flatMap(normalizedKnots))].sort((a,b)=>a-b).filter((t,i,ls)=>!i||t-ls[i-1]>1e-8)
  const cutsV=railKnots(rails,stations.map(s=>[s.u,s.v])).filter(x=>x>=stations[0].u && x<=stations.at(-1).u)
  const s=fitGoldSurface(r,[cutsU,cutsV],row,tol*.8,keep),out=keep(r.Brep.createFromSurface(s))
  if(!out?.isValid)throw Error('El recorregut dels perfils no produeix una superfície vàlida.')
  return out
}

// Grasshopper Sweep surfaces use U along the rail. With a closed transverse
// section, Brep Edges consequently exposes the end rail station before the start.
export function railFirstSurface(r, surface, keep) {
  const s=keep(surface.toNurbsSurface()), source=keep(s.points()), nu=source.countU, nv=source.countV
  const result=keep(r.NurbsSurface.create(3,s.isRational,s.degree(1)+1,s.degree(0)+1,nv,nu))
  const dest=keep(result.points())
  for(let i=0;i<nu;i++) for(let j=0;j<nv;j++) dest.set(j,i,source.get(i,j))
  const u=keep(result.knotsU()), v=keep(result.knotsV())
  keep(s.knotsV()).toList().forEach((n,i)=>u.set(i,n))
  keep(s.knotsU()).toList().forEach((n,i)=>v.set(i,n))
  if(!result.isValid)throw Error('Els paràmetres longitudinals de l’escombratge no són vàlids.')
  return result
}
