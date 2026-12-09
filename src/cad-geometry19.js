import {V} from './math.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {segmentClosest} from './cad-spatial-query.js'

export const P=label=>({type:'point',label}),N=label=>({type:'number',measure:'factor',label}),H=label=>({type:'hit',label}),O=label=>({type:'object',label}),S=label=>({type:'text',label})
export const group=category=>(label,args=[],min=0)=>[label,category,args,min]
export const unit=a=>{const l=Math.hypot(...a);if(l<1e-12)throw Error('La direcció és indeterminada.');return V.mul(a,1/l)}
export const lerp=(a,b,f)=>V.add(a,V.mul(V.sub(b,a),f))
export const mean=pts=>V.mul(pts.reduce((a,b)=>V.add(a,b),[0,0,0]),1/pts.length)
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export const put=(m,g,t,label,attr=null)=>{
 if(!g?.isValid)throw Error('L’operació produeix una geometria invàlida.')
 return m.checkId(m.objects.add(g,attr??t(m.attr(label))))
}
export function replace(m,id,g,attribute){
 if(!g?.isValid)throw Error('La nova geometria no és vàlida.')
 m.objects.delete(id)
 const result=m.checkId(m.objects.add(g,attribute))
 if(result!==id)throw Error('No s’ha conservat l’identificador original.')
 return result
}
export function surfaceOf(m,g,t){
 if(g instanceof m.r.Surface)return g
 if(g instanceof m.r.Brep&&g.isSurface)return t(t(t(g.faces()).get(0)).duplicateSurface())
 throw Error('Selecciona una superfície d’una sola cara sense retalls.')
}
export function planeQuad(m,g,t){
 const s=surfaceOf(m,g,t),tol=m.settings.modelAbsoluteTolerance
 if(!s.isPlanar(tol/10))throw Error('Aquest cas requereix una cara plana de quatre costats rectes.')
 const U=s.domain(0),W=s.domain(1),q=[s.pointAt(U[0],W[0]),s.pointAt(U[1],W[0]),s.pointAt(U[1],W[1]),s.pointAt(U[0],W[1])]
 const n=unit(V.cross(V.sub(q[1],q[0]),V.sub(q[3],q[0])))
 for(let i=0;i<4;i++){
  const a=q[i],b=q[(i+1)%4]
  if(V.dist(a,b)<=tol)throw Error('La cara té un costat degenerat.')
  for(const f of [.25,.5,.75]){
   const u=i===0?U[0]+(U[1]-U[0])*f:i===1?U[1]:i===2?U[1]-(U[1]-U[0])*f:U[0]
   const v=i===0?W[0]:i===1?W[0]+(W[1]-W[0])*f:i===2?W[1]:W[1]-(W[1]-W[0])*f
   const p=s.pointAt(u,v)
   if(segmentClosest(a,b,p,p).d>tol)throw Error('El contorn de la cara ha de tenir costats rectes.')
  }
 }
 if(q.some((a,i)=>V.dot(n,V.cross(V.sub(q[(i+1)%4],a),V.sub(q[(i+2)%4],q[(i+1)%4])))<=tol*tol))throw Error('Cal una cara quadrangular convexa.')
 return {q,n,s}
}
export function bezierPatch(m,rows,t){
 const a=rows.length,b=rows[0].length,rational=rows.some(row=>row.some(p=>p.length===4&&p[3]!==1))
 const g=t(m.r.NurbsSurface.create(3,rational,a,b,a,b)),cp=t(g.points())
 t(g.knotsU()).createUniformKnots(1);t(g.knotsV()).createUniformKnots(1)
 for(let i=0;i<a;i++)for(let j=0;j<b;j++){const p=rows[i][j],w=p[3]??1;cp.set(i,j,[p[0]*w,p[1]*w,p[2]*w,w])}
 return g
}
export const quadSurface=(m,q,t)=>bezierPatch(m,[[q[0],q[3]],[q[1],q[2]]],t)
export function nativeSurfaceChange(m,s,t,fn){
 const k=m.subdKernel;if(!k)throw Error('Cal el nucli de superfícies.')
 const n=toNewKernel(m,s,t)
 if(!fn(n,k))throw Error('El nucli no ha pogut completar el canvi de superfície.')
 return toEditorKernel(m,n,t)
}
