import { V } from './math.js'
import { nativePlane } from './model.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { closestCurveLocation } from './graph-curves.js'

const rail = { type: 'object', label: 'Clica la corba que fa de trajectòria' },
  point = (label) => ({ type: 'point', label })
const command = (label, args) => [label, 'Superfícies', args, 1]
export const railCommands = {}
for (const from of ['Profile', 'Surface'])
  for (const solid of [false, true])
    for (const sub of [false, true]) {
      const id = from + 'AlongRail' + (solid ? 'Solid' : 'Open') + (sub ? 'Between' : '')
      railCommands[id] = command(
        'Extrusió ' +
          (from === 'Profile' ? 'de corba' : 'de superfície') +
          (solid ? ' tapada' : ' oberta') +
          (sub ? ' per tram' : ' per trajectòria'),
        [rail, ...(sub ? [point('Inici del tram al rail'), point('Final del tram al rail')] : [])],
      )
    }
railCommands.SurfaceAlongRailDelete = command('Extrusió de superfície per trajectòria amb substitució', [
  rail,
])
for (const cmd of ['ProfileToPointOpen', 'ProfileToPointSolid', 'SurfaceToPointSolid'])
  railCommands[cmd] = command(
    'Extrusió ' +
      (cmd.startsWith('Profile') ? 'de corba' : 'de superfície') +
      ' fins a un punt' +
      (cmd.endsWith('Solid') ? ' tapada' : ''),
    [point('Vèrtex de convergència')],
  )
export const railVariants = {
  'extrudesrfalongcrv pause deleteinput=yes': 'SurfaceAlongRailDelete',
  'extrudecrvtopoint pause solid=no': 'ProfileToPointOpen',
  'extrudecrvtopoint pause solid=yes': 'ProfileToPointSolid',
  'extrudesrftopoint pause solid=yes': 'SurfaceToPointSolid',
}
for (const [word, type] of [
  ['extrudesrfalongcrv', 'Surface'],
  ['extrudecrvalongcrv', 'Profile'],
])
  for (const cap of [true, false])
    for (const sub of [true, false]) {
      const ss = 'solid=' + (cap ? 'yes' : 'no'),
        rr = 'subcurve=' + (sub ? 'yes' : 'no'),
        id = type + 'AlongRail' + (cap ? 'Solid' : 'Open') + (sub ? 'Between' : '')
      railVariants[word + ' pause ' + ss + ' ' + rr] = id
      railVariants[word + ' pause ' + rr + ' ' + ss] = id
    }
