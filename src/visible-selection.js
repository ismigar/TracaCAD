import {sectionPolygon} from './viewport-clipping.js'
import {Matrix4,Vector4} from 'three'

export class SelectionHistory {
  constructor(){this.clear()}
  clear(){this.back=[];this.forward=[]}
  record(ids){this.back.push([...ids]);if(this.back.length>128)this.back.shift();this.forward=[]}
  restore(redo,current){
    const from=redo?this.forward:this.back,to=redo?this.back:this.forward
    if(!from.length)return null
    to.push([...current]);return from.pop()
  }
}
// Clip to the homogeneous view volume before perspective division, including triangles crossing the eye.
function clip(poly){
  for(const [a,s] of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]){
    if(!poly.length)break
    const out=[]
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const p=poly[j],q=poly[i],u=p[3]+s*p[a],v=q[3]+s*q[a]
      if((u>=0)!==(v>=0))out.push(p.map((x,k)=>x+(q[k]-x)*u/(u-v)))
      if(v>=0)out.push(q)
    }
    poly=out
  }
  return poly
}
export function visibleInRect(items,camera,width,height,start,end,planesFor = () => []) {
  const x0=Math.max(0,Math.floor(Math.min(start[0],end[0]))),y0=Math.max(0,Math.floor(Math.min(start[1],end[1])))
  const x1=Math.min(Math.ceil(width),Math.ceil(Math.max(start[0],end[0]))+1),y1=Math.min(Math.ceil(height),Math.ceil(Math.max(start[1],end[1]))+1)
  const w=x1-x0,h=y1-y0
  if(w<=0||h<=0)return []
  const matrix=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const depths=new Float64Array(w*h).fill(Infinity), owners=new Uint32Array(w*h),ids=[null]
  const screen=([x,y,z,s])=>[(x/s+1)*.5*width-x0,(1-y/s)*.5*height-y0,z/s]
  function raster(a,b,c,index) {
    const [ax,ay]=a,[bx,by]=b,[cx,cy]=c,D=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if(Math.abs(D)<1e-14)return
    const loX=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),hiX=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5))
    const loY=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),hiY=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5))
    for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
      const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/D,v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/D,z=1-u-v
      if(Math.min(u,v,z)<-1e-9)continue
      const depth=u*a[2]+v*b[2]+z*c[2], pos=y*w+x
      if(depth<depths[pos]){depths[pos]=depth;owners[pos]=index}
    }
  }
  for(const [id,obj] of items){
    if(!['Surface','Brep','Extrusion','Mesh','SubD'].includes(obj.info.kind))continue
    ids.push(obj.info.locked?null:id)
    const cuts=planesFor(id)
    for(const m of obj.data.meshes){
      const project=p=>new Vector4(...p,1).applyMatrix4(matrix).toArray()
      const coordinates=Array.from({length:m.position.length/3},(_,i)=>[m.position[3*i],m.position[3*i+1],m.position[3*i+2]])
      const pp=cuts.length?null:coordinates.map(project)
      for(let j=0;j<m.index.length;j+=3){
        const indices=[m.index[j],m.index[j+1],m.index[j+2]]
        const vertices=pp ? indices.map(i=>pp[i]) : sectionPolygon(cuts,indices.map(i=>coordinates[i])).map(project)
        const polygon=clip(vertices).map(screen)
        for(let k=1;k+1<polygon.length;k++)raster(polygon[0],polygon[k],polygon[k+1],ids.length-1)
      }
    }
  }
  return [...new Set(owners)].flatMap(i=>ids[i]?[ids[i]]:[])
}
export function selectVisibleArea(views,done,fail){
  const v=views.views.find(v=>v.name===views.active), el=v.el
  const events=new AbortController(), options={capture:true,signal:events.signal}
  let pointer=null,start=null
  const box=document.createElement('div')
  box.style.cssText='position:absolute;pointer-events:none;z-index:5;border:1px dashed #16764a;background:#33985826;display:none'
  el.append(box)
  const loc=e=>{const rect=el.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top]}
  const close=()=>{events.abort();box.remove();if(pointer!=null&&el.hasPointerCapture?.(pointer))el.releasePointerCapture(pointer)}
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointer!=null)return
    e.preventDefault();e.stopImmediatePropagation();pointer=e.pointerId;start=loc(e);el.setPointerCapture(pointer)
  },options)
  el.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer)return
    e.stopImmediatePropagation()
    const [x,y]=loc(e);Object.assign(box.style,{display:'block',left:Math.min(x,start[0])+'px',top:Math.min(y,start[1])+'px',width:Math.abs(x-start[0])+'px',height:Math.abs(y-start[1])+'px'})
  },options)
  el.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return
    e.stopImmediatePropagation()
    const end=loc(e);close()
    try{views.camera(v);done(visibleInRect(views.items,v.camera,v.width,v.height,start,end,id=>views.planesFor?.(v,id)||[]))}
    catch(error){fail(error.message)}
  },options)
  el.addEventListener('pointercancel',()=>{close();done(null)},options)
  window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();done(null)}},options)
  return close
}
