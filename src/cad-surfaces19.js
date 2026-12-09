import {owned} from './model.js'
import {V} from './math.js'
import {nearestSurface} from './cad-curve-edit.js'
import {planeQuad,quadSurface,bezierPatch,nativeSurfaceChange,surfaceOf,unit,put,replace,lerp,mean,H,N,O,P,group} from './cad-geometry19.js'
const F=group('Unions i superfícies'),two=[H('Primera cara, al costat de treball'),H('Segona cara, al costat de treball')],width=N('Radi o distància'),variable=[...two,N('Valor al primer extrem'),N('Valor al segon extrem')]
export const surfaces19={
 FilletSrf:F('Arrodoneix la intersecció de dues cares planes amb un arc tangent',[...two,width]),
 VariableFilletSrf:F('Arrodoniment tangent de radi variable entre cares planes',variable),
 ChamferSrf:F('Xamfrà entre dues cares planes',[...two,N('Distància sobre la primera cara'),N('Distància sobre la segona cara')]),
 VariableChamferSrf:F('Xamfrà amb distància variable al llarg d’una intersecció',variable),
 BlendSrf:F('Unió de curvatura contínua entre dues cares planes',[...two,width]),
 VariableBlendSrf:F('Unió de curvatura contínua amb amplada variable',variable),
 ConnectSrf:F('Allarga dues vores rectes paral·leles a la intersecció de les cares',two),
 MergeSrf:F('Fusiona dues cares quadrangulars coplanàries per la vora completa',two),
 VariableOffsetSrf:F('Superfície de quatre distàncies normals',[O('Cara plana quadrangular'),...['00','10','11','01'].map(x=>N('Distància del vèrtex UV '+x))]),
 ExtendSrf:F('Allarga una superfície natural per la vora escollida',[H('Vora de la superfície'),N('Longitud d’extensió')]),
 RebuildUV:F('Reconstrueix les direccions d’una superfície quadrangular plana',[O('Superfície plana'),N('Nombre de controls U'),N('Nombre de controls V')]),
 UnrollSrf:F('Desenvolupa una superfície plana o un cilindre recte a escala real',[O('Superfície sense retallar')]),
}
function at(m,hit,t){if(!hit?.id)throw Error('Tria una cara.');return m.withObject(hit.id,(g,a)=>({...planeQuad(m,g,t),id:hit.id,p:hit.p,attr:a}))}
function lineLimits(face,o,d,tol){
 let lo=-Infinity,hi=Infinity
 for(let i=0;i<4;i++){
  const a=face.q[i],edge=V.sub(face.q[(i+1)%4],a),inward=unit(V.cross(face.n,edge)),c=V.dot(inward,V.sub(o,a)),s=V.dot(inward,d)
  if(Math.abs(s)<1e-11){if(c< -tol)throw Error('La intersecció queda fora d’una cara.');continue}
  if(s>0)lo=Math.max(lo,-c/s);else hi=Math.min(hi,-c/s)
 }
 return [lo,hi]
}
function joined(m,A,B){
 const tol=m.settings.modelAbsoluteTolerance,D=V.cross(A.n,B.n),dd=V.dot(D,D)
 if(dd<1e-12)throw Error('Les cares han de tenir plans secants.')
 const d=unit(D),o=V.mul(V.add(V.mul(V.cross(B.n,D),V.dot(A.n,A.q[0])),V.mul(V.cross(D,A.n),V.dot(B.n,B.q[0]))),1/dd)
 const axisAt=p=>V.add(o,V.mul(d,V.dot(d,V.sub(p,o))))
 const side=f=>{let across=unit(V.cross(d,f.n));const p=f.p||mean(f.q);let sign=V.dot(across,V.sub(p,axisAt(p)));if(Math.abs(sign)<=tol)sign=V.dot(across,V.sub(mean(f.q),axisAt(mean(f.q))));if(Math.abs(sign)<=tol)throw Error('Tria les cares fora de la seva línia d’intersecció.');return V.mul(across,Math.sign(sign))}
 return {o,d,axisAt,sides:[side(A),side(B)]}
}
function quadEdge(f,d,p){
 const orders=[0,1,2,3].sort((i,j)=>{const dist=i=>{const a=f.q[i],b=f.q[(i+1)%4],v=V.sub(b,a),h=Math.max(0,Math.min(1,V.dot(V.sub(p,a),v)/V.dot(v,v)));return V.dist(p,V.add(a,V.mul(v,h)))};return dist(i)-dist(j)})
 const i=orders[0],u=unit(V.sub(f.q[(i+1)%4],f.q[i]))
 if(Math.abs(V.dot(u,d))<1-1e-7)throw Error('Tria una vora paral·lela a la intersecció.')
 return i
}
function patch(m,type,hits,vals,t){
 const A=at(m,hits[0],t),B=at(m,hits[1],t),tol=m.settings.modelAbsoluteTolerance
 if(A.id===B.id)throw Error('Selecciona dues cares diferents.')
 if(type==='MergeSrf'){
  if(Math.abs(V.dot(A.n,B.n))<1-1e-8||Math.abs(V.dot(A.n,V.sub(B.q[0],A.q[0])))>tol)throw Error('Les dues cares han de ser coplanàries.')
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
   const u=A.q[i],v=A.q[(i+1)%4],Q=[...B.q],match=(a,b)=>V.dist(a,b)<=tol
   if(!Q.some(p=>match(u,p))||!Q.some(p=>match(v,p)))continue
   const edge=Q[j],next=Q[(j+1)%4],reverse=match(edge,v)&&match(next,u),forward=match(edge,u)&&match(next,v)
   if(!reverse&&!forward)continue
   const farU=Q[(j+(reverse?2:3))%4],farV=Q[(j+(reverse?3:2))%4],nearU=A.q[(i+3)%4],nearV=A.q[(i+2)%4]
   if(V.dot(unit(V.sub(u,nearU)),unit(V.sub(farU,u)))<1-1e-8||V.dot(unit(V.sub(v,nearV)),unit(V.sub(farV,v)))<1-1e-8)continue
   const result=put(m,quadSurface(m,[nearU,farU,farV,nearV],t),t,type);m.remove([A.id,B.id]);return [result]
  }
  throw Error('Les cares no comparteixen una vora completa amb laterals col·lineals.')
 }
 const {o,d,axisAt,sides:[u,v]}=joined(m,A,B)
 if(type==='ConnectSrf'){
  return [A,B].map(f=>m.withObject(f.id,(g,a)=>{const i=quadEdge(f,d,f.p),q=f.q.map(p=>p.slice());q[i]=axisAt(q[i]);q[(i+1)%4]=axisAt(q[(i+1)%4]);return replace(m,f.id,quadSurface(m,q,t),a)}))
 }
 const rangeA=lineLimits(A,o,d,tol),rangeB=lineLimits(B,o,d,tol),lo=Math.max(rangeA[0],rangeB[0]),hi=Math.min(rangeA[1],rangeB[1])
 if(hi-lo<tol)throw Error('La intersecció no travessa les dues cares en un tram compartit.')
 const theta=Math.acos(Math.max(-1,Math.min(1,V.dot(u,v)))),weight=Math.sin(theta/2),fillet=type.includes('Fillet'),blend=type.includes('Blend')
 if(vals.some(k=>!(k>tol)))throw Error('Calen radis o distàncies positives superiors a la tolerància.')
 const rows=[lo,hi].map((s,i)=>{
  const c=V.add(o,V.mul(d,s)),radius=vals[type.startsWith('Variable')?i:0],dist=fillet?radius/Math.tan(theta/2):radius,distB=type==='ChamferSrf'?vals[1]:dist
  const a=V.add(c,V.mul(u,dist)),b=V.add(c,V.mul(v,distB))
  for(const [face,p] of [[A,a],[B,b]]){const span=lineLimits(face,p,d,tol);if(span[0]>tol||span[1]<-tol)throw Error('El radi o la distància sobrepassa la vora de la superfície.')}
  if(fillet)return [a,[...c,weight],b]
  if(blend)return [a,lerp(a,c,.3),lerp(a,c,.6),lerp(b,c,.6),lerp(b,c,.3),b]
  return [a,b]
 })
 return [put(m,bezierPatch(m,rows,t),t,type)]
}
export function executeSurfaces19(m,cmd,ids,args,axes,opts,view,h){
 return owned(t=>{
  if(['FilletSrf','VariableFilletSrf','ChamferSrf','VariableChamferSrf','BlendSrf','VariableBlendSrf','ConnectSrf','MergeSrf'].includes(cmd))return patch(m,cmd,args.slice(0,2),args.slice(2),t)
  const target=args[0],id=target?.id??target
  return m.withObject(id,(g,a)=>{
   const s=surfaceOf(m,g,t),U=s.domain(0),W=s.domain(1)
   if(cmd==='ExtendSrf'){
    if(!(args[1]>0))throw Error('La longitud ha de ser positiva.')
    const near=nearestSurface(s,target.p),uv=near?[near.u,near.v]:null
    if(!uv)throw Error('No s’ha pogut determinar el punt UV.')
    const sides=[[0,0],[0,1],[1,0],[1,1]],side=sides.map(([dir,end])=>{const q=[...uv];q[dir]=[U,W][dir][end];return {dir,end,q,dist:V.dist(s.pointAt(...q),target.p)}}).sort((a,b)=>a.dist-b.dist)[0]
    const dir=side.dir,span=[U,W][dir],u0=span[side.end],q=side.q.slice(),q1=side.q.slice(),eps=(span[1]-span[0])*1e-5
    q[dir]=u0;q1[dir]=u0+(side.end?-1:1)*eps
    const rate=V.dist(s.pointAt(...q),s.pointAt(...q1))/eps;if(rate<1e-10)throw Error('Vora degenerada.')
    const lim=span.slice();lim[side.end]+=(side.end?1:-1)*args[1]/rate
    const out=nativeSurfaceChange(m,s,t,(s,k)=>s.extend(dir,new k.Interval(...lim)))
    return [replace(m,id,out,a)]
   }
   if(cmd==='UnrollSrf'){
    if(s.isCylinder(m.settings.modelAbsoluteTolerance*.1)){
     const cyl=t(s.tryGetCylinder(m.settings.modelAbsoluteTolerance*.1))
     if(!cyl?.radius)throw Error('Cilindre no identificable.')
     const closed=[s.isClosed(0),s.isClosed(1)];if(closed[0]===closed[1])throw Error('Cal un cilindre circular complet.')
     const start=s.pointAt(U[0],W[0]),stop=s.pointAt(closed[0]?U[0]:U[1],closed[0]?W[1]:W[0]),len=V.dist(start,stop),c=2*Math.PI*cyl.radius,o=axes.origin||[0,0,0]
     return [put(m,quadSurface(m,[o,V.add(o,V.mul(axes.x,c)),V.add(o,V.add(V.mul(axes.x,c),V.mul(axes.y,len))),V.add(o,V.mul(axes.y,len))],t),t,cmd)]
    }
    const face=planeQuad(m,g,t),x=unit(V.sub(face.q[1],face.q[0])),y=V.cross(face.n,x),o=axes.origin||[0,0,0]
    const q=face.q.map(p=>{const d=V.sub(p,face.q[0]);return V.add(o,V.add(V.mul(axes.x,V.dot(d,x)),V.mul(axes.y,V.dot(d,y))))})
    return [put(m,quadSurface(m,q,t),t,cmd)]
   }
   const {q,n}=planeQuad(m,g,t)
   if(cmd==='VariableOffsetSrf')return [put(m,quadSurface(m,q.map((p,i)=>V.add(p,V.mul(n,args[i+1]))),t),t,cmd)]
   if(cmd==='RebuildUV'){
    const [nu,nv]=args.slice(1)
    if(![nu,nv].every(n=>Number.isInteger(n)&&n>=2&&n<=128))throw Error('Calen entre 2 i 128 controls en cada direcció.')
    const data=t(m.r.NurbsSurface.create(3,false,2,2,nu,nv)),cp=t(data.points());t(data.knotsU()).createUniformKnots(1);t(data.knotsV()).createUniformKnots(1)
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const f=i/(nu-1),h=j/(nv-1);cp.set(i,j,[...lerp(lerp(q[0],q[1],f),lerp(q[3],q[2],f),h),1])}
    return [replace(m,id,data,a)]
   }
   throw Error('Ordre de superfície desconeguda.')
  })
 })
}