function profilePlane(m, g, keep) {
  if (!g.isPlanar(m.settings.modelAbsoluteTolerance))
    throw Error('Cal un perfil pla per formar la tapa.')
  const cv = keep(keep(g.toNurbsCurve()).points()),
    o = g.pointAtStart
  let x
  for (let i = 0; i < cv.count; i++) {
    const p = cv.get(i),
      v = V.sub(
        p.slice(0, 3).map((k) => k / p[3]),
        o,
      )
    if (!x) {
      if (Math.hypot(...v) > 1e-10) x = V.unit(v)
      continue
    }
    const n = V.cross(x, v)
    if (Math.hypot(...n) > 1e-10) {
      const unit = V.unit(n)
      return nativePlane({ x, y: V.cross(unit, x), n: unit }, o)
    }
  }
  throw Error('El perfil no conté tres punts no alineats.')
}
function closedProfile(m, g, t) {
  const base = t(m.r.Brep.createTrimmedPlane(profilePlane(m, g, t), g))
  if (!base?.isValid) throw Error('El perfil no forma una regió plana vàlida.')
  return base
}
function surfaceFace(m, g, t) {
  const b =
    g instanceof m.r.Brep
      ? g
      : g instanceof m.r.Extrusion
        ? t(g.toBrep(true))
        : g instanceof m.r.Surface
          ? t(m.r.Brep.createFromSurface(g))
          : null
  if (!b || t(b.faces()).count !== 1) throw Error('Selecciona superfícies independents d’una cara.')
  return b
}
function checked(shape) {
  if (!shape?.isValid) throw Error('El nucli no ha produït una superfície vàlida.')
  return shape
}
function tensor(m, curve, path, tip, keep) {
  const u = keep(curve.toNurbsCurve()),
    ucv = keep(u.points()),
    v = path && keep(path.toNurbsCurve()),
    vcv = v && keep(v.points())
  const surface = keep(
      m.r.NurbsSurface.create(
        3,
        u.isRational || !!v?.isRational,
        u.order,
        v?.order || 2,
        ucv.count,
        vcv?.count || 2,
      ),
    ),
    control = keep(surface.points())
  const uk = keep(surface.knotsU()),
    vk = keep(surface.knotsV())
  const knots = keep(u.knots())
  for (let i = 0; i < uk.count; i++) uk.set(i, knots.get(i))
  if (v) {
    const kv = keep(v.knots())
    for (let i = 0; i < vk.count; i++) vk.set(i, kv.get(i))
  } else vk.createUniformKnots(1)
  const base = path?.pointAtStart
  for (let i = 0; i < ucv.count; i++) {
    const cp = ucv.get(i),
      w = cp[3],
      p = cp.slice(0, 3).map((q) => q / w)
    for (let j = 0; j < (vcv?.count || 2); j++) {
      const rp = vcv?.get(j),
        weight = w * (rp ? rp[3] : 1)
      const at = rp
        ? V.add(
            p,
            V.sub(
              rp.slice(0, 3).map((q) => q / rp[3]),
              base,
            ),
          )
        : j
          ? tip
          : p
      control.set(i, j, [...V.mul(at, weight), weight])
    }
  }
  return checked(surface)
}
function cone(m, base, tip, t) {
  const brep = toNewKernel(m, base, t),
    faces = t(brep.faces),
    face = t(faces.get(0)),
    edges = t(brep.edges),
    loops = t(face.loops)
  if (loops.count !== 1)
    throw Error('La convergència a un sol vèrtex requereix un contorn exterior sense forats.')
  const apex = t(t(brep.vertices).add(new m.subdKernel.Point3d(...tip), 0)),
    loop = t(loops.get(0)),
    trims = t(loop.trims)
  const edgeRefs = []
  for (let i = 0; i < trims.count; i++) {
    const tr = t(trims.get(i))
    edgeRefs.push([t(tr.edge).edgeIndex, !tr.isReversed()])
  }
  for (const [i, rev] of edgeRefs)
    if (!t(faces.addConeFace(apex, t(edges.get(i)), rev)))
      throw Error('No s’ha pogut unir el vèrtex i la vora de la cara.')
  brep.setTolerancesBoxesAndFlags(true, true, true, true, true, true, true, true)
  brep.compact()
  if (!brep.isSolid || !brep.isValid) throw Error('El vèrtex i el perfil no defineixen un sòlid.')
  if (brep.solidOrientation?.value === m.subdKernel.BrepSolidOrientation?.Inward?.value) brep.flip()
  return toEditorKernel(m, brep, t)
}
function trimPath(path, a, b, keep) {
  const u = closestCurveLocation(path, a)[1],
    v = closestCurveLocation(path, b)[1]
  if (Math.abs(v - u) <= Math.abs(path.domain[1] - path.domain[0]) * 1e-12)
    throw Error('Calen dues posicions diferents al rail.')
  const part = keep(path.trim(Math.min(u, v), Math.max(u, v)))
  if (!part) throw Error('Tram de trajectòria invàlid.')
  if (u > v && !part.reverse()) throw Error('No s’ha pogut invertir el tram de la trajectòria.')
  return part
}
export function executeRail(m, cmd, ids, args) {
  m.editable(ids)
  const rail = cmd.includes('AlongRail'),
    solid = cmd.includes('Solid') || cmd.endsWith('Delete'),
    profile = cmd.startsWith('Profile')
  function run(trajectory) {
    const out = ids.map((id) =>
      m.withObject(id, (g, a, t) => {
        let result
        if (profile) {
          if (!(g instanceof m.r.Curve)) throw Error('Selecciona corbes de perfil.')
          if (solid && g.isClosed && g.isPlanar(m.settings.modelAbsoluteTolerance)) {
            const cap = closedProfile(m, g, t)
            result = rail
              ? t(t(t(cap.faces()).get(0)).createExtrusion(trajectory, true))
              : cone(m, cap, args[0], t)
            if (!result?.isSolid) throw Error('No s’ha pogut tancar l’extrusió del perfil.')
          } else result = tensor(m, g, trajectory, args[0], t)
        } else {
          const base = surfaceFace(m, g, t)
          result = rail
            ? t(t(t(base.faces()).get(0)).createExtrusion(trajectory, solid))
            : cone(m, base, args[0], t)
          if (solid && !result?.isSolid)
            throw Error('La trajectòria no forma un sòlid amb aquesta superfície.')
        }
        return m.checkId(m.objects.add(checked(result), t(m.attr(railCommands[cmd][0]))))
      }),
    )
    if (cmd.endsWith('Delete')) m.remove(ids)
    return out
  }
  if (!rail) return run(null)
  return m.withObject(args[0], (p, a, t) => {
    if (!(p instanceof m.r.Curve)) throw Error('El rail ha de ser una corba.')
    return run(cmd.endsWith('Between') ? trimPath(p, args[1], args[2], t) : p)
  })
}
