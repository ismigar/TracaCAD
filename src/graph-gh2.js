import {requireColour} from './gh2-colour-space.js'
import { literal } from './gh2-values.js'
import { unitPinValue } from './gh2-cities.js'
import { graphPaper } from './gh2-functions.js'
import { registerGH2Views } from './gh2-views.js'
import { owned } from './model.js'
import { scalarAt } from './gh2-fields.js'
import { plane, shape } from './graph-gh2-geometry.js'
// Components whose GH2 input/output semantics differ from the installed GH1 graph operators.
export function registerGrasshopper2Components(def) {
  registerGH2Views(def)
  def(
    'gh2GraphPaper',
    'Paper mil·limetrat',
    'Grasshopper 2',
    ['Rectangle', 'Domini', 'Imatge', 'Funcions'],
    ['Corbes del gràfic'],
    [],
    graphPaper,
    { listInputs: [3], listOutputs: [0] },
  )
  def('gh2Cluster', 'Clúster GH2', 'Grasshopper 2', [], [], [], () => {
    throw Error('El clúster GH2 no conté una definició calculable.')
  })
  def(
    'gh2FieldCircle',
    'Cercle de radi variable',
    'Grasshopper 2',
    ['Pla', 'Radi'],
    ['Cercle'],
    [],
    ([base, f]) => {
      const pl = plane(base),
        radius = scalarAt(f, pl.origin)
      if (!(radius > 0)) throw Error('El radi calculat pel camp ha de ser positiu.')
      return [shape('Circle', [pl.origin, radius], pl)]
    },
  )
  for (const [type, label] of [
    ['gh2Panel', 'Panell de dades GH2'],
    ['gh2Data', 'Paràmetre GH2'],
    ['gh2Value', 'Valor GH2'],
    ['gh2Text', 'Text GH2'],
  ])
    def(type, label, 'Grasshopper 2', ['Dades'], ['Dades'], [], ([v], p) => {
      if (v?.kind === 'unavailable') throw Error(v.reason)
      if (p.gh2Class === 'Grasshopper2.Parameters.Standard.UnitSystemPin') return [unitPinValue(v, p.model)]
      if (v?.kind === 'gh2Tube') {
        const { height, radius1, radius2, wall, plane: pl } = v,
          k = p.kernel ?? p.model?.r
        if (!k || !height || Math.min(radius1, radius2) < 0 || Math.max(radius1, radius2) <= 0)
          throw Error('Cal un nucli de geometria i radis vàlids per reconstruir el tub.')
        const capped = wall === 'solid' || wall >= Math.max(radius1, radius2)
        if (wall !== 0 && !capped) throw Error('El tub de paret interior no admet conversió Brep.')
        return [
          owned((t) => {
            const at = (r, h) => pl.origin.map((x, i) => x + pl.x[i] * r + pl.n[i] * h)
            const side = t(new k.LineCurve(at(radius1, 0), at(radius2, height))),
              axis = t(new k.Line(pl.origin, at(0, height)))
            const surface = t(k.RevSurface.create(side, axis, 0, 2 * Math.PI)),
              brep = surface && t(k.Brep.createFromRevSurface(surface, capped, capped))
            if (!brep?.isValid) throw Error('El nucli no ha pogut crear el tub GH2.')
            return { ...v, kind: 'shape', gh2Type: 'tube', op: 'Native', args: [brep.encode()] }
          }),
        ]
      }
      if (p.gh2Class?.endsWith('.ColourParameter')) {
        const c = typeof v === 'string' ? literal(v) : v
        return [requireColour(c)]
      }
      return [v]
    })
  for (const [i, last] of ['X', 'Y', 'Z'].entries())
    def(
      'gh2Unit' + last,
      'Vector ' + last + ' GH2',
      'Grasshopper 2',
      ['Magnitud'],
      ['Vector'],
      [1],
      ([n]) => {
        if (!Number.isFinite(n)) throw Error('Cal una magnitud numèrica.')
        return [{ kind: 'vector', v: [0, 1, 2].map((k) => (i === k ? n : 0)) }]
      },
    )
  def(
    'gh2Circle2Pt',
    'Cercle per dos punts GH2',
    'Grasshopper 2',
    ['Pla', 'Primer punt', 'Punt oposat'],
    ['Cercle'],
    [],
    ([p, a, b]) => {
      const pt = (v) => v?.p ?? (Array.isArray(v) ? v : undefined)
      const origin = p?.origin,
        x = p?.x ?? p?.xAxis,
        y = p?.y ?? p?.yAxis
      const u = pt(a),
        v = pt(b)
      if (
        ![origin, x, y, u, v].every(
          (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
        )
      )
        throw Error('Cal un pla i dos punts.')
      const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
      const dist = (w) => Math.abs(w.reduce((d, c, i) => d + (c - origin[i]) * n[i], 0))
      if (dist(u) > 1e-8 || dist(v) > 1e-8)
        throw Error('La conversió GH2 de dos punts fora del pla no està implementada.')
      const c = u.map((val, i) => (val + v[i]) / 2),
        radius = Math.hypot(...u.map((val, i) => (val - v[i]) / 2))
      if (!radius) throw Error('Els extrems del diàmetre coincideixen.')
      return [
        { kind: 'shape', op: 'Circle', args: [c, radius], plane: { kind: 'plane', origin: c, x, y, n } },
      ]
    },
  )
}
