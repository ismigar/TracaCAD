import { V } from './math.js'
import { owned } from './model.js'
import { withSurface, withEntity } from './graph-gold-geometry.js'
import { morphSporphSurface } from './gold-sporph-surface.js'
import { morphObject, mapBrep, refitCurve } from './cad-morph-geometry.js'

const clamp = u => Math.min(1, Math.max(0, u))
const size = v => Math.hypot(...v)
const unit = v => {
  const length = size(v)
  if (length < 1e-12) throw Error('La superfície té un marc singular en el punt de deformació.')
  return V.mul(v,1/length)
}
function uvPoint(value) {
  if (value == null) return null
  const q = typeof value === 'string' ? value.trim().split(/\s*,\s*/).map(Number) : (value.p || value)
  if (!Array.isArray(q) || q.length < 2 || !q.slice(0,2).every(Number.isFinite))
    throw Error('El paràmetre de la superfície necessita dues coordenades UV.')
  return q.slice(0,2)
}
const coords = (vector,u,v) => {
  const a = V.dot(u,u), b = V.dot(u,v), c = V.dot(v,v), d = a*c-b*b
  if (!(d > 1e-24)) throw Error('No es pot invertir la parametrització singular de la superfície.')
  const x = V.dot(vector,u), y=V.dot(vector,v)
  return [(x*c-y*b)/d,(y*a-x*b)/d]
}
function patch(s) {
  const domains = [s.domain(0),s.domain(1)]
  const point = (u,v) => s.pointAt(domains[0][0]+u*(domains[0][1]-domains[0][0]),domains[1][0]+v*(domains[1][1]-domains[1][0]))
  const o=point(0,0), a=V.sub(point(1,0),o), b=V.sub(point(0,1),o)
  const scale = Math.max(1,size(a),size(b))
  const grid = Array.from({length:81},(_,i)=>{const u=(i%9)/8, v=Math.floor(i/9)/8; return {u,v,p:point(u,v)}})
  const affine = size(V.cross(a,b))>1e-12 && grid.every(q => V.dist(q.p,V.add(o,V.add(V.mul(a,q.u),V.mul(b,q.v))))<scale*1e-10)
  const tangent = (u,v) => {
    if (affine) return [a,b]
    const du = [clamp(u-1e-6),clamp(u+1e-6)], dv = [clamp(v-1e-6),clamp(v+1e-6)]
    return [V.mul(V.sub(point(du[1],v),point(du[0],v)),1/(du[1]-du[0])),
            V.mul(V.sub(point(u,dv[1]),point(u,dv[0])),1/(dv[1]-dv[0]))]
  }
  const frame = (u,v,flip) => {
    const [du,dv]=tangent(u,v), x=unit(V.mul(du,flip[0])), cross=V.cross(x,V.mul(dv,flip[1]))
    const n=size(cross)>1e-10?unit(cross):unit(V.mul(s.normalAt(domains[0][0]+u*(domains[0][1]-domains[0][0]),domains[1][0]+v*(domains[1][1]-domains[1][0])),flip[0]*flip[1]))
    return {p:point(u,v),x,y:V.cross(n,x),n}
  }
  const projection = q => {
    if (affine) return coords(V.sub(q,o),a,b).map(clamp)
    const first = grid.reduce((a,b)=> V.dist(a.p,q) <= V.dist(b.p,q) ? a : b)
    let {u,v}=first
    for(let i=0;i<32;i++){
      const [x,y]=tangent(u,v), residual=V.sub(q,point(u,v)), [du,dv]=coords(residual,x,y)
      let step=1, nu=u, nv=v
      for(let j=0;j<10;j++){
        nu=clamp(u+du*step);nv=clamp(v+dv*step)
        if(V.dist(q,point(nu,nv)) <= size(residual)+1e-12) break
        step*=.5
      }
      const done = Math.abs(nu-u)+Math.abs(nv-v)<1e-12
      u=nu;v=nv
      if(done) break
    }
    return [u,v]
  }
  const corner = uv => uv ? domains.map(([lo,hi],i)=>uv[i] > (lo+hi)/2) : [false,false]
  return {point,frame,projection,corner,affine,o,a,b}
}

