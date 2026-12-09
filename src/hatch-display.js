// Clip parallel pattern lines against the outer contour and holes using even/odd
// intersections. Dash phase follows the PAT line origin across disjoint spans.
export function hatchStrokes(rings,rows,base=[0,0],rotation=0,scale=1,limit=50000) {
  const segments=[],dots=[]
  let partial=false,work=0
  const sin=Math.sin(rotation),cos=Math.cos(rotation)
  for(const [angle,x,y,dx,dy,...dashes] of rows){
    if(!Number.isFinite(scale)||scale<=0 || !dy){partial=true;continue}
    const u=[Math.cos(angle+rotation),Math.sin(angle+rotation)],n=[-u[1],u[0]]
    const origin=[base[0]+scale*(cos*x-sin*y),base[1]+scale*(sin*x+cos*y)]
    const ringsUV=rings.map(r=>r.map(p=>{const a=p[0]-origin[0],b=p[1]-origin[1];return [a*u[0]+b*u[1],a*n[0]+b*n[1]]}))
    let low=Infinity,high=-Infinity
    for(const ring of ringsUV)for(const [,v] of ring){low=Math.min(low,v);high=Math.max(high,v)}
    const step=dy*scale,from=Math.ceil(Math.min(low/step,high/step)),to=Math.floor(Math.max(low/step,high/step))
    const lengths=dashes.map(v=>v*scale),period=lengths.reduce((total,v)=>total+Math.abs(v),0)
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to-from>limit || (lengths.length && !period)){partial=true;continue}
    for(let i=from;i<=to;i++){
      const height=i*step,cuts=[],shift=i*dx*scale
      for(const ring of ringsUV){
        for(let j=0;j<ring.length;j++){
          const a=ring[j],b=ring[(j+1)%ring.length]
          if((a[1]<=height && height<b[1]) || (b[1]<=height && height<a[1]))
            cuts.push(a[0]+(b[0]-a[0])*(height-a[1])/(b[1]-a[1]))
        }
      }
      cuts.sort((a,b)=>a-b)
      const point=x=>[origin[0]+u[0]*x+n[0]*height,origin[1]+u[1]*x+n[1]*height]
      for(let k=1;k<cuts.length;k+=2){
        const a=cuts[k-1],b=cuts[k]
        if(!(b>a))continue
        if(++work>limit)return {segments,dots,partial:true}
        if(!period){segments.push([point(a),point(b)]);continue}
        const first=Math.floor((a-shift)/period),end=Math.ceil((b-shift)/period)
        if(!Number.isSafeInteger(first)||!Number.isSafeInteger(end))return {segments,dots,partial:true}
        for(let repeat=first;repeat<=end;repeat++){
          let pos=shift+repeat*period
          for(const len of lengths){
            if(++work>limit)return {segments,dots,partial:true}
            const next=pos+Math.abs(len)
            if(!len && pos>=a && pos<=b)dots.push(point(pos))
            if(len>0 && next>a && pos<b)segments.push([point(Math.max(a,pos)),point(Math.min(b,next))])
            pos=next
          }
        }
      }
    }
  }
  return {segments,dots,partial}
}
