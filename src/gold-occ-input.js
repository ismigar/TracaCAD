import { V } from './math.js'

export function withCascadeHandles(fn) {
 const owners=new Set()
 const keep=value=>{if(value && typeof value.delete==='function')owners.add(value);return value}
 try {return fn(keep)} finally {
  for(const object of [...owners].reverse())if(!object.isDeleted?.())object.delete()
 }
}
export function openCascadeBridge(o,keep) {
 const take=keep
 const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
 function arr(type, values) {
  const out=take(new o['NCollection_Array1_'+type](1,values.length))
  values.forEach((v,i)=>out.SetValue(i+1,v))
  return out
 }
 function knotVector(raw) {
  const values=[], mult=[]
  for(const v of [raw[0],...raw,raw.at(-1)]) {
   if(v!==values.at(-1)){values.push(v);mult.push(0)}
   mult[mult.length-1]++
  }
  return [arr('double',values),arr('int',mult)]
 }
 function geomCurve(c,is2d) {
  const n=take(c.toNurbsCurve()), points=take(n.points()), total=points.count
  const h=range(total,i=>points.get(i)), w=h.map(p=>p[3]); const P=is2d?o.gp_Pnt2d:o.gp_Pnt
  const v=arr(is2d?'gp_Pnt2d':'gp_Pnt',h.map((p,i)=>take(new P(...p.slice(0,is2d?2:3).map(x=>x/w[i])))))
  const [vr,mu]=knotVector(take(n.knots()).toList())
  return take(new (is2d?o.Geom2d_BSplineCurve:o.Geom_BSplineCurve)(v,arr('double',w),vr,mu,n.degree,false))
 }
 function geomSurface(s) {
  const n=take(s.toNurbsSurface()),c=take(n.points()),nu=c.countU,nv=c.countV
  const ps=take(new o.NCollection_Array2_gp_Pnt(1,nu,1,nv)),ws=take(new o.NCollection_Array2_double(1,nu,1,nv))
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
   const [x,y,z,w]=c.get(i,j)
   ps.SetValue(i+1,j+1,take(new o.gp_Pnt(x/w,y/w,z/w)));ws.SetValue(i+1,j+1,w)
  }
  const [ku,mu]=knotVector(take(n.knotsU()).toList()),[kv,mv]=knotVector(take(n.knotsV()).toList())
  return take(new o.Geom_BSplineSurface(ps,ws,ku,kv,mu,mv,n.degree(0),n.degree(1),false,false))
 }
 function mappedTrim(face,trim,surface,tol,fallback) {
  const domain=trim.domain, start=domain.T0, end=domain.T1
  const lengths=range(2,i=>face.domain(i))
  const levels=range(2,i=>surface.domain(i))
  const sample=u=>{
   const p=trim.pointAt(u), original=[p.X,p.Y]
   const [ok,x,y]=face.getNurbsFormParameterFromSurfaceParameter(...original)
   if(!ok)throw Error('No s’ha pogut transferir la parametrització del contorn.')
   const target=[x,y].map((v,i)=>{
    const edge=lengths[i], next=levels[i]
    if(Math.abs(original[i]-edge.T0)<1e-10)return next.T0
    if(Math.abs(original[i]-edge.T1)<1e-10)return next.T1
    return v
   })
   return {original,target}
  }
  const samples=range(17,i=>sample(start+(end-start)*i/16))
  if(samples.every(({original,target})=>V.dist([...original,0],[...target,0])<1e-10))
   return fallback()
  const first=samples[0].target,last=samples.at(-1).target
  const diff=V.sub([...last,0],[...first,0]), len=Math.hypot(...diff)
  // An isoparametric line still traces the same locus after reparametrization.
  if(len>1e-9 && samples.every(({target})=>{
   const delta=V.sub([...target,0],[...first,0]), position=V.dot(delta,diff)/(len*len)
   return position>=-1e-10 && position<=1+1e-10 && Math.hypot(...V.cross(diff,delta))/len<1e-10
  }))return take(new o.Geom2d_BSplineCurve(arr('gp_Pnt2d',[first,last].map(p=>take(new o.gp_Pnt2d(...p)))),
   arr('double',[1,1]),arr('double',[start,end]),arr('int',[2,2]),1,false))
  const xyz=p=>[p.X,p.Y,p.Z]
  const mapped=(u)=>sample(u).target
  const controls=[first], knots=[start]
  function fit(a,b,p0,p3,depth) {
   const q1=mapped(a+(b-a)/3),q2=mapped(a+2*(b-a)/3)
   const A=q1.map((v,i)=>27*v-8*p0[i]-p3[i]),B=q2.map((v,i)=>27*v-p0[i]-8*p3[i])
   const p1=A.map((v,i)=>(2*v-B[i])/18),p2=B.map((v,i)=>(2*v-A[i])/18)
   const accurate=[.125,.25,.5,.75,.875].every(s=>{
    const t=1-s, exact=mapped(a+(b-a)*s)
    const uv=p0.map((v,i)=>t*t*t*v+3*t*t*s*p1[i]+3*t*s*s*p2[i]+s*s*s*p3[i])
    return V.dist([...uv,0],[...exact,0])<tol*.05 &&
     V.dist(xyz(surface.pointAt(...uv)),xyz(surface.pointAt(...exact)))<tol*.025
   })
   if(accurate){controls.push(p1,p2,p3);knots.push(b);return}
   if(depth===12)throw Error('El contorn reparametritzat excedeix la tolerància.')
   const mid=(a+b)/2, pm=mapped(mid)
   fit(a,mid,p0,pm,depth+1);fit(mid,b,pm,p3,depth+1)
  }
  // Seed the fit so changes in curvature inside the trim cannot be hidden
  // between the endpoints of a long periodic boundary.
  for(let i=0;i<8;i++){
   const a=start+(end-start)*i/8,b=i===7?end:start+(end-start)*(i+1)/8
   fit(a,b,controls.at(-1),i===7?last:mapped(b),0)
  }
  const points=arr('gp_Pnt2d',controls.map(p=>take(new o.gp_Pnt2d(...p))))
  const multiplicities=knots.map((_,i)=>i===0||i===knots.length-1?4:3)
  return take(new o.Geom2d_BSplineCurve(points,arr('double',controls.map(()=>1)),
   arr('double',knots),arr('int',multiplicities),3,false))
 }
 const T=o.TopAbs_ShapeEnum,F=o.TopAbs_Orientation.TopAbs_FORWARD
 const explore=(s,type)=>{const ex=take(new o.TopExp_Explorer(s,type,T.TopAbs_SHAPE)),out=[];for(;ex.More();ex.Next())out.push(take(ex.Current()));return out}
 const cast=(s,type)=>take(o.TopoDS[type](s))
 const rw=(r,n)=>take(r.CommonObject.decode(n.encode()))
 function importBody(r,k,body,tol,repair=false){
  // v9 owns topology, while v8 supplies the compact NURBS point-and-knot API.
  const model=take(r.CommonObject.decode(body.encode())),geom=take(model.faces()), fs=take(body.faces)
  const ocFaces=[]
  for(let j=0;j<fs.count;j++){
   const f=take(fs.get(j)),face=take(geom.get(j)),s=geomSurface(face), loops=take(f.loops)
   let value
   if(f.isSurface){
    const make=take(new o.BRepBuilderAPI_MakeFace(s,tol*.1))
    if(!make.IsDone())throw Error('No es pot construir la cara natural.')
    value=take(make.Face())
   } else {
    const nurbs=repair && take(f.toNurbsSurface())
    const outer=[]
    for(let l=0;l<loops.count;l++) {
     const lp=take(loops.get(l)),ts=take(lp.trims),wire=take(new o.BRepBuilderAPI_MakeWire())
     for(let i=0;i<ts.count;i++){
      const trim=take(ts.get(i)),original=()=>geomCurve(rw(r,take(trim.toNurbsCurve())),true)
      const c=nurbs ? mappedTrim(f,trim,nurbs,tol,original) : original()
      const maker=take(new o.BRepBuilderAPI_MakeEdge(c,s))
      if(!maker.IsDone())throw Error('No es pot transferir una aresta UV.')
      const edge=take(maker.Edge());o.BRepLib.BuildCurve3d(edge,tol*.05)
      wire.Add(edge)
     }
     if(!wire.IsDone())throw Error('No es pot transferir el bucle de retall.')
     outer.push({w:take(wire.Wire()),outer:lp.loopType.value===k.BrepLoopType.Outer.value})
    }
    const oloop=outer.find(x=>x.outer)
    if(!oloop)throw Error('La cara no té contorn exterior.')
    const make=take(new o.BRepBuilderAPI_MakeFace(s,oloop.w,true))
    for(const item of outer)if(!item.outer)make.Add(item.w)
    if(!make.IsDone())throw Error('No es pot construir la cara retallada.')
    value=take(make.Face())
   }
   if(f.orientationIsReversed)value=cast(take(value.Reversed()),'Face')
   ocFaces.push(value)
  }
  if(fs.count===1&&!body.isSolid)return {shape:ocFaces[0],faces:ocFaces}
  const sew=take(new o.BRepBuilderAPI_Sewing(tol*(repair?1:.25),true,true,true,false))
  for(const f of ocFaces)sew.Add(f)
  sew.Perform();const joined=take(sew.SewedShape())
  if(!body.isSolid)return {shape:joined,faces:ocFaces}
  if(sew.NbFreeEdges()||sew.NbMultipleEdges())throw Error('La transferència de la closca no conserva totes les arestes.')
  const shells=joined.ShapeType()===T.TopAbs_SHELL?[joined]:explore(joined,T.TopAbs_SHELL)
  if(!shells.length && joined.ShapeType()===T.TopAbs_FACE){
    const shell=take(new o.TopoDS_Shell()),builder=take(new o.TopoDS_Builder())
    builder.MakeShell(shell);builder.Add(shell,joined);shells.push(shell)
  }
  if(shells.length!==1)throw Error('La transferència requereix una única closca.')
  const fix=take(new o.ShapeFix_Solid()),sol=take(fix.SolidFromShell(cast(shells[0],'Shell')))
  const valid=take(new o.BRepCheck_Analyzer(sol,true))
  if(sol.IsNull()||!valid.IsValid())throw Error('La transferència del sòlid no conserva la validesa topològica.')
  return {shape:sol,faces:ocFaces}
 }
 return {geomCurve,geomSurface,range,explore,cast,importBody}
}

