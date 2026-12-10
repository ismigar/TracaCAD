import { components, isGeometry, solveGraph, treeItems, validateGraph, valueText } from './graph.js'
import { parseGraphJSON } from './graph-json.js'
import { readGHArchive, graphFromGHArchive } from './gh-files.js'
import { parseGrasshopper2 } from './gh2-files.js'

export const playerFileLimit = 4 * 1024 * 1024
const magnitude = 1e12
const allowed = new Set(`
  number integer boolean slider panel gh2Panel relay pi addition subtraction multiply division modulo
  minimum maximum greater less equals abs negative sqrt sine cosine radians degrees floor ceil
  series range listLength reverse dispatch pointXYZ pointParam vectorXYZ distance line circle circle3pt
  polyline sphere gh2ItemFromIndex gh2CullByIndex gh2ReverseList gh2FacetFromIndices gh2IndicesFromFacet
  gh2ConstructMesh gh2MeshCounts gh2MeshFacet gh2MeshVertices gh2MeshVertex gh2VertexRoommates gh2VertexFacets
`.trim().split(/\s+/))
const neutral = new Set(['name','nickname','componentGuid','gh2Guid','gh2Class','inputNames','outputNames','preview','optionalPorts'])
const fields = new Set(['defaults','value','min','max','step','interval','gh2Indexing'])
const ban = (why) => { throw Error(why) }
const safe = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= magnitude
const text = (v, fallback) => typeof v==='string' && v.trim() ? v.trim().slice(0,120) : fallback
const plain = (x) => !!x && typeof x==='object' && !Array.isArray(x)
const fixed = (x, ...keys) => Object.keys(x).every(k=>keys.includes(k))
const coordinate = (v) => Array.isArray(v) && v.length===3 && v.every(safe)
function defaultsValue(v, budget, treeAllowed=true) {
  if(--budget.left < 0) ban('Massa valors desats per al reproductor.')
  if(v===null || safe(v) || typeof v==='boolean' || typeof v==='string' && v.length<=512) return v
  if(coordinate(v)) return [...v]
  if(v?.kind==='point' && fixed(v,'kind','p') && coordinate(v.p)) return {kind:'point',p:[...v.p]}
  if(v?.kind==='vector' && fixed(v,'kind','v') && coordinate(v.v)) return {kind:'vector',v:[...v.v]}
  if(v?.kind==='plane' && fixed(v,'kind','origin','x','y','n') && [v.origin,v.x,v.y,v.n].every(coordinate))
    return {kind:'plane',origin:[...v.origin],x:[...v.x],y:[...v.y],n:[...v.n]}
  if(v?.kind==='plane' && fixed(v,'kind','origin','xAxis','yAxis') && [v.origin,v.xAxis,v.yAxis].every(coordinate))
    return {kind:'plane',origin:[...v.origin],xAxis:[...v.xAxis],yAxis:[...v.yAxis]}
  if(v?.kind==='domain' && fixed(v,'kind','min','max') && safe(v.min) && safe(v.max))
    return {kind:'domain',min:v.min,max:v.max}
  if(v?.kind==='colour' && fixed(v,'kind','r','g','b','a') &&
    [v.r,v.g,v.b,v.a??255].every(n=>safe(n)&&n>=0&&n<=255))
    return {kind:'colour',r:v.r,g:v.g,b:v.b,a:v.a??255}
  if(treeAllowed && plain(v) && fixed(v,'branches') && Array.isArray(v.branches) && v.branches.length<=64)
    return {branches:v.branches.map(b=>{
      if(!plain(b)||!fixed(b,'path','items')||!Array.isArray(b.path)||!b.path.length||b.path.length>12||
        !b.path.every(i=>Number.isSafeInteger(i)&&i>=0&&i<=100000)||!Array.isArray(b.items)||b.items.length>256)
        ban('Branca de dades no admesa pel reproductor.')
      return {path:[...b.path],items:b.items.map(value=>defaultsValue(value,budget,false))}
    })}
  return ban('El reproductor només admet valors literals i dades geomètriques simples, no referències ni objectes incrustats.')
}
const booleanValue = (x) => typeof x==='boolean'
const editable = new Set(['number','integer','boolean','slider','panel'])
function sliderSettings(p) {
  const min=p.min??0,max=p.max??10,step=p.step??1,value=p.value??5
  if(![min,max,step,value].every(safe)||min>value||value>max||step<=0||min>=max||
      p.interval!==undefined && ![0,1].includes(p.interval))
    ban('Control lliscant fora de rang o amb una escala no admesa.')
  return {min,max,step,value}
}
function validInput(v, f) {
  if(f.type==='boolean') return booleanValue(v)
  if(f.type==='panel') return typeof v==='string'&&v.length<=512
  if(!safe(v)) return false
  if(f.type==='integer') return Number.isSafeInteger(v)
  if(f.type!=='slider') return true
  const increments=(v-f.min)/f.step
  return v>=f.min&&v<=f.max&&Number.isFinite(increments)&&
    (Math.abs(increments-Math.round(increments))<=Math.max(1,Math.abs(increments))*Number.EPSILON*16||
     Math.abs(increments-Math.round(increments))<1e-8)
}

