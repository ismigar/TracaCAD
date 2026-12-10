import { dashIntervals, patternFor } from './cad-archive19.js'
import {applyPrintDisplay,objectPlotStyle,printDisplayMode} from './cad-print-display.js'
import {geometryFor} from './display.js'
import {V} from './math.js'
import {applyModelCamera,captureModelCamera} from './cad-viewlayout20.js'
import {form18} from './cad-interface18.js'
import {hiddenInView,hiddenLayerIds,replaceViewVisibility,visibilityFilter,visibilityInView} from './cad-view-visibility.js'
import {kept,objectPlanes,sectionPathRuns,sectionPolygon,viewportSections} from './viewport-clipping.js'
import {clippingState} from './cad-clipping.js'

const importedPages=new WeakMap()
export function setNativePages(m,pages){
  const first=pages[0]
  importedPages.set(m,{pages:pages.map(p=>({...p,active:p.details[0]?.id??null})),active:first?.id??null})
}
const archiveKey='tracacad.page-layouts.v1'
const nativeRevisionKey='tracacad.page-layouts.native-revision.v1'
export const savedLayoutRevision=m=>m.documentText(nativeRevisionKey)
const spec=(label,args=[],n=0)=>[label,'Disposició de pàgina',args,n]
const point=label=>({type:'point',label}), txt=label=>({type:'text',label})
export const pageCommands={
  Layout:spec('Crea una disposició de pàgina'),LayoutOne:spec('Pàgina amb un detall'),LayoutFour:spec('Pàgina amb quatre detalls'),
  Layouts:spec('Gestiona les pàgines'),LayoutProperties:spec('Edita el paper i el títol'),CopyLayout:spec('Duplica la pàgina'),
  ExportLayout:spec('Exporta plànols seleccionats en 3DM'),
  ImportLayout:spec('Importa plànols des d’un 3DM'),
  SectionStyles:spec('Edita els estils de secció amb nom del 3DM v9'),
  ChangeSpace:spec('Mou o copia objectes entre el model i el paper'),
  CopyViewportToDetail:spec('Copia o mou una vista del model a un detall nou'),
  CopyDetailToViewport:spec('Copia la càmera d’un detall a una vista del model'),
  DetailAdd:spec('Afegeix un detall rectangular',[point('Primer vèrtex al paper (mm)'),point('Vèrtex oposat al paper (mm)')]),
  DetailFromCurve:spec('Crea un detall amb una corba tancada del pla del paper',[],1),
  NextDetail:spec('Activa el detall següent'),PrevDetail:spec('Activa el detall anterior'),
  HideInDetail:spec('Amaga objectes al detall',[],1),ShowInDetail:spec('Mostra els objectes del detall'),
  ShowSelectedInDetail:spec('Mostra objectes ocults que triïs del detall'),
  HideLayersInDetail:spec('Amaga una capa al detall',[txt('Nom o índex de la capa')]),ShowLayersInDetail:spec('Mostra les capes amagades del detall'),
  SetDetailBorder:spec('Substitueix el contorn del detall per una corba tancada del pla del paper',[],1),
  PagePrint:spec('Imprimeix el model o la pàgina'),
}
export const pageVariants={
  'layout enter enter enter 1 enter enter':'LayoutOne','layout enter enter enter 4 enter enter':'LayoutFour',
  'detail add':'DetailAdd','detail fromcurve':'DetailFromCurve',print:'PagePrint',
}
export function pages(m){
  const stored=m.documentText(archiveKey)
  const native=importedPages.get(m)??{pages:[],active:null}
  const state=stored?JSON.parse(stored):structuredClone(native)
  if(!Array.isArray(state.pages))throw Error('Les disposicions de pàgina del document són invàlides.')
  if (state.revision&&native.pages.length&&state.revision===m.documentText(nativeRevisionKey)) {
    const saved=new Map(state.pages.map(page=>[page.id,page]))
    const merged=structuredClone(native)
    if (merged.pages.some(page=>page.id===state.active)) merged.active=state.active
    for (const page of merged.pages) {
      const old=saved.get(page.id)
      if (page.details.some(detail=>detail.id===old?.active)) page.active=old.active
      for (const detail of page.details) {
        const previous=old?.details.find(item=>item.id===detail.id)
        const scale=(detail.rect[3]-detail.rect[1])/detail.pose?.span
        if (previous?.scale>0&&Math.abs(previous.scale-scale)<1e-8*scale) detail.scale=previous.scale
        if (!previous?.shown?.length||detail.layerIds.length) continue
        const expected=new Set(m.entries().filter(visibilityFilter(m,previous)).map(entry=>entry.id))
        if (detail.hidden.length===expected.size&&detail.hidden.every(id=>expected.has(id))) {
          detail.hidden=previous.hidden
          detail.layerIds=previous.layerIds
          detail.layers=previous.layers
          detail.shown=previous.shown
        }
      }
    }
    return {...merged,revision:state.revision}
  }
  return state
}
export function adoptImportedLayouts(m,state,first) {
  const revision=crypto.randomUUID()
  m.documentText(archiveKey,JSON.stringify({...state,active:first,revision}))
  m.documentText(nativeRevisionKey,revision)
}
const directions=['Top','Front','Right','Perspective']
function bounds(rect,page){
  const [x0,y0,x1,y1]=rect
  if(!rect.every(Number.isFinite)||x1-x0<.001||y1-y0<.001||x0<0||y0<0||x1>page.width||y1>page.height)throw Error('El rectangle del detall ha de tenir àrea i ha de cabre al paper.')
  return rect
}
export function newPage(name='Pàgina',width=297,height=210,count=1){
  if(!name.trim()||![0,1,2,3,4].includes(count)||![width,height].every(n=>Number.isFinite(n)&&n>=20&&n<=10000))throw Error('Tria un nom, de 0 a 4 detalls i dimensions de paper vàlides (mm).')
  const page={id:crypto.randomUUID(),name,width,height,details:[],active:null}
  const cols=count>1?2:1, rows=count>2?2:1, margin=Math.min(10,Math.min(width,height)/10)
  const w=(width-2*margin)/cols,h=(height-2*margin)/rows
  for(let i=0;i<count;i++){const x=margin+i%cols*w,y=margin+Math.floor(i/cols)*h
    page.details.push({id:crypto.randomUUID(),rect:[x+1,y+1,x+w-1,y+h-1],view:count===1?'Top':directions[i],hidden:[],layers:[]})}
  page.active=page.details[0]?.id??null
  return page
}
function active(s){const p=s.pages.find(i=>i.id===s.active);if(!p)throw Error('Obre o crea una disposició de pàgina.');return p}
function detail(p){const d=p.details.find(i=>i.id===p.active);if(!d)throw Error('Tria un detall de la pàgina.');return d}
export function changePages(m,edit){return m.change(()=>{const s=pages(m);const out=edit(s);s.revision=crypto.randomUUID();m.documentText(archiveKey,JSON.stringify(s));return out})}
function appendPage(s,p){s.pages.push(p);s.active=p.id;return p}
function axes(view){
  if(view==='Front')return [[1,0,0],[0,0,1]]
  if(view==='Right')return [[0,1,0],[0,0,1]]
  return [[1,0,0],[0,1,0]]
}
function clipCoordinates(matrix,[x,y,z]){
  return [0,4,8,12].map(i=>matrix[i]*x+matrix[i+1]*y+matrix[i+2]*z+matrix[i+3])
}
const clipPlanes=[
  ([,,,w])=>w-1e-10,
  ([,,z,w])=>w+z,
  ([,,z,w])=>w-z,
]
const divideClip=([x,y,,w])=>[x/w,y/w]
export function nativePagePosition(matrix,point){
  const coordinate=clipCoordinates(matrix,point)
  return clipPlanes.every(plane=>plane(coordinate)>=-1e-12)?divideClip(coordinate):null
}
function nativePathRuns(matrix,path){
  const result=[]
  let run=null, a=path.length?clipCoordinates(matrix,path[0]):null
  for(let i=1;i<path.length;i++){
    const b=clipCoordinates(matrix,path[i])
    let from=0,to=1
    for(const plane of clipPlanes){
      const start=plane(a), end=plane(b)
      if(start<0&&end<0){from=1;to=0;break}
      if(start<0)from=Math.max(from,start/(start-end))
      else if(end<0)to=Math.min(to,start/(start-end))
    }
    if(from<to){
      const at=t=>divideClip(a.map((value,j)=>value+t*(b[j]-value)))
      if(!run||from>0){run=[at(from)];result.push(run)}
      run.push(at(to))
    }
    if(from>=to||to<1)run=null
    a=b
  }
  return result
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
// Clip each visible dash in model space, before projection. A foreshortened
// or perspective view then shortens the ink at the same rate as the curve.
function dashedPath(path,pattern,scale){
  const distance=[0]
  for(let i=1;i<path.length;i++)distance.push(distance.at(-1)+V.dist(path[i-1],path[i]))
  if(!distance.at(-1))return []
  let segment=1
  const at=d=>{
    while(segment<distance.length-1 && distance[segment]<=d)segment++
    const span=distance[segment]-distance[segment-1]
    return span?V.add(path[segment-1],V.mul(V.sub(path[segment],path[segment-1]),(d-distance[segment-1])/span)):path[segment]
  }
  return dashIntervals(pattern,distance.at(-1),scale).map(([start,end])=>{
    const next=[at(start)]
    while(segment<distance.length-1&&distance[segment]<end)next.push(path[segment++])
    next.push(at(end))
    return next
  })
}
function paperDashes(pattern,scale){
  const joined=[]
  for(const [length,ink] of pattern){
    if(joined.at(-1)?.[1]===ink)joined.at(-1)[0]+=Math.abs(length)
    else joined.push([Math.abs(length),ink])
  }
  let offset=0
  if(!joined[0][1]){
    const first=joined.shift()
    if(!joined.at(-1)[1])joined.at(-1)[0]+=first[0]
    else joined.push(first)
    offset=joined.reduce((sum,[length])=>sum+length,0)-first[0]
  }else if(joined.length%2){
    offset=joined.pop()[0]
    joined[0][0]+=offset
  }
  return ' stroke-dasharray="'+joined.map(([length])=>length*scale).join(' ')+'" stroke-dashoffset="'+offset*scale+'"'
}
function layoutUnitToMM(model){
  const k=model.subdKernel
  if(!k)return 1
  const source=Object.values(k.UnitSystem).find(unit=>unit?.value===model.settings.pageUnitSystem?.value)
  return source?k.RhinoMath.unitScale(source,k.UnitSystem.Millimeters)||1:1
}
const nativeDetailIds = detail => [detail.viewportId,detail.id].filter(Boolean)
const detailClipIds = (model, detail) =>
  clippingState(model,detail.id,nativeDetailIds(detail),detail.clippingPlanes).map(clip=>clip.id)

function hatchTriangles(entry, data) {
  if (entry.kind!=='Hatch') return []
  return (data.meshes??[]).flatMap(mesh=>Array.from({length:mesh.index.length/3},(_,i)=>
    Array.from(mesh.index.slice(3*i,3*i+3),index=>Array.from(mesh.position.slice(3*index,3*index+3)))))
}

function detailGeometry(model, detail, items) {
  const groups=[]
  const hidden=visibilityFilter(model,detail)
  const sections=viewportSections(model,detail.id,nativeDetailIds(detail),detail.clippingPlanes)
  for (const {e,data,color,width,pattern} of items) {
    if (hidden(e)) continue
    const planes=objectPlanes(sections,e.id,e.kind,e.layerId)
    const paths=[],points=[],frames=[],fills=hatchTriangles(e,data)
      .map(triangle=>sectionPolygon(planes,triangle)).filter(polygon=>polygon.length>=3)
    for (const path of data.paths??[]) paths.push([path,color,width||.25,pattern,planes])
    for (const point of data.points??[]) if (kept(planes,point)) points.push([point,color])
    for (const label of data.labels??[]) if(label.gdt&&kept(planes,label.p))frames.push({label,color,corners:data.pickFrame??[label.p]})
    if (e.kind!=='Hatch' && !data.paths?.length) for (const mesh of data.meshes??[]) {
      const position=k=>Array.from(mesh.position.slice(3*k,3*k+3))
      for (let n=0;n<mesh.index.length;n+=3) {
        const face=Array.from(mesh.index.slice(n,n+3),position)
        paths.push([[...face,face[0]],color,width||.25,pattern,planes])
      }
    }
    groups.push({paths,points,frames,fills,color})
  }
  return groups
}

function detailPoints(groups) {
  return groups.flatMap(({paths,points,frames,fills})=>[
    ...paths.flatMap(([p])=>p),...points.map(([p])=>p),...frames.flatMap(frame=>frame.corners),...fills.flat(),
  ])
}

function shapeFill(points,color) {
  return points.every(Boolean) ? '<polygon points="'+points.join(' ')+'" fill="'+esc(color)+'"/>' : ''
}

function frameSVG(label,color,position) {
  const origin=position(label.p)
  const x=position(V.add(label.p,V.mul(label.x,label.height)))
  const y=position(V.add(label.p,V.mul(label.y,-label.height)))
  if(!origin||!x||!y)return ''
  const [a,b]=origin.split(',').map(Number),[u,v]=x.split(',').map(Number),[s,t]=y.split(',').map(Number)
  const transform=[(u-a)/1000,(v-b)/1000,(s-a)/1000,(t-b)/1000,a,b].join(' ')
  return '<path data-gdt="" transform="matrix('+transform+')" fill="'+esc(color)+
    '" fill-rule="evenodd" d="'+label.gdt.d+'"/>'
}

function fittedDetail(detail, points) {
  const [left,top,right,bottom]=detail.rect,w=right-left,h=bottom-top
  const perspective=detail.view==='Perspective'
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity]
  for (const p of points) for (let i=0;i<3;i++) {
    lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i])
  }
  const center=points.length ? V.mul(V.add(lo,hi),.5) : [0,0,0]
  const x=perspective ? [Math.SQRT1_2,Math.SQRT1_2,0] : axes(detail.view)[0]
  const y=perspective ? [-1/Math.sqrt(6),1/Math.sqrt(6),2/Math.sqrt(6)] : axes(detail.view)[1]
  const n=V.cross(x,y)
  const distance=points.length ? Math.max(V.dist(lo,hi)*1.8,1) : 100
  const map=p=>{
    const q=V.sub(p,center),depth=perspective ? distance/(distance-V.dot(q,n)) : 1
    return [depth*V.dot(q,x),depth*V.dot(q,y)]
  }
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity
  for (const point of points) {
    const [u,v]=map(point)
    xmin=Math.min(u,xmin);xmax=Math.max(u,xmax);ymin=Math.min(v,ymin);ymax=Math.max(v,ymax)
  }
  const scale=detail.scale??(points.length ? .88*Math.min(w/Math.max(xmax-xmin,.001),h/Math.max(ymax-ymin,.001)) : h/85)
  const u=points.length ? (xmax+xmin)/2 : 0,v=points.length ? (ymax+ymin)/2 : 0,span=h/scale
  return {
    map, paper:([a,b])=>[left+w/2+(a-u)*scale,top+h/2-(b-v)*scale],
    pose:{
      center:perspective ? center : V.add(center,V.add(V.mul(x,u),V.mul(y,v))),
      distance,axes:{x,y,n},perspective,span,fov:perspective ? 360*Math.atan(span/(2*distance))/Math.PI : 36,
      shift:perspective ? [2*u*scale/w,2*v*scale/h] : [0,0],
    },
  }
}

