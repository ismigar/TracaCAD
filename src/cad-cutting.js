import {bounceOption,executeBounce} from './cad-bounce.js'
import { sphereData, spherePair } from './cad-spherical-booleans.js'
import { cutPlanarObject } from './cad-polyhedral.js'
import { joinSectionBoundaries } from './cad-tools.js'
import { V, numberText } from './math.js'
import {
  asBoundary,
  curveIntersections,
  curveObjectHits,
  curveSegments,
  meshIntersection,
  nearestObject,
  parameterParts,
  planeCurve,
  planeTriangle,
} from './cad-intersections.js'
import { modelTree, stitchedPaths, segmentClosest } from './cad-spatial-query.js'
import { splitMeshRegions, regionMeshes, nearestRegion } from './cad-cut-mesh.js'
import { closestCurveLocation } from './graph-curves.js'
import { toNewKernel } from './cad-kernel-bridge.js'
const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  objects = (label) => ({ type: 'objects', label }),
  object = (label) => ({ type: 'object', label }),
  hit = (label) => ({ type: 'hit', label }),
  cutters = objects('Selecciona els objectes de tall i prem Retorn'),
  remove = hit('Clica la part de l’objecte que vols eliminar'),
  cad = (label, args = [], min = 1) => [label, 'Tall i intersecció', args, min]
export const cuttingCommands = {
  Bounce: cad('Traça un raig amb rebots', [p('Punt inicial del raig o escriu Object'), p('Direcció del raig')]),
  Split: cad('Divideix amb objectes de tall', [cutters]),
  Trim: cad('Retalla la part indicada', [remove]),
  MeshSplit: cad('Divideix malles amb les superfícies de tall', [cutters]),
  MeshTrim: cad('Retalla la regió indicada de la malla', [remove]),
  Intersect: cad('Interseca els objectes', [], 2),
  IntersectTwoSets: cad('Interseca dos conjunts d’objectes', [cutters]),
  IntersectSelf: cad('Troba autointerseccions'),
  MeshIntersect: cad('Interseca malles', [], 2),
  Section: cad('Secció pel pla vertical', [p('Inici del pla de secció'), p('Final del pla de secció')]),
  Contour: cad('Corbes de nivell en plans equidistants', [
    p('Punt del primer pla'),
    p('Punt que determina la normal'),
    n('Distància entre plans'),
  ]),
  ClosestPt: cad('Punt més proper', [p('Punt base')]),
  ClosestPtObject: cad('Punts més propers entre objectes', [
    object('Selecciona la corba o el punt de referència'),
  ]),
}
export const cuttingVariants = { 'closestpt pause object': 'ClosestPtObject' }
export function cuttingOption(cmd, token) {
  if (!Object.hasOwn(cuttingCommands, cmd) || !token.includes('=')) return null
  if (cmd === 'Bounce') return bounceOption(token)
  const [, k, v] = /^_?(\w+)=_?(\w+)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    ['ClosestPt', 'ClosestPtObject'].includes(cmd) &&
    key === 'createline' &&
    ['yes', 'no'].includes(value)
  )
    return { key, value }
  throw Error('Opció de tall o intersecció no admesa.')
}
function trimSplit(m, cmd, ids, args, tol, planes) {
  const trim = cmd.endsWith('Trim'),
    targets = trim ? [args[0].id] : ids,
    cuts = trim ? ids : args[0],
    picked = trim ? args[0].p : null,
    out = []
  if (cuts.some((x) => targets.includes(x)))
    throw Error('Els elements de tall han de ser diferents dels objectes que es divideixen.')
  m.editable(targets)
  for (const id of targets)
    m.withObject(id, (g, a, t) => {
      let pieces = []
      if (g instanceof m.r.Curve && !cmd.startsWith('Mesh')) {
        const hits = cuts.flatMap(x=>curveObjectHits(m,g,x,tol))
        for (const plane of planes) hits.push(...planeCurve(g,plane.origin,plane.n,tol,true))
        pieces = parameterParts(g, hits, t, tol, m.r)
        if (!pieces.length) throw Error('Cap eina de tall divideix l’interior de la corba.')
        if (trim) {
          let best = -1,
            d = Infinity
          pieces.forEach((c, i) => {
            const v = closestCurveLocation(c, picked)[2]
            if (v < d) {
              best = i
              d = v
            }
          })
          pieces.splice(best, 1)
        }
      } else if (g instanceof m.r.Mesh) {
        const q = splitMeshRegions(m, id, cuts, planes),
          which = trim ? nearestRegion(q, picked) : -1
        pieces = regionMeshes(
          m,
          q,
          q.groups.filter((_, i) => i !== which),
          t,
        )
      } else if (!cmd.startsWith('Mesh') && asBoundary(m, g, t))
        pieces = cutPlanarObject(m, id, g, cuts, picked, t, planes)
      else throw Error('Selecciona corbes, malles o polisuperfícies de cares planes.')
      m.objects.delete(id)
      for (const shape of pieces) out.push(m.checkId(m.objects.add(shape, a)))
    })
  return out
}
function sectionCircle(m, o, n, c, R, t) {
  const d = V.dot(V.sub(c, o), n)
  if (Math.abs(d) > R + m.settings.modelAbsoluteTolerance) return []
  const center = V.sub(c, V.mul(n, d)),
    rad = Math.sqrt(Math.max(0, R * R - d * d))
  if (rad < m.settings.modelAbsoluteTolerance * 0.01) return [t(new m.r.Point(center))]
  const x = V.unit(V.cross(n, Math.abs(n[2]) < 0.85 ? [0, 0, 1] : [0, 1, 0])),
    y = V.cross(n, x),
    cc = t(m.r.NurbsCurve.createFromCircle(t(new m.r.Circle([0, 0, 0], rad)))),
    xf = t(m.r.Transform.identity())
  for (let i = 0; i < 3; i++) {
    xf['m' + i + '0'] = x[i]
    xf['m' + i + '1'] = y[i]
    xf['m' + i + '2'] = n[i]
    xf['m' + i + '3'] = center[i]
  }
  cc.transform(xf)
  return [cc]
}
function circleSectionHits(circle, origin, normal, eps) {
  if (!circle?.isValid) return null
  const p = circle.center, axis = circle.plane.zAxis
  const across = V.sub(normal,V.mul(axis,V.dot(normal,axis)))
  const scale = Math.hypot(...across)
  if (scale<=1e-12) return null
  const radial = V.mul(across,1/scale)
  const d = V.dot(V.sub(origin,p),normal)/scale
  const r = circle.radius
  if (Math.abs(d)>r+eps) return []
  const foot = V.add(p,V.mul(radial,d))
  if (Math.abs(Math.abs(d)-r)<=eps) return [V.add(p,V.mul(radial,Math.sign(d)*r))]
  const half = V.mul(V.cross(axis,radial),Math.sqrt(r*r-d*d))
  return [V.sub(foot,half),V.add(foot,half)]
}

