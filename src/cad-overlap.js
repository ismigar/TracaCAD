import {curveSegments} from './cad-intersections.js'
import {queryBox,segmentClosest} from './cad-spatial-query.js'
import {objectPlotStyle} from './cad-print-display.js'
import {curveLengthMap} from './graph-curves.js'
import {V} from './math.js'
import {owned} from './model.js'

export const overlapCommands={Overlap:['Superposició','Selecció',[],1]}
const matchFields=[['color','Color'],['plotColor','Color d’impressió'],['layer','Capa'],
  ['linetype','Tipus de línia'],['scale','Escala del tipus de línia'],['plotWeight','Gruix d’impressió']]

function bounds(rows) {
  const min=[Infinity,Infinity],max=[-Infinity,-Infinity]
  for(const row of rows)for(let i=0;i<2;i++){
    min[i]=Math.min(min[i],row.min[i])
    max[i]=Math.max(max[i],row.max[i])
  }
  return {min,max}
}

function indexSegments(rows) {
  const box=bounds(rows)
  if(rows.length<=8)return {...box,rows}
  const axis=box.max[0]-box.min[0]>box.max[1]-box.min[1]?0:1
  const ordered=rows.slice().sort((a,b)=>(a.min[axis]+a.max[axis])-(b.min[axis]+b.max[axis]))
  const middle=ordered.length>>1
  return {...box,children:[indexSegments(ordered.slice(0,middle)),indexSegments(ordered.slice(middle))]}
}

function projectedSegment(segment,project) {
  const p=project(segment.p),q=project(segment.q)
  return {...segment,p,q,min:p.map((v,i)=>Math.min(v,q[i])),max:p.map((v,i)=>Math.max(v,q[i]))}
}

function overlapInterval(a,b,distance) {
  const av=V.sub(a.q,a.p),bv=V.sub(b.q,b.p)
  const la=Math.hypot(...av),lb=Math.hypot(...bv)
  if(!la||!lb)return null
  const direction=V.mul(bv,1/lb),normal=[-direction[1],direction[0]]
  const along=V.dot(av,direction),across=V.dot(av,normal)
  if(Math.abs(across/la)>Math.min(0.23,Math.max(0.01,4*distance/Math.min(la,lb))))return null
  const start=V.sub(a.p,b.p)
  let low=0,high=1
  for(const [offset,slope,min,max] of [[V.dot(start,direction),along,0,lb],
    [V.dot(start,normal),across,-distance,distance]]){
    if(Math.abs(slope)<1e-14*Math.max(1,la,lb)){
      if(offset<min||offset>max)return null
      continue
    }
    const p=(min-offset)/slope,q=(max-offset)/slope
    low=Math.max(low,Math.min(p,q))
    high=Math.min(high,Math.max(p,q))
    if(high<=low)return null
  }
  return [a.a+(a.b-a.a)*low,a.a+(a.b-a.a)*high]
}

function merge(ranges,epsilon) {
  const result=[]
  for(const [a,b] of ranges.slice().sort((p,q)=>p[0]-q[0])){
    const last=result.at(-1)
    if(last&&a<=last[1]+epsilon)last[1]=Math.max(last[1],b)
    else result.push([a,b])
  }
  return result
}

function curveCoverage(a,b,distance) {
  const intervals=[]
  for(const segment of a.chords)queryBox({root:b.tree},
    segment.min.map(x=>x-distance),segment.max.map(x=>x+distance),candidate=>{
      const interval=overlapInterval(segment,candidate,distance)
      if(interval)intervals.push(interval)
    })
  return merge(intervals,a.epsilon)
}

function projectionCovers(a,b,distance) {
  function covered(p,q,candidates,depth){
    const near=(point,segment)=>segmentClosest(point,point,segment.p,segment.q).d<=distance
    // The points within tolerance of one straight segment form a convex region.
    if(candidates.some(segment=>near(p,segment)&&near(q,segment)))return true
    const middle=V.mul(V.add(p,q),0.5)
    if(depth===12||!candidates.some(segment=>near(middle,segment)))return false
    return covered(p,middle,candidates,depth+1)&&covered(middle,q,candidates,depth+1)
  }
  return a.chords.every(segment=>{
    const candidates=[]
    queryBox({root:b.tree},segment.min.map(v=>v-distance),segment.max.map(v=>v+distance),
      other=>candidates.push(other))
    return covered(segment.p,segment.q,candidates,0)
  })
}

function within([a,b],[lo,hi],epsilon) {
  return lo<=a+epsilon&&hi>=b-epsilon
}