export function prepareGraphPlayer(graph) {
  validateGraph(graph)
  if(!graph.nodes.length||graph.nodes.length>200||graph.links.length>800)
    ban('El reproductor admet entre 1 i 200 blocs i fins a 800 cables.')
  if(graph.goldResourcePath||graph.warnings?.length)
    ban('El fitxer porta avisos o dependències que el reproductor no pot resoldre. Obre’l a l’editor de grafs per revisar-lo.')
  const names=new Map(), types=new Map(), budget={left:4096}, ports=new Map()
  const nodes=graph.nodes.map(n=>{
    const params=n.params??{}, def=components[n.type]
    const name=text(params.nickname,text(params.name,def?.label??n.type))
    if(!allowed.has(n.type)||!def?.compute)
      ban('Bloc no admès al reproductor: '+name+'. Obre’l a l’editor de grafs per revisar-lo.')
    if(!plain(params)||Object.keys(params).some(k=>!neutral.has(k)&&!fields.has(k))||
       n.disabled || n.muted)
      ban('Opcions no admeses al reproductor: '+name+'.')
    for(const side of ['inputNames','outputNames']) if(params[side]!==undefined&&
      (!Array.isArray(params[side])||params[side].length!==def[side==='inputNames'?'inputs':'outputs'].length))
      ban('La configuració de ports de '+name+' no coincideix amb la del reproductor.')
    const p={}
    if(params.defaults!==undefined){
      if(!(plain(params.defaults)||Array.isArray(params.defaults))) ban('Valors de ports invàlids.')
      p.defaults={}
      for(const [key,value] of Object.entries(params.defaults)){
        if(!/^(0|[1-9][0-9]*)$/.test(key)||+key>=def.inputs.length)ban('Port persistent fora de rang.')
        p.defaults[key]=defaultsValue(value,budget)
      }
    }
    if(n.type==='slider')Object.assign(p,sliderSettings(params))
    else if(params.value!==undefined)p.value=defaultsValue(params.value,budget,false)
    if(params.gh2Indexing!==undefined){
      if(!['gh2ItemFromIndex','gh2CullByIndex','gh2MeshFacet','gh2MeshVertex','gh2VertexRoommates','gh2VertexFacets'].includes(n.type)||
        !plain(params.gh2Indexing)||!fixed(params.gh2Indexing,'1')||![0,1,2,3].includes(params.gh2Indexing[1]))
        ban('Mode d’indexació desconegut.')
      p.gh2Indexing={1:params.gh2Indexing[1]}
    }
    names.set(n.id,name)
    types.set(n.id,def)
    ports.set(n.id,params.outputNames??def.outputs)
    return {id:n.id,type:n.type,x:0,y:0,params:p}
  })
  const inbound=new Map(nodes.map(n=>[n.id,0])), activeOutputs=new Map(), seen=new Set(), adjacency=new Map()
  const links=graph.links.map(({from,to,out,input})=>{
    if(out>=types.get(from).outputs.length||input>=types.get(to).inputs.length)
      ban('Cable a un port no admès.')
    const key=JSON.stringify([from,to,out,input])
    if(seen.has(key))ban('Cable duplicat.')
    seen.add(key)
    inbound.set(to,inbound.get(to)+1)
    if(!adjacency.has(from))adjacency.set(from,[])
    adjacency.get(from).push(to)
    if(!activeOutputs.has(from))activeOutputs.set(from,new Set())
    activeOutputs.get(from).add(out)
    return {from,to,out,input}
  })
  const queue=nodes.filter(n=>!inbound.get(n.id)).map(n=>n.id)
  const controls=nodes.flatMap(n=>{
    if(inbound.get(n.id)||!editable.has(n.type))return []
    const {value,min,max,step,defaults}=n.params
    const literal=defaults?.[0]
    if(literal?.branches||plain(literal)||Array.isArray(literal))return []
    const field={id:n.id,type:n.type,label:names.get(n.id),min,max,step}
    const v=literal ?? value ?? (n.type==='boolean'?false:n.type==='panel'?'':0)
    return validInput(v,field)?[{...field,value:v}]:[]
  })
  for(let i=0;i<queue.length;i++)for(const dest of adjacency.get(queue[i])??[])
    if(inbound.set(dest,inbound.get(dest)-1).get(dest)===0)queue.push(dest)
  if(queue.length!==nodes.length)ban('El reproductor no admet cicles de connexions.')
  const outputs=nodes.flatMap(n=>types.get(n.id).outputs.flatMap((label,out)=>
    activeOutputs.get(n.id)?.has(out)?[]:[{id:n.id,out,label:names.get(n.id)+' · '+text(ports.get(n.id)[out],label)}]))
  const executable={name:text(graph.name,'Definició de graf'),nodes,links}
  return {name:executable.name,controls,outputs,run(values=new Map()){
    const overrides=new Map()
    for(const control of controls){
      const v=values.has(control.id)?values.get(control.id):control.value
      if(!validInput(v,control))ban('Revisa el valor de «'+control.label+'».')
      overrides.set(control.id,v)
    }
    const graph={...executable,nodes:nodes.map(n=>{
      if(!overrides.has(n.id))return n
      const value=overrides.get(n.id), params={...n.params,value}
      if(params.defaults?.[0]!==undefined)params.defaults={...params.defaults,0:value}
      return {...n,params}
    })}
    const solved=solveGraph(graph,undefined,{work:{left:40000,consume(n){
      this.left-=n
      if(this.left<0)ban('La definició supera el pressupost de càlcul del reproductor.')
    }}})
    if(solved.errors.size||solved.warnings.size){
      const [id,message]=solved.errors.entries().next().value??solved.warnings.entries().next().value
      ban(names.get(id)+' · '+(message instanceof Set?[...message].join(' · '):message))
    }
    const geometry=[]
    const results=outputs.map(o=>{
      const items=treeItems(solved.results.get(o.id)?.[o.out])
      for(const v of items)if(isGeometry(v)){
        if(!['Point','Line','Circle','Sphere','Polyline','PolygonMesh'].includes(v.op??'Point'))
          ban('Tipus de geometria no disponible al reproductor.')
        if(geometry.length===256)ban('El reproductor no admet més de 256 objectes geomètrics en una execució.')
        geometry.push(v)
      }
      return {...o,count:items.length,preview:items.slice(0,6).map(v=>valueText(v).slice(0,100))}
    })
    return {results,geometry}
  }}
}

export async function readGraphPlayer(bytes,filename) {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>playerFileLimit)ban('El fitxer ha de pesar menys de 4 MiB.')
  const ext=String(filename).split('.').at(-1).toLowerCase()
  let graph
  if(ext==='tgraph'){
    graph=parseGraphJSON(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    if(graph?.format!=='traca-graph'||graph.version!==1)ban('Versió de graf de Traça no admesa.')
  }else if(ext==='ghz')graph=parseGrasshopper2(bytes,filename)
  else if(['gh','ghx'].includes(ext)){
    const {root,format}=await readGHArchive(bytes)
    if(format!==ext)ban('El contingut no coincideix amb el format del fitxer.')
    graph=await graphFromGHArchive(root)
  }else ban('Tria un fitxer .tgraph, .gh, .ghx o .ghz.')
  return prepareGraphPlayer(graph)
}