function sectionIntervals(points, direction, tol) {
  if (points.length % 2) return null
  points.sort((a,b)=>V.dot(V.sub(a,b),direction))
  const intervals = []
  for (let i=0;i<points.length;i+=2) {
    if (V.dist(points[i],points[i+1])<=tol) return null
    intervals.push([points[i],points[i+1]])
  }
  return intervals
}

function axialSweep(m, profiles, travel, origin, normal, t, capped) {
  const tol = m.settings.modelAbsoluteTolerance * 0.02
  const eps = Math.max(1e-10,tol*0.0005)
  const crossings = [], contacts = []
  const normalize = p => V.sub(p,V.mul(normal,V.dot(V.sub(p,origin),normal)))
  for (const profile of profiles) {
    if (!profile?.isValid || !profile.isClosed) return null
    const circularHits = circleSectionHits(t(profile.tryGetCircle(eps)),origin,normal,eps)
    if (circularHits) {
      const destination = circularHits.length===1 ? contacts : crossings
      destination.push(...circularHits.map(normalize))
      continue
    }
    let hits
    try {
      hits = planeCurve(profile,origin,normal,tol).sort((a,b)=>a.u-b.u)
    } catch {
      return null
    }
    if (!hits.length) continue
    const [start,end] = profile.domain
    const signs = hits.map(({u},i)=> {
      const next = i+1===hits.length ? hits[0].u+end-start : hits[i+1].u
      const mid = (u+next)/2
      const q = profile.pointAt(mid>end ? mid-end+start : mid)
      const side = V.dot(V.sub(q,origin),normal)
      return Math.abs(side)>tol ? Math.sign(side) : 0
    })
    if (signs.includes(0)) return null
    for (const [i,{p}] of hits.entries()) {
      const changesSide = signs[i]!==signs[(i+hits.length-1)%hits.length]
      const destination = changesSide ? crossings : contacts
      destination.push(normalize(p))
    }
  }
  const lines = points => points.map(p=>t(new m.r.LineCurve(p,normalize(V.add(p,travel)))))
  if (!capped) return lines([...crossings,...contacts])
  const intervals = sectionIntervals(crossings,V.unit(V.cross(travel,normal)),tol)
  if (!intervals) return null
  return [...intervals.map(([a,b])=>{
    const c = normalize(V.add(b,travel)), d = normalize(V.add(a,travel))
    return t(new m.r.PolylineCurve([a,b,c,d,a]))
  }), ...lines(contacts)]
}

