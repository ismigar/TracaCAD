import {regularLoop} from './cad-net-loop.js'
import {subdPayload} from './cad-subd-next-wire.js'
import {owned} from './model.js'
import {V} from './math.js'
import {group,N,O} from './cad-geometry19.js'
import {closestEdge,topologyOf,documentGeometryArchive} from './cad-native17.js'
import {toNewKernel,editorArchive} from './cad-kernel-bridge.js'
import {closestCurveLocation} from './graph-curves.js'
import {bevelNet,meshTopologyForBevel,buildBevelMesh,encodeBevelNet} from './cad-net-bevel.js'
import {facePacking} from './cad-face-pack.js'

const category=group('Malla i SubD')
const chain={type:'netedges',facePick:true,label:'Clica les arestes d’una cadena · Retorn per continuar'}
export const nextSubd={
  MatchSubD:category('Ajusta la posició d’una cadena SubD a una corba',[chain,O('Corba de destinació · MatchLocations=UniformParameters, ClosestPoints o EditPoints')]),
  Bevel:category('Bisella les arestes de malla o SubD',[chain,{...N('Amplada del bisell · OffsetMode=Proportional (0–1) o Absolute'),facePick:true}]),
  PackSubDFaces:category('Agrupa en un atles UV les cares d’una graella SubD',[],1),
}
export function nextSubdOption(cmd,raw){
  const [key,s]=raw.toLowerCase().split('=').map(v=>v.replace(/^_/,''))
  if(cmd==='MatchSubD'){
    if((key==='matchlocations'&&['uniformparameters','closestpoints','editpoints'].includes(s)) ||
      (key==='matchtangents'&&s==='no')||(key==='seamlocation'&&['closestpoint','closestknot'].includes(s)))return {key,value:s}
    throw Error('L’ajust verificat és de posició, amb punts uniformes, més propers o de Greville per a una corba compatible.')
  }
  if(cmd==='Bevel'){
    if(key==='offsetmode'&&['proportional','absolute'].includes(s))return {key,value:s}
    if((key==='segments'&&Number(s)===1)||(key==='straightness'&&Number(s)===1))return {key,value:Number(s)}
    if(key==='weldangle'&&s!==''&&Number.isFinite(Number(s))&&Number(s)>=0&&Number(s)<=180)return {key,value:Number(s)}
    if(key==='keepcreases'&&['yes','no'].includes(s))return {key,value:s}
    if(key==='retainshape'&&s==='yes')return {key,value:s}
    throw Error('Aquest bisell admet un segment recte amb RetainShape=Yes i amplada proporcional o absoluta.')
  }
  throw Error('L’ordre d’empaquetament no té aquesta opció.')
}

const edgeKey=(a,b)=>a<b?a+'/'+b:b+'/'+a
export function pickNetEdge(model,id,p,previous,loop=false){
  if(previous && previous.id!==id)throw Error('Tria arestes del mateix objecte.')
  const net=previous?.net||owned(keep=>{
    const source=topologyOf(model,id,keep);return source.isSubD?source:meshTopologyForBevel(model,id,source)
  })
  const edge=closestEdge(net,p)
  if(!edge)throw Error('No hi ha arestes a la selecció.')
  const picked=previous?.picked||new Map(),key=edgeKey(edge.a,edge.b)
  const set=loop?regularLoop(net,edge):[edge],remove=picked.has(key)
  for(const candidate of set){
    const {a,b}=candidate,edgeId=edgeKey(a,b)
    if(remove)picked.delete(edgeId)
    else picked.set(edgeId,V.dist(p,net.P[a])<=V.dist(p,net.P[b])?[a,b]:[b,a])
  }
  return {id,net,picked,revision:model.revision}
}

export function bevelAmountAt(choice,p,absolute){
  const {net,picked}=choice,[a,b]=picked.values().next().value
  const ab=V.sub(net.P[b],net.P[a]),ab2=V.dot(ab,ab),u=Math.max(0,Math.min(1,V.dot(V.sub(p,net.P[a]),ab)/ab2))
  const base=V.add(net.P[a],V.mul(ab,u)),d=V.sub(p,base)
  let best
  for(const fi of net.edges.get(edgeKey(a,b)).faces){
    const f=net.F[fi]
    const across=(v,other)=>{
      const i=f.indexOf(v),previous=f[(i+f.length-1)%f.length]
      return V.sub(net.P[previous===other?f[(i+1)%f.length]:previous],net.P[v])
    }
    const reach=V.add(V.mul(across(a,b),1-u),V.mul(across(b,a),u))
    const length=Math.hypot(...reach),projected=V.dot(d,reach)/length
    if(length>0&&(!best||projected>best.projected))best={projected,length}
  }
  if(!best||!(best.projected>0))throw Error('Tria un punt a la cara adjacent per donar amplada al bisell.')
  return absolute?best.projected:best.projected/best.length
}

