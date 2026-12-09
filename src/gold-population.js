import { V } from './math.js'
import { owned } from './model.js'
import { curveSegments } from './cad-intersections.js'
import { engine, generator } from './gh2-random-values.js'
import { withEntity } from './graph-gold-geometry.js'

const between = (range, random) => range[0] + (range[1] - range[0]) * random.double()
const lerp = (a, b, t) => a.map((n,i) => n + (b[i] - n) * t)

function insideLoop(u, v, polygon) {
  let inside = false
  for (let i=0, j=polygon.length-1; i<polygon.length; j=i++) {
    const [x,y] = polygon[i], [sx,sy] = polygon[j]
    if ((y>v)!==(sy>v) && u < x+(sx-x)*(v-y)/(sy-y)) inside = !inside
  }
  return inside
}

// The search rectangle is the UV extent of the outer trim; inner loops cut holes out of that rectangle.
export function faceDomain(face, native, r, keep) {
  if (native.isSurface) return {u:face.domain(0), v:face.domain(1), contains:()=>true}
  const outer = keep(keep(native.outerLoop).to2dCurve())
  const outerCurve = keep(r.CommonObject.decode(outer.encode()))
  const bounds = keep(outerCurve.getBoundingBox()), lo=bounds.min, hi=bounds.max
  const loops = keep(native.loops), polygons=[]
  const tolerance = Math.max(hi[0]-lo[0],hi[1]-lo[1],1e-12)*1e-7
  for(let i=0;i<loops.count;i++) {
    const uv=keep(keep(loops.get(i)).to2dCurve())
    const curve=keep(r.CommonObject.decode(uv.encode()))
    polygons.push(curveSegments(curve,tolerance).map(edge=>edge.p))
  }
  return {u:[lo[0],hi[0]],v:[lo[1],hi[1]],contains:(u,v)=>polygons.reduce((inside,poly)=>inside!==insideLoop(u,v,poly),false)}
}

function distribute(count, fixed, next) {
  const result=[], placed=fixed.slice()
  let precedingDistance=Infinity
  for(let i=1;i<=count;i++) {
    if(!placed.length) {
      const pt=next()
      if(!pt) break
      result.push(pt);placed.push(pt)
      continue
    }
    const trials=Math.max(50, Math.round(Math.sqrt(i+fixed.length)))
    let best, bestDistance=-Infinity
    for(let j=1;j<=trials;j++) {
      if((j>100 && bestDistance>precedingDistance*.9) || (j>50 && bestDistance>precedingDistance*.92) ||
          (j>25 && bestDistance>precedingDistance*.95)) break
      const candidate=next()
      if(!candidate) return result
      let nearest=Infinity
      for(const prior of placed) {
        const d=V.dist(candidate,prior)
        if(d<nearest) nearest=d
        if(nearest<=bestDistance) break
      }
      if(nearest>bestDistance) {best=candidate; bestDistance=nearest}
      if(bestDistance>precedingDistance*1.25) break
    }
    if(!best) break
    placed.push(best);result.push(best);precedingDistance=bestDistance
  }
  return result
}

export function populateGeometry([geometry, amount, seed, initial], p) {
  const n=Number(amount), random=generator(engine(0,Number(seed)))
  if(!Number.isInteger(n)||n<0||n>20000) throw Error('Cal un recompte enter entre 0 i 20.000.')
  const fixed=(initial||[]).filter(item=>item!=null).map(item=> {
    if(item?.kind!=='point') throw Error('Calen punts com a població inicial.')
    return item.p
  })
  const sample=withEntity(geometry,p,(g,r)=>owned(keep=>{
    if(g instanceof r.Curve) return distribute(n,fixed,()=>g.pointAt(between(g.domain,random)))
    if(g instanceof r.Mesh) {
      const fs=keep(g.faces()),vs=keep(g.vertices())
      if(!fs.count)throw Error('La malla no conté cares.')
      return distribute(n,fixed,()=>{
        const [a,b,c,d]=fs.get(Math.floor(random.double()*fs.count))
        const tri=(d!=null && d!==c && random.double()>=.5)?[a,c,d]:[a,b,c]
        const [A,B,C]=tri.map(i=>vs.get(i))
        return lerp(C,lerp(B,A,random.double()),random.double())
      })
    }
    let brep=g
    if(g instanceof r.Extrusion)brep=keep(g.toBrep(true))
    else if(g instanceof r.Surface)brep=keep(r.Brep.createFromSurface(g))
    if(!(brep instanceof r.Brep))throw Error('Cal una corba, una malla o un B-rep per distribuir punts.')
    const k=p.model?.subdKernel
    if(!k)throw Error('Cal el nucli de topologia per mostrejar els contorns de la superfície.')
    const fs=keep(brep.faces()), topology=keep(k.CommonObject.decode(brep.encode())), faces=keep(topology.faces)
    if(!fs.count)throw Error('El B-rep no conté cares.')
    const prepared = Array.from({length:fs.count},(_,i)=>{
      const f=keep(fs.get(i))
      return {f,...faceDomain(f,keep(faces.get(i)),r,keep)}
    })
    return distribute(n,fixed,()=>{
      const part=prepared[Math.floor(random.double()*prepared.length)]
      for(let attempt=0;attempt<=1000;attempt++) {
        const u=between(part.u,random), v=between(part.v,random)
        if(part.contains(u,v))return part.f.pointAt(u,v)
      }
    })
  }))
  return [sample.map(p=>({kind:'point',p}))]
}
