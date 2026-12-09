import {owned} from './model.js'
import {V} from './math.js'
import {curveLengthMap} from './graph-curves.js'
import {put} from './cad-geometry19.js'
import {zipSync} from 'three/addons/libs/fflate.module.js'

const leaf=s=>String(s).split(/[\\/]/).pop()
const bytes64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const basename=s=>leaf(s).toLocaleLowerCase()
export function editArchive(m,callback){
 const k=m.subdKernel;if(!k)throw Error('Cal carregar el nucli d’intercanvi 3DM.')
 return owned(t=>{
  const d=t(k.File3dm.fromByteArray(m.bytes())),result=callback(d,k,t),opts=t(new k.File3dmWriteOptions());opts.version=8;opts.saveUserData=true
  const next=m.r.File3dm.fromByteArray(d.toByteArray(opts));if(!next)throw Error('No s’ha pogut verificar l’arxiu 3DM.')
  const layer=m.activeLayer;m.swap(next);m.activeLayer=layer;return result
 })
}
function withTable(d,tab,t){t({delete:()=>d.delete.call(tab)});return tab}
export function readEarth(m){return owned(t=>{const a=t(m.settings.earthAnchorPoint);return [a.earthBasepointLatitude,a.earthBasepointLongitude,a.earthBasepointElevation,a.modelBasePoint,a.modelNorth,a.modelEast]})}
export function setEarth(m,latitude,longitude,elevation,origin,northPoint){
 if(![latitude,longitude,elevation,...origin,...northPoint].every(Number.isFinite)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw Error('Latitud entre −90 i 90 i longitud entre −180 i 180 graus.')
 const n=V.sub(northPoint,origin);n[2]=0;if(Math.hypot(...n)<=1e-10)throw Error('Cal una direcció nord horitzontal amb longitud.')
 return owned(t=>{const a=t(m.settings.earthAnchorPoint);a.earthBasepointLatitude=latitude;a.earthBasepointLongitude=longitude;a.earthBasepointElevation=elevation;a.modelBasePoint=origin;a.modelNorth=V.unit(n);a.modelEast=V.cross(a.modelNorth,[0,0,1]);m.settings.earthAnchorPoint=a;return []})
}
const builtins={Continuous:[1],Dashed:[5,-3],Dotted:[.15,-2],DashDot:[5,-2,.15,-2],Hidden:[3,-2],Center:[8,-2,2,-2]}
export function linetypes(m){
 return owned(t=>{const lt=withTable(m.doc,m.doc.linetypes(),t);return [...new Set([...Object.keys(builtins),...Array.from({length:lt.count},(_,i)=>t(lt.get(i)).name)])]})
}
export function assignLinetype(m,ids,name){
 m.editable(ids)
 return editArchive(m,(d,k,t)=>{
  const list=withTable(d,d.allLinetypes,t),objects=withTable(d,d.objects,t)
  let style=t(list.findName(name))
  if(!style){const pat=builtins[name];if(!pat)throw Error('Tipus de línia absent del document.');const add=t(new k.Linetype());add.name=name;for(const n of pat)add.appendSegment(Math.abs(n),n>0);list.add(add);style=t(list.findName(name))}
  if(!style)throw Error('No s’ha pogut crear el patró de línia.')
  for(const id of ids){const a=t(t(objects.findId(id)).attributes);a.linetypeIndex=style.linetypeIndex;a.linetypeSource=k.ObjectLinetypeSource.LinetypeFromObject}
  return ids
 })
}
const styleCache=new WeakMap()
export function patternFor(m,id){
 if(!m.subdKernel)return null
 let cached=styleCache.get(m)
 if(!cached||cached.doc!==m.doc||cached.rev!==m.revision){
  const byId=new Map(),test=m.doc.linetypes()
  let hasStyles
  try{hasStyles=test.count>0}finally{m.doc.delete.call(test)}
  if(!hasStyles){styleCache.set(m,{doc:m.doc,rev:m.revision,byId});return null}
  owned(t=>{
   const d=t(m.subdKernel.File3dm.fromByteArray(m.bytes())),tab=withTable(d,d.allLinetypes,t)
   if(!tab.count)return
   const os=withTable(d,d.objects,t),layers=withTable(d,d.allLayers,t),styles=new Map()
   for(const object of os){
    const o=t(object),a=t(o.attributes)
    let ix=a.linetypeIndex
    if(a.linetypeSource.value!==1){const l=t(layers.findIndex(a.layerIndex));ix=l?.linetypeIndex}
    if(ix==null||ix<0)continue
    if(!styles.has(ix)){const lt=t(tab.findIndex(ix));styles.set(ix,lt?.segmentCount?{name:lt.name,segments:Array.from({length:lt.segmentCount},(_,i)=>lt.getSegment(i))}:null)}
    byId.set(a.objectId,styles.get(ix))
   }
  })
  cached={doc:m.doc,rev:m.revision,byId};styleCache.set(m,cached)
 }
 return cached.byId.get(id)||null
}
export function dashIntervals(pattern,length,scale=1){
 if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(length)||length<=0)throw Error('Escala o longitud de línia invàlida.')
 const period=pattern.reduce((s,[n])=>s+Math.abs(n),0)*scale
 if(!Number.isFinite(period)||period<=1e-10||Math.ceil(length/period)*pattern.length>20000)throw Error('El patró genera massa segments.')
 const intervals=[]
 for(let a=0;a<length-1e-9;){for(const [v,on] of pattern){const b=Math.min(length,a+Math.abs(v)*scale);if(on&&b>a+1e-10)intervals.push([a,b]);a=b;if(a>=length-1e-9)break}}
 return intervals
}
export function extractLinetype(m,ids){
 return owned(t=>ids.flatMap(id=>m.withObject(id,(g,a)=>{
  if(!(g instanceof m.r.Curve))throw Error('Selecciona corbes amb tipus de línia.')
  const lt=patternFor(m,id),map=curveLengthMap(g),scale=Number(m.documentText('tracacad.linetype-scale'))||1
  const parts=lt?dashIntervals(lt.segments,map.total,scale):[[0,map.total]]
  return parts.map(([a,b])=>{const s=t(g.trim(map.parameter(a),map.parameter(b)));if(!s)throw Error('No es pot extreure el tram del patró.');return put(m,s,t,'Segment de tipus de línia')})
 })))
}
export function nativeImportTables(m,bytes,key){
 return editArchive(m,(d,k,t)=>{
  const source=t(k.File3dm.fromByteArray(bytes));if(!source)throw Error('El fitxer no és 3DM.')
  const src=withTable(source,source[key],t),dst=withTable(d,d[key],t),used=new Set()
  for(let i=0;i<dst.count;i++)used.add(t(dst.get(i)).name.toLowerCase())
  let count=0
  for(let i=0;i<src.count;i++){const v=t(src.get(i));if(!v.name||used.has(v.name.toLowerCase()))continue;const before=dst.count;dst.add(v);if(dst.count!==before+1)throw Error('El 3DM no ha pogut incorporar «'+v.name+'».');used.add(v.name.toLowerCase());count++}
  if(!count)throw Error('El fitxer no conté cap entrada nova per importar.')
  return {message:count+' elements natius incorporats al document.'}
 })
}
export function nativePlaneNames(m){
 return owned(t=>{const k=m.subdKernel,d=t(k.File3dm.fromByteArray(m.bytes())),c=withTable(d,d.allNamedConstructionPlanes,t);return Array.from({length:c.count},(_,i)=>t(c.get(i)).name)})
}
export function readModifier(m,id,type){
 return owned(t=>{const k=m.subdKernel,d=t(k.File3dm.fromByteArray(m.bytes())),o=withTable(d,d.objects,t),a=t(t(o.findId(id)).attributes),mods=t(a.file3dmMeshModifiers),value=t(mods[type]);if(!value)return {}
  return Object.fromEntries(({
   curvePiping:['on','radius','segments','accuracy','faceted'],thickening:['on','distance','bothSides','solid','offsetOnly'],displacement:['on','blackPoint','whitePoint','mappingChannel','textureId','initialQuality'],shutLining:['on','faceted','autoUpdate'],
  }[type]||[]).map(name=>[name,value[name]]))})
}
const nonzeroGuid=/^(?!00000000-0000-0000-0000-000000000000$)[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
export function setModifier(m,ids,type,p){
 m.editable(ids)
 if(type==='curvePiping'&&(!(p.radius>0)||!Number.isInteger(p.segments)||p.segments<3||p.segments>256))throw Error('Radi positiu i entre 3 i 256 costats.')
 if(type==='thickening'&&(!Number.isFinite(p.distance)||!p.distance))throw Error('El gruix ha de ser diferent de zero.')
 if(type==='displacement'&&(!(p.whitePoint>p.blackPoint)||!Number.isInteger(p.mappingChannel)||p.mappingChannel<1||!nonzeroGuid.test(p.textureId)))throw Error('Cal una textura per GUID, un canal positiu i alçades ordenades.')
 if(type==='shutLining'&&(!nonzeroGuid.test(p.curveId)||!(p.radius>0)))throw Error('Cal una corba de guia i un radi positiu.')
 if(type==='shutLining'&&!m.withObject(p.curveId,g=>g instanceof m.r.Curve))throw Error('La guia ha de ser una corba.')
 ids.forEach(id=>m.withObject(id,g=>{if(type==='curvePiping'?!(g instanceof m.r.Curve):![m.r.Mesh,m.r.Brep,m.r.Extrusion,m.r.Surface].some(K=>g instanceof K))throw Error('La geometria no admet aquest modificador.')}))
 return editArchive(m,(d,k,t)=>{
  const objects=withTable(d,d.objects,t)
  for(const id of ids){
   const a=t(t(objects.findId(id)).attributes),mods=t(a.file3dmMeshModifiers),v=t(mods[type])||t(mods['create'+type[0].toUpperCase()+type.slice(1)]())
   if(!v)throw Error('El nucli no ha pogut crear el modificador natiu.')
   for(const [field,value] of Object.entries(p))if(field in v&&field!=='curveId'&&field!=='radius'||field==='radius'&&type==='curvePiping')v[field]=value
   if(type==='shutLining'){if(!v.getCurves().includes(p.curveId))v.addCurve(p.curveId);v.setCurveEnabled(p.curveId,true);v.setCurveRadius(p.curveId,p.radius);v.setCurvePull(p.curveId,true)}
  }
  return ids
 })
}
export function inspect3dm(r,bytes){
 return owned(t=>{const d=t(r.File3dm.fromByteArray(bytes));if(!d)throw Error('La capçalera o l’arxiu 3DM no es pot llegir.')
  const o=withTable(d,d.objects(),t),bad=[],kinds={}
  for(let i=0;i<o.count;i++){try{const ob=t(o.get(i)),g=t(ob.geometry()),a=t(ob.attributes());if(!g?.isValid)bad.push(a.id);const n=g?.constructor?.name||'Unknown';kinds[n]=(kinds[n]||0)+1}catch{bad.push('índex '+i)}}
  return {count:o.count,invalid:bad,kinds}
 })
}
function textureRefs(m){
 return owned(t=>{const table=withTable(m.doc,m.doc.materials(),t),names=new Set()
  for(let i=0;i<table.count;i++){const mat=t(table.get(i));for(const method of ['getBitmapTexture','getBumpTexture','getEnvironmentTexture','getTransparencyTexture']){const tex=typeof mat[method]==='function'?t(mat[method]()):null;if(tex?.fileName)names.add(tex.fileName)}}
  return [...names]})
}
export function embeddedAssets(m,onlyTextures=true){
 return owned(t=>{
  const refs=new Set(textureRefs(m).map(basename)),paths=new Map(),d=t(m.r.File3dm.fromByteArray(m.bytes())),table=withTable(d,d.embeddedFiles(),t)
  for(let i=0;i<table.count;i++){
   const item=t(table.get(i)),path=item.fileName;if(!path||onlyTextures&&!refs.has(basename(path)))continue
   const name=leaf(path);if(!name||name==='.'||name==='..'||paths.has(name))throw Error('Múltiples fitxers incrustats comparteixen nom o no es poden extreure.')
   const encoded=d.getEmbeddedFileAsBase64(path);if(!encoded)throw Error('No es pot llegir el fitxer incrustat '+name)
   paths.set(name,bytes64(encoded))
  }
  return paths
 })
}
export function textureZip(m,onlyTextures=true){
 const files=embeddedAssets(m,onlyTextures);if(!files.size)throw Error('El 3DM no conté cap imatge incrustada per extreure.')
 return zipSync(Object.fromEntries(files),{level:0})
}
export function packTextureAssets(m,files){
 const refs=textureRefs(m),mapped=new Map(),existing=new Set(embeddedAssets(m,false).keys())
 for(const [path,bytes] of files){const matches=refs.filter(s=>basename(s)===basename(path));if(matches.length!==1)throw Error('La imatge '+path+' no correspon a una ruta de material única.');if(existing.has(leaf(matches[0]))||mapped.has(matches[0]))throw Error('La textura ja està incrustada o duplicada.');if(!bytes.length||bytes.length>32*1024*1024)throw Error('Mida de textura invàlida.');mapped.set(matches[0],bytes)}
 return owned(t=>{const tab=withTable(m.doc,m.doc.embeddedFiles(),t);for(const [path,bytes] of mapped){const f=t(m.r.EmbeddedFile.fromByteArray(bytes));if(!f)throw Error('El 3DM no pot incrustar el fitxer.');f.fileName=path;tab.add(f)}return mapped.size})
}

export function displayedCurve(m,id,data){
 if(!data.paths.length)return data
 const scale=Number(m.documentText('tracacad.linetype-scale'))||1,shown=m.documentText('tracacad.linetype-display')!=='0'
 return owned(t=>m.withObject(id,(g,a)=>{
  if(!(g instanceof m.r.Curve))return data
  const bits=a.objectDecoration.value,pat=shown?patternFor(m,id):null
  if(!bits&&!pat?.segments.some(s=>!s[1]))return data
  let paths=data.paths
  if(pat?.segments.some(s=>!s[1])){
   const total=curveLengthMap(g),ink=dashIntervals(pat.segments,total.total,scale)
   paths=ink.map(([a,b])=>{const u=total.parameter(a),v=total.parameter(b);if(g.isLinear())return [g.pointAt(u),g.pointAt(v)];return Array.from({length:9},(_,i)=>g.pointAt(total.parameter(a+(b-a)*i/8)))})
  }
  if(bits){paths=paths.slice();const d=g.domain,L=curveLengthMap(g).total,height=Math.max(1e-7,Math.min(L*.16,scale*2))
   for(const [flag,u,sign] of [[8,d[0],1],[16,d[1],-1]])if(bits&flag){const p=g.pointAt(u),dir=V.unit(V.mul(g.tangentAt(u),sign)),side=V.unit(V.cross(dir,Math.abs(dir[2])<.9?[0,0,1]:[0,1,0])),base=V.add(p,V.mul(dir,height));paths.push([V.add(base,V.mul(side,height*.36)),p,V.sub(base,V.mul(side,height*.36))])}
  }
  return {...data,paths}
 }))
}
