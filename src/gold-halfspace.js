import {V} from './math.js'
import {owned} from './model.js'
import {withEntity} from './graph-gold-geometry.js'
import {readTopology,writeTopology} from './cad-brep-topology.js'
import {capGoldBrep} from './gold-brep-topology.js'

const xyz=v=>[v.X,v.Y,v.Z]
const obj=([X,Y,Z])=>({X,Y,Z})
const signed=(plane,v)=>V.dot(plane.n,V.sub(v,plane.o))
const norm=a=>Math.hypot(...a)
function planeFor(pts) {
  const origin=pts[0], far=pts.reduce((a,b)=>V.dist(origin,a)>V.dist(origin,b)?a:b)
  const axis=V.sub(far,origin)
  const normal=pts.map(v=>V.cross(axis,V.sub(v,origin))).reduce((a,b)=>norm(a)>norm(b)?a:b)
  return norm(normal)<1e-12?null:{o:origin,n:V.unit(normal)}
}
function surfaceControls(s,keep) {
  const n=keep(s.toNurbsSurface()),cp=keep(n.points())
  const grid=Array.from({length:cp.countU},(_,i)=>Array.from({length:cp.countV},(_,j)=>{
    const h=cp.get(i,j)
    if(!(h[3]>0))throw Error('El tall per semiespai necessita pesos NURBS positius.')
    return h.slice(0,3).map(x=>x/h[3])
  }))
  return {grid,degree:[n.degree(0),n.degree(1)]}
}
function faceEdges(f,keep) {
  const out=new Set(),loops=keep(f.loops)
  for(let i=0;i<loops.count;i++){
    const trims=keep(keep(loops.get(i)).trims)
    for(let j=0;j<trims.count;j++){const id=keep(trims.get(j)).edgeIndex;if(id>=0)out.add(id)}
  }
  return [...out]
}
function convexCutter(body,r,keep,eps) {
  const faces=keep(body.faces()),curves=keep(body.edges()),verts=[],polys=[]
  if(!body.isSolid)return null
  for(let i=0;i<faces.count;i++) {
    const f=keep(faces.get(i))
    if(f.isPlanar(eps)) {
      const ring=[]
      for(const id of faceEdges(f,keep)){
        const edge=keep(curves.get(id)),poly=keep(edge.tryGetPolyline())
        if (poly) for(let j=0;j<poly.count;j++)ring.push(poly.get(j))
        else if(edge.isLinear(eps))ring.push(edge.pointAtStart,edge.pointAtEnd)
        else return null
      }
      const plane=planeFor(ring)
      if(!plane || ring.some(v=>Math.abs(signed(plane,v))>eps))return null
      polys.push(plane);verts.push(...ring)
    } else {
      const patch=keep(f.duplicateFace(false))
      if(!patch?.isSurface)return null
      const {grid,degree}=surfaceControls(f,keep)
      if(degree.some(d=>d!==1))return null
      for(let u=1;u<grid.length;u++)for(let v=1;v<grid[0].length;v++){
        const ring=[grid[u-1][v-1],grid[u][v-1],grid[u][v],grid[u-1][v]], plane=planeFor(ring)
        if(!plane||ring.some(x=>Math.abs(signed(plane,x))>eps))return null
        polys.push(plane);verts.push(...ring)
      }
    }
  }
  const middle=V.mul(verts.reduce((s,v)=>V.add(s,v),[0,0,0]),1/verts.length)
  const planes=[]
  for(const h of polys){
    if(signed(h,middle)>0)h.n=V.mul(h.n,-1)
    if(verts.some(v=>signed(h,v)>eps))return null
    if(!planes.some(q=> V.dot(q.n,h.n)>1-1e-9 && Math.abs(signed(q,h.o))<eps))planes.push(h)
  }
  return planes
}
function accurateBounds(body,keep,eps) {
  const faces=keep(body.faces()), edges=keep(body.edges())
  return Array.from({length:faces.count},(_,i)=>{
    const f=keep(faces.get(i))
    if(f.isPlanar(eps)){
      const rows=[]
      for(const index of faceEdges(f,keep)){
        const c=keep(keep(edges.get(index)).toNurbsCurve()),ps=keep(c.points())
        for(let j=0;j<ps.count;j++){
          const h=ps.get(j)
          if(!(h[3]>0))throw Error('Els contorns necessiten pesos NURBS positius.')
          rows.push(h.slice(0,3).map(x=>x/h[3]))
        }
      }
      return rows
    }
    return surfaceControls(f,keep).grid.flat()
  })
}
function cutHull(h,points,eps) {
  const ds=points.map(pt=>signed(h,pt)), kept=points.filter((_,i)=>ds[i]<=eps)
  for(let i=0;i<ds.length;i++)for(let j=i+1;j<ds.length;j++)
    if(ds[i]*ds[j]<0)kept.push(V.add(points[i],V.mul(V.sub(points[j],points[i]),ds[i]/(ds[i]-ds[j]))))
  return kept
}
function nativePlaneFace(k,rows,keep,tol) {
  const points=rows.flatMap(r=>[r.e.a.p,r.e.b.p])
  const plane=planeFor(points)
  if(!plane)throw Error('El fragment de cara no té una normal ben definida.')
  const oriented = rows.map(r=>r.rev?r.e.b.p:r.e.a.p)
  const area=oriented.reduce((v,p,i)=>V.add(v,V.cross(V.sub(p,oriented[0]),V.sub(oriented[(i+1)%oriented.length],oriented[0]))),[0,0,0])
  if(V.dot(plane.n,area)<0)plane.n=V.mul(plane.n,-1)
  const native=k.Plane.create(obj(plane.o),obj(plane.n)),xf=keep(k.Transform.planeToPlane(native,k.Plane.worldXY))
  const trim=rows.map(r=>{
    const c=keep(r.e.c.toNurbsCurve())
    if(r.rev)c.reverse()
    if(!c.transform(xf) || !c.changeDimension(2))throw Error('La vora del fragment no es pot projectar al pla.')
    return {...r,c,iso:k.IsoStatus.None}
  })
  const bounds=[0,1].map(i=>{const values=trim.flatMap(row=>{
    const cp=keep(row.c.points)
    return Array.from({length:cp.count},(_,j)=>{const q=k.ControlPoint.location(cp.get(j));return i?q.Y:q.X})
  });return {T0:Math.min(...values)-tol,T1:Math.max(...values)+tol}})
  return {s:keep(new k.PlaneSurface(native,...bounds)),rev:false,loops:[{type:k.BrepLoopType.Outer,trims:trim}]}
}
function cutBody(body,plane,keep,p) {
  const m=p.model,k=m.subdKernel,tol=m.settings.modelAbsoluteTolerance,eps=Math.max(1e-8,tol*1e-4)
  const data=readTopology(m,body,keep), old=keep(body.faces()), out=[], clipped=new Map()
  const raw=keep(k.CommonObject.decode(body.encode())), faces=keep(raw.faces)
  const reference=k.Plane.create(obj(plane.o),obj(plane.n)), aligned=keep(k.Transform.planeToPlane(reference,k.Plane.worldXY))
  const edgeLine=(a,b)=>({a,b,c:keep(new k.LineCurve(obj(a.p),obj(b.p)))})
  const cut=e=>{
    if(clipped.has(e))return clipped.get(e)
    const a=signed(plane,e.a.p),b=signed(plane,e.b.p),nc=keep(e.c.toNurbsCurve()),cs=keep(nc.points)
    const values=Array.from({length:cs.count},(_,i)=>{const h=cs.get(i);if(!(h.Weight>0))throw Error('La vora necessita pesos NURBS positius.');return signed(plane,xyz(k.ControlPoint.location(h)))})
    let result
    if(Math.min(...values)>=-eps)result=e
    else if(Math.max(...values)<=eps)result=null
    else {
      if(!e.c.isLinear(eps) || !(a*b<0))throw Error('La vora travessa el pla amb una corba que cal retallar.')
      const v={p:V.add(e.a.p,V.mul(V.sub(e.b.p,e.a.p),a/(a-b)))}
      result=a>0?edgeLine(e.a,v):edgeLine(v,e.b)
    }
    clipped.set(e,result);return result
  }
  for(const [i,f]of data.faces.entries()){
    const fs=keep(old.get(i)),all=f.loops.flatMap(l=>l.trims).filter(t=>t.e)
    const h=surfaceControls(fs,keep).grid.flat().map(v=>signed(plane,v))
    if(Math.min(...h)>=-eps){out.push(f);continue}
    if(Math.max(...h)<=eps)continue
    if(!fs.isPlanar(eps) || f.loops.length!==1){
      const trimmed=keep(keep(faces.get(i)).duplicateFace(false))
      if(!trimmed.transform(aligned))throw Error('No es pot mesurar la cara retallada.')
      const box=trimmed.getBoundingBox(true)
      if(box.Min.Z>=-eps){out.push(f);continue}
      if(box.Max.Z<=eps)continue
      throw Error('La cara corba travessa el pla de tall.')
    }
    const rows=all.map(t=>({...t,e:cut(t.e)})).filter(r=>r.e)
    if(!rows.length)continue
    if(rows.length===all.length && rows.every((r,k)=>r.e===all[k].e)){out.push(f);continue}
    const complete=[]
    for(const [j,row] of rows.entries()){
      complete.push(row)
      const next=rows[(j+1)%rows.length],a=row.rev?row.e.a:row.e.b,b=next.rev?next.e.b:next.e.a
      if(a!==b){if(Math.abs(signed(plane,a.p))>eps || Math.abs(signed(plane,b.p))>eps)throw Error('Els extrems del fragment no són al pla de tall.')
        complete.push({e:edgeLine(a,b),rev:false})}
    }
    const patch=nativePlaneFace(k,complete,keep,tol)
    patch.rev=f.rev
    out.push(patch)
  }
  if(!out.length)return null
  const result=writeTopology(m,out,keep,tol),open=keep(k.CommonObject.decode(result.encode())),sealed=capGoldBrep(k,open,tol,keep)
  if(!sealed?.isValid || !sealed.isSolid)throw Error('El tall pel pla no s’ha tancat en un únic sòlid.')
  return {kind:'shape',op:'Native',args:[sealed.encode()],typeName:'Rhino.Geometry.Brep'}
}
export function halfspaceDifference(left,right,p) {
  return withEntity(left,p,(g,r)=>withEntity(right,p,(tool)=>owned(keep=>{
    if(!(g instanceof r.Brep && tool instanceof r.Brep && g.isSolid && tool.isSolid))return undefined
    const eps=Math.max(1e-8,p.model.settings.modelAbsoluteTolerance*1e-4),planes=convexCutter(tool,r,keep,eps)
    if(!planes?.length)return undefined
    const clouds=accurateBounds(g,keep,eps),vertices=clouds.flat()
    if(planes.some(h=>vertices.every(q=>signed(h,q)>eps)))return left
    if(planes.every(h=>vertices.every(q=>signed(h,q)<=eps)))return null
    for(const h of planes){
      if(!vertices.some(q=>signed(h,q)<-eps) || !vertices.some(q=>signed(h,q)>eps))continue
      const under=clouds.flatMap(pts=>cutHull(h,pts,eps))
      if(planes.every(q=>q===h || under.every(pt=>signed(q,pt)<=eps)))return cutBody(g,h,keep,p)
    }
    return undefined
  })))
}