function nativeSegments(curve,r) {
  if(curve instanceof r.PolyCurve)
    return Array.from({length:curve.segmentCount},(_,i)=>curve.segmentDomain(i))
  if(curve instanceof r.PolylineCurve){
    const {breaks}=curveLengthMap(curve)
    return breaks.slice(1).map((end,i)=>[breaks[i],end])
  }
  return [curve.domain]
}

function lineStyles(model,ids) {
  const k=model.subdKernel
  if(!k)throw Error('El nucli de tipus de línia encara no està disponible.')
  return owned(keep=>{
    const doc=keep(k.File3dm.fromByteArray(model.bytes()))
    const objects=doc.objects,layers=doc.allLayers
    keep({delete:()=>doc.delete.call(objects)})
    keep({delete:()=>doc.delete.call(layers)})
    return new Map(ids.map(id=>{
      const object=keep(objects.findId(id)),attr=object&&keep(object.attributes)
      if(!attr)return [id,{}]
      const layer=keep(layers.findIndex(attr.layerIndex))
      return [id,{linetype:attr.linetypeSource.value===k.ObjectLinetypeSource.LinetypeFromObject.value?
        attr.linetypeIndex:layer?.linetypeIndex,scale:attr.linetypePatternScale}]
    }))
  })
}

export function detectOverlaps(model,selected,axes,options) {
  const chosen=new Set(selected),match=options.match??[],distance=options.distance
  const infos=model.entries().filter(item=>item.visible&&
    (chosen.has(item.id)||item.locked&&options.locked!=='ignore'))
  const styles=match.includes('linetype')||match.includes('scale')?lineStyles(model,infos.map(info=>info.id)):new Map()
  const project=p=>[V.dot(p,axes.x),V.dot(p,axes.y)]
  const records=infos.map(info=>model.withObject(info.id,g=>{
    const item={...info,attributes:{color:info.color,layer:info.layer,...styles.get(info.id)}}
    if(match.includes('plotColor')||match.includes('plotWeight')){
      const plot=objectPlotStyle(model,info)
      Object.assign(item.attributes,{plotColor:plot.color,plotWeight:plot.width})
    }
    if(g instanceof model.r.Point)return {...item,point:project(g.location)}
    if(!(g instanceof model.r.Curve))return null
    const chords=curveSegments(g,distance/2).map(segment=>projectedSegment(segment,project))
      .filter(segment=>V.dist(segment.p,segment.q)>1e-12)
    if(!chords.length)return null
    const [lo,hi]=g.domain
    return {...item,chords,tree:indexSegments(chords),closed:g.isClosed,domain:[lo,hi],epsilon:(hi-lo)*1e-9,
      segments:options.mode==='segments'?nativeSegments(g,model.r):null}
  })).filter(item=>item&&(!item.locked||options.locked!=='ignore'))
  const all=new Map(),parts=new Map()
  function record(item,ranges,whole){
    if(item.locked||!chosen.has(item.id))return
    if(whole){all.set(item.id,item);parts.delete(item.id)}
    else if(ranges.length&&!all.has(item.id))parts.set(item.id,[...parts.get(item.id)??[],...ranges])
  }
  for(let i=0;i<records.length;i++)for(let j=i+1;j<records.length;j++){
    const a=records[i],b=records[j]
    if(a.locked&&b.locked||options.locked==='exclusive'&&!a.locked&&!b.locked||
      !match.every(key=>a.attributes[key]===b.attributes[key]))continue
    if(a.point&&b.point){
      if(V.dist(a.point,b.point)<=distance)record(b.locked?a:b,[],true)
      continue
    }
    if(!a.tree||!b.tree||a.tree.min.some((v,axis)=>v>b.tree.max[axis]+distance||b.tree.min[axis]>a.tree.max[axis]+distance))continue
    if(a.closed&&b.closed&&a.tree.min.every((v,axis)=>Math.abs(v-b.tree.min[axis])<=distance&&
      Math.abs(a.tree.max[axis]-b.tree.max[axis])<=distance)&&projectionCovers(a,b,distance)&&projectionCovers(b,a,distance)){
      record(b.locked?a:b,[],true)
      continue
    }
    const ar=curveCoverage(a,b,distance)
    if(!ar.length)continue
    const br=curveCoverage(b,a,distance)
    const aw=ar.some(range=>within(a.domain,range,a.epsilon))
    const bw=br.some(range=>within(b.domain,range,b.epsilon))
    if(aw&&bw)record(b.locked?a:b,[],true)
    else if(aw)record(a,[],true)
    else if(bw)record(b,[],true)
    else if(options.mode==='partial'){
      const target=a.locked?b:a
      record(target,target===a?ar:br,false)
    }else if(options.mode==='segments'){
      const as=a.segments.filter(segment=>ar.some(range=>within(segment,range,a.epsilon)))
      const bs=b.segments.filter(segment=>br.some(range=>within(segment,range,b.epsilon)))
      if(as.length&&!a.locked)record(a,as,false)
      else if(bs.length&&!b.locked)record(b,bs,false)
    }
  }
  const marked=new Map()
  for(const item of records)if(parts.has(item.id)){
    const intervals=merge(parts.get(item.id),item.epsilon)
    if(intervals.some(range=>within(item.domain,range,item.epsilon)))all.set(item.id,item)
    else marked.set(item.id,intervals)
  }
  return {whole:[...all.keys()],partial:marked}
}

