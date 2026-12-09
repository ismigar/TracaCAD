import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'

export function readControlCage(model, geometry, keep) {
  const sub=toNewKernel(model,geometry,keep), vs=keep(sub.vertices), fs=keep(sub.faces)
  if(vs.count>150000||fs.count>300000)throw Error('La gàbia SubD és massa gran per al pinzell interactiu.')
  const source=[],ids=[],byId=new Map(),faces=[],faceIds=[]
  for(const v of vs) {
    try{
      const {X,Y,Z}=v.controlNetPoint
      byId.set(v.id,source.length);ids.push(v.id);source.push([X,Y,Z])
    }finally{v.delete()}
  }
  for(const face of fs) {
    try{
      const row=[]
      for(let j=0;j<face.vertexCount;j++) {
        const v=face.vertexAt(j)
        try{row.push(byId.get(v.id))}finally{v.delete()}
      }
      if(row.length<3||row.some(i=>i===undefined))throw Error('La cara SubD té una vora incompleta.')
      faces.push(row);faceIds.push(face.id)
    }finally{face.delete()}
  }
  return {source,faces,ids,faceIds,closed:sub.isSolid}
}
export function editedControlCage(model,geom,data,keep) {
  const sub=toNewKernel(model,geom,keep),vs=keep(sub.vertices)
  if(vs.count!==data.controlIds.length)throw Error('La topologia SubD ha canviat durant el traç.')
  for(const [i,id] of data.controlIds.entries()){
    const vertex=vs.find(id)
    if(!vertex)throw Error('Falta un vèrtex de control SubD.')
    try{
      const [X,Y,Z]=data.points[data.groups[i]],q=vertex.controlNetPoint
      if((q.X!==X||q.Y!==Y||q.Z!==Z)&&!vertex.setControlNetPoint({X,Y,Z},true))
        throw Error('No s’ha pogut moure un vèrtex de la gàbia SubD.')
    }finally{vertex.delete()}
  }
  sub.clearEvaluationCache()
  return toEditorKernel(model,sub,keep)
}

export function cageFingerprint(cage) {
  let hash=2166136261
  for(const face of cage.faces)for(const i of face)hash=Math.imul(hash^i,16777619)
  return 'subd-'+cage.ids.length+'-'+cage.faces.length+'-'+(hash>>>0)
}
export function refinementRequest(model,id,faces) {
  return model.withObject(id,(geometry,_,keep)=>{
    const doc=keep(new model.r.File3dm()), objects=doc.objects()
    try {
      const objectId=model.checkId(objects.add(geometry,keep(new model.r.ObjectAttributes())))
      const bytes=doc.toByteArray(),chunks=[]
      for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
      return {operation:'refine-subd',objectId,geometry:{archive3dm:80,opennurbs:0,data:btoa(chunks.join(''))},faces:[...faces]}
    }finally{doc.delete.call(objects)}
  })
}