export function copyViewportToDetail(m,views,source,move=false) {
  const {camera,pose,aspect}=captureModelCamera(views,source)
  const visibility=visibilityInView(m,source.name)
  if (source.hiddenObjects?.size) {
    const stored=visibilityFilter(m,visibility)
    for (const entry of m.entries()) if (source.hiddenObjects.has(entry.id) && !stored(entry))
      visibility.hidden.push(entry.id)
  }
  const layout=views.arrangement
  if (move && !layout.dockedNames().some(name=>name!==source.name)) throw Error('Cal conservar una vista del model.')
  return changePages(m,state=>{
    const base=pose.name||'Vista del model', taken=new Set(state.pages.map(p=>p.name))
    let title=base
    for (let n=2;taken.has(title);n++) title=base+' ('+n+')'
    const page=newPage(title)
    const d=page.details[0],[x,y,r,b]=d.rect
    const w=Math.min(r-x,(b-y)*aspect), h=w/aspect
    d.rect=[(x+r-w)/2,(y+b-h)/2,(x+r+w)/2,(y+b+h)/2]
    d.view=pose.perspective ? 'Perspective' : ['Top','Front','Right'].includes(source.orientation) ? source.orientation : 'Top'
    d.camera=camera;d.pose=pose
    Object.assign(d,visibility)
    if (move) layout.remove(source)
    return appendPage(state,page)
  })
}

