import { V, numberText } from './math.js'
import { owned } from './model.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
import { documentStyle } from './cad-style-data.js'
import { massProperties } from './cad-mass.js'
import { curveLengthMap } from './graph-curves.js'
import { asBoundary } from './cad-intersections.js'
import { nearestSurface } from './cad-curve-edit.js'
import { recordSurfaces } from './surface-history.js'
const p = (label) => ({ type: 'point', label }),
  s = (label) => ({ type: 'text', label }),
  o = (label) => ({ type: 'object', label }),
  cmd = (label, args, min = 0) => [label, 'Cotes', args, min],
  location = p('Situació de la cota o del text')
export const annotationCommands = {
  DimAnglePoints: cmd('Cota angular per tres punts', [
    p('Vèrtex de l’angle'),
    p('Primer raig'),
    p('Segon raig'),
    location,
  ]),
  DimCreaseAngle: cmd('Cota angular entre cares planes', [
    {type:'hit',label:'Clica la primera cara plana',facePick:true},
    {type:'hit',label:'Clica la segona cara plana',facePick:true},
    location,
  ]),
  DimAngle: cmd('Cota angular entre dues línies', [o('Primera línia'), o('Segona línia'), location]),
  DimRadius: cmd('Cota de radi', [location], 1),
  DimDiameter: cmd('Cota de diàmetre', [location], 1),
  Text: cmd('Text del model', [location, s('Text')]),
  DimCurveLength: cmd('Text de longitud de corba', [location], 1),
  DimArea: cmd('Text d’àrea', [location], 1),
  DimVolume: cmd('Text de volum', [location], 1),
}
export const annotationVariants = { 'dimangle points': 'DimAnglePoints' }
const xyz = (p) => [p.X, p.Y, p.Z],
  ok = (p) => p.every((n) => Number.isFinite(n) && Math.abs(n) < 1e100)
function axis(v) {
  if (Math.hypot(...v) < 1e-9) throw Error('Els punts de la cota coincideixen.')
  return V.unit(v)
}
function circle(m, id, placement) {
  return m.withObject(id, (g, _, t) => {
    if (!(g instanceof m.r.Curve)) throw Error('Selecciona un cercle o arc.')
    const a = t(g.tryGetArc())
    if (!a) throw Error('La corba no és circular.')
    const c = a.center,
      n = axis(a.plane.zAxis),
      ray = V.sub(placement, c),
      dir = V.sub(ray, V.mul(n, V.dot(ray, n))),
      x = axis(dir)
    return { c, n, x, p: V.add(c, V.mul(x, a.radius)), radius: a.radius }
  })
}
function nativeText(m, text, loc, axes, style, t) {
  const k = m.subdKernel,
    P = (a) => new k.Point3d(...a),
    V3 = (a) => new k.Vector3d(...a),
    plane = new k.Plane(P(loc), V3(axes.x), V3(axes.y))
  const g = t(k.TextEntity.create(text, plane, style, false, 0, 0))
  if (!g) throw Error('El nucli de text no ha pogut crear l’anotació.')
  g.dimensionStyleId = style.id
  return g
}
const normalizedUV = (face,u,v) => [u,v].map((x,i)=>{
  const [a,b]=face.domain(i)
  return Math.max(0,Math.min(1,(x-a)/(b-a)))
})
const parameterUV = (face,uv) => uv.map((x,i)=>{
  const [a,b]=face.domain(i)
  return a+(b-a)*x
})

function creaseFace(model, id, pick, saved) {
  return model.withObject(id,(g,_,keep)=>{
    const brep=asBoundary(model,g,keep)
    const faces=brep && keep(brep.faces())
    if (!faces || !faces.count) throw Error('Selecciona una superfície plana.')
    const known=saved?.index??pick?.face
    const indices=Number.isInteger(known) ? [known] : Array.from({length:faces.count},(_,i)=>i)
    let best
    for (const index of indices) {
      if (index<0 || index>=faces.count) continue
      const face=keep(faces.get(index))
      if (!face.isPlanar(model.settings.modelAbsoluteTolerance)) continue
      const near=saved
        ? {p:face.pointAt(...parameterUV(face,saved.uv)),d:0}
        : nearestSurface(face,pick.p)
      if (best && near.d>=best.d) continue
      const uv=saved?.uv??normalizedUV(face,near.u,near.v)
      // Use the surface frame away from a collapsed pole when possible.
      const middle=parameterUV(face,[.5,.5])
      const n=V.unit(face.normalAt(...middle))
      if (Math.hypot(...n)<.9) continue
      best={index,uv,n,p:near.p,center:face.pointAt(...middle),d:near.d}
    }
    if (!best) throw Error('Les dues cares de la cota han de ser planes.')
    return best
  })
}

