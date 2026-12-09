import {ShapeUtils,Vector2} from 'three'
import {V} from './math.js'
import {meshData,meshShape} from './gh2-mesh-data.js'

// Cap a mesh tool only where every opening is planar and strictly outside the
// target. Such a cap cannot introduce an intersection with the target.
export function capExteriorEnds(value,context,bounds) {
  const {vertices,faces}=meshData(value,context),edges=new Map()
  for(const face of faces){
    const corners=face.filter((v,i,a)=>v!=null && (i===0||v!==a[i-1]))
    for(let i=0;i<corners.length;i++){
      const a=corners[i],b=corners[(i+1)%corners.length],key=a<b?a+','+b:b+','+a
      const edge=edges.get(key)
      if(edge){edge.count++;if(edge.count>2)throw Error('El tallador té una aresta no manifold.')}
      else edges.set(key,{a,b,count:1})
    }
  }
  const next=new Map()
  for(const {a,b,count} of edges.values())if(count===1){
    if(next.has(b))throw Error('El contorn obert del tallador es bifurca.')
    next.set(b,a)
  }
  const caps=[], eps=Math.max(1e-10,(context.model?.settings.modelAbsoluteTolerance || .001)*.001)
  const corners=Array.from({length:8},(_,i)=>[0,1,2].map(k=>(i&(1<<k))?bounds.max[k]:bounds.min[k]))
  while(next.size){
    const start=next.keys().next().value,loop=[]
    let i=start
    do{loop.push(i);const j=next.get(i);next.delete(i);i=j
      if(i===undefined)throw Error('El tallador té un contorn incomplet.')
    }while(i!==start)
    if(loop.length<3)throw Error('L’obertura del tallador és degenerada.')
    const pts=loop.map(j=>vertices[j]), origin=pts[0], x=V.unit(V.sub(pts[1],origin))
    let normal=[0,0,0]
    for(let j=1;j<pts.length-1;j++)normal=V.add(normal,V.cross(V.sub(pts[j],origin),V.sub(pts[j+1],origin)))
    if(Math.hypot(...normal)<eps*eps)throw Error('L’obertura no té una àrea definida.')
    normal=V.unit(normal)
    const distance=pt=>V.dot(V.sub(pt,origin),normal), ds=corners.map(distance)
    if(pts.some(p=>Math.abs(distance(p))>eps) || (Math.min(...ds)<=eps && Math.max(...ds)>=-eps))
      throw Error('L’obertura del tallador interseca el domini del sòlid o no és plana.')
    const y=V.cross(normal,x)
    for(const tri of ShapeUtils.triangulateShape(pts.map(v=>new Vector2(V.dot(V.sub(v,origin),x),V.dot(V.sub(v,origin),y))),[])){
      const [a,b,c]=tri.map(k=>loop[k])
      if(V.dot(V.cross(V.sub(vertices[b],vertices[a]),V.sub(vertices[c],vertices[a])),normal)>0)caps.push([a,b,c])
      else caps.push([a,c,b])
    }
  }
  return meshShape({vertices,faces:[...faces,...caps]})
}
