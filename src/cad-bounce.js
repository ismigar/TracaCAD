import { V } from './math.js'
import { geometryFor } from './display.js'
import { rayHits, triangleTree } from './cad-spatial-query.js'
import { nearestSurface } from './cad-curve-edit.js'
import { owned } from './model.js'
import { recordSurfaces } from './surface-history.js'

const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
const integer = n => Number.isInteger(n) && n >= 1 && n <= 1000
const arrowSize = n => Number.isFinite(n) && n >= 0
const options = { reflections: 5, arrowlength: 0 }
const clamp = (x, [a,b]) => Math.max(a, Math.min(b,x))

export function bounceOption(token) {
  const match = /^_?(reflections|arrowlength)=_?([^\s]+)$/i.exec(token)
  const key = match?.[1].toLowerCase(), value = Number(match?.[2])
  if (key === 'reflections' && integer(value) || key === 'arrowlength' && arrowSize(value))
    return {key,value}
  throw Error('Indica entre 1 i 1.000 reflexions o una longitud de fletxa no negativa.')
}

function withFace(model, id, index, callback) {
  return model.withObject(id, (original, _, keep) => {
    const { r } = model
    const g = original instanceof r.Extrusion ? keep(original.toBrep(true)) : original
    if (g instanceof r.Surface) return callback(g)
    if (g instanceof r.Brep) return callback(keep(keep(g.faces()).get(index)))
    throw Error('Selecciona superfícies, polisuperfícies o plans infinits.')
  })
}

function refineHit(surface, candidate, start, dir, tolerance) {
  const {p,triangle,k} = candidate
  if (surface.isPlanar(tolerance * 1e-4)) return {p,k,n:triangle.n}
  const [U,W] = [surface.domain(0),surface.domain(1)]
  const {u,v} = nearestSurface(surface,p)
  let uv = [u,v]
  const across = V.unit(V.cross(dir,Math.abs(dir[2])<0.8 ? [0,0,1] : [1,0,0]))
  const vertical = V.cross(dir,across)
  function project(p) {
    const d = V.sub(p,start)
    return [V.dot(d,across),V.dot(d,vertical)]
  }
  const axes = [U,W]
  const size = axes.map(([a,b])=>b-a)
  const epsilon = Math.max(tolerance * 1e-5, 1e-12)
  for (let i=0; i<24; i++) {
    const world = surface.pointAt(...uv), [a,b] = project(world)
    const error = Math.hypot(a,b)
    if (error <= epsilon) {
      const t = V.dot(V.sub(world,start),dir)
      const n = V.unit(surface.normalAt(...uv))
      if (Math.hypot(...n) < 0.9 || Math.abs(V.dot(n,dir)) < 1e-10) return null
      return {p:V.add(start,V.mul(dir,t)),k:t,n}
    }
    const derivatives=axes.map((domain,d)=>{
      const lo = [...uv], hi = [...uv]
      lo[d] = clamp(uv[d] - size[d]*1e-6,domain)
      hi[d] = clamp(uv[d] + size[d]*1e-6,domain)
      const [x0,y0]=project(surface.pointAt(...lo)), [x1,y1]=project(surface.pointAt(...hi))
      return [(x1-x0)/(hi[d]-lo[d]),(y1-y0)/(hi[d]-lo[d])]
    })
    const [[c,e],[d,f]] = derivatives
    const det = c*f-d*e
    if (!Number.isFinite(det) || Math.abs(det)<=1e-14*Math.hypot(c,e)*Math.hypot(d,f)) return null
    const delta = [(b*d-a*f)/det,(a*e-b*c)/det]
    let next
    for (let step=1;step>=1/128;step/=2) {
      const trial = uv.map((value,j)=>clamp(value+step*delta[j],axes[j]))
      if (Math.hypot(...project(surface.pointAt(...trial))) < error) {
        next=trial
        break
      }
    }
    if (!next) return null
    uv = next
  }
  return null
}

