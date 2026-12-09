import { V } from './math.js'
import { functionAt } from './gh2-functions.js'
import { scalarAt,vectorAt } from './gh2-fields.js'
import { gradientAt } from './gh2-gradient-evaluate.js'
import { histogramGeometry } from './gh2-density-mesh.js'
export function sampling(slice,density){
  if(!slice?.plane||!slice?.x||!slice?.y)throw Error('Cal un rectangle de mostreig.')
  const width=slice.x.max-slice.x.min,height=slice.y.max-slice.y.min,n=Math.max(2,Math.trunc(density))
  if(!Number.isFinite(n)||n>150000)throw Error('La densitat de mostreig és massa gran.')
  const aspect=Math.abs(width/height)
  let nx,ny
  if(width&&height){
    ny=Math.floor(Math.sqrt(n/aspect));nx=Math.floor(Math.sqrt(n/aspect)*aspect)
    while(nx*ny<n){if(nx<ny)nx++;else ny++}
    nx=Math.max(2,nx);ny=Math.max(2,ny)
  }else{nx=width?n:1;ny=height?n:1}
  if(Math.max(2,nx)*Math.max(2,ny)>300000)throw Error('La secció necessita massa mostres.')
  const pos=(u,v)=>V.add(slice.plane.origin,V.add(V.mul(slice.plane.x,slice.x.min+width*u),V.mul(slice.plane.y,slice.y.min+height*v)))
  return {nx,ny,width,height,pos}
}
function remap(g,lo,hi){
  if(!g||!g.autoBounds?.some(Boolean))return g
  const d=g.domain.map((v,i)=>g.autoBounds[i]?(i?hi:lo):v)
  return {...g,domain:d}
}
const colourAt=(g,v)=>g.domain[0]===g.domain[1]?gradientAt({...g,domain:[0,1]},.5):gradientAt(g,v)
export function fieldVectors([field,slice,density,magnitude,gradient]){
  const grid=sampling(slice,density), nx=Math.max(2,grid.nx),ny=Math.max(2,grid.ny),rows=[]
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const p=grid.pos(i/(nx-1),j/(ny-1)),v=vectorAt(field,p),len=Math.hypot(...v)
    if(!Number.isFinite(len))continue
    lo=Math.min(lo,len);hi=Math.max(hi,len);rows.push({p,v,len})
  }
  gradient=remap(gradient,lo,hi)
  return [rows.flatMap(({p,v,len})=>{
    if(len<1e-64)return []
    const c=gradient?colourAt(gradient,len):null
    if(c&&c.a/255<.001)return []
    const direction=magnitude?V.mul(v,functionAt(magnitude,len)/len):v
    if(!direction.every(Number.isFinite)||Math.hypot(...direction)<1e-12)return []
    return [{kind:'vector',v:direction,gh2Meta:{'Display·Anchor':{kind:'point',p},...(c?{'Display·Colour':c}:{})}}]
  })]
}
export function fieldBars([field,slice,density,magnitude,gradient]){
  const {nx,ny,pos,width,height}=sampling(slice,density),samples=[],heights=[]
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const s=scalarAt(field,pos((i+.5)/nx,(j+.5)/ny)),h=magnitude?functionAt(magnitude,s):s
    if(Number.isFinite(s)){lo=Math.min(lo,s);hi=Math.max(hi,s)}
    samples.push(s);heights.push(Math.max(-1e6,Math.min(1e6,h)))
  }
  return [histogramGeometry(slice.plane,slice.x.min,slice.y.min,width/nx,height/ny,nx,ny,heights,samples,remap(gradient,lo,hi))]
}
