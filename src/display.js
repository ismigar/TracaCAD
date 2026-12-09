import {toNewKernel,toEditorKernel} from './cad-kernel-bridge.js'
import {goldEdgeDisplay} from './gold-detail-edges.js'
import {displayBlockText20,fieldsOfBlockText20} from './cad-block-fields20.js'
import { dimensionDisplay } from './cad-dimensions.js'
import {gdtGeometry} from './cad-gdt.js'
import { ShapeUtils, Vector2, Matrix3, Matrix4, Vector3 } from 'three'
import { V } from './math.js'
import { documentHatches, standardHatches } from './hatch-patterns.js'
import { modelHatchScale } from './hatch-scale.js'
import { hatchStrokes } from './hatch-display.js'
import { owned } from './model.js'
import { getGoldSolidKernel } from './gold-solid-kernel.js'
import { trimmedFaceMeshes } from './gold-tessellation.js'

const empty = () => ({ paths: [], points: [], meshes: [], partial: false })
const sequence = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export function sampleCurve(c) {
  return owned((t) => {
    const poly = t(c.tryGetPolyline?.())
    if (poly) return sequence(poly.count, (i) => poly.get(i))
    const [lo, hi] = c.domain
    const n = Math.min(512, Math.max(64, (c.spanCount || 1) * 6))
    return sequence(n + 1, (i) => c.pointAt(lo + ((hi - lo) * i) / n))
  })
}
function meshBuffers(mesh, pickFaces = false) {
  const b = mesh.toThreejsBuffers(false)
  const data = { position: new Float32Array(b.position), index: new Uint32Array(b.index) }
  if (b.normal?.length === data.position.length) data.normal = new Float32Array(b.normal)
  const uv = b.uv
  if (uv?.length && uv.length * 3 === data.position.length * 2) data.uv = new Float32Array(uv)
  else owned(keep => {
    const coords = keep(mesh.textureCoordinates())
    if (coords.count && coords.count * 3 === data.position.length)
      data.uv = new Float32Array(sequence(coords.count,i=>coords.get(i)).flat())
  })
  if (pickFaces) owned(keep => {
    const faces=keep(mesh.faces()), mapping=new Uint32Array(data.index.length/3)
    let triangle=0
    for(let i=0;i<faces.count;i++){
      const corners=faces.get(i), count=corners[2]===corners[3]?1:2
      for(let j=0;j<count;j++,triangle++){
        const first=triangle*3
        if(first+2>=data.index.length || ![data.index[first],data.index[first+1],data.index[first+2]].every(v=>corners.includes(v)))return
        mapping[triangle]=i
      }
    }
    if(triangle===mapping.length)data.triangleFaces=mapping
  })
  if (b.color?.length && b.color.length === b.position.length) {
    data.color = new Float32Array(b.color)
    owned((keep) => {
      const colors = keep(mesh.vertexColors())
      const alpha = Float32Array.from({ length: colors.count }, (_, i) => colors.get(i).a / 255)
      if (alpha.some((a) => a < 1)) data.alpha = alpha
    })
  }
  return data
}
function parametric(surface, rev, withIsos = false) {
  const du = surface.domain(0),
    dv = surface.domain(1)
  const samples=(axis,domain)=>{
    if(surface.degree(axis)===1) {
      const span=surface.getSpanVector(axis)
      if(span?.length>=2) return Array.from(span,x=>(x-domain[0])/(domain[1]-domain[0]))
    }
    return sequence(65,i=>i/64)
  }
  const us=samples(0,du),vs=samples(1,dv)
  if(us.length*vs.length>2e6) throw Error('La superfície supera els dos milions de punts de visualització.')
  const nu = us.length-1,
    nv = vs.length-1,
    position = [],
    index = [],
    paths = []
  const point = (u, v) => surface.pointAt(du[0] + (du[1] - du[0]) * u, dv[0] + (dv[1] - dv[0]) * v)
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) position.push(...point(us[i],vs[j]))
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        b = a + 1,
        d = a + nu + 1,
        c = d + 1
      if (rev) index.push(a, c, b, a, d, c)
      else index.push(a, b, c, a, c, d)
    }
  if (withIsos)
    for (const fixed of [0, 0.25, 0.5, 0.75, 1]) {
      paths.push(
        sequence(nu + 1, (i) => point(us[i],fixed)),
        sequence(nv + 1, (j) => point(fixed,vs[j])),
      )
    }
  return { mesh: { position, index, uv: sequence((nu+1)*(nv+1),k=>[us[k%(nu+1)],vs[Math.floor(k/(nu+1))]]).flat() }, paths }
}
function planarFace(r, face, edges) {
  const outer = [],
    holes = []
  const frame = owned((t) => {
    const loops = t(face.loops)
    let normal
    for (let i = 0; i < loops.count; i++) {
      const loop = t(loops.get(i)),
        trims = t(loop.trims),
        ring = []
      for (let j = 0; j < trims.count; j++) {
        const trim = t(trims.get(j))
        if (trim.edgeIndex < 0) continue
        const edge = t(edges.get(trim.edgeIndex)),
          pts = sampleCurve(edge)
        if (trim.isReversed) pts.reverse()
        for (const p of pts) if (!ring.length || V.dist(ring.at(-1), p) > 1e-9) ring.push(p)
      }
      if (ring.length > 1 && V.dist(ring[0], ring.at(-1)) < 1e-7) ring.pop()
      if (ring.length < 3) continue
      if (loop.loopType.value === r.BrepLoopType.Outer.value) outer.push(ring)
      if (loop.loopType.value === r.BrepLoopType.Inner.value) holes.push(ring)
    }
    const u = face.domain(0),
      v = face.domain(1)
    normal = face.normalAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2)
    return face.orientationIsReversed ? V.mul(normal, -1) : normal
  })
  if (outer.length !== 1) return null
  const x = V.unit(V.cross(Math.abs(frame[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1], frame)),
    y = V.cross(frame, x)
  const project = (ring) => ring.map((p) => new Vector2(V.dot(p, x), V.dot(p, y)))
  const polys = [...outer, ...holes],
    pts = polys.flat(),
    indices = []
  for (const [i, j, k] of ShapeUtils.triangulateShape(project(outer[0]), holes.map(project))) {
    const direction = V.dot(V.cross(V.sub(pts[j], pts[i]), V.sub(pts[k], pts[i])), frame)
    indices.push(i, direction < 0 ? k : j, direction < 0 ? j : k)
  }
  const coords=project(pts)
  const limits=coords.reduce(([l,b,r,t],p)=>[Math.min(l,p.x),Math.min(b,p.y),Math.max(r,p.x),Math.max(t,p.y)],[Infinity,Infinity,-Infinity,-Infinity])
  const uv=coords.flatMap(p=>[(p.x-limits[0])/(limits[2]-limits[0]||1),(p.y-limits[1])/(limits[3]-limits[1]||1)])
  return indices.length ? { position: pts.flat(), index: indices, uv } : null
}
function brepData(model, b) {
  const r = model.r
  const out = empty()
  owned((t) => {
    const faces = t(b.faces()),
      edges = t(b.edges())
    for (let i = 0; i < edges.count; i++) owned((own) => out.paths.push(sampleCurve(own(edges.get(i)))))
    for (let i = 0; i < faces.count; i++)
      owned((own) => {
        const f = own(faces.get(i)),
          mesh = own(f.getMesh(r.MeshType.Render))
        if (mesh) {
          out.meshes.push({...meshBuffers(mesh),faceIndex:i,planar:f.isPlanar(1e-8)})
          return
        }
        if (f.isPlanar(1e-8)) {
          const cap = planarFace(r, f, edges)
          if (cap) out.meshes.push({...cap,faceIndex:i,planar:true})
          else out.partial = true
          return
        }
        const one = own(f.duplicateFace(false))
        if (!one?.isSurface) {
          if (one && model.subdKernel && getGoldSolidKernel()) {
            try {
              const bounds = own(one.getBoundingBox())
              const deflection = Math.max(model.settings.modelAbsoluteTolerance, V.dist(bounds.min,bounds.max)*0.0005)
              const parts = trimmedFaceMeshes(model, one, deflection)
              if (parts?.length === 1) {
                out.meshes.push({...parts[0],faceIndex:i})
                return
              }
            } catch { /* Keep the native edges when this face cannot be meshed. */ }
          }
          out.partial = true
          return
        }
        const result = parametric(f, f.orientationIsReversed, true)
        out.meshes.push({...result.mesh,faceIndex:i})
        out.paths.push(...result.paths)
      })
  })
  return out
}
function transformData(data, xf) {
  return transformedData(data,new Matrix4().set(
      xf.m00,xf.m01,xf.m02,xf.m03,xf.m10,xf.m11,xf.m12,xf.m13,
      xf.m20,xf.m21,xf.m22,xf.m23,xf.m30,xf.m31,xf.m32,xf.m33,
    ))
}
export function scaleGeometryData(data,scale) {
  return scale===1 ? data : transformedData(data,new Matrix4().makeScale(scale,scale,scale))
}
function transformedData(data,m) {
  const v=new Vector3()
  const trans = (p) => v.fromArray(p).applyMatrix4(m).toArray()
  const normalTransform = new Matrix3().getNormalMatrix(m)
  const meshes = data.meshes.map((s) => {
    const position = new Float32Array(s.position.length)
    for (let i = 0; i < position.length; i += 3)
      v.fromArray(s.position, i).applyMatrix4(m).toArray(position, i)
    if (!s.normal) return { ...s, position }
    const normal = new Float32Array(s.normal.length)
    for (let i = 0; i < normal.length; i += 3)
      v.fromArray(s.normal, i).applyNormalMatrix(normalTransform).toArray(normal, i)
    return { ...s, position, normal }
  })
  return {
    points: data.points.map(trans),
    paths: data.paths.map((path) => path.map(trans)),
    pickFrame: data.pickFrame?.map(trans),
    labels: (data.labels || []).map(label=>{
      const p=trans(label.p)
      return label.gdt?{...label,p,x:V.sub(trans(V.add(label.p,label.x)),p),y:V.sub(trans(V.add(label.p,label.y)),p)}:{...label,p}
    }),
    meshes,
    partial: data.partial,
  }
}
function boxPaths(g) {
  return owned((t) => {
    const b = t(g.getBoundingBox(true))
    if (!b?.isValid) return []
    const [a, c] = [b.min, b.max],
      p = sequence(8, (i) => a.map((v, j) => (i & (1 << j) ? c[j] : v))),
      lines = []
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 3; j++) if (!(i & (1 << j))) lines.push([p[i], p[i | (1 << j)]])
    return lines
  })
}
export function geometryData(model, g, visited = new Set(), options = {}, attributes = null) {
  const r = model.r,
    kind = model.types.get(g.objectType.value),
    out = empty()
  switch (kind) {
    case 'Light':
      out.points = [g.location]
      if (g.isDirectionalLight || g.isSpotLight) out.paths = [[g.location,V.add(g.location,g.direction)]]
      break
    case 'Point':
      out.points = [g.location]
      break
    case 'PointSet':
      out.points = g.getPoints()
      break
    case 'Annotation': {
      const dimension = gdtGeometry(model,g) || dimensionDisplay(model,g)
      if (dimension) return dimension
      out.paths=boxPaths(g);out.partial=true;break
    }
    case 'Hatch':
      if(model.subdKernel)return owned(t=>{
        const hatch=toNewKernel(model,g,t),face=t(hatch.toBrep())
        if(!face){out.partial=true;return out}
        const loops=t(face.loops),outer=[],holes=[],plane=g.plane
        for(let i=0;i<loops.count;i++){
          const loop=t(loops.get(i)),curve=t(loop.to3dCurve());if(!curve){out.partial=true;continue}
          const ring=[],spans=curve.spanCount,per=curve.degree===1?1:12
          for(let k=0;k<spans;k++){const range=curve.spanDomain(k);for(let j=0;j<per;j++){const d=range.T0+(range.T1-range.T0)*j/per,q=curve.pointAt(d);ring.push([q.X,q.Y,q.Z])}}
          if(ring.length<3){out.partial=true;continue}
          out.paths.push([...ring,ring[0]])
          if(loop.loopType.value===model.subdKernel.BrepLoopType.Outer.value)outer.push(ring);else holes.push(ring)
        }
        const table=g.patternIndex<0?null:documentHatches(model).patterns
        const pattern=table?(table.get(g.patternIndex) || (!table.size && g.patternIndex===0?standardHatches[0]:null)):standardHatches[-g.patternIndex-1]
        const project=p=>new Vector2(V.dot(V.sub(p,plane.origin),plane.xAxis),V.dot(V.sub(p,plane.origin),plane.yAxis))
        if(pattern?.fill===1 && pattern.lines?.length){
          const k=model.subdKernel,from=k.UnitSystem.values[pattern.units],to=k.UnitSystem.values[model.settings.modelUnitSystem.value]
          const unit=pattern.units && from && to?k.RhinoMath.unitScale(from,to):1
          const rings=[...outer,...holes].map(r=>r.map(p=>project(p).toArray()))
          const scaling=modelHatchScale(model)
          const worldScale=scaling.enabled && !pattern.model ? scaling.scale : 1
          const drawn=hatchStrokes(rings,pattern.lines,project(g.basePoint).toArray(),g.patternRotation,g.patternScale*unit*worldScale)
          const world=([x,y])=>V.add(plane.origin,V.add(V.mul(plane.xAxis,x),V.mul(plane.yAxis,y)))
          for(const segment of drawn.segments)out.paths.push(segment.map(world))
          for(const dot of drawn.dots)out.points.push(world(dot))
          out.partial ||= drawn.partial
        }else if((pattern?.fill===0 || g.patternIndex===-1) && outer.length===1){
          const indices=ShapeUtils.triangulateShape(outer[0].map(project),holes.map(r=>r.map(project))).flat()
          if(indices.length)out.meshes.push({position:[...outer[0],...holes.flat()].flat(),index:indices,planar:true});else out.partial=true
        }else out.partial=true
        return out
      })
      out.paths=boxPaths(g);out.partial=true;break
    case 'TextDot':
      out.points = [g.point]
      out.labels = [{ text: g.text, p: g.point }]
      break
    case 'Curve': {
      const curve = sampleCurve(g)
      out.paths = [curve]
      const arrow = Number(attributes?.getUserString('tracacad.bounce-arrow'))
      if (arrow>0 && attributes.objectDecoration?.value===r.ObjectDecoration.EndArrowhead.value && curve.length>=2) {
        const tip=curve.at(-1), direction=V.unit(V.sub(tip,curve.at(-2)))
        const center=V.sub(tip,V.mul(direction,arrow*0.25))
        const x=V.unit(V.cross(direction,Math.abs(direction[2])<0.8 ? [0,0,1] : [1,0,0]))
        const y=V.cross(direction,x)
        for (const axis of [x,y]) {
          const arm=V.mul(axis,arrow*0.075)
          out.paths.push([V.sub(center,arm),tip,V.add(center,arm)])
        }
      }
      break
    }
    case 'Mesh':
      out.meshes = [meshBuffers(g, true)]
      break
    case 'SubD':
      return owned((keep) => {
        if (g.faceCount > 200000) {
          out.paths = boxPaths(g)
          out.partial = true
          return out
        }
        const level = options.subdBox ? 0 : g.faceCount <= 5000 ? 2 : g.faceCount <= 40000 ? 1 : 0
        const shape = level ? keep(g.duplicate()) : g
        const refined = !level || shape.subdivide(level)
        const mesh = refined && keep(r.Mesh.createFromSubDControlNet(shape, false))
        if (mesh?.isValid) out.meshes = [meshBuffers(mesh, !level)]
        else {
          out.paths = boxPaths(g)
          out.partial = true
        }
        return out
      })
    case 'Brep':
      return brepData(model, g)
    case 'Extrusion':
      return owned((t) => brepData(model, t(g.toBrep(true))))
    case 'Surface': {
      const d = parametric(g, false, true)
      out.paths = d.paths
      out.meshes = [d.mesh]
      break
    }
    case 'InstanceReference':
      return owned((t) => {
        const key = g.parentIdefId
        if (visited.has(key)) {
          out.partial = true
          return out
        }
        const defs = t(model.doc.instanceDefinitions()),
          definition = t(defs.findId(key)),
          xf = t(g.xform)
        if (!definition) {
          out.partial = true
          return out
        }
        const linked = model.linkedBlocks20?.get(key)
        const updateType = definition.updateType.value
        const external = updateType === 2 || updateType === 3
        if (external && options.skipLinkedBlocks20) return out
        const source = linked?.source
        if (updateType === 3 && !source) { out.partial = true; return out }
        const childModel = source?.model ?? model
        const childVisited = source ? new Set() : new Set([...visited, key])
        const childOptions = source ? {...options,skipLinkedBlocks20:linked.definition.skipNested} : options
        let transform = xf
        if (source) {
          const units = childModel.subdKernel.UnitSystem
          const from = units.values[childModel.settings.modelUnitSystem.value]
          const to = units.values[model.settings.modelUnitSystem.value]
          if ((from === units.CustomUnits || to === units.CustomUnits) && from !== to) {
            out.partial = true
            return out
          }
          const s = childModel.subdKernel.RhinoMath.unitScale(from,to)
          const base = childModel.settings.modelBasePoint
          if (!Number.isFinite(s) || s <= 0 || !base.every(Number.isFinite)) {
            out.partial = true
            return out
          }
          const local = t(r.Transform.identity())
          local.m00=s; local.m11=s; local.m22=s
          local.m03=-s*base[0]; local.m13=-s*base[1]; local.m23=-s*base[2]
          transform = t(r.Transform.multiply(xf,local))
        } else if (external && !linked?.embedded) out.partial = true
        const fields = new Map((attributes?.getUserStrings() || []).map(([k,v])=>[k.toLowerCase(),v]))
        out.labels=[]
        const members = source ? source.rows.map(x=>x.id) : definition.getObjectIds()
        for (const id of members)
          childModel.withObject(id, (child,childAttrs) => {
            const data = transformData(geometryData(childModel, child, childVisited, childOptions, childAttrs), transform)
            if (child instanceof r.Text && data.labels.length && fieldsOfBlockText20(child.plainTextWithFields).length)
              data.labels[0].text=displayBlockText20(child.plainTextWithFields,fields)
            for (const p of data.points) out.points.push(p)
            for (const path of data.paths) out.paths.push(path)
            for (const mesh of data.meshes) {
              const inherits = childAttrs.materialSource.value===r.ObjectMaterialSource.MaterialFromParent.value
              const {blockMemberId,...shape}=mesh
              const member=childModel===model ? blockMemberId ?? (inherits ? undefined : id) : undefined
              out.meshes.push(member ? {...shape,blockMemberId:member} : shape)
            }
            for (const label of data.labels) out.labels.push(label)
            out.partial ||= data.partial
          })
        return out
      })
    default:
      out.paths = boxPaths(g)
      out.partial = true
  }
  return out
}
export function geometryFor(model, id, options) {
  return model.withObject(id, (g, a,t) => {
    const data = geometryData(model, g, new Set(), options, a)
    const softened=goldEdgeDisplay(model,g,a,t)
    if(softened)data.meshes=[softened]
    if (data.labels) {
      try {
        const tag = JSON.parse(a.getUserString('tracacad.text-tag.v1') || 'null')
        if (
          tag &&
          Array.isArray(tag.x) &&
          Array.isArray(tag.y) &&
          tag.x.length === 3 &&
          tag.y.length === 3 &&
          [...tag.x, ...tag.y, tag.height].every(Number.isFinite)
        )
          Object.assign(data.labels[0], tag)
      } catch {}
    }
    return data
  })
}
