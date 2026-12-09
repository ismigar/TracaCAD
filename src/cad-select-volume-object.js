import { Triangle, Vector3 } from 'three'
import { V } from './math.js'
import { modelTree, closestTriangle, rayHits, queryBox } from './cad-spatial-query.js'
import { triangleIntersection } from './cad-intersections.js'

const directions = [[1,.372,.159],[.197,1,.467],[.613,.237,1]].map(d => V.unit(d))

export function selectionVolume(model, id) {
  model.withObject(id, (g, _, own) => {
    const r = model.r
    if (g instanceof r.Extrusion) g = own(g.toBrep(true))
    const closed = g instanceof r.Mesh ? g.isClosed :
      (g instanceof r.Brep || g instanceof r.Surface) && g.isSolid
    if (!closed) throw Error('Selecciona una malla, superfície o polisuperfície tancada.')
  })
  const tree = modelTree(model,id), tol = model.settings.modelAbsoluteTolerance
  if (!tree.root) throw Error('El volum seleccionat no té cares triangulades.')
  function inside(p) {
    if (p.some((x,i) => x < tree.root.min[i]-tol || x > tree.root.max[i]+tol)) return false
    if (closestTriangle(tree,p).d <= tol) return true
    let votes = 0
    for (const dir of directions) {
      let depth = -Infinity, count = 0
      for (const {k} of rayHits(tree,p,dir)) {
        if (k-depth > tol*.01) count++
        depth = k
      }
      if (count%2) votes++
    }
    return votes >= 2
  }
  return function matches(samples, candidate, mode) {
    let hasInside = false, hasOutside = false
    function observe(p) {
      if (inside(p)) hasInside = true
      else hasOutside = true
    }
    const {pts,segments,tris} = samples
    if (!pts.length) return false
    for (const p of pts) {
      observe(p)
      if (hasInside && hasOutside) break
    }
    for (const [a,b] of segments) {
      if (hasInside && hasOutside) break
      const delta = V.sub(pts[b],pts[a]), length = Math.hypot(...delta)
      if (length <= tol) continue
      const dir = V.mul(delta,1/length), hits = rayHits(tree,pts[a],dir,0,length)
      if (hits.length) hasInside = true
      let start = 0
      for (const end of [...hits.map(h=>h.k),length]) {
        if (end-start > tol) observe(V.add(pts[a],V.mul(dir,(end+start)/2)))
        start = end
      }
    }
    // A large face can cut the volume while all three edges miss it.
    if (tris.length && !(hasInside && hasOutside)) {
      for (const f of modelTree(model,candidate).triangles) {
        queryBox(tree,f.min,f.max,g=>{
          if (!hasInside) {
            f.three ??= new Triangle(...f.p.map(p => new Vector3(...p)))
            const nearest = new Vector3()
            hasInside = g.p.some(p => {
              const v = new Vector3(...p)
              return f.three.closestPointToPoint(v,nearest).distanceToSquared(v) <= tol*tol
            })
          }
          for (const [a,b] of triangleIntersection(f,g,tol)) {
            hasInside = true
            // Probe either side of the cut, within the candidate triangle.
            const mid = V.mul(V.add(a,b),.5)
            for (const corner of f.p) {
              const delta = V.sub(corner,mid), distance = Math.hypot(...delta)
              if (distance > tol) observe(V.add(mid,V.mul(delta,Math.min(.5,4*tol/distance))))
            }
          }
        })
        if (hasInside && hasOutside) break
      }
    }
    if (mode==='window') return !hasOutside
    if (mode==='crossing') return hasInside
    if (mode==='invertwindow') return !hasInside
    return hasOutside
  }
}
