import {V} from './math.js'
import {toNewKernel} from './cad-kernel-bridge.js'
const average=values=>values[0].map((_,j)=>values.reduce((s,v)=>s+v[j],0)/values.length)
const key=(i,j)=>i<j?i+'/'+j:j+'/'+i
function iterate(points,faces){
 const fv=points.map(()=>[]),ve=points.map(()=>[]),edges=new Map(),centers=faces.map(f=>average(f.map(i=>points[i])))
 for(const [j,f] of faces.entries()){
  if(new Set(f).size!==f.length)throw Error('La malla té una cara degenerada.')
  f.forEach((a,i)=>{const b=f[(i+1)%f.length],k=key(a,b);fv[a].push(j);if(!edges.has(k)){const e={a,b,f:[]};edges.set(k,e);ve[a].push(e);ve[b].push(e)}edges.get(k).f.push(j)})
 }
 if([...edges.values()].some(e=>e.f.length>2))throw Error('La malla té arestes no múltiples.')
 const out=points.map((p,i)=>{
  const branches=ve[i],n=branches.length,border=branches.filter(e=>e.f.length===1)
  if(!n)return p
  if(border.length){
   if(border.length!==2)throw Error('Una vora de la malla es ramifica en un vèrtex.')
   const ends=border.map(e=>points[i===e.a?e.b:e.a]);return p.map((u,j)=>(6*u+ends[0][j]+ends[1][j])/8)
  }
  if(fv[i].length!==n||n<3)throw Error('La corona d’un vèrtex no és múltiple.')
  const F=average(fv[i].map(k=>centers[k])),R=average(branches.map(e=>average([points[e.a],points[e.b]])))
  return p.map((u,j)=>(F[j]+2*R[j]+(n-3)*u)/n)
 })
 for(const e of edges.values())e.at=out.push(average([points[e.a],points[e.b],...(e.f.length===2?e.f.map(j=>centers[j]):[])]))-1
 const centerIndexes=centers.map(p=>out.push(p)-1),quads=[]
 for(const [j,row] of faces.entries())row.forEach((a,i)=>quads.push([a,edges.get(key(a,row[(i+1)%row.length])).at,centerIndexes[j],edges.get(key(row[(i+row.length-1)%row.length],a)).at]))
 return [out,quads]
}
export function subdivideMesh19(m,original,level,t){
 const vert=t(original.vertices()),old=t(original.faces()),uv=t(original.textureCoordinates()),color=t(original.vertexColors()),r=m.r
 if(!original.isValid||original.hasCachedTextureCoordinates||[uv.count,color.count].some(n=>n&&n!==vert.count))throw Error('La malla té geometria o canals incomplets que no es poden subdividir.')
 if(m.subdKernel&&toNewKernel(m,original,t).getNgonAndFacesCount()!==old.count)throw Error('Desagrupa els n-gons abans de subdividir la malla.')
 if(old.count*4**level>400000)throw Error('La subdivisió supera 400.000 cares.')
 const seen=new Set();let pts=Array.from({length:vert.count},(_,i)=>{const p=[...vert.get(i)],k=p.join('/');if(seen.has(k))throw Error('La malla té vèrtexs coincidents no soldats. Solda la malla per definir una xarxa de subdivisió única.');seen.add(k)
  if(uv.count)p.push(...uv.get(i));if(color.count){const c=color.get(i);p.push(c.r,c.g,c.b,c.a??255)}return p})
 let f=Array.from({length:old.count},(_,i)=>{const a=old.get(i);return a[2]===a[3]?a.slice(0,3):a})
 for(let j=0;j<level;j++)[pts,f]=iterate(pts,f)
 const mesh=t(new r.Mesh()),v=t(mesh.vertices()),fs=t(mesh.faces()),u=t(mesh.textureCoordinates()),c=t(mesh.vertexColors())
 for(const p of pts){const i=v.add(...p.slice(0,3));v.setPoint3dAt(i,p.slice(0,3));if(uv.count)u.add(p[3],p[4]);if(color.count){const [r,g,b,a]=p.slice(uv.count?5:3).map(x=>Math.max(0,Math.min(255,Math.round(x))));c.add(r,g,b);c.set(i,{r,g,b,a})}}
 for(const row of f)fs.addQuadFace(...row)
 t(mesh.normals()).computeNormals();mesh.compact();if(!mesh.isValid||original.isClosed&&!mesh.isClosed)throw Error('La subdivisió no conserva la topologia de la malla.')
 return mesh
}
