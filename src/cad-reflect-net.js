import {V} from './math.js'
const key=(a,b)=>a<b?a+'/'+b:b+'/'+a
export const distanceToPlane=(p,plane)=>V.dot(p,plane)+plane[3]
export const mirrored=(p,plane)=>V.sub(p,V.mul(plane.slice(0,3),2*distanceToPlane(p,plane)))
export const projected=(p,plane)=>V.sub(p,V.mul(plane.slice(0,3),distanceToPlane(p,plane)))
const contour=()=>{throw Error('La costura exigeix una sola franja contínua que formi triangles o quadrilàters simètrics.')}
function allocator(all,taken){
 const unused=all.filter(i=>!taken.has(i)).sort((a,b)=>a-b)
 let next=all.reduce((m,i)=>Math.max(m,i),0)
 return ()=>unused.pop()??++next
}
export function reflectNet(net,plane,tolerance){
 const {P,F,edges,vertexIds,faceIds}=net
 if(!net.isSubD||F.some(f=>f.length<3||f.length>4))contour()
 const signed=P.map(p=>distanceToPlane(p,plane)),side=signed.map(d=>Math.abs(d)<=tolerance?0:Math.sign(d))
 const retained=new Map(),flatFaces=[],crossing=new Map(),takenFaces=new Set(),used=new Set()
 for(let i=0;i<F.length;i++){
   const f=F[i],positive=f.filter(j=>side[j]>0),zero=f.filter(j=>side[j]===0),negative=f.filter(j=>side[j]<0)
   if(!positive.length)continue
   if(!negative.length){flatFaces.push(i);takenFaces.add(faceIds[i]);f.forEach(j=>used.add(j));continue}
   const starts=f.map((v,k)=>side[v]>=0&&side[f[(k+f.length-1)%f.length]]<0?k:-1).filter(k=>k>=0)
   if(starts.length!==1)contour()
   const run=[]
   for(let j=starts[0];side[f[j]]>=0;j=(j+1)%f.length)run.push(f[j])
   if(zero.length>2||run.slice(1,-1).some(i=>side[i]===0))contour()
   if(zero.length+2*positive.length<3||zero.length+2*positive.length>4)contour()
   crossing.set(i,run);takenFaces.add(faceIds[i]);run.forEach(j=>used.add(j))
 }
 if(!flatFaces.length&&!crossing.size)throw Error('El costat escollit no té cap cara sencera. Prova Flip o canvia el pla.')
 const takeVertex=allocator(vertexIds,new Set([...used].map(i=>vertexIds[i]))),groups=new Map(),vertices=[],twin=new Map()
 const mark=(type,a,b)=>{groups.set(type+'/'+a,{id:b,primary:true});if(a!==b)groups.set(type+'/'+b,{id:a,primary:false})}
 for(const i of [...used].sort((a,b)=>vertexIds[a]-vertexIds[b])){
   const own=vertexIds[i],copy=side[i]===0?own:takeVertex(),p=side[i]===0?projected(P[i],plane):P[i]
   vertices.push({id:own,p,source:own});if(copy!==own)vertices.push({id:copy,p:mirrored(p,plane),source:own})
   retained.set(i,own);twin.set(own,copy);twin.set(copy,own);mark(2,own,copy)
 }
 const faces=[],takeFace=allocator(faceIds,takenFaces)
 for(const fi of flatFaces.sort((a,b)=>faceIds[a]-faceIds[b])){
   const f=F[fi].map(j=>retained.get(j)),id=faceIds[fi],copy=takeFace()
   faces.push({id,v:f,source:id},{id:copy,v:[f[0],...f.slice(1).reverse()].map(j=>twin.get(j)),source:0});mark(6,id,copy)
 }
 for(const [fi,run] of crossing){
   const id=faceIds[fi],kept=run.map(j=>retained.get(j))
   const back=[...run].reverse().filter(j=>side[j]>0).map(j=>twin.get(retained.get(j)))
   // The reflected corner immediately before the retained run is the first
   // vertex if the run starts clear of the plane. Native per-face UV use this order.
   const ordered=side[run[0]]>0?[back.pop(),...kept,...back]:[...kept,...back]
   faces.push({id,v:ordered,source:id});mark(6,id,id)
 }
 const outputEdges=new Map()
 for(const f of faces)for(let j=0;j<f.v.length;j++){
   const a=f.v[j],b=f.v[(j+1)%f.v.length],k=key(a,b)
   if(!outputEdges.has(k))outputEdges.set(k,{a,b,faces:0})
   outputEdges.get(k).faces++
 }
 const candidate=new Map(),crossKeys=new Set(),existing=[...edges.values()].sort((a,b)=>a.id-b.id)
 for(const e of existing){
   if(side[e.a]>=0&&side[e.b]>=0){
     const [a,b]=e.endpoints.map(i=>retained.get(i))
     if(a!==undefined&&b!==undefined&&outputEdges.has(key(a,b)))candidate.set(e,{a,b})
   }else if(side[e.a]*side[e.b]===-1){
     const p=retained.get(side[e.a]>0?e.a:e.b),other=twin.get(p),k=key(p,other)
     if(p!==undefined&&outputEdges.has(k)){
       if(crossKeys.has(k))contour()
       crossKeys.add(k)
       candidate.set(e,{a:p,b:other})
     }
   }
 }
 const takeEdge=allocator(existing.map(e=>e.id),new Set([...candidate.keys()].map(e=>e.id)))
 for(const [e,{a,b}] of candidate){
   const k=key(a,b),ta=twin.get(a),tb=twin.get(b),other=key(ta,tb),pair=outputEdges.get(other),own=outputEdges.get(k)
   if(!pair||own.id!==undefined||pair.id!==undefined)contour()
   const copy=k===other?e.id:takeEdge()
   Object.assign(own,{id:e.id,a,b,source:e.id});if(own!==pair)Object.assign(pair,{id:copy,a:ta,b:tb,source:e.id})
   mark(4,e.id,copy)
 }
 if([...outputEdges.values()].some(e=>!e.id||e.faces<1||e.faces>2))contour()
 const ordered=vertices.sort((a,b)=>a.id-b.id),vindex=new Map(ordered.map((v,i)=>[v.id,i]))
 const sorted=[...outputEdges.values()].sort((a,b)=>a.id-b.id),index=new Map(sorted.map((e,i)=>[key(e.a,e.b),i+1]))
 return {groups,vertices:ordered.map(v=>[v.id,...v.p,v.source]),edgeList:sorted.map(e=>[e.id,vindex.get(e.a),vindex.get(e.b),e.faces,e.source]),
   panels:faces.sort((a,b)=>a.id-b.id).map(f=>[f.id,f.source,...f.v.map((a,j)=>{
     const b=f.v[(j+1)%f.v.length],k=key(a,b);return index.get(k)*(outputEdges.get(k).a===a?1:-1)
   })])}
}
