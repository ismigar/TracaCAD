import {owned} from './model.js'
import {V} from './math.js'
import {documentGeometryArchive,topologyOf} from './cad-native17.js'

export function beginKnifeDisplay20(views){
  if(!views?.model || views.subdBox)return
  views.subdBox=true
  views.sync(views.model)
  let active=true
  return ()=>{
    if(!active)return
    active=false
    views.subdBox=false
    views.sync(views.model)
  }
}

function viewCut(a,b,view,tol){
  const {x,y,n,eye,perspective}=view
  function project(p){
    const v=perspective?V.sub(p,eye):p,w=perspective?-V.dot(v,n):1
    if(w<=tol && perspective)throw Error('La geometria del tall és darrere de la càmera.')
    return [V.dot(v,x)/w,V.dot(v,y)/w]
  }
  const p=project(a),d=V.sub(project(b),p),len2=V.dot(d,d)
  if(!(len2>1e-22))throw Error('Dos punts del ganivet es projecten al mateix lloc.')
  const normal=V.unit(perspective?V.cross(V.sub(a,eye),V.sub(b,eye)):V.cross(V.sub(b,a),n))
  const along=q=>V.dot(V.sub(project(q),p),d)/len2
  const slack=q=>Math.max(1e-9,tol/(Math.sqrt(len2)*(perspective?-V.dot(V.sub(q,eye),n):1)))
  return {normal,anchor:perspective?eye:a,along,slack,points:[a,b]}
}
function onFace(p,view,faceOrigin,normal){
  const from=view.perspective?view.eye:p,dir=view.perspective?V.sub(p,from):view.n
  const divisor=V.dot(dir,normal)
  if(Math.abs(divisor)<=1e-12*Math.max(1,Math.hypot(...dir)))throw Error('El raig del ganivet és paral·lel a la cara.')
  return V.add(from,V.mul(dir,V.dot(V.sub(faceOrigin,from),normal)/divisor))
}
function clippedFaceInterval(net,face,normal,cut,view,tol){
  const ps=face.map(i=>net.P[i]),dist=ps.map(p=>V.dot(V.sub(p,cut.anchor),cut.normal))
  if(Math.min(...dist)>tol || Math.max(...dist)<-tol)return null
  const hits=[]
  for(let i=0;i<face.length;i++){
    const j=(i+1)%face.length,a=face[i],b=face[j],da=dist[i],db=dist[j]
    if(Math.abs(da)<=tol) {
      if(Math.abs(db)<=tol)return null // A cut already on a boundary does not divide either face.
      hits.push({p:ps[i],locus:[net.vertexIds[a],-1]})
    }else if((da>tol && db< -tol)||(da< -tol && db>tol)){
      const edge=net.edges.get(a<b?a+'/'+b:b+'/'+a),f=da/(da-db)
      hits.push({p:V.add(ps[i],V.mul(V.sub(ps[j],ps[i]),f)),locus:[edge.id,edge.endpoints[0]===a?f:1-f]})
    }
  }
  if(hits.length<2)return null
  for(const hit of hits)hit.s=cut.along(hit.p)
  hits.sort((a,b)=>a.s-b.s)
  const first=hits[0],last=hits.at(-1),slack=Math.max(cut.slack(first.p),cut.slack(last.p))
  if(last.s< -slack || first.s>1+slack)return null
  if(hits.length!==2)throw Error('El traç talla una cara còncava més d’una vegada.')
  if(ps.some(p=>Math.abs(V.dot(V.sub(p,ps[0]),normal))>tol))
    throw Error('El tall d’aquesta cara de control no plana necessita triangulació de referència.')
  if(Math.abs(last.s-first.s)<=slack)return [first,last] // Looking along a side face of the cage.
  if(last.s<=slack || first.s>=1-slack)return null
  const inside=i=>({p:onFace(cut.points[i],view,ps[0],normal),locus:null})
  return [first.s< -slack?inside(0):first,last.s>1+slack?inside(1):last]
}

export function prepareKnife20(model,ids,[points],options,view) {
  if(ids.length!==1)throw Error('Selecciona un sol SubD per al ganivet.')
  if(!view?.x || !view?.y || !view?.n || view.perspective && !view.eye)throw Error('Cal la projecció de la vista activa per tallar el SubD.')
  if(!Array.isArray(points) || points.length<2 || points.length>4096 || points.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))
    throw Error('Dibuixa la polilínia del ganivet amb dos punts o més.')
  model.editable(ids)
  const id=ids[0],tol=model.settings.modelAbsoluteTolerance
  return owned(keep=>{
    const net=topologyOf(model,id,keep)
    if(!net.isSubD)throw Error('El ganivet talla una xarxa de control SubD.')
    if(net.F.length*(points.length-1)>8e6)throw Error('El tall té massa cares i segments per resoldre’l en una sola operació.')
    const strokes=points.slice(1).map((p,i)=>viewCut(points[i],p,view,tol))
    const cuts=[],panels=[],bends=[],cutByComponent=new Map()
    function index(locus) {
      const [component,t]=locus,key=(t===-1?'v':'e')+component
      if(!cutByComponent.has(key)){cutByComponent.set(key,cuts.length);cuts.push(locus)}
      const i=cutByComponent.get(key)
      if(Math.abs(cuts[i][1]-t)>1e-8)throw Error('El traç travessa la mateixa aresta en dos punts diferents.')
      return i
    }
    for(const [fi,face] of net.F.entries()){
      const ps=face.map(i=>net.P[i]),origin=ps[0]
      const area=ps.reduce((sum,p,i)=>V.add(sum,V.cross(V.sub(p,origin),V.sub(ps[(i+1)%ps.length],origin))),[0,0,0])
      if(Math.hypot(...area)<tol*tol)continue
      const normal=V.unit(area)
      if(options.facestosplit==='frontfacingonly' && V.dot(normal,view.perspective?V.sub(view.eye,origin):view.n)<=1e-10)continue
      let chain=null,didSplit=false
      function finish(){
        if(chain?.length>=2){
          const a=chain[0].locus,b=chain.at(-1).locus
          if(a && b){
            if(didSplit)throw Error('La polilínia torna a entrar a la mateixa cara SubD.')
            if(V.dist(chain[0].p,chain.at(-1).p)<=tol)throw Error('El tall es tanca dins d’una sola cara.')
            panels.push([net.faceIds[fi],index(a),index(b)])
            bends.push(chain.slice(1,-1).map(h=>h.p))
            didSplit=true
          }
        }
        chain=null
      }
      for(const stroke of strokes){
        const part=clippedFaceInterval(net,face,normal,stroke,view,tol)
        if(!part){finish();continue}
        const [start,end]=part
        if(chain && !chain.at(-1).locus && !start.locus && V.dist(chain.at(-1).p,start.p)<=tol)chain.push(end)
        else{finish();chain=[start,end]}
        if(end.locus)finish()
      }
      finish()
    }
    if(!panels.length)throw Error('Cap cara queda dividida entre dues arestes o vèrtexs.')
    return [{id,replace:true,request:{operation:'subd-knife',geometry:documentGeometryArchive(model),objectId:id,cuts,panels,bends}}]
  })
}
