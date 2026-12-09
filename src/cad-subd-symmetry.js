import {owned} from './model.js'
import {V} from './math.js'
import {P,group} from './cad-geometry19.js'
import {topologyOf,documentGeometryArchive} from './cad-native17.js'
import {subdPayload} from './cad-subd-next-wire.js'
import {archiveOfSubD,readSubDSymmetry,writeSubDSymmetry} from './cad-symmetry-archive.js'
import {reflectNet,distanceToPlane} from './cad-reflect-net.js'
const subd=group('Simetria SubD')
export const subdSymmetryCommands={
  Reflect:subd('Reflecteix i uneix una meitat del SubD',[P('Primer punt del pla · XAxis/YAxis o Flip'),P('Segon punt del pla · Flip canvia el costat que es conserva')],1),
  RemoveSymmetry:subd('Retira les relacions de simetria dels SubD seleccionats',[],1),
}
export function prepareSubdSymmetry(model,cmd,ids,args,axes,options){
  model.editable(ids)
  if(cmd==='RemoveSymmetry')return ids.flatMap(id=>model.withObject(id,(g,_,k)=>{
    const info=readSubDSymmetry(archiveOfSubD(model,g,k))
    return info.type||info.levels.some(l=>l.records.some(rec=>rec.next))?[{id,replace:true,ready:writeSubDSymmetry(info,null)}]:[]
  }))
  const [a,b]=args,d=V.sub(b,a),cross=V.cross(d,axes.n),length=Math.hypot(...cross)
  if(!(length>1e-12))throw Error('Els punts han de definir una línia al pla de construcció.')
  const normal=V.mul(cross,(options.flip?-1:1)/length),plane=[...normal,-V.dot(normal,a)],geometry=documentGeometryArchive(model)
  const coordinate=options.axis?2:1
  return ids.map(id=>owned(k=>{
    const original=model.withObject(id,(g,_,keep)=>readSubDSymmetry(archiveOfSubD(model,g,keep)))
    if(original.type&&!options.removeexistingreflectsymmetry)throw Error('Retira abans la simetria existent per canviar-ne el pla.')
    const net=topologyOf(model,id,k)
    // Automatic projection scales with the largest control-vertex distance to the plane.
    const span=net.P.reduce((maximum,p)=>Math.max(maximum,Math.abs(distanceToPlane(p,plane))),0)
    const tolerance=Math.max(2**-32,span*.01)
    const result=reflectNet(net,plane,tolerance)
    return {id,replace:true,request:{...subdPayload('subd-reflect-net',result),geometry,objectId:id},finishEncoded:encoded=>writeSubDSymmetry(readSubDSymmetry(encoded),plane,coordinate,result.groups,original)}
  }))
}
