import {sequenceLookup} from './gh2-oeis.js'
import {fieldBars,fieldVectors} from './gh2-field-displays.js'
import { V,planes } from './math.js'
import { topology, normalOf, meshNormals,meshData,meshShape,lineValue } from './gh2-mesh-data.js'
import { gradientAt } from './gh2-gradient-evaluate.js'
import { scalarAt } from './gh2-fields.js'
import {gh2GeometryEncoding} from './gh2-geometry.js'
const meta=entries=>({kind:'gh2Metadata',entries})
const plain=v=>v?.kind==='gh2Datum'?v.value:v
const key=s=>String(s).trim().replace(/[.·]/g,'·')
const colourHex=c=>c?.kind==='colour'?'#'+[c.r,c.g,c.b].map(x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,'0')).join(''):undefined
const splitEdge=e=>e.pairs.length>1&&e.pairs.some(([a,b])=>a!==e.pairs[0][0]||b!==e.pairs[0][1])
function facets([shape],p) {
  const m=meshData(shape,p), flags=m.faces.map(()=>({naked:false,split:false}))
  for(const edge of topology(m).edges)for(const face of edge.faces) {
    flags[face].naked ||= edge.faces.length===1
    flags[face].split ||= splitEdge(edge)
  }
  const normals=m.faces.map(f=>({kind:'vector',v:normalOf(m.vertices,f)}))
  return [m.faces.map(indices=>({kind:'gh2Facet',indices})),normals,m.faces.map((f,i)=>{
    const fl=flags[i],name=f.length===3?'tri facet':'quad facet'
    return (fl.naked?'naked':'interior')+', '+(fl.split?'unwelded':'welded')+' '+name
  })]
}
function unweld([shape,angle],p){
  const m=meshData(shape,p),edges=topology(m).edges,normals=m.faces.map(f=>normalOf(m.vertices,f)),limit=plain(angle)?.radians??plain(angle)
  if(!Number.isFinite(limit)||limit<0)throw Error('Cal un angle de separació vàlid.')
  const incident=m.vertices.map(()=>new Map())
  for(const [fi,face] of m.faces.entries())for(const v of face)incident[v].set(fi,fi)
  function root(parent,f){while(parent.get(f)!==f)f=parent.get(f);return f}
  for(const e of edges)for(let i=0;i<e.faces.length;i++)for(let j=0;j<i;j++){
    const a=e.faces[i],b=e.faces[j],theta=Math.acos(Math.max(-1,Math.min(1,V.dot(normals[a],normals[b]))))
    if(theta>=limit)continue
    for(const v of e.pairs[i])if(e.pairs[j].includes(v)){const parent=incident[v];parent.set(root(parent,a),root(parent,b))}
  }
  const copy={...m,vertices:m.vertices.map(p=>p.slice()),faces:m.faces.map(f=>f.slice())}
  for(const ch of ['uv','colours'])if(m[ch]?.length)copy[ch]=m[ch].slice()
  for(const [v,fs] of incident.entries()){
    const ids=new Map()
    for(const f of fs.keys()){
      const component=root(fs,f)
      if(!ids.has(component)){
        const idx=ids.size?copy.vertices.length:v
        ids.set(component,idx)
        if(idx!==v){copy.vertices.push([...m.vertices[v]]);for(const ch of ['uv','colours'])if(copy[ch]?.length)copy[ch].push(m[ch][v])}
      }
      copy.faces[f][m.faces[f].indexOf(v)]=ids.get(component)
    }
  }
  copy.normals=meshNormals({...copy,normals:[]})
  return [meshShape(copy),topology(copy).edges.filter(splitEdge).length-edges.filter(splitEdge).length]
}
function numbers([xs,g]){
  if(!xs.length)return [[]]
  const ns=xs.map(x=>x==null?null:Number(plain(x))),valid=ns.filter(Number.isFinite)
  if(valid.length!==ns.filter(x=>x!==null).length)throw Error('Cal una llista numèrica per al gradient.')
  if(g?.autoBounds?.some(Boolean)&&valid.length){
    let lo=Infinity,hi=-Infinity
    for(const x of valid){lo=Math.min(lo,x);hi=Math.max(hi,x)}
    const d=g.domain.map((v,i)=>g.autoBounds[i]?(i?hi:lo):v)
    if(d[0]===d[1])d[1]=d[0]+1
    g={...g,domain:d}
  }
  return [ns.map(x=>x==null?null:gradientAt(g,x))]
}
const at=p=>p?.origin?p:{kind:'plane',...planes.Top,origin:p?.p||p}
function drawText([pos,text,size,h,v,col,font,bold,italic],p){
  const pl=at(pos)
  if(!Array.isArray(pl.origin)||!pl.origin.every(Number.isFinite))throw Error('Cal un pla o un punt vàlid per situar el text.')
  const s=scalarAt(size,pl.origin)
  if(!(s>0))throw Error('L’alçada del text ha de ser positiva.')
  p.collectPreview?.({kind:'textTag',text:String(plain(text)),plane:{...pl,x:pl.x||pl.xAxis,y:pl.y||pl.yAxis},height:s,color:colourHex(col),justification:1+Number(h),verticalAlign:Number(v),font:font==null?'':String(font),bold:!!bold,italic:!!italic})
  return []
}
function pointOrder([pts,style,lineStyle],p){
  const items=pts.map(v=>v?.kind==='point'?v:null), paint=p.displayGradient
  const color=paint?gradientAt(paint,paint.domain[0]+(p.gradientFraction??0)*(paint.domain[1]-paint.domain[0])):null, gh2Meta=color?{'Display·Colour':color}:{}
  let displayIndex=0
  for(const [i,pt] of items.entries())if(pt){
    displayIndex++
    if(style===1)p.collectPreview?.({...pt,gh2Meta:{...gh2Meta,'Display·Symbol':'circle'}})
    if(style===2||style===3)p.collectPreview?.({kind:'textTag',plane:at(pt),height:0,color:colourHex(color),text:style===2?String(i):displayIndex+'/'+items.length})
    if(!i||!items[i-1]||lineStyle<1||lineStyle>3||V.dist(items[i-1].p,pt.p)<=1e-8)continue
    const line=lineValue(items[i-1].p,pt.p)
    p.collectPreview?.({...line,gh2Meta:{...gh2Meta,...(lineStyle>1?{orderArrow:lineStyle===3?'middle':'end'}:{})}})
  }
  return []
}
const bulkKeys=['Display·Colour','Display·Symbol','Display·Size','Display·SymbolAngle','Display·Stroke','Display·Dashes','Display·Diffuse','Display·Glow','Display·Style','Rhino·Name','Rhino·Colour','Rhino·Layer','Rhino·State','Rhino·PlotColour','Rhino·PlotWeight','Display·Dashes','Rhino·PlotScale','Rhino·SectionHatch','Rhino·SectionAngle','Rhino·SectionScale']
export const render16Ops={
  gh2OeisLookup:sequenceLookup,
  gh2EmapShader:([value],p)=>{
    if(value==null)return []
    const name=p.environmentMap
    if(name!=='normal map.png'&&!Object.hasOwn(globalThis.tracaEnvironmentMaps||{},name))
      throw Error('Falta el mapa d’entorn '+(name||'de la definició')+'.')
    let source=value
    while(['Move','Rotate','Scale','Mirror','ProjectPlane'].includes(source?.op))source=source.args[0]
    let valid=source?.kind==='shape'&&['Native','PolygonMesh','Sphere','Torus','DomainBox','GridMesh','Cylinder'].includes(source.op)
    if(valid&&source.op==='Native'){
      const k=p.kernel??p.model?.r, decode=()=>k.CommonObject.decode(gh2GeometryEncoding(source))
      const geom=p.nativeInput?p.nativeInput(source,decode):decode()
      try{valid=geom?.isValid&&(geom instanceof k.Surface||geom instanceof k.Brep||geom instanceof k.Mesh||geom instanceof k.Extrusion)}
      finally{if(!p.nativeInput)geom?.delete()}
    }
    if(!valid)throw Error('El mapa d’entorn necessita una superfície o malla.')
    p.collectPreview?.({...value,gh2Meta:{...value.gh2Meta,environmentMap:name}})
    return []
  },
  gh2FieldVectorDisplay:fieldVectors,gh2FieldBarDisplay:fieldBars,
  gh2DrawText3D:drawText,gh2PointOrder:pointOrder,gh2MeshFacets:facets,gh2UnweldMesh:unweld,gh2NumbersToColours:numbers,
  gh2DisplayMetaObject:([v],p)=>[meta({...v?.entries,...p.displayEntries})],
  gh2CreateMetaData:([names,values])=>{
    if(names.length!==values.length)throw Error('El nombre de claus i de valors és diferent.')
    return [meta(Object.fromEntries(names.flatMap((n,i)=>n==null||values[i]==null?[]:[[key(n),plain(values[i])]])))]
  },
  gh2HarvestMetaData:([v])=>[meta({...v?.gh2Meta})],
  gh2ExplodeMetaData:([v])=>{if(v?.kind!=='gh2Metadata')throw Error('Cal un conjunt de metadades.');return [Object.keys(v.entries),Object.values(v.entries)]},
  gh2BulkAssignMetaData:([v,...attrs])=>{
    const supplied=Object.fromEntries(attrs.flatMap((x,i)=>x==null?[]:[[bulkKeys[i],plain(x)]])),entries={...v?.gh2Meta,...supplied}
    return [v&&typeof v==='object'?{...v,gh2Meta:entries}:{kind:'gh2Datum',value:v,gh2Meta:entries},meta(entries)]
  }
}
export const render16Trees={
  gh2NumbersToColours:(inputs,p,work,solveMapped)=>{
    if(p.numbersAccess!==2)return solveMapped({outputs:['Colours'],listInputs:[0],listOutputs:[0],compute:numbers},inputs,p,work)
    const xs=inputs[0].branches.flatMap(b=>b.items),g=inputs[1].branches.flatMap(b=>b.items)
    if(!g.length)return [{branches:[]}]
    if(g.length!==1)throw Error('El mode arbre necessita un únic gradient.')
    const [cols]=numbers([xs,g[0]])
    work.consume(xs.length)
    let offset=0
    return [{branches:inputs[0].branches.map(b=>{const items=cols.slice(offset,offset+b.items.length);offset+=items.length;return {path:[...b.path],items}})}]
  }
}
