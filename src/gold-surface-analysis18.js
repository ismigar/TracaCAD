import { V } from './math.js'
import { owned, nativePlane } from './model.js'
import { withSurface } from './graph-gold-geometry.js'
import { surfaceQuery } from './gh2-surface-queries.js'
import { region17Ops } from './gh2-regions17.js'

export function dimensions([geometry],p) {
  return withSurface(geometry,p,(face,r)=>owned(keep=>{
    const s=face instanceof r.BrepFace ? keep(face.underlyingSurface()) : face
    if (s instanceof r.RevSurface) {
      const a=s.domain(0),b=s.domain(1)
      const circumference=(dir,domain)=>{
        let width=0
        for(let i=0;i<=64;i++){
          const parameter=domain[0]+(domain[1]-domain[0])*i/64,c=keep(s.isoCurve(dir,parameter))
          if(!c) continue
          const arc=keep(c.tryGetArc(1e-8))
          if(!arc)return null
          width=Math.max(width,arc.length)
        }
        return width
      }
      const sizeU=circumference(0,b),dir=sizeU===null?1:0
      const width=dir===0?sizeU:circumference(1,a)
      if(width===null) throw Error('No es pot identificar el sentit de la superfície de revolució.')
      const meridian=keep(s.isoCurve(1-dir,(dir===0?a:b)[0])),[u,v]=meridian.domain
      let height=0,prev=meridian.pointAtStart
      for(let i=1;i<=64;i++){const z=meridian.pointAt(u+(v-u)*i/64);height+=V.dist(z,prev);prev=z}
      return dir===0?[width,height]:[height,width]
    }
    const nurbs=keep(s.toNurbsSurface()),points=keep(nurbs.points())
    const pos=(i,j)=>{const p=points.get(i,j);return p.slice(0,3).map(v=>v/p[3])}
    return [0,1].map(dir=>{
      const n=points.countU,m=points.countV
      let largest=0
      for(let j=0;j<(dir?n:m);j++){
        let length=0
        for(let i=1;i<(dir?m:n);i++)
          length+=dir?V.dist(pos(j,i-1),pos(j,i)):V.dist(pos(i-1,j),pos(i,j))
        largest=Math.max(largest,length)
      }
      return largest
    })
  }))
}

export function principalSurface([g,uv],p) {
  const [u,v]=uv?.p || uv
  const q=surfaceQuery(g,{kind:'gh2SurfaceLocus',u,v,normalised:false},p)
  const plane=withSurface(g,p,s=>{
    const [ok,frame]=s.frameAt(u,v)
    if(!ok)throw Error('La superfície no té un pla diferencial en aquest punt.')
    return {kind:'plane',origin:q.P,x:frame.xAxis,y:frame.yAxis,n:frame.zAxis}
  })
  return [plane,...q.k,...q.directions.map(v=>({kind:'vector',v}))]
}

// Splitting a circular face by a chord preserves the two original portions of
// its circular boundary. Dividing each at quadrant extrema changes the 3DM
// edge indices consumed by Brep Edges and List Item.
function splitCircleByLine(circle, cutter, p) {
  if (circle?.op !== 'Circle' || cutter?.op !== 'Line') return null
  const [centre, radius] = circle.args, [start, end] = cutter.args
  const pl = circle.plane, tolerance = p.model?.settings.modelAbsoluteTolerance || .001
  const d = V.sub(end, start), a = V.sub(start, centre), length = Math.hypot(...d)
  if (!pl || length < tolerance || Math.abs(V.dot(a,pl.n)) > tolerance ||
      Math.abs(V.dot(V.sub(end,centre),pl.n)) > tolerance) return null
  const direction = V.mul(d, 1/length), nearest = -V.dot(a,direction)
  const perp = V.add(a,V.mul(direction,nearest)), half2 = radius*radius-V.dot(perp,perp)
  if (half2 <= tolerance*tolerance) return null
  const half = Math.sqrt(half2)
  if (nearest-half < -tolerance || nearest+half > length+tolerance) return null
  const a0 = V.add(start,V.mul(direction,nearest-half)), a1 = V.add(start,V.mul(direction,nearest+half))
  const angle = q => {const d=V.sub(q,centre);return Math.atan2(V.dot(d,pl.y),V.dot(d,pl.x))}
  const r=p.kernel || p.model.r
  return owned(keep => [[a0,a1],[a1,a0]].map(([from,to],side)=>{
    const t=angle(from), delta=(angle(to)-t+2*Math.PI)%(2*Math.PI), mid=t+delta/2
    const interior=V.add(centre,V.add(V.mul(pl.x,radius*Math.cos(mid)),V.mul(pl.y,radius*Math.sin(mid))))
    const outline=keep(new r.PolyCurve()),arc=keep(r.Arc.createFromPoints(from,interior,to))
    const chord=keep(new r.LineCurve(to,from))
    const ok=side===0 ? outline.appendCurve(chord) && outline.appendArc(arc) : outline.appendArc(arc) && outline.appendCurve(chord)
    if (!ok) throw Error('No s’ha pogut conservar la vora circular del tall.')
    const face=keep(r.Brep.createTrimmedPlane(nativePlane(pl,centre),outline))
    if (!face?.isValid || keep(face.edges()).count!==2)
      throw Error('La cara circular tallada no conserva les dues arestes.')
    return {kind:'shape',op:'Native',args:[face.encode()],typeName:'Rhino.Geometry.Brep'}
  }))
}

export function splitPlanarSurface([g,cutters],p){
  if(!cutters?.length) return [[g]]
  if(!g?.gh2Region && !['Circle','Polyline','NurbsCurve'].includes(g?.op))
    throw Error('La divisió necessita un contorn pla tancat i talladors coplanaris.')
  const parts=cutters.length===1 ? splitCircleByLine(g,cutters[0],p) : null
  return parts ? [parts] : region17Ops.gh2SurfaceSplit([g,cutters],p)
}
