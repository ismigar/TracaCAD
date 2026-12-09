import { openLipFillet } from './gold-open-lip.js'
import { planarCapFillet, tooWideForRib, ambiguousLipExtension } from './gold-planar-edge-fillet.js'
import { curvedShelfFillet } from './gold-shelf-edge-fillet.js'
import { V } from './math.js'
import { closestCurveLocation } from './graph-curves.js'
import { withEntity } from './graph-gold-geometry.js'
import { withGoldSolidContext } from './gold-solid-ops19.js'

const at = (c, t) => c.pointAt(c.domain[0] + t * (c.domain[1] - c.domain[0]))
function sameEdge(a, b, tol) {
  const endpoints = (u, v) => V.dist(a.pointAtStart, u) <= tol && V.dist(a.pointAtEnd, v) <= tol
  if (!endpoints(b.pointAtStart, b.pointAtEnd) && !endpoints(b.pointAtEnd, b.pointAtStart)) return false
  const liesOn = (s, t) => [.125, .25, .5, .75, .875].every(x => closestCurveLocation(t, at(s, x))[2] <= tol)
  return liesOn(a, b) && liesOn(b, a)
}

// OpenNURBS edge indices are part of the Grasshopper file. Sewing the OCCT
// shell may reorder them; identify both the endpoints and the interior locus.
export function filletGoldEdges([shape, blend = 0, metric = 0, indices = [], radii = []], params) {
  if (!indices?.length) return [shape]
  if (!radii?.length) throw Error('Cal almenys un radi per arrodonir les arestes.')
  if (Number(blend) !== 0 || Number(metric) !== 0)
    throw Error('L’arrodoniment d’arestes admet el filet de radi constant amb la mètrica de bola rodant.')
  return withGoldSolidContext(params, ctx => {
    const { o, r, api, keep, body, output, outputCurve, tolerance } = ctx
    const itemError = params.componentGuid === '4b87eb13-f87c-4ff1-ae0e-6c9f1f2aecbd' && params.reportItemError
    const part = body(shape)
    const list = []
    for (const candidate of api.explore(part, o.TopAbs_ShapeEnum.TopAbs_EDGE)) {
      if (list.some(edge => edge.IsSame(candidate))) continue
      list.push(api.cast(candidate, 'Edge'))
    }
    const curves = new Map()
    const curve = edge => {
      if (!curves.has(edge)) curves.set(edge, keep(r.CommonObject.decode(outputCurve(edge).args[0])))
      return curves.get(edge)
    }
    const mk = keep(new o.BRepFilletAPI_MakeFillet(part))
    const source = withEntity(shape, params, raw => keep(raw.duplicate()))
    const b = source instanceof r.Brep ? source : keep(r.Brep.tryConvertBrep(source))
    const edges = keep(b.edges()), assigned = new Map()
    for (const [j, value] of indices.entries()) {
      let index = typeof value === 'string' && /^[+-]?\d+$/.test(value.trim()) ? Number(value) : value
      if (shape.goldRetainedEdgeOrder) {
        index = shape.goldRetainedEdgeOrder[index]
        if (!Number.isInteger(index))
          throw Error('No s’ha pogut establir la identitat d’aquesta aresta del filet anterior.')
      }
      if (!Number.isInteger(index) || index < 0 || index >= edges.count) throw Error('L’índex de l’aresta és fora del B-rep.')
      const radius = Number(radii[Math.min(j, radii.length - 1)])
      if (!Number.isFinite(radius)) throw Error('El radi ha de ser finit.')
      if (radius <= 0) continue
      if (assigned.has(index)) {
        if (assigned.get(index) !== radius) throw Error('Una mateixa aresta té dos radis incompatibles.')
        continue
      }
      const ref = keep(edges.get(index))
      const match = list.filter(e => sameEdge(ref, curve(e), tolerance))
      if (match.length !== 1) throw Error('No s’ha pogut identificar de manera única l’aresta del B-rep.')
      assigned.set(index, radius)
      mk.Add(radius, match[0])
    }
    if (!assigned.size) return [shape]
    const precise = planarCapFillet(b, assigned, part, ctx) ||
      (shape.goldRetainedEdgeOrder && curvedShelfFillet(b, assigned, part, ctx))
    if (precise) return [precise]
    if (ambiguousLipExtension(b, assigned, ctx)) {
      let reason = 'Les dues prolongacions del filet excedeixen els límits de les cares. La closca oberta d’aquest element no es pot reconstruir de manera fiable.'
      try {
        const open = openLipFillet(b, assigned, ctx, params.model.settings.modelAbsoluteTolerance)
        if (open) return [open]
      } catch (error) {
        if (!itemError) throw error
        reason += ' ' + (error.message || String(error))
      }
      if (itemError) {
        itemError(reason)
        return [null]
      }
      throw Error(reason)
    }
    mk.Build()
    if (!mk.IsDone()) {
      if (itemError && tooWideForRib(b, assigned, ctx)) {
        itemError('El diàmetre del filet supera l’amplada de la nervadura. El component retorna el B-rep d’entrada.')
        return [shape]
      }
      throw Error('El radi seleccionat no produeix un filet vàlid.')
    }
    const result = keep(mk.Shape())
    return [output(result)]
  })
}
