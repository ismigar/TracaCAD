import {withGoldSolidContext} from './gold-solid-ops19.js'
import {getGoldSolidKernel} from './gold-solid-kernel.js'
import {V} from './math.js'

function endTangent(curve,end) {
  const u=end?curve.domain[1]:curve.domain[0],d=curve.derivativeAt(u,Math.max(1,curve.degree))
  for(let i=1;i<d.length;i++)if(Math.hypot(...d[i])>1e-12)return V.mul(V.unit(d[i]),end&&!(i%2)?-1:1)
  return null
}
export function offsetGoldWire(curve,plane,distance,style,p) {
  if(!getGoldSolidKernel()||![1,2].includes(style))return undefined
  return withGoldSolidContext(p,({o,r,api,keep,outputCurve,tolerance})=>{
    const mk=keep(new o.BRepBuilderAPI_MakeWire()),segs=[]
    for(let i=0;i<curve.segmentCount;i++){
      const c=keep(curve.segmentCurve(i)),poly=keep(c.tryGetPolyline())
      if(poly&&poly.count>2)for(let j=1;j<poly.count;j++)segs.push(keep(new r.LineCurve(poly.get(j-1),poly.get(j))))
      else segs.push(c)
    }
    for(const c of segs)mk.Add(keep(keep(new o.BRepBuilderAPI_MakeEdge(api.geomCurve(c,false))).Edge()))
    if(!mk.IsDone())throw Error('La corba oberta no forma una seqüència contínua.')
    const startTan=endTangent(segs[0],false),endTan=endTangent(segs.at(-1),true)
    if(!startTan || !endTan)throw Error('La tangent d’extrem no determina el costat del desplaçament.')
    const first=V.add(curve.pointAtStart,V.mul(V.unit(V.cross(startTan,plane.n)),distance))
    const last=V.add(curve.pointAtEnd,V.mul(V.unit(V.cross(endTan,plane.n)),distance)),T=o.TopAbs_ShapeEnum
    for(const sign of [1,-1]){
      const solver=keep(new o.BRepOffsetAPI_MakeOffset(keep(mk.Wire()),style===1?'GeomAbs_Intersection':'GeomAbs_Arc',true))
      solver.Perform(distance*sign)
      if(!solver.IsDone())continue
      const wires=api.explore(keep(solver.Shape()),T.TopAbs_WIRE)
      if(wires.length!==1)continue
      const edges=api.explore(wires[0],T.TopAbs_EDGE).map(e=>keep(r.CommonObject.decode(outputCurve(e).args[0])))
      const out=keep(new r.PolyCurve());let q=first
      while(edges.length){
        const choice=edges.map((c,i)=>{const a=V.dist(q,c.pointAtStart),b=V.dist(q,c.pointAtEnd);return {i,dist:Math.min(a,b),reverse:b<a}}).sort((a,b)=>a.dist-b.dist)[0]
        if(choice.dist>tolerance*2)break
        const [next]=edges.splice(choice.i,1);if(choice.reverse)next.reverse()
        if(!out.appendSegment(next))break
        q=next.pointAtEnd
      }
      if(!edges.length&&out.isValid&&V.dist(q,last)<2*tolerance)return {kind:'shape',op:'Native',typeName:'Rhino.Geometry.PolyCurve',args:[out.encode()]}
    }
    throw Error('El desplaçament no ha produït un únic contorn vàlid entre els dos extrems esperats.')
  })
}
