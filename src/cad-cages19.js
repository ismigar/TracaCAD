import {V} from './math.js'
import {morphObject} from './cad-morph-geometry.js'
import {group,O,P,N,put,replace} from './cad-geometry19.js'
const key='tracacad.control-cages.v1',F=group('Gàbies de deformació'),obj=O('Control o aresta d’una gàbia')
export const cages19={
 Cage:F('Crea una xarxa de control tridimensional alineada amb el pla actiu',[P('Primera cantonada'),P('Cantonada oposada'),N('Controls X'),N('Controls Y'),N('Controls Z')]),
 CageEdit:F('Vincula les geometries seleccionades a una gàbia',[obj],1),
 ReleaseFromCage:F('Desvincula els captius seleccionats mantenint la forma',[],1),
 SelControls:F('Selecciona els controls que governen les geometries seleccionades',[],1),
 SelCaptives:F('Selecciona les geometries vinculades a la gàbia',[],1),
 ExtractOriginalCaptives:F('Recupera una còpia de la geometria anterior a la deformació',[],1),
}
const read=m=>JSON.parse(m.documentText(key)||'[]'),save=(m,rows)=>m.documentText(key,JSON.stringify(rows))
const idsOf=c=>[...c.handles,...c.lines.map(e=>e.id)]
function factors(n,v){
 // Bernstein basis also extrapolates outside the reference cage.
 const r=Array(n).fill(0);r[0]=1
 for(let j=1;j<n;j++){for(let i=j;i>0;i--)r[i]=(1-v)*r[i]+v*r[i-1];r[0]*=1-v}
 return r
}
function mapper(c,points){
 const [nx,ny,nz]=c.counts
 return p=>{
  const uv=c.axes.map((n,i)=>V.dot(V.sub(p,c.origin),n)/c.sizes[i]),weights=uv.map((val,i)=>factors(c.counts[i],val)),out=[0,0,0]
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
   const w=weights[0][i]*weights[1][j]*weights[2][k],q=points[(i*ny+j)*nz+k]
   for(let dim=0;dim<3;dim++)out[dim]+=q[dim]*w
  }
  return out
 }
}
export function updateCages(m){
 const data=read(m);if(!data.length)return
 const present=new Set(m.entries().map(e=>e.id));let touched=false
 for(const c of data){
  const lost=c.handles.filter(id=>!present.has(id))
  if(lost.length){
   if(lost.length!==c.handles.length)throw Error('Per eliminar una gàbia selecciona tots els controls, o desfés la supressió.')
   for(const e of c.lines)if(present.has(e.id))m.objects.delete(e.id)
   c.removed=true;touched=true;continue
  }
  const points=c.handles.map(id=>m.withObject(id,g=>{if(!(g instanceof m.r.Point))throw Error('Control de gàbia invàlid.');return g.location}))
  c.captives=c.captives.filter(e=>present.has(e.id))
  if(points.every((p,i)=>V.dist(p,c.last[i])<1e-12))continue
  const map=mapper(c,points)
  for(const l of c.lines){
   if(!present.has(l.id))throw Error('La gàbia ha perdut una aresta; desfés la supressió.')
   m.withObject(l.id,(g,a,t)=>{g.line=t(new m.r.Line(points[l.from],points[l.to]))})
  }
  for(const item of c.captives){
   m.withObject(item.id,(g,a,t)=>{const original=t(m.r.CommonObject.decode(item.original)),out=morphObject(m,original,map,true,t);replace(m,item.id,out,a)})
  }
  c.last=points;touched=true
 }
 if(touched)save(m,data.filter(row=>!row.removed))
}
export function executeCages(m,cmd,ids,args,axes){
 const rows=read(m),selected=new Set(ids)
 if(cmd==='Cage'){
  const [origin,end,...counts]=args,axis=[axes.x,axes.y,axes.n],sizes=axis.map(n=>V.dot(n,V.sub(end,origin)))
  if(sizes.some(n=>Math.abs(n)<=m.settings.modelAbsoluteTolerance)||counts.some(n=>!Number.isInteger(n)||n<2||n>8))throw Error('Cal un volum amb tres dimensions i entre 2 i 8 controls en cada eix.')
  const [nx,ny,nz]=counts,c={origin,axes:axis,sizes,counts,handles:[],lines:[],last:[],captives:[]},index=(i,j,k)=>(i*ny+j)*nz+k
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
   const p=[i/(nx-1),j/(ny-1),k/(nz-1)].reduce((p,u,d)=>V.add(p,V.mul(axis[d],u*sizes[d])),origin)
   c.last.push(p);c.handles.push(m.make('Point',[p]))
  }
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
   const from=index(i,j,k)
   for(const to of [i<nx-1?index(i+1,j,k):-1,j<ny-1?index(i,j+1,k):-1,k<nz-1?index(i,j,k+1):-1])if(to>=0)c.lines.push({id:m.make('Line',[c.last[from],c.last[to]]),from,to})
  }
  rows.push(c);save(m,rows);return c.handles
 }
 if(cmd==='CageEdit'){
  const c=rows.find(c=>idsOf(c).includes(args[0]));if(!c)throw Error('Selecciona un control d’una gàbia creada al document.')
  const [nx,ny,nz]=c.counts
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)for(let k=0;k<nz;k++){
   const p=[i/(nx-1),j/(ny-1),k/(nz-1)].reduce((a,u,d)=>V.add(a,V.mul(c.axes[d],u*c.sizes[d])),c.origin)
   if(V.dist(p,c.last[(i*ny+j)*nz+k])>1e-9)throw Error('Vincula els captius abans de deformar la gàbia.')
  }
  m.editable(ids)
  const all=new Set(rows.flatMap(c=>[...idsOf(c),...c.captives.map(a=>a.id)]))
  for(const id of ids){if(all.has(id))throw Error('La selecció inclou un control o un captiu ja vinculat.');m.withObject(id,(g,a,t)=>{
   if(![m.r.Mesh,m.r.Curve,m.r.Point,m.r.PointCloud,m.r.Surface,m.r.Brep,m.r.Extrusion].some(T=>g instanceof T))throw Error('Aquesta geometria no admet deformació de gàbia.')
   const base=g.encode();c.captives.push({id,original:base})
  })}
  save(m,rows);return ids
 }
 const matches=rows.filter(c=>idsOf(c).some(id=>selected.has(id))||c.captives.some(o=>selected.has(o.id)))
 if(!matches.length)throw Error('La selecció no té una gàbia associada.')
 if(cmd==='SelControls')return {ids:[...new Set(matches.flatMap(c=>c.handles))]}
 if(cmd==='SelCaptives')return {ids:[...new Set(matches.flatMap(c=>c.captives.map(o=>o.id)))]}
 const getCaptives=c=>idsOf(c).some(id=>selected.has(id))?c.captives:c.captives.filter(x=>selected.has(x.id))
 if(cmd==='ReleaseFromCage'){for(const c of matches){const released=new Set(getCaptives(c).map(o=>o.id));c.captives=c.captives.filter(x=>!released.has(x.id))}save(m,rows);return ids}
 return matches.flatMap(c=>getCaptives(c).map(o=>m.withObject(o.id,(g,a,t)=>put(m,t(m.r.CommonObject.decode(o.original)),t,'Captiu original'))))
}