function creaseAnglePoints(first,second,where,tolerance) {
  const edge=V.cross(first.n,second.n), sine=Math.hypot(...edge)
  if (sine<1e-8) throw Error('Els dos plans són paral·lels.')
  const t=V.mul(edge,1/sine)
  // Use the point on the intersection line nearest to the proposed annotation.
  const a=V.dot(V.sub(first.p,where),first.n)/sine
  const b=V.dot(V.sub(second.p,where),second.n)/sine
  const origin=V.add(where,V.add(V.mul(V.cross(second.n,t),a),V.mul(V.cross(t,first.n),b)))
  const out=face=>{
    const into=V.sub(face.p,origin)
    const v=V.sub(into,V.mul(t,V.dot(into,t)))
    if (Math.hypot(...v)>tolerance) return V.unit(v)
    const center=V.sub(face.center,origin)
    return axis(V.sub(center,V.mul(t,V.dot(center,t))))
  }
  const u=out(first),v=out(second)
  if (V.dist(origin,where)<tolerance*1e-4)
    throw Error('Situa la cota a una certa distància de la línia de plec.')
  return [origin,V.add(origin,u),V.add(origin,v),where]
}

function createAngular(k,style,[center,a,b,where],keep) {
  const P=p=>new k.Point3d(...p), V3=p=>new k.Vector3d(...p)
  const x=axis(V.sub(a,center)), n=axis(V.cross(x,axis(V.sub(b,center)))), y=V.cross(n,x)
  return keep(k.AngularDimension.create(style.id,new k.Plane(P(center),V3(x),V3(y)),
    P(center),P(center),P(a),P(b),P(where)))
}

export function validCreaseHistoryArgs(args) {
  return args.length===3 && args.slice(0,2).every(p=>p && Number.isInteger(p.index) && p.index>=0 &&
    Array.isArray(p.uv) && p.uv.length===2 && p.uv.every(x=>Number.isFinite(x) && x>=0 && x<=1)) &&
    Array.isArray(args[2]) && args[2].length===3 && args[2].every(Number.isFinite)
}

export function regenerateCreaseDimension(model, record) {
  if (!model.subdKernel) return record.output
  return model.withObject(record.output,(old,attributes,keep)=>{
    const style=documentStyle(model,keep,old.dimensionStyleId)
    const [a,b,where]=record.args
    const first=creaseFace(model,record.inputs[0],null,a)
    const second=creaseFace(model,record.inputs[1],null,b)
    const points=creaseAnglePoints(first,second,where,model.settings.modelAbsoluteTolerance)
    const k=model.subdKernel, dimension=createAngular(k,style,points,keep)
    if (!dimension?.isValid) throw Error('El nucli no ha pogut recalcular la cota de plec.')
    dimension.updateDimensionText?.(style,k.UnitSystem.values[model.settings.modelUnitSystem.value]||k.UnitSystem.Millimeters)
    const result=toEditorKernel(model,dimension,keep,style)
    model.objects.delete(record.output)
    if (model.checkId(model.objects.add(result,attributes))!==record.output)
      throw Error('No s’ha conservat la identitat de la cota de plec.')
    return record.output
  })
}

