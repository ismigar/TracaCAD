import { offsetSpline } from './gold-profile-offset.js'
import { V } from './math.js'
import { owned } from './model.js'

// Sharp planar offsets between linear and circular supports, including the
// constituent edges of a PolylineCurve stored as one PolyCurve segment.
export function openLineArcMiter(curve, r, plane, distance, tolerance) {
  if (!(curve instanceof r.PolyCurve)) return null
  const n = plane.n
  const cross = (a, b) => V.dot(V.cross(a, b), n)
  const along = (p, v, length) => V.add(p, V.mul(v, length))
  return owned(keep => {
    const parts = []
    function addLine(a, b) {
      const length = V.dist(a, b)
      if (length < 1e-12) return false
      const dir = V.mul(V.sub(b, a), 1 / length)
      if (Math.abs(V.dot(dir, n)) > 1e-8) return false
      const off = V.mul(V.cross(dir, n), distance)
      parts.push({a:V.add(a, off), b:V.add(b, off), dir})
      return true
    }
    function collect(c) {
      if (c instanceof r.PolyCurve) {
        for (let i = 0; i < c.segmentCount; i++) if (!collect(keep(c.segmentCurve(i)))) return false
        return true
      }
      if (c.isLinear(1e-9)) return addLine(c.pointAtStart, c.pointAtEnd)
      if (c.isPolyline()) {
        const pts = keep(c.tryGetPolyline())
        for (let i = 1; i < pts.count; i++) if (!addLine(pts.get(i - 1), pts.get(i))) return false
        return true
      }
      if (!c.isArc(1e-9)) {
        if (!(c instanceof r.NurbsCurve)) return false
        const spline=offsetSpline(c,r,plane,distance,tolerance,keep)
        parts.push({a:spline.pointAtStart,b:spline.pointAtEnd,spline,head:c.tangentAtStart,tail:c.tangentAtEnd})
        return true
      }
      const arc = keep(c.tryGetArc(1e-9)), normal = arc.plane.zAxis
      const sign = Math.sign(V.dot(normal, n)), radius = arc.radius + sign * distance
      if (Math.abs(V.dot(normal, n)) < 1 - 1e-8 || radius < tolerance) return false
      const center = arc.center, offset = p => along(center, V.unit(V.sub(p, center)), radius)
      parts.push({a:offset(c.pointAtStart), b:offset(c.pointAtEnd), center, radius, sign})
      return true
    }
    if (!collect(curve) || parts.length < 2) return null
    function intersect(a, b) {
      if (V.dist(a.b, b.a) < 1e-10) return a.b
      if (a.spline || b.spline) {
        const u=a.dir || a.tail, v=b.dir || b.head
        if(!u || !v)return null
        const det=cross(u,v)
        if(Math.abs(det)<1e-12)return null
        const joint=along(a.b,u,cross(V.sub(b.a,a.b),v)/det)
        if(a.spline && V.dot(V.sub(joint,a.b),u)<0 || b.spline && V.dot(V.sub(b.a,joint),v)<0)return null
        return joint
      }
      if (a.dir && b.dir) {
        const det = cross(a.dir, b.dir)
        return Math.abs(det) < 1e-12 ? null : along(a.a, a.dir, cross(V.sub(b.a, a.a), b.dir) / det)
      }
      // The two intersections of a line and a circle are distinguished by
      // the nearest original junction. Disjoint supports need a different join.
      if (!a.dir && !b.dir) return null
      const line = a.dir ? a : b, arc = a.dir ? b : a
      const mid = along(line.a, line.dir, V.dot(V.sub(arc.center,line.a), line.dir))
      const square = arc.radius ** 2 - V.dist(mid, arc.center) ** 2
      if (square < -1e-10 * Math.max(1, arc.radius ** 2)) return null
      const h = Math.sqrt(Math.max(0, square))
      const choices = [along(mid,line.dir,h), along(mid,line.dir,-h)]
      const cost = x => V.dist(x,a.b) + V.dist(x,b.a)
      return cost(choices[0]) <= cost(choices[1]) ? choices[0] : choices[1]
    }
    for (let i = 1; i < parts.length + Number(curve.isClosed); i++) {
      const a = parts[i-1], b = parts[i % parts.length], joint = intersect(a,b)
      if (!joint) return null
      a.b = joint; b.a = joint
    }
    const result = keep(new r.PolyCurve())
    for (const part of parts) {
      if (V.dist(part.a,part.b) < 1e-11) return null
      if (part.spline) {
        const start=part.spline.pointAtStart,end=part.spline.pointAtEnd
        if(V.dist(start,part.a)>1e-10 && !result.appendSegment(keep(new r.LineCurve(part.a,start))))return null
        if(!result.appendSegment(part.spline))return null
        if(V.dist(end,part.b)>1e-10 && !result.appendSegment(keep(new r.LineCurve(end,part.b))))return null
      } else if (part.dir) {
        if (V.dot(V.sub(part.b,part.a),part.dir) <= 0) return null
        if (!result.appendSegment(keep(new r.LineCurve(part.a,part.b)))) return null
      } else {
        const x=V.unit(V.sub(part.a,part.center)), y=V.mul(V.cross(n,x),part.sign), last=V.sub(part.b,part.center)
        let angle=Math.atan2(V.dot(last,y),V.dot(last,x))
        if (angle<0) angle+=2*Math.PI
        const mid=along(along(part.center,x,part.radius*Math.cos(angle/2)),y,part.radius*Math.sin(angle/2))
        if (!result.appendArc(keep(r.Arc.createFromPoints(part.a,mid,part.b)))) return null
      }
    }
    if(curve.isClosed && parts[0].dir && parts.at(-1).spline && V.dist(parts.at(-1).spline.pointAtEnd,parts[0].a)>1e-10) {
      const first=result.segmentDomain(0)
      if(!result.changeClosedCurveSeam(first[1]))return null
    }
    return result.isValid && !result.hasGap && result.isClosed===curve.isClosed ? {kind:'shape', op:'Native', args:[result.encode()], typeName:'Rhino.Geometry.PolyCurve'} : null
  })
}