function traceChain(edges){
  const adjacency=new Map()
  for(const [a,b] of edges)for(const [x,y] of [[a,b],[b,a]]){
    if(!adjacency.has(x))adjacency.set(x,[])
    adjacency.get(x).push(y)
    if(adjacency.get(x).length>2)throw Error('La selecció es ramifica. Tria una sola cadena.')
  }
  const ends=[...adjacency.keys()].filter(i=>adjacency.get(i).length===1),[a,b]=edges[0],closed=!ends.length
  if(!closed&&ends.length!==2)throw Error('Les arestes seleccionades han de formar una sola cadena.')
  function walk(start,next){
    const result=[start];let last=start,at=next
    while(at!==undefined && at!==start && result.length<=edges.length){
      result.push(at);const n=adjacency.get(at).find(v=>v!==last);last=at;at=n
    }
    if(result.length!==edges.length+(closed?0:1))throw Error('Les arestes seleccionades estan desconnectades.')
    return result
  }
  if(closed)return {closed,order:walk(a,b)}
  let order=walk(ends[0],adjacency.get(ends[0])[0])
  if(order.indexOf(a)>order.indexOf(b))order=order.reverse()
  return {closed,order}
}

const xyz=({X,Y,Z})=>[X,Y,Z]
const point=([X,Y,Z])=>({X,Y,Z})
function solveInPlace(rows){
  const n=rows.length
  for(let col=0;col<n;col++){
    let pivot=col
    for(let i=col+1;i<n;i++)if(Math.abs(rows[i][col])>Math.abs(rows[pivot][col]))pivot=i
    if(Math.abs(rows[pivot][col])<1e-10)throw Error('Aquesta selecció no admet un ajust de posició estable.')
    ;[rows[col],rows[pivot]]=[rows[pivot],rows[col]]
    const divisor=rows[col][col]
    for(let j=col;j<n+3;j++)rows[col][j]/=divisor
    for(let i=0;i<n;i++)if(i!==col){
      const factor=rows[i][col]
      for(let j=col;j<n+3;j++)rows[i][j]-=factor*rows[col][j]
    }
  }
}

function interpolate(model,geometry,ids,targets,keep){
  const s=toNewKernel(model,geometry,keep),vertices=keep(s.vertices),selected=ids.map(id=>keep(vertices.find(id)))
  if(selected.some(v=>!v))throw Error('La topologia d’origen ha canviat.')
  const base=selected.map(v=>xyz(v.surfacePoint())),controls=selected.map(v=>xyz(v.controlNetPoint)),n=ids.length
  const rows=Array.from({length:n},(_,i)=>[...Array(n).fill(0),...V.sub(targets[i],base[i])])
  // For fixed tags the Catmull–Clark limit is affine in the control points.
  // Probe its x coordinate once per control. Identical coefficients apply on y and z.
  const step=Math.max(1,...controls.map(p=>Math.abs(p[0])))*.25
  for(let i=0;i<n;i++){
    const p=controls[i],v=selected[i]
    v.setControlNetPoint(point([p[0]+step,p[1],p[2]]),true);s.clearEvaluationCache()
    for(let j=0;j<n;j++)rows[j][i]=(selected[j].surfacePoint().X-base[j][0])/step
    v.setControlNetPoint(point(p),true);s.clearEvaluationCache()
  }
  solveInPlace(rows)
  selected.forEach((v,i)=>v.setControlNetPoint(point(V.add(controls[i],rows[i].slice(n))),true))
  s.clearEvaluationCache()
  const tolerance=Math.max(1e-9,Number.EPSILON*256*Math.max(1,...targets.flat().map(Math.abs)))
  if(selected.some((v,i)=>!(V.dist(xyz(v.surfacePoint()),targets[i])<=tolerance)))
    throw Error('L’ajust supera la tolerància de posició.')
  return editorArchive(model,s,keep)
}

