import { contacts } from './kangaroo-contacts.js'
import { V } from './math.js'
import { principal } from './gh2-covariance17.js'

const zero=()=>[0,0,0]
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
// Translational goal projection. Goals see the same predicted positions in each iteration.
export class ParticleSystem {
  constructor(points, masses=[]) {
    if(!points.every(vec))throw Error('Les partícules necessiten coordenades finites.')
    this.points=points.map(p=>p.slice())
    this.velocity=points.map(zero)
    this.masses=points.map((_,i)=>masses[i]??1)
    if(this.masses.some(m=>!(m>0&&Number.isFinite(m))))throw Error('La massa ha de ser positiva.')
  }
  step(goals,{mode='simple',damping=.9,pins=new Set()}={}) {
    if(!['simple','momentum','damped'].includes(mode)||!Number.isFinite(damping))throw Error('Integrador de partícules invàlid.')
    const predictive=mode!=='simple',damped=mode==='damped', p=this.points.map((v,i)=>predictive&&!pins.has(i)?V.add(v,this.velocity[i]):v)
    const sums=p.map(zero),weights=new Float64Array(p.length)
    function add(i,d,w,signed=false) {
      if(!sums[i]||!vec(d)||!Number.isFinite(w)||(!signed&&w<0))throw Error('La restricció de partícules és invàlida.')
      if(!w)return
      for(let axis=0;axis<3;axis++)sums[i][axis]+=d[axis]*w
      weights[i]+=w
    }
    for(const g of goals) {
      const [i,j,h]=g.ids,w=g.weight??1
      if(g.kind==='show')continue
      if (g.kind==='collider') {
        const parts=g.objects.map(indices=>indices.map(k=>p[g.ids[k]]))
        const hit=contacts(parts,g.radii,new Set(g.ignore),w)
        hit.moves.forEach((move,k)=>add(g.ids[k],move,hit.weights[k]))
      }else if (g.kind==='grab') {
        if (!g.line) continue
        const {origin,direction}=g.line
        const offset=point=>V.sub(V.add(origin,V.mul(direction,V.dot(V.sub(point,origin),direction))),point)
        let id=g.selection.get(g.key)
        if (id === undefined) {
          let limit=g.range*g.range
          for(let k=0;k<p.length;k++){
            const delta=offset(p[k]), distance=V.dot(delta,delta)
            if(distance<limit){id=k;limit=distance}
          }
          if(id!==undefined)g.selection.set(g.key,id)
        }
        if(p[id])add(id,offset(p[id]),w)
      }else if(g.kind==='spring'){
        const axis=V.sub(p[j],p[i]),len=Math.hypot(...axis)
        const move=len?V.mul(axis,.5*(1-g.length/len)):zero()
        add(i,move,2*w);add(j,V.mul(move,-1),2*w)
      }else if(g.kind==='angle'){
        const [a,b,c,d]=g.ids
        const u=V.sub(p[b],p[a]),v=V.sub(p[d],p[c]),axis=V.cross(u,v)
        const lu=Math.hypot(...u),lv=Math.hypot(...v),span=Math.hypot(...V.add(u,v))
        if(!lu||!lv||!span)throw Error('Configuració singular de la restricció angular.')
        const angle=Math.atan2(Math.hypot(...axis),V.dot(u,v))
        const scale=.5*Math.sin(angle-g.angle)/span,normal=V.unit(axis)
        const m=V.mul(V.cross(u,normal),lu*scale),n=V.mul(V.cross(normal,v),lv*scale)
        const wu=4*w/lu**3,wv=4*w/lv**3
        add(a,m,wu);add(b,V.mul(m,-1),wu)
        add(c,n,wv);add(d,V.mul(n,-1),wv)
      }else if(g.kind==='equalLength'){
        const count=g.ids.length/2
        const axes=g.ids.slice(0,count).map((a,k)=>V.sub(p[g.ids[k+count]],p[a]))
        const lengths=axes.map(axis=>Math.hypot(...axis))
        if(lengths.includes(0))throw Error('No es pot igualar una línia de longitud zero.')
        const mean=lengths.reduce((sum,d)=>sum+d,0)/count
        for(let k=0;k<count;k++){
          const move=V.mul(axes[k],.5*(1-mean/lengths[k]))
          add(g.ids[k],move,w);add(g.ids[k+count],V.mul(move,-1),w)
        }
      }else if(g.kind==='clampLength'){
        if (!(g.lower>=0 && g.upper>=g.lower)) throw Error('Interval de longitud invàlid.')
        const axis=V.sub(p[j],p[i]), length=Math.hypot(...axis)
        const target=Math.max(g.lower,Math.min(g.upper,length))
        if (length>0 && target!==length) {
          const move=V.mul(axis,.5*(1-target/length))
          add(i,move,w);add(j,V.mul(move,-1),w)
        }
      }else if(g.kind==='soapFilm'){
        const bc=V.sub(p[h],p[j]),ca=V.sub(p[i],p[h])
        const n=V.unit(V.cross(V.sub(p[j],p[i]),bc))
        const a=V.mul(V.cross(bc,n),.5),b=V.mul(V.cross(ca,n),.5)
        add(i,a,w);add(j,b,w);add(h,V.mul(V.add(a,b),-1),w)
      }else if(g.kind==='onPlane'){
        if(!vec(g.normal)||!vec(g.origin)||!Math.hypot(...g.normal))throw Error('Pla de restricció invàlid.')
        const n=V.unit(g.normal)
        for(const id of g.ids)add(id,V.mul(n,-V.dot(n,V.sub(p[id],g.origin))),w)
      }else if(g.kind==='onCurve'||g.kind==='onMesh'){
        for(const id of g.ids)add(id,V.sub(g.closest(p[id]),p[id]),w,true)
      }else if(g.kind==='coLinear'){
        const points=g.ids.map(id=>p[id])
        const origin=points[0], axis=V.unit(V.sub(points.find(point=>V.dist(origin,point)>0)??origin,origin))
        const collinear=points.every(point=>Math.hypot(...V.cross(V.sub(point,origin),axis))<=1.490116119385e-8)
        if(collinear){
          for(const id of g.ids)add(id,zero(),w,true)
        }else{
          const {center,dirs:[direction]}=principal(points)
          for(const id of g.ids){
            const rel=V.sub(p[id],center)
            add(id,V.sub(V.mul(direction,V.dot(rel,direction)),rel),w,true)
          }
        }
      }else if(g.kind==='plasticAnchor'){
        const delta=V.sub(g.target,p[i]),length=Math.hypot(...delta)
        const move=length>g.limit?V.mul(delta,g.limit/length):delta
        if(length>g.limit)for(let axis=0;axis<3;axis++)g.target[axis]=p[i][axis]+move[axis]
        add(i,move,w)
      }else if(g.kind==='anchor')add(i,V.sub(g.target,p[i]),w)
      else if(g.kind==='load')add(i,g.force,w)
      else if(g.kind==='pressure'){
        const move=V.mul(V.cross(V.sub(p[j],p[i]),V.sub(p[h],p[j])),1/6)
        for(const id of g.ids)add(id,move,w,true)
      }else if(g.kind==='coincident'){
        const offset=V.mul(V.sub(p[j],p[i]),0.5)
        add(i,offset,w,true);add(j,V.mul(offset,-1),w,true)
      }else if(g.kind==='floor'){
        p.forEach((point,id)=>{if(point[2]<0)add(id,[0,0,-point[2]],w,true)})
      }else if(g.kind==='frictionFloor'){
        const targets=g.targets??=[]
        g.ids.forEach((id,k)=>{
          const [x,y,z]=p[id]
          if(z>=0){targets[k]=undefined;return}
          const target=targets[k]??=[x,y,0]
          const slide=V.sub(target,[x,y,0])
          const excess=Math.hypot(...slide)-g.limit
          if(excess>0){
            const shift=V.mul(V.unit(slide),excess)
            targets[k]=V.sub(target,shift)
            add(id,[slide[0]-shift[0],slide[1]-shift[1],-z],w,true)
          }else add(id,[slide[0],slide[1],-z],w,true)
        })
      }else if(g.kind==='laplacian'||g.kind==='tangent'){
        const ring=g.ids.slice(1),count=ring.length
        if(!count)continue
        const offsets=ring.map(id=>V.sub(p[id],p[i]))
        let move=V.mul(offsets.reduce(V.add,zero()),.5/count)
        if(g.kind==='tangent'){
          const normal=V.unit(offsets.reduce((n,e,k)=>V.add(n,V.cross(e,offsets[(k+1)%count])),zero()))
          move=V.sub(move,V.mul(normal,V.dot(move,normal)))
        }
        add(i,move,w)
        const reaction=V.mul(move,-1/count)
        for(const id of ring)add(id,reaction,w)
      }else throw Error('Objectiu de partícules desconegut.')
    }
    for(let i=0;i<p.length;i++) {
      if(pins.has(i)){this.velocity[i]=zero();continue}
      const move=sums[i]
      if(!move.some(Boolean)){
        if(!damped)this.velocity[i]=zero()
        else this.velocity[i]=V.mul(this.velocity[i],damping)
        this.points[i]=p[i];continue
      }
      const total=weights[i]+(damped?this.masses[i]:0)
      if(!total)throw Error('Els pesos dels objectius es cancel·len i el moviment és indeterminat.')
      const d=V.mul(move,1/total)
      this.points[i]=V.add(p[i],d)
      if(predictive) {
        const v=V.add(this.velocity[i],d)
        this.velocity[i]=V.mul(v,damped?damping:V.dot(v,d)<0?.9:1)
      }
    }
    return this.points
  }
}
// Embed a one-ring collar around a touched patch so exterior and fully masked control points stay fixed.
export function elasticBrush(data,patch,falloff,strength,tangential,surfaceGoal=null) {
  const {points,neighbors,triangles,adjacent,mask,boundary}=data
  const active=patch.filter(i=>!boundary.has(i)&&mask[i]<1&&neighbors[i].size>1)
  if(!active.length)return []
  const scope=new Set(active)
  for(const i of active)for(const j of neighbors[i])scope.add(j)
  const membranes=surfaceGoal?.kind==='soapFilm'?new Set(active.flatMap(i=>adjacent[i])):new Set()
  for(const face of membranes)for(const j of triangles[face])scope.add(j)
  const ids=[...scope],index=new Map(ids.map((id,i)=>[id,i])),activeSet=new Set(active)
  const system=new ParticleSystem(ids.map(i=>points[i])),pins=new Set(),goals=[]
  for(const [n,i] of ids.entries()) {
    if(!activeSet.has(i))pins.add(n)
    else{
      const ring=[...neighbors[i]]
      if(tangential) {
        const normal=V.unit(adjacent[i].reduce((sum,f)=>{
          const [a,b,c]=triangles[f].map(j=>points[j])
          return V.add(sum,V.cross(V.sub(b,a),V.sub(c,a)))
        },zero()))
        const x=V.unit(V.sub(points[ring[0]],points[i])),y=V.cross(normal,x)
        const angle=j=>{const d=V.sub(points[j],points[i]);return Math.atan2(V.dot(d,y),V.dot(d,x))}
        ring.sort((a,b)=>angle(a)-angle(b))
      }
      if(!surfaceGoal)goals.push({kind:tangential?'tangent':'laplacian',ids:[n,...ring.map(j=>index.get(j))],weight:1})
      else if (surfaceGoal.kind==='onPlane') goals.push({...surfaceGoal,ids:[n],weight:1})
      const mobility=falloff.get(i)*(1-mask[i])
      goals.push({kind:'anchor',ids:[n],target:points[i],weight:2*(1-mobility)/Math.max(.001,mobility)})
    }
    for(const j of neighbors[i])if(scope.has(j)&&j>i) {
      const length=V.dist(points[i],points[j])
      goals.push(surfaceGoal?.kind==='soapFilm'
        ? {kind:'clampLength',ids:[n,index.get(j)],lower:.7*length,upper:1.3*length,weight:.6}
        : {kind:'spring',ids:[n,index.get(j)],length,weight:.15})
    }
  }
  for(const f of membranes)goals.push({kind:'soapFilm',ids:triangles[f].map(i=>index.get(i)),weight:1})
  for(let step=0;step<6;step++)system.step(goals,{mode:'damped',damping:.65,pins})
  return active.flatMap(i=>{
    const delta=V.mul(V.sub(system.points[index.get(i)],points[i]),strength*falloff.get(i)*(1-mask[i]))
    return Math.hypot(...delta)>1e-13?[[i,points[i],delta]]:[]
  })
}
