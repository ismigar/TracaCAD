import { V } from './math.js'
import { owned } from './model.js'
import { closestEdge, readTopology, trimAt } from './cad-brep-topology.js'
import { toEditorKernel } from './cad-kernel-bridge.js'
import { closestCurveLocation } from './graph-curves.js'
import { remapTransform } from './cad-transform-extra.js'
import { recordSurfaces } from './surface-history.js'
import { sampleCurve } from './display.js'

const triple = p => [p.X,p.Y,p.Z]
const vector = p => Array.isArray(p) && p.length===3 && p.every(Number.isFinite)
const between = (x,a,b) => Math.max(a,Math.min(b,x))
function normalized(curve,t) {
  const [a,b]=curve.domain
  return between((t-a)/(b-a),0,1)
}
function parameter(curve,fraction) {
  const [a,b]=curve.domain
  return a+(b-a)*fraction
}
function unit(p) {
  if (Math.hypot(...p)<1e-10) throw Error('La direcció de la corba o de l’aresta no està determinada.')
  return V.unit(p)
}
function frame(origin,x,n) {
  x=unit(x)
  const y=unit(V.cross(n,x))
  return {origin,x,y,n:V.cross(x,y)}
}
function reversed(frame) {
  return {...frame,x:V.mul(frame.x,-1),y:V.mul(frame.y,-1)}
}
function surfaceFrame(trim, face, p, tangent, flip) {
  const uv=trim.c.pointAt(trimAt(trim,face,p))
  const normal=triple(face.s.normalAt(uv.X,uv.Y))
  const side=trim.rev?-1:1
  const n=face.rev!==flip?V.mul(normal,-1):normal
  return frame(p,V.mul(V.cross(n,tangent),face.rev?-side:side),n)
}

function faceFor(data,edge,hit) {
  const matches = data.faces.flatMap((f,i)=>{
    const trims=f.loops.flatMap(l=>l.trims).filter(trim=>trim.e===edge)
    return trims.map(trim=>({f,trim,i}))
  })
  const suggested=matches.find(row=>row.i===hit.face)
  const trimWhere = row=>{
    const uv=row.trim.c.pointAt(trimAt(row.trim,row.f,hit.p))
    return V.dist(triple(row.f.s.pointAt(uv.X,uv.Y)),hit.p)
  }
  return suggested??matches.sort((a,b)=>trimWhere(a)-trimWhere(b))[0]
}
function selectedEdge(model,id,pick,ref,callback) {
  return model.withObject(id,(g,_,keep)=>{
    const data=readTopology(model,g,keep)
    if (!ref) {
      const match=closestEdge(model,data,pick,keep)
      const side=faceFor(data,match.e,pick)
      if (!side) throw Error('Tria una aresta amb una cara adjacent.')
      return callback(match.c,{edge:data.es.indexOf(match.e),face:side.i},side)
    }
    const e=data.es[ref.edge], f=data.faces[ref.face]
    if (!e || !f) throw Error('L’aresta original ja no és al model.')
    const trim=f.loops.flatMap(loop=>loop.trims).find(trim=>trim.e===e)
    if (!trim) throw Error('La cara original ja no conté l’aresta.')
    const curve=toEditorKernel(model,e.c,keep)
    return callback(curve,ref,{f,trim})
  })
}

export function inspectCurveEdge(model,pick) {
  return selectedEdge(model,pick.id,pick,null,(curve,ref)=>({
    ...ref,id:pick.id,paths:[sampleCurve(curve)],
  }))
}

