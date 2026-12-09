import {mirrorPlanarHoles,mirrorExtrusionHoles} from './cad-mirror-planar-holes.js'
import {owned,nativePlane} from './model.js'
import {V} from './math.js'
import {toSolid,meshFromManifold} from './boolean.js'
import {geometryFor} from './display.js'
import {polyData,planarBrep,mergeFaces} from './cad-polyhedral.js'
import {closestTriangle,triangleTree,segmentClosest} from './cad-spatial-query.js'
import {macroDigest} from './cad-walkabout.js'
import {group,H,N,O,P,S,unit,mean,put,replace,clamp} from './cad-geometry19.js'
const F=group('Volums i funcions de sòlid'),pick=H('Sòlid i punt de l’aresta'),amount=N('Radi o distància'),hole=H('Sòlid, a la vora del forat')
const featureKey='tracacad.solid-features.v1'
export const solids19={
 FilletEdge:F('Arrodoneix una aresta convexa de dues cares planes',[pick,amount]),
 ChamferEdge:F('Xamfrana una aresta convexa de dues cares planes',[pick,amount]),
 BlendEdge:F('Crea una transició amb curvatura contínua entre cares planes',[pick,amount]),
 EditSolidEdge:F('Canvia la mida d’un arrodoniment o xamfrà enregistrat',[pick,amount]),
 Shell:F('Buida el sòlid i obre la cara indicada',[H('Punt sobre la cara que s’ha d’obrir'),N('Gruix interior')]),
 Hydrostatics:F('Desplaçament, centre de carena, superfície mullada i flotació',[O('Sòlid tancat'),N('Altura Z del pla de flotació')]),
 Boolean2Objects:F('Intersecció, unió o diferència de dos sòlids',[O('Primer sòlid'),O('Segon sòlid'),S('Operació: Union, Difference, ReverseDifference o Intersection')]),
 CopyHole:F('Copia un forat enregistrat',[hole,P('Origen'),P('Destinació')]),
 MoveHole:F('Desplaça un forat enregistrat',[hole,P('Origen'),P('Destinació')]),
 MirrorHole:F('Reflecteix forats respecte d’un eix de la cara',[{type:'holeHits',facePick:true,label:'Selecciona les vores dels forats de la mateixa cara i prem Retorn'},P('Inici de l’eix de simetria · Copy=Yes/No'),P('Final de l’eix de simetria')]),
 RotateHole:F('Gira un forat enregistrat',[hole,P('Centre de gir'),N('Angle en graus')]),
 ArrayHole:F('Distribueix un forat en una matriu ortogonal',[hole,N('Nombre X'),N('Nombre Y'),N('Nombre Z'),N('Separació X'),N('Separació Y'),N('Separació Z')]),
 ArrayHolePolar:F('Distribueix un forat al voltant d’un eix',[hole,P('Centre de gir'),N('Nombre total de posicions'),N('Angle total en graus')]),
 RevolvedHole:F('Perfora amb un perfil pla tancat de revolució',[O('Perfil meridià tancat'),P('Inici de l’eix'),P('Final de l’eix'),O('Sòlid a perforar')]),
}
export const solidVariants={'filletedge edit':'EditSolidEdge'}
function checkSolid(s){
 if(!s||s.status()!=='NoError'||s.isEmpty()||!(s.volume()>1e-10))throw Error('Cal un sòlid tancat amb volum positiu.')
 return s
}
const snapshot=g=>g.encode()
const stamp=g=>owned(t=>{
 if(typeof g.vertices!=='function'||typeof g.faces!=='function')return macroDigest(g.encode().data)
 const vs=t(g.vertices()),fs=t(g.faces())
 return macroDigest(JSON.stringify([Array.from({length:vs.count},(_,i)=>vs.get(i)),Array.from({length:fs.count},(_,i)=>fs.get(i))]))
})
export function beforeHole(m,id,cut){
 return m.withObject(id,(g,a)=>{
  const record=JSON.parse(a.getUserString(featureKey)||'null')
  const history=record?.kind==='cuts'&&record.stamp===stamp(g)?record:{kind:'cuts',base:snapshot(g),tools:[]}
  history.tools.push(snapshot(cut))
  return history
 })
}
export function storeFeature(m,id,history){m.withObject(id,(g,a)=>{history.stamp=stamp(g);a.setUserString(featureKey,JSON.stringify(history))})}
function manifoldFor(m,g,manifold,t){
 const id=put(m,g,t,'Volum de càlcul')
 try{return t(checkSolid(toSolid(manifold,geometryFor(m,id))))}finally{m.objects.delete(id)}
}
function polyFaces(m,g,t){
 let data=polyData(m,g,t)
 if(data.mesh)data=mergeFaces(data,null,m.settings.modelAbsoluteTolerance*.1)
 const tol=m.settings.modelAbsoluteTolerance,center=mean(data.pts),edges=new Map(),planes=[]
 for(const loops of data.faces){
  if(loops.length!==1)throw Error('El cos convex no pot tenir forats a les cares.')
  const row=loops[0],ps=row.map(i=>data.pts[i]),origin=ps[0]
  let n=unit(ps.reduce((acc,p,i)=>V.add(acc,V.cross(V.sub(p,origin),V.sub(ps[(i+1)%ps.length],origin))),[0,0,0]))
  if(V.dot(n,V.sub(center,origin))>0)n=V.mul(n,-1)
  if(data.pts.some(p=>V.dot(n,V.sub(p,origin))>tol*.1))throw Error('El cos ha de ser políedric i convex.')
  const face={n,d:V.dot(n,origin),ps},fi=planes.push(face)-1
  row.forEach((a,i)=>{const b=row[(i+1)%row.length],key=a<b?a+'/'+b:b+'/'+a;if(!edges.has(key))edges.set(key,{a:data.pts[a],b:data.pts[b],faces:[]});edges.get(key).faces.push(fi)})
 }
 if([...edges.values()].some(e=>e.faces.length!==2))throw Error('El cos ha de ser tancat i tenir dues cares a cada aresta.')
 return {data,planes,edges:[...edges.values()]}
}
function clip(s,n,p,t){return t(s.trimByPlane(V.mul(n,-1),-V.dot(n,p)))}
function cutsEdge(m,g,s,hit,cmd,amount,t){
 const {planes,edges}=polyFaces(m,g,t),tol=m.settings.modelAbsoluteTolerance
 if(!(amount>tol))throw Error('La mida ha de superar la tolerància del model.')
 const edge=edges.map(e=>[e,segmentClosest(e.a,e.b,hit,hit).d]).sort((a,b)=>a[1]-b[1])[0][0]
 const [f1,f2]=edge.faces.map(i=>planes[i]),a=edge.a,d=V.dot(f1.n,f2.n),phi=Math.acos(clamp(d,-1,1))
 if(phi<1e-5||Math.PI-phi<1e-5)throw Error('Tria una aresta corba convexa formada per dues cares planes diferents.')
 const b1=unit(V.sub(f2.n,V.mul(f1.n,d))),b2=unit(V.sub(f1.n,V.mul(f2.n,d))),bis=unit(V.add(f1.n,f2.n))
 const distance=cmd==='FilletEdge'?amount*Math.tan(phi/2):amount
 const p1=V.sub(a,V.mul(b1,distance)),p2=V.sub(a,V.mul(b2,distance))
 for(const p of [p1,p2])if(planes.some(f=>V.dot(f.n,p)>f.d+tol))throw Error('La mida arriba més enllà de les cares adjacents.')
 let result=s
 if(cmd==='ChamferEdge')result=clip(s,bis,p1,t)
 else if(cmd==='FilletEdge'){
  const center=V.sub(a,V.mul(bis,amount/Math.cos(phi/2))),steps=Math.max(3,Math.ceil(phi/(2*Math.acos(clamp(1-Math.min(.5,tol*.35/amount),-1,1)))))
  if(steps>4096)throw Error('La tolerància del model requereix massa subdivisions.')
  for(let i=1;i<steps;i++){const h=phi*i/steps,n=unit(V.add(V.mul(f1.n,Math.sin(phi-h)),V.mul(f2.n,Math.sin(h))));result=clip(result,n,V.add(center,V.mul(n,amount)),t)}
 }else{
  // Quintic section with zero curvature at both end points. Chord subdivisions
  // obey the control-polygon flatness bound for each Bézier segment.
  const u=V.sub(a,p1),v=V.sub(a,p2),cp=[p1,V.add(p1,V.mul(u,.3)),V.add(p1,V.mul(u,.6)),V.add(p2,V.mul(v,.6)),V.add(p2,V.mul(v,.3)),p2],span=[]
  function flatten(pts,depth){
   if(depth>=16||pts.slice(1,-1).every(p=>segmentClosest(pts[0],pts.at(-1),p,p).d<tol*.35)){span.push(pts.at(-1));return}
   const levels=[pts]
   while(levels.at(-1).length>1){const x=levels.at(-1);levels.push(x.slice(1).map((p,i)=>V.mul(V.add(p,x[i]),.5)))}
   flatten(levels.map(x=>x[0]),depth+1);flatten(levels.map(x=>x.at(-1)).reverse(),depth+1)
  }
  flatten(cp,0);let last=p1
  for(const p of span){let n=unit(V.cross(V.sub(p,last),V.sub(edge.b,edge.a)));if(V.dot(n,bis)<0)n=V.mul(n,-1);result=clip(result,n,p,t);last=p}
 }
 checkSolid(result)
 if(s.volume()-result.volume()<tol**3)throw Error('L’aresta escollida no produeix un canvi de volum mesurable.')
 return result
}
function makeCuts(m,history,manifold,t){
 const base=t(m.r.CommonObject.decode(history.base));let body=manifoldFor(m,base,manifold,t)
 for(const item of history.tools){const cutter=t(m.r.CommonObject.decode(item)),c=manifoldFor(m,cutter,manifold,t),next=t(body.subtract(c));checkSolid(next);if(body.volume()-next.volume()<=m.settings.modelAbsoluteTolerance**3)throw Error('La posició d’un forat no sostreu material.');body=next}
 return meshFromManifold(m,body,t)
}
function withFeatureDisplay(m,geometry,t,inspect){
 const id=put(m,geometry,t,'Geometria de càlcul')
 try{return inspect(triangleTree(geometryFor(m,id)))}finally{m.objects.delete(id)}
}
function mirrorHoles(m,hits,start,end,copy,module,t){
 const id=hits[0]?.id,tol=m.settings.modelAbsoluteTolerance
 if(!id||hits.some(hit=>hit.id!==id))throw Error('Tria forats d’un mateix sòlid.')
 m.editable([id])
 return m.withObject(id,(g,attr)=>{
  const history=JSON.parse(attr.getUserString(featureKey)||'null')
  if(!history && g instanceof m.r.Extrusion)return [replace(m,id,mirrorExtrusionHoles(m,g,hits,start,end,copy,t),attr)]
  if(!history && g instanceof m.r.Brep)return [replace(m,id,mirrorPlanarHoles(m,g,hits,start,end,copy,t),attr)]
  if(history?.kind!=='cuts'||history.stamp!==stamp(g))throw Error('Cal un sòlid amb les perforacions enregistrades.')
  const base=t(m.r.CommonObject.decode(history.base))
  const faces=withFeatureDisplay(m,base,t,tree=>hits.map(hit=>closestTriangle(tree,hit.p)))
  if(faces.some(f=>!f||f.d>tol*4))throw Error('Tria les vores dels forats a la cara original.')
  const {p,triangle}=faces[0],normal=triangle.n
  if(faces.some(f=>Math.abs(V.dot(normal,f.triangle.n))<1-1e-8||Math.abs(V.dot(normal,V.sub(f.p,p)))>tol))
   throw Error('Tots els forats han de pertànyer a la mateixa cara plana.')
  const brep=base instanceof m.r.Extrusion?t(base.toBrep(true)):base
  if(brep instanceof m.r.Brep){
   const table=t(brep.faces())
   if(faces.some(f=>!t(table.get(f.triangle.face)).isPlanar(tol)))throw Error('La cara del forat ha de ser plana.')
  }
  const direction=unit(V.cross(normal,V.sub(end,start)))
  const mirror=t(m.r.Transform.mirror(start,direction))
  const cutters=history.tools.map(item=>t(m.r.CommonObject.decode(item)))
  const winners=hits.map(()=>({index:-1,d:Infinity}))
  cutters.forEach((cutter,index)=>withFeatureDisplay(m,cutter,t,tree=>hits.forEach((hit,j)=>{
   const nearest=closestTriangle(tree,hit.p)
   if(nearest&&nearest.d<winners[j].d)winners[j]={index,d:nearest.d}
  })))
  if(winners.some(w=>w.d>tol*4))throw Error('Clica a la vora de cada forat.')
  const selected=new Set(winners.map(w=>w.index)),reflected=[]
  for(const i of selected){
   const cutter=cutters[i]
   if(!cutter.transform(mirror))throw Error('No s’ha pogut reflectir el tallador.')
   if(cutter instanceof m.r.Brep)cutter.flip()
   reflected.push(snapshot(cutter))
  }
  if(!copy)history.tools=history.tools.filter((_,i)=>!selected.has(i))
  history.tools.push(...reflected)
  const result=makeCuts(m,history,module,t)
  history.stamp=stamp(result);attr.setUserString(featureKey,JSON.stringify(history))
  return [replace(m,id,result,attr)]
 })
}
function editHole(m,hole,args,cmd,ax,module,t){
 return m.withObject(hole.id,(g,a)=>{
  const history=JSON.parse(a.getUserString(featureKey)||'null')
  if(history?.kind!=='cuts'||history.stamp!==stamp(g))throw Error('Selecciona un sòlid amb forats enregistrats a Traça que conservi la geometria de la perforació.')
  const originals=history.tools.map(o=>t(m.r.CommonObject.decode(o)))
  const dots=originals.map(c=>{const b=c.getBoundingBox(),p=hole.p;return Math.hypot(...p.map((x,i)=>Math.max(b.min[i]-x,0,x-b.max[i])))})
  const i=dots.indexOf(Math.min(...dots)),c=originals[i],copied=()=>t(c.duplicate()),extras=[]
  if(cmd==='CopyHole'||cmd==='MoveHole'){const q=copied();q.translate(V.sub(args[1],args[0]));extras.push(q)}
  if(cmd==='RotateHole'){const q=copied();q.rotate(args[1]*Math.PI/180,ax.n,args[0]);extras.push(q)}
  if(cmd==='ArrayHolePolar'){const [center,num,angle]=args;if(!Number.isInteger(num)||num<2||num>256||!angle)throw Error('Calen de 2 a 256 posicions i un angle diferent de zero.');const full=Math.abs(Math.abs(angle)-360)<1e-8;for(let j=1;j<num;j++){const q=copied();q.rotate(angle*Math.PI/180*j/(full?num:num-1),ax.n,center);extras.push(q)}}
  if(cmd==='ArrayHole'){const counts=args.slice(0,3),delta=args.slice(3);if(!counts.every(n=>Number.isInteger(n)&&n>0)||counts.reduce((a,b)=>a*b,1)>256||counts.every(n=>n===1))throw Error('Calen de 2 a 256 forats.');for(let x=0;x<counts[0];x++)for(let y=0;y<counts[1];y++)for(let z=0;z<counts[2];z++)if(x||y||z){const q=copied();q.translate(V.add(V.add(V.mul(ax.x,x*delta[0]),V.mul(ax.y,y*delta[1])),V.mul(ax.n,z*delta[2])));extras.push(q)}}
  if(cmd==='MoveHole'||cmd==='RotateHole')history.tools.splice(i,1)
  history.tools.push(...extras.map(snapshot))
  const mesh=makeCuts(m,history,module,t);history.stamp=stamp(mesh);a.setUserString(featureKey,JSON.stringify(history))
  return [replace(m,hole.id,mesh,a)]
 })
}
export function executeSolids19(m,cmd,ids,args,ax,opt,view,h,module){
 if(!module)throw Error('El nucli de sòlids encara no està carregat.')
 return owned(t=>{
  if(cmd==='MirrorHole')return mirrorHoles(m,args[0],args[1],args[2],opt.copy!=='no',module,t)
  if(['MoveHole','CopyHole','RotateHole','ArrayHole','ArrayHolePolar'].includes(cmd)){m.editable([args[0].id]);return editHole(m,args[0],args.slice(1),cmd,ax,module,t)}
  if(cmd==='Boolean2Objects'){
   const [a,b,op]=args;if(a===b)throw Error('Selecciona dos sòlids diferents.')
   m.editable([a,b]);const A=t(checkSolid(toSolid(module,geometryFor(m,a)))),B=t(checkSolid(toSolid(module,geometryFor(m,b))))
   const fn={union:()=>A.add(B),intersection:()=>A.intersect(B),difference:()=>A.subtract(B),reversedifference:()=>B.subtract(A)}[op.toLowerCase()]
   if(!fn)throw Error('Operació booleana desconeguda.')
   const mesh=meshFromManifold(m,checkSolid(t(fn())),t),out=put(m,mesh,t,cmd);m.remove([a,b]);return [out]
  }
  if(cmd==='RevolvedHole'){
   const [profile,a,b,id]=args;if(profile===id)throw Error('La corba i el sòlid han de ser diferents.')
   return m.withObject(profile,c=>{if(!(c instanceof m.r.Curve)||!c.isClosed||!c.isPlanar(m.settings.modelAbsoluteTolerance))throw Error('Cal un perfil meridià pla tancat.')
    const axis=unit(V.sub(b,a)),n=t(c.tryGetPlane(m.settings.modelAbsoluteTolerance))?.zAxis
    if(!n||Math.abs(V.dot(axis,n))>1e-8||Math.abs(V.dot(n,V.sub(a,c.pointAtStart)))>m.settings.modelAbsoluteTolerance)throw Error('L’eix ha d’estar en el pla del perfil.')
    const rev=t(m.r.RevSurface.create(c,t(new m.r.Line(a,b)),0,2*Math.PI)),body=t(m.r.Brep.createFromRevSurface(rev,false,false))
    if(!body?.isValid||!body.isSolid)throw Error('El perfil no forma un sòlid de revolució.')
    const history=beforeHole(m,id,body),fresh=makeCuts(m,history,module,t);m.editable([id]);return m.withObject(id,(g,at)=>{history.stamp=stamp(fresh);at.setUserString(featureKey,JSON.stringify(history));return [replace(m,id,fresh,at)]})
   })
  }
  const pick=args[0],id=pick?.id??pick
  if(cmd!=='Hydrostatics')m.editable([id])
  return m.withObject(id,(g,a)=>{
   const original=t(checkSolid(toSolid(module,geometryFor(m,id))))
   if(cmd==='Hydrostatics'){
    const z=args[1],wat=t(original.slice(z)),area=wat.area(),low=t(original.trimByPlane([0,0,-1],-z));checkSolid(low)
    if(!(area>m.settings.modelAbsoluteTolerance**2))throw Error('El pla de flotació ha d’intersecar el sòlid.')
    const data=low.getMesh(),p=i=>Array.from(data.vertProperties.slice(i*data.numProp,i*data.numProp+3));let vol=0,centroid=[0,0,0]
    for(let i=0;i<data.triVerts.length;i+=3){const [a,b,c]=Array.from(data.triVerts.slice(i,i+3),p),w=V.dot(a,V.cross(b,c))/6;vol+=w;centroid=V.add(centroid,V.mul(V.add(V.add(a,b),c),w/4))}
    const polys=wat.toPolygons().flat(),span=k=>Math.max(...polys.map(p=>p[k]))-Math.min(...polys.map(p=>p[k]))
    return {message:'Volum desplaçat '+low.volume()+' · Centre de carena '+V.mul(centroid,1/vol).map(n=>n.toFixed(5)).join(', ')+' · Àrea de flotació '+area+' · Superfície mullada '+(low.surfaceArea()-area)+' · Longitud X '+span(0)+' · Mànega Y '+span(1)+' · '+m.units}
   }
   if(cmd==='Shell'){
    const amount=args[1],tol=m.settings.modelAbsoluteTolerance;if(!(amount>tol))throw Error('El gruix ha de ser positiu.')
    const {planes}=polyFaces(m,g,t),f=planes.map((f,i)=>[i,Math.abs(f.d-V.dot(f.n,pick.p))]).sort((a,b)=>a[1]-b[1])[0][0]
    let inner=original;planes.forEach((p,i)=>{if(i!==f)inner=t(inner.trimByPlane(V.mul(p.n,-1),-(p.d-amount)))})
    checkSolid(inner);const result=t(original.subtract(inner));checkSolid(result)
    if(result.volume()>=original.volume()-tol**3)throw Error('El buidatge no deixa una cavitat mesurable.')
    return [replace(m,id,meshFromManifold(m,result,t),a)]
   }
   let source=g,history,solid=original,at=pick.p,name=cmd
   if(cmd==='EditSolidEdge'){
    history=JSON.parse(a.getUserString(featureKey)||'null')
    if(history?.kind!=='edge'||history.stamp!==stamp(g))throw Error('Cal un arrodoniment o xamfrà enregistrat amb la forma conservada.')
    source=t(m.r.CommonObject.decode(history.base));solid=manifoldFor(m,source,module,t);at=history.pick;name=history.command
   }else history={kind:'edge',base:snapshot(g),command:cmd,pick:pick.p}
   const result=cutsEdge(m,source,solid,at,name,args[1],t),mesh=meshFromManifold(m,result,t)
   history.stamp=stamp(mesh);a.setUserString(featureKey,JSON.stringify(history))
   return [replace(m,id,mesh,a)]
  })
 })
}
