import {owned} from './model.js'
import {V} from './math.js'
import {closestCurveLocation,curveLengthMap} from './graph-curves.js'
import {interpolation,curveControlFrame,surfaceControlFrame} from './cad-curve-edit.js'
import {segmentClosest} from './cad-spatial-query.js'
import {morphObject} from './cad-morph-geometry.js'
import {group,H,N,O,P,S,unit,mean,put,replace,lerp,clamp} from './cad-geometry19.js'
const F=group('Corbes, punts i deformació'),hp=H('Corba i punt de la corba'),first=P('Origen'),last=P('Destinació')
const poly={type:'polyline',minimum:3,label:'Vèrtexs del llaç de selecció · Retorn per continuar'}
export const curves19={
 MoveCrv:F('Trasllada un segment d’una polilínia',[H('Segment de polilínia'),first,last]),
 InsertControlPoint:F('Insereix un control al polígon d’una corba NURBS o polilínia',[H('Posició del nou control')]),
 RemoveControlPoint:F('Elimina un control de corba',[H('Control que s’ha d’eliminar')]),
 InsertEditPoint:F('Insereix un punt d’edició sobre una corba NURBS',[hp]),
 InsertLineIntoCrv:F('Substitueix un tram d’una corba oberta per una recta',[hp,P('Segon punt de la corba')]),
 HBar:F('Desplaça una nansa Bézier amb l’extrem fix',[H('Extrem d’una corba Bézier'),P('Nova posició de la nansa')]),
 FixedLengthCrvEdit:F('Reposiciona un vèrtex de polilínia conservant la longitud total',[H('Vèrtex interior'),P('Posició que guia el canvi')]),
 StretchCrv:F('Estira controls de corba dins un rectangle de pantalla',[P('Primera cantonada'),P('Cantonada oposada'),first,last],1),
 StretchCrvLasso:F('Estira els controls de corba envoltats pel llaç',[poly,first,last],1),
 Stretch:F('Estira la part compresa entre dos plans perpendiculars a l’eix',[P('Inici de l’interval'),P('Fi de l’interval'),P('Nou final')],1),
 Maelstrom:F('Deforma al voltant d’un eix amb angle variable segons el radi',[P('Centre del remolí'),N('Radi interior'),N('Radi exterior'),N('Angle en graus')],1),
 ScaleByPlane:F('Escala un model al pla indicat',[P('Origen del pla'),P('Punt de l’eix X'),P('Punt del pla XY'),N('Factor en X'),N('Factor en Y')],1),
 Distribute:F('Distribueix els objectes per separació entre caixes en una direcció',[P('Primer punt de l’eix'),P('Segon punt de l’eix')],3),
 BoundingBoxCPlane:F('Crea la caixa mínima alineada als eixos del pla de construcció',[],1),
 Curvature:F('Mesura la curvatura i crea el cercle osculador',[hp]),
 GCon:F('Comprova posició, tangència i curvatura de dos extrems',[hp,H('Segon extrem de corba')]),
 CrvDeviation:F('Distància màxima i mínima entre dues polilínies sobre segments paral·lels o rectes',[O('Primera corba'),O('Segona corba')]),
 Match:F('Iguala un extrem a l’altre, amb continuïtat per posició o tangent',[hp,H('Extrem de referència'),S('Continuïtat: Position o Tangency')]),
 BlendCrv:F('Crea una corba de connexió amb tangència als extrems',[hp,H('Segona vora o extrem de corba')]),
 ToSubDCrv:F('Genera una corba cúbica uniforme compatible amb subdivisió',[O('Corba de referència'),N('Nombre de controls')]),
 SelSubDCrv:F('Selecciona corbes amb grau, pesos, nusos i extrems compatibles amb subdivisió'),
 MoveUVN:F('Mou el control més proper en el marc UVN local',[H('Control de corba o superfície'),N('Desplaçament U'),N('Desplaçament V'),N('Desplaçament N')]),
 MoveUVNOff:F('Desactiva l’edició UVN'),
}
export const curveVariants={'stretchcrv lasso':'StretchCrvLasso','boundingbox pause cplane':'BoundingBoxCPlane','blendcrv edges':'BlendCrv'}
const xyz=v=>v.slice(0,3).map(a=>a/(v[3]??1))
const closest=(points,p)=>points.map((q,i)=>[i,V.dist(q,p)]).sort((a,b)=>a[1]-b[1])[0][0]
function nearestSegment(ps,p){return ps.slice(1).map((q,i)=>[i,segmentClosest(ps[i],q,p,p)]).sort((a,b)=>a[1].d-b[1].d)[0]}
function curve(m,g){if(!(g instanceof m.r.Curve))throw Error('Tria una corba.');return g}
function linePoints(m,g,t){
 curve(m,g)
 if(!g.isPolyline())throw Error('Aquest mode requereix segments de polilínia.')
 const arr=t(g.tryGetPolyline());if(!arr)throw Error('La corba no és una polilínia.');return Array.from({length:arr.count},(_,i)=>arr.get(i))
}
function weightCurve(m,weights,degree,t){
 if(weights.length<=degree)throw Error('No queden prou controls per al grau de la corba.')
 const g=t(new m.r.NurbsCurve(3,weights.some(p=>p[3]!==1),degree+1,weights.length)),cp=t(g.points());t(g.knots()).createUniformKnots(1)
 weights.forEach((p,i)=>cp.set(i,p));return g
}
function transformObjects(m,ids,xf){
 m.editable(ids)
 return ids.map(id=>m.withObject(id,g=>{if(!g.transform(xf))throw Error('No s’ha pogut transformar l’objecte.');return id}))
}
function pickedCurve(m,g,p,t){
 if(g instanceof m.r.Curve)return g
 if(g instanceof m.r.Brep){const edges=t(g.edges());let best,dist=Infinity;for(let i=0;i<edges.count;i++){const e=t(edges.get(i)),[pt]=closestCurveLocation(e,p),delta=V.dist(pt,p);if(delta<dist){dist=delta;best=e}}if(best)return best}
 throw Error('Tria una vora de polisuperfície o una corba.')
}
function metric(m,g,p){const z=V.dist(p,g.pointAtStart)<=V.dist(p,g.pointAtEnd)?0:1,u=g.domain[z],d=g.tangentAt(u);return {end:z,p:g.pointAt(u),d:V.mul(unit(d),z?1:-1),k:g.curvatureAt(u)}}
function inside(p,loop){let yes=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++){const a=loop[i],b=loop[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes}return yes}
function friendly(m,g,t){
 if(!(g instanceof m.r.NurbsCurve)||g.degree!==3||g.isRational)return false
 const k=t(g.knots()).toList(),distinct=[...new Set(k)]
 if(distinct.length<2)return false
 const step=distinct[1]-distinct[0];if(distinct.slice(1).some((n,i)=>Math.abs(n-distinct[i]-step)>1e-8*step))return false
 if(k.some(z=>z!==k[0]&&z!==k.at(-1)&&k.filter(q=>q===z).length!==1))return false
 if(g.isClosed)return g.isPeriodic
 return g.domain.every(u=>Math.hypot(...g.derivativeAt(u,2)[2])<1e-8*Math.max(1,Math.hypot(...g.derivativeAt(u,1)[1]))/step)
}
export function executeCurves19(m,cmd,ids,args,ax,opts,view,h){
 const r=m.r,tol=m.settings.modelAbsoluteTolerance
 return owned(t=>{
  if(cmd==='MoveUVNOff')return ids
  if(cmd==='SelSubDCrv')return {ids:[...new Set([...ids,...m.entries().filter(e=>e.visible&&!e.locked&&m.withObject(e.id,g=>friendly(m,g,t))).map(e=>e.id)])]}
  if(cmd==='BoundingBoxCPlane'){
   const origin=ax.origin||[0,0,0],basis=[ax.x,ax.y,ax.n],M=t(r.Transform.identity());for(let i=0;i<3;i++){for(let j=0;j<3;j++)M['m'+i+j]=basis[i][j];M['m'+i+'3']=-V.dot(basis[i],origin)}
   const lows=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];for(const id of ids)m.withObject(id,g=>{const copy=t(g.duplicate());if(!copy.transform(M))throw Error('No s’ha pogut portar la geometria al pla.');const box=copy.getBoundingBox();for(let j=0;j<3;j++){lows[j]=Math.min(lows[j],box.min[j]);high[j]=Math.max(high[j],box.max[j])}})
   const inv=t(r.Transform.identity());for(let i=0;i<3;i++){for(let j=0;j<3;j++)inv['m'+i+j]=basis[j][i];inv['m'+i+'3']=origin[i]}
   const size=high.map((x,i)=>x-lows[i]),active=size.map((x,i)=>x>tol?i:-1).filter(i=>i>=0),world=p=>p.reduce((a,v,i)=>V.add(a,V.mul(basis[i],v)),origin)
   if(active.length===0)return [m.make('Point',[world(lows)])]
   if(active.length===1)return [m.make('Line',[world(lows),world(high)])]
   if(active.length===2){const [i,j]=active;const A=lows.slice(),B=lows.slice();A[i]=high[i];B[j]=high[j];return [m.make('Polyline',[lows,A,high,B,lows].map(world))]}
   const b=t(r.Brep.createFromBoundingBox(new r.BoundingBox(lows,high)));b.transform(inv);return [put(m,b,t,cmd)]
  }
  if(cmd==='Distribute'){
   const n=unit(V.sub(args[1],args[0])),center=id=>m.withObject(id,g=>{const b=g.getBoundingBox(),cs=[];for(let i=0;i<8;i++)cs.push(V.dot(n,b.min.map((p,j)=>i&(1<<j)?b.max[j]:p)));return {id,lo:Math.min(...cs),hi:Math.max(...cs)}})
   const rows=ids.map(center).sort((a,b)=>(a.lo+a.hi)-(b.lo+b.hi)),span=rows.at(-1).hi-rows[0].lo,gap=(span-rows.reduce((n,r)=>n+r.hi-r.lo,0))/(rows.length-1);let last=rows[0].hi
   for(const row of rows.slice(1,-1)){const delta=last+gap-row.lo;const v=V.mul(n,delta);transformObjects(m,[row.id],t(r.Transform.translationXYZ(...v)));last=row.hi+delta}
   return ids
  }
  if(cmd.startsWith('StretchCrv')){
   const project=p=>h.screenPoint?.(view,p)||[V.dot(p,ax.x),V.dot(p,ax.y)],window=cmd==='StretchCrv',region=window?args.slice(0,2).map(project):args[0].map(project),map=p=>{const q=project(p);return window?q.every((v,i)=>v>=Math.min(region[0][i],region[1][i])&&v<=Math.max(region[0][i],region[1][i])):inside(q,region)},shift=V.sub(args.at(-1),args.at(-2));let moved=0
   m.editable(ids);for(const id of ids){m.withObject(id,g=>curve(m,g));const cp=m.controlPoints(id);if(!cp.length)throw Error('Cal una corba amb controls editables.');cp.forEach((p,i)=>{if(map(p)){m.setControl(id,i,V.add(p,shift));moved++}})}
   if(!moved)throw Error('La regió no conté cap control.');return ids
  }
  if(cmd==='Stretch'||cmd==='Maelstrom'||cmd==='ScaleByPlane'){
   m.editable(ids);let map
   if(cmd==='Stretch'){const [a,b,c]=args,n=unit(V.sub(b,a)),length=V.dist(b,a),delta=V.sub(c,b);map=p=>V.add(p,V.mul(delta,clamp(V.dot(V.sub(p,a),n)/length,0,1)))}
   if(cmd==='Maelstrom'){const [a,ri,ro,angle]=args;if(ri<0||!(ro>ri))throw Error('Cal un radi exterior superior a l’interior.');map=p=>{const q=V.sub(p,a),height=V.dot(q,ax.n),flat=V.sub(q,V.mul(ax.n,height)),dist=Math.hypot(...flat),alpha=angle*Math.PI/180*(1-clamp((dist-ri)/(ro-ri),0,1)),turn=V.add(V.mul(flat,Math.cos(alpha)),V.mul(V.cross(ax.n,flat),Math.sin(alpha)));return V.add(a,V.add(turn,V.mul(ax.n,height)))}}
   if(cmd==='ScaleByPlane'){const [a,b,c,f,g]=args;if(!f||!g)throw Error('Els factors han de ser diferents de zero.');const x=unit(V.sub(b,a)),n=unit(V.cross(x,V.sub(c,a))),y=V.cross(n,x),xf=t(r.Transform.identity());for(let i=0;i<3;i++){for(let j=0;j<3;j++)xf['m'+i+j]=f*x[i]*x[j]+g*y[i]*y[j]+n[i]*n[j];xf['m'+i+'3']=a[i]-[0,1,2].reduce((s,j)=>s+xf['m'+i+j]*a[j],0)}return transformObjects(m,ids,xf)}
   return ids.map(id=>m.withObject(id,(g,a)=>replace(m,id,morphObject(m,g,map,false,t),a)))
  }
  if(cmd==='CrvDeviation'){
   const [A,B]=args.map(id=>m.withObject(id,g=>linePoints(m,g,t)));if(A.length!==2||B.length!==2)throw Error('El certificat de desviació màxima disponible és per a dos segments rectes.')
   const nearest=segmentClosest(...A,...B),far=Math.max(...A.map(p=>segmentClosest(...B,p,p).d),...B.map(p=>segmentClosest(...A,p,p).d))
   return {message:'Distància mínima '+nearest.d+' · Desviació màxima simètrica '+far+' '+m.units}
  }
  if(cmd==='GCon'||cmd==='Match'||cmd==='BlendCrv'){
   const ends=args.slice(0,2).map(hit=>m.withObject(hit.id,g=>metric(m,cmd==='BlendCrv'?pickedCurve(m,g,hit.p,t):curve(m,g),hit.p))),[a,b]=ends
   if(cmd==='GCon'){const gap=V.dist(a.p,b.p),angle=Math.acos(clamp(-V.dot(a.d,b.d),-1,1)),kd=V.dist(a.k,b.k)
    return {message:'Continuïtat '+(gap>tol?'discontínua':angle>m.settings.modelAngleToleranceRadians?'G0':kd>1e-7?'G1':'G2')+' · Separació '+gap+' · Angle '+angle*180/Math.PI+'° · Diferència de curvatura '+kd}}
   if(cmd==='BlendCrv'){const L=V.dist(a.p,b.p)/3;if(L<=tol*.1)throw Error('Els extrems de la unió són coincidents.');return [put(m,t(r.NurbsCurve.create(false,3,[a.p,V.add(a.p,V.mul(a.d,L)),V.add(b.p,V.mul(b.d,L)),b.p])),t,cmd)]}
   const id=args[0].id,mode=args[2].toLowerCase();if(!['position','tangency'].includes(mode))throw Error('Tria Position o Tangency.');m.editable([id])
   return m.withObject(id,(g,attr)=>{if(g.isClosed)throw Error('Tria una corba oberta.');const c=t(g.toNurbsCurve()),cp=t(c.points()),idx=a.end?cp.count-1:0,ij=a.end?idx-1:1,w=cp.get(idx)[3],neighbor=cp.get(ij),L=V.dist(a.p,xyz(neighbor));cp.set(idx,[...b.p.map(v=>v*w),w]);if(mode==='tangency'){const dest=V.add(b.p,V.mul(b.d,L));cp.set(ij,[...dest.map(v=>v*neighbor[3]),neighbor[3]])}return [replace(m,id,c,attr)]})
  }
  const hit=args[0],id=hit?.id??hit
  return m.withObject(id,(g,attr)=>{
   if(cmd==='MoveUVN'&&g instanceof r.Surface){m.editable([id]);const s=t(g.toNurbsSurface()),cp=t(s.points()),list=[]
    for(let u=0;u<cp.countU;u++)for(let v=0;v<cp.countV;v++)list.push([u,v,cp.get(u,v)])
    const [u,v,raw]=list[closest(list.map(a=>xyz(a[2])),hit.p)],q=xyz(raw),frame=surfaceControlFrame(s,q)
    const next=V.add(q,V.add(V.add(V.mul(frame.x,args[1]),V.mul(frame.y,args[2])),V.mul(frame.n,args[3])))
    cp.set(u,v,[...next.map(x=>x*raw[3]),raw[3]]);return [replace(m,id,s,attr)]
   }
   curve(m,g)
   if(cmd==='Curvature'){const [pt,u]=closestCurveLocation(g,hit.p),k=g.curvatureAt(u),k2=V.dot(k,k);if(k2<=1e-22)return {message:'Curvatura 0 · radi infinit.'};const center=V.add(pt,V.mul(k,1/k2)),normal=unit(V.cross(g.tangentAt(u),k)),c=t(new r.Circle(center,1/Math.sqrt(k2)));const z=[0,0,1],axis=V.cross(z,normal),d=V.dot(z,normal);if(Math.hypot(...axis)>1e-8)c.rotate(Math.acos(clamp(d,-1,1)),unit(axis),center);else if(d<0)c.rotate(Math.PI,[1,0,0],center);return {ids:[put(m,t(c.toNurbsCurve()),t,cmd)],message:'Curvatura '+Math.sqrt(k2)+' · Radi '+1/Math.sqrt(k2)}}
   m.editable([id])
   if(cmd==='InsertLineIntoCrv'){if(g.isClosed)throw Error('Tria una corba oberta.');const ends=[closestCurveLocation(g,hit.p)[1],closestCurveLocation(g,args[1])[1]].sort((a,b)=>a-b),[u,v]=ends,[a,b]=g.domain,poly=t(new r.PolyCurve());if(v-u<1e-10)throw Error('Els dos punts coincideixen.');if(u>a+1e-10)poly.append(t(g.trim(a,u)));poly.append(t(new r.LineCurve(g.pointAt(u),g.pointAt(v))));if(v<b-1e-10)poly.append(t(g.trim(v,b)));return [replace(m,id,poly,attr)]}
   if(cmd==='MoveCrv'||cmd==='FixedLengthCrvEdit'){
    const ps=linePoints(m,g,t),closed=V.dist(ps[0],ps.at(-1))<tol*.01
    if(cmd==='MoveCrv'){const [i]=nearestSegment(ps,hit.p),delta=V.sub(args[2],args[1]);for(const j of [i,i+1])ps[j]=V.add(ps[j],delta);if(closed){if(i===0)ps[ps.length-1]=ps[0];if(i===ps.length-2)ps[0]=ps.at(-1)}}
    else{const i=closest(ps,hit.p);if(i===0||i===ps.length-1)throw Error('Selecciona un vèrtex interior.');const A=ps[i-1],B=ps[i+1],mid=lerp(A,B,.5),u=unit(V.sub(B,A)),L=(V.dist(A,ps[i])+V.dist(B,ps[i]))*.5,c=V.dist(A,B)*.5,h=Math.sqrt(Math.max(0,L*L-c*c)),d=V.sub(args[1],mid),x=V.dot(d,u),y=V.sub(d,V.mul(u,x));if(h<tol||Math.hypot(...y)<tol)throw Error('Tria una direcció no alineada amb el tram.');const v=unit(y),phi=Math.atan2(Math.hypot(...y)/h,x/L);ps[i]=V.add(mid,V.add(V.mul(u,L*Math.cos(phi)),V.mul(v,h*Math.sin(phi))))}
    return [replace(m,id,t(new r.PolylineCurve(ps)),attr)]
   }
   const n=t(g.toNurbsCurve()),cp=t(n.points()),raw=Array.from({length:cp.count},(_,i)=>cp.get(i)),ps=raw.map(xyz)
   if(cmd==='InsertEditPoint'){const [,u]=closestCurveLocation(g,hit.p);if(!t(n.knots()).insertKnot(u,1))throw Error('No es pot afegir un punt d’edició en aquest paràmetre.');return [replace(m,id,n,attr)]}
   if(cmd==='ToSubDCrv'){const count=args[1];if(!Number.isInteger(count)||count<6||count>256)throw Error('Calen de 6 a 256 controls.');const length=curveLengthMap(g),arr=Array.from({length:count},(_,i)=>g.pointAt(length.parameter(length.total*i/(g.isClosed?count:count-1))));if(!g.isClosed){arr[1]=lerp(arr[0],arr[2],1/3);arr[count-2]=lerp(arr.at(-1),arr[count-3],1/3)}const out=t(r.NurbsCurve.create(g.isClosed,3,arr));if(!friendly(m,out,t))throw Error('La reconstrucció no és compatible amb subdivisió.');return [put(m,out,t,cmd)]}
   if(cmd==='HBar'){if(n.isClosed||n.degree<2||n.spanCount!==1)throw Error('Selecciona una corba Bézier oberta.');const end=closest([ps[0],ps.at(-1)],hit.p),i=end?cp.count-2:1,w=raw[i][3];cp.set(i,[...args[1].map(a=>a*w),w]);return [replace(m,id,n,attr)]}
   if(cmd==='MoveUVN'){
    const i=closest(ps,hit.p),frame=curveControlFrame(n,i,ax.n),w=raw[i][3]
    const q=V.add(ps[i],V.add(V.add(V.mul(frame.x,args[1]),V.mul(frame.y,args[2])),V.mul(frame.n,args[3])))
    cp.set(i,[...q.map(a=>a*w),w]);return [replace(m,id,n,attr)]
   }
   if(!['InsertControlPoint','RemoveControlPoint'].includes(cmd))throw Error('Ordre de corba desconeguda.')
   if(n.isPeriodic)throw Error('Aquest mode de control requereix una corba oberta o tancada no periòdica.')
   if(cmd==='InsertControlPoint'){const [i,closest]=nearestSegment(ps,hit.p),w=raw[i][3]+(raw[i+1][3]-raw[i][3])*closest.s;raw.splice(i+1,0,[...hit.p.map(x=>x*w),w])}
   else{const i=closest(ps,hit.p);if(n.isClosed&&(i===0||i===ps.length-1))throw Error('Tria un control diferent de la costura.');raw.splice(i,1)}
   return [replace(m,id,weightCurve(m,raw,n.degree,t),attr)]
  })
 })
}
