import {ShapeUtils,Vector2} from 'three'
import {V} from './math.js'
import {owned} from './model.js'
import {withNative} from './graph-curves.js'
import {triangleTree,stitchedPaths,queryBox} from './cad-spatial-query.js'
import {triangleIntersection} from './cad-intersections.js'

const avg=(a,b)=>a.map((v,i)=>(v+b[i])/2)
const dot=V.dot, norm=a=>Math.hypot(...a)
const xyz=p=>[p.X,p.Y,p.Z]
function uvLoop(curve, surface, tol) {
  const knots=owned(t=>{const ks=t(curve.knots);return Array.from({length:ks.count},(_,i)=>ks.get(i))}),{T0:lo,T1:hi}=curve.domain
  const times=[lo,...new Set(knots.filter(k=>k>lo && k<hi)),hi]
  const uv=t=>xyz(curve.pointAt(t)).slice(0,2), out=[uv(lo)]
  function split(a,b,A,B,depth){
    const u=(a+b)/2, M=uv(u), projected=surface.pointAt(...avg(A,B)),actual=surface.pointAt(...M)
    if(V.dist(projected,actual)>tol || V.dist(surface.pointAt(...avg(A,M)),surface.pointAt(...uv((a+u)/2)))>tol){
      if(depth>15 || out.length>12000)throw Error('La vora de la cara excedeix la tolerància de traçat.')
      split(a,u,A,M,depth+1);split(u,b,M,B,depth+1)
    } else out.push(B)
  }
  for(let i=1;i<times.length;i++)split(times[i-1],times[i],uv(times[i-1]),uv(times[i]),0)
  if(norm(out.at(-1).map((v,i)=>v-out[0][i]))<1e-8)out.pop()
  return out.map(p=>new Vector2(...p))
}
function trianglesFor(shape,p,mask,tol) {
  const k=p.model.subdKernel,meshes=[]
  return withNative(shape,p,(g,r)=>owned(keep=>{
    const b=g instanceof r.Brep?g:keep(r.Brep.tryConvertBrep(g)), bs=keep(b.faces()), topo=keep(k.CommonObject.decode(b.encode())),fs=keep(topo.faces)
    for(const i of mask)owned(t=>{
      const s=t(bs.get(i)),face=t(fs.get(i)),loops=t(face.loops), holes=[]
      let outer
      for(let j=0;j<loops.count;j++){
        const loop=t(loops.get(j)),uv=t(loop.to2dCurve()),c=t(uv.toNurbsCurve()), pts=uvLoop(c,s,tol*.35)
        if(loop.loopType.value===k.BrepLoopType.Outer.value)outer=pts;else holes.push(pts)
      }
      if(!outer?.length)throw Error('La cara no té un bucle exterior avaluable.')
      const tri=ShapeUtils.triangulateShape(outer,holes), coords=[...outer,...holes.flat()].map(p=>[p.x,p.y])
      if(!tri.length)throw Error('No s’ha pogut triangular la retallada de la cara.')
      const pos=[], ix=[],xy=[];
      const entry=x=>({uv:x,p:s.pointAt(...x)})
      const mid=(a,b)=>entry(avg(a.uv,b.uv))
      function refine(a,b,c,depth) {
        const v=[a,b,c], marks=[mid(a,b),mid(b,c),mid(c,a)], pts=v.map(z=>z.p)
        const errors=marks.map((z,i)=>V.dist(z.p,avg(v[i].p,v[(i+1)%3].p)))
        const center=entry(a.uv.map((x,i)=>(x+b.uv[i]+c.uv[i])/3))
        let j=errors.indexOf(Math.max(...errors)), curveError=errors[j]
        if(curveError<=tol && V.dist(center.p,V.mul(pts.reduce(V.add,[0,0,0]),1/3)) > tol){
          const len=pts.map((pt,i)=>V.dist(pt,pts[(i+1)%3]));j=len.indexOf(Math.max(...len));curveError=Infinity
        }
        if(curveError>tol){
          if(depth>=21 || ix.length>300000)throw Error('La cara necessita més subdivisions per traçar la intersecció.')
          refine(v[j],marks[j],v[(j+2)%3],depth+1);refine(marks[j],v[(j+1)%3],v[(j+2)%3],depth+1)
        } else if(norm(V.cross(V.sub(b.p,a.p),V.sub(c.p,a.p)))>1e-17) {
          const id=pos.length/3;pts.forEach(z=>pos.push(...z));ix.push(id,id+1,id+2);xy.push(v.map(z=>z.uv))
        }
      }
      tri.forEach(row=>refine(...row.map(j=>entry(coords[j])),0))
      meshes.push({position:pos,index:ix,uv:xy,face:i})
    })
    const tree=triangleTree({meshes})
    return {tree,solid:b.isSolid}
  }))
}

function closeWithinTolerance(paths,tol) {
  const closed = [], open = []
  for(const points of paths) {
    if(V.dist(points[0],points.at(-1))<tol*.4) {
      if(V.dist(points[0],points.at(-1))>1e-12) points.push(points[0])
      closed.push(points)
    } else open.push(points)
  }
  const ends = open.flatMap((line,i)=>[{i,side:0,p:line[0]},{i,side:1,p:line.at(-1)}])
  for(const a of ends){
    const nearby=ends.filter(b=>a.i!==b.i || a.side!==b.side).map(b=>({b,d:V.dist(a.p,b.p)}))
      .filter(v=>v.d<=tol*.6).sort((a,b)=>a.d-b.d)
    if(!nearby.length || nearby[1]?.d<nearby[0].d*1.5) return null
    a.to=nearby[0].b
  }
  if(ends.some(a=>a.to.to!==a))return null
  const seen=new Set()
  for(const head of ends){
    if(seen.has(head.i))continue
    let cur=head
    const loop=[]
    do {
      if(seen.has(cur.i))return null
      seen.add(cur.i)
      const side=cur.side===0?open[cur.i]:[...open[cur.i]].reverse()
      loop.push(...side)
      cur=ends[cur.i*2+(1-cur.side)].to
    }while(cur!==head)
    loop.push(loop[0]);closed.push(loop)
  }
  return closed
}

export function traceGoldIntersection(a,b,p,pairs,tol) {
  const mask=i=>new Set(pairs.map(pair=>pair[i])),factor=.08
  const first=trianglesFor(a,p,mask(0),tol*factor),second=trianglesFor(b,p,mask(1),tol*factor),segments=[]
  for(const row of first.tree.triangles)queryBox(second.tree,row.min.map(v=>v-tol),row.max.map(v=>v+tol),other=>{
    segments.push(...triangleIntersection(row,other,tol*.015))
  })
  let paths=stitchedPaths(segments,tol*.13).filter(row=>row.length>1)
  if(!paths.length)throw Error('No es pot descartar el contacte tangent dins la tolerància de la intersecció.')
  if (first.solid && second.solid) {
    paths=closeWithinTolerance(paths,tol)
    if(!paths) throw Error('La intersecció dels sòlids té fragments oberts que cal continuar dins la tolerància.')
  }
  return [paths.map(pts=>({kind:'shape',op:'Polyline',args:[pts]})),[]]
}