export function createAnnotation(m, cmd, ids, args, axes) {
  const k = m.subdKernel
  if (!k) throw Error('El nucli d’anotacions encara no està disponible.')
  return owned((t) => {
    const style = documentStyle(m, t),
      P = (a) => new k.Point3d(...a),
      V3 = (a) => new k.Vector3d(...a),
      plane = (o, x, y) => new k.Plane(P(o), V3(x), V3(y))
    let g, measurement, crease
    if (cmd === 'Text') {
      g = nativeText(m, args[1], args[0], axes, style, t)
    } else if (['DimCurveLength', 'DimArea', 'DimVolume'].includes(cmd)) {
      m.editable(ids)
      let value
      if (cmd === 'DimCurveLength')
        value = ids.reduce(
          (n, id) =>
            n +
            m.withObject(id, (g) => {
              if (!(g instanceof m.r.Curve)) throw Error('Selecciona corbes.')
              return curveLengthMap(g).total
            }),
          0,
        )
      else value = massProperties(m, ids, cmd === 'DimVolume').mass
      measurement = { cmd, ids: [...ids] }
      const label =
        numberText(value) + ' ' + m.units + (cmd === 'DimArea' ? '²' : cmd === 'DimVolume' ? '³' : '')
      g = nativeText(m, label, args[0], axes, style, t)
    } else if (cmd === 'DimRadius' || cmd === 'DimDiameter') {
      m.editable(ids)
      if (ids.length !== 1) throw Error('Selecciona un sol cercle o arc.')
      const { c, n, x, p } = circle(m, ids[0], args[0])
      g = t(
        k.RadialDimension.create(
          style,
          k.AnnotationType[cmd === 'DimRadius' ? 'Radius' : 'Diameter'],
          plane(c, x, V.cross(n, x)),
          P(c),
          P(p),
          P(args[0]),
        ),
      )
    } else {
      let center, a, b, where
      if (cmd === 'DimCreaseAngle') {
        const [left,right,placement]=args
        const first=creaseFace(m,left.id,left), second=creaseFace(m,right.id,right)
        ;[center,a,b,where]=creaseAnglePoints(first,second,placement,m.settings.modelAbsoluteTolerance)
        crease={ids:[left.id,right.id],args:[{index:first.index,uv:first.uv},{index:second.index,uv:second.uv},placement]}
      } else if (cmd === 'DimAnglePoints') [center, a, b, where] = args
      else {
        const [first, second, loc] = args
        where = loc
        const lines = [first, second].map((id) =>
            m.withObject(id, (g) => {
              if (!(g instanceof m.r.Curve) || !g.isLinear(m.settings.modelAbsoluteTolerance))
                throw Error('Selecciona dues línies rectes.')
              return { a: g.pointAtStart, b: g.pointAtEnd }
            }),
          ),
          u = axis(V.sub(lines[0].b, lines[0].a)),
          v = axis(V.sub(lines[1].b, lines[1].a)),
          den = 1 - V.dot(u, v) ** 2,
          d = V.sub(lines[1].a, lines[0].a)
        if (den < 1e-12) throw Error('Les línies són paral·leles.')
        const s = (V.dot(d, u) - V.dot(d, v) * V.dot(u, v)) / den
        center = V.add(lines[0].a, V.mul(u, s))
        if (Math.hypot(...V.cross(V.sub(center, lines[1].a), v)) > m.settings.modelAbsoluteTolerance)
          throw Error('Les línies no són coplanàries.')
        a = V.add(center, V.mul(u, V.dot(V.sub(where, center), u) < 0 ? -1 : 1))
        b = V.add(center, V.mul(v, V.dot(V.sub(where, center), v) < 0 ? -1 : 1))
      }
      g = createAngular(k,style,[center,a,b,where],t)
    }
    if (!g?.isValid) throw Error('El nucli 3DM no ha validat l’anotació.')
    if (g.updateDimensionText)
      g.updateDimensionText(
        style,
        k.UnitSystem.values[m.settings.modelUnitSystem.value] || k.UnitSystem.Millimeters,
      )
    const saved = toEditorKernel(m, g, t, style)
    if (measurement) saved.setUserString('tracacad.annotation.measure.v1', JSON.stringify(measurement))
    const id = m.checkId(m.objects.add(saved, t(m.attr(annotationCommands[cmd][0]))))
    if (crease && m.documentText('tracacad.annotation-history')!=='0')
      recordSurfaces(m,cmd,crease.ids,crease.args,axes,[id])
    return [id]
  })
}
const fieldCache = new WeakMap()
function measureLabel(m, g) {
  const raw = g.getUserString('tracacad.annotation.measure.v1')
  if (!raw) return g.plainText
  let cache = fieldCache.get(m)
  if (!cache || cache.doc !== m.doc || cache.rev !== m.revision) {
    cache = { doc: m.doc, rev: m.revision, values: new Map() }
    fieldCache.set(m, cache)
  }
  if (!cache.values.has(raw)) {
    let label = '####'
    try {
      const { cmd, ids } = JSON.parse(raw)
      let value
      if (cmd === 'DimCurveLength')
        value = ids.reduce((n, id) => n + m.withObject(id, (g) => curveLengthMap(g).total), 0)
      else if (cmd === 'DimArea' || cmd === 'DimVolume')
        value = massProperties(m, ids, cmd === 'DimVolume').mass
      else throw Error()
      label =
        numberText(value) + ' ' + m.units + (cmd === 'DimArea' ? '²' : cmd === 'DimVolume' ? '³' : '')
    } catch {}
    cache.values.set(raw, label)
  }
  return cache.values.get(raw)
}
export function advancedAnnotationDisplay(m, g) {
  if(g instanceof m.r.Leader && m.subdKernel)return owned(t=>{
    const s=toNewKernel(m,g,t),p=s.points3D.map(xyz);if(!p.length)return null
    const dir=p.length>=2?V.unit(V.sub(p[1],p[0])):null,paths=[p]
    if(dir){const n=g.plane.zAxis,w=V.mul(V.cross(n,dir),.3),heel=V.add(p[0],V.mul(dir,1.5));paths.push([V.add(heel,w),p[0],V.sub(heel,w)])}
    return {paths,points:[],meshes:[],labels:[{p:p.at(-1),text:g.plainText}],partial:false}
  })
  if(g instanceof m.r.DimOrdinate && m.subdKernel)return owned(t=>{
    const s=toNewKernel(m,g,t),[valid,,definition,leader,kink1,kink2]=s.get3dPoints()
    if(!valid)return null
    const line=[definition,kink1,kink2,leader].map(xyz).filter((p,i,arr)=>i===0||V.dist(p,arr[i-1])>1e-9)
    return {paths:[line],points:[],meshes:[],labels:[{p:xyz(leader),text:g.plainText}],partial:false}
  })
  if(g instanceof m.r.Centermark && m.subdKernel)return owned(t=>{
    const k=m.subdKernel,s=toNewKernel(m,g,t),pl=g.plane,c=pl.origin,st=documentStyle(m,t),size=st.centermarkSize||s.radius*.1
    return {paths:[pl.xAxis,pl.yAxis].map(d=>[V.sub(c,V.mul(d,size)),V.add(c,V.mul(d,size))]),points:[],meshes:[],labels:[],partial:false}
  })
  if (!(g instanceof m.r.DimAngular || g instanceof m.r.DimRadial || g instanceof m.r.DimOrdinate || g instanceof m.r.Text)) return null
  if (g instanceof m.r.Text) {
    const p = g.plane?.origin
    if (!p) return null
    return {
      points: [],
      paths: [],
      meshes: [],
      labels: [{ p, text: measureLabel(m, g) }],
      partial: false,
    }
  }
  if (!m.subdKernel) return null
  return owned((t) => {
    const k = m.subdKernel,
      s = toNewKernel(m, g, t),
      table = m.doc.dimstyles()
    t({ delete: () => m.doc.delete.call(table) })
    const st = t(table.findId(g.dimensionStyleId)),
      style = st ? t(k.CommonObject.decode(st.encode())) : t(new k.DimensionStyle()),
      native = s.getDisplayLines(style, 1),
      pts = s.get3dPoints().slice(1).map(xyz).filter(ok),
      paths = []
    if (native[0])
      for (const l of native[1]) {
        const a = l.From || l.from,
          b = l.To || l.to
        if (a && b && ok(xyz(a)) && ok(xyz(b))) paths.push([xyz(a), xyz(b)])
      }
    if (native[0] && native[2])
      for (const arc of native[2]) {
        const domain = arc.AngleDomain || arc.Domain,
          pl = arc.Plane
        if (!domain || !pl || !arc.Radius) continue
        const c = xyz(pl.Origin),
          x = xyz(pl.XAxis),
          y = xyz(pl.YAxis),
          points = []
        for (let i = 0; i <= 36; i++) {
          const u = domain.T0 + ((domain.T1 - domain.T0) * i) / 36
          points.push(
            V.add(c, V.add(V.mul(x, arc.Radius * Math.cos(u)), V.mul(y, arc.Radius * Math.sin(u)))),
          )
        }
        paths.push(points)
      }
    if (!paths.length && g instanceof m.r.DimAngular && pts.length >= 5) {
      const [o, a, b, tip1, tip2] = pts,
        x = axis(V.sub(tip1, o)),
        normal = axis(V.cross(x, V.sub(tip2, o))),
        y = V.cross(normal, x),
        radius = V.dist(tip1, o),
        sweep = s.numericValue
      paths.push(
        [a, tip1],
        [b, tip2],
        Array.from({ length: 37 }, (_, i) =>
          V.add(
            o,
            V.add(
              V.mul(x, radius * Math.cos((i * sweep) / 36)),
              V.mul(y, radius * Math.sin((i * sweep) / 36)),
            ),
          ),
        ),
      )
    } else if (!paths.length && g instanceof m.r.DimRadial && pts.length >= 3) {
      const [o, tip, loc] = pts
      paths.push([
        s.annotationType?.value === k.AnnotationType.Diameter.value ? V.sub(V.mul(o, 2), tip) : o,
        tip,
        loc,
      ])
    }
    const value = s.numericValue,
      text =
        g.plainText ||
        (g instanceof m.r.DimAngular
          ? numberText((value * 180) / Math.PI) + '°'
          : (s.annotationType?.value === k.AnnotationType.Diameter.value ? 'Ø' : 'R') +
            numberText(value))
    return {
      points: [],
      paths,
      meshes: [],
      labels: pts.length ? [{ p: pts.at(-1), text }] : [],
      partial: false,
    }
  })
}
