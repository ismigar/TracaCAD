import {Plane, Vector3} from 'three'
import {appliesClipping, clippingState} from './cad-clipping.js'

const empty = Object.freeze([])
export function planesForClip(clip) {
  const normal = new Vector3(...clip.normal)
  if (clip.keepOpposite) normal.negate()
  const plane = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(...clip.origin))
  const planes = [plane]
  if (clip.depth > 0) {
    const back = plane.clone().negate()
    back.constant += clip.depth
    planes.push(back)
  }
  return planes
}
export function viewportSections(model, view, nativeViewportIds, clipIds) {
  return (model ? clippingState(model, view, nativeViewportIds, clipIds) : []).map(clip => ({
    id: clip.id, origin: clip.origin, x: clip.x, y: clip.y,
    targets: clip.targets, participation: clip.participation, planes: planesForClip(clip),
  }))
}
export function objectPlanes(sections, id, kind, layerId) {
  if (!sections?.length || kind === 'ClipPlane') return empty
  return sections.flatMap(s => appliesClipping(s, id, layerId) ? s.planes : [])
}
const distance = ({normal:n,constant}, p) => n.x*p[0] + n.y*p[1] + n.z*p[2] + constant
export function kept(planes, point) {
  return !planes.length || planes.every(p => distance(p,point) >= -1e-9)
}
const between = (a,b,t) => a.map((x,i) => x+(b[i]-x)*t)
export function sectionSegment(planes, a, b) {
  let lo = 0, hi = 1
  for (const plane of planes) {
    const x = distance(plane,a), y = distance(plane,b)
    if (x < 0 && y < 0) return null
    if (x < 0) lo = Math.max(lo,x/(x-y))
    if (y < 0) hi = Math.min(hi,x/(x-y))
    if (lo > hi) return null
  }
  return [lo ? between(a,b,lo) : a, hi === 1 ? b : between(a,b,hi)]
}

export function sectionEdges(meshes, planes, bounds, tolerance, targets = planes) {
  const result = []
  for (const plane of targets) {
    if (!plane.intersectsBox(bounds)) continue
    const crossing = new Map(), adjacent = new Map()
    const otherPlanes = planes.filter(other => other !== plane)
    const key = p => p.map(value => Math.round(value / tolerance)).join(',')
    const edgeKey = (a,b) => [key(a),key(b)].sort().join(';')
    for (const { position, index } of meshes) {
      for (let i = 0; i + 2 < index.length; i += 3) {
        const points = [index[i],index[i+1],index[i+2]].map(n =>
          [position[n*3],position[n*3+1],position[n*3+2]])
        const signed = points.map(p => distance(plane,p))
        const side = signed.map(d => Math.abs(d) <= tolerance ? 0 : Math.sign(d))
        const positive = side.includes(1), negative = side.includes(-1)
        const on = points.filter((_p,j) => side[j] === 0)
        if (positive && negative) {
          for (let j = 0; j < 3; j++) {
            const k = (j+1)%3
            if (side[j]*side[k]<0) on.push(between(points[j],points[k],signed[j]/(signed[j]-signed[k])))
          }
          if (on.length === 2) crossing.set(edgeKey(...on), on)
        } else if (on.length === 2) {
          // A cut along a shared tessellation edge needs a face on each side.
          const id = edgeKey(...on)
          const bit = positive ? 1 : 2
          const sides = bit | (adjacent.get(id) || 0)
          if (sides === 3) crossing.set(id, on)
          adjacent.set(id,sides)
        }
      }
    }
    for (const [a,b] of crossing.values()) {
      const segment = sectionSegment(otherPlanes, a, b)
      if (segment && key(segment[0]) !== key(segment[1])) result.push(segment)
    }
  }
  return result
}
export function sectionBoundaryStyle(report, copies, layerColors, object, cutter) {
  if (!report) return null
  const attributes = item => report.objects[item.id] || report.objects[copies.get(item.id)]
  const ownStyle = (item, attrs) => {
    const own = attrs?.source === 1
    const style = own ? attrs.style : report.layers[item.layerId]
    if (!style) return null
    const sourceColor=own ? item.color : layerColors.get(item.layerId) || item.color
    return { ...style, color: style.color || sourceColor,
      ...(style.pattern !== undefined && {hatchColor: style.hatchColor || sourceColor}) }
  }
  const source = attributes(object)
  if (source?.source === 3 && cutter) return ownStyle(cutter, attributes(cutter))
  return ownStyle(object, source)
}
export function sectionPathRuns(planes, path) {
  if (!planes.length) return [path]
  const runs = []
  let run
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    const segment = sectionSegment(planes, a, b)
    if (!segment) {
      run = undefined
      continue
    }
    if (run && segment[0] === a) run.push(segment[1])
    else runs.push(run = segment)
    if (segment[1] !== b) run = undefined
  }
  return runs
}
export function sectionPolygon(planes, polygon) {
  for (const plane of planes) {
    if (!polygon.length) break
    const next = []
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[(i+polygon.length-1)%polygon.length], b=polygon[i]
      const x = distance(plane,a), y=distance(plane,b)
      if ((x<0)!==(y<0)) next.push(between(a,b,x/(x-y)))
      if (y>=0) next.push(b)
    }
    polygon = next
  }
  return polygon
}
export function visibleRayHit(hits, views, viewport) {
  return hits.find(hit => {
    const id = hit.object.parent?.userData.id
    return !views.planesFor || kept(views.planesFor(viewport,id),hit.point.toArray())
  })
}
