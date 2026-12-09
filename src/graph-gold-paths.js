import { V, planes } from './math.js'
import { nativePlane, owned } from './model.js'
import { geometryBounds, withCurve } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
import { curveIntersections } from './cad-intersections.js'
import { morphObject, refitCurve } from './cad-morph-geometry.js'
import { withEntity, withSurface, transform } from './graph-gold-geometry.js'
import { faceDomain, populateGeometry } from './gold-population.js'

const world = {kind:'plane',origin:[0,0,0],...planes.Top}
const point = p => ({kind:'point',p})
const native = g => {
  if(!g?.isValid) throw Error('La geometria calculada no és vàlida.')
  return {kind:'shape',op:'Native',args:[g.encode()],typeName:'Rhino.Geometry.'+g.constructor.name}
}

function stretch([geometry, axis, targetLength, rigid], ctx) {
  const [a,b]=withCurve(axis,ctx,c=>{
    if(!c.isLinear(1e-9)) throw Error('L’eix d’estirament ha de ser una línia.')
    return [c.pointAtStart,c.pointAtEnd]
  })
  const length=V.dist(a,b), target=Number(targetLength), delta=target-length
  if (!(length>1e-12) || !Number.isFinite(target)) throw Error('Revisa l’eix i la longitud d’estirament.')
  const d=V.unit(V.sub(b,a))
  const fraction=q=>Math.max(0,Math.min(1,V.dot(V.sub(q,a),d)/length))
  const map = q => {
    const t=fraction(q)
    return V.add(q,V.mul(d,delta*t*t*(3-2*t)))
  }
  const keepRigid=rigid===true || rigid===1 || (typeof rigid==='string' && /^(true|1)$/i.test(rigid.trim()))
  function apply(g) {
    if(g?.kind==='point') return point(map(g.p))
    if(keepRigid || g?.kind==='plane') {
      const bounds=g?.kind==='plane'?null:geometryBounds(g,world,ctx)
      const at=g?.kind==='plane'?g.origin:bounds.min.map((v,i)=>(v+bounds.max[i])/2)
      const t=fraction(at), slope=6*t*(1-t)*delta/length
      const direction=v=>V.add(v,V.mul(d,slope*V.dot(d,v)))
      const frame=g?.kind==='plane'?g:world
      const x=V.unit(direction(frame.x||frame.xAxis)), n=V.unit(V.cross(x,direction(frame.y||frame.yAxis)))
      if(!Math.hypot(...n))throw Error('El pla de referència de l’estirament és degenerat.')
      const rest={...frame,origin:at}, moved={kind:'plane',origin:map(at),x,y:V.cross(n,x),n}
      if(g?.kind==='plane')return moved
      return transform(g,ctx,r=>r.Transform.planeToPlane(nativePlane(rest,at),nativePlane(moved,moved.origin)))[0]
    }
    if(g?.kind==='goldGroup') return {...g,members:g.members.map(apply)}
    return withEntity(g,ctx,(ent,r)=>owned(t=>native(morphObject(ctx.model||{r,settings:{modelAbsoluteTolerance:.001}},ent,map,false,t))))
  }
  return [apply(geometry)]
}

function pullCurve([geometry,support],ctx) {
  const tol=ctx.model?.settings.modelAbsoluteTolerance||.001
  return withSurface(support,ctx,(s,r,t)=>withCurve(geometry,ctx,c=>{
    const projected=refitCurve(r,c,q=>nearestSurface(s,q).p,false,tol,t)
    if (!(s instanceof r.BrepFace)) return [[native(projected)]]
    const piece=t(s.duplicateFace(false))
    if (piece.isSurface) return [[native(projected)]]
    const topology=ctx.model?.subdKernel
    if (!topology) throw Error('Cal el nucli de topologia per tractar una superfície retallada.')
    const nativeBrep=t(topology.CommonObject.decode(piece.encode()))
    const trimmed=faceDomain(s,t(t(nativeBrep.faces).get(0)),r,t)
    const [begin,end]=projected.domain
    const cuts=[begin,end]
    const edges=t(piece.edges())
    for (let i=0;i<edges.count;i++) {
      const edge=t(edges.get(i))
      for (const hit of curveIntersections(projected,edge,tol)) cuts.push(hit.u)
    }
    cuts.sort((a,b)=>a-b)
    const result=[]
    for (let i=1;i<cuts.length;i++) {
      const a=cuts[i-1],b=cuts[i]
      if (b-a<=(end-begin)*1e-9) continue
      const mid=projected.pointAt((a+b)/2), loc=nearestSurface(s,mid)
      if (trimmed.contains(loc.u,loc.v)) {
        const curve=a===begin && b===end ? projected : t(projected.trim(a,b))
        if (curve?.isValid) result.push(native(curve))
      }
    }
    return [result]
  }))
}

function intersectCurves([curves],ctx) {
  const results=[[],[],[],[],[]]
  const tol=ctx.model?.settings.modelAbsoluteTolerance||.001
  for(let i=0;i<curves.length;i++) withCurve(curves[i],ctx,a=>{
    for(let j=i+1;j<curves.length;j++) withCurve(curves[j],ctx,b=>{
      for(const hit of curveIntersections(a,b,tol)) {
        results[0].push(point(hit.p));results[1].push(i);results[2].push(j)
        results[3].push(hit.u);results[4].push(hit.v)
      }
    })
  })
  return results
}

export function registerGoldPaths(def) {
  def('goldPopulateGeometry','Distribueix punts','Geometria',['Geometria','Quantitat','Llavor','Punts inicials'],['Punts'],
    [undefined,100,1],populateGeometry,{gold:true,listInputs:[3],listOutputs:[0],optional:[3]})
  def('goldStretch','Estira al llarg d’un eix','Transformació',['Geometria','Eix','Longitud','Rígid'],['Geometria'],
    [undefined,{kind:'shape',op:'Line',args:[[0,0,0],[10,10,0]]},20,false],stretch,{gold:true})
  def('goldPullCurve','Atreu la corba a la superfície','Corbes',['Corba','Superfície'],['Corbes'],[],pullCurve,{gold:true,listOutputs:[0]})
  def('goldIntersectCurves','Interseca diverses corbes','Corbes',['Corbes'],['Punts','Índex A','Índex B','Paràmetre A','Paràmetre B'],
    [],intersectCurves,{gold:true,listInputs:[0],listOutputs:[0,1,2,3,4]})
}