export function detailModelCamera(m,page,d) {
  let pose=d.pose
  if (!pose && d.camera)
    pose=importedPages.get(m)?.pages.find(p=>p.id===page.id)?.details.find(item=>item.id===d.id)?.pose
  if (!pose && d.camera) throw Error('El detall no té una posició de càmera recuperable.')
  if (!pose) {
    const geometry=detailGeometry(m,d,m.entries().filter(e=>e.visible).map(e=>({e,data:geometryFor(m,e.id)})))
    pose=fittedDetail(d,detailPoints(geometry)).pose
  }
  return {...pose,name:d.name||pose.name||page.name}
}

export function nativeLayoutPayload(model) {
  if (!model.documentText(archiveKey)) return null
  const native=new Map(importedPages.get(model)?.pages.map(page=>[page.id,page]))
  const outline=d=>d.boundary??[[d.rect[0],d.rect[1]],[d.rect[2],d.rect[1]],[d.rect[2],d.rect[3]],[d.rect[0],d.rect[3]]]
  const equal=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i])
  const sameOutline=(a,b,sx=1,sy=1)=>a.length===b.length&&a.every(([x,y],i)=>
    Math.abs(x*sx-b[i][0])<1e-8&&Math.abs(y*sy-b[i][1])<1e-8)
  const updates=[]
  const add=1, weight=2, visibility=4, border=8, resizeBorder=16, viewEdit=32, clipping=64
  const state=pages(model)
  for (const page of state.pages) {
    const before=native.get(page.id)
    const resize=before&&(before.width!==page.width||before.height!==page.height)
    const details=[]
    const baseline=new Map(before?.details.map(detail=>[detail.id,detail]))
    for (const detail of page.details) {
      const old=baseline.get(detail.id)
      const boundary=outline(detail)
      if (!old) {
        const clipIds=detailClipIds(model,detail)
        details.push({detail,boundary,flags:add|(clipIds.length?clipping:0),clipIds})
        continue
      }
      let flags=0
      if ((detail.printWidth??0)!==old.printWidth) flags|=weight
      const layers=hiddenLayerIds(model,detail)
      if (!equal(detail.hidden??[],old.hidden)||!equal(layers,old.layerIds)||detail.shown?.length&&layers.length) flags|=visibility
      const oldBoundary=outline(old)
      if (resize&&sameOutline(oldBoundary,boundary,page.width/before.width,page.height/before.height)) flags|=resizeBorder
      else if (resize||!sameOutline(oldBoundary,boundary)) flags|=border
      if (!detail.camera&&old.camera) flags|=viewEdit
      const clipIds=detail.clippingPlanes===undefined ? [] : detailClipIds(model,detail)
      if (detail.clippingPlanes!==undefined && !equal(clipIds,detailClipIds(model,old))) flags|=clipping
      if (flags) details.push({detail,boundary,flags,clipIds})
    }
    if (!before||resize||before.name!==page.name||details.length) updates.push({page,before,details})
  }
  if (!updates.length) return null

  const limit=8*1024*1024, encoder=new TextEncoder(), assignedClips=new Set()
  let buffer=new Uint8Array(4096), view=new DataView(buffer.buffer), offset=0
  function reserve(length) {
    const needed=offset+length
    if (needed>limit) throw Error('Les disposicions superen la mida màxima del desament nadiu.')
    if (needed<=buffer.length) return
    const expanded=new Uint8Array(Math.min(limit,Math.max(needed,buffer.length*2)))
    expanded.set(buffer)
    buffer=expanded
    view=new DataView(buffer.buffer)
  }
  function bytes(data) {
    reserve(data.length)
    buffer.set(data,offset)
    offset+=data.length
  }
  function count(value,max) {
    if (value>max) throw Error('Hi ha massa elements en una disposició de pàgina.')
    reserve(4)
    view.setUint32(offset,value,true)
    offset+=4
  }
  function number(value) {
    if (!Number.isFinite(value)) throw Error('La disposició conté una coordenada o mida invàlida.')
    reserve(8)
    view.setFloat64(offset,value,true)
    offset+=8
  }
  function id(value) {
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) throw Error('La disposició conté un identificador invàlid.')
    bytes(encoder.encode(value))
  }
  function name(value) {
    const data=encoder.encode(value)
    count(data.length,1024)
    bytes(data)
  }

  if (updates.length>128) throw Error('Hi ha massa pàgines modificades per desar en un sol document.')
  name(state.revision??'')
  for (const {page,before,details} of updates) {
    id(page.id)
    count(Number(Boolean(before)),1)
    name(page.name)
    number(page.width)
    number(page.height)
    count(details.length,1024)
    for (const {detail,boundary,flags,clipIds} of details) {
      id(detail.id)
      count(flags,127)
      if (flags&(add|viewEdit)) {
        const pose=detailModelCamera(model,page,detail)
        const [shiftX,shiftY]=pose.shift??[0,0]
        const near=pose.near??(pose.perspective?Math.max(.00001,pose.distance/2000):.01)
        const far=pose.far??Math.max(1000,pose.distance*1000,pose.span*1000)
        if (flags&add) name(pose.name)
        count(Number(pose.perspective),1)
        for (const value of [...pose.center,...pose.axes.n,...pose.axes.y,pose.distance,pose.span,shiftX,shiftY,near,far])
          number(value)
      }
      if (flags&(add|weight)) number(detail.printWidth??0)
      if (flags&(add|border)) {
        count(boundary.length,4096)
        for (const [px,py] of boundary) {
          number(px)
          number(py)
        }
      }
      if (flags&(add|visibility)) {
        let hidden=detail.hidden??[], layers=hiddenLayerIds(model,detail)
        if (layers.length&&detail.shown?.length) {
          // Native layer overrides cannot exempt individual objects. Store their effective visibility.
          const filter=visibilityFilter(model,detail)
          hidden=model.entries().filter(filter).map(entry=>entry.id)
          layers=[]
        }
        count(hidden.length,150000)
        hidden.forEach(id)
        count(layers.length,150000)
        layers.forEach(id)
      }
      if (flags&clipping) {
        count(clipIds.length,8192)
        clipIds.forEach(id)
        for (const clip of clipIds) assignedClips.add(clip)
      }
    }
  }
  return {count:updates.length,bytes:buffer.subarray(0,offset),assignedClips}
}

