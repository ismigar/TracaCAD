// The native helper accepts one tightly bounded little-endian topology record
// following the document UUID. The Swift bridge and helper validate it again.
export function subdPayload(operation,body){
  let count,length
  switch(operation){
    case 'subd-corner-vertices':
      count=body.vertices.length;length=count*4;break
    case 'subd-pack-grid':
      count=body.rows.length;length=count*44;break
    case 'subd-bevel-net':
    case 'subd-reflect-net':
      count=body.vertices.length
      length=8+(operation==='subd-reflect-net'?32:28)*count+(operation==='subd-reflect-net'?20:16)*body.edgeList.length+body.panels.reduce((sum,row)=>sum+4*(row.length+1),0)
      break
    default:throw Error('Operació de topologia desconeguda.')
  }
  if(!(count>0&&count<=150000&&length<=33554432))throw Error('La selecció supera la capacitat del nucli de topologia.')
  const bytes=new Uint8Array(length),view=new DataView(bytes.buffer)
  let pos=0
  const uint=x=>{view.setUint32(pos,x,true);pos+=4},int=x=>{view.setInt32(pos,x,true);pos+=4},real=x=>{view.setFloat64(pos,x,true);pos+=8}
  if(operation==='subd-corner-vertices')body.vertices.forEach(uint)
  else if(operation==='subd-pack-grid'){
    for(const [face,id,u,v,w,h,rotation] of body.rows){uint(face);uint(id);[u,v,w,h].forEach(real);uint(rotation)}
  }else{
    uint(body.edgeList.length);uint(body.panels.length)
    const reflect=operation==='subd-reflect-net'
    for(const [id,x,y,z,sourceId] of body.vertices){uint(id);[x,y,z].forEach(real);if(reflect)uint(sourceId)}
    for(const e of body.edgeList)e.forEach(uint)
    for(const [id,...rest] of body.panels){
      const start=reflect?1:0;uint(id);uint(rest.length-start);if(reflect)uint(rest[0]);rest.slice(start).forEach(int)
    }
  }
  const chunks=[]
  for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
  return {operation,count,payload:btoa(chunks.join(''))}
}
