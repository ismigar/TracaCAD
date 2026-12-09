import { V } from './math.js'

// A circle fixes the line of possible sphere centres. Solve the one
// remaining coordinate from all point constraints and retain the spherical
// cap only when the measured data actually lies on it at model precision.
export function sphericalCapPatch(r,curve,points,tolerance,keep) {
  if(points.length<6||!curve.isClosed||!curve.isCircle(tolerance*.1))return null
  const ring=keep(curve.tryGetCircle(tolerance*.1)),c=ring.center,rad=ring.radius
  let n=ring.plane.zAxis
  const x=V.unit(V.sub(curve.pointAtStart,c)),qs=points.map(pt=>V.sub(pt?.p||pt,c))
  const dotz=qs.reduce((sum,q)=>sum+V.dot(q,n),0)
  if(Math.abs(dotz)<tolerance*qs.length)return null
  if(dotz<0)n=V.mul(n,-1)
  const y=V.cross(n,x)
  const angles=qs.map(q=>Math.atan2(V.dot(q,y),V.dot(q,x))).sort((a,b)=>a-b)
  const gaps=angles.map((v,i)=>i?v-angles[i-1]:v+Math.PI*2-angles.at(-1))
  if(Math.max(...gaps)>Math.PI/2)return null
  let numer=0,denom=0
  for(const q of qs){
    const z=V.dot(q,n)
    if(z<tolerance)return null
    numer+=(V.dot(q,q)-rad*rad)*2*z;denom+=4*z*z
  }
  const d=numer/denom,R=Math.hypot(rad,d),centre=V.add(c,V.mul(n,d)),height=d+R
  if(!Number.isFinite(height)||height<=tolerance||qs.some(q=>Math.abs(Math.hypot(...V.sub(q,V.mul(n,d)))-R)>tolerance*.15))return null
  const baseAngle=Math.atan2(-d,rad),half=(baseAngle+Math.PI/2)/2
  const start=V.add(c,V.mul(x,rad)),mid=V.add(centre,V.add(V.mul(x,R*Math.cos(half)),V.mul(n,R*Math.sin(half)))),end=V.add(c,V.mul(n,height))
  const arc=keep(r.Arc.createFromPoints(start,mid,end))
  if(!arc?.isValid)return null
  const profile=keep(r.ArcCurve.createFromArc(arc)),axis=keep(new r.Line(c,V.add(c,n)))
  const surface=keep(r.RevSurface.create(profile,axis,0,2*Math.PI)),nurbs=surface&&keep(surface.toNurbsSurface()),body=nurbs&&keep(r.Brep.createFromSurface(nurbs))
  if(!body?.isValid)return null
  return {kind:'shape',op:'Native',args:[body.encode()],typeName:'Rhino.Geometry.Brep'}
}
