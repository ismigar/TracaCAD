import { readMatchingLoftProfiles, normalSectionNet } from './cad-loft-compat.js'
import { sewGoldBreps } from './gold-brep-topology.js'
import { recordSurfaces } from './surface-history.js'
import { loftHistoryInputs, validNativeLoftArgs } from './cad-nurbs-history3dm.js'
import { V } from './math.js'
import { owned } from './model.js'
import { axisDefinition, decompose, gridSurface } from './cad-network-surfaces.js'
import { nearestSurface, interpolation } from './cad-curve-edit.js'
import { curveLengthMap, closestCurveLocation } from './graph-curves.js'
import { asBoundary, curveIntersections, planeCurve } from './cad-intersections.js'
import { readTopology } from './cad-brep-topology.js'
import { toEditorKernel, toNewKernel } from './cad-kernel-bridge.js'
import { adaptiveCurve, unitDir, writeShape } from './cad-construction17.js'
const pt = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', label, measure: 'height' }),
  obj = (label) => ({ type: 'object', label }),
  hit = (label) => ({ type: 'hit', label, facePick: true }),
  curves = { type: 'objects', label: 'Selecciona les corbes de secció en ordre i prem Retorn' },
  points = { type: 'polyline', label: 'Punts sobre la superfície · Retorn en acabar', minimum: 2 },
  tool = (label, s = [], min = 0) => [label, 'Superfícies', s, min]
export const surfaces17 = {
  LoftSections: tool('Loft a través de les seccions', [], 2),
  SweepOneRail: tool('Escombratge sobre una guia', [obj('Guia'), curves]),
  SweepTwoRails: tool('Escombratge entre dues guies', [obj('Primera guia'), obj('Segona guia'), curves]),
  NetworkSrf: tool('Superfície per xarxa de corbes', [], 4),
  Fin: tool('Aleta normal sobre la superfície', [
    obj('Corba de base'),
    hit('Superfície de base'),
    n('Alçada'),
  ]),
  OffsetNormal: tool('Corba a distància normal de la superfície', [
    obj('Corba de base'),
    hit('Superfície de base'),
    n('Distància'),
  ]),
  OffsetCrvOnSrf: tool('Corba paral·lela a sobre la superfície', [
    obj('Corba de base'),
    hit('Clica el costat de desplaçament sobre la superfície'),
    n('Distància'),
  ]),
  InterpCrvOnSrf: tool('Corba interpolada sobre una superfície', [
    hit('Superfície per dibuixar'),
    points,
  ]),
  ShortPath: tool('Camí geodèsic sobre la superfície', [
    hit('Superfície de suport'),
    pt('Primer punt'),
    pt('Darrer punt'),
  ]),
  OffsetSrf: tool('Superfície equidistant', [n('Distància normal')], 1),
  TweenSurfaces: tool('Superfícies intermèdies', [n('Nombre de superfícies')], 2),
  CreateUVCrv: tool('Aplana les vores al domini UV', [], 1),
  ApplyCrv: tool('Aplica corbes UV sobre la superfície', [hit('Superfície receptora')], 1),
  DupEdgePicked: tool('Duplica una aresta exacta', [hit('Clica l’aresta')]),
  DupBorderNative: tool('Duplica les vores obertes', [], 1),
  ExtractWireframe: tool('Extreu les arestes i isocorbes', [], 1),
  ShrinkTrimmedSrfToEdge: tool('Ajusta el domini als retalls', [], 1),
}
export const surfaceVariants17 = {
  loft: 'LoftSections',
  sweep1: 'SweepOneRail',
  sweep2: 'SweepTwoRails',
  dupedge: 'DupEdgePicked',
  dupborder: 'DupBorderNative',
}
export function surfaceOption17(cmd, s) {
  if (!Object.hasOwn(surfaces17, cmd) || !s.includes('=')) return null
  const [k, v] = s
    .toLowerCase()
    .split('=')
    .map((x) => x.replace(/^_/, ''))
  if (
    (cmd === 'Fin' && k === 'direction' && ['normal', 'tangent'].includes(v)) ||
    (cmd === 'OffsetSrf' && k === 'solid' && v === 'no') ||
    (['OffsetSrf', 'OffsetNormal', 'OffsetCrvOnSrf'].includes(cmd) &&
      k === 'flip' &&
      ['yes', 'no'].includes(v)) ||
    (cmd === 'LoftSections' && k === 'style' && ['normal', 'straight', 'loose'].includes(v))
  )
    return { key: k, value: v }
  throw Error('Opció de superfície no admesa.')
}
const A = V.add,
  S = V.sub,
  M = V.mul,
  D = V.dot,
  L = (v) => Math.hypot(...v),
  lerp = (a, b, u) => A(a, M(S(b, a), u)),
  xyz = (p) => [p.X, p.Y, p.Z],
  rng = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)),
  val = (d, u) => d[0] + u * (d[1] - d[0])