export function deleteOverlaps(model,result) {
  model.editable([...result.whole,...result.partial.keys()])
  return model.change(()=>{
    for(const id of result.whole)model.objects.delete(id)
    for(const [id,ranges] of result.partial)model.withObject(id,(g,attrs,keep)=>{
      const [a,b]=g.domain,epsilon=(b-a)*1e-9,left=[]
      let end=a
      for(const [lo,hi] of ranges){
        if(lo>end+epsilon)left.push([end,lo])
        end=hi
      }
      if(end<b-epsilon)left.push([end,b])
      const remainder=left.map(range=>keep(g.trim(...range)))
      if(remainder.some(curve=>!curve?.isValid))throw Error('No s’han pogut retallar tots els trams superposats.')
      for(const curve of remainder){
        // Keep the original in the table so the archive assigns each piece a new ID.
        const replacement=model.checkId(model.objects.add(curve,attrs))
        if(replacement===id)throw Error('No s’ha pogut assignar una identitat al tram retallat.')
      }
      model.objects.delete(id)
    })
  })
}

export function executeOverlap(model,_cmd,ids,_args,axes,_advanced,_view,h) {
  const ui=h.rui18(),doc=model.doc,revision=model.revision
  const form=document.createElement('form')
  form.className='formrow'
  function select(labelText,name,items){
    const label=document.createElement('label'),control=document.createElement('select')
    control.name=name
    for(const [value,title] of items)control.add(new Option(title,value))
    label.append(labelText,control);form.append(label)
    return control
  }
  function checkbox(owner,labelText,name){
    const label=document.createElement('label'),control=document.createElement('input')
    control.type='checkbox';control.name=name
    label.append(control,labelText);owner.append(label)
    return control
  }
  const distance=document.createElement('input'),label=document.createElement('label')
  distance.name='overlap-distance';distance.type='number';distance.step='any';distance.required=true
  distance.value=Math.max(model.settings.modelAbsoluteTolerance,0.01)
  label.append('Distància de superposició',distance);form.append(label)
  const mode=select('Mode','overlap-mode',[['whole','Corbes senceres'],['segments','Segments'],['partial','Trams parcials']])
  const locked=select('Objectes bloquejats','overlap-locked',[['ignore','Ignora'],['participate','Inclou'],['exclusive','Només amb bloquejats']])
  const erase=checkbox(form,'Elimina la geometria redundant','overlap-delete')
  const filters=document.createElement('fieldset'),legend=document.createElement('legend')
  legend.textContent='Compara només quan coincideix'
  filters.append(legend)
  const checks=matchFields.map(([key,title])=>checkbox(filters,title,key))
  form.append(filters)
  const apply=document.createElement('button')
  apply.textContent='Aplica';form.append(apply)
  const panel=ui.dialog('Superposició',form)
  form.onsubmit=async event=>{
    event.preventDefault()
    apply.disabled=true
    try {
      const match=checks.filter(control=>control.checked).map(control=>control.name)
      if(!model.subdKernel&&match.some(key=>key==='linetype'||key==='scale'))await h.warmKernel()
      if(doc!==model.doc||revision!==model.revision)throw Error('El document ha canviat.')
      if(!(distance.valueAsNumber>0))throw Error('Indica una distància positiva.')
      const result=detectOverlaps(model,ids,axes,{distance:distance.valueAsNumber,mode:mode.value,locked:locked.value,match})
      const partial=[...result.partial.values()].reduce((sum,ranges)=>sum+ranges.length,0)
      if(erase.checked&&(result.whole.length||partial)){deleteOverlaps(model,result);ui.changed([])}
      else {
        ui.select(result.whole)
        ui.views?.guide([...result.partial].flatMap(([id,ranges])=>model.withObject(id,curve=>ranges.map(([a,b])=>
          Array.from({length:21},(_,i)=>curve.pointAt(a+(b-a)*i/20))))))
      }
      panel.close()
      ui.notice(`Objectes superposats: ${result.whole.length}. Trams superposats: ${partial}.`)
    } catch(error){ui.notice(error.message,true)}
    finally{apply.disabled=false}
  }
  return {}
}
