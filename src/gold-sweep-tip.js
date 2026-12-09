import {V} from './math.js'
import {closestCurveLocation} from './graph-curves.js'

// A pair of symmetric rails contracts one planar profile to their shared tip.
// The section scale and the axial translation are both rational functions of the rail.
export function sweepToTip(r,rails,profile,tolerance,keep){
  if(!profile.isClosed)return null
  const near=tolerance*.2
  const directed=rails.map(curve=>{
    const reversed=closestCurveLocation(profile,curve.pointAtStart)[2]>near
    const at=reversed?curve.pointAtEnd:curve.pointAtStart
    if(closestCurveLocation(profile,at)[2]>near)return null
    const copy=keep(curve.toNurbsCurve())
    if(reversed)copy.reverse()
    return copy
  })
  if(directed.some(c=>!c))return null
  const [left,right]=directed
  if(V.dist(left.pointAtEnd,right.pointAtEnd)>near)return null
  const center=V.mul(V.add(left.pointAtStart,right.pointAtStart),.5)
  const width=V.sub(left.pointAtStart,center),radius=Math.hypot(...width)
  const apex=V.mul(V.add(left.pointAtEnd,right.pointAtEnd),.5)
  const axis=V.sub(apex,center)
  if(radius<=tolerance||Math.hypot(...axis)<=tolerance)return null
  const x=V.unit(width),z=V.unit(axis)
  if(Math.abs(V.dot(x,z))>1e-8)return null
  const at=(c,t)=>c.pointAt(c.domain[0]+t*(c.domain[1]-c.domain[0]))
  const sampleCount=Math.min(4096,Math.max(64,Math.max(left.spanCount,right.spanCount)*16))
  for(let i=0;i<=sampleCount;i++){
    const a=V.sub(at(left,i/sampleCount),center),b=V.sub(at(right,i/sampleCount),center)
    const radial=V.dot(a,x),axial=V.mul(z,V.dot(z,a))
    if(radial < -near || V.dist(a,V.add(axial,V.mul(x,radial)))>near || V.dist(b,V.sub(axial,V.mul(x,radial)))>near)return null
  }
  const cross=keep(profile.toNurbsCurve()),crossCV=keep(cross.points()),railCV=keep(left.points())
  const points=[]
  for(let i=0;i<crossCV.count;i++){
    const h=crossCV.get(i),d=V.sub(h.slice(0,3).map(v=>v/h[3]),center)
    if(!(h[3]>0) || Math.abs(V.dot(z,d))>near)return null
    points.push({d,w:h[3]})
  }
  const s=keep(r.NurbsSurface.create(3,true,cross.degree+1,left.degree+1,crossCV.count,railCV.count))
  if(!s)return null
  for(const [source,target] of [[keep(cross.knots()),keep(s.knotsU())],[keep(left.knots()),keep(s.knotsV())]])
    for(let i=0;i<source.count;i++)target.set(i,source.get(i))
  const net=keep(s.points())
  for(let j=0;j<railCV.count;j++){
    const h=railCV.get(j)
    if(!(h[3]>0))return null
    const rel=V.sub(h.slice(0,3).map(v=>v/h[3]),center)
    const origin=V.add(center,V.mul(z,V.dot(z,rel))),scale=V.dot(x,rel)/radius
    for(const [i,p] of points.entries()){
      const w=p.w*h[3],pos=V.add(origin,V.mul(p.d,scale))
      net.set(i,j,[...V.mul(pos,w),w])
    }
  }
  if(!s.isValid)return null
  const body=keep(r.Brep.createFromSurface(s))
  return body?.isValid?body:null
}

