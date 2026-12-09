import {archiveOfSubD,containsBytes,reflectId,readSubDSymmetry,reflectionGroups,writeSubDSymmetry} from './cad-symmetry-archive.js'
import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {mirrored,projected} from './cad-reflect-net.js'
import {V} from './math.js'

const near=(a,b)=>V.dist(a,b)<=1e-10+Number.EPSILON*24*Math.max(1,...a.map(Math.abs),...b.map(Math.abs))
const topologyError=()=>{throw Error('La modificació altera la topologia de la simetria SubD. Retira la simetria abans de modificar la xarxa.')}
function replace(model,id,g,attr){
  if(!g?.isValid)throw Error('La xarxa modificada no és vàlida.')
  model.objects.delete(id)
  if(model.checkId(model.objects.add(g,attr))!==id)throw Error('No s’ha preservat la identitat del SubD.')
}
function editPoints(model,g,moves,keep){
  const sub=toNewKernel(model,g,keep),vs=keep(sub.vertices)
  for(const [id,p] of moves){
    const vertex=keep(vs.find(id))
    if(!vertex||!vertex.setControlNetPoint(new model.subdKernel.Point3d(...p),true))throw Error('El nucli no ha pogut moure el vèrtex SubD.')
  }
  sub.clearEvaluationCache()
  return toEditorKernel(model,sub,keep)
}
export function subDControls(model,g,keep){
  const net=toNewKernel(model,g,keep),verts=keep(net.vertices),rows=[]
  for(const v of verts){
    try{const {X,Y,Z}=v.controlNetPoint;rows.push({id:v.id,p:[X,Y,Z]})}finally{v.delete()}
  }
  return rows.sort((a,b)=>a.id-b.id)
}
export function changeSubDControl(model,id,g,attr,keep,index,position){
  model.transformedSubDs?.delete(id)
  const vertices=subDControls(model,g,keep)
  replace(model,id,editPoints(model,g,[[vertices[index].id,position]],keep),attr)
}
export function snapshotReflections(model,bytes){
  if(!containsBytes(bytes,reflectId))return null
  const snapshot=new Map()
  for(const entry of model.entries())if(entry.kind==='SubD')model.withObject(entry.id,(g,_,keep)=>{
    const archive=archiveOfSubD(model,g,keep)
    if(!containsBytes(archive.bytes,reflectId))return
    const state=readSubDSymmetry(archive)
    if(state.type===1)snapshot.set(entry.id,state)
  })
  return snapshot
}
function sameTopology(before,after){
  return before.length===after.length && before.every((r,i)=>{
    const s=after[i]
    return r.type===s.type&&r.id===s.id&&r.connections===s.connections
  })
}
function pairedEdits(before,after,groups,plane){
  const baseline=new Map(before.filter(v=>v.type===2).map(v=>[v.id,v.point]))
  const now=new Map(after.filter(v=>v.type===2).map(v=>[v.id,v.point]))
  const moves=new Map()
  for(const [id,position] of now){
    const partner=groups.get('2/'+id)
    if(!partner?.primary)continue
    const twin=partner.id,opposite=now.get(twin)
    if(id===twin){
      const seam=projected(position,plane);if(!near(position,seam))moves.set(id,seam)
      continue
    }
    const mirror=mirrored(position,plane)
    if(near(opposite,mirror))continue
    const changed=!near(baseline.get(id),position),otherChanged=!near(baseline.get(twin),opposite)
    if(changed&&otherChanged)throw Error('Els dos costats contenen edicions incompatibles amb el pla de simetria.')
    if(otherChanged)moves.set(id,mirrored(opposite,plane))
    else moves.set(twin,mirror)
  }
  return moves
}
export function updateReflections(model,snapshot){
  if(!snapshot?.size)return
  const objects=new Map(model.entries().map(o=>[o.id,o.kind]))
  for(const [id,previous] of snapshot){
    if(!objects.has(id)||model.removedReflections?.has(id))continue
    if(objects.get(id)!=='SubD')topologyError()
    model.withObject(id,(g,attr,keep)=>{
      const archive=archiveOfSubD(model,g,keep)
      if(previous.bytes.length===archive.bytes.length&&previous.bytes.every((v,i)=>v===archive.bytes[i]))return
      const after=readSubDSymmetry(archive)
      if(previous.levels.length!==1||after.levels.length!==1)topologyError()
      const before=previous.levels[0].records,current=after.levels[0].records
      if(!sameTopology(before,current))topologyError()
      const groups=reflectionGroups(previous),plane=after.type===1?after.plane:previous.plane
      if(after.type===1&&model.transformedSubDs?.has(id))return
      if(!previous.isSynced)throw Error('La simetria del fitxer no està sincronitzada. Retira-la i torna a crear-la abans de moure vèrtexs.')
      if(!before.every((r,i)=>r.tag===current[i].tag&&r.sharpness===current[i].sharpness))
        throw Error('Retira la simetria abans de canviar les crestes de la xarxa.')
      const moves=pairedEdits(before,current,groups,plane)
      // Native transforms can preserve both the descriptor and its synchronized
      // hash. Local vertex editing can keep the descriptor and invalidate the hash.
      if(!moves.size&&after.type===1&&after.isSynced)return
      const updated=moves.size?readSubDSymmetry(archiveOfSubD(model,editPoints(model,g,moves,keep),keep)):after
      const native=keep(model.r.CommonObject.decode(writeSubDSymmetry(updated,plane,previous.coordinate,groups)))
      replace(model,id,native,attr)
    })
  }
}
