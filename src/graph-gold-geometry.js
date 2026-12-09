import { Triangle, Vector3 } from 'three'
import { pipeShape } from './cad-pipes.js'
import { massProperties } from './cad-mass.js'
import { V, planes } from './math.js'
import { Model, owned, nativePlane } from './model.js'
import { addGraphGeometry } from './graph-geometry.js'
import { principal, spatialOps } from './graph-gh2-spatial.js'
import { curveIntersections, parameterParts, planeCurve, planeTriangle } from './cad-intersections.js'
import { modelTree, stitchedPaths } from './cad-spatial-query.js'
import { regionData, relation } from './graph-spatial.js'
import { interpolated, blend } from './gh2-splines.js'
import { nearestSurface } from './cad-curve-edit.js'
import { withCurve, curveLengthMap, curveBreakpoints, closestCurveLocation } from './graph-curves.js'
import { tangentAxes } from './jewelry-surface-guides.js'
import { meshData, meshNormals } from './gh2-mesh-data.js'
import { sectionTrimmedGem } from './graph-gold-section.js'

const world = { kind: 'plane', origin: [0, 0, 0], ...planes.Top }
const point = (p) => ({ kind: 'point', p }),
  vector = (v) => ({ kind: 'vector', v })
const fail = (s) => {
  throw Error(s)
}
const scalar = (v) => (Number.isFinite(Number(v)) ? Number(v) : fail('Cal un valor numèric finit.'))
const xyz = (v) => {
  const q = Array.isArray(v) ? v : v?.p || v?.v || v?.origin
  return Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)
    ? q
    : fail('Cal un punt o vector amb tres coordenades.')
}
const unit = (v) => (Math.hypot(...v) > 1e-12 ? V.unit(v) : fail('La normal és nul·la.'))
function axes(v = world) {
  if (v?.op === 'Circle') return axes(v.plane)
  if (v?.kind !== 'plane') return { ...world, origin: xyz(v) }
  const x = unit(v.x || v.xAxis),
    n = unit(V.cross(x, v.y || v.yAxis))
  return { kind: 'plane', origin: xyz(v), x, y: V.cross(n, x), n }
}
const encoded = (g) => {
  if (!g?.isValid) fail('La geometria obtinguda no és vàlida.')
  return { kind: 'shape', op: 'Native', args: [g.encode()], typeName: 'Rhino.Geometry.' + g.constructor.name }
}
export function withEntity(g, p, fn) {
  if (g?.op === 'Reference' && p.model)
    return p.model.withObject(g.args[0], (ent) => fn(ent, p.kernel || p.model.r))
  const r = p.kernel || p.model?.r
  if (!r) fail('Cal carregar el nucli de geometria.')
  if (g?.op === 'Native') return owned((t) => fn(t(r.CommonObject.decode(g.args[0])), r))
  const model = new Model(r)
  try {
    return model.withObject(addGraphGeometry(model, g, p.model || model), (ent) => fn(ent, r))
  } finally {
    model.dispose()
  }
}
export function curvePlane(c, p) {
  if (c.isLinear(1e-8))
    return planeFromNormal(c.pointAtStart, vector(V.add(c.tangentAtStart, c.tangentAtEnd)))
  if (c.isCircle(1e-8)) return owned((t) => axes({ kind: 'plane', ...t(c.tryGetCircle(1e-8)).plane }))
  const k = p.model?.subdKernel
  if (!k) fail('La consulta del pla de corba necessita el segon nucli de geometria.')
  return owned((t) => {
    const curve = t(k.CommonObject.decode(c.encode())),
      [ok, pl] = curve.tryGetPlane(1e-8)
    if (!ok) fail('La corba no determina un pla.')
    const v = (obj) => [obj.X, obj.Y, obj.Z]
    return { kind: 'plane', origin: v(pl.Origin), x: v(pl.XAxis), y: v(pl.YAxis), n: v(pl.ZAxis) }
  })
}
function goldBrepGeometry(g, r, p, t) {
  let b
  if (g instanceof r.Brep) b = g
  else if (g instanceof r.Extrusion) b = t(g.toBrep(true))
  else if (g instanceof r.Surface) b = t(r.Brep.createFromSurface(g))
  else if (g instanceof r.Curve && g.isClosed && g.isPlanar(0.001)) {
    const pl = curvePlane(g, p)
    b = t(r.Brep.createTrimmedPlane(nativePlane(pl, pl.origin), g))
  }
  if (!b?.isValid) fail('Cal un B-rep, una superfície o un contorn pla tancat.')
  return b
}
export function withSurface(g, p, fn) {
  if(g?.kind==='plane') {
    const r=p.kernel||p.model.r
    return owned(keep=>{
      const pl=axes(g),s=keep(r.NurbsSurface.create(3,false,2,2,2,2))
      for(const knots of [keep(s.knotsU()),keep(s.knotsV())]) {knots.set(0,-1);knots.set(1,1)}
      const points=keep(s.points())
      for(let i=0;i<2;i++)for(let j=0;j<2;j++){
        const pt=V.add(pl.origin,V.add(V.mul(pl.x,2*i-1),V.mul(pl.y,2*j-1)))
        points.set(i,j,[...pt,1])
      }
      return fn(s,r,keep)
    })
  }
  return withEntity(g, p, (ent, r) =>
    owned((t) => {
      if (ent instanceof r.Brep || ent instanceof r.Curve || ent instanceof r.Extrusion) {
        const b = goldBrepGeometry(ent,r,p,t), fs = t(b.faces())
        if (fs.count !== 1) fail('Cal una única superfície.')
        const f = t(fs.get(0))
        return fn(f, r, t)
      }
      if (!(ent instanceof r.Surface)) fail('Cal una superfície avaluable.')
      return fn(ent, r, t)
    }),
  )
}
export function prepareGoldValue(value, options, p) {
  if (options?.degrees && typeof value === 'number') return (value * Math.PI) / 180
  if (!options?.reparameterize || value?.kind !== 'shape') return value
  return withEntity(value, p, (ent, r) =>
    owned((t) => {
      const clone = t(ent.duplicate())
      if (ent instanceof r.Curve) clone.domain = [0, 1]
      else if (ent instanceof r.Surface) {
        clone.setDomain(0, [0, 1])
        clone.setDomain(1, [0, 1])
      } else if (ent instanceof r.Brep) {
        const f = t(clone.faces())
        if (f.count !== 1) fail('Cal una sola cara per reparametritzar.')
        const s = t(f.get(0))
        s.setDomain(0, [0, 1])
        s.setDomain(1, [0, 1])
      } else fail('Aquest tipus no admet reparametrització.')
      return encoded(clone)
    }),
  )
}
export function transform(g, p, factory) {
  const r = p.kernel || p.model?.r
  if (!r) fail('Cal carregar el nucli de geometria.')
  if (g?.kind === 'goldGroup') {
    const members = g.members.map((m) => transform(m, p, factory))
    return [{ kind: 'goldGroup', members: members.map((a) => a[0]) }, members[0]?.[1]]
  }
  return owned((t) => {
    const xf = t(factory(r))
    const mat = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => xf['m' + i + j]))
    const at = (q, offset) => mat.slice(0, 3).map((row) => V.dot(row.slice(0, 3), q) + (offset ? row[3] : 0))
    const value =
      g?.kind === 'point'
        ? point(at(g.p, true))
        : g?.kind === 'vector'
          ? vector(at(g.v, false))
          : g?.kind === 'plane'
            ? axes({ kind: 'plane', origin: at(g.origin, true), x: at(g.x, false), y: at(g.y, false) })
            : withEntity(g, p, (entity) => {
                const dup = t(entity.duplicate())
                if (!dup.transform(xf)) fail('No es pot transformar aquesta geometria.')
                return encoded(dup)
              })
    return [value, { kind: 'transform', matrix: mat }]
  })
}
function closestMesh(g, position, p) {
  const data = meshData(g, p),
    aim = new Vector3(...xyz(position)),
    test = new Vector3(),
    bary = new Vector3()
  let best = Infinity,
    param
  for (const [face, ids] of data.faces.entries()) {
    const parts =
      ids.length === 3
        ? [ids]
        : [
            [ids[0], ids[1], ids[2]],
            [ids[0], ids[2], ids[3]],
          ]
    for (const corners of parts) {
      const tr = new Triangle(...corners.map((i) => new Vector3(...data.vertices[i])))
      if (tr.getArea() < 1e-16) continue
      tr.closestPointToPoint(aim, test)
      const d = test.distanceToSquared(aim)
      if (d >= best) continue
      tr.getBarycoord(test, bary)
      best = d
      param = { kind: 'goldMeshParameter', face, corners, weights: bary.toArray(), location: test.toArray() }
    }
  }
  if (!param) fail('La malla no té cares avaluables.')
  return [point(param.location), param.face, param]
}
function evaluateMesh(g, v, p) {
  if (v?.kind !== 'goldMeshParameter') fail('Cal el paràmetre d’una cara de malla.')
  const data = meshData(g, p),
    face = data.faces[v.face]
  if (!face || !v.corners.every((i) => face.includes(i))) fail('El paràmetre no pertany a aquesta malla.')
  const mix = (rows) => v.corners.reduce((a, j, i) => V.add(a, V.mul(rows[j], v.weights[i])), [0, 0, 0])
  const pos = mix(data.vertices),
    n = unit(mix(meshNormals(data)))
  const colour =
    data.colours?.length === data.vertices.length
      ? Object.fromEntries(
          ['r', 'g', 'b', 'a'].map((k) => [
            k,
            Math.round(v.corners.reduce((s, j, i) => s + (data.colours[j][k] ?? 255) * v.weights[i], 0)),
          ]),
        )
      : null
  return [point(pos), vector(n), colour ? { kind: 'colour', ...colour } : undefined]
}
function evalCurve(g, t, p) {
  return withCurve(g, p, (c) => [point(c.pointAt(t)), vector(c.tangentAt(t)), vector(c.curvatureAt(t))])
}
function surfacePlane(s) {
  if (!s.isPlanar(1e-8)) fail('La superfície no és plana.')
  const u = s.domain(0),
    v = s.domain(1),
    [ok, frame] = s.frameAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2)
  if (!ok) fail('No es pot calcular el pla de la superfície.')
  return axes({ kind: 'plane', ...frame })
}
function planeFromNormal(v, n) {
  if (Math.hypot(...xyz(n)) < 1e-12) throw Error('El vector normal del pla és nul.')
  return { kind: 'plane', origin: xyz(v), ...tangentAxes(xyz(n)) }
}
function graphMass(g, p, volume) {
  const m = new Model(p.kernel || p.model.r)
  m.subdKernel = p.model?.subdKernel
  try {
    const ids = (g?.kind === 'goldGroup' ? g.members : [g]).map((item) =>
      addGraphGeometry(m, item, p.model || m),
    )
    if (volume && ids.length === 1 && p.componentGuid?.toLowerCase() === '224f7648-5956-4b26-80d9-8d771f3dfd5d') {
      const planarVolume = m.withObject(ids[0], (entity, _, keep) => {
        if (!(entity instanceof m.r.Curve)) return undefined
        if (!entity.isClosed) return null
        const box = keep(entity.getBoundingBox())
        if (box.min[2] !== box.max[2] || !entity.isPlanar(1e-10)) return null
        // The legacy GH Volume conversion first creates a planar Brep. Its
        // horizontal boundary contributes exactly zero to the volume integral.
        goldBrepGeometry(entity, m.r, p, keep)
        massProperties(m, ids, false)
        return [0, point([0, 0, 0])]
      })
      if (planarVolume) {
        p.reportItemWarning?.('El volum d’una B-rep oberta no es pot calcular de manera fiable.')
        return planarVolume
      }
      if (planarVolume === null && p.reportItemError) {
        p.reportItemError('No s’han pogut determinar les propietats de volum de la corba.')
        return []
      }
    }
    if (volume && p.reportItemError && ids.some(id => m.withObject(id, entity => entity instanceof m.r.Curve))) {
      p.reportItemError('Una corba no tanca cap volum.')
      return []
    }
    const { mass, centroid } = massProperties(m, ids, volume)
    return [mass, point(centroid)]
  } finally {
    m.dispose()
  }
}
export function goldGeometryText(v, p) {
  if (v?.kind !== 'shape') return v?.kind === 'point' ? '{' + v.p.join(', ') + '}' : String(v ?? '')
  const ref = v.op === 'Reference',
    prefix = ref ? 'Referenced ' : ''
  return withEntity(v, p, (g, r) =>
    owned((t) => {
      if (g instanceof r.Brep) {
        if (ref) return 'Referenced Brep'
        const faces = t(g.faces())
        if (faces.count === 1) return (g.isSurface ? 'Untrimmed ' : 'Trimmed ') + 'Surface'
        return g.isSolid ? 'Closed Brep' : 'Open Brep'
      }
      if (g instanceof r.Mesh)
        return prefix + 'Mesh (V:' + t(g.vertices()).count + '  F:' + t(g.faces()).count + ')'
      if (g instanceof r.Curve) {
        if (g.isArc(0.001)) return prefix + (g.isClosed ? 'Circular' : 'Arc-like') + ' Curve'
        if (g.isEllipse(0.001)) return prefix + 'Elliptical Curve'
        if (g.isLinear(0.001)) {
          const poly = t(g.tryGetPolyline())
          return prefix + (poly?.count === 2 ? 'Line-like' : 'Linear') + ' Curve'
        }
        if (g.isPolyline()) return prefix + 'Polyline Curve'
        return (
          prefix +
          (g.isPeriodic ? 'Periodic ' : g.isClosed ? 'Closed ' : '') +
          (g.isPlanar(0.001) ? 'Planar ' : '') +
          'Curve'
        )
      }
      if (g instanceof r.Surface) return ref ? 'Referenced Surface' : 'Untrimmed Surface'
      throw Error('La geometria no té conversió textual GH1 implementada.')
    }),
  )
}
export function goldPortValue(type, index, v, p) {
  if (index===0 && ['unitX','unitY','unitZ'].includes(type) && v?.kind==='domain') return v.max-v.min
  if (
    v?.kind === 'shape' &&
    ((type === 'goldMatch' && index < 2) ||
      type === 'goldConcat' ||
      type === 'goldTextSplit' ||
      (type === 'goldTag' && index === 1))
  )
    return goldGeometryText(v, p)
  if (((['goldAlignPlane','goldCircleNormal'].includes(type) && index === 1) ||
       (type === 'goldRotate3D' && index === 3)) && v?.kind === 'shape')
    return withEntity(v,p,(shape,r)=>owned(keep=>{
      if (shape instanceof r.Curve) return shape.isLinear(1e-8)
        ? vector(V.sub(shape.pointAtEnd,shape.pointAtStart)) : vector(curvePlane(shape,p).n)
      const f=shape instanceof r.Surface ? shape : shape instanceof r.Brep && keep(shape.faces()).count===1 ? keep(keep(shape.faces()).get(0)) : null
      if(!f?.isPlanar(1e-8))fail('Cal una corba plana o una cara plana per determinar la normal.')
      const u=f.domain(0),w=f.domain(1),sign=f.orientationIsReversed?-1:1
      return vector(V.mul(f.normalAt((u[0]+u[1])/2,(w[0]+w[1])/2),sign))
    }))
  if((type==='goldRuledSurface' || type==='curveParam' || (['goldTrimRegion','goldTrimRegions'].includes(type)&&index<=1)) && v?.kind==='shape') {
    const k=p.model?.subdKernel
    if(k)return withEntity(v,p,(entity,r)=>owned(keep=>{
      if(!(entity instanceof r.Brep || entity instanceof r.Surface || entity instanceof r.Extrusion))return v
      const original=keep(k.CommonObject.decode(entity.encode()))
      const brep=original instanceof k.Brep?original:keep(k.Brep.tryConvertBrep(original)),faces=brep&&keep(brep.faces)
      if(faces?.count!==1)return v
      const face=keep(faces.get(0)),outer=keep(face.outerLoop),curve=outer&&keep(outer.to3dCurve())
      return curve?.isValid?encoded(curve):v
    }))
  }
  if(type==='goldCircleNormal' && index===2 && v?.kind==='shape')
    return withCurve(v,p,c=>curveLengthMap(c).total)
  if(type==='mirror' && index===1 && v?.kind==='shape') return withCurve(v,p,c=>curvePlane(c,p))
  if (v?.kind === 'unavailable' && p.model) {
    const id = /^referència a l’objecte Rhino ([\w-]{36})$/.exec(v.reason)?.[1]
    if (id)
      return p.model.withObject(id, (geo, r) =>
        geo instanceof p.model.r.Point ? point(geo.location) : { kind: 'shape', op: 'Reference', args: [id] },
      )
  }
  if (
    v?.kind === 'plane' &&
    ((type === 'goldCircleNormal' && index === 1) ||
      (type === 'goldRotate3D' && index === 3) ||
      (type === 'goldRotateVector' && index === 1) ||
      type === 'goldVector' ||
      (type === 'amplitude' && index === 0) ||
      (type === 'goldPlaneNormal' && index === 1))
  )
    return vector(axes(v).n)
  const numeric = type === 'number' || type === 'integer'
  const boolean = type === 'boolean' || (['cullPattern', 'dispatch'].includes(type) && index === 1)
  const asBoolean = (n) => {
    const a = Math.floor(n)
    return (n - a === 0.5 ? (a % 2 === 0 ? a : a + 1) : Math.round(n)) !== 0
  }
  if ((numeric || boolean) && ['point', 'plane', 'vector', 'domain'].includes(v?.kind)) {
    const n = v.kind === 'domain' ? v.max - v.min : Math.hypot(...xyz(v))
    return boolean ? asBoolean(n) : n
  }
  if (
    ['goldUngroup', 'goldGroupParam', 'goldMergeGroup'].includes(type) &&
    ['shape', 'point', 'vector', 'plane', 'textTag'].includes(v?.kind)
  )
    return { kind: 'goldGroup', members: [v] }
  if (v?.kind !== 'shape') return v
  if (type === 'amplitude' && index === 0 && v.op === 'Line') return vector(V.sub(v.args[1], v.args[0]))
  if (index === 0 && ['divideCurve','goldDiscontinuity','goldFilletDistance'].includes(type) &&
      ['Native','Reference'].includes(v.op)) {
    return withEntity(v, p, (geometry, r) => {
      if (!(geometry instanceof r.Brep)) return v
      const k = p.model?.subdKernel
      if (!k) fail('La conversió d’una cara al seu contorn necessita el nucli de topologia.')
      return owned(t => {
        const body = t(k.CommonObject.decode(geometry.encode())), faces = t(body.faces)
        if (faces.count !== 1) fail('La conversió a corba necessita una única cara i un sol bucle exterior.')
        const face = t(faces.get(0)), loops = t(face.loops)
        if (loops.count !== 1) fail('La cara conté més d’un contorn.')
        const curve = t(t(loops.get(0)).to3dCurve())
        if (!curve?.isValid) fail('No s’ha pogut llegir el contorn 3D de la cara.')
        return {kind: 'shape', op: 'Native', args: [curve.encode()], typeName: 'Rhino.Geometry.' + curve.constructor.name}
      })
    })
  }
  const expectsPlane =
    (type === 'circle' && index === 0) ||
    (type === 'offsetCurve' && index === 2) ||
    (type === 'boundingBox' && index === 1) ||
    (['goldPlaneOrigin', 'goldRotatePlane', 'goldFlipPlane'].includes(type) && index === 0) ||
    (type === 'goldOrient' && index > 0) ||
    (type === 'goldScaleNU' && index === 1)
  if (expectsPlane && v.op === 'Circle') return axes(v.plane)
  if (expectsPlane && v.op !== 'Circle') {
    return withEntity(v, p, (g, r) => {
      if (g instanceof r.Curve) return curvePlane(g, p)
      return withSurface(v, p, (s) => surfacePlane(s))
    })
  }
  if (
    ((['amplitude', 'goldVector'].includes(type) && index === 0) || (type === 'goldPlanar' && index === 0)) &&
    v.op !== 'Circle'
  ) {
    const circle = withEntity(v, p, (g, r) =>
      ['amplitude', 'goldVector'].includes(type) && g instanceof r.Curve && g.isLinear(1e-8)
        ? vector(V.sub(g.pointAtEnd, g.pointAtStart))
        : ['amplitude', 'goldVector'].includes(type) && g instanceof r.Curve && g.isPlanar(1e-8)
          ? vector(curvePlane(g, p).n)
          : ['amplitude', 'goldVector'].includes(type) && (g instanceof r.Brep || g instanceof r.Surface)
            ? withSurface(v, p, (s) => vector(surfacePlane(s).n))
            : g instanceof r.Curve && g.isCircle(1e-8)
              ? owned((t) => {
                  const c = t(g.tryGetCircle(1e-8))
                  return {
                    kind: 'shape',
                    op: 'Circle',
                    args: [c.center, c.radius],
                    plane: axes({ kind: 'plane', ...c.plane }),
                  }
                })
              : null,
    )
    if (circle)
      return circle.kind === 'vector'
        ? circle
        : ['amplitude', 'goldVector'].includes(type)
          ? vector(circle.plane.n)
          : circle
  }
  // GH_Convert's secondary conversions measure curves, use a circle's plane and normal,
  // and pass geometric Boolean casts through the rounded integer conversion.
  const number = () =>
    v.op === 'Circle'
      ? 2 * Math.PI * v.args[1]
      : withEntity(v, p, (g, r) => {
          if (g instanceof r.Curve) return curveLengthMap(g).total
          if (g instanceof r.Point) return Math.hypot(...g.location)
          if (
            g instanceof r.Mesh ||
            g instanceof r.Brep ||
            g instanceof r.Surface ||
            g instanceof r.Extrusion
          )
            return graphMass(v, p, false)[0]
          fail('Aquest tipus geomètric no admet la conversió numèrica GH1.')
        })
  if (type === 'number' || type === 'integer') return number()
  if (type === 'boolean' || (['cullPattern', 'dispatch'].includes(type) && index === 1)) {
    return asBoolean(number())
  }
  if (v.op === 'Circle') {
    const pl = axes(v.plane)
    if (
      (type === 'circle' && index === 0) ||
      (type === 'offsetCurve' && index === 2) ||
      (type === 'goldOrient' && index > 0) ||
      (type === 'goldScaleNU' && index === 1) ||
      (['xyPlane', 'yzPlane', 'xzPlane', 'constructPlane'].includes(type) && index === 0)
    )
      return pl
    if ((type === 'amplitude' || type === 'goldVector') && index === 0) return vector(pl.n)
    if ((type === 'scale' && index === 1) || (type === 'pointXYZ' && index === 0)) return point(v.args[0])
  }
  return v
}
function brepParts(g, p, onlyEdges) {
  return withEntity(g, p, (value, r) =>
    owned((t) => {
      const ent=goldBrepGeometry(value,r,p,t)
      const ed = t(ent.edges()),
        edges = Array.from({ length: ed.count }, (_, i) => encoded(t(t(ed.get(i)).toNurbsCurve())))
      if (onlyEdges) {
        if (ent.isSolid && ent.isManifold) return [[], edges, []]
        const k = p.model?.subdKernel
        if (!k) fail('El recompte de trims necessita el segon nucli de geometria.')
        const geo = t(k.CommonObject.decode(ent.encode())),
          es = t(geo.edges),
          groups = [[], [], []]
        for (let i = 0; i < es.count; i++) {
          const val = t(es.get(i)).trimCount
          if (val > 0) groups[val === 1 ? 0 : val === 2 ? 1 : 2].push(edges[i])
        }
        return groups
      }
      const fc = t(ent.faces()),
        vs = t(ent.vertices())
      return [
        Array.from({ length: fc.count }, (_, i) => encoded(t(t(fc.get(i)).duplicateFace(false)))),
        edges,
        Array.from({ length: vs.count }, (_, i) => point(t(vs.get(i)).location)),
      ]
    }),
  )
}
function cutFacets(g, pl, p) {
  const temp = new Model(p.kernel || p.model.r)
  const tol = p.model?.settings.modelAbsoluteTolerance || 0.001
  try {
    const id = addGraphGeometry(temp, g, p.model || temp)
    const trimmedSection = temp.withObject(id, (b, _, t) => {
      if (!(b instanceof temp.r.Brep)) fail('Cal un B-rep per seccionar-lo.')
      const fs = t(b.faces()),
        es = t(b.edges())
      for (let i = 0; i < fs.count; i++)
        if (!t(fs.get(i)).isPlanar(1e-8)) return sectionTrimmedGem(b, p.model?.subdKernel, pl, tol)
      for (let i = 0; i < es.count; i++)
        if (!t(es.get(i)).isLinear(1e-8)) return sectionTrimmedGem(b, p.model?.subdKernel, pl, tol)
    })
    if (trimmedSection) return trimmedSection
    const tree = modelTree(temp, id),
      segs = [],
      isolated = [],
      coplanar = new Map()
    const pointKey = (p) => p.map((v) => Math.round(v / Math.max(tol * 1e-4, 1e-10))).join(',')
    for (const tri of tree.triangles) {
      const hit = planeTriangle(tri, pl.origin, pl.n, tol * 1e-4)
      if (hit.coplanar)
        for (let i = 0; i < 3; i++) {
          const l = [hit.p[i], hit.p[(i + 1) % 3]],
            key = l.map(pointKey).sort().join('|'),
            seen = coplanar.get(key)
          coplanar.set(key, { l, count: (seen?.count || 0) + 1 })
        }
      else if (hit.p.length === 2) segs.push(hit.p)
      else if (hit.p.length === 1) isolated.push(hit.p[0])
    }
    for (const { l, count } of coplanar.values()) if (count === 1) segs.push(l)
    const paths = stitchedPaths(segs, Math.max(1e-7, tol * 0.01)),
      ends = new Set(paths.flatMap((path) => path.map(pointKey)))
    return [
      paths.map((pts) => ({ kind: 'shape', op: 'Polyline', args: [pts] })),
      [...new Map(isolated.map((p) => [pointKey(p), p])).entries()]
        .filter(([key]) => !ends.has(key))
        .map(([, v]) => point(v)),
    ]
  } finally {
    temp.dispose()
  }
}
function trimRegions(g, regions, rawPlane, p) {
  if (!regions.length) return [[], [g]]
  const tol = p.model?.settings.modelAbsoluteTolerance || 0.001
  return withCurve(g, p, (curve, r) =>
    owned((t) => {
      let pl = rawPlane ? axes(rawPlane) : null
      if (!pl) {
        if (curve.isPlanar(tol) && !curve.isLinear(tol)) pl = curvePlane(curve, p)
        else {
          const pts = Array.from({ length: Math.max(9, Math.min(100, curve.spanCount * 4 + 1)) }, (_, i) => i)
          const samples = pts.map((i) =>
            curve.pointAt(curve.domain[0] + (i * (curve.domain[1] - curve.domain[0])) / (pts.length - 1)),
          )
          const fit = principal(samples)
          pl =
            fit.eigen[1] > fit.eigen[0] * 1e-12
              ? { kind: 'plane', origin: fit.center, x: fit.dirs[0], y: fit.dirs[1], n: fit.dirs[2] }
              : { ...world, origin: samples[0] }
        }
      }
      const xf = t(r.Transform.identity())
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) xf['m' + i + j] = (i === j ? 1 : 0) - pl.n[i] * pl.n[j]
        xf['m' + i + 3] = pl.n[i] * V.dot(pl.origin, pl.n)
      }
      const project = (c) => {
        const out = t(c.duplicate())
        if (!out.transform(xf) || !out.isValid) fail('La projecció al pla de retall és degenerada.')
        return out
      }
      const c = project(curve),
        cuts = [],
        areas = []
      for (const rg of regions) {
        withCurve(rg, p, (other) => {
          const rr = project(other)
          cuts.push(...curveIntersections(c, rr, tol).map((hit) => hit.u))
          if (other.isClosed && rr.isClosed) areas.push(regionData(encoded(rr), p, tol))
          else p.reportItemWarning?.('El retall de la corba té una regió oberta.')
        })
      }
      const pieces = parameterParts(curve, cuts.map(u => ({u})), t, tol, r)
      const inside = [], outside = []
      for (const section of pieces.length ? pieces : [curve]) {
        const [lo, hi] = section.domain
        const middle = section.pointAt((lo + hi) / 2)
        const projected = V.sub(middle, V.mul(pl.n, V.dot(V.sub(middle, pl.origin), pl.n)))
        const where = areas.some(area => relation(projected, area, tol)[0] !== 0) ? inside : outside
        where.push(pieces.length ? encoded(section) : g)
      }
      return [inside, outside]
    }),
  )
}
export function registerGoldGeometry(def) {
  const set = (id, label, n, m, fn, extra = {}) =>
    def(id, label, 'Geometria', Array(n).fill('Entrada'), Array(m).fill('Sortida'), [], fn, {
      gold: true,
      ...extra,
    })
  for (const [type, label] of [
    ['goldGeometry', 'Geometria'],
    ['goldBrep', 'B-rep'],
    ['goldSurfaceParam', 'Superfície'],
  ])
    set(type, label, 1, 1, ([v], p) => {
      if (v === null && p.componentGuid) return [null]
      if (!['point', 'shape', 'textTag'].includes(v?.kind)) fail(v?.reason || 'Cal una geometria vàlida.')
      if (type === 'goldBrep' || type === 'goldSurfaceParam')
        return [
          withEntity(v, p, (g, r) =>
            owned((t) => {
              const b = goldBrepGeometry(g, r, p, t)
              if (type === 'goldSurfaceParam' && t(b.faces()).count !== 1)
                fail('El paràmetre de superfície requereix una sola cara.')
              return b === g ? v : encoded(b)
            }),
          ),
        ]
      return [v]
    })
  set('goldBrepPlane', 'Secció de B-rep amb pla', 2, 2, ([g, pl], p) => cutFacets(g, axes(pl), p), {
    listOutputs: [0, 1],
  })
  set(
    'goldCurvePlane',
    'Intersecció de corba i pla',
    2,
    3,
    ([g, pl], p) =>
      withCurve(g, p, (c) => {
        const plane = axes(pl),
          tol = p.model?.settings.modelAbsoluteTolerance || 0.001,
          hits = planeCurve(c, plane.origin, plane.n, tol)
        const fitted = c.isPlanar(tol) && !c.isLinear(tol) ? curvePlane(c, p) : null
        if (
          fitted &&
          Math.abs(V.dot(fitted.n, plane.n)) > 1 - 1e-8 &&
          Math.abs(V.dot(V.sub(fitted.origin, plane.origin), plane.n)) < tol
        )
          fail('La corba se solapa amb el pla.')
        return [
          hits.map((v) => point(v.p)),
          hits.map((v) => v.u),
          hits.map((v) =>
            point([V.dot(V.sub(v.p, plane.origin), plane.x), V.dot(V.sub(v.p, plane.origin), plane.y), 0]),
          ),
        ]
      }),
    { listOutputs: [0, 1, 2] },
  )
  set(
    'goldCurveCurve',
    'Intersecció de dues corbes',
    2,
    3,
    ([a, b], p) =>
      withCurve(a, p, (c) =>
        withCurve(b, p, (d) => {
          const hits = curveIntersections(c, d, p.model?.settings.modelAbsoluteTolerance || 0.001)
          return [hits.map((v) => point(v.p)), hits.map((v) => v.u), hits.map((v) => v.v)]
        }),
      ),
    { listOutputs: [0, 1, 2] },
  )
  set('goldTrimRegion', 'Retalla amb una regió', 3, 2, ([g, reg, pl], p) => trimRegions(g, [reg], pl, p), {
    listOutputs: [0, 1],
  })
  set('goldTrimRegions', 'Retalla amb regions', 3, 2, ([g, regs, pl], p) => trimRegions(g, regs, pl, p), {
    listInputs: [1],
    listOutputs: [0, 1],
  })
  set('goldBlend', 'Enllaça dues corbes', 5, 1, ([a, b, fa, fb, order], p) => blend([a, b, order, fa, fb], p))
  set('goldDot', 'Punt de text', 4, 1, ([text, pt, font, size]) => [
    {
      kind: 'textTag',
      text: String(text),
      plane: { ...world, origin: xyz(pt) },
      height: size || 1,
      font,
      justification: 0,
    },
  ])
  set('goldPipe', 'Tub sobre corba', 3, 1, ([curve, radius, caps], p) =>
    withCurve(curve, p, (c) =>
      owned((t) => {
        if (!c.isLinear(1e-8) || Number(caps)===2) {
          const style=['none','flat','round'][Number(caps)]
          if(!style)fail('La tapa del tub necessita el mode obert, pla o rodó.')
          return [encoded(pipeShape(p.model,c,[radius,radius],c.isClosed?'none':style,'local',t,c.domain))]
        }
        if(![0,1].includes(Number(caps)))fail('La tapa del tub necessita el mode obert, pla o rodó.')
        const r = p.kernel,
          a = c.pointAtStart,
          b = c.pointAtEnd,
          n = unit(V.sub(b, a)),
          pl = planeFromNormal(a, vector(n)),
          circle = t(new r.Circle(a, radius))
        circle.plane = nativePlane(pl, a)
        const path = t(r.ArcCurve.createFromCircle(circle)),
          out = t(r.Extrusion.createWithPlane(path, nativePlane(pl, a), V.dist(a, b), Number(caps) === 1))
        if (p.componentGuid === 'c277f778-6fdf-4890-8f78-347efb23c406') return [encoded(t(out.toBrep(true)))]
        return [encoded(out)]
      }),
    ),
  )
  set(
    'goldInterpolate',
    'Interpola per punts',
    4,
    3,
    ([points, degree, periodic, style], p) => {
      if (points.filter((v) => v != null).length < 2) fail('Calen almenys dos punts per interpolar la corba.')
      if (![1, 3].includes(Number(degree)) || ![0, 1, 2].includes(Number(style)))
        fail('La interpolació de corbes admet graus 1 i 3 amb nusos uniformes, corda o arrel de corda.')
      const [curve] = interpolated([points, Number(degree), Number(style) + (periodic ? 3 : 0)], p)
      return withCurve(curve, p, (c) => [
        curve,
        curveLengthMap(c).total,
        { kind: 'domain', min: c.domain[0], max: c.domain[1] },
      ])
    },
    { listInputs: [0] },
  )
  set(
    'goldFitPlane',
    'Ajusta un pla',
    1,
    2,
    ([points]) => {
      if (points.length < 3) fail('Calen tres punts per ajustar un pla.')
      const { center, dirs, eigen, rel } = principal(points.map(xyz))
      if (eigen[1] < 1e-12 * eigen[0]) fail('Els punts són col·lineals.')
      const [x, y, n] = dirs
      return [{ kind: 'plane', origin: center, x, y, n }, Math.max(...rel.map((q) => Math.abs(V.dot(n, q))))]
    },
    { listInputs: [0] },
  )
  set(
    'goldFitCircle',
    'Ajusta un cercle',
    1,
    3,
    ([pts]) => {
      if (pts.length < 2) fail('Calen almenys dos punts diferents per ajustar un cercle.')
      if (pts.length === 2) {
        const [a, b] = pts.map(xyz), delta = V.sub(b, a), length = Math.hypot(...delta)
        if (!length) fail('Calen almenys dos punts diferents per ajustar un cercle.')
        const origin = V.mul(V.add(a, b), 0.5), tangent = V.mul(delta, 1 / length)
        let x = world.x, y = world.y
        if (Math.abs(tangent[2]) > 1e-16) {
          const cross = V.cross(x, tangent), sine = Math.hypot(...cross), axis = V.mul(cross, 1 / sine)
          y = V.add(V.add(V.mul(y, tangent[0]), V.mul(V.cross(axis, y), sine)),
            V.mul(axis, V.dot(axis, y) * (1 - tangent[0])))
          x = tangent
        }
        const radius = length / 2, plane = { kind: 'plane', origin, x, y, n: V.cross(x, y) }
        return [{ kind: 'shape', op: 'Circle', args: [origin, radius], plane }, radius, 0]
      }
      const [c] = spatialOps.gh2CircleNPoints([pts]),
        [center, rad] = c.args
      const deviation = Math.max(...pts.map((pt) => Math.abs(V.dist(xyz(pt), center) - rad)))
      return [c, rad, deviation < 1e-16 ? 0 : deviation]
    },
    { listInputs: [0] },
  )
  set(
    'goldSortAlong',
    'Ordena al llarg de la corba',
    2,
    2,
    ([pts, curve], p) =>
      withCurve(curve, p, (c) => {
        const ordered = pts
          .map((v, i) => ({ v, i, t: closestCurveLocation(c, xyz(v))[1] }))
          .sort((a, b) => a.t - b.t || a.i - b.i)
        return [ordered.map((v) => v.v), ordered.map((v) => v.i)]
      }),
    { listInputs: [0], listOutputs: [0, 1] },
  )
  set(
    'goldShatter',
    'Talla la corba',
    2,
    1,
    ([g, params], p) =>
      withCurve(g, p, (c) =>
        owned((t) => {
          const [a, b] = c.domain,
            eps = Math.max(1e-12, (b - a) * 1e-12),
            cuts = [
              a,
              ...new Set(params.map(Number).filter((u) => Number.isFinite(u) && u > a + eps && u < b - eps)),
            ].sort((x, y) => x - y)
          cuts.push(b)
          return [cuts.slice(1).map((u, i) => encoded(t(c.trim(cuts[i], u))))]
        }),
      ),
    { listInputs: [1], listOutputs: [0] },
  )
  set(
    'goldDiscontinuity',
    'Discontinuïtats de corba',
    2,
    2,
    ([g, level], p) =>
      withCurve(g, p, (c) =>
        owned((t) => {
          const k = p.model?.subdKernel
          if (!k) fail('Cal el nucli de continuïtat de corbes.')
          const native = t(k.CommonObject.decode(c.encode())),
            code = [
              null,
              k.Continuity.C1_locus_continuous,
              k.Continuity.C2_locus_continuous,
              k.Continuity.Cinfinity_continuous,
            ][level]
          if (!code) fail('Cal un nivell de continuïtat entre 1 i 3.')
          const [a, b] = c.domain,
            us = [],
            eps = Math.max(1e-11, Math.abs(b - a) * 1e-12)
          let u = a
          if (!c.isClosed) us.push(a)
          else {
            const angle = Math.acos(
              Math.min(1, Math.max(-1, V.dot(unit(c.tangentAtStart), unit(c.tangentAtEnd)))),
            )
            if (
              angle > Math.PI / 180 ||
              (level > 1 &&
                Math.abs(Math.hypot(...c.curvatureAt(a)) - Math.hypot(...c.curvatureAt(b))) > 1e-6)
            )
              us.push(a)
          }
          for (let i = 0; i < 10000; i++) {
            const [ok, next] = native.getNextDiscontinuity(code, u, b)
            if (!ok) break
            if (!Number.isFinite(next) || next <= u + eps) break
            if (next < b - eps) us.push(next)
            u = next
            if (i === 9999) fail('Massa discontinuïtats a la corba.')
          }
          if (!c.isClosed) us.push(b)
          return [us.map((t) => point(c.pointAt(t))), us]
        }),
      ),
    { listOutputs: [0, 1] },
  )
  set('goldPlaneSurface', 'Superfície plana', 3, 1, ([raw, xd, yd], p) => {
    const pl = axes(raw),
      iv = (d) => (d?.kind === 'domain' ? [d.min, d.max] : [0, scalar(d)]),
      [x0, x1] = iv(xd),
      [y0, y1] = iv(yd),
      r = p.kernel
    const at = (x, y) => V.add(pl.origin, V.add(V.mul(pl.x, x), V.mul(pl.y, y)))
    return owned((t) => {
      const a = t(new r.LineCurve(at(x0, y0), at(x1, y0))),
        b = t(new r.LineCurve(at(x0, y1), at(x1, y1))),
        s = t(r.NurbsSurface.createRuledSurface(a, b))
      s.setDomain(0, [x0, x1])
      s.setDomain(1, [y0, y1])
      return [encoded(s)]
    })
  })
  set('goldAlignPlane', 'Alinea el pla', 2, 2, ([raw, d]) => {
    const pl = axes(raw),
      v = xyz(d),
      a = Math.atan2(V.dot(pl.y, v), V.dot(pl.x, v))
    if (Math.hypot(V.dot(pl.y, v), V.dot(pl.x, v)) < 1e-12) fail('La direcció és perpendicular al pla.')
    const x = V.add(V.mul(pl.x, Math.cos(a)), V.mul(pl.y, Math.sin(a)))
    return [{ ...pl, x, y: V.cross(pl.n, x) }, a]
  })
  set('goldRotatePlane', 'Gira el pla', 2, 1, ([raw, a]) => {
    const pl = axes(raw),
      x = V.add(V.mul(pl.x, Math.cos(a)), V.mul(pl.y, Math.sin(a)))
    return [{ ...pl, x, y: V.cross(pl.n, x) }]
  })
  set('goldFlipPlane', 'Inverteix el pla', 4, 1, ([raw, rx, ry, swap]) => {
    const pl = axes(raw)
    let x = V.mul(pl.x, rx ? -1 : 1),
      y = V.mul(pl.y, ry ? -1 : 1)
    if (swap) [x, y] = [y, x]
    return [{ ...pl, x, y, n: V.cross(x, y) }]
  })
  set('goldEvalSurface', 'Avalua la superfície', 2, 5, ([g, pt], p) =>
    withSurface(g, p, (s) => {
      const [u, v] = xyz(pt),
        n = unit(s.normalAt(u, v)),
        [ok, f] = s.frameAt(u, v)
      if (!ok) fail('No es pot obtenir el marc de la superfície.')
      const U = s.domain(0),
        W = s.domain(1),
        du = Math.max((U[1] - U[0]) * 1e-6, 1e-12),
        dv = Math.max((W[1] - W[0]) * 1e-6, 1e-12)
      const tangent = (dim) =>
        dim === 0
          ? unit(V.sub(s.pointAt(Math.min(U[1], u + du), v), s.pointAt(Math.max(U[0], u - du), v)))
          : unit(V.sub(s.pointAt(u, Math.min(W[1], v + dv)), s.pointAt(u, Math.max(W[0], v - dv))))
      return [
        point(s.pointAt(u, v)),
        vector(n),
        vector(tangent(0)),
        vector(tangent(1)),
        axes({ kind: 'plane', ...f }),
      ]
    }),
  )
  set('goldClosestSurface', 'Punt més proper a la superfície', 2, 3, ([pt, g], p) =>
    withSurface(g, p, (s) => {
      const q = nearestSurface(s, xyz(pt))
      return [point(q.p), point([q.u, q.v, 0]), q.d]
    }),
  )
  const closestBrep = ([pt, g], p) =>
    withEntity(g, p, (shape, r) =>
      owned((t) => {
        const ent = goldBrepGeometry(shape,r,p,t)
        const fs = t(ent.faces()),
          k = p.model?.subdKernel
        if (!k) fail('La classificació de les vores necessita el nucli de topologia.')
        const topology = t(k.CommonObject.decode(ent.encode())),
          faces = t(topology.faces),
          aim = xyz(pt)
        const tolerance = p.model?.settings.modelAbsoluteTolerance || 0.001
        let best
        for (let i = 0; i < fs.count; i++) {
          const face = t(fs.get(i)),
            f = t(faces.get(i))
          const nearest = nearestSurface(face, aim),
            sign = face.orientationIsReversed ? -1 : 1
          const save = (q) => {
            if (!best || q.d < best.d) best = { ...q, n: V.mul(face.normalAt(q.u, q.v), sign) }
          }
          if (f.isSurface) {
            save(nearest)
            continue
          }
          const loops = t(f.loops)
          let inside = false,
            boundary = false
          for (let j = 0; j < loops.count; j++) {
            const loop = t(loops.get(j)),
              uv = t(loop.to2dCurve()),
              edge = t(loop.to3dCurve())
            if (!uv?.isValid || !edge?.isValid) fail('Una vora de la cara no té corbes de retall vàlides.')
            const data = regionData(encoded(uv), p, 1e-7)
            const side = relation([nearest.u, nearest.v, 0], data, 1e-7)[0]
            if (side === 1) boundary = true
            if (side === 2) inside = !inside
            if ((inside || boundary) && loops.count===1) continue
            const c = t(r.CommonObject.decode(edge.encode())),
              [on, , d] = closestCurveLocation(c, aim)
            if (!best || d < best.d) {
              const q = nearestSurface(face, on.p)
              if (q.d > tolerance) fail('La vora del retall no coincideix amb la superfície.')
              save({ u: q.u, v: q.v, p: on.p, d })
            }
          }
          if (inside || boundary) save(nearest)
        }
        if (!best) fail('El B-rep no té cap punt vàlid a les cares o vores.')
        return [point(best.p), vector(best.n), best.d]
      }),
    )
  set('goldClosestBrep', 'Punt més proper al B-rep', 2, 3, closestBrep)
  set('goldPullPoint', 'Projecta un punt sobre geometria', 2, 3, ([pt, gs], p) => {
    const q = xyz(pt)
    const results = gs.map((g, i) => {
      if (g?.kind === 'point') return [g, V.dist(q,g.p), i]
      return withEntity(g,p,(shape,r) => {
        if (shape instanceof r.Curve) {
          const [hit,,d] = closestCurveLocation(shape,q)
          return [hit,d,i]
        }
        const [hit,,d] = closestBrep([pt,g],p)
        return [hit,d,i]
      })
    })
    if (!results.length) return [[],[],[]]
    const result = p.closestOnly === false ? results : [results.reduce((a,b) => a[1] <= b[1] ? a : b)]
    return [0,1,2].map(i => result.map(row => row[i]))
  }, {listInputs:[1], listOutputs:[0,1,2]})
  set('goldEnds', 'Extrems de corba', 1, 2, ([g], p) =>
    withCurve(g, p, (c) => [point(c.pointAtStart), point(c.pointAtEnd)]),
  )
  set('goldLength', 'Longitud de corba', 1, 1, ([g], p) => withCurve(g, p, (c) => [curveLengthMap(c).total]))
  set('goldCurveFraction', 'Punt sobre corba', 1, 1, ([g], p) =>
    withCurve(g, p, (c) => [
      point(c.pointAt(c.domain[0] + (c.domain[1] - c.domain[0]) * (p.fraction ?? 0.5))),
    ]),
  )
  set('goldMiddle', 'Punt mitjà de la corba', 1, 1, ([g], p) =>
    withCurve(g, p, (c) => {
      const m = curveLengthMap(c)
      return [point(c.pointAt(m.parameter(m.total / 2)))]
    }),
  )
  set('goldEvalCurve', 'Avalua la corba', 2, 3, ([g, t], p) => evalCurve(g, scalar(t), p))
  set('goldEvalLength', 'Avalua per longitud', 3, 3, ([g, t, n], p) =>
    withCurve(g, p, (c) => {
      const m = curveLengthMap(c),
        u = m.parameter(n ? scalar(t) * m.total : scalar(t))
      return [point(c.pointAt(u)), vector(c.tangentAt(u)), u]
    }),
  )
  set('goldClosed', 'Corba tancada', 1, 2, ([g], p) => withCurve(g, p, (c) => [c.isClosed, c.isPeriodic]))
  set(
    'goldFlipCurve',
    'Inverteix la corba',
    2,
    2,
    ([g, guide], p) =>
      withCurve(g, p, (c) => {
        let flip = true
        if (guide)
          flip = withCurve(guide, p, (h) => {
            const same = V.dist(c.pointAtStart, h.pointAtStart) + V.dist(c.pointAtEnd, h.pointAtEnd),
              opposite = V.dist(c.pointAtStart, h.pointAtEnd) + V.dist(c.pointAtEnd, h.pointAtStart)
            return Math.abs(same - opposite) < 1e-10
              ? V.dot(c.tangentAtStart, h.tangentAtStart) < 0
              : opposite < same
          })
        return !flip
          ? [g, false]
          : owned((t) => {
              const dup = t(c.duplicate())
              if (!dup.reverse()) fail('No es pot invertir la corba.')
              return [encoded(dup), true]
            })
      }),
    { optional: [1] },
  )
  set('goldSubcurve', 'Subcorba', 2, 1, ([g, d], p) =>
    withCurve(g, p, (c) => owned((t) => [encoded(t(c.trim(d.min, d.max)))])),
  )
  set(
    'goldControlPolygon',
    'Polígon de control',
    1,
    2,
    ([g], p) =>
      withCurve(g, p, (c) =>
        owned((t) => {
          const ns = t(c.toNurbsCurve()),
            pts = t(ns.points()),
            coords = Array.from({ length: pts.count }, (_, i) => {
              const q = pts.get(i)
              return q.slice(0, 3).map((x) => x / q[3])
            })
          return [{ kind: 'shape', op: 'Polyline', args: [coords] }, coords.map(point)]
        }),
      ),
    { listOutputs: [1] },
  )
  set('goldCircleNormal', 'Cercle amb normal', 3, 1, ([center, n, r]) => {
    const pl = planeFromNormal(center, n)
    if (!(r > 0)) fail('El radi ha de ser positiu.')
    return [{ kind: 'shape', op: 'Circle', args: [xyz(center), r], plane: pl }]
  })
  set('goldPlaneNormal', 'Pla per normal', 2, 1, ([pt, n]) => [planeFromNormal(pt, n)])
  set('goldPlaneOrigin', 'Origen del pla', 2, 1, ([pl, pt]) => [{ ...axes(pl), origin: xyz(pt) }])
  set('goldPointOrient', 'Punt orientat', 4, 1, ([raw, u, v, w]) => {
    const pl = axes(raw)
    return [point(V.add(pl.origin, V.add(V.mul(pl.x, u), V.add(V.mul(pl.y, v), V.mul(pl.n, w)))))]
  })
  set('goldOrient', 'Orienta entre plans', 3, 2, ([g, a, b], p) => {
    const ap = axes(a),
      bp = axes(b)
    return transform(g, p, (r) =>
      r.Transform.planeToPlane(nativePlane(ap, ap.origin), nativePlane(bp, bp.origin)),
    )
  })
  set('goldScaleNU', 'Escala per eixos', 5, 2, ([g, raw, x, y, z], p) => {
    const pl = axes(raw),
      dirs = [pl.x, pl.y, pl.n],
      f = [x, y, z].map(scalar)
    return transform(g, p, (r) => {
      const xf = r.Transform.identity()
      for (let i = 0; i < 3; i++) {
        let d = pl.origin[i]
        for (let j = 0; j < 3; j++) {
          const m = dirs.reduce((s, v, k) => s + v[i] * v[j] * f[k], 0)
          xf['m' + i + j] = m
          d -= m * pl.origin[j]
        }
        xf['m' + i + '3'] = d
      }
      return xf
    })
  })
  set('goldRotateAxis', 'Gira sobre un eix', 3, 2, ([g, a, axis], p) =>
    withCurve(axis, p, (c) => {
      if (!c.isLinear(1e-9)) {
        if (!p.reportItemError) fail('L’eix de gir ha de ser recte.')
        p.reportItemError('No es pot convertir la corba de l’eix en una recta.')
        return [null, null]
      }
      return transform(g, p, (r) =>
        r.Transform.rotation(a, unit(V.sub(c.pointAtEnd, c.pointAtStart)), c.pointAtStart),
      )
    }),
  )
  set('goldCullDuplicates','Elimina punts duplicats',2,3,([pts,tol],p)=>{
    const mode=p.cullMode??1
    if(![1,2,3].includes(mode)||!Number.isFinite(tol)||tol<0)fail('Cal un mode i una tolerància vàlids per filtrar els punts.')
    const groups=[]
    for(const [i,raw] of pts.entries()) {
      const q=xyz(raw);let match,nearest=Infinity
      for(const entry of groups) {
        const d=V.dist(q,entry.p)
        if(d<nearest&&d<=tol){match=entry;nearest=d}
      }
      if(!match){groups.push({p:q,index:i,count:1});continue}
      if(mode===3){match.p=V.mul(V.add(V.mul(match.p,match.count),q),1/(match.count+1));match.index=-1}
      match.count++
    }
    const used=groups.filter(e=>mode!==2||e.count===1)
    return [used.map(e=>point(e.p)),used.map(e=>e.index),used.map(e=>e.count)]
  },{listInputs:[0],listOutputs:[0,1,2]})
  set('goldMeshClosest', 'Punt més proper de la malla', 2, 3, ([x, m], p) => closestMesh(m, x, p))
  set('goldMeshEval', 'Avalua la malla', 2, 3, ([m, x], p) => evaluateMesh(m, x, p))
  set('goldArea', 'Àrea i centroide', 1, 2, ([g], p) => graphMass(g, p, false))
  set('goldVolume', 'Volum i centroide', 1, 2, ([g], p) => graphMass(g, p, true))
  set('goldDeBrep', 'Descompon un B-rep', 1, 3, ([g], p) => brepParts(g, p, false), {
    listOutputs: [0, 1, 2],
  })
  set('goldEdges', 'Arestes del B-rep', 1, 3, ([g], p) => brepParts(g, p, true), { listOutputs: [0, 1, 2] })
  set('goldDeBox', 'Descompon la caixa', 1, 4, ([g]) => {
    if (g?.op !== 'DomainBox') fail('Cal una caixa orientada.')
    return [axes(g.plane), ...g.args.map(([min, max]) => ({ kind: 'domain', min, max }))]
  })
  set('goldRect2Pt', 'Rectangle per dos punts', 4, 2, ([raw, a, b, r]) => {
    if (r) fail('El rectangle arrodonit requereix construir els arcs tangents.')
    const pl = axes(raw)
    const uv = [a, b].map((p) => [
      V.dot(pl.x, V.sub(xyz(p), pl.origin)),
      V.dot(pl.y, V.sub(xyz(p), pl.origin)),
    ])
    const [[x0, y0], [x1, y1]] = uv,
      corners = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ].map(([x, y]) => V.add(pl.origin, V.add(V.mul(pl.x, x), V.mul(pl.y, y))))
    return [{ kind: 'shape', op: 'Polyline', args: [corners] }, 2 * (Math.abs(x1 - x0) + Math.abs(y1 - y0))]
  })
  set(
    'goldExplode',
    'Explota la corba',
    2,
    2,
    ([g, recursive], p) =>
      withCurve(g, p, (c,r) =>
        owned((keep) => {
          function segments(curve) {
            if(curve instanceof r.PolyCurve) {
              const parts=Array.from({length:curve.segmentCount},(_,i)=>keep(curve.segmentCurve(i)))
              return recursive ? parts.flatMap(segments) : parts.map(encoded)
            }
            const poly=keep(curve.tryGetPolyline())
            if(poly) {
              const pts=Array.from({length:poly.count},(_,i)=>poly.get(i))
              return pts.slice(1).map((v,i)=>({kind:'shape',op:'Line',args:[pts[i],v]}))
            }
            const k=p.model?.subdKernel
            if(!k || !(curve instanceof r.NurbsCurve))return [encoded(curve)]
            const n=keep(k.CommonObject.decode(curve.encode())),[lo,hi]=curve.domain,cuts=[lo]
            for(let j=0;j<10000;j++) {
              const [found,next]=n.getNextDiscontinuity(k.Continuity.C1_locus_continuous,cuts.at(-1),hi)
              if(!found||next<=cuts.at(-1)+1e-14||next>=hi-1e-14)break
              cuts.push(next)
            }
            if(cuts.length===1)return [encoded(curve)]
            cuts.push(hi)
            return cuts.slice(1).map((b,i)=>encoded(keep(curve.trim(cuts[i],b))))
          }
          const parts=segments(c),ends=parts.map(part=>withCurve(part,p,c=>[c.pointAtStart,c.pointAtEnd]))
          return [parts,ends.length?[point(ends[0][0]),...ends.map(x=>point(x[1]))]:[]]
        }),
      ),
    { listOutputs: [0, 1] },
  )
  set('goldPlanar', 'Superfície plana', 2, 2, ([g, interior], p) => {
    if (g?.op === 'Circle') return [true, axes(g.plane)]
    return withEntity(g, p, (obj, r) =>
      owned((t) => {
        if (obj instanceof r.Curve && obj.isClosed && obj.isPlanar(1e-8)) {
          const pl = curvePlane(obj, p), center = t(obj.getBoundingBox()).center
          const origin = V.sub(center,V.mul(pl.n,V.dot(V.sub(center,pl.origin),pl.n)))
          const vertices = t(obj.tryGetPolyline())
          let x = pl.x
          if (vertices && Math.abs(pl.n[2]) > 1-1e-10) {
            const edges = Array.from({length:vertices.count-1},(_,i)=>V.sub(vertices.get(i+1),vertices.get(i)))
            if (edges.some(d=>Math.abs(d[1])+Math.abs(d[2]) <= 1e-10*Math.abs(d[0]) && d[0]))
              x = [1,0,0]
            else {
              const longest = edges.reduce((a,b)=>Math.hypot(...b)>Math.hypot(...a)+1e-10?b:a)
              x = V.mul(unit(longest),Math.sign(pl.n[2]))
            }
          }
          return [true, {kind:'plane',origin,x,y:V.cross(pl.n,x),n:pl.n}]
        }
        let s = obj
        if (obj instanceof r.Brep) {
          const faces = t(obj.faces())
          if (faces.count !== 1) fail('Cal una sola cara.')
          s = t(faces.get(0))
        }
        if (typeof s.normalAt !== 'function') fail('Cal una superfície.')
        if (!s.isPlanar(1e-8)) return [false, undefined]
        const u = s.domain(0),
          v = s.domain(1),
          frame = s.frameAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2)
        if (!frame[0]) fail('No es pot construir el pla.')
        return [true, axes({ kind: 'plane', ...frame[1] })]
      }),
    )
  })
  set('goldVectorPreview', 'Mostra vector', 4, 0, ([pt, d, c, width], p) => {
    const a = xyz(pt),
      v = xyz(d)
    if (!(width > 0)) return []
    p.collectPreview?.({
      kind: 'shape',
      op: 'Line',
      args: [a, V.add(a, v)],
      gh2Meta: { orderArrow: 'end', 'Display·Colour': c, 'Rhino·PlotWeight': width },
    })
    return []
  })
  set('goldTag', 'Etiqueta de text', 3, 0, ([location, text, colour], p) => {
    if(location==null)return []
    p.collectPreview?.({
      kind: 'textTag',
      text: String(text),
      plane: axes(location),
      height: 1,
      color: colour,
      justification: 0,
    })
    return []
  },{optional:[0,2]})
}
