// The workbench supplies its existing Manifold instance. Headless readers initialize the same npm asset.
import manifoldFactory from 'manifold-3d'
let manifold, pending, kernel9
export const setGH2Manifold = (module) => {
  manifold = module
}
export function gh2Manifold() {
  if (!manifold) throw Error('Cal preparar el nucli de regions i sòlids del graf.')
  return manifold
}
export function geometryKernel9() {
  if (!kernel9) throw Error('Cal preparar el nucli OpenNURBS per a la topologia del graf.')
  return kernel9
}
export async function prepareGeometry17(graph, load9) {
  const types = new Set()
  function visit(g) {
    for (const n of g.nodes) {
      types.add(n.type)
      if (n.params?.definition?.nodes) visit(n.params.definition)
    }
  }
  visit(graph)
  const requiresManifold = ['gh2RegionRollingDisc', 'gh2SolidDifference', 'gh2TrimSolid']
  const requires9 = [
    'gh2Multipipe',
    'gh2BendDeform',
    'gh2SolidDifference',
    'gh2TrimSolid',
    'gh2CurveBoolean',
    'gh2SurfaceSplit',
    'gh2RegionRollingDisc',
    'gh2RegionFromCurves',
  ]
  if (requiresManifold.some((x) => types.has(x)) && !manifold) {
    pending ??= manifoldFactory()
      .then((m) => {
        m.setup()
        return m
      })
      .catch((e) => {
        pending = undefined
        throw e
      })
    manifold = await pending
  }
  if (requires9.some((x) => types.has(x))) kernel9 ??= await load9()
}
