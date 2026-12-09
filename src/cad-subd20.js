import {subdSymmetryCommands} from './cad-subd-symmetry.js'
import {regularLoop} from './cad-net-loop.js'
import {nextSubd,nextSubdOption,prepareNextSubd} from './cad-subd-next.js'
import {owned} from './model.js'
import {V} from './math.js'
import {group,H,N,O,P,put,replace} from './cad-geometry19.js'
import {closestEdge,topologyOf,documentGeometryArchive} from './cad-native17.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {prepareKnife20} from './cad-subd-knife20.js'

const mesh=group('Malla i SubD')
export const subdMesh20 = {
  Slide:mesh('Llisca un vèrtex o una aresta pels seus costats',[H('Vèrtex o aresta de malla o SubD'),P('Punt cap al costat del lliscament'),N('Desplaçament proporcional (0–1) o distància amb OffsetMode=Absolute')]),
  ApplyMesh:mesh('Aplica les UV d’una malla a la superfície',[O('Malla amb coordenades de textura'),O('Superfície de destinació')]),
  ApplyMeshUVN:mesh('Embolcalla malles, punts i núvols sobre una superfície',[O('Superfície de destinació · VerticalScale ajusta l’alçada')],1),
  ToggleSubDDisplay:mesh('Alterna la xarxa de control i la superfície SubD'),
}
export const nativeSubd20 = {
  ...nextSubd,
  ...subdSymmetryCommands,
  Knife:mesh('Talla el SubD amb una polilínia a la vista',[{type:'polyline',minimum:2,label:'Punts del ganivet · Retorn per tallar · FacesToSplit=All/FrontFacingOnly'}],1),
  ExpandSubDEdges:mesh('Expandeix una aresta SubD en dues cares noves',[H('Aresta interior o Selection=Loop per a un bucle'),N('Desplaçament proporcional dels costats (0,05–0,95)')]),
  RepairSubD:mesh('Repara les arestes de filferro, no-manifold i els components SubD malmesos',[],1),
  CreaseSubDEdge:mesh('Ajusta el pes de cresta d’una aresta SubD',[H('Tria l’aresta prop del primer extrem'),N('Pes del primer extrem (0–100 %)'),N('Pes del segon extrem (0–100 %)')]),
}
export function prepareSubd20(model,cmd,ids,args,options = {},projection) {
  if(Object.hasOwn(nextSubd,cmd))return prepareNextSubd(model,cmd,ids,args,options)
  if(cmd==='Knife')return prepareKnife20(model,ids,args,options,projection)
  if(cmd==='ExpandSubDEdges')return prepareExpansion(model,args,options)
  if(cmd==='RepairSubD') {
    model.editable(ids)
    const flags=(options.damagedvertex==='keep'?0:1)+(options.wireedge==='keep'?0:2)
    const geometry=documentGeometryArchive(model)
    return ids.flatMap(id=>model.withObject(id,(g,attr,keep)=>{
      if(!(g instanceof model.r.SubD))throw Error('Selecciona subdivisions SubD.')
      // The document goes to openNURBS directly: damaged topology must never
      // be reconstructed by round-tripping it through a polygon control mesh.
      const s=toNewKernel(model,g,keep)
      const bad=(list,test)=>{
        for(const c of list) {try{if(test(c))return true}finally{c.delete()}}
        return false
      }
      if(!bad(keep(s.edges),e=>e.faceCount>2 || (flags&2) && e.faceCount===0 || e.isDamaged)
        && !bad(keep(s.vertices),v=>(flags&1) && v.isDamaged)
        && !bad(keep(s.faces),f=>f.isDamaged)) return []
      return [{id,replace:true,request:{operation:'subd-repair',geometry,objectId:id,flags}}]
    }))
  }
  if (cmd!=='CreaseSubDEdge') throw Error('Ordre de cresta desconeguda.')
  const [hit,first,second]=args
  if(![first,second].every(w=>typeof w==='number' && Number.isFinite(w) && w>=0 && w<=100))
    throw Error('Els pesos dels dos extrems han d’estar entre 0 i 100 %.')
  model.editable([hit.id])
  return owned(keep=>{
    model.withObject(hit.id,g=>{if(!(g instanceof model.r.SubD))throw Error('Selecciona un SubD.')})
    const net=topologyOf(model,hit.id,keep),edge=closestEdge(net,hit.p)
    if(!edge?.id || edge.faces.length!==2)throw Error('Selecciona una aresta SubD interior i suau.')
    if(net.hard.some(pair=>pair.includes(edge.a)&&pair.includes(edge.b)))throw Error('L’aresta ja és una cresta dura.')
    // Endpoint order in openNURBS is independent of the nearest face winding.
    const component=edge.endpoints
    const nearestFirst=V.dist(hit.p,net.P[component[0]])<=V.dist(hit.p,net.P[component[1]])
    const weights=nearestFirst?[first,second]:[second,first]
    return [{id:hit.id,replace:true,expectEdge:{id:edge.id,hard:false},request:{
      operation:'subd-edge-weights',geometry:documentGeometryArchive(model),objectId:hit.id,edges:[edge.id],weights:[weights],
    }}]
  })
}
function withMappingSurface(model,target,map) {
  return model.withObject(target,(geometry,_attributes,keep)=>{
    let surface=geometry
    if(geometry instanceof model.r.Brep) {
      const faces=keep(geometry.faces())
      if(faces.count!==1)throw Error('Tria una sola cara de superfície com a destinació.')
      surface=keep(keep(faces.get(0)).underlyingSurface())
    }
    if(!(surface instanceof model.r.Surface))throw Error('La destinació ha de ser una superfície.')
    return map(surface)
  })
}
function applyMesh(model,source,target) {
  if(source===target)throw Error('Selecciona la malla i després una superfície diferent.')
  return withMappingSurface(model,target,surface=>{
    const [u0,u1]=surface.domain(0),[v0,v1]=surface.domain(1)
    return model.withObject(source,(sourceMesh,attributes,own)=>{
      if(!(sourceMesh instanceof model.r.Mesh))throw Error('El primer objecte ha de ser una malla.')
      const mapped=own(sourceMesh.duplicate()),vs=own(mapped.vertices()),uv=own(mapped.textureCoordinates())
      if(!vs.count||uv.count!==vs.count)throw Error('La malla necessita una coordenada de textura UV per vèrtex.')
      const mappedPoints=[]
      for(let i=0;i<vs.count;i++){
        const st=uv.get(i)
        if(!st.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Les UV han d’estar dins del domini normalitzat [0,1].')
        const p=surface.pointAt(u0+(u1-u0)*st[0],v0+(v1-v0)*st[1])
        if(!p.every(Number.isFinite))throw Error('No s’ha pogut avaluar la superfície a les UV de la malla.')
        mappedPoints.push(p)
      }
      vs.useDoublePrecisionVertices=true
      mappedPoints.forEach((p,i)=>vs.setPoint3dAt(i,p))
      mapped.destroyTopology()
      own(mapped.normals()).computeNormals()
      // Keep layer, display attributes, face data and texture coordinates on the new mesh.
      return [put(model,mapped,own,'Malla UV',attributes)]
    })
  })
}
let lastVerticalScale=1
function applyMeshUVN(model,ids,target,scale=lastVerticalScale) {
  if(!Number.isFinite(scale))throw Error('VerticalScale ha de ser un nombre finit.')
  if(!ids.length || ids.includes(target))throw Error('Selecciona les malles o punts i després una superfície diferent.')
  const {Mesh,Point,PointCloud}=model.r,low=[Infinity,Infinity],high=[-Infinity,-Infinity]
  for(const id of ids)model.withObject(id,(g,_a,keep)=>{
    if(!(g instanceof Mesh || g instanceof Point || g instanceof PointCloud))
      throw Error('Selecciona malles, punts o núvols de punts.')
    const box=keep(g.getBoundingBox())
    for(let i=0;i<2;i++){low[i]=Math.min(low[i],box.min[i]);high[i]=Math.max(high[i],box.max[i])}
  })
  // The source range is the union in world XY, even for several disjoint objects.
  if(low.some((v,i)=>!(high[i]-v>2**-32)))throw Error('La selecció necessita extensió en X i en Y.')
  const result=withMappingSurface(model,target,surface=>{
    const [u0,u1]=surface.domain(0),[v0,v1]=surface.domain(1)
    const uv=([x,y])=>[u0+(u1-u0)*(x-low[0])/(high[0]-low[0]),v0+(v1-v0)*(y-low[1])/(high[1]-low[1])]
    const frameFor=p=>{
      const [ok,frame]=surface.frameAt(...uv(p))
      if(!ok)throw Error('No s’ha pogut determinar la normal a la superfície.')
      return frame
    }
    const lift=(frame,z)=>V.add(frame.origin,V.mul(frame.zAxis,scale*z))
    function mapPoint(p){
      const st=uv(p),normal=surface.normalAt(...st),base=surface.pointAt(...st)
      if(!base.every(Number.isFinite) || !(Math.hypot(...normal)>.99))throw Error('No s’ha pogut determinar la normal a la superfície.')
      return V.add(base,V.mul(normal,scale*p[2]))
    }
    return ids.map(id=>model.withObject(id,(g,a,keep)=>{
      let copy
      if(g instanceof Mesh) {
        copy=keep(g.duplicate())
        const vs=keep(copy.vertices()),normals=keep(copy.normals()),hasNormals=normals.count===vs.count
        vs.useDoublePrecisionVertices=true
        for(let i=0;i<vs.count;i++){
          const p=vs.point3dAt(i),frame=frameFor(p)
          vs.setPoint3dAt(i,lift(frame,p[2]))
          if(hasNormals){
            const n=normals.get(i),local=[frame.xAxis,frame.yAxis,frame.zAxis]
            normals.set(i,V.unit(local.reduce((sum,axis,j)=>V.add(sum,V.mul(axis,n[j])),[0,0,0])))
          }
        }
        copy.destroyTopology()
        keep(copy.faces()).cullDegenerateFaces()
        if(!hasNormals)normals.computeNormals()
      }else if(g instanceof Point) {
        copy=keep(new Point(mapPoint(g.location)))
      }else{
        // The original cloud result contains mapped positions. The input retains its attributes per point.
        copy=keep(new PointCloud())
        for(let i=0;i<g.count;i++)copy.add(mapPoint(g.pointAt(i)))
      }
      return put(model,copy,keep,'Embolcall UVN',a)
    }))
  })
  lastVerticalScale=scale
  return result
}
export function executeSubdMesh20(model,cmd,ids,args,axes,options,viewName,hooks){
  if(cmd==='ToggleSubDDisplay'){
    const views=hooks?.rui18?.().views ?? hooks?.views
    if(!views)throw Error('Cal una vista del model.')
    views.subdBox=!views.subdBox;views.sync(model)
    return {}
  }
  if(cmd==='Slide')return slide(model,args,options||{})
  if(cmd==='ApplyMesh')return applyMesh(model,args[0],args[1])
  if(cmd==='ApplyMeshUVN')return applyMeshUVN(model,ids,args[0],options?.verticalscale)
  throw Error('Ordre de malla desconeguda.')
}

export function subdOption20(cmd,raw) {
  if(!raw.includes('='))return null
  if(Object.hasOwn(nextSubd,cmd))return nextSubdOption(cmd,raw)
  const [key,value]=raw.toLowerCase().split('=').map(s=>s.replace(/^_/,''))
  if(cmd==='Reflect' && key==='removeexistingreflectsymmetry' && ['yes','no'].includes(value))return {key,value:value==='yes'}
  if(cmd==='ApplyMeshUVN' && key==='verticalscale' && value!=='' && Number.isFinite(Number(value)))return {key,value:Number(value)}
  if(cmd==='Knife'){
    if(key==='facestosplit' && ['all','frontfacingonly'].includes(value))return {key,value}
    throw Error('El ganivet admet les cares de tot el SubD o només les que miren cap a la vista.')
  }
  if(cmd==='RepairSubD' && ['damagedvertex','wireedge'].includes(key) && ['delete','keep'].includes(value))return {key,value}
  if(cmd==='ExpandSubDEdges') {
    if(key==='selection' && ['edge','loop'].includes(value))return {key,value}
    if(key==='style' && value==='double')return {key,value}
    throw Error('L’expansió verificada admet Style=Double i una aresta o un bucle regular.')
  }
  if(cmd!=='Slide')return null
  if(key==='offsetmode' && ['absolute','proportional'].includes(value))return {key,value}
  if(key==='smoothness' && Number(value)===0)return {key,value:0}
  if(key==='direction' && value==='across')return {key,value}
  throw Error('El lliscament local admet el moviment recte transversal, absolut o proporcional.')
}
function slide(model,[hit,toward,amount],options) {
  if(!Number.isFinite(amount)||amount<=0)throw Error('La magnitud de lliscament ha de ser positiva.')
  model.editable([hit.id])
  return owned(keep=>{
    const net=topologyOf(model,hit.id,keep),edge=closestEdge(net,hit.p)
    if(!edge)throw Error('La xarxa no té cap aresta.')
    const [a,b]=[edge.a,edge.b],pa=net.P[a],pb=net.P[b],length=V.dist(pa,pb)
    const nearest=V.dist(hit.p,pa)<V.dist(hit.p,pb)?a:b
    const isVertex=V.dist(hit.p,net.P[nearest])<=Math.max(model.settings.modelAbsoluteTolerance,length*.04)
    const origin=isVertex?net.P[nearest]:V.mul(V.add(pa,pb),.5), heading=V.sub(toward,origin)
    if(Math.hypot(...heading)<=model.settings.modelAbsoluteTolerance)throw Error('Indica el costat de lliscament.')
    const candidates=[]
    if(isVertex){
      for(const crossing of net.edges.values())if(crossing.a===nearest || crossing.b===nearest){
        const neighbor=crossing.a===nearest?crossing.b:crossing.a
        candidates.push([[nearest,neighbor]])
      }
    }else{
      for(const fi of edge.faces){
        const face=net.F[fi],out=(v,w)=>{
          const i=face.indexOf(v),before=face[(i+face.length-1)%face.length],after=face[(i+1)%face.length]
          return before===w?after:before
        }
        candidates.push([[a,out(a,b)],[b,out(b,a)]])
      }
    }
    const best=candidates.map(pairs=>{
      const travel=V.unit(pairs.reduce((sum,[i,j])=>V.add(sum,V.unit(V.sub(net.P[j],net.P[i]))),[0,0,0]))
      return {pairs,score:V.dot(V.unit(heading),travel)}
    }).sort((a,b)=>b.score-a.score)
    if(!best.length || best[0].score<=1e-8 || best.length>1 && Math.abs(best[0].score-best[1].score)<1e-8)
      throw Error('El punt no determina una direcció única entre les arestes adjacents.')
    const moves=new Map()
    for(const [i,j] of best[0].pairs){
      const vec=V.sub(net.P[j],net.P[i]),f=options.offsetmode==='absolute'?amount/Math.hypot(...vec):amount
      if(!(f>0 && f<1))throw Error('El lliscament ha de quedar entre el vèrtex inicial i el veí.')
      if(!net.isSubD && net.P.some((p,k)=>k!==i && p.every((v,c)=>v===net.P[i][c])))
        throw Error('Cal soldar els vèrtexs coincidents de la selecció abans de lliscar-los.')
      moves.set(i,V.add(net.P[i],V.mul(vec,f)))
    }
    return model.withObject(hit.id,(g,attr,own)=>{
      let edited
      if(net.isSubD){
        const s=toNewKernel(model,g,own),vs=own(s.vertices)
        for(const [i,[X,Y,Z]] of moves){
          const v=own(vs.find(net.vertexIds[i]))
          if(!v || !v.setControlNetPoint({X,Y,Z},true))throw Error('No s’ha pogut moure el vèrtex SubD.')
        }
        s.clearEvaluationCache(); edited=toEditorKernel(model,s,own)
      }else{
        edited=own(g.duplicate());const vs=own(edited.vertices())
        vs.useDoublePrecisionVertices=true
        for(const [i,p] of moves)vs.setPoint3dAt(i,p)
        edited.destroyTopology();own(edited.normals()).computeNormals()
      }
      return [replace(model,hit.id,edited,attr)]
    })
  })
}


function prepareExpansion(model,[hit,width],opts){
  if(!Number.isFinite(width)||width<.05||width>.95)throw Error('La fracció d’expansió ha d’estar entre 0,05 i 0,95.')
  model.editable([hit.id])
  return owned(keep=>{
    const d=topologyOf(model,hit.id,keep)
    if(!d.isSubD)throw Error('Tria una aresta interior SubD.')
    const seed=closestEdge(d,hit.p),selected=opts.selection==='loop'?regularLoop(d,seed):[seed],cuts=[],panels=[],perEdge=new Map(),seenFaces=new Set()
    const nativeEdge=(i,j)=>d.edges.get(i<j?i+'/'+j:j+'/'+i)
    function cut(i,j){
      const e=nativeEdge(i,j),fraction=e.endpoints[0]===i?width:1-width
      if(!perEdge.has(e.id)){perEdge.set(e.id,cuts.length);cuts.push([e.id,fraction])}
      const n=perEdge.get(e.id)
      if(Math.abs(cuts[n][1]-fraction)>1e-12)throw Error('Dos trams reclamen desplaçaments incompatibles.')
      return n
    }
    for(const e of selected){
      if(e.faces.length!==2)throw Error('L’expansió doble requereix arestes interiors de dues cares.')
      for(const fi of e.faces){
        if(seenFaces.has(fi))throw Error('El bucle ha tornat a entrar a la mateixa cara.')
        seenFaces.add(fi)
        const f=d.F[fi]
        if(f.length!==4)throw Error('Les cares directament adjacents a la selecció han de ser quadrangulars.')
        const other=(a,b)=>{const j=f.indexOf(a),prev=f[(j+3)%4];return prev===b?f[(j+1)%4]:prev}
        panels.push([d.faceIds[fi],cut(e.a,other(e.a,e.b)),cut(e.b,other(e.b,e.a))])
      }
    }
    return [{id:hit.id,replace:true,request:{operation:'subd-expand-strip',geometry:documentGeometryArchive(model),objectId:hit.id,cuts,panels}}]
  })
}