function sourceRange(curve, start, end) {
  if (!end) {
    const reverse = V.dist(start,curve.pointAtEnd)<V.dist(start,curve.pointAtStart)
    return reverse ? [1,0] : [0,1]
  }
  return [start,end].map(p=>normalized(curve,closestCurveLocation(curve,p)[1]))
}
function curvePortion(curve, range, keep) {
  const a=parameter(curve,range[0]),b=parameter(curve,range[1])
  const whole=Math.min(...range)===0 && Math.max(...range)===1
  const part=keep(whole ? curve.duplicate() : curve.trim(Math.min(a,b),Math.max(a,b)))
  if (!part?.isValid || (a>b && !part.reverse())) throw Error('No s’ha pogut llegir el tram de corba.')
  return part
}
function sourceFrame(curve, edge, side, axes, tol) {
  const p=curve.pointAtStart, [,u,d]=closestCurveLocation(edge,p)
  if (d<=tol) return surfaceFrame(side.trim,side.f,p,edge.tangentAt(u),false)
  const tangent=unit(curve.tangentAt(curve.domain[0]))
  // An upright profile follows the surface normal instead of being laid on the face.
  if (Math.abs(V.dot(tangent,axes.n))>1-1e-9) return frame(p,axes.x,axes.n)
  return frame(p,tangent,axes.n)
}
function transformedPortion(model,g,axes,curveRange,target,side,fraction,flags,keep) {
  const [flip,reverse]=flags
  const portion=curvePortion(g,curveRange,keep)
  const from=sourceFrame(portion,target,side,axes,model.settings.modelAbsoluteTolerance)
  const u=parameter(target,fraction), p=target.pointAt(u)
  const onEdge=surfaceFrame(side.trim,side.f,p,target.tangentAt(u),flip)
  const to=reverse?reversed(onEdge):onEdge
  if (!portion.transform(remapTransform(model,from,to,keep)) || !portion.isValid)
    throw Error('El nucli no ha pogut orientar la corba.')
  return portion
}
function bakeCurve(model,source,shape,attributes,copy,replace) {
  if (!copy) model.objects.delete(replace)
  const result=model.checkId(model.objects.addCurve(shape,attributes))
  if (copy ? result===source : result!==replace)
    throw Error('No s’ha pogut assegurar la identitat de la corba resultant.')
  return result
}
function remainingPortions(g,range,keep) {
  return [[0,Math.min(...range)],[Math.max(...range),1]]
    .filter(([start,end])=>end-start>1e-12)
    .map(interval=>curvePortion(g,interval,keep))
}

export function previewOrientedCurve(model,source,ref,point,axes,opts) {
  return selectedEdge(model,ref.id,null,ref,(edge,_,side)=>
    model.withObject(source.id,(g,__,keep)=>{
      const range=sourceRange(g,source.p,source.segmentEnd)
      const fraction=normalized(edge,closestCurveLocation(edge,point)[1])
      const flags=[opts.flipsurface==='yes',opts.reversecurve==='yes']
      return sampleCurve(transformedPortion(model,g,axes,range,edge,side,fraction,flags,keep))
    }))
}

export function orientCurveToEdge(model,args,axes,opts,ref) {
  const [source,pick,point]=args, copy=opts.copy!=='no'
  if (source.id===pick.id) throw Error('Tria una corba i una superfície diferents.')
  if (!copy) model.editable([source.id])
  return selectedEdge(model,pick.id,pick,ref,(edge,edgeRef,side)=>
    model.withObject(source.id,(g,attr,keep)=>{
      if (!(g instanceof model.r.Curve)) throw Error('Selecciona l’extrem d’una corba.')
      const range=sourceRange(g,source.p,source.segmentEnd)
      if (Math.abs(range[1]-range[0])<1e-12) throw Error('Els dos extrems del tram coincideixen.')
      const fraction=normalized(edge,closestCurveLocation(edge,point)[1])
      const flags=[opts.flipsurface==='yes',opts.reversecurve==='yes']
      const shape=transformedPortion(model,g,axes,range,edge,side,fraction,flags,keep)
      const rest=!copy && source.segmentEnd ? remainingPortions(g,range,keep) : []
      const output=bakeCurve(model,source.id,shape,attr,copy,source.id)
      for (const curve of rest) model.checkId(model.objects.addCurve(curve,attr))
      if (copy && model.recordHistory && !model.worksessionReferences?.has(source.id) &&
          !model.worksessionReferences?.has(pick.id))
        recordSurfaces(model,'OrientCrvToEdge',[source.id,pick.id],[range,edgeRef,fraction,flags],axes,[output])
      return [output]
    }))
}

export function validOrientEdgeHistory(args) {
  const real=value=>Number.isFinite(value) && value>=0 && value<=1
  const [range,ref,fraction,flags]=args
  return args.length===4 && Array.isArray(range) && range.length===2 && range.every(real) &&
    range[0]!==range[1] && ref && [ref.edge,ref.face].every(n=>Number.isInteger(n) && n>=0) &&
    real(fraction) && Array.isArray(flags) && flags.length===2 && flags.every(x=>typeof x==='boolean')
}

export function regenerateOrientedCurve(model,record) {
  if (!model.subdKernel) return record.output
  const [range,ref,fraction,flags]=record.args
  const [source,target]=record.inputs
  return selectedEdge(model,target,null,ref,(edge,_,side)=>
    model.withObject(source,(g,__,keep)=>{
      const shape=transformedPortion(model,g,record.axes,range,edge,side,fraction,flags,keep)
      return model.withObject(record.output,(_,attrs)=>bakeCurve(model,source,shape,attrs,false,record.output))
    }))
}
