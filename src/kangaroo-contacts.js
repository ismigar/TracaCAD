import { V } from './math.js'

const clamp = x => Math.max(0, Math.min(1, x))
function weights(a,b) {
  const u=a[1]?V.sub(a[1],a[0]):[0,0,0], v=b[1]?V.sub(b[1],b[0]):[0,0,0]
  const w=V.sub(a[0],b[0]), A=V.dot(u,u), B=V.dot(u,v), C=V.dot(v,v), D=V.dot(u,w), E=V.dot(v,w)
  const det=A*C-B*B
  let s=det>Number.EPSILON*A*C?clamp((B*E-C*D)/det):0
  let t=C?(B*s+E)/C:0
  if(!C || t<0){t=0;s=A?clamp(-D/A):0}
  else if(t>1){t=1;s=A?clamp((B-D)/A):0}
  return [s,t,V.sub(V.add(w,V.mul(u,s)),V.mul(v,t))]
}
export function contacts(objects,radii,ignore,strength) {
  const moves=objects.flat().map(()=>[0,0,0]), weightsOut=moves.map(()=>0)
  let n=0
  const starts=objects.map(o=>{const start=n;n+=o.length;return start})
  function add(i,param,m) {
    const start=starts[i]
    for(let k=0;k<objects[i].length;k++) {
      const factor=k===0?1-param:param
      moves[start+k]=V.add(moves[start+k],V.mul(m,factor))
      weightsOut[start+k]=strength
    }
  }
  // Sort by the left face of each expanded bounding box. Disjoint cable
  // segments never enter the pairwise closest-point calculation.
  const bounds=objects.map((obj,id)=>({
    id,
    lo:[0,1,2].map(axis=>Math.min(...obj.map(p=>p[axis]))-radii[id]),
    hi:[0,1,2].map(axis=>Math.max(...obj.map(p=>p[axis]))+radii[id])
  })).sort((a,b)=>a.lo[0]-b.lo[0] || a.id-b.id)
  for(let a=0;a<bounds.length;a++)for(let b=a+1;b<bounds.length;b++) {
    const left=bounds[a], right=bounds[b]
    if(right.lo[0]>left.hi[0])break
    if([1,2].some(axis=>left.hi[axis]<right.lo[axis] || right.hi[axis]<left.lo[axis]))continue
    const i=Math.min(left.id,right.id), j=Math.max(left.id,right.id)
    if(ignore.has(i+','+j))continue
    const [s,t,d]=weights(objects[i],objects[j]), len=Math.hypot(...d), depth=radii[i]+radii[j]-len
    if(depth<=0)continue
    if(!len && objects[i].length===1 && objects[j].length===1)throw Error('Dos punts de col·lisió coincideixen i la direcció de separació és indeterminada.')
    const linePair=objects[i].length===2 && objects[j].length===2
    const correction=len?V.mul(d,(linePair?1:.5)*depth/len):[0,0,0]
    add(i,s,correction);add(j,t,V.mul(correction,-1))
  }
  return {moves,weights:weightsOut}
}