function mapInFrame(from,to,q) {
  const local=V.sub(q,from.p)
  return V.add(to.p,V.add(V.mul(to.x,V.dot(local,from.x)),
    V.add(V.mul(to.y,V.dot(local,from.y)),V.mul(to.n,V.dot(local,from.n)))))
}

export function sporph([g,base,baseUV,target,targetUV,rigid],p) {
  const fixed=uvPoint(baseUV),dest=uvPoint(targetUV)
  return withSurface(base,p,a=>withSurface(target,p,b=>{
    const src=patch(a),tgt=patch(b),f=src.corner(fixed && dest && fixed),t=tgt.corner(fixed && dest && dest)
    const sign=f.map((v,i)=>v===t[i]?1:-1)
    const map=q=>{
      const [u,v]=src.projection(q)
      const first=src.frame(u,v,[1,1]),second=tgt.frame(sign[0]<0?1-u:u,sign[1]<0?1-v:v,sign)
      return mapInFrame(first,second,q)
    }
    if (g?.kind === 'point') return [{kind:'point',p:map(g.p)}]
    return withEntity(g,p,(object,r)=>owned(keep=>{
      const bounds=keep(object.getBoundingBox()), center=V.mul(V.add(bounds.min,bounds.max),.5), scale=Math.max(1,V.dist(bounds.min,bounds.max))
      const affine = src.affine && tgt.affine && (
        (Math.abs(size(src.a)-size(tgt.a)) < 1e-9*scale && Math.abs(size(src.b)-size(tgt.b)) < 1e-9*scale &&
         Math.abs(V.dot(unit(src.a),unit(src.b))) < 1e-9 && Math.abs(V.dot(unit(tgt.a),unit(tgt.b))) < 1e-9) ||
        Array.from({length:8},(_,mask)=>bounds.min.map((a,i)=>mask&(1<<i)?bounds.max[i]:a))
          .every(q=>coords(V.sub(q,src.o),src.a,src.b).every(v=>v>=-1e-12 && v<=1+1e-12))
      )
      let result
      if (rigid || affine) {
        const h=1e-6*scale, middle=map(center)
        let axes = [0,1,2].map(i=>{
          const a=[...center],b=[...center]
          a[i]+=h;b[i]-=h
          return V.mul(V.sub(map(a),map(b)),1/(2*h))
        })
        if (rigid) {
          const x=unit(axes[0]),z=unit(V.cross(x,axes[1]))
          axes=[x,V.cross(z,x),z]
        }
        const xf=keep(r.Transform.identity())
        for(let i=0;i<3;i++){
          for(let j=0;j<3;j++) xf['m'+i+j]=axes[j][i]
          xf['m'+i+3]=middle[i]-axes.reduce((sum,v,j)=>sum+v[i]*center[j],0)
        }
        result=keep(object.duplicate())
        if(!result.transform(xf))throw Error('La geometria no admet la transformació entre superfícies.')
      } else if(object instanceof r.Brep || object instanceof r.Extrusion) {
        const tol=p.model.settings.modelAbsoluteTolerance
        result=mapBrep(p.model,object,map,(c,i,t)=>refitCurve(r,c,map,false,tol*.5,t),
          (s,i,t)=>morphSporphSurface(r,s,map,tol*.5,t),keep)
      } else result=morphObject(p.model,object,map,false,keep)
      if (!result?.isValid) throw Error('El resultat de la deformació entre superfícies és invàlid.')
      return [{kind:'shape',op:'Native',args:[result.encode()],typeName:'Rhino.Geometry.'+result.constructor.name}]
    }))
  }))
}
