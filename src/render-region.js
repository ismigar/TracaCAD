export function renderRegion(a,b,width,height) {
  const pixel=(v,max)=>Math.max(0,Math.min(max,Math.round(v*max)))
  const x0=pixel(Math.min(a[0],b[0]),width),x1=pixel(Math.max(a[0],b[0]),width)
  const y0=pixel(Math.min(a[1],b[1]),height),y1=pixel(Math.max(a[1],b[1]),height)
  if(x0===x1 || y0===y1) throw Error('Marca un rectangle amb amplada i alçada.')
  return { width,height,border:[x0/width,(height-y1)/height,x1/width,(height-y0)/height],
    rect:[x0/width,y0/height,(x1-x0)/width,(y1-y0)/height] }
}
export function pickRenderRegion(v,finished,cancelled) {
  const layer=document.createElement('div'), box=document.createElement('div')
  layer.className='render-region';box.className='render-outline';box.hidden=true
  layer.setAttribute('aria-label','Marca els dos extrems del rectangle de renderització')
  layer.append(box);v.el.append(layer)
  let start=null,down=null,wasSecond=false
  const point=e=>{const r=layer.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]}
  const cleanup=()=>{layer.remove();window.removeEventListener('keydown',escape,true)}
  const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cleanup();cancelled()}}
  function show(p) {
    if(!start)return
    box.hidden=false
    Object.assign(box.style,{left:Math.min(start[0],p[0])*100+'%',top:Math.min(start[1],p[1])*100+'%',
      width:Math.abs(start[0]-p[0])*100+'%',height:Math.abs(start[1]-p[1])*100+'%'})
  }
  for(const name of ['click','dblclick','contextmenu','wheel'])layer.addEventListener(name,e=>{e.stopPropagation();e.preventDefault()},{passive:false})
  layer.onpointerdown=e=>{e.stopPropagation();e.preventDefault();if(e.button!==0)return
    down=[e.clientX,e.clientY];wasSecond=!!start;start||=point(e);if(e.isTrusted)layer.setPointerCapture(e.pointerId);show(point(e))}
  layer.onpointermove=e=>{e.stopPropagation();show(point(e))}
  layer.onpointerup=e=>{e.stopPropagation();if(!down)return
    const shouldFinish=wasSecond || Math.hypot(e.clientX-down[0],e.clientY-down[1])>=3;down=null
    if(!shouldFinish)return
    try {
      const w=v.hud.width||v.el.clientWidth,h=v.hud.height||v.el.clientHeight, k=Math.min(1,4096/Math.max(w,h))
      const region=renderRegion(start,point(e),Math.round(w*k),Math.round(h*k))
      cleanup();finished(region)
    } catch { start=null;box.hidden=true }
  }
  layer.onpointercancel=()=>{cleanup();cancelled()}
  window.addEventListener('keydown',escape,true)
  return cleanup
}