function clippedSweep(m, profiles, travel, origin, normal, project, t) {
  const tol = m.settings.modelAbsoluteTolerance * 0.02
  const offsetNormal = V.dot(travel,normal)
  const opposite = V.sub(origin,travel)
  const line = V.unit(V.cross(travel,normal))
  if (!Math.hypot(...line)) return null
  const caps = [[],[]], walls = [], contacts = []
  for (const profile of profiles) {
    if (!profile.isClosed) return null
    const eps = Math.max(1e-10,tol*0.0005)
    const circle = t(profile.tryGetCircle(eps))
    if (circle?.isValid) {
      const along = V.dot(V.sub(origin,circle.center),normal)/offsetNormal
      const extent = circle.radius*Math.hypot(...V.cross(circle.plane.zAxis,normal))/Math.abs(offsetNormal)
      const low = along-extent, high = along+extent, margin = eps/Math.abs(offsetNormal)
      if (high<=margin || low>=1-margin) {
        const atStart = high<=margin
        const hits = circleSectionHits(circle,atStart ? origin : opposite,normal,eps)
        if (hits?.length===1) contacts.push(t(new m.r.Point(atStart ? hits[0] : V.add(hits[0],travel))))
        continue
      }
      if (low>=-margin && high<=1+margin) {
        const curve = t(profile.toNurbsCurve())
        if (!curve?.transform(project) || !curve.isValid) return null
        walls.push(curve)
        continue
      }
    }
    const [start,end] = profile.domain
    const limit = (end-start)*1e-12
    let hits
    try {
      hits = [origin,opposite].flatMap(p=>planeCurve(profile,p,normal,tol).map(h=>h.u))
    } catch {
      return null
    }
    const cuts = [start,end,...hits]
      .sort((a,b)=>a-b).filter((u,i,list)=>i===0 || u-list[i-1]>limit)
    cuts[cuts.length-1] = end
    const height = u => -V.dot(V.sub(profile.pointAt(u),origin),normal)/offsetNormal
    const margin = tol/Math.abs(offsetNormal)
    const inside = []
    for (let i=1;i<cuts.length;i++) {
      const h = height((cuts[i-1]+cuts[i])/2)
      if (Math.abs(h)<=margin || Math.abs(h-1)<=margin) return null
      inside.push(h>0 && h<1)
    }
    if (inside.every(Boolean)) {
      const curve = t(profile.toNurbsCurve())
      if (!curve?.transform(project) || !curve.isValid) return null
      walls.push(curve)
      continue
    }
    for (let i=0;i<inside.length;i++) {
      if (!inside[i]) continue
      const curve = t(profile.trim(cuts[i],cuts[i+1]))
      if (!curve) return null
      const wall = t(curve.toNurbsCurve())
      if (!wall?.transform(project) || !wall.isValid) return null
      walls.push(wall)
      // Only a change of side meets a cap. A tangent contact or a split at
      // the periodic seam must not become a second cap segment.
      if (!inside[(i+inside.length-1)%inside.length]) {
        const h = height(cuts[i]), cap = Math.round(h)
        if ((cap!==0 && cap!==1) || Math.abs(h-cap)>margin) return null
        caps[cap].push(wall.pointAtStart)
      }
      if (!inside[(i+1)%inside.length]) {
        const h = height(cuts[i+1]), cap = Math.round(h)
        if ((cap!==0 && cap!==1) || Math.abs(h-cap)>margin) return null
        caps[cap].push(wall.pointAtEnd)
      }
    }
  }
  for (const points of caps) {
    // Outer and inner profiles use the same odd/even rule on the cap.
    const intervals = sectionIntervals(points,line,tol)
    if (!intervals) return null
    for (const [a,b] of intervals) walls.push(t(new m.r.LineCurve(a,b)))
  }
  try {
    return [...joinSectionBoundaries(m.r,walls,tol,t),...contacts]
  } catch {
    return null
  }
}

