import { ParticleSystem } from './kangaroo-solver.js'
import { V } from './math.js'
import { closestCurveLocation, withCurve, withNative } from './graph-curves.js'
import { closestTriangle, triangleTree } from './cad-spatial-query.js'
import { triangles17 } from './gh2-sampling17.js'
import { owned } from './model.js'
import { pointValue, lineValue, xyz, fromNative, topology, meshShape, polylineValue, geometricMeshNormals } from './gh2-mesh-data.js'

const graphStates = new WeakMap()
const branch = (items) => ({branches:[{path:[0],items}]})
const goal = (constraint, positions, props) => ({kind:'k2Goal', constraint, positions, ...props})

function number(value, label, min = -Infinity) {
  const n = Number(value)
  if (value == null || typeof value === 'boolean' || !Number.isFinite(n) || n < min)
    throw Error(label + ' fora del domini admès.')
  return n
}
function index(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Índex de partícula invàlid.')
  return value
}
function bool(value) {
  if (value === true || value === 1 || String(value).toLowerCase() === 'true') return true
  if (value === false || value === 0 || String(value).toLowerCase() === 'false') return false
  throw Error('Cal una entrada booleana al solucionador Kangaroo.')
}
const stiffness = n => number(n, 'Rigidesa', 0)
function spring(a,b,length,weight) {
  const d = V.dist(a,b)
  if (!(d > 0)) throw Error('Els dos extrems de la molla coincideixen.')
  return goal('spring',[a,b],{length:number(length ?? d,'Longitud',0),weight:stiffness(weight)})
}
function meshOperation(shape, params, fn) {
  return withNative(shape,params,(mesh,r) => {
    if (!(mesh instanceof r.Mesh)) throw Error('Cal una malla per a aquest objectiu Kangaroo.')
    return owned(keep=>fn(mesh,keep))
  })
}
function edgeGoals(shape,factor,weight,params) {
  factor = number(factor,'Factor de longitud',0)
  weight = stiffness(weight)
  return meshOperation(shape,params,(mesh,keep)=>{
    const edges = keep(mesh.topologyEdges()), result = []
    if (edges.count > 20000) throw Error('Kangaroo admet fins a 20.000 arestes per component.')
    for (let i=0;i<edges.count;i++) {
      const line = edges.edgeLine(i)
      try { result.push(spring(line.from,line.to,V.dist(line.from,line.to)*factor,weight)) }
      finally { line.delete() }
    }
    return result
  })
}
// Full-angle welding joins duplicate endpoints on shared edges. Keep the last
// source vertex in each welded set to preserve the particle order after Compact.
function smoothGoals(shape,weight,params){
  return meshOperation(shape,params,mesh=>{
    const data=fromNative(mesh), {edges}=topology({...data,vertices:data.vertices.map(p=>p.map(Math.fround))})
    const parent=data.vertices.map((_,i)=>i)
    function root(i){
      while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
      return i
    }
    for(const edge of edges){
      for(const pair of edge.pairs.slice(1)){
        for(let k=0;k<2;k++){
          const a=root(edge.pairs[0][k]),b=root(pair[k])
          parent[Math.min(a,b)]=Math.max(a,b)
        }
      }
    }
    const neighbors=new Map(),boundary=new Set()
    for(const edge of edges){
      const [a,b]=edge.pairs[0].map(root)
      if(!neighbors.has(a))neighbors.set(a,new Set())
      if(!neighbors.has(b))neighbors.set(b,new Set())
      neighbors.get(a).add(b);neighbors.get(b).add(a)
      if(edge.faces.length===1){boundary.add(a);boundary.add(b)}
    }
    const result=[]
    for(const [i,p] of data.vertices.entries()){
      if(!neighbors.has(i)||boundary.has(i))continue
      const ring=[...neighbors.get(i)].sort((a,b)=>a-b).map(j=>data.vertices[j])
      result.push(goal('laplacian',[p,...ring],{weight}))
    }
    return result
  })
}
// MeshCorners reads the naked polyline in order and tests each intermediate
// turn. On a native rectangular Mesh Plane the joined loop starts at the last
// corner. The outgoing side changes for grids only one face wide.
function corners(shape,threshold) {
  if (shape?.op !== 'GridMesh')
    throw Error('MeshCorners admet la malla rectangular de Mesh Plane. L’ordre del contorn d’aquesta malla no està verificat.')
  const [[u0,u1],[v0,v1],nu,nv] = shape.args
  threshold = number(threshold,'Angle')
  const loop = [], pl = shape.plane
  const vertex = (i,j) => V.add(pl.origin,V.add(V.mul(pl.x,u0+(u1-u0)*i/nu),V.mul(pl.y,v0+(v1-v0)*j/nv)))
  for (let i=nu;i>0;i--) loop.push(vertex(i,nv))
  for (let j=nv;j>0;j--) loop.push(vertex(0,j))
  for (let i=0;i<nu;i++) loop.push(vertex(i,0))
  for (let j=0;j<nv;j++) loop.push(vertex(nu,j))
  if (nu===1) loop.splice(1,loop.length-1,...loop.slice(1).reverse())
  const result=[]
  for (let i=0;i<loop.length;i++) {
    const b=loop[(i+1)%loop.length], c=loop[(i+2)%loop.length]
    const a1=V.unit(V.sub(b,loop[i])), a2=V.unit(V.sub(c,b))
    const angle=Math.acos(Math.max(-1,Math.min(1,V.dot(a1,a2))))
    if (angle > Math.PI-threshold) result.push(pointValue(b))
  }
  return result
}
function input(t, label) {
  const vs=t.branches.flatMap(b=>b.items)
  if (vs.length!==1) throw Error('El solucionador necessita un únic valor de '+label+'.')
  return vs[0]
}
// The managed API matches the first start position strictly inside an
// axis-aligned tolerance cube. Nearest-point or Euclidean merging differs.
function indexGoals(values,tolerance) {
  const points=[], cells=new Map()
  function find(p) {
    if(tolerance===0) { points.push(p); return points.length-1 }
    const cell=p.map(v=>Math.floor(v/tolerance)), key=cell.join(',')
    let first=Infinity
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++) {
      const bucket=cells.get([cell[0]+x,cell[1]+y,cell[2]+z].join(','))
      if(bucket)for(const i of bucket)if(i<first && points[i].every((v,c)=>Math.abs(v-p[c])<tolerance))first=i
    }
    if(first!==Infinity)return first
    const id=points.length
    points.push(p)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(id)
    return id
  }
  const goals=values.map(g=>{
    if(g?.kind!=='k2Goal')throw Error('L’entrada conté un objectiu Kangaroo desconegut.')
    if (g.constraint === 'grab') return {kind:'grab',ids:[],range:g.range,weight:g.weight,enabled:g.enabled,node:g.node}
    if(g.constraint==='plasticAnchor')return {kind:g.constraint,ids:g.positions.map(find),target:g.positions[0],limit:g.limit,weight:g.weight,node:g.node}
    if(g.constraint==='show')return {kind:'show',ids:g.positions.map(find),shape:g.shape,mesh:g.mesh}
    if(g.constraint==='angle')return {kind:'angle',ids:g.positions.map(find),angle:g.angle,weight:g.weight}
    if(g.constraint==='clampLength')return {kind:g.constraint,ids:g.positions.map(find),lower:g.lower,upper:g.upper,weight:g.weight}
    if(g.constraint==='collider')return {...g,kind:g.constraint,ids:g.positions.map(find)}
    if(g.constraint==='frictionFloor')return {kind:g.constraint,ids:g.positions.map(find),limit:g.limit,weight:g.weight,node:g.node}
    if(g.constraint==='onCurve'||g.constraint==='onMesh')
      return {kind:g.constraint,ids:g.positions.map(find),weight:g.weight,shape:g.shape}
    return {kind:g.constraint,ids:g.indices || g.positions.map(find),weight:g.weight,length:g.length,target:g.target,force:g.force,...(g.constraint==='onPlane'?{normal:g.normal, origin:g.origin}:{})}
  })
  for(const g of goals){
    if(g.ids.some(i=>i>=points.length))throw Error('L’índex explícit no correspon a cap partícula definida.')
    if(g.kind==='spring' && g.ids[0]===g.ids[1]) throw Error('La tolerància ha fusionat els extrems d’una molla.')
  }
  return {points,goals}
}
function kinetic(system) {
  let sum=0
  for(const v of system.velocity)sum+=V.dot(v,v)
  return sum/Math.max(1,system.points.length)
}
function simulate(kind,inputs,params) {
  const tree=inputs[0], values=tree.branches.flatMap(b=>b.items).filter(v=>v!=null)
  const get=(i,label)=>input(inputs[i],label)
  const stepper=kind==='step', zombie=kind==='zombie'
  const tol=number(get(stepper?1:zombie?2:3,'tolerància'),'Tolerància',0)
  const reset=stepper?!bool(get(5,'animació')):!zombie && bool(get(1,'reinici'))
  const running=stepper?!reset:zombie||bool(get(4,'marxa'))
  const threshold=stepper?0:number(get(zombie?1:2,'llindar'),'Llindar',0)
  const maxSteps=zombie?index(get(3,'màxim d’iteracions')):50000
  const subSteps=stepper?index(get(4,'subiteracions')):10
  const damped=stepper && bool(get(2,'moment'))
  const damping=damped?number(get(3,'amortiment'),'Amortiment',0):0
  if(damping>1)throw Error('L’amortiment ha d’estar entre zero i u.')
  if(values.length>20000) throw Error('El solucionador admet fins a 20.000 objectius.')
  const {points,goals}=indexGoals(values,tol)
  const states=params.kangarooStates
  const key=JSON.stringify([kind,points])
  let s=!zombie && !reset && states?.get(params.nodeId)
  if(!s || s.key!==key) s={key,system:new ParticleSystem(points),iterations:0}
  // Changes to strength, targets or rest lengths act on the current particles.
  // A different starting topology deterministically rebuilds the particle set.
  const gesture=params.grabGesture
  const signature=JSON.stringify([goals,gesture ? [gesture.serial,gesture.line] : null])
  for (const g of goals) if (g.kind==='grab' && g.enabled && gesture) {
    g.line=gesture.line
    g.selection=gesture.selected
    g.key=params.nodeId+'/'+g.node
  }
  if(running && !reset && goals.length && (stepper || zombie || s.signature!==signature || s.threshold!==threshold || !s.converged)){
    if (s === states?.get(params.nodeId)) {
      const system = new ParticleSystem(s.system.points, s.system.masses)
      system.velocity = s.system.velocity.map(v => v.slice())
      s = {...s,system}
    }
    const plasticGoals=goals.filter(g=>g.kind==='plasticAnchor')
    const occurrences=new Map()
    const targets=new Map()
    for(const g of plasticGoals){
      const n=occurrences.get(g.node) || 0
      occurrences.set(g.node,n+1)
      const id=g.node+'/'+n
      g.target=s.plasticTargets?.get(id)?.slice() || g.target.slice()
      targets.set(id,g.target)
    }
    s.plasticTargets=targets
    const frictionTargets=new Map(),contacts=new Map()
    for(const g of goals)if(g.kind==='frictionFloor'){
      const profile=JSON.stringify([g.node,g.ids,g.limit,g.weight])
      const index=contacts.get(profile)??0
      contacts.set(profile,index+1)
      const key=profile+'/'+index
      g.targets=s.frictionTargets?.get(key)?.slice()??[]
      frictionTargets.set(key,g.targets)
    }
    s.frictionTargets=frictionTargets
    owned(keep=>{
      for(const g of goals){
        if(g.kind==='onCurve'){
          const r=params.kernel??params.model?.r
          const curve=keep(r.CommonObject.decode(g.shape))
          if(!(curve instanceof r.Curve))throw Error('No s’ha pogut preparar la corba de restricció.')
          g.closest=point=>closestCurveLocation(curve,point)[0].p
        }else if(g.kind==='onMesh'){
          const {vertices,faces}=g.shape
          const tree=triangleTree({meshes:[{position:vertices.flat(),index:triangles17({vertices,faces}).flat()}]})
          if(!tree.root)throw Error('La malla de restricció no té cap cara vàlida.')
          g.closest=point=>closestTriangle(tree,point).p
        }
      }
      let work=0, ran=0
      const limit=Math.min(50000,Math.floor(2000000/Math.max(1,goals.length)))
      do {
        const count=stepper?subSteps:10
        if(work+count>limit)throw Error('Kangaroo no ha completat el càlcul dins del límit local d’iteracions i objectius.')
        for(let i=0;i<count;i++)s.system.step(goals,{mode:damped?'damped':'momentum',damping})
        s.iterations+=count; ran+=count;work+=count
        const energy=kinetic(s.system)
        if(!Number.isFinite(energy))throw Error('La simulació Kangaroo ha produït energia no finita.')
        s.converged=energy<=threshold
      }while(!stepper && !s.converged && (!zombie || ran<maxSteps))
    })
    s.signature=signature;s.threshold=threshold
  }
  if(!zombie)states?.set(params.nodeId,s)
  const ps=s.system.points, outputs=goals.map(g=>{
    if(g.kind==='spring')return lineValue(ps[g.ids[0]],ps[g.ids[1]])
    if(g.kind!=='show')return null
    const positions=g.ids.map(i=>ps[i])
    if(g.shape==='point')return pointValue(positions[0])
    if(g.shape==='Line')return lineValue(...positions)
    if(g.shape==='Polyline')return polylineValue(positions)
    const mesh={...g.mesh,vertices:positions,normals:[]}
    mesh.normals=geometricMeshNormals(mesh,params.kernel)
    return meshShape(mesh)
  })
  let cursor=0
  const out=kind==='solver'?{branches:tree.branches.filter(b=>b.items.some(v=>v!=null)).map(b=>({
    path:b.path,items:b.items.filter(v=>v!=null).map(()=>outputs[cursor++])
  }))}:branch(outputs)
  return [branch([s.iterations]),branch(ps.map(pointValue)),out]
}

