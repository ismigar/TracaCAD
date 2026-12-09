import { ShapeUtils, Vector2, Vector3 } from 'three'
import { stitchedPaths } from './cad-spatial-query.js'
import { hatchStrokes } from './hatch-display.js'
import { V } from './math.js'
import { kept, sectionPolygon, sectionSegment } from './viewport-clipping.js'

function contains(ring, point) {
  let inside = false
  for (let i=0, j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[i], b=ring[j]
    if ((a.y > point.y)!==(b.y > point.y) && point.x < a.x+(b.x-a.x)*(point.y-a.y)/(b.y-a.y))
      inside=!inside
  }
  return inside
}

export function sectionRegions(rings) {
  const tree=rings.map(ring=>({...ring,area:Math.abs(ShapeUtils.area(ring.points))})).sort((a,b)=>a.area-b.area)
  for (let i=tree.length-1;i>=0;i--) {
    const node=tree[i]
    node.parent=tree.find((candidate,j)=>j>i && candidate.area>node.area && contains(candidate.points,node.points[0]))
    node.depth=node.parent ? node.parent.depth+1 : 0
  }
  return tree.filter(ring=>ring.depth%2===0).map(outer=>({
    outer, holes:tree.filter(ring=>ring.parent===outer),
  }))
}

function fillTriangles(rings, world, cuts) {
  const triangles=[]
  for (const {outer,holes:inner} of sectionRegions(rings.map(points=>({points})))) {
    const holes=inner.map(ring=>ring.points)
    const faces=ShapeUtils.triangulateShape(outer.points,holes)
    const points=[...outer.points,...holes.flat()].map(p=>world([p.x,p.y]))
    for (const face of faces) {
      const polygon=sectionPolygon(cuts,face.map(i=>points[i]))
      for (let i=1;i+1<polygon.length;i++) triangles.push(...polygon[0],...polygon[i],...polygon[i+1])
    }
  }
  return triangles
}

export function sectionHatch(edges, section, plane, cuts, style, pattern, scale, tolerance) {
  const origin=plane.projectPoint(new Vector3(...section.origin),new Vector3()).toArray()
  const {x,y}=section
  const world=([u,v])=>V.add(origin,V.add(V.mul(x,u),V.mul(y,v)))
  const rings=stitchedPaths(edges,tolerance)
    .filter(path=>path.length>=4 && path[0]===path.at(-1))
    .map(path=>path.slice(0,-1).map(p=>{
      const local=V.sub(p,origin)
      return new Vector2(V.dot(local,x),V.dot(local,y))
    }))
  const color=pattern?.fill===0 ? style.hatchColor : style.background
  const triangles=color ? fillTriangles(rings,world,cuts) : []
  if (!rings.length || pattern?.fill!==1) return {color,triangles,segments:[],dots:[]}
  const drawn=hatchStrokes(rings.map(ring=>ring.map(p=>[p.x,p.y])),pattern.lines,[0,0],style.hatchRotation,scale)
  const segments=drawn.segments.map(([a,b])=>sectionSegment(cuts,world(a),world(b))).filter(Boolean)
  const dots=drawn.dots.map(world).filter(p=>kept(cuts,p))
  return {color,triangles,segments,dots}
}
