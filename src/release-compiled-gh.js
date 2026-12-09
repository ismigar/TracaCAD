// Release profile. Read graphs as data; never parse, translate, or run a plugin binary.
export const compiledPluginSupport = false
export function parseCompiledPlugin(_bytes, name = 'Connector.gha') {
  return {
    assembly: {name, version: null},
    manifest: null,
    accepted: [],
    unsupported: [{name, reason: 'Aquesta edició no carrega connectors compilats .gha o .rhp. Obre el graf original a Rhino/Grasshopper.'}],
    warnings: [],
  }
}
export function compiledGraphComponent(node) {
  // A local .tgraph may retain a legacy reference; do not re-enable it through a saved registry.
  if (!node?.type?.startsWith('gha.')) return null
  return {
    unsupported: true, label: node.params?.name || node.type,
    inputs: node.params?.inputNames || [],
    outputs: node.params?.outputNames || ['Resultat'],
  }
}
export const restoredMathComponents20 = () => null
export const matchesPreviousMathComponents = () => false