export function kangarooStateFor(graph) {
  if(!graphStates.has(graph))graphStates.set(graph,new Map())
  return graphStates.get(graph)
}
export function registerKangaroo(def) {
  const add=(type,label,inputs,outputs,defaults,fn,extra={})=>def(type,label,'Kangaroo',inputs,outputs,defaults,fn,extra)
  add('k2Collider','Col·lisions de punts i segments',['Objectes','Radis','Exclou A','Exclou B','Rigidesa'],['Objectiu'],[,[1],,,1],([items,rr,ia,ib,w],p)=>{
    const positions=[],objects=[]
    for(const g of items || []) {
      let pts
      if(g?.kind==='point')pts=[xyz(g)]
      else if(g?.op==='Line')pts=g.args
      else if(g?.kind==='shape')pts=withCurve(g,p,c=>c.isLinear(1e-10)? [c.pointAtStart,c.pointAtEnd]:[])
      if(!pts?.length)continue
      objects.push(pts.map(pt=>{positions.push(pt);return positions.length-1}))
    }
    const values=Array.isArray(rr)?rr:[rr]
    const radii=objects.map((_,k)=>number(values.length===items?.length?values[k]:values[0],'Radi',0))
    const ignore=(ia||[]).slice(0,(ib||[]).length).map((a,k)=>[a,ib[k]].sort((a,b)=>a-b).join(','))
    return [goal('collider',positions,{objects,radii,ignore,weight:stiffness(w)})]
  },{listInputs:[0,1,2,3],optional:[0,1,2,3]})
  add('k2Grab','Arrossega partícules',['Actiu','Rigidesa','Radi'],['Objectiu'],[true,1,3],([on,w,r],p)=>
    [goal('grab',[],{enabled:bool(on),weight:stiffness(w),range:number(r,'Radi',0),node:p.nodeId})])
  const zVector = {kind:'vector',v:[0,0,1]}
  const xyPlane = {kind:'plane',origin:[0,0,0],n:[0,0,1]}
  add('k2OnPlane','Punts restringits a un pla',['Punts','Pla','Rigidesa'],['Objectiu'],[,xyPlane,1],([points,plane,w])=>{
    if (!points?.length || !plane) return [undefined]
    const normal = plane.n || V.cross(xyz(plane.xAxis || plane.x), xyz(plane.yAxis || plane.y))
    return [goal('onPlane',points.map(xyz),{origin:xyz(plane.origin),normal:xyz(normal),weight:stiffness(w)})]
  },{listInputs:[0],optional:[0,1]})
  function loadGoal([p,v,w=1]) {
    const force=xyz(v)
    // The indexed overload of the native component always uses unit weighting.
    if (Number.isSafeInteger(p)) return [goal('load',[],{indices:[index(p)],force,weight:1})]
    if (p?.kind !== 'point') return [undefined]
    return [goal('load',[xyz(p)],{force,weight:stiffness(w)})]
  }
  add('k2UnaryLoad','Càrrega puntual',['Punt','Força','Pes'],['Objectiu'],[,zVector,1],loadGoal,{optional:[0]})
  add('k2UnaryLoadLegacy','Càrrega puntual clàssica',['Punt','Força'],['Objectiu'],[,zVector],loadGoal,{optional:[0]})
  add('k2Anchor','Ancoratge',['Punt','Destinació','Rigidesa'],['Objectiu'],[,,10000],([p,t,w])=>{
    if(p==null)return [undefined]
    const source=xyz(p);return [goal('anchor',[source],{target:t==null?source:xyz(t),weight:stiffness(w)})]
  },{optional:[0,1]})
  add('k2IndexedAnchor','Ancoratge per índex',['Punt','Índex','Rigidesa'],['Objectiu'],[,,1000],([p,i,w])=>{
    if(p==null)return [undefined]
    const target=xyz(p);return [goal('anchor',[target],{target,weight:stiffness(w),...(i==null?{}:{indices:[index(i)]})})]
  },{optional:[0,1]})
  add('k2LineSpring','Longitud de corda',['Corba','Longitud','Rigidesa'],['Molla'],[,,10],([g,l,w],p)=>{
    if(g==null)return [undefined]
    const [a,b]=g?.op==='Line'?g.args:withCurve(g,p,c=>[c.pointAtStart,c.pointAtEnd])
    return [spring(xyz(a),xyz(b),l,w)]
  },{optional:[0,1]})
  function endpoints(curve,context){
    return curve?.op==='Line'?curve.args:withCurve(curve,context,c=>[c.pointAtStart,c.pointAtEnd])
  }
  add('k2Show','Mostra la geometria deformada',['Geometria'],['Objectiu'],[],([shape],context)=>{
    if(shape==null)return [undefined]
    if(shape.kind==='point')return [goal('show',[xyz(shape)],{shape:'point'})]
    if(shape.op==='Line')return [goal('show',shape.args,{shape:'Line'})]
    if(shape.op==='Polyline')return [goal('show',shape.args[0],{shape:'Polyline'})]
    const mesh=meshOperation(shape,context,m=>fromNative(m))
    return [goal('show',mesh.vertices,{shape:'mesh',mesh})]
  },{optional:[0]})
  add('k2Angle','Angle entre segments',['Segment A','Segment B','Angle de repòs','Rigidesa'],['Objectiu'],[,,,1],
    ([a,b,rest,w],context)=>{
      if(a==null||b==null)return [undefined]
      const positions=[...endpoints(a,context),...endpoints(b,context)].map(xyz)
      const u=V.sub(positions[1],positions[0]),v=V.sub(positions[3],positions[2])
      if(!Math.hypot(...u)||!Math.hypot(...v))throw Error('Calen dos segments de longitud positiva.')
      const angle=rest==null?Math.atan2(Math.hypot(...V.cross(u,v)),V.dot(u,v)):number(rest,'Angle de repòs')
      return [goal('angle',positions,{angle,weight:stiffness(w)})]
    },{optional:[0,1,2]})
  add('k2Smooth','Suavitza la malla',['Malla','Rigidesa'],['Objectius'],[,1],
    ([shape,w],context)=>[smoothGoals(shape,stiffness(w),context)],{listOutputs:[0]})
  add('k2EqualLength','Iguala les longituds',['Línies','Rigidesa'],['Objectiu'],[,1],([curves,w],context)=>{
    if(!curves?.length)return [undefined]
    const ends=curves.map(c=>endpoints(c,context))
    const positions=[...ends.map(([a])=>xyz(a)),...ends.map(([,b])=>xyz(b))]
    return [goal('equalLength',positions,{weight:stiffness(w)})]
  },{optional:[0],listInputs:[0]})
  add('k2PlasticAnchor','Ancoratge plàstic',['Punt','Límit','Rigidesa'],['Objectiu'],[,1,1],([point,limit,w],p)=>{
    if(point==null)return [undefined]
    return [goal('plasticAnchor',[xyz(point)],{limit:number(limit,'Límit',0),weight:stiffness(w),node:p.nodeId})]
  },{optional:[0]})
  add('k2ClampLength','Límits de longitud',['Línia','Mínim','Màxim','Rigidesa'],['Objectiu'],[,0,10,1],([line,lo,hi,w],p)=>{
    if(line==null)return [undefined]
    const ends=endpoints(line,p)
    const lower=number(lo,'Longitud mínima',0),upper=number(hi,'Longitud màxima',0)
    if(lower>upper)throw Error('La longitud mínima supera la màxima.')
    return [goal('clampLength',ends.map(xyz),{lower,upper,weight:stiffness(w)})]
  },{optional:[0,1,2]})
  add('k2PointSpring','Longitud entre partícules',['Inici','Final','Longitud','Rigidesa'],['Molla'],[,,,10],([a,b,l,w])=>{
    if(Number.isInteger(a)&&Number.isInteger(b))
      return [goal('spring',[],{indices:[index(a),index(b)],weight:stiffness(w),length:number(l??0,'Longitud',0)})]
    return [spring(xyz(a),xyz(b),l,w)]
  },{optional:[2]})
  add('k2EdgeLengths','Longituds de les arestes',['Malla','Factor','Rigidesa'],['Molles'],[,1,1],
    ([m,f,w],p)=>[edgeGoals(m,f,w,p)],{listOutputs:[0]})
  add('k2MeshCorners','Cantonades de malla',['Malla','Angle'],['Punts'],[,3*Math.PI/4],
    ([m,a])=>[corners(m,a)],{listOutputs:[0]})
  add('k2VertexLoads','Càrrega vertical als vèrtexs',['Malla','Càrrega Z'],['Càrregues'],[,-.1],
    ([m,f],p)=>[meshOperation(m,p,(mesh,keep)=>{
      const vs=keep(mesh.vertices()), force=[0,0,number(f,'Càrrega vertical')]
      return Array.from({length:vs.count},(_,i)=>goal('load',[vs.point3dAt(i).map(Math.fround)],{force,weight:1}))
    })],{listOutputs:[0]})
  add('k2Pressure','Pressió sobre la malla',['Malla','Intensitat'],['Objectius'],[,1],
    ([shape,intensity],params)=>[meshOperation(shape,params,(mesh,keep)=>{
      const faces=keep(mesh.faces()),vertices=keep(mesh.vertices())
      if(faces.count>20000)throw Error('Kangaroo admet fins a 20.000 cares per component de pressió.')
      const weight=number(intensity,'Intensitat')
      return Array.from({length:faces.count},(_,i)=>{
        // The original component reads A, B and C as single-precision mesh vertices.
        const points=faces.get(i).slice(0,3).map(id=>vertices.point3dAt(id).map(Math.fround))
        return goal('pressure',points,{weight})
      })
    })],{listOutputs:[0]})
  add('k2Coincident','Coincidència de punts',['Primer punt','Segon punt','Rigidesa'],['Objectiu'],[,,100],
    ([a,b,w])=>a==null||b==null?[undefined]:[goal('coincident',[xyz(a),xyz(b)],{weight:number(w,'Rigidesa')})],
    {optional:[0,1]})
  add('k2Floor','Pla de terra',['Rigidesa'],['Objectiu'],[1],([w])=>
    [goal('floor',[],{weight:number(w,'Rigidesa')})])
  add('k2FrictionFloor','Pla de terra amb fricció',['Punts','Límit','Rigidesa'],['Objectiu'],[,.1,1],
    ([points,limit,w],p)=>points?.length?[goal('frictionFloor',points.map(xyz),{
      limit:number(limit,'Límit'),weight:number(w,'Rigidesa'),node:p.nodeId,
    })]:[undefined],{listInputs:[0],optional:[0]})
  add('k2OnCurve','Punts restringits a una corba',['Punts','Corba','Rigidesa'],['Objectiu'],[,,1],
    ([points,curve,w],p)=>points?.length&&curve?[goal('onCurve',points.map(xyz),{
      shape:withCurve(curve,p,c=>c.encode()),weight:number(w,'Rigidesa'),
    })]:[undefined],{listInputs:[0],optional:[0,1]})
  add('k2OnMesh','Punts restringits a una malla',['Punts','Malla','Rigidesa'],['Objectiu'],[,,1],
    ([points,mesh,w],p)=>points?.length&&mesh?[goal('onMesh',points.map(xyz),{
      shape:meshOperation(mesh,p,m=>{
        const {vertices,faces}=fromNative(m)
        return {vertices,faces}
      }),weight:number(w,'Rigidesa'),
    })]:[undefined],{listInputs:[0],optional:[0,1]})
  add('k2CoLinear','Punts col·lineals',['Punts','Rigidesa'],['Objectiu'],[,1],([points,w])=>
    points?.length?[goal('coLinear',points.map(xyz),{weight:number(w,'Rigidesa')})]:[undefined],
    {listInputs:[0],optional:[0]})
  const solvers=[
    ['k2LegacySolver','Solucionador clàssic de Kangaroo','legacy',['Objectius','Reinicia','Llindar','Tolerància','Actiu'],[,false,1e-15,.01,true]],
    ['k2Solver','Solucionador Kangaroo','solver',['Objectius','Reinicia','Llindar','Tolerància','Actiu'],[,false,1e-15,.0001,true]],
    ['k2StepSolver','Kangaroo pas a pas','step',['Objectius','Tolerància','Moment','Amortiment','Subiteracions','Anima'],[,.0001,false,.99,10,false]],
    ['k2ZombieSolver','Kangaroo estàtic','zombie',['Objectius','Llindar','Tolerància','Màxim d’iteracions'],[,1e-10,.0001,50000]],
  ]
  for(const [type,label,kind,inputs,defaults] of solvers)
    add(type,label,inputs,['Iteracions','Posicions','Geometria dels objectius'],defaults,null,
      {optional:[0],computeTree:(trees,p)=>simulate(kind,trees,p)})
}
