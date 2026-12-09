import { V, planes } from './math.js'
import { nativePlane } from './model.js'
import { toNewKernel } from './cad-kernel-bridge.js'
import { sphereData } from './cad-spherical-booleans.js'
import { cappedCylinder } from './cad-cutting.js'

function sphereSlice(r, {c, r:radius, b}, w, lo, hi, t) {
  const offset = V.dot(V.sub(w.origin,c),w.normal)
  const low = Math.max(-radius,offset+lo), high = Math.min(radius,offset+hi)
  if (low >= high) return []
  if (low === -radius && high === radius) return [b]
  const a = Math.asin(low/radius), z = Math.asin(high/radius)
  const point = angle => V.add(c,V.add(V.mul(w.normal,radius*Math.sin(angle)),V.mul(w.x,radius*Math.cos(angle))))
  const arc = t(r.Arc.createFromPoints(point(a),point((a+z)/2),point(z)))
  const profile = arc?.isValid && t(r.ArcCurve.createFromArc(arc))
  const axis = t(new r.Line(c,V.add(c,w.normal)))
  const revolved = profile && t(r.RevSurface.create(profile,axis,0,2*Math.PI))
  const solid = revolved && t(r.Brep.createFromRevSurface(revolved,low > -radius,high < radius))
  if (!solid?.isValid || !solid.isSolid) throw Error('No s’ha pogut tancar el tall esfèric.')
  return [solid]
}

function capPositions(r, start, travel, x, y, profile, w, lo, hi, t) {
  const signedSpan = V.dot(travel,w.normal), span = Math.abs(signedSpan)
  if (span <= Math.hypot(...travel)*1e-10) return null
  const normal = signedSpan > 0 ? w.normal : V.mul(w.normal,-1)
  const axis = V.unit(travel)
  const [low,high] = signedSpan > 0 ? [lo,hi] : [-hi,-lo]
  const origin = V.dot(V.sub(w.origin,start),normal)
  const local = [V.dot(normal,x),V.dot(normal,y),V.dot(normal,axis)]
  const slope = Math.hypot(local[0],local[1])
  let min = 0, max = 0
  if (slope > 1e-10) {
    const c = local[0]/slope, s = local[1]/slope
    const rotate = t(r.Transform.identity())
    rotate.m00 = c; rotate.m01 = s
    rotate.m10 = -s; rotate.m11 = c
    const test = t(profile.duplicate())
    if (!test.transform(rotate)) return null
    const box = t(test.getBoundingBox())
    min = box.min[0]*slope
    max = box.max[0]*slope
  }
  const lower = origin+low, upper = origin+high
  if (lower >= span+max || upper <= min) return []
  // When either plane cuts through an existing cap, a single miter cannot represent the result.
  const useBottom = lower <= min, useTop = upper >= span+max
  if ((!useBottom && (lower < max || lower > span+min)) ||
      (!useTop && (upper < max || upper > span+min))) return null
  return [useBottom ? 0 : lower/span,useTop ? 1 : upper/span,
    useBottom || slope <= 1e-10 ? null : local,useTop || slope <= 1e-10 ? null : local]
}

function sweptSlice(r, start, travel, x, y, profiles, w, lo, hi, t) {
  const caps = capPositions(r,start,travel,x,y,profiles[0],w,lo,hi,t)
  if (!caps?.length) return caps
  const [a,b,startMiter,endMiter] = caps
  if (a >= b) return []
  const result = t(new r.Extrusion())
  if (!result.setPathAndUp(V.add(start,V.mul(travel,a)),V.add(start,V.mul(travel,b)),y))
    throw Error('No s’ha pogut orientar el tall de l’extrusió.')
  if (startMiter) result.miterPlaneNormalAtStart = startMiter
  if (endMiter) result.miterPlaneNormalAtEnd = endMiter
  for (const [i,profile] of profiles.entries()) {
    if (!(i ? result.addInnerProfile(profile) : result.setOuterProfile(profile,true)))
      throw Error('No s’ha pogut conservar un perfil de l’extrusió.')
  }
  const solid = t(result.toBrep(true))
  if (!solid?.isValid || !solid.isSolid) throw Error('No s’ha pogut tancar el tall de l’extrusió.')
  return [solid]
}

function extrusionSlice(r, source, w, lo, hi, t) {
  const start = source.pathStart, travel = V.sub(source.pathEnd,start)
  const mapping = t(source.getProfileTransformation(0))
  const x = [mapping.m00,mapping.m10,mapping.m20], y = [mapping.m01,mapping.m11,mapping.m21]
  const frame = nativePlane({x,y,n:V.unit(travel)},[mapping.m03,mapping.m13,mapping.m23])
  const flatten = t(r.Transform.planeToPlane(frame,nativePlane(planes.Top)))
  const profiles = Array.from({length:source.profileCount},(_,i)=>t(source.profile3d(i,0)))
  if (!flatten.isValid || profiles.some(profile=>!profile?.transform(flatten)))
    throw Error('No s’ha pogut conservar un perfil de l’extrusió.')
  return sweptSlice(r,start,travel,x,y,profiles,w,lo,hi,t)
}

function cylinderSlice(r, cylinder, w, lo, hi, t) {
  const circle = t(new r.Circle([0,0,0],cylinder.radius))
  const profile = t(r.NurbsCurve.createFromCircle(circle))
  return sweptSlice(r,cylinder.start,V.mul(cylinder.axis,cylinder.height),cylinder.x,cylinder.y,[profile],w,lo,hi,t)
}

// null distinguishes shapes that require a different clipping algorithm from an empty intersection.
export function curvedSolidSlice(m, g, w, lo, hi, t) {
  const r = m.r
  if (g instanceof r.Extrusion && g.isSolid && !g.isMiteredAtStart && !g.isMiteredAtEnd && g.profileCount)
    return extrusionSlice(r,g,w,lo,hi,t)
  if (!(g instanceof r.Brep) || !g.isSolid || !m.subdKernel) return null
  const count = t(g.faces()).count
  if (count === 1) {
    const sphere = sphereData(m,g,t)
    if (sphere) return sphereSlice(r,sphere,w,lo,hi,t)
  } else if (count === 3) {
    const cylinder = cappedCylinder(m,t(toNewKernel(m,g,t).faces),t)
    if (cylinder) return cylinderSlice(r,cylinder,w,lo,hi,t)
  }
  return null
}
