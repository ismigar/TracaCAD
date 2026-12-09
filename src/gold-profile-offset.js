import { V } from './math.js'
import { owned } from './model.js'
import { curveBreakpoints } from './graph-curves.js'

const along = (p, d, k) => V.add(p, V.mul(d,k))
const fail = text => { throw Error(text) }
const unit = v => {
  const len = Math.hypot(...v)
  return len ? V.mul(v,1/len) : fail('El tram no té una tangent definida.')
}

export function sharpPolygonOffset(curve, plane, distance, tolerance) {
  return owned(keep => {
    const pl = keep(curve.tryGetPolyline())
    if (!pl || !curve.isClosed) throw Error('Cal una polilínia tancada per desplaçar les cantonades.')
    const ring = Array.from({length:pl.count-1},(_,i)=>pl.get(i)), count=ring.length
    const dirs = ring.map((p,i)=>unit(V.sub(ring[(i+1)%count],p)))
    const cross = (u,v)=>V.dot(V.cross(u,v),plane.n)
    if (dirs.some(d=>Math.abs(V.dot(d,plane.n))>1e-8))
      throw Error('La polilínia no és paral·lela al pla del desplaçament.')
    let turn = 0
    const vertices = ring.map((p,i) => {
      const a = dirs[(i+count-1)%count], b = dirs[i]
      const first = along(p,V.cross(a,plane.n),distance), second = along(p,V.cross(b,plane.n),distance)
      const det=cross(a,b)
      if (Math.abs(det)<1e-12 && V.dot(a,b)>0) return second
      if (Math.abs(det)<1e-12 || turn*det<0) throw Error('El perfil necessita retallar cantonades reflexes.')
      turn += Math.atan2(det,V.dot(a,b))
      return along(first,a,cross(V.sub(second,first),b)/det)
    })
    if (Math.abs(Math.abs(turn)-2*Math.PI)>1e-7) throw Error('El perfil no té una volta convexa completa.')
    if (vertices.some((p,i)=>V.dot(V.sub(vertices[(i+1)%count],p),dirs[i])<=tolerance*1e-7))
      throw Error('El desplaçament supera un costat i necessita resoldre la nova topologia.')
    return {kind:'shape',op:'Polyline',args:[[...vertices,vertices[0]]],plane}
  })
}

function tangent(curve,t) {
  const v=curve.tangentAt(t)
  if (Math.hypot(...v)>0.5) return unit(v)
  const derivatives=curve.derivativeAt(t,curve.degree)
  for(let j=1;j<derivatives.length;j++) if (Math.hypot(...derivatives[j])>1e-13) {
    const sign=t===curve.domain[1] && j%2===0 ? -1 : 1
    return V.mul(unit(derivatives[j]),sign)
  }
  throw Error('La corba singular no determina una tangent lateral.')
}

