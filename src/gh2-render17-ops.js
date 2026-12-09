import {V} from './math.js'
import {mapTrees} from './gh2-point-groups.js'
import {world} from './graph-gh2-geometry.js'
export function lineDashes(value) {
  if(value==null || value==='') return null
  const parts=Array.isArray(value)?value:String(value).trim().split(/[\s,;]+/).map(Number)
  if(!parts.length || parts.some(n=>!Number.isFinite(n)||n<0) || !parts.some(n=>n>0))
    throw Error('El patró de traços necessita longituds positives o zero.')
  return parts.length%2?[...parts,...parts]:parts
}
export function assignDashes([value,pattern]) {
  const meta={...value?.gh2Meta},parts=lineDashes(pattern)
  if(parts)meta['Display·Dashes']=parts
  else delete meta['Display·Dashes']
  return [typeof value==='object'&&value!==null ? {...value,gh2Meta:meta} : {kind:'gh2Datum',value,gh2Meta:meta}]
}
function columns([values,plane,fuzz]){
  const pl=plane?.kind==='plane'?plane:world
  if(!Number.isFinite(fuzz))throw Error('Cal una tolerància finita per ordenar els punts.')
  const pts=values.filter(p=>p!=null).map(value=>{
    const p=value.p || value
    if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw Error('Cal una llista de punts.')
    const d=V.sub(p,pl.origin)
    return {value,x:V.dot(d,pl.x),y:V.dot(d,pl.y)}
  }).sort((a,b)=>a.x-b.x)
  const groups=[]
  for(const p of pts) {
    let col=groups.at(-1)
    if(!col || p.x>col.at(-1).x+fuzz){col=[];groups.push(col)}
    col.push(p)
  }
  return [groups.map((col,i)=>({path:[i],items:[...col].sort((a,b)=>a.y-b.y).map(q=>q.value)})),
    groups.map((col,i)=>({path:[i],items:[col.at(-1).x-col[0].x]}))]
}
export const sortFuzzyPoints=(inputs,_params,work)=>mapTrees(inputs,[0],2,columns,work)
