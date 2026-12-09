import { V } from './math.js'
import { nativePlane, owned } from './model.js'
import { joinCurves } from './cad-tools.js'

const p = (label) => ({ type: 'point', label }),
  amount = { type: 'pointOrNumber', label: 'Factor o segon punt de referència' }
const alignPoint = {
  type: 'point',
  label: 'Punt d’alineació o Retorn per usar la caixa conjunta',
  optional: true,
}
const alignModes = ['Top', 'Bottom', 'Left', 'Right', 'HorizCenter', 'VertCenter', 'Concentric']
export const extraEditCommands = {
  Align: [
    'Alinea objectes',
    'Transformació',
    [
      { type: 'text', label: 'Top, Bottom, Left, Right, HorizCenter, VertCenter o Concentric' },
      alignPoint,
    ],
    1,
  ],
  ...Object.fromEntries(
    alignModes.map((k, i) => [
      'Align' + k,
      [
        [
          'Alinea a dalt',
          'Alinea a baix',
          'Alinea a l’esquerra',
          'Alinea a la dreta',
          'Centra horitzontalment',
          'Centra verticalment',
          'Alinea els centres',
        ][i],
        'Transformació',
        [alignPoint],
        1,
      ],
    ]),
  ),
  Rotate3D: [
    'Gira sobre un eix 3D',
    'Transformació',
    [
      p('Inici de l’eix'),
      p('Final de l’eix'),
      { type: 'number', label: 'Angle en graus', measure: 'factor' },
    ],
    1,
  ],
  MirrorCopy: ['Simetria amb còpia', 'Transformació', [p('Inici de l’eix'), p('Final de l’eix')], 1],
  MirrorThreePoint: [
    'Simetria per tres punts amb còpia',
    'Transformació',
    [p('Primer punt del pla'), p('Segon punt'), p('Tercer punt')],
    1,
  ],
  Scale1D: [
    'Escala en una direcció',
    'Transformació',
    [p('Origen'), p('Direcció de referència'), amount],
    1,
  ],
  Scale2D: [
    'Escala al pla',
    'Transformació',
    [p('Origen'), { type: 'number', label: 'Factor d’escala', measure: 'factor' }],
    1,
  ],
  MoveVertical: [
    'Mou verticalment',
    'Transformació',
    [p('Punt base'), { type: 'number', label: 'Desplaçament', measure: 'height' }],
    1,
  ],
  JoinCopy: ['Uneix corbes amb còpia', 'Edició', [], 2],
  ExtrudeOpen: [
    'Extrusió sense tapes',
    'Superfícies',
    [{ type: 'number', label: 'Alçada', measure: 'height' }],
    1,
  ],
  PlanarSrf: ['Superfície plana des de corba', 'Superfícies', [], 1],
}
function unit(v) {
  const l = Math.hypot(...v)
  if (!(l > 1e-10)) throw Error('La referència necessita dos punts diferents.')
  return V.mul(v, 1 / l)
}
function planeForCurve(curve, r, own) {
  if (!curve.isPlanar()) throw Error('Cal una corba plana.')
  const n = own(curve.toNurbsCurve()),
    pts = own(n.points()),
    p0 = curve.pointAtStart
  let x, normal
  for (let i = 0; i < pts.count; i++) {
    const [a, b, c, w] = pts.get(i),
      v = V.sub([a / w, b / w, c / w], p0)
    if (!x) {
      if (Math.hypot(...v) > 1e-9) x = unit(v)
      continue
    }
    const cross = V.cross(x, v)
    if (Math.hypot(...cross) > 1e-9) {
      normal = unit(cross)
      break
    }
  }
  if (!normal) throw Error('La corba és degenerada i no determina cap pla.')
  return nativePlane({ x, y: V.cross(normal, x), n: normal }, p0)
}
function alignObjects(m, cmd, ids, args, axes) {
  const mode =
    cmd === 'Align'
      ? alignModes.find((k) => k.toLowerCase() === String(args[0]).toLowerCase())
      : cmd.slice(5)
  if (!alignModes.includes(mode)) throw Error('Modalitat d’alineació desconeguda.')
  const target = cmd === 'Align' ? args[1] : args[0]
  const xf = m.r.Transform.identity(),
    groups = new Map()
  try {
    for (const [i, axis] of [axes.x, axes.y, axes.n].entries())
      for (let j = 0; j < 3; j++) xf['m' + i + j] = axis[j]
    for (const id of ids)
      m.withObject(id, (g, a, t) => {
        const key = a.getGroupList().at(-1) ?? id,
          local = t(g.duplicate())
        if (!local.transform(xf)) throw Error('No s’ha pogut mesurar la geometria en el pla actiu.')
        const box = t(local.getBoundingBox(true))
        if (!box?.isValid) throw Error('La geometria no té una caixa delimitadora vàlida.')
        const group = groups.get(key) || {
          ids: [],
          min: [Infinity, Infinity],
          max: [-Infinity, -Infinity],
        }
        for (let i = 0; i < 2; i++) {
          group.min[i] = Math.min(group.min[i], box.min[i])
          group.max[i] = Math.max(group.max[i], box.max[i])
        }
        group.ids.push(id)
        groups.set(key, group)
      })
  } finally {
    xf.delete()
  }
  const combined = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] }
  for (const g of groups.values())
    for (let i = 0; i < 2; i++) {
      combined.min[i] = Math.min(combined.min[i], g.min[i])
      combined.max[i] = Math.max(combined.max[i], g.max[i])
    }
  const anchor = (b, i) =>
    ['Bottom', 'Left'].includes(mode)
      ? b.min[i]
      : ['Top', 'Right'].includes(mode)
        ? b.max[i]
        : (b.min[i] + b.max[i]) / 2
  const axesToUse =
    mode === 'Concentric' ? [0, 1] : [['Top', 'Bottom', 'VertCenter'].includes(mode) ? 1 : 0]
  for (const group of groups.values()) {
    let delta = [0, 0, 0]
    for (const i of axesToUse) {
      const axis = i ? axes.y : axes.x
      delta = V.add(
        delta,
        V.mul(axis, (target ? V.dot(target, axis) : anchor(combined, i)) - anchor(group, i)),
      )
    }
    for (const id of group.ids)
      m.withObject(id, (g) => {
        if (!g.translate(delta)) throw Error('No s’ha pogut moure l’objecte.')
      })
  }
  return ids
}
export function executeExtraEdit(m, cmd, ids, args, axes) {
  m.editable(ids)
  const r = m.r,
    [a, b, c] = args
  if (cmd.startsWith('Align')) return alignObjects(m, cmd, ids, args, axes)
  if (cmd === 'Rotate3D') return m.modify('Rotate', ids, [a, c], { ...axes, n: unit(V.sub(b, a)) })
  if (cmd === 'JoinCopy') return joinCurves(m, ids, true, true)
  if (cmd === 'MoveVertical') return m.modify('Move', ids, [a, V.add(a, V.mul(axes.n, b))], axes)
  if (cmd === 'PlanarSrf' && ids.length !== 1)
    throw Error('Selecciona una única corba plana tancada per crear-ne la superfície.')
  if (cmd === 'PlanarSrf' || cmd === 'ExtrudeOpen')
    return ids.map((id) =>
      m.withObject(id, (g, attr, t) => {
        if (!(g instanceof r.Curve)) throw Error('Selecciona una corba.')
        if (cmd === 'PlanarSrf') {
          if (!g.isClosed) throw Error('La corba ha d’estar tancada.')
          const brep = t(r.Brep.createTrimmedPlane(planeForCurve(g, r, t), g))
          return m.checkId(brep?.isValid && m.objects.addBrep(brep, attr))
        }
        if (!Number.isFinite(a) || Math.abs(a) < 1e-10)
          throw Error('L’alçada ha de ser diferent de zero.')
        if (g.isPlanar()) {
          const sourcePlane = g.isLinear() ? nativePlane(axes, g.pointAtStart) : planeForCurve(g, r, t)
          const parallel = Math.abs(V.dot(sourcePlane.zAxis, axes.n)) > 1 - 1e-9
          const ex = t(
            parallel
              ? r.Extrusion.createWithPlane(g, nativePlane(axes, g.pointAtStart), a, false)
              : r.Extrusion.create(g, a, false),
          )
          if (ex?.isValid) return m.checkId(m.objects.addExtrusion(ex, attr))
        }
        const end = t(g.duplicate())
        end.translate(V.mul(axes.n, a))
        const surface = t(r.NurbsSurface.createRuledSurface(g, end))
        return m.checkId(surface?.isValid && m.objects.addSurface(surface, attr))
      }),
    )
  return owned((t) => {
    const copy = cmd.startsWith('Mirror')
    let xf
    if (copy) {
      const normal =
        cmd === 'MirrorCopy' ? V.cross(V.sub(b, a), axes.n) : V.cross(V.sub(b, a), V.sub(c, a))
      xf = t(r.Transform.mirror(a, unit(normal)))
    } else {
      const axis = cmd === 'Scale1D' ? unit(V.sub(b, a)) : axes.n
      const scale =
        cmd === 'Scale2D' ? b : Array.isArray(c) ? V.dot(V.sub(c, a), axis) / V.dist(a, b) : c
      if (!Number.isFinite(scale) || Math.abs(scale) < 1e-12)
        throw Error('El factor d’escala ha de ser no nul.')
      xf = t(r.Transform.identity())
      for (let i = 0; i < 3; i++) {
        let offset = a[i]
        for (let j = 0; j < 3; j++) {
          const identity = Number(i === j),
            projection = axis[i] * axis[j]
          const factor =
            identity + (scale - 1) * (cmd === 'Scale1D' ? projection : identity - projection)
          xf['m' + i + j] = factor
          offset -= factor * a[j]
        }
        xf['m' + i + '3'] = offset
      }
    }
    return ids.map((id) =>
      m.withObject(id, (g, attr, own) => {
        const target = copy ? own(g.duplicate()) : g
        if (!target.transform(xf)) throw Error('El nucli no pot transformar aquest tipus de geometria.')
        return copy ? m.checkId(m.objects.add(target, attr)) : id
      }),
    )
  })
}