// Sample the mathematical parallel curve. Cubic Hermite pieces retain a common tangent at
// each smooth joint, including a rail whose limiting tangent has zero first derivative.
export function offsetSpline(curve, r, plane, distance, tol, keep) {
  const at = t => {
    const dir=tangent(curve,t)
    if(Math.abs(V.dot(dir,plane.n))>1e-7) throw Error('La corba no és paral·lela al pla del desplaçament.')
    return along(curve.pointAt(t),unit(V.cross(dir,plane.n)),distance)
  }
  const pieces=[]
  let backwardLength=0
  const fit=(a,b,depth)=>{
    const h=b-a, p=at(a), z=at(b), e=1e-4
    const ta=tangent(curve,a), tb=tangent(curve,b)
    const sa=V.dot(V.sub(at(a+h*e),p),ta)/e, sb=V.dot(V.sub(z,at(b-h*e)),tb)/e
    const c=[p,along(p,ta,sa/3),along(z,tb,-sb/3),z]
    // At a stationary endpoint the parallel can reverse over a microscopic distance.
    // Its signed Hermite derivative is genuine. Bound the physical reversal below,
    // since a derivative with respect to the original knot is not a length.
    if ((sa<0 || sb<0) && V.dist(p,z)>tol*.2 && depth<18) {
      fit(a,a+h/2,depth+1);fit(a+h/2,b,depth+1);return
    }
    for (const t of [.14,.31,.5,.69,.86]) {
      const k=1-t, v=[k**3,3*k*k*t,3*k*t*t,t**3]
      const guess=c.reduce((acc,x,i)=>along(acc,x,v[i]),[0,0,0])
      if(V.dist(guess,at(a+t*h))<=tol*.2) continue
      if(depth>=18 || pieces.length>3000) throw Error('El desplaçament excedeix la tolerància de la corba.')
      fit(a,a+h/2,depth+1);fit(a+h/2,b,depth+1)
      return
    }
    let previous=p
    for (let j=1;j<=8;j++) {
      const next=j===8 ? z : at(a+h*j/8)
      backwardLength+=Math.max(0,-V.dot(V.sub(next,previous),tangent(curve,a+h*(j-.5)/8)))
      previous=next
    }
    if (backwardLength>tol*.25) throw Error('El desplaçament té una cúspide i necessita retallar llaços.')
    pieces.push({a,b,c})
  }
  const knots=curveBreakpoints(curve)
  for(let i=1;i<knots.length;i++) fit(knots[i-1],knots[i],0)
  const out=keep(new r.NurbsCurve(3,false,4,3*pieces.length+1)), points=keep(out.points()), kv=keep(out.knots())
  for(const [i,piece] of pieces.entries()) {
    for(let j=0;j<4;j++) points.set(3*i+j,[...piece.c[j],1])
    for(let j=0;j<3;j++) {
      kv.set(3*i+j,piece.a)
      if(i===pieces.length-1) kv.set(3*i+3+j,piece.b)
    }
  }
  if(!out.isValid) throw Error('El nucli ha rebutjat la corba desplaçada.')
  return out
}

export function openProfileOffset(curve,r,plane,distance,tol) {
  return owned(keep=>{
    const parts=Array.from({length:curve.segmentCount},(_,i)=>keep(curve.segmentCurve(i)))
    const out=keep(new r.PolyCurve())
    for(const [i,c] of parts.entries()) {
      const [a,b]=c.domain,dir=tangent(c,a)
      if(i && V.dist(tangent(parts[i-1],parts[i-1].domain[1]),dir)>1e-6)
        throw Error('La junta oberta necessita resoldre una cantonada sense tangència.')
      if(Math.abs(V.dot(dir,plane.n))>1e-7) throw Error('La corba no és paral·lela al pla del desplaçament.')
      let part
      if(c.isLinear(tol*.001)){
        const v=V.mul(unit(V.cross(dir,plane.n)),distance)
        part=keep(new r.LineCurve(V.add(c.pointAtStart,v),V.add(c.pointAtEnd,v)))
      } else if(c.isArc(tol*.001)){
        const arc=keep(c.tryGetArc(tol*.001)), dot=V.dot(arc.plane.zAxis,plane.n)
        if(Math.abs(dot)<1-1e-8) throw Error('El pla del desplaçament no és paral·lel a l’arc.')
        const radius=arc.radius+Math.sign(dot)*distance
        if(radius < -tol*1e-7) throw Error('El desplaçament consumeix un arc i necessita retallar les branques.')
        if(radius <= tol*1e-7) continue
        arc.radius=radius;part=keep(r.ArcCurve.createFromArc(arc))
      } else part=offsetSpline(c,r,plane,distance,tol,keep)
      if(out.segmentCount && V.dist(out.pointAtEnd,part.pointAtStart)>tol)
        throw Error('Hi ha una discontinuïtat entre els trams desplaçats.')
      if(!out.appendSegment(part)) throw Error('No es poden unir els trams de la corba paral·lela.')
    }
    if(!out.isValid || out.hasGap) throw Error('El desplaçament no ha produït una policorba vàlida.')
    return {kind:'shape',op:'Native',args:[out.encode()],typeName:'Rhino.Geometry.PolyCurve'}
  })
}
