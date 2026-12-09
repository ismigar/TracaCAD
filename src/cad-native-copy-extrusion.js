import { V } from './math.js'

// Transform.Mirror defines R = I - 2nnᵀ and t = 2(P·n)n. The same
// native command envelope is also used for ordinary copy transforms.
export function planeReflection(matrix) {
  if (!Array.isArray(matrix) || matrix.length !== 16 || !matrix.every(Number.isFinite) ||
      matrix.slice(12).some((n,i)=>n !== (i===3 ? 1 : 0))) return null
  const indices=[0,5,10], diagonal=indices.map(i=>matrix[i])
  const axis=diagonal.indexOf(Math.min(...diagonal))
  const component=Math.sqrt(Math.max(0,(1-diagonal[axis])/2))
  if (component<0.5) return null
  const normal=[0,1,2].map(i=>i===axis ? component : -matrix[i*4+axis]/(2*component))
  const translation=[matrix[3],matrix[7],matrix[11]], projection=V.dot(translation,normal)
  if (Math.abs(V.dot(normal,normal)-1)>1e-10 ||
      [0,1,2].some(i=>[0,1,2].some(j=>Math.abs(matrix[i*4+j]-(Number(i===j)-2*normal[i]*normal[j]))>1e-10)) ||
      V.dist(translation,V.mul(normal,projection))>1e-10*Math.max(1,Math.hypot(...translation))) return null
  return {normal, origin:V.mul(normal,projection/2)}
}

export const validNativeSimpleArgs = r => Array.isArray(r.args) && r.args.length===1 &&
  (r.cmd==='Mirror' ? Boolean(planeReflection(r.args[0])) :
    r.cmd==='ExtrudeCrv' && Number.isFinite(r.args[0]) && r.args[0]>1e-8 && r.args[0]<1e10)

function shape(model,r,parent,keep) {
  const k=model.r
  if (!parent?.isValid) return null
  if (r.cmd==='Mirror') {
    if (!(parent instanceof k.LineCurve)) return null
    const {origin,normal}=planeReflection(r.args[0]), result=keep(parent.duplicate())
    return result.transform(keep(k.Transform.mirror(origin,normal))) ? result : null
  }
  if (!(parent instanceof k.PolylineCurve) || !parent.isClosed) return null
  const box=keep(parent.getBoundingBox(true))
  if (Math.abs(box.max[2]-box.min[2])>1e-9) return null
  return keep(k.Extrusion.createWithPlane(parent,{
    origin:parent.pointAtStart, xAxis:[1,0,0], yAxis:[0,1,0], zAxis:[0,0,1]
  },r.args[0],false))
}

export function nativeSimpleObjects(model,r) {
  if (!validNativeSimpleArgs(r)) return false
  return model.withObject(r.inputs[0],(parent,_,keep)=>{
    const expected=shape(model,r,parent,keep)
    if (!expected?.isValid) return false
    return model.withObject(r.output,(child,_,own)=>{
      if (!child.isValid) return false
      if (r.cmd==='Mirror') return child instanceof model.r.LineCurve &&
        V.dist(child.pointAtStart,expected.pointAtStart)<1e-8 &&
        V.dist(child.pointAtEnd,expected.pointAtEnd)<1e-8
      if (!(child instanceof model.r.Extrusion) || child.capCount!==0 || child.isMiteredAtStart || child.isMiteredAtEnd || child.profileCount!==1 ||
          V.dist(child.pathStart,expected.pathStart)>1e-8 || V.dist(child.pathEnd,expected.pathEnd)>1e-8) return false
      const a=own(child.profile3d(0,0)), b=own(expected.profile3d(0,0))
      if (!(a instanceof model.r.PolylineCurve) || !(b instanceof model.r.PolylineCurve) || a.pointCount!==b.pointCount) return false
      for(let i=0;i<a.pointCount;i++) if (V.dist(a.point(i),b.point(i))>1e-8) return false
      return true
    })
  })
}

export function regenerateNativeSimple(model,r) {
  return model.withObject(r.inputs[0],(parent,_,keep)=>{
    const result=shape(model,r,parent,keep)
    if (!result?.isValid) throw Error('L’entrada modificada ja no admet el recàlcul natiu de Traça.')
    return model.withObject(r.output,(_,attrs)=>{
      model.objects.delete(r.output)
      const id=model.checkId(model.objects.add(result,attrs))
      if (id!==r.output) throw Error('No s’ha pogut conservar la identitat del resultat.')
      return id
    })
  })
}