export function objectAt(m, id, t) {
  const ob = t(m.objects.findId(id))
  if (!ob) throw Error('Referència geomètrica absent.')
  return { g: t(ob.geometry()), a: t(ob.attributes()) }
}
export function surfaceAt(m, g, t, face = 0) {
  if (g instanceof m.r.Surface) return g
  const b = asBoundary(m, g, t)
  if (!b) throw Error('Selecciona una superfície.')
  const fs = t(b.faces())
  if (face == null && fs.count !== 1) throw Error('Clica una cara concreta de la polisuperfície.')
  if ((face ?? 0) >= fs.count) throw Error('Índex de cara invàlid.')
  return t(fs.get(face ?? 0))
}
export function curveAt(m, id, t) {
  const z = objectAt(m, id, t).g
  if (!(z instanceof m.r.Curve)) throw Error('Cal una corba.')
  return z
}
function normalized(m, curve, t) {
  const c = t(curve.toNurbsCurve())
  if (!c) throw Error('La corba no es pot expressar com a NURBS.')
  c.domain = [0, 1]
  return c
}
export function loftNurbs(m, sections, t, style = 'normal') {
  if (sections.length < 2 || sections.length > 160)
    throw Error('El loft necessita entre 2 i 160 seccions ordenades.')
  const r = m.r,
    curves = sections.map((c) => normalized(m, c, t)),
    degree = Math.max(...curves.map((c) => c.degree))
  for (const c of curves) {
    if (c.degree < degree && !c.increaseDegree(degree))
      throw Error('No s’han pogut fer compatibles els graus.')
    c.domain = [0, 1]
  }
  const vectors = curves.map((c) => t(c.knots())),
    values = [...new Set(vectors.flatMap((k) => k.toList()).map((x) => Math.round(x * 1e10) / 1e10))]
      .filter((x) => x > 1e-9 && x < 1 - 1e-9)
      .sort((a, b) => a - b)
  for (const v of values) {
    const count = (k) => k.toList().filter((x) => Math.abs(x - v) < 2e-9).length,
      max = Math.max(...vectors.map(count))
    for (const k of vectors)
      if (count(k) < max && !k.insertKnot(v, max)) throw Error('Vectors de nusos incompatibles.')
  }
  const cv = curves.map((c) => t(c.points())),
    U = cv[0].count,
    Vn = curves.length
  if (cv.some((c) => c.count !== U) || U * Vn > 100000)
    throw Error('Les corbes necessiten massa controls o costures compatibles.')
  const Vv = axisDefinition(r, Vn, style === 'straight' ? 1 : 3, false, style !== 'loose', t),
    s = t(
      r.NurbsSurface.create(
        3,
        curves.some((c) => c.isRational),
        degree + 1,
        Vv.degree + 1,
        U,
        Vn,
      ),
    ),
    ku = t(s.knotsU()),
    kv = t(s.knotsV()),
    cp = t(s.points()),
    solve = style === 'loose' ? (a) => a : decompose(Vv.matrix)
  vectors[0].toList().forEach((v, i) => ku.set(i, v))
  Vv.knots.forEach((v, i) => kv.set(i, v))
  for (let i = 0; i < U; i++) {
    const vs = solve(cv.map((c) => c.get(i)))
    for (let j = 0; j < Vn; j++) {
      if (vs[j][3] < 1e-12) throw Error('La interpolació ha produït un pes de control no positiu.')
      cp.set(i, j, vs[j])
    }
  }
  s.setDomain(0, [0, 1])
  s.setDomain(1, [0, 1])
  if (!s.isValid) throw Error('El nucli no ha validat el loft.')
  return s
}
function rotate(v, axis, ang) {
  const c = Math.cos(ang),
    s = Math.sin(ang)
  return A(A(M(v, c), M(V.cross(axis, v), s)), M(axis, D(axis, v) * (1 - c)))
}
export function frameOnCurve(c, u, up, previous = null) {
  const p = c.pointAt(u),
    n = unitDir(c.tangentAt(u))
  let x
  if (previous) {
    const w = V.cross(previous.n, n),
      s = L(w),
      d = Math.max(-1, Math.min(1, D(previous.n, n)))
    if (d < -0.999999) throw Error('La guia conté una inversió de tangent.')
    x = s < 1e-12 ? previous.x : rotate(previous.x, M(w, 1 / s), Math.atan2(s, d))
  } else {
    let v = Math.abs(D(up, n)) > 0.95 ? (Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]) : up
    x = unitDir(S(v, M(n, D(v, n))))
  }
  x = unitDir(S(x, M(n, D(x, n))))
  return { o: p, n, x, y: V.cross(n, x) }
}
export function transformBetween(r, a, b, t, sy = 1, sx = 1) {
  const x = t(r.Transform.identity()),
    AA = [a.x, a.y, a.n],
    BB = [M(b.x, sx), M(b.y, sy), b.n]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) x['m' + i + j] = BB.reduce((s, v, k) => s + v[i] * AA[k][j], 0)
    x['m' + i + '3'] = b.o[i] - D([x['m' + i + '0'], x['m' + i + '1'], x['m' + i + '2']], a.o)
  }
  return x
}
export function sweepSurface(m, rails, profiles, up, t) {
  if (!profiles.length) throw Error('Afegeix una secció.')
  const a = rails[0],
    b = rails[1],
    maps = rails.map((c) => curveLengthMap(c)),
    kn = m.settings.modelAbsoluteTolerance,
    frame = (f, prev) => {
      const at = maps[0].parameter(f * maps[0].total),
        fr = frameOnCurve(a, at, up, prev)
      if (b) {
        const p = b.pointAt(maps[1].parameter(f * maps[1].total)),
          v = S(p, fr.o)
        fr.width = L(v)
        fr.x = unitDir(S(v, M(fr.n, D(v, fr.n))))
        fr.y = V.cross(fr.n, fr.x)
      }
      return fr
    }
  const shapeStations = profiles
    .map((c, i) => {
      const ps = rng(21, (j) => c.pointAt(val(c.domain, j / 20))),
        center = M(ps.reduce(A, [0, 0, 0]), 1 / ps.length),
        tu = closestCurveLocation(a, center)[1],
        s = maps[0].lengthAt(tu) / maps[0].total
      return { c, s, base: frame(s) }
    })
    .sort((l, r) => l.s - r.s)
  if (shapeStations.some((p, i) => i && p.s - shapeStations[i - 1].s < 1e-6))
    throw Error('Les seccions coincideixen sobre la guia.')
  const curveAt = (f, fr, st) => {
    const z = t(st.c.duplicate()),
      scale = b ? fr.width / st.base.width : 1
    if (!z.transform(transformBetween(m.r, st.base, fr, t, 1, scale)))
      throw Error('La secció no admet la transformació.')
    return z
  }
  for (const count of [5, 9, 17, 33, 65]) {
    let prev = null
    const rows = rng(count, (j) => {
      const f = j / (count - 1),
        fr = frame(f, prev)
      prev = fr
      const idx = shapeStations.findIndex((p) => p.s >= f)
      if (idx <= 0) return curveAt(f, fr, idx === 0 ? shapeStations[0] : shapeStations.at(-1))
      const st = shapeStations[idx],
        before = shapeStations[idx - 1],
        x = (f - before.s) / (st.s - before.s),
        net = loftNurbs(m, [curveAt(f, fr, before), curveAt(f, fr, st)], t, 'straight')
      return t(net.isoCurve(0, x))
    })
    const surface = loftNurbs(m, rows, t)
    if (profiles.length > 1) return surface
    let ok = true
    prev = null
    for (let j = 0; j < (count - 1) * 2 && ok; j++) {
      const f = (j + 0.5) / ((count - 1) * 2),
        fr = frame(f, prev)
      prev = fr
      const z = curveAt(f, fr, shapeStations[0])
      for (const u of [0, 0.25, 0.5, 0.75, 1])
        if (V.dist(z.pointAt(val(z.domain, u)), surface.pointAt(u, f)) > kn) {
          ok = false
          break
        }
    }
    if (ok) return surface
  }
  throw Error('L’escombratge supera la tolerància de la guia.')
}
function tensor(m, fn, t, checks = true) {
  const tol = m.settings.modelAbsoluteTolerance
  for (const N of [5, 9, 17, 33, 57]) {
    const p = rng(N, (i) => rng(N, (j) => fn(i / (N - 1), j / (N - 1)))).flat(),
      s = gridSurface(m.r, N, N, p, {}, true, t)
    s.setDomain(0, [0, 1])
    s.setDomain(1, [0, 1])
    if (!checks) return s
    let ok = true
    for (let i = 0; i < N - 1 && ok; i++)
      for (let j = 0; j < N - 1 && ok; j++) {
        const u = (i + 0.5) / (N - 1),
          v = (j + 0.5) / (N - 1)
        if (V.dist(s.pointAt(u, v), fn(u, v)) > tol * 0.75) ok = false
      }
    if (ok) return s
  }
  throw Error('La superfície excedeix la tolerància i el límit de mostres.')
}
function network(m, ids, t) {
  const cs = ids.map((i) => curveAt(m, i, t)),
    tol = m.settings.modelAbsoluteTolerance
  if (cs.length > 30) throw Error('La xarxa supera 30 guies.')
  const hits = cs.map(() => new Map())
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const h = curveIntersections(cs[i], cs[j], tol)
      if (h.length > 1) throw Error('Dues guies de la xarxa es tallen diverses vegades.')
      if (h.length) {
        hits[i].set(j, h[0])
        hits[j].set(i, { ...h[0], u: h[0].v, v: h[0].u })
      }
    }
  const a = [0, ...cs.map((_, j) => j).filter((j) => j && !hits[0].has(j))],
    b = [...hits[0].keys()]
  if (
    Math.min(a.length, b.length) < 2 ||
    a.some((i) => hits[i].size !== b.length) ||
    b.some((j) => hits[j].size !== a.length)
  )
    throw Error('Calen dues famílies de guies amb una intersecció a cada encreuament.')
  a.sort((i, j) => hits[b[0]].get(i).u - hits[b[0]].get(j).u)
  b.sort((i, j) => hits[a[0]].get(i).u - hits[a[0]].get(j).u)
  const interpolate = (values, f) => {
      const u = f * (values.length - 1),
        i = Math.min(values.length - 2, Math.floor(u))
      return at(values[i], values[i + 1], u - i)
    },
    piece = (c, values, f) =>
      c.pointAt(
        interpolate(
          values.map((x) => [x]),
          f,
        )[0],
      )
  const guides = (from, to, u, v) =>
    interpolate(
      from.map((i) =>
        piece(
          cs[i],
          to.map((j) => hits[i].get(j).u),
          v,
        ),
      ),
      u,
    )
  const fn = (u, v) =>
    S(
      A(guides(a, b, u, v), guides(b, a, v, u)),
      interpolate(
        a.map((i) =>
          interpolate(
            b.map((j) => hits[i].get(j).p),
            v,
          ),
        ),
        u,
      ),
    )
  return tensor(m, fn, t)
}
const at = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u)
function oneSurface(m, id, t) {
  const g = objectAt(m, id, t).g
  return surfaceAt(m, g, t, null)
}
function onSurface(m, h, t) {
  return surfaceAt(m, objectAt(m, h.id, t).g, t, h.face)
}
function uv(s, p) {
  const z = nearestSurface(s, p)
  return [z.u, z.v]
}
function atSurf(s, u, v) {
  return s.pointAt(val(s.domain(0), u), val(s.domain(1), v))
}
function matchingNormalLoft(m,profiles,t) {
  const curves=profiles.map(c=>normalized(m,c,t))
  const inputs=readMatchingLoftProfiles(curves,t)
  if(!inputs) return null
  const net=normalSectionNet(inputs)
  // Rhino's U axis runs through the sections and V along each profile.
  const s=t(m.r.NurbsSurface.create(3,false,4,curves[0].degree+1,profiles.length+2,net.rows.length))
  const ku=t(s.knotsU()),kv=t(s.knotsV()),cv=t(s.points())
  net.knots.forEach((v,i)=>ku.set(i,v))
  t(curves[0].knots()).toList().forEach((v,i)=>kv.set(i,v))
  net.rows.forEach((row,i)=>row.forEach((v,j)=>cv.set(j,i,v)))
  if(!s.isValid) throw Error('El nucli no ha validat el Loft Normal compartit amb Rhino.')
  return s
}
function nativeLoftGeometry(m,ids,style,t) {
  const profiles=ids.map(id=>curveAt(m,id,t))
  if(style!=='straight'||profiles.length===2) {
    const s=profiles.length>2 ? matchingNormalLoft(m,profiles,t) : loftNurbs(m,profiles,t,style)
    if(!s) throw Error('Els perfils no admeten el Loft Normal compartit amb Rhino.')
    return t(m.r.Brep.createFromSurface(s))
  }
  const k=m.subdKernel
  if(!k) throw Error('Cal carregar el nucli 3DM per unir els trams del Loft Recte amb historial.')
  // Rhino records a single joined B-rep, with faces split at the internal
  // profile kinks. Do not substitute one unsplit surface when replaying it.
  const tol=m.settings.modelAbsoluteTolerance
  const strips=profiles.slice(1).map((next,i)=>{
    const surface=loftNurbs(m,[profiles[i],next],t,'straight')
    return toNewKernel(m,t(m.r.Brep.createFromSurface(surface)),t)
  })
  const joined=sewGoldBreps(k,strips,tol,t)
  if(joined.length!==1||t(joined[0].faces).count!==strips.length)
    throw Error('Els trams no formen un únic Loft Recte amb les vores compartides.')
  return toEditorKernel(m,joined[0],t)
}
export function regenerateLoftHistory(m, record) {
  if(!loftHistoryInputs(m,record.inputs,record.args[0]))
    throw Error('Els perfils editats ja no admeten l’historial de Loft compartit amb Rhino.')
  return owned(t=>{
    const g=nativeLoftGeometry(m,record.inputs,record.args[0],t)
    return m.withObject(record.output,(_,a)=>writeShape(m,record.output,g,a))
  })
}
export function executeSurface17(m, cmd, ids, args, ax, o) {
  return owned((t) => {
    const r = m.r,
      tol = m.settings.modelAbsoluteTolerance,
      store = (g, l = cmd) => {
        if (!g?.isValid) throw Error('No s’ha obtingut cap geometria vàlida.')
        return m.checkId(m.objects.add(g, t(m.attr(l))))
      }
    let g
    const historyArgs=[o.style??'normal']
    const recordLoft=cmd==='LoftSections'&&m.recordHistory&&validNativeLoftArgs(historyArgs,ids.length)&&loftHistoryInputs(m,ids,historyArgs[0])
    if (recordLoft) g=nativeLoftGeometry(m,ids,historyArgs[0],t)
    else if (cmd === 'LoftSections') {
      const profiles=ids.map(id=>curveAt(m,id,t))
      g=(historyArgs[0]==='normal'&&profiles.length>2&&validNativeLoftArgs(historyArgs,profiles.length)
        ? matchingNormalLoft(m,profiles,t) : null) ?? loftNurbs(m,profiles,t,historyArgs[0])
    }
    else if (cmd === 'NetworkSrf') g = network(m, ids, t)
    else if (cmd.startsWith('Sweep'))
      g = sweepSurface(
        m,
        args.slice(0, -1).map((i) => curveAt(m, i, t)),
        args.at(-1).map((i) => curveAt(m, i, t)),
        ax.n,
        t,
      )
    else if (cmd === 'OffsetSrf') {
      return ids.map((id) => {
        const s = oneSurface(m, id, t),
          d = args[0] * (o.flip === 'yes' ? -1 : 1)
        if (!Math.abs(d)) throw Error('Cal una distància no nul·la.')
        const a = s.domain(0),
          b = s.domain(1)
        return store(
          tensor(
            m,
            (u, v) => {
              const U = val(a, u),
                W = val(b, v)
              return A(s.pointAt(U, W), M(s.normalAt(U, W), d))
            },
            t,
          ),
        )
      })
    } else if (cmd === 'TweenSurfaces') {
      if (ids.length !== 2 || !Number.isInteger(args[0]) || args[0] < 1 || args[0] > 100)
        throw Error('Selecciona dues superfícies i indica entre 1 i 100 passos.')
      const [a, b] = ids.map((id) => oneSurface(m, id, t))
      return rng(args[0], (i) =>
        store(tensor(m, (u, v) => lerp(atSurf(a, u, v), atSurf(b, u, v), (i + 1) / (args[0] + 1)), t)),
      )
    } else if (cmd === 'ShrinkTrimmedSrfToEdge') {
      return ids.map((id) => {
        const { g, a } = objectAt(m, id, t),
          b = asBoundary(m, g, t)
        if (!b) throw Error('Cal una superfície retallada.')
        const dup = toNewKernel(m, b, t),
          f = t(dup.faces)
        if (!f.shrinkFaces()) throw Error('El nucli no ha pogut reduir el domini de la superfície.')
        return writeShape(m, id, toEditorKernel(m, dup, t), a)
      })
    } else if (cmd === 'DupEdgePicked') {
      const h = args[0],
        d = readTopology(m, objectAt(m, h.id, t).g, t)
      const arr = d.es.map((e) => toEditorKernel(m, e.c, t)),
        near = arr.map((c, i) => [closestCurveLocation(c, h.p)[2], i]).sort((a, b) => a[0] - b[0])[0]
      return [store(arr[near[1]])]
    } else if (['DupBorderNative', 'CreateUVCrv', 'ExtractWireframe'].includes(cmd)) {
      const out = []
      for (const id of ids) {
        const { g } = objectAt(m, id, t),
          data = readTopology(m, g, t),
          uses = new Map()
        for (const f of data.faces)
          for (const l of f.loops) for (const t of l.trims) uses.set(t.e, 1 + (uses.get(t.e) || 0))
        if (cmd === 'CreateUVCrv') {
          for (const f of data.faces)
            for (const l of f.loops) {
              const p = t(new r.PolyCurve())
              for (const trim of l.trims) {
                const c = toEditorKernel(m, trim.c, t)
                c.changeDimension(3)
                if (!p.appendSegment(c)) throw Error('Les vores UV no es poden unir.')
              }
              out.push(store(p))
            }
        } else {
          const parts = data.es
            .filter((e) => cmd === 'ExtractWireframe' || uses.get(e) === 1)
            .map((e) => toEditorKernel(m, e.c, t))
          if (cmd === 'DupBorderNative') {
            const joined = joinEdges(r, parts, t, tol)
            for (const c of joined) out.push(store(c))
          } else {
            for (const c of parts) out.push(store(c))
            for (const f of data.faces) {
              const s = toEditorKernel(m, f.s, t)
              if (!s.isPlanar(tol))
                for (let dir = 0; dir < 2; dir++) {
                  const D = s.domain(1 - dir)
                  out.push(store(t(s.isoCurve(dir, val(D, 0.5)))))
                }
            }
          }
        }
      }
      if (!out.length) throw Error('No hi ha cap contorn nu.')
      return out
    } else if (cmd === 'ApplyCrv') {
      const s = onSurface(m, args[0], t)
      return ids.map((id) => {
        const c = curveAt(m, id, t)
        return store(
          adaptiveCurve(
            r,
            (u) => {
              const p = c.pointAt(val(c.domain, u))
              return s.pointAt(p[0], p[1])
            },
            t,
            tol,
            Math.max(1, c.spanCount),
          ),
        )
      })
    } else if (cmd === 'ShortPath' || cmd === 'InterpCrvOnSrf') {
      const s = onSurface(m, args[0], t),
        p = cmd === 'ShortPath' ? args.slice(1) : args[1],
        uvs = p.map((q) => uv(s, q))
      let c
      if (cmd === 'ShortPath') {
        let samples = rng(21, (i) => uvs[0].map((v, j) => v + ((uvs[1][j] - v) * i) / 20))
        for (let pass = 0; pass < 80; pass++)
          for (let i = 1; i < samples.length - 1; i++) {
            const left = s.pointAt(...samples[i - 1]),
              right = s.pointAt(...samples[i + 1])
            samples[i] = uv(s, lerp(left, right, 0.5))
          }
        c = interpolation(
          r,
          samples.map((v) => [...v, 0]),
          {},
          t,
        )
      } else
        c = interpolation(
          r,
          uvs.map((v) => [...v, 0]),
          {},
          t,
        )
      g = adaptiveCurve(
        r,
        (u) => {
          const [U, W] = c.pointAt(val(c.domain, u))
          return s.pointAt(U, W)
        },
        t,
        tol,
        Math.max(1, c.spanCount),
      )
    } else {
      const c = curveAt(m, args[0], t),
        s = onSurface(m, args[1], t),
        d = args[2] * (o.flip === 'yes' ? -1 : 1)
      if (Math.abs(d) < 1e-12) throw Error('La distància no pot ser nul·la.')
      const ref = uv(s, args[1].p),
        f = (frac) => {
          const t0 = val(c.domain, frac),
            p = c.pointAt(t0),
            [u, v] = uv(s, p),
            q = s.pointAt(u, v),
            normal = unitDir(s.normalAt(u, v)),
            side = unitDir(V.cross(c.tangentAt(t0), normal))
          if (cmd === 'OffsetCrvOnSrf') {
            if (!s.isPlanar(tol))
              throw Error('El desplaçament intern manté la distància en superfícies planes.')
            const turn = D(S(s.pointAt(...ref), q), side) < 0 ? -1 : 1
            return A(q, M(side, d * turn))
          }
          return A(q, M(cmd === 'Fin' && o.direction === 'tangent' ? side : normal, d))
        },
        far = adaptiveCurve(r, f, t, tol, Math.max(1, c.spanCount))
      g = cmd === 'Fin' ? t(r.NurbsSurface.createRuledSurface(c, far)) : far
    }
    const output=store(g)
    if (recordLoft)
      recordSurfaces(m,'Loft',ids,historyArgs,ax,[output])
    return [output]
  })
}
function joinEdges(r, curves, t, tol) {
  const out = []
  while (curves.length) {
    const chain = [curves.pop()]
    let i
    do {
      i = curves.findIndex(
        (c) =>
          Math.min(
            V.dist(c.pointAtStart, chain.at(-1).pointAtEnd),
            V.dist(c.pointAtEnd, chain.at(-1).pointAtEnd),
          ) <= tol,
      )
      if (i >= 0) {
        const [c] = curves.splice(i, 1)
        if (V.dist(c.pointAtStart, chain.at(-1).pointAtEnd) > tol) c.reverse()
        chain.push(c)
      }
    } while (i >= 0)
    if (chain.length === 1) {
      out.push(chain[0])
      continue
    }
    const joined = t(new r.PolyCurve())
    for (const c of chain) if (!joined.appendSegment(c)) throw Error('No s’han pogut unir les vores.')
    out.push(joined)
  }
  return out
}
