import {requireColour} from './gh2-colour-space.js'
import { literal } from './gh2-values.js'
import { unitPinValue } from './gh2-cities.js'
import { graphPaper } from './gh2-functions.js'
import { registerGH2Views } from './gh2-views.js'
import { owned } from './model.js'
import { scalarAt } from './gh2-fields.js'
import { applyAffine } from './gh2-affine.js'
import { registerOpenMeshComponents } from './graph-gh2-open-mesh.js'
import { resolveGH2Index } from './gh2-indexing.js'
import { curveOperators } from './graph-gh2-curves.js'
import { meshData, meshNormals, pointValue, vectorValue } from './gh2-mesh-data.js'
import { plane, shape } from './graph-gh2-geometry.js'
// Components whose GH2 input/output semantics differ from the installed GH1 graph operators.
export function registerGrasshopper2Components(def) {
  registerGH2Views(def)
  registerOpenMeshComponents(def)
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
  def(
    'gh2Move', 'Desplaça GH2', 'Grasshopper 2', ['Forma', 'Vector'], ['Forma', 'Transformació'], [],
    ([shape, motion], params) => {
      const delta = motion?.kind === 'vector' ? motion.v : null
      if (!Array.isArray(delta) || delta.length !== 3 || !delta.every(Number.isFinite))
        throw Error('Cal un vector de desplaçament finit.')
      const matrix = [[1, 0, 0, delta[0]], [0, 1, 0, delta[1]], [0, 0, 1, delta[2]], [0, 0, 0, 1]]
      return [applyAffine(shape, matrix, params), { kind: 'transform', matrix }]
    }, { optional: [0] },
  )
  def('gh2EvaluateLength', 'Avalua a la longitud GH2', 'Grasshopper 2',
    ['Corba', 'Longitud', 'Normalitzada'], ['Punt', 'Tangent', 'Posició'], [], curveOperators.gh2EvaluateLength)
  def('gh2MeshVertices', 'Vèrtexs de malla GH2', 'Grasshopper 2',
    ['Malla'], ['Vèrtexs', 'Normals', 'Colors'], [], ([mesh], params) => {
      const data = meshData(mesh, params)
      return [data.vertices.map(pointValue), meshNormals(data).map(vectorValue), data.colours ?? []]
    }, { listOutputs: [0, 1, 2], separateIterations: true })
  const position = (index, length, mode = 0) => {
    if (![0, 1, 2, 3].includes(mode)) throw Error('Mode d’indexació GH2 desconegut.')
    const resolved = resolveGH2Index(index, length, mode)
    if (resolved === null) throw Error('Índex GH2 fora de la llista o no enter.')
    return resolved
  }
  def('gh2ItemFromIndex', 'Element per índex GH2', 'Grasshopper 2',
    ['Llista', 'Índex'], ['Element'], [],
    ([items, index], p) => [items[position(index, items.length, p.gh2Indexing?.[1])]],
    { listInputs: [0] })
  def('gh2CullByIndex', 'Omet per índex GH2', 'Grasshopper 2',
    ['Llista', 'Índexs'], ['Llista filtrada', 'Patró'], [], ([items, indices], p) => {
      const removed = new Set(indices.map(index => position(index, items.length, p.gh2Indexing?.[1])))
      const pattern = items.map((_, i) => removed.has(i))
      return [items.filter((_, i) => !pattern[i]), pattern]
    }, { listInputs: [0, 1], listOutputs: [0, 1], workCost: ([items, indices]) => items.length + indices.length })
  def('gh2ReverseList', 'Inverteix la llista GH2', 'Grasshopper 2',
    ['Llista'], ['Resultat'], [], ([items]) => [[...items].reverse()],
    { listInputs: [0], listOutputs: [0] })
  // These controls supply a single stored value, or an entire saved branch list.
  def('gh2Control', 'Control GH2', 'Grasshopper 2', ['Valor'], ['Valor'], [], ([value]) => [value])
  for (const [type, label] of [['gh2Preset', 'Selecció predefinida GH2'], ['gh2ValueList', 'Llista de valors GH2']])
    def(type, label, 'Grasshopper 2', ['Valors'], ['Valors'], [], undefined, {
      computeTree: ([values]) => [values],
    })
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