function sweptSection(m, profiles, travel, origin, normal, t, capped = false) {
  const tol = m.settings.modelAbsoluteTolerance * 0.02
  const span = V.dot(travel, normal)
  if (Math.abs(span) <= tol) {
    if (Math.abs(span) > Math.hypot(...travel)*1e-12) return null
    return axialSweep(m,profiles,travel,origin,normal,t,capped)
  }
  const x = V.unit(V.cross(normal, Math.abs(normal[2]) < 0.85 ? [0,0,1] : [0,1,0]))
  const axes = [x,V.cross(normal, x),normal]
  const boundsFrame = t(m.r.Transform.identity())
  const projection = t(m.r.Transform.identity())
  // A point follows the extrusion axis until it meets the section plane.
  const towardPlane = V.mul(travel, 1/span)
  const offset = V.dot(origin, normal)
  for (let i=0; i<3; i++) {
    for (let j=0; j<3; j++) {
      boundsFrame['m'+i+j] = axes[i][j]
      projection['m'+i+j] = Number(i===j)-towardPlane[i]*normal[j]
    }
    projection['m'+i+'3'] = towardPlane[i]*offset
  }
  let meetsCap = false
  for (const [i,profile] of profiles.entries()) {
    if (!profile?.isValid) return null
    const copy = t(profile.duplicate())
    if (!copy.transform(boundsFrame)) return null
    const box = t(copy.getBoundingBox())
    const limits = [(offset-box.min[2])/span, (offset-box.max[2])/span].sort((a,b)=>a-b)
    const margin = tol/Math.abs(span)
    if (i===0 && (limits[1] < -margin || limits[0] > 1+margin)) return []
    if (limits[0] <= margin || limits[1] >= 1-margin) meetsCap = true
  }
  if (meetsCap) {
    const capDistance = V.dot(V.sub(origin,profiles[0].pointAtStart),normal)
    const parallelCap = Math.hypot(...V.cross(V.unit(travel),normal))<=1e-12
    const coincidentCap = parallelCap && Math.min(Math.abs(capDistance),Math.abs(capDistance-span))<=1e-9
    if (!coincidentCap) return capped ? clippedSweep(m,profiles,travel,origin,normal,projection,t) : null
  }
  const curves = profiles.map(profile => t(profile.toNurbsCurve()))
  return curves.every(c => c?.transform(projection) && c.isValid) ? curves : null
}

export function cappedCylinder(m, faces, t) {
  const k = m.subdKernel, tol = m.settings.modelAbsoluteTolerance * 0.01
  const fs = Array.from(faces, t)
  const side = fs.find(f => f.isSurface && (f.isClosed(0) || f.isClosed(1)))
  if (!side) return null
  const [yes,cylinder] = side.tryGetFiniteCylinder(tol)
  if (!yes || !(cylinder.Radius > 0) || !k.Cylinder.isFinite(cylinder)) return null
  const xyz = p => [p.X,p.Y,p.Z]
  const axis = xyz(k.Cylinder.axis(cylinder))
  const caps = fs.filter(f => f !== side)
  for (const cap of caps) {
    const [planar, plane] = cap.tryGetPlane(tol)
    if (!planar || t(cap.loops).count !== 1 || Math.hypot(...V.cross(axis,xyz(plane.ZAxis))) > 1e-8) return null
  }
  const start = xyz(k.Circle.center(k.Cylinder.circleAt(cylinder,cylinder.Height1)))
  const frame = cylinder.BasePlane
  return {start, axis, x:xyz(frame.XAxis), y:xyz(frame.YAxis), radius:cylinder.Radius,
    height:cylinder.Height2-cylinder.Height1}
}