function matchTargets(model,id,points,closed,options){
  return model.withObject(id,(original,_a,k)=>{
    if(!(original instanceof model.r.Curve) || !!original.isClosed!==closed)
      throw Error('La corba de destinació i la cadena han de ser totes dues obertes o tancades.')
    const c=k(original.toNurbsCurve()),[lo,hi]=c.domain,n=points.length
    if(!(hi>lo))throw Error('El domini de la corba no té longitud.')
    const mode=options.matchlocations||'uniformparameters'
    if(mode==='closestpoints')return points.map(p=>closestCurveLocation(c,p)[0].p)
    let samples
    if(mode==='editpoints'){
      if(closed||k(c.points()).count!==n)throw Error('Greville requereix una corba oberta amb tants punts de control com vèrtexs seleccionats.')
      samples=points.map((_,i)=>(c.grevilleParameter(i)-lo)/(hi-lo))
    }else samples=points.map((_,i)=>i/(closed?n:n-1))
    if(!closed){
      const direct=V.dist(points[0],c.pointAt(lo))+V.dist(points.at(-1),c.pointAt(hi))
      const backwards=V.dist(points[0],c.pointAt(hi))+V.dist(points.at(-1),c.pointAt(lo))
      if(backwards<direct)samples=samples.reverse()
      return samples.map(u=>c.pointAt(lo+(hi-lo)*u))
    }
    let seam
    if(options.seamlocation==='closestknot'){
      const knots=k(c.knots()),values=Array.from({length:knots.count},(_,i)=>knots.get(i)).filter(t=>t>=lo&&t<hi)
      seam=values.reduce((a,b)=>V.dist(c.pointAt(b),points[0])<V.dist(c.pointAt(a),points[0])?b:a,lo)
    }else seam=closestCurveLocation(c,points[0])[1]
    const at=u=>c.pointAt(lo+(((seam-lo)/(hi-lo)+u)%1+1)%1*(hi-lo))
    const reverse=V.dist(at(-1/n),points[1])<V.dist(at(1/n),points[1])
    return samples.map(u=>at(reverse?-u:u))
  })
}

export function prepareNextSubd(model,cmd,ids,args,options){
  if(cmd==='PackSubDFaces'){
    model.editable(ids)
    const geometry=documentGeometryArchive(model)
    return ids.map(id=>owned(k=>{
      const net=topologyOf(model,id,k),rows=facePacking(net)
      return {id,replace:true,request:{...subdPayload('subd-pack-grid',{rows}),geometry,objectId:id}}
    }))
  }
  const [choice,parameter]=args
  if(!choice?.picked?.size)throw Error('Selecciona almenys una aresta.')
  if(choice.revision!==model.revision)throw Error('La geometria ha canviat des de la selecció.')
  const {id,net}=choice,edges=[...choice.picked.values()],{order,closed}=traceChain(edges)
  model.editable([id])
  if(cmd==='Bevel'){
    const topo=bevelNet(net,edges,parameter,options.offsetmode==='absolute')
    if(net.isSubD){
      if(options.weldangle!==undefined||options.retainshape)throw Error('WeldAngle i RetainShape són opcions de malla.')
      if(net.hard.length||net.soft)throw Error('El bisell SubD verificat requereix una xarxa sense crestes interiors ni pesos suaus.')
      return [{id,replace:true,request:{...subdPayload('subd-bevel-net',encodeBevelNet(net,topo)),geometry:documentGeometryArchive(model),objectId:id}}]
    }
    if(options.keepcreases)throw Error('KeepCreases només correspon als SubD.')
    return [{id,replace:true,mesh:true,ready:buildBevelMesh(model,id,topo,options.weldangle)}]
  }
  if(!net.isSubD || order.length>128)throw Error('L’ajust requereix una cadena SubD de fins a 128 vèrtexs.')
  const vertexIds=order.map(i=>net.vertexIds[i])
  const surface=model.withObject(id,(g,a,k)=>{const s=toNewKernel(model,g,k),v=k(s.vertices);return vertexIds.map(id=>xyz(k(v.find(id)).surfacePoint()))})
  const targets=matchTargets(model,parameter,surface,closed,options)
  const interpolateEncoded=encoded=>owned(k=>interpolate(model,k(model.r.CommonObject.decode(encoded)),vertexIds,targets,k))
  if(!closed)return [{id,replace:true,request:{...subdPayload('subd-corner-vertices',{vertices:[vertexIds[0],vertexIds.at(-1)]}),geometry:documentGeometryArchive(model),objectId:id},finishArchive:interpolateEncoded}]
  return [{id,replace:true,archive:model.withObject(id,(g,_,k)=>interpolate(model,g,vertexIds,targets,k))}]
}
