const specialParts = new Map([
  ['-0', -0],
  ['NaN', NaN],
  ['+Infinity', Infinity],
  ['-Infinity', -Infinity],
])

function encodePart(value) {
  if (Object.is(value, -0)) return { $tracaNumber: '-0' }
  if (typeof value !== 'number' || Number.isFinite(value)) return value
  return { $tracaNumber: value === Infinity ? '+Infinity' : String(value) }
}

function decodePart(value) {
  const name = value?.$tracaNumber
  return specialParts.has(name) && Object.keys(value).length === 1 ? specialParts.get(name) : value
}

export function stringifyGraph(graph, indent) {
  return JSON.stringify(graph, (_, value) => encodePart(value), indent)
}

export function parseGraphJSON(text) {
  return JSON.parse(text, (_, value) => decodePart(value))
}