function cylindricalSection(m, faces, origin, normal, t) {
  const c = cappedCylinder(m,faces,t)
  if (!c) return null
  const circle = t(new m.r.Circle(c.start,c.radius))
  circle.plane = {origin:c.start,xAxis:c.x,yAxis:c.y,zAxis:c.axis}
  const profile = t(m.r.NurbsCurve.createFromCircle(circle))
  return sweptSection(m,[profile],V.mul(c.axis,c.height),origin,normal,t,true)
}
export function analyticSectionGeometry(m, o, n, t, z) {
  const tol = m.settings.modelAbsoluteTolerance
  if (z instanceof m.r.Curve)
    return planeCurve(z, o, n, tol).map((h) => t(new m.r.Point(h.p)))
  if (z instanceof m.r.Extrusion && !z.isMiteredAtStart && !z.isMiteredAtEnd && z.profileCount) {
    const profiles = Array.from({length:z.profileCount}, (_,i) => t(z.profile3d(i,0)))
    const curves = sweptSection(m,profiles,V.sub(z.pathEnd,z.pathStart),o,n,t,z.isSolid)
    if (curves) return curves
  }
  const b = asBoundary(m, z, t)
  if (b && m.subdKernel && b.isSolid) {
    const count = t(b.faces()).count
    if (count === 1 || count === 3) {
      const faces = t(toNewKernel(m, b, t).faces)
      if (count === 1) {
        const f = t(faces.get(0)), data = f.tryGetSphere(tol * 0.01)
        if (data[0]) {
          const c = data[1].EquatorialPlane.Origin
          return sectionCircle(m, o, n, [c.X, c.Y, c.Z], data[1].Radius, t)
        }
      } else {
        const curves = cylindricalSection(m,faces,o,n,t)
        if (curves) return curves
      }
    }
  }
  return null
}
export function sectionGeometry(m, id, o, n, t, z) {
  const exact=analyticSectionGeometry(m,o,n,t,z)
  if(exact!==null)return exact
  const tol=m.settings.modelAbsoluteTolerance
  const tree = modelTree(m, id),
    segs = [],
    coplanar = new Map(),
    eps = tol * 0.02,
    key = (p) => p.map((x) => Math.round(x / eps)).join('/')
  for (const f of tree.triangles) {
    const cut = planeTriangle(f, o, n, eps)
    if (cut.coplanar) {
      for (let i = 0; i < 3; i++) {
        const q = [f.p[i], f.p[(i + 1) % 3]],
          k = q.map(key).sort().join(':')
        if (coplanar.has(k)) coplanar.delete(k)
        else coplanar.set(k, q)
      }
    } else if (cut.p.length === 2) segs.push(cut.p)
  }
  return stitchedPaths([...segs, ...coplanar.values()], tol * 0.1)
    .map(points => t(new m.r.PolylineCurve(points)))
}
export function planePaths(m, id, o, n, a, t, z) {
  return sectionGeometry(m, id, o, n, t, z).map(shape => m.checkId(m.objects.add(shape, a)))
}
function intersection(m, cmd, ids, args, tol, planes) {
  const out = [],
    sets = cmd === 'IntersectTwoSets' ? [ids, args[0]] : [ids, ids],
    pairs = []
  if (cmd === 'IntersectSelf') {
    for (const id of ids)
      m.withObject(id, (c, a, t) => {
        if (!(c instanceof m.r.Curve)) throw Error('Selecciona una corba per trobar autointerseccions.')
        for (const h of curveIntersections(c, c, tol, true))
          out.push(m.checkId(m.objects.addPoint(h.p, a)))
      })
    return out
  }
  for (const [i, a] of sets[0].entries())
    for (const [j, b] of sets[1].entries())
      if (a !== b && (cmd === 'IntersectTwoSets' || j > i)) pairs.push([a, b])
  if (pairs.length+ids.length*planes.length > 5000) throw Error('Hi ha massa parelles d’objectes.')
  for (const [a, b] of pairs)
    m.withObject(a, (ga, attr, keep) =>
      m.withObject(b, (gb, unused, t) => {
        const r = m.r,
          add = (p) => out.push(m.checkId(m.objects.addPoint(p, attr)))
        if (ga instanceof r.Curve && cmd !== 'MeshIntersect') {
          for (const q of curveObjectHits(m, ga, b, tol)) add(q.p)
        } else if (gb instanceof r.Curve && cmd !== 'MeshIntersect') {
          for (const q of curveObjectHits(m, gb, a, tol)) add(q.p)
        } else if (ga instanceof r.Point || gb instanceof r.Point) {
          const p = ga instanceof r.Point ? ga.location : gb.location,
            q = nearestObject(m, ga instanceof r.Point ? b : a, p)
          if (V.dist(q, p) <= tol) add(p)
        } else {
          const A = sphereData(m, ga, keep),
            B = sphereData(m, gb, t)
          if (A && B && cmd !== 'MeshIntersect') {
            const s = spherePair(A, B, tol)
            if (s.kind === 'cross') {
              for (const shape of sectionCircle(m, s.center, s.n, A.c, A.r, keep))
                out.push(m.checkId(m.objects.add(shape, attr)))
            }
            else if (s.kind === 'tangent') add(s.center)
            return
          }
          if (cmd === 'MeshIntersect' && (!(ga instanceof r.Mesh) || !(gb instanceof r.Mesh)))
            throw Error('MeshIntersect necessita dues malles.')
          for (const pts of meshIntersection(modelTree(m, a), modelTree(m, b), tol))
            out.push(m.checkId(m.objects.addPolyline(pts, attr)))
        }
      }),
    )
  for (const id of ids) m.withObject(id,(g,attr,t)=>{
    for (const plane of planes) out.push(...planePaths(m,id,plane.origin,plane.n,attr,t,g))
  })
  return out
}
function closest(m, cmd, ids, [base], opt) {
  let best = Infinity,
    p = null,
    q = null
  for (const id of ids) {
    const take = (v) => {
      const v2 = nearestObject(m, id, v),
        d = V.dist(v, v2)
      if (d < best) {
        best = d
        p = v2
        q = v
      }
    }
    if (cmd === 'ClosestPt') take(base)
    else
      m.withObject(base, (c, a, t) => {
        if (c instanceof m.r.Point) {
          take(c.location)
          return
        }
        if (!(c instanceof m.r.Curve)) throw Error('La segona referència ha de ser una corba o un punt.')
        const parts = curveSegments(c, m.settings.modelAbsoluteTolerance * 2),
          evaluate = (u) => {
            const v = c.pointAt(u),
              q = nearestObject(m, id, v)
            return V.dist(q, v)
          }
        for (const s of parts) {
          let l = s.a,
            h = s.b
          for (let k = 0; k < 23; k++) {
            const u = (2 * l + h) / 3,
              v = (l + 2 * h) / 3
            if (evaluate(u) < evaluate(v)) h = v
            else l = u
          }
          for (const t of [s.a, (l + h) / 2, s.b]) take(c.pointAt(t))
        }
      })
  }
  if (!p) throw Error('No s’ha pogut determinar el punt més proper.')
  const added = [m.make('Point', [p])]
  if (cmd === 'ClosestPtObject') added.push(m.make('Point', [q]))
  if (opt.createline === 'yes' && best > 0) added.push(m.make('Line', [p, q]))
  return { ids: added, message: 'Distància ' + numberText(best) + ' ' + m.units }
}
export function executeCutting(m, cmd, ids, args, axes, opt = {}, planes = []) {
  if (cmd==='Bounce') return executeBounce(m,ids,args,axes,opt,planes)
  const tol = m.settings.modelAbsoluteTolerance
  if (cmd.includes('Trim') || cmd.includes('Split')) return trimSplit(m, cmd, ids, args, tol, planes)
  if (cmd.includes('Intersect')) return intersection(m, cmd, ids, args, tol, planes)
  if (cmd.startsWith('ClosestPt')) return closest(m, cmd, ids, args, opt)
  const [p, q, step] = args,
    d = V.sub(q, p),
    v = cmd === 'Section' ? V.cross(d, axes.n) : d
  if (Math.hypot(...v) < 1e-12) throw Error('Els punts no determinen un pla de secció.')
  const n = V.unit(v),
    out = []
  for (const id of ids)
    m.withObject(id, (g, a, t) => {
      if (cmd === 'Section') {
        out.push(...planePaths(m, id, p, n, a, t, g))
        return
      }
      if (!(step > 0)) throw Error('La distància entre seccions ha de ser positiva.')
      const b = g.getBoundingBox(),
        dist = Array.from({ length: 8 }, (_, i) =>
          V.dot(
            V.sub(
              [0, 1, 2].map((j) => (i & (1 << j) ? b.max[j] : b.min[j])),
              p,
            ),
            n,
          ),
        ),
        lo = Math.ceil((Math.min(...dist) - tol * 0.01) / step),
        hi = Math.floor((Math.max(...dist) + tol * 0.01) / step)
      if (hi - lo > 5000) throw Error('El recompte supera 5.000 seccions.')
      for (let i = lo; i <= hi; i++)
        out.push(...planePaths(m, id, V.add(p, V.mul(n, i * step)), n, a, t, g))
    })
  return out
}