export function copyDetailToViewport(m, views, page, detail) {
  const pose=detailModelCamera(m,page,detail)
  const docked=views.arrangement.dockedNames()
  const source=views.views.find(v=>v.name===(docked.includes(views.active) ? views.active : docked[0]))
  if (!source) throw Error('No hi ha una vista acoblada per afegir el detall.')
  views.setActive(source.name)
  const target=views.arrangement.split(source.width>=source.height ? 'x' : 'y')
  applyModelCamera(target,pose)
  const updated=replaceViewVisibility(m,target.name,detail)
  target.hiddenObjects=hiddenInView(m,target.name)
  views.draw()
  return updated
}

export function pageSVG(m,page,selectionFrame=false,forPrint=false){
  const mode=printDisplayMode(m,'layout')
  const preview=mode.on||forPrint
  const visiblePatterns=preview&&m.documentText('tracacad.linetype-display')!=='0'
  const patternScale=Number(m.documentText('tracacad.linetype-scale'))||1
  const paperPattern=mode.layoutlinetypes==='on'
  const paperScale=paperPattern?patternScale*layoutUnitToMM(m):1
  const readItems=ids=>ids.filter(e=>e.visible).map(e=>{
    const style=preview?objectPlotStyle(m,e):{color:e.color,width:0}
    const segments=visiblePatterns?patternFor(m,e.id)?.segments:null
    const pattern=segments?.some(row=>row[1])&&segments.some(row=>!row[1])?segments:null
    return {e,data:geometryFor(m,e.id),width:style.width,color:preview&&mode.color==='print'?style.color:e.color,pattern}
  }).filter(item=>item.width>=0).sort((a,b)=>a.e.drawOrder-b.e.drawOrder)
  const items=readItems(m.entries())
  const layoutUnit=layoutUnitToMM(m)
  const paper=readItems(page.id?m.entries(page.id):[]).map(({e,data,color,width,pattern})=>{
    const position=([x,y])=>layoutUnit*x+','+(page.height-layoutUnit*y)
    const dash=pattern?paperDashes(pattern,patternScale*layoutUnit):''
    return hatchTriangles(e,data).map(triangle=>shapeFill(triangle.map(position),color)).join('')+
      data.paths.map(path=>'<polyline points="'+path.map(position).join(' ')+'" fill="none" stroke="'+esc(color)+
      '" stroke-width="'+(width||.25)+'"'+dash+'/>').join('')+
      data.points.map(p=>{const [x,y]=position(p).split(',');return '<circle cx="'+x+'" cy="'+y+'" r=".45" fill="'+esc(color)+'"/>'}).join('')+
      (data.labels||[]).map(label=>{if(label.gdt)return frameSVG(label,color,position)
        const [x,y]=position(label.p).split(',');return '<text x="'+x+'" y="'+y+
        '" fill="'+esc(color)+'" font-size="'+(label.height?label.height*layoutUnit:3)+'">'+esc(label.text)+'</text>'}).join('')
  }).join('')
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+page.width+'mm" height="'+page.height+'mm" viewBox="0 0 '+page.width+' '+page.height+'"><title>'+esc(page.name)+'</title><rect width="100%" height="100%" fill="white"/>'+page.details.map((d,i)=>{
    const groups=detailGeometry(m,d,items)
    const [x,y,r,b]=d.rect,w=r-x,h=b-y
    const projection=d.camera ? {
      map:p=>nativePagePosition(d.camera,p),paper:([u,v])=>[x+w*(u+1)/2,y+h*(1-v)/2],
    } : fittedDetail(d,detailPoints(groups))
    const toPaper=([u,v])=>{
      return projection.paper([u,v]).map(n=>Number(n.toFixed(4))).join(',')
    }
    const positions=p=>{
      const projected=projection.map(p)
      return projected?toPaper(projected):null
    }
    const frame=d.boundary?'<polygon points="'+d.boundary.map(q=>q.join(',')).join(' ')+'"':'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"'
    const borderWidth=Number.isFinite(d.printWidth)?d.printWidth:0
    const showStroke=borderWidth>=0||!forPrint&&(!mode.on||mode.detailborder!=='useprintwidth')
    const stroke=showStroke?(selectionFrame&&d.id===page.active?'#2374ae':'#666'):'none'
    const drawing=groups.map(({paths,points,frames,fills,color})=>{
      const strokes=paths.flatMap(([path,color,width,pattern,planes])=>{
        const dash=pattern&&paperPattern?paperDashes(pattern,paperScale):''
        const ink=pattern&&!paperPattern?dashedPath(path,pattern,patternScale):[path]
        const visible=ink.flatMap(p=>sectionPathRuns(planes,p))
        const runs=d.camera?visible.flatMap(p=>nativePathRuns(d.camera,p).map(run=>run.map(toPaper))):visible.map(p=>p.map(positions))
        return runs.map(p=>'<polyline points="'+p.join(' ')+'" fill="none" stroke="'+esc(color)+'" stroke-width="'+width+'"'+dash+'/>')
      }).join('')
      const markers=points.flatMap(([p,c])=>{
        const position=positions(p)
        if(!position)return []
        const [x,y]=position.split(',')
        return '<circle cx="'+x+'" cy="'+y+'" r=".45" fill="'+esc(c)+'"/>'
      }).join('')
      return fills.map(triangle=>shapeFill(triangle.map(positions),color)).join('')+
        strokes+markers+frames.map(({label,color})=>frameSVG(label,color,positions)).join('')
    }).join('')
    return '<defs><clipPath id="detail-'+i+'">'+frame+'/></clipPath></defs><g data-detail="'+esc(d.id)+
      '" clip-path="url(#detail-'+i+')">'+drawing+'</g>'+frame+' data-pick="'+esc(d.id)+
      '" fill="transparent" stroke="'+stroke+'" stroke-width="'+(borderWidth>0&&preview?borderWidth:.3)+'"/>'
  }).join('')+'<g data-paper>'+paper+'</g></svg>'
}
function element(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e}
function openPages(m,ui){
  const state=pages(m),p=active(state),form=element('section'),page=element('select'),preview=element('div'),projection=element('select'),scale=element('input')
  for(const v of state.pages)page.add(new Option(v.name,v.id));page.value=p.id
  page.onchange=()=>{changePages(m,s=>{s.active=page.value});ui.changed();openPages(m,ui)}
  const refresh=()=>{
    preview.innerHTML=pageSVG(m,p,true)
    preview.firstChild.style.cssText='width:100%;height:auto;max-height:48vh;border:1px solid #bbb'
  }
  refresh()
  const previewModes=element('div')
  const opts=printDisplayMode(m,'layout')
  function viewOption(label,key,choices,value){
    const field=element('select')
    field.dataset.printLayout=key
    for(const [name,option] of choices)field.add(new Option(name,option))
    field.value=value
    field.onchange=()=>{applyPrintDisplay(m,[['viewport','layout'],[key,field.value]]);refresh()}
    const row=element('label',label+' ')
    row.append(field);previewModes.append(row)
  }
  viewOption('Vista d’impressió','state',[['Desactivada','off'],['Activada','on']],opts.on?'on':'off')
  viewOption('Marc del detall','detailborder',[['Sempre visible','alwaysvisible'],['Segons el gruix','useprintwidth']],opts.detailborder||'alwaysvisible')
  viewOption('Tipus de línia','layoutlinetypes',[['Escala del model','off'],['Escala del paper','on']],opts.layoutlinetypes||'off')
  preview.onclick=e=>{const id=e.target.dataset.pick||e.target.closest('[data-detail]')?.dataset.detail;if(id){changePages(m,s=>{active(s).active=id});ui.changed();openPages(m,ui)}}
  form.append(page,previewModes,preview)
  if(p.details.length){const d=detail(p)
    for(const n of directions)projection.add(new Option(n,n));projection.value=d.view
    scale.type='number';scale.step='any';scale.min='0';scale.placeholder='Automàtica';scale.value=d.scale??''
    const apply=()=>{changePages(m,s=>{const field=detail(active(s));field.view=projection.value;delete field.camera;delete field.pose;if(scale.value==='')delete field.scale;else{const n=Number(scale.value);if(!(n>0))throw Error('L’escala ha de ser positiva.');field.scale=n}});ui.changed();openPages(m,ui)}
    projection.onchange=apply;scale.onchange=apply
    form.append(element('label','Projecció del detall '),projection,element('label',' mm de paper per unitat del model '),scale)
    const border=element('input'),label=element('label','Gruix d’impressió del marc (mm, −1 per ometre’l) ')
    border.type='number';border.min='-1';border.step='any';border.value=d.printWidth??0
    border.dataset.detailPrintWidth=''
    border.onchange=()=>{
      const width=border.valueAsNumber
      if(!Number.isFinite(width)||width<0&&width!==-1){ui.notice('Tria −1, 0 o un gruix positiu.',true);return}
      changePages(m,s=>{detail(active(s)).printWidth=width})
      ui.changed();openPages(m,ui)
    }
    label.append(border);form.append(label)
    const clips=m.entries().filter(entry=>entry.kind==='ClipPlane')
    if(clips.length){
      const edit=element('button','Plans de retall del detall…')
      edit.dataset.detailClipping=''
      edit.onclick=()=>openDetailClipping(m,ui,p,d,clips)
      form.append(edit)
    }
  }
  const print=element('button','Imprimeix…');print.onclick=()=>printPage(m,p,ui);form.append(print)
  const exportButton=element('button','Exporta…');exportButton.onclick=()=>openLayoutExport(m,ui)
  const importButton=element('button','Importa…');importButton.onclick=()=>openLayoutImport(m,ui)
  form.append(exportButton,importButton)
  if(p.details.length){
    const change=element('button','Canvia d’espai…')
    change.onclick=()=>openChangeSpace(m,ui,[],p.id,false)
    form.append(change)
  }
  ui.dialog('Disposicions de pàgina',form)
}
function openDetailClipping(m,ui,page,d,clips) {
  const selected=new Set(detailClipIds(m,d)), form=element('form')
  form.className='clipping-form'
  const scope=element('div'), list=element('fieldset'), rows=element('div')
  scope.className='clipping-scope';rows.className='clipping-checklist'
  list.append(element('legend',d.name||d.view))
  const inputs=clips.map(clip=>{
    const label=element('label'), check=element('input')
    check.type='checkbox';check.value=clip.id;check.checked=selected.has(clip.id)
    check.dataset.detailClipOption=''
    label.className='clipping-check'
    label.append(check,document.createTextNode(clip.name))
    rows.append(label)
    return check
  })
  const apply=element('button','Aplica'),back=element('button','Torna al plànol')
  apply.className='primary'
  back.type='button';back.onclick=()=>openPages(m,ui)
  list.append(rows);scope.append(list);form.append(scope,apply,back)
  form.onsubmit=event=>{
    event.preventDefault()
    const ids=inputs.filter(check=>check.checked).map(check=>check.value)
    if(ids.length!==selected.size||ids.some(id=>!selected.has(id))){
      changePages(m,state=>{
        const target=state.pages.find(item=>item.id===page.id)?.details.find(item=>item.id===d.id)
        if(!target)throw Error('El detall ja no és al plànol.')
        target.clippingPlanes=ids
      })
      ui.changed()
    }
    openPages(m,ui)
  }
  ui.dialog('Plans de retall del detall',form)
  inputs[0]?.focus()
}
function openChangeSpace(m,ui,selected,pageId,toPaper=true) {
  const state=pages(m), available=state.pages.filter(page=>page.details.length)
  if (!available.length) throw Error('Crea un plànol amb almenys un detall.')
  const form=element('form'), page=element('select'), detail=element('select')
  const direction=element('select'), objects=element('select'), copy=element('input')
  const submit=element('button','Aplica'), doc=m.doc
  form.className='formrow'
  page.dataset.changeSpacePage='';detail.dataset.changeSpaceDetail='';direction.dataset.changeSpaceDirection=''
  objects.dataset.changeSpaceObjects='';copy.dataset.changeSpaceCopy=''
  objects.multiple=true;objects.size=8;copy.type='checkbox'
  direction.add(new Option('Del model al paper','P'));direction.add(new Option('Del paper al model','M'))
  direction.value=toPaper?'P':'M'
  for (const availablePage of available) page.add(new Option(availablePage.name,availablePage.id))
  page.value=available.some(item=>item.id===(pageId??state.active))?(pageId??state.active):available[0].id
  function refreshObjects(){
    const current=available.find(item=>item.id===page.value)
    const view=current.details.find(item=>item.id===detail.value)
    const fromModel=direction.value==='P', hidden=visibilityFilter(m,view)
    objects.replaceChildren()
    for (const entry of m.entries(fromModel?null:current.id)) {
      if (!entry.visible||entry.locked||fromModel&&hidden(entry)) continue
      const option=new Option(entry.name,entry.id)
      option.selected=selected.includes(entry.id)
      objects.add(option)
    }
  }
  function refreshDetails(){
    const current=available.find(item=>item.id===page.value)
    detail.replaceChildren()
    current.details.forEach((item,i)=>detail.add(new Option(item.name||item.view+' '+(i+1),item.id)))
    if (current.details.some(item=>item.id===current.active)) detail.value=current.active
    refreshObjects()
  }
  page.onchange=refreshDetails
  direction.onchange=detail.onchange=refreshObjects
  refreshDetails()
  for(const [label,control] of [['Plànol',page],['Detall',detail],['Direcció',direction],['Objectes',objects]]){
    const row=element('label',label+' ')
    row.append(control);form.append(row)
  }
  const copyLabel=element('label');copyLabel.append(copy,document.createTextNode('Copia els objectes'))
  form.append(copyLabel,submit)
  const dialog=ui.dialog('Canvia d’espai',form)
  form.onsubmit=async event=>{
    event.preventDefault()
    if (submit.disabled) return
    const ids=[...objects.selectedOptions].map(option=>option.value)
    if (!ids.length) {ui.notice('Selecciona almenys un objecte.',true);return}
    submit.disabled=true
    try {
      if (doc!==m.doc) throw Error('El document ha canviat.')
      await ui.changeLayoutSpace(page.value,detail.value,ids,direction.value==='P',copy.checked)
      if (form.isConnected) {dialog.close();openPages(m,ui)}
    } catch (error) {ui.notice(error.message,true)}
    finally {submit.disabled=false}
  }
}
function openLayoutImport(m,ui) {
  const form=element('form'), picker=element('input'), list=element('div')
  const fileLabel=element('label','Fitxer 3DM '), submit=element('button','Importa')
  form.className='formrow'
  picker.type='file';picker.accept='.3dm';picker.dataset.layoutImportSource=''
  fileLabel.append(picker);submit.disabled=true
  form.append(fileLabel,list,submit)
  const dialog=ui.dialog('Importa plànols',form),doc=m.doc
  let template
  picker.onchange=async()=>{
    const file=picker.files[0]
    template=null;list.replaceChildren();submit.disabled=true
    if (!file) return
    try {
      if (file.size>64*1024*1024) throw Error('El 3DM supera el límit d’importació de 64 MiB.')
      const source=await ui.readLayoutTemplate(new Uint8Array(await file.arrayBuffer()))
      if (!form.isConnected||picker.files[0]!==file||doc!==m.doc) return
      template=source
      for (const page of source.pages) {
        const row=element('div'), label=element('label'), check=element('input')
        check.type='checkbox';check.checked=true;check.dataset.layoutImportPage=page.id
        label.append(check,document.createTextNode(page.name+' · '+page.width+' × '+page.height+' mm'))
        row.append(label);list.append(row)
      }
      submit.disabled=false
    } catch (error) {if (form.isConnected&&picker.files[0]===file) ui.notice(error.message,true)}
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if (!template||submit.disabled) return
    const chosen=[...list.querySelectorAll('input:checked')].map(input=>input.dataset.layoutImportPage)
    if (!chosen.length) {ui.notice('Selecciona com a mínim un plànol.',true);return}
    submit.disabled=true;picker.disabled=true
    try {
      if (doc!==m.doc) throw Error('El document ha canviat.')
      await ui.importLayouts(template,chosen)
      if (form.isConnected) {dialog.close();openPages(m,ui)}
    } catch (error) {ui.notice(error.message,true)}
    finally {submit.disabled=false;picker.disabled=false}
  }
}
function openLayoutExport(m,ui) {
  const state=pages(m)
  if (!state.pages.length) throw Error('El document no conté cap plànol.')
  const form=element('form'), search=element('input'), list=element('div')
  form.className='formrow'
  search.type='search';search.placeholder='Cerca plànols';search.setAttribute('aria-label','Cerca plànols')
  const rows=state.pages.map(page=>{
    const row=element('div'), label=element('label'), check=element('input')
    check.type='checkbox';check.checked=page.id===state.active;check.dataset.layoutExportPage=page.id
    label.append(check,document.createTextNode(page.name));row.append(label);list.append(row)
    return {page,row,check}
  })
  search.oninput=()=>{
    const query=search.value.toLocaleLowerCase().trim()
    for (const {page,row} of rows) row.hidden=!page.name.toLocaleLowerCase().includes(query)
  }
  const all=element('button','Selecciona els plànols visibles'), none=element('button','Desmarca tots els plànols')
  all.type=none.type='button'
  all.onclick=()=>{for(const {row,check} of rows) if(!row.hidden) check.checked=true}
  none.onclick=()=>{for(const {check} of rows) check.checked=false}
  const format=element('select'), formatLabel=element('label','Format ')
  format.dataset.layoutExportVersion=''
  format.add(new Option('3DM v8','8'))
  if (!ui.portableLayoutExport) format.add(new Option('3DM v9','9'))
  format.value=ui.layoutExportVersion?.()??'8';formatLabel.append(format)
  const separate=element('input'), separateLabel=element('label')
  separate.type='checkbox';separate.dataset.layoutExportSeparate=''
  separateLabel.append(separate,document.createTextNode('Un fitxer per plànol'))
  const submit=element('button','Exporta')
  form.append(search,list,all,none,formatLabel)
  if (!ui.portableLayoutExport) form.append(separateLabel)
  form.append(element('p','La còpia conserva la geometria del model, a més dels plànols triats.'),submit)
  const dialog=ui.dialog('Exporta plànols',form), doc=m.doc
  form.onsubmit=async event=>{
    event.preventDefault()
    const chosen=rows.filter(({check})=>check.checked).map(({page})=>page)
    if (!chosen.length) {ui.notice('Selecciona com a mínim un plànol.',true);return}
    submit.disabled=true
    try {
      if (doc!==m.doc) throw Error('El document ha canviat.')
      await ui.exportLayouts(chosen,format.value,separate.checked)
      if (form.isConnected) dialog.close()
    } catch (error) {ui.notice(error.message,true)}
    finally {submit.disabled=false}
  }
}
function printPage(m,p,ui){
  const page=pageSVG(m,p,false,true)
  if(ui.post?.('printLayout',{svg:page,width:p.width,height:p.height}))return
  const frame=element('iframe');frame.title='Impressió de la pàgina';frame.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0'
  frame.onload=()=>{const w=frame.contentWindow;w.onafterprint=()=>frame.remove();w.focus();w.print()}
  frame.srcdoc='<html><head><style>@page{size:'+p.width+'mm '+p.height+'mm;margin:0}html,body{margin:0}svg{display:block}</style></head><body>'+page+'</body></html>';document.body.append(frame)
}
function pageForm(m,ui,existing){
  const form=element('form');form.className='formrow';const p=existing?active(pages(m)):newPage('Pàgina '+(pages(m).pages.length+1))
  const fields=[['Nom',p.name,'text'],['Amplada (mm)',p.width,'number'],['Alçada (mm)',p.height,'number']]
  if(!existing)fields.push(['Detalls inicials',1,'number'])
  const inputs=fields.map(([s,v,t])=>{const l=element('label',s),e=element('input');e.type=t;e.required=true;e.value=v;l.append(e);form.append(l);return e})
  form.append(element('button','Desa'));const dlg=ui.dialog('Propietats de la pàgina',form)
  form.onsubmit=e=>{e.preventDefault();try{const [n,w,h,count]=inputs.map(f=>f.value);const edited=newPage(n,+w,+h,+(count??0))
    changePages(m,s=>{if(!existing)return appendPage(s,edited);const page=active(s);for(const d of page.details){const resize=(v,i)=>v*(i%2?edited.height/page.height:edited.width/page.width);d.rect=d.rect.map(resize);if(d.boundary)d.boundary=d.boundary.map(q=>q.map(resize))}Object.assign(page,{name:n,width:+w,height:+h})});ui.changed();dlg.close();openPages(m,ui)}catch(err){ui.notice(err.message,true)}}
}
async function openNamedSectionStyles(model,ui,ids) {
  if (!ui.namedStyles || !ui.changeNamedStyle || !ui.createNamedStyle || !ui.assignNamedStyle)
    throw Error('Aquesta edició no pot editar els estils de secció amb nom del 3DM v9.')
  const source=model.namedSectionStyles,doc=model.doc,revision=model.revision
  const targets=[...new Set(ids??[])]
  const layer=model.layerList().find(item=>item.index===model.activeLayer)
  const stillOpen=()=>doc===model.doc && revision===model.revision && source===model.namedSectionStyles
  const styles=await ui.namedStyles()
  if (!stillOpen()) return
  const form=element('form'), action=element('select'), picker=element('select'), name=element('input')
  const target=element('select'), width=element('input'), color=element('input')
  form.className='formrow';picker.dataset.namedStyle='';action.dataset.namedStyleAction=''
  if (styles.length) action.add(new Option('Edita un estil','edit'))
  action.add(new Option('Crea un estil','create'))
  if (styles.length && (targets.length && targets.length<=256 || layer)) action.add(new Option('Assigna un estil','assign'))
  for (const style of styles) picker.add(new Option(style.name,style.id))
  if (targets.length && targets.length<=256) target.add(new Option('Objectes seleccionats ('+targets.length+')','O'))
  if (layer) target.add(new Option('Capa activa: '+layer.name,'L'))
  name.type='text';name.maxLength=128;name.dataset.namedStyleName=''
  width.type='number';width.min='.01';width.max='100';width.step='any';width.required=true;width.dataset.namedStyleWidth=''
  color.type='color';color.dataset.namedStyleColor=''
  target.dataset.namedStyleTarget=''
  const field=(label,control)=>{
    const row=element('label',label+' ');row.append(control);form.append(row);return row
  }
  field('Acció',action)
  const styleField=field('Estil',picker), nameField=field('Nom del nou estil',name)
  const targetField=field('Destinació',target), widthField=field('Factor de gruix de vora',width)
  const colorField=field('Color de vora',color)
  const explicit=element('input')
  explicit.type='checkbox';explicit.dataset.namedStyleExplicitColor=''
  const inherited=field('Fixa un color de vora',explicit)
  explicit.onchange=()=>{color.disabled=action.value==='assign'||!explicit.checked}
  const submit=element('button','Aplica al document'), hint=element('p')
  form.append(hint,submit)
  const update=()=>{
    const mode=action.value, row=styles.find(style=>style.id===picker.value)
    styleField.hidden=picker.disabled=mode==='create'
    nameField.hidden=name.disabled=mode!=='create'
    name.required=mode==='create'
    targetField.hidden=target.disabled=mode!=='assign'
    widthField.hidden=width.disabled=colorField.hidden=mode==='assign'
    const current=mode==='edit'?row?.style:null
    width.value=current?.width??1; color.value=current?.color??'#000000'
    inherited.hidden=mode==='assign'||!!current?.color
    explicit.checked=!!current?.color
    explicit.onchange()
    hint.textContent=mode==='assign'
      ?'Un estil assignat als objectes passa per davant de l’estil de la capa. No canvia la seva geometria.'
      :mode==='create'?'El nou estil queda disponible al document per assignar-lo més endavant.'
      :'Els canvis de color i gruix s’apliquen a tots els elements que fan servir aquest estil.'
  }
  picker.onchange=action.onchange=update
  update()
  const dialog=ui.dialog('Estils de secció amb nom',form)
  form.onsubmit=async e=>{
    e.preventDefault()
    if (submit.disabled) return
    submit.disabled=true
    try {
      if (!stillOpen()) throw Error('El document o l’estil ha canviat.')
      const boundaryColor=explicit.checked?color.value:null
      if (action.value==='assign') await ui.assignNamedStyle(picker.value,target.value,target.value==='O'?targets:[layer.id])
      else if (action.value==='create') {
        const value=name.value.trim()
        if (!value || new TextEncoder().encode(value).length>128) throw Error('El nom de l’estil no és vàlid.')
        await ui.createNamedStyle(value,width.valueAsNumber,boundaryColor)
      } else await ui.changeNamedStyle(picker.value,width.valueAsNumber,boundaryColor)
      if (form.isConnected) dialog.close()
    } catch (e) {ui.notice(e.message,true)}
    finally {submit.disabled=false}
  }
}
export function executePages(m,cmd,ids,args,axes0,opts,view,h){
  const ui=h.rui18?.()??{}
  if (cmd==='SectionStyles') {
    openNamedSectionStyles(m,ui,ids).catch(error=>ui.notice(error.message,true))
    return {}
  }
  if (cmd==='ChangeSpace') {
    if (!ui.changeLayoutSpace) throw Error('Canvia d’espai necessita l’ajudant natiu de l’app.')
    const doc=m.doc
    Promise.resolve(ui.loadLayouts?.()).then(()=>{
      if(doc===m.doc)openChangeSpace(m,ui,ids)
    }).catch(error=>ui.notice(error.message,true))
    return {}
  }
  if (cmd==='ImportLayout') {
    if (!ui.importLayouts) throw Error('La importació de plànols necessita l’ajudant natiu de l’app.')
    openLayoutImport(m,ui)
    return {}
  }
  if (cmd==='ExportLayout') {
    if (!ui.exportLayouts) throw Error('L’exportació de plànols necessita l’ajudant natiu de l’app.')
    const doc=m.doc
    Promise.resolve(ui.loadLayouts?.()).then(()=>{
      if (doc===m.doc) openLayoutExport(m,ui)
    }).catch(error=>ui.notice(error.message,true))
    return {}
  }
  if (cmd==='CopyViewportToDetail') {
    const choices=ui.views.views.map(v=>[v.name,v.title.textContent||v.name])
    return form18(ui,'Vista del model al plànol',[
      ['Vista','',view,choices],['Transferència','','copy',[['copy','Copia'],['move','Mou']]],
    ],(name,mode)=>{
      const source=ui.views.views.find(v=>v.name===name)
      if (!source) throw Error('Tria una vista del model.')
      copyViewportToDetail(m,ui.views,source,mode==='move')
      ui.changed()
      // form18 closes its own dialog after committing the change.
      queueMicrotask(()=>openPages(m,ui))
    })
  }
  if (cmd==='CopyDetailToViewport') {
    const document=m.doc
    const show=()=>{
      if (m.doc!==document) return
      const state=pages(m)
      const choices=state.pages.flatMap(p=>p.details.map((d,i)=>[d.id,p.name+' · '+(d.name||d.view||'Detall '+(i+1))]))
      if (!choices.length) throw Error('El document no conté cap detall.')
      const defaultID=state.pages.find(p=>p.id===state.active)?.active||choices[0][0]
      form18(ui,'Detall a vista del model',[['Detall','',defaultID,choices]],id=>{
        const page=pages(m).pages.find(p=>p.details.some(d=>d.id===id))
        if (!page) throw Error('Aquest detall ja no és al document.')
        if (copyDetailToViewport(m,ui.views,page,page.details.find(d=>d.id===id))) ui.changed()
      })
    }
    if (ui.loadLayouts) ui.loadLayouts().then(show).catch(error=>ui.notice(error.message,true))
    else show()
    return {}
  }
  if(cmd==='Layouts'||cmd==='PagePrint'){
    const show=()=>{
      const s=pages(m)
      if(cmd==='PagePrint')printPage(m,s.pages.length?active(s):newPage('Model',297,210,1),ui)
      else if(s.pages.length)openPages(m,ui)
      else pageForm(m,ui,false)
    }
    if(ui.loadLayouts){
      const doc=m.doc
      ui.loadLayouts().then(()=>{if(m.doc===doc)show()}).catch(e=>ui.notice(e.message,true))
    }else show()
    return {}
  }
  if(cmd==='Layout'||cmd==='LayoutProperties'){
    const doc=m.doc
    const show=()=>{if(m.doc===doc)pageForm(m,ui,cmd==='LayoutProperties')}
    if (cmd==='LayoutProperties'&&ui.loadLayouts) ui.loadLayouts().then(show).catch(error=>ui.notice(error.message,true))
    else show()
    return {}
  }
  if(cmd==='ShowSelectedInDetail'){const d=detail(active(pages(m)));return chooseHidden(m,ui,d.hidden,selected=>changePages(m,s=>{const cur=detail(active(s));cur.hidden=cur.hidden.filter(id=>!selected.includes(id))}))}
  changePages(m,s=>{
    if(cmd==='LayoutOne'||cmd==='LayoutFour')return appendPage(s,newPage('Pàgina '+(s.pages.length+1),297,210,cmd==='LayoutOne'?1:4))
    const p=active(s)
    if(cmd==='CopyLayout'){
      const copy=structuredClone(p)
      copy.id=crypto.randomUUID()
      copy.name+=' · còpia'
      for (const d of copy.details) {
        const id=crypto.randomUUID()
        if (copy.active===d.id) copy.active=id
        d.clippingPlanes=detailClipIds(m,d)
        delete d.viewportId
        d.id=id
      }
      return appendPage(s,copy)
    }
    if(cmd==='DetailAdd'||cmd==='SetDetailBorder'||cmd==='DetailFromCurve'){
      let a=args[0],b=args[1],boundary
      if(cmd!=='DetailAdd'){
        if(ids.length!==1)throw Error('Selecciona una sola corba tancada sobre el paper.')
        const g=geometryFor(m,ids[0]),p=g.paths[0]
        if(g.partial||g.meshes.length||g.paths.length!==1||p?.length<4||V.dist(p[0],p.at(-1))>m.settings.modelAbsoluteTolerance||p.some(q=>Math.abs(q[2])>m.settings.modelAbsoluteTolerance))throw Error('La vora ha de ser una única corba tancada al pla XY del paper.')
        boundary=p.map(q=>q.slice(0,2));a=[Infinity,Infinity];b=[-Infinity,-Infinity]
        for(const q of boundary)for(let k=0;k<2;k++){a[k]=Math.min(a[k],q[k]);b[k]=Math.max(b[k],q[k])}
      }
      const rect=bounds([Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])],p)
      if(cmd==='SetDetailBorder'){Object.assign(detail(p),{rect,boundary});return}
      const id=crypto.randomUUID();p.details.push({id,view:'Top',rect,boundary,layers:[],hidden:[]});p.active=id;return
    }
    const d=detail(p)
    if(cmd==='NextDetail'||cmd==='PrevDetail'){p.active=p.details[(p.details.indexOf(d)+(cmd==='NextDetail'?1:-1)+p.details.length)%p.details.length].id;return}
    if(cmd==='HideInDetail')d.hidden=[...new Set([...d.hidden,...ids])]
    else if(cmd==='ShowInDetail')d.hidden=[]
    else if(cmd==='ShowLayersInDetail'){d.layers=[];d.layerIds=[];d.shown=[]}
    else if(cmd==='HideLayersInDetail'){const l=m.layerList().find(l=>l.name===args[0]||String(l.index)===args[0]);if(!l)throw Error('Capa desconeguda.');d.layerIds=[...new Set([...hiddenLayerIds(m,d),l.id])];d.layers=[]}
  })
  ui.changed?.();if(ui.dialog)openPages(m,ui);return {}
}
export function chooseHidden(m,ui,ids,callback){
  const candidates=m.entries().filter(e=>ids.includes(e.id))
  if(!candidates.length)throw Error('No hi ha cap objecte que es pugui triar.')
  const form=element('form'),list=element('select');list.multiple=true;list.size=Math.min(12,candidates.length)
  for(const e of candidates)list.add(new Option(e.name+' · '+e.id.slice(0,8),e.id))
  form.append(list,element('button','Aplica'));const d=ui.dialog('Tria els objectes',form)
  form.onsubmit=event=>{event.preventDefault();const chosen=Array.from(list.selectedOptions,o=>o.value);if(!chosen.length)return;callback(chosen);ui.changed?.();d.close()};return {}
}
