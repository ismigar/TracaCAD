import {orderPrism} from './gold-prism-order.js'
import {sewGoldBreps,capGoldBrep} from './gold-brep-topology.js'
import {V} from './math.js'
import {owned} from './model.js'
import {curveBreakpoints,withNative} from './graph-curves.js'

export function prismaticCap(shape,ctx) {
  const k=ctx.model?.subdKernel
  if(!k)return null
  return withNative(shape,ctx,(raw,r)=>owned(keep=>{
    if(!(raw instanceof r.Surface))return null
    const dir=raw.isClosed(0)?0:raw.isClosed(1)?1:null
    if(dir===null)return null
    const ends=raw.domain(1-dir),[a,b]=ends.map(t=>keep(raw.isoCurve(dir,t))),limits=curveBreakpoints(a)
    const tol=ctx.model.settings.modelAbsoluteTolerance||.001
    const epsilon=5e-7, cos=Math.cos(Math.PI/180)
    const kink=limits.some((t,i)=>i>0 && i<limits.length-1 && V.dot(a.tangentAt(t-(t-limits[i-1])*epsilon),a.tangentAt(t+(limits[i+1]-t)*epsilon))<cos)
    if(!kink)return null
    const step=V.sub(b.pointAtEnd,a.pointAtEnd),len=Math.hypot(...step)
    if(len<=tol || !a.isPlanar(tol*.02))return null
    const controls=c=>{const n=keep(c.toNurbsCurve()),p=keep(n.points());return Array.from({length:p.count},(_,i)=>p.get(i))}
    const ca=controls(a),cb=controls(b)
    if(ca.length!==cb.length||ca.some((p,i)=>p[3]!==cb[i][3]||V.dist(V.add(p.slice(0,3),V.mul(step,p[3])),cb[i].slice(0,3))>tol*.02))return null
    const corners=limits.filter((t,i)=>i===0 || i===limits.length-1 || V.dot(a.tangentAt(t-(t-limits[i-1])*epsilon),a.tangentAt(t+(limits[i+1]-t)*epsilon))<cos)
    const faces=[]
    for(let i=1;i<corners.length;i++){
      const first=keep(a.trim(corners[i-1],corners[i])),second=keep(b.trim(corners[i-1],corners[i]))
      if(!first?.isValid ||!second?.isValid)return null
      const face=keep(r.Brep.createFromSurface(keep(r.NurbsSurface.createRuledSurface(first,second))))
      if(!face?.isValid)return null
      faces.push(keep(k.CommonObject.decode(face.encode())))
    }
    const tolSew=Math.min(tol*.01,1e-5),joined=sewGoldBreps(k,faces,tolSew,keep)
    if(joined.length!==1)return null
    const result=capGoldBrep(k,joined[0],tolSew,keep)
    if(!result?.isValid||!result.isSolid)return null
    const locations=corners.slice(0,-1)
    const ordered=orderPrism(k,result,locations.map(t=>a.pointAt(t)),locations.map(t=>b.pointAt(t)),dir,tolSew,keep)
    return ordered?{kind:'shape',op:'Native',args:[ordered.encode()],typeName:'Rhino.Geometry.Brep'}:null
  }))
}