function reflectPath(model, ids, planes, start, target, reflections, arrow) {
  const tol = model.settings.modelAbsoluteTolerance
  const forward = V.sub(target,start)
  if (Math.hypot(...forward) <= Math.max(tol*1e-7,1e-12)) throw Error('Els dos punts del raig han de ser diferents.')
  const surfaces=ids.map(id=>{
    withFace(model,id,0,()=>null)
    const geometry=geometryFor(model,id)
    if (geometry.partial || !geometry.meshes.length)
      throw Error('No s’han pogut llegir els contorns de totes les superfícies reflectores.')
    return {id, tree:triangleTree(geometry)}
  })
  let dir=V.unit(forward)
  const result=[start]
  for (let i=0;i<reflections;i++) {
    const origin = result.at(-1)
    const eps = Math.max(tol*1e-4, Number.EPSILON*Math.max(...origin.map(Math.abs),1)*16)
    let best
    for (const {origin:base,n} of planes) {
      const dot=V.dot(dir,n)
      if (Math.abs(dot)<1e-10) continue
      const k=V.dot(V.sub(base,origin),n)/dot
      if (k>eps && (!best || k<best.k)) best={k,n,p:V.add(origin,V.mul(dir,k))}
    }
    for (const {id,tree} of surfaces) {
      for (const hit of rayHits(tree,origin,dir,eps)) {
        const refined = withFace(model,id,hit.face,face=>refineHit(face,hit,origin,dir,tol))
        if (refined && refined.k>eps && (!best || refined.k<best.k)) best=refined
      }
    }
    if (!best) break
    result.push(best.p)
    dir=V.unit(V.sub(dir,V.mul(best.n,2*V.dot(dir,best.n))))
  }
  if (result.length<2) throw Error('El raig no arriba a cap superfície reflectora.')
  if (arrow>0) result.push(V.add(result.at(-1),V.mul(dir,arrow)))
  return result
}

function lineEndpoints(model, id, reverse) {
  return model.withObject(id,(g)=>{
    if (!(g instanceof model.r.Curve) || !g.isLinear(model.settings.modelAbsoluteTolerance*0.01))
      throw Error('L’objecte que defineix el raig ha de ser una corba recta.')
    return reverse ? [g.pointAtEnd,g.pointAtStart] : [g.pointAtStart,g.pointAtEnd]
  })
}

function bakeRay(model, path, arrow, replace) {
  function add(attributes) {
    attributes.objectDecoration = arrow > 0 ? model.r.ObjectDecoration.EndArrowhead : model.r.ObjectDecoration.None
    attributes.setUserString('tracacad.bounce-arrow',String(arrow))
    return model.checkId(model.objects.addPolyline(path,attributes))
  }
  if (!replace) return owned(keep=>add(keep(model.attr('Raig de rebot'))))
  return model.withObject(replace, (_,attributes) => {
    model.objects.delete(replace)
    if (add(attributes)!==replace) throw Error('No s’ha conservat la identitat del raig de rebot.')
    return replace
  })
}

export function executeBounce(model, ids, args, axes, opt, planes) {
  const {reflections,arrowlength}={...options,...opt}
  const [first,second] = args
  const input = first?.id
  let reverse = false
  let points = args
  if (input) {
    points = lineEndpoints(model,input,false)
    reverse = V.dist(first.p,points[1])<V.dist(first.p,points[0])
    if (reverse) points.reverse()
  }
  const records = planes.map(({origin,n})=>({origin,n}))
  const path = reflectPath(model,ids,records,points[0],points[1],reflections,arrowlength)
  const output = bakeRay(model,path,arrowlength)
  if (input && model.recordHistory)
    recordSurfaces(model,'Bounce',[...ids,input],[reflections,arrowlength,reverse,records],axes,[output])
  return [output]
}

export function validBounceArgs(args) {
  return args.length===4 && integer(args[0]) && arrowSize(args[1]) && typeof args[2]==='boolean' &&
    Array.isArray(args[3]) && args[3].length<=128 && args[3].every(p=>p && point(p.origin) && point(p.n) &&
      Math.abs(Math.hypot(...p.n)-1)<1e-8)
}

export function regenerateBounce(model, record) {
  const [reflections,arrow,reverse,planes]=record.args
  const [p,q]=lineEndpoints(model,record.inputs.at(-1),reverse)
  return bakeRay(model,reflectPath(model,record.inputs.slice(0,-1),planes,p,q,reflections,arrow),arrow,record.output)
}
