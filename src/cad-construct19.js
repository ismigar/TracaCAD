import {owned} from './model.js'
import {V} from './math.js'
import {geometryFor} from './display.js'
import {toSolid,meshFromManifold} from './boolean.js'
import {planarBrep,polyData} from './cad-polyhedral.js'
import {group,H,N,O,P,put,replace,unit,mean,planeQuad,quadSurface,surfaceOf,lerp} from './cad-geometry19.js'
import {segmentClosest} from './cad-spatial-query.js'
const F=group('Construcció i anàlisi geomètrica'),line=O('Corba de tall'),width=N('Distància'),point=P('Punt de la regió'),two=[H('Primera vora superficial'),H('Segona vora superficial')]
export const construct19={
 CurveBoolean:F('Extreu la regió de corbes planes que conté el punt',[point],1),
 CurveBooleanDelete:F('Extreu la regió i elimina les corbes d’entrada',[point],1),
 WireCut:F('Talla un sòlid amb un fil recte perpendicular al pla actiu',[O('Sòlid tancat'),line,P('Punt al costat que es conserva')]),
 CreateSolid:F('Construeix el recinte convex delimitat per cares planes',[P('Punt interior del recinte')],4),
 Clash:F('Localitza interferències i distàncies lliures entre conjunts de sòlids',[{type:'objects',label:'Segon conjunt · Retorn per mesurar'},N('Distància lliure')],1),
 Slab:F('Crea un sòlid per separació lateral i alçada',[O('Corba oberta de segments plans'),P('Costat de l’offset'),width,N('Alçada')]),
 Crv2View:F('Combina dues projeccions poligonals en una única corba espacial',[O('Primera corba plana'),P('Direcció de projecció des de l’origen mundial'),O('Segona corba plana'),P('Segona direcció des de l’origen mundial')]),
 ExtrudeSurfaceToBoundary:F('Extrudeix la cara fins a una frontera plana paral·lela',[O('Cara inicial'),O('Cara límit')]),
 ExtrudeSurfaceTapered:F('Extrusió sòlida de cara quadrangular amb angle de sortida',[O('Cara plana'),N('Alçada signada'),N('Angle de sortida en graus')]),
 MoveUntrimmedEdge:F('Trasllada una vora natural d’una superfície quadrangular',[H('Vora natural'),P('Origen'),P('Destí')]),
 MoveEdge:F('Trasllada una vora de cara quadrangular i estira les veïnes',[H('Vora'),P('Origen'),P('Destí')]),
 FoldFace:F('Doblega una cara plana al voltant d’un eix de plec',[O('Cara plana'),P('Inici de l’eix de plec'),P('Final de l’eix de plec'),N('Angle de plec en graus')]),
 EdgeContinuity:F('Mesura la continuïtat entre dues vores planes i les ressalta',two),
 GlobalEdgeContinuity:F('Avalua posició, tangència i curvatura a les unions planes del B-rep',[],1),
}
export const constructVariants={'curveboolean deleteinput=all':'CurveBooleanDelete','extrudesrf pause toboundary=yes':'ExtrudeSurfaceToBoundary','extrudesrftapered pause solid=yes':'ExtrudeSurfaceTapered'}
const cross2=(a,b)=>a[0]*b[1]-a[1]*b[0],sub2=(a,b)=>[a[0]-b[0],a[1]-b[1]],inside=(p,loop)=>{let yes=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++){const a=loop[i],b=loop[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes}
function points(m,id,t){return m.withObject(id,g=>{if(!(g instanceof m.r.Curve)||!g.isPolyline())throw Error('Cal una corba de segments rectes.');const p=t(g.tryGetPolyline());return Array.from({length:p.count},(_,i)=>p.get(i))})}
function polyline(m,ps,t){return put(m,t(new m.r.PolylineCurve(ps)),t,'Corba resultant')}
function projected(ps,ax,tol){
 const origin=ps[0],uv=p=>[V.dot(V.sub(p,origin),ax.x),V.dot(V.sub(p,origin),ax.y)],world=p=>V.add(origin,V.add(V.mul(ax.x,p[0]),V.mul(ax.y,p[1])))
 if(ps.some(p=>Math.abs(V.dot(ax.n,V.sub(p,origin)))>tol))throw Error('Les corbes han de ser coplanàries i paral·leles al pla actiu.')
 return {uv,world}
}
function boolCurve(m,ids,p,ax,remove,module,t){
 if(ids.length>128)throw Error('Tria com a màxim 128 contorns.')
 const lists=ids.map(id=>points(m,id,t)),tol=m.settings.modelAbsoluteTolerance,proj=projected(lists.flat(),ax,tol),at=proj.uv(p),polys=lists.map(ps=>{
  if(ps.length<4||V.dist(ps[0],ps.at(-1))>tol)throw Error('La booleana regional necessita contorns poligonals tancats.')
  const loop=ps.slice(0,-1).map(proj.uv);if(ps.slice(1).some((z,i)=>segmentClosest(ps[i],z,p,p).d<=tol))throw Error('Tria un punt clarament dins la regió.');return loop
 })
 const hit=polys.map(l=>inside(at,l));if(!hit.some(Boolean))throw Error('El punt no queda dins d’un contorn.')
 const regions=polys.map(l=>t(new module.CrossSection([l],'EvenOdd')));let reg=regions[hit.indexOf(true)]
 for(let i=0;i<regions.length;i++)if(i!==hit.indexOf(true))reg=t(hit[i]?reg.intersect(regions[i]):reg.subtract(regions[i]))
 const component=reg.decompose().map(t).find(c=>c.toPolygons().reduce((v,l)=>v!==inside(at,l),false));if(!component)throw Error('No s’ha identificat una regió tancada.')
 const out=component.toPolygons().map(l=>polyline(m,[...l,l[0]].map(proj.world),t))
 if(remove)m.remove(ids);return out
}
function prism(m,low,high,t){const n=low.length,pts=[...low,...high],faces=[[Array.from({length:n},(_,i)=>n-1-i)],[Array.from({length:n},(_,i)=>n+i)]]
 for(let i=0;i<n;i++){const j=(i+1)%n;faces.push([[i,j,j+n,i+n]])}
 const b=planarBrep(m,{pts,faces},t);if(!b.isSolid)throw Error('El perfil no delimita un sòlid vàlid.');return b
}
function offsetPath(p,dist,closed,tol){
 const n=p.length,sections=[]
 for(let i=0;i<(closed?n:n-1);i++){const a=p[i],v=sub2(p[(i+1)%n],a),L=Math.hypot(...v);if(L<=tol)throw Error('Segment massa curt per a una paral·lela.');const u=v.map(x=>x/L);sections.push({point:[a[0]-u[1]*dist,a[1]+u[0]*dist],u})}
 return p.map((v,i)=>{if(!closed&&i===0)return sections[0].point;if(!closed&&i===n-1){const u=sections.at(-1).u;return [v[0]-u[1]*dist,v[1]+u[0]*dist]}
 const a=sections[(i-1+sections.length)%sections.length],b=sections[i],det=cross2(a.u,b.u);if(Math.abs(det)<1e-10){if(a.u[0]*b.u[0]+a.u[1]*b.u[1]<=0)throw Error('El perfil gira 180 graus.');return b.point}const s=cross2(sub2(b.point,a.point),b.u)/det;return [a.point[0]+s*a.u[0],a.point[1]+s*a.u[1]]})
}
function faceNormal(ps){return unit(ps.reduce((n,p,i)=>V.add(n,V.cross(p,ps[(i+1)%ps.length])),[0,0,0]))}
function makeCell(m,ids,point,t,tol){
 if(ids.length>40)throw Error('Tria com a màxim 40 cares planes per a un recinte.')
 const planes=ids.map(id=>m.withObject(id,g=>{const {q,n}=planeQuad(m,g,t),side=V.dot(n,V.sub(point,q[0]));if(Math.abs(side)<tol)throw Error('Tria un punt interior separat de les cares.');const normal=side<0?n:V.mul(n,-1);return {q,n:normal,d:V.dot(normal,q[0])}})),pts=[]
 for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++)for(let k=j+1;k<planes.length;k++){
  const [a,b,c]=[planes[i],planes[j],planes[k]],x=V.cross(b.n,c.n),y=V.cross(c.n,a.n),z=V.cross(a.n,b.n),det=V.dot(a.n,x);if(Math.abs(det)<1e-10)continue
  const p=V.mul(V.add(V.add(V.mul(x,a.d),V.mul(y,b.d)),V.mul(z,c.d)),1/det)
  if(planes.every(pl=>V.dot(pl.n,p)<=pl.d+tol)&&!pts.some(q=>V.dist(p,q)<=tol))pts.push(p)
 }
 const faces=[]
 for(const {q,n,d} of planes){
  const on=pts.map((p,i)=>Math.abs(V.dot(p,n)-d)<=tol?i:-1).filter(i=>i>=0);if(on.length<3)throw Error('Les cares no tanquen un únic recinte convex.')
  const ctr=mean(on.map(i=>pts[i])),x=unit(V.sub(pts[on[0]],ctr)),y=V.cross(n,x)
  on.sort((a,b)=>Math.atan2(V.dot(V.sub(pts[a],ctr),y),V.dot(V.sub(pts[a],ctr),x))-Math.atan2(V.dot(V.sub(pts[b],ctr),y),V.dot(V.sub(pts[b],ctr),x)))
  const pn=faceNormal(q);if(on.some(i=>q.some((p,j)=>V.dot(pn,V.cross(V.sub(q[(j+1)%4],p),V.sub(pts[i],p)))< -tol*V.dist(q[(j+1)%4],p))))throw Error('La superfície retallada resultant sobrepassa la cara seleccionada.')
  faces.push([on])
 }
 const b=planarBrep(m,{pts,faces},t);if(!b.isSolid)throw Error('El recinte és obert.');return put(m,b,t,'Recinte sòlid')
}
function reconstruct(m,args,t,tol){
 const [id1,norm1,id2,norm2]=args,n=unit(norm1),q=unit(norm2),e=unit(V.cross(n,q)),list=[points(m,id1,t),points(m,id2,t)],ns=[n,q]
 const projected=list.map((ps,k)=>{
  if(ps.some(p=>Math.abs(V.dot(ns[k],V.sub(p,ps[0])))>tol))throw Error('La direcció indicada no és normal al pla de la projecció.')
  let rows=ps.map(p=>[V.dot(e,p),p]);if(rows[0][0]>rows.at(-1)[0])rows.reverse()
  if(rows.slice(1).some((v,i)=>v[0]-rows[i][0]<=tol))throw Error('Les projeccions han de ser monòtones en el seu eix comú.')
  return rows
 })
 const [a,b]=projected;if(Math.abs(a[0][0]-b[0][0])>tol||Math.abs(a.at(-1)[0]-b.at(-1)[0])>tol)throw Error('Els extrems de les projeccions no comparteixen el mateix interval.')
 const sample=(rows,s)=>{let i=1;while(i<rows.length-1&&rows[i][0]<s)i++;return lerp(rows[i-1][1],rows[i][1],(s-rows[i-1][0])/(rows[i][0]-rows[i-1][0]))}
 const levels=[...new Set([...a,...b].map(v=>v[0]))].sort((x,y)=>x-y),pts=levels.map(s=>{const p=sample(a,s),z=sample(b,s),v=V.sub(z,p),det=V.dot(e,V.cross(n,q)),h=V.dot(e,V.cross(v,q))/det;return V.add(p,V.mul(n,h))})
 return polyline(m,pts,t)
}
function edgeOn(q,p){let best=null,d=Infinity;for(let i=0;i<q.length;i++){const n=segmentClosest(q[i],q[(i+1)%q.length],p,p).d;if(n<d){best=i;d=n}}return best}
function checks(m,cmd,ids,args,t,tol){
 const rows=[]
 if(cmd==='EdgeContinuity'){
  const [a,b]=args.map(h=>m.withObject(h.id,g=>{const face=planeQuad(m,g,t),i=edgeOn(face.q,h.p);return {p:[face.q[i],face.q[(i+1)%4]],n:face.n}}))
  const d=(p,row)=>segmentClosest(row[0],row[1],p,p).d,sep=Math.max(...a.p.map(p=>d(p,b.p)),...b.p.map(p=>d(p,a.p)));rows.push({p:a.p,d:sep,angle:Math.acos(Math.min(1,Math.abs(V.dot(a.n,b.n))))})
 }else for(const id of ids)m.withObject(id,g=>{const d=polyData(m,g,t),edges=new Map();if(d.mesh)throw Error('Selecciona una polisuperfície plana amb vores rectes.')
  for(const loops of d.faces){const n=faceNormal(loops[0].map(i=>d.pts[i]));for(const ring of loops)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],key=[Math.min(a,b),Math.max(a,b)].join('/');if(!edges.has(key))edges.set(key,[]);edges.get(key).push({n,p:[d.pts[a],d.pts[b]]})}}
  for(const uses of edges.values())if(uses.length===2)rows.push({p:uses[0].p,d:0,angle:Math.acos(Math.min(1,Math.abs(V.dot(uses[0].n,uses[1].n))))})
 })
 if(!rows.length)throw Error('No hi ha cap parell de vores per avaluar.')
 const angle=m.settings.modelAngleToleranceRadians,pass=rows.filter(r=>r.d<=tol&&r.angle<=angle).length
 return {rows:rows.map(r=>({points:r.p,color:r.d<=tol&&r.angle<=angle?'#30a84e':'#de503e'})),message:'Vores avaluades '+rows.length+' · Passa G0 '+rows.filter(r=>r.d<=tol).length+' · Passa G1 i G2 '+pass+' · Separació màxima '+Math.max(...rows.map(r=>r.d)).toPrecision(7)+' · Angle màxim '+(Math.max(...rows.map(r=>r.angle))*180/Math.PI).toPrecision(6)+'°'}
}
export function executeConstruct19(m,cmd,ids,args,ax,opts,view,h,module){
 return owned(t=>{const tol=m.settings.modelAbsoluteTolerance
  if(cmd.startsWith('CurveBoolean'))return boolCurve(m,ids,args[0],ax,cmd.endsWith('Delete'),module,t)
  if(cmd==='CreateSolid')return [makeCell(m,ids,args[0],t,tol)]
  if(cmd==='Crv2View')return [reconstruct(m,args,t,tol)]
  if(cmd==='EdgeContinuity'||cmd==='GlobalEdgeContinuity'){const v=checks(m,cmd,ids,args,t,tol),views=h.rui18?.().views;if(views){views.edgeContinuity19={revision:m.revision,doc:m.doc,paths:v.rows};views.draw()}return {message:v.message}}
  if(cmd==='Clash'){
   const [other,distance]=args;if(!Number.isFinite(distance)||distance<0||!ids.length||!other.length||ids.some(id=>other.includes(id)))throw Error('Calen dos conjunts diferents i una distància lliure no negativa.')
   const solids=new Map([...new Set([...ids,...other])].map(id=>[id,t(toSolid(module,geometryFor(m,id)))])),matches=new Set(),log=[]
   for(const i of ids)for(const j of other){const a=solids.get(i),b=solids.get(j),cut=t(a.intersect(b)),vol=cut.volume(),gap=vol>tol**3?0:a.minGap(b,Math.max(distance,tol));if(vol>tol**3||gap<distance||!distance&&gap<tol){matches.add(i);matches.add(j);log.push(i.slice(0,8)+'/'+j.slice(0,8)+' '+gap.toPrecision(5)+' '+m.units+', volum '+vol.toPrecision(5))}}
   return {ids:[...matches],message:log.length+' parells en conflicte'+(log.length?' · '+log.join(' · '):'')}
  }
  if(cmd==='WireCut'){
   const [id,wire,side]=args,ps=points(m,wire,t);if(ps.length!==2)throw Error('El fil de tall ha de ser recte.')
   let n=unit(V.cross(V.sub(ps[1],ps[0]),ax.n));const sign=V.dot(n,V.sub(side,ps[0]));if(Math.abs(sign)<=tol)throw Error('Tria una peça lluny del pla de tall.');if(sign<0)n=V.mul(n,-1)
   m.editable([id]);const old=t(toSolid(module,geometryFor(m,id))),kept=t(old.trimByPlane(n,V.dot(n,ps[0])));if(kept.isEmpty()||old.volume()-kept.volume()<=tol**3||kept.volume()<=tol**3)throw Error('El fil no divideix el volum en dues peces.')
   return m.withObject(id,(g,a)=>[replace(m,id,meshFromManifold(m,kept,t),a)])
  }
  if(cmd==='Slab'){
   const [id,side,offset,height]=args,ps=points(m,id,t),{uv,world}=projected(ps,ax,tol);if(!(offset>tol)||Math.abs(height)<=tol||V.dist(ps[0],ps.at(-1))<=tol)throw Error('Indica una polilínia oberta, un gruix positiu i una alçada diferent de zero.')
   const a=ps.map(uv),p=uv(side),i=edgeOn(ps,side),cut=i===ps.length-1?0:i,sign=Math.sign(cross2(sub2(a[cut+1],a[cut]),sub2(p,a[cut])));if(!sign)throw Error('Indica el costat de la paral·lela.')
   let base=[...a,...offsetPath(a,sign*offset,false,tol).reverse()].map(world);if(V.dot(faceNormal(base),V.mul(ax.n,height))<0)base.reverse()
   const top=base.map(p=>V.add(p,V.mul(ax.n,height)));return [put(m,prism(m,base,top,t),t,'Llosa')]
  }
  if(cmd==='MoveEdge'||cmd==='MoveUntrimmedEdge'){const [hit,a,b]=args,id=hit.id,delta=V.sub(b,a);m.editable([id]);return m.withObject(id,(g,attr)=>{const {q}=planeQuad(m,g,t),i=edgeOn(q,hit.p),next=q.map((p,j)=>j===i||j===(i+1)%4?V.add(p,delta):p);return [replace(m,id,quadSurface(m,next,t),attr)]})}
  if(cmd==='FoldFace'){
   const [id,a,b,deg]=args
   if(!Number.isFinite(deg))throw Error('Cal un angle de plec finit.')
   const axis=unit(V.sub(b,a)),rad=deg*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
   const rot=p=>{const v=V.sub(p,a),d=V.dot(axis,v),cr=V.cross(axis,v);return V.add(a,V.add(V.add(V.mul(v,c),V.mul(cr,s)),V.mul(axis,d*(1-c))))}
   m.editable([id])
   return m.withObject(id,(g,attr)=>{const {q}=planeQuad(m,g,t);return [replace(m,id,quadSurface(m,q.map(rot),t),attr)]})
  }
  if(cmd==='ExtrudeSurfaceToBoundary'){
   const [first,second]=args,A=m.withObject(first,g=>planeQuad(m,g,t)),B=m.withObject(second,g=>planeQuad(m,g,t))
   if(Math.abs(V.dot(A.n,B.n))<1-1e-9)throw Error('La frontera ha de ser plana i paral·lela a la cara inicial.')
   const dir=V.mul(A.n,V.dot(A.n,V.sub(B.q[0],A.q[0]))),target=A.q.map(p=>V.add(p,dir)),pn=faceNormal(B.q)
   if(Math.hypot(...dir)<=tol||target.some(p=>B.q.some((a,i)=>V.dot(pn,V.cross(V.sub(B.q[(i+1)%4],a),V.sub(p,a)))< -tol*V.dist(a,B.q[(i+1)%4]))))throw Error('El perfil no hi cap dins la frontera.')
   const base=A.q.slice();if(V.dot(faceNormal(base),dir)<0)base.reverse();return [put(m,prism(m,base,base.map(p=>V.add(p,dir)),t),t,'Extrusió fins a frontera')]
  }
  if(cmd==='ExtrudeSurfaceTapered'){
   const [id,height,beta]=args;if(Math.abs(beta)>=89.9||Math.abs(height)<=tol)throw Error('Cal alçada i un angle entre −89,9 i 89,9 graus.')
   const a=m.withObject(id,g=>planeQuad(m,g,t)),n=a.n,x=unit(V.sub(a.q[1],a.q[0])),y=V.cross(n,x),pr=projected(a.q,{x,y,n},tol),p=a.q.map(pr.uv),off=Math.tan(beta*Math.PI/180)*height,z=V.mul(n,height)
   const b=offsetPath(p,off,true,tol).map(pr.world).map(p=>V.add(p,z));if(V.dot(faceNormal(b),n)<0||b.some((v,i)=>V.dot(n,V.cross(V.sub(b[(i+1)%4],v),V.sub(b[(i+2)%4],b[(i+1)%4])))<=tol*tol))throw Error('El perfil de sortida col·lapsa.')
   const low=a.q.slice();if(height<0){low.reverse();b.reverse()}return [put(m,prism(m,low,b,t),t,'Extrusió cònica')]
  }
  throw Error('Ordre de construcció desconeguda.')
 })
}
