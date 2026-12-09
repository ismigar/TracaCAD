import { V } from './math.js'
import { owned } from './model.js'
import { withNative } from './graph-curves.js'
import { traceGoldIntersection } from './gold-intersection-trace.js'

const projection = h => h.slice(0,3).map(v => v/h[3])
const box = pts => [0,1,2].map(i => [Math.min(...pts.map(q=>q[i])),Math.max(...pts.map(q=>q[i]))])
const apart = (a,b,tol) => a.some(([min,max],i)=>max+tol<b[i][0] || b[i][1]+tol<min)
const lengths = b => Math.hypot(...b.map(d=>d[1]-d[0]))
const dot = V.dot
const center = v => V.mul(v.reduce((a,p)=>V.add(a,p),[0,0,0]),1/v.length)
function cell(net) {
  const pts=net.flat().map(projection), bounds=box(pts)
  const x=V.sub(projection(net.at(-1)[0]),pts[0]),y=V.sub(projection(net[0].at(-1)),pts[0])
  return {net,pts,bounds,mid:center(pts),dims:[x,y],size:lengths(bounds)}
}
const lerp = (a,b) => a.map((v,i)=>(v+b[i])*.5)
function halves(h) {
  const left=[h[0]],right=[h.at(-1)]
  while(h.length>1) {h=h.slice(1).map((b,i)=>lerp(h[i],b));left.push(h[0]);right.push(h.at(-1))}
  return [left,right.reverse()]
}
const transpose=m=>m[0].map((_,j)=>m.map(row=>row[j]))
function split(c){
  const axis = c.dims.map(v=>Math.hypot(...v))
  const change = axis[0]>axis[1], rows = change?transpose(c.net):c.net, halvesRows=rows.map(halves)
  return [0,1].map(i=>{const out=halvesRows.map(row=>row[i]);return cell(change?transpose(out):out)})
}
function separated(a,b,tol) {
  if(apart(a.bounds,b.bounds,tol)) return true
  const dirs=[V.sub(b.mid,a.mid),V.cross(...a.dims),V.cross(...b.dims),...a.dims.flatMap(u=>b.dims.map(v=>V.cross(u,v)))]
  return dirs.some(d=>{
    const l=Math.hypot(...d)
    if(l<1e-12) return false
    const a1=a.pts.map(p=>dot(p,d)), b1=b.pts.map(p=>dot(p,d))
    return Math.max(...a1)+tol*l<Math.min(...b1) || Math.max(...b1)+tol*l<Math.min(...a1)
  })
}
function certify(a,b,tol,depth,work){
  if(separated(a,b,tol)) return true
  if(depth>=20 || ++work.n>60000) return false
  return a.size>=b.size?split(a).every(q=>certify(q,b,tol,depth+1,work)):split(b).every(q=>certify(a,q,tol,depth+1,work))
}
function patches(s,r,keep) {
  const nurbs=keep(s.toNurbsSurface()), du=nurbs.degree(0),dv=nurbs.degree(1)
  for(const [i,knots,degree] of [[0,keep(nurbs.knotsU()),du],[1,keep(nurbs.knotsV()),dv]]) {
    if(!knots.isClampedStart || !knots.isClampedEnd) return null
    const list=knots.toList(), [lo,hi]=nurbs.domain(i)
    for(const v of new Set(list.filter(v=>v>lo && v<hi))){
      const mult=list.filter(w=>w===v).length
      for(let k=mult;k<degree;k++) if(!knots.insertKnot(v)) return null
    }
  }
  const cp=keep(nurbs.points()),out=[]
  if((cp.countU-1)%du || (cp.countV-1)%dv || cp.countU*cp.countV>64000)return null
  for(let i=0;i+du<cp.countU;i+=du)for(let j=0;j+dv<cp.countV;j+=dv){
    const a=Array.from({length:du+1},(_,u)=>Array.from({length:dv+1},(_,v)=>cp.get(i+u,j+v)))
    if(a.flat().some(h=>!h.every(Number.isFinite)||h[3]<=0))return null
    out.push(cell(a))
  }
  return out
}
function faceData(body,p){
  return withNative(body,p,(g,r)=>owned(keep=>{
    const b= g instanceof r.Brep ? g : keep(r.Brep.tryConvertBrep(g))
    if(!b?.isValid)throw Error('Calen dos B-reps vàlids per a la intersecció.')
    const fs=keep(b.faces()),faces=[]
    for(let i=0;i<fs.count;i++){
      const f=keep(fs.get(i)),bound=keep(f.getBoundingBox())
      faces.push({bounds:[0,1,2].map(i=>[bound.min[i],bound.max[i]]),patches:patches(f,r,keep)})
    }
    return faces
  }))
}

function sphere(g,p) {
  if(g?.op==='Sphere') return {o:g.args[0],r:g.args[1]}
  if(!['Reference','Native','Move','Rotate','Scale'].includes(g?.op))return null
  return withNative(g,p,(body,r)=>owned(t=>{
    if(!(body instanceof r.Brep) || !body.isSolid || t(body.faces()).count!==1)return null
    const k=p.model?.subdKernel
    if(!k)return null
    const newer=t(k.CommonObject.decode(body.encode())),f=t(t(newer.faces).get(0)),[ok,sp]=f.tryGetSphere(1e-8)
    if(!ok)return null
    const o=sp.EquatorialPlane.Origin
    return {o:[o.X,o.Y,o.Z],r:sp.Radius}
  }))
}
function spheres(a,b,tol) {
  const d=V.dist(a.o,b.o)
  if(d>a.r+b.r+tol || d<Math.abs(a.r-b.r)-tol)return [[],[]]
  if(d<=tol)throw Error('Les esferes concèntriques tenen superfícies coincidents dins la tolerància.')
  const n=V.mul(V.sub(b.o,a.o),1/d),t=(a.r*a.r-b.r*b.r+d*d)/(2*d),center=V.add(a.o,V.mul(n,t))
  if(Math.abs(d-a.r-b.r)<=tol || Math.abs(d-Math.abs(a.r-b.r))<=tol) return [[],[{kind:'point',p:center}]]
  const radius=Math.sqrt(Math.max(0,a.r*a.r-t*t)),x=V.unit(V.cross(Math.abs(n[0])<.7?[1,0,0]:[0,1,0],n)),y=V.cross(n,x)
  return [[{kind:'shape',op:'Circle',args:[center,radius],plane:{kind:'plane',origin:center,x,y,n}}],[]]
}

export function intersectGoldBreps([one,two],p) {
  const tol=p.model?.settings.modelAbsoluteTolerance ?? .001
  const s1=sphere(one,p), s2=s1 && sphere(two,p)
  if(s1 && s2)return spheres(s1,s2,tol)
  const first=faceData(one,p),second=faceData(two,p),work={n:0}
  const overlaps=[]
  for(const [ia,a] of first.entries())for(const [ib,b] of second.entries()){
    if(apart(a.bounds,b.bounds,tol)) continue
    if(!a.patches || !b.patches || !a.patches.every(x=>b.patches.every(y=>certify(x,y,tol,0,work))))
      overlaps.push([ia,ib])
  }
  return overlaps.length ? traceGoldIntersection(one,two,p,overlaps,tol) : [[],[]]
}
