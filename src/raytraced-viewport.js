import {makeRenderScene,prepareRenderMapping} from './render-scene.js'

// Use one background renderer for all panes. When a camera moves, its old job and
// image are invalidated before another frame can be published to that pane.
export function raytracedViewports(model,views,post,notice,settings) {
  const panes=new Map()
  let running=null,timer=null,preparing=false
  function remove(v,s) {
    if(running?.v===v){post('cancelRaytrace',{id:running.id});running=null}
    s.img.remove();panes.delete(v)
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(renderNext,200)}
  function refresh() {
    let changed=false
    for(const v of views.views){
      const old=panes.get(v)
      if(v.displayMode!=='Raytraced' || v.el.hidden || !v.width || !v.height || !views.items.size){
        if(old){remove(v,old);changed=true}
        continue
      }
      const s=settings(),fingerprint=JSON.stringify([model.revision,v.width,v.height,v.span,
        v.camera.matrixWorld.elements,v.camera.projectionMatrix.elements,s.samples,s.ground,s.transparent,s.lighting,views.items.size])
      if(old?.key===fingerprint)continue
      if(old)remove(v,old)
      const img=document.createElement('img')
      img.className='raytraced-image';img.alt='Vista calculada amb Cycles';img.hidden=true
      v.el.append(img);panes.set(v,{key:fingerprint,img,completed:0});changed=true
    }
    if(changed)schedule()
  }
  function renderNext(){
    if(running || preparing)return
    const pending=[...panes].map(([v,state])=>({v,state,goal:Math.max(1,settings().samples||24)}))
      .filter(x=>x.state.completed<x.goal).sort((a,b)=>a.state.completed-b.state.completed || Number(b.v.name===views.active)-Number(a.v.name===views.active))
    if(!pending.length)return
    const {v,state,goal}=pending[0]
    const samples=state.completed===0?1:state.completed===1?Math.min(8,goal):goal
    try {
      const ready=prepareRenderMapping(model)
      if (ready) {
        preparing=true
        ready.then(()=>{preparing=false;schedule()},error=>{
          preparing=false
          if (panes.get(v)===state) {state.completed=Infinity;notice(error.message,true)}
          schedule()
        })
        return
      }
      const maxEdge=samples===1 && samples<goal ? 512 : 4096
      const ratio=Math.min(1,maxEdge/Math.max(v.hud.width,v.hud.height))
      const opts={...settings(),samples,width:Math.max(32,Math.round(v.hud.width*ratio)),
        height:Math.max(32,Math.round(v.hud.height*ratio))}
      const scene=makeRenderScene(model,views,opts,v.name)
      const id=crypto.randomUUID()
      if(!post('raytrace',{id,scene:JSON.stringify(scene)}))throw Error('El mode traçat de raigs necessita la versió per al Mac.')
      running={id,v,key:state.key,samples}
    }catch(e){state.completed=Infinity;notice(e.message,true);schedule()}
  }
  function event(id,status,data){
    if(running?.id!==id)return
    const {v,key,samples}=running;running=null
    const s=panes.get(v)
    if(s?.key===key){
      if(status==='ready') {
        s.img.src='data:image/png;base64,'+data;s.img.hidden=false;s.img.dataset.samples=String(samples);s.completed=samples
      } else {s.completed=Infinity;if(status!=='cancelled')notice(data,true)}
    }
    schedule()
  }
  function reset(){clearTimeout(timer);for(const [v,s] of panes)remove(v,s)}
  views.afterRender=refresh
  function refreshTextures() {
    // Each new Cycles job resolves external bitmaps again through the native file reader.
    reset()
    refresh()
    return panes.size
  }
  return {event,reset,refreshTextures}
}
