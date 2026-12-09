import { planes } from './math.js'

const unset = -1.23432101234321e308 // RhinoMath.UnsetValue
const domain = (min, max) => ({ kind: 'domain', min, max })
const validNumber = (x) => Number.isFinite(x) && x !== unset
const unitDomain = domain(0, 1)
const world = { kind: 'plane', origin: [0, 0, 0], ...planes.Top }

function bounds(items, finite) {
  if (!items.length) return [null]
  let min = Infinity
  let max = -Infinity
  for (const item of items) {
    if (item == null || (typeof item === 'number' && !validNumber(item))) continue
    const value = finite(item)
    if (validNumber(value)) {
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  return [min > max ? domain(unset, unset) : domain(min, max)]
}

function remap([value, source, target], finite, asDomain) {
  if (value == null || source == null || target == null) return [null, null]
  const [a, b] = asDomain(source)
  const [c, d] = asDomain(target)
  if (typeof value !== 'number') value = finite(value)
  if (![value, a, b, c, d].every(validNumber)) return [null, null]
  // Grasshopper assigns only Mapped for singleton intervals. Its item gap logic pads Clipped with null.
  if (a === b || c === d) return [c * 0.5 + d * 0.5, null]
  const mapped = c + ((value - a) / (b - a)) * (d - c)
  return [mapped, Math.max(Math.min(c, d), Math.min(Math.max(c, d), mapped))]
}

function flipMatrix([tree], _params, work) {
  const branches = tree.branches
  if (!branches.length) return [{ branches: [] }]
  const base = branches[0].path
  if (!base.length) throw Error('Cal un camí de branca amb almenys un índex.')
  let locus = -1
  let width = 0
  for (const { path, items } of branches) {
    if (path.length !== base.length) throw Error('Les branques han de tenir la mateixa profunditat.')
    for (let i = 0; i < base.length; i++) {
      if (path[i] === base[i]) continue
      if (locus !== -1 && locus !== i) throw Error('Els camins només poden variar en una posició.')
      locus = i
    }
    width = Math.max(width, items.length)
  }
  if (locus < 0) locus = base.length - 1
  work.consume(width * branches.length)
  const rows = [...branches].sort((a, b) => a.path[locus] - b.path[locus])
  if (rows.some((row, i) => i && row.path[locus] === rows[i - 1].path[locus]))
    throw Error('L’arbre conté camins duplicats.')
  const transposed = Array.from({ length: width }, (_, column) => {
    const path = [...base]
    path[locus] = column
    return { path, items: rows.map(({ items }) => items[column] ?? null) }
  })
  return [{ branches: transposed }]
}

function hexColumns([plane, radius, x, y], { finite, asPlane }, work) {
  plane = asPlane(plane)
  radius = finite(radius)
  // GH integer parameters round positive half values up.
  const columns = Math.round(finite(x))
  const rows = Math.round(finite(y))
  if (columns < 1 || rows < 1) throw Error('La graella necessita almenys una fila i una columna.')
  work.consume(columns * rows * 8)
  const h = radius * Math.sqrt(3 / 4)
  const corners = [
    [radius, 0],
    [radius / 2, h],
    [-radius / 2, h],
    [-radius, 0],
    [-radius / 2, -h],
    [radius / 2, -h],
  ]
  const at = (u, v) => plane.origin.map((p, axis) => p + u * plane.x[axis] + v * plane.y[axis])
  return Array.from({ length: columns }, (_, i) => {
    const cells = [],
      points = []
    const u = i * radius * 1.5
    for (let j = 0; j < rows; j++) {
      const v = (j * 2 + (i % 2)) * h
      const vertices = corners.map(([dx, dy]) => at(u + dx, v + dy))
      vertices.push(vertices[0])
      cells.push({ kind: 'shape', op: 'Polyline', args: [vertices], plane })
      points.push({ kind: 'point', p: at(u, v) })
    }
    return { cells, points }
  })
}

function hexagonal(inputs, params, work, solveMapped, helpers) {
  // Let the core match item streams, preserving the path and index of each grid.
  const gridSpec = { outputs: ['Graella'], compute: (values) => [hexColumns(values, helpers, work)] }
  const [grids] = solveMapped(gridSpec, inputs, params, work)
  const cells = { branches: [] },
    points = { branches: [] }
  for (const { path, items } of grids.branches) {
    items.forEach((grid, index) =>
      grid.forEach((column, i) => {
        const target = [...path, index, i]
        cells.branches.push({ path: target, items: column.cells })
        points.branches.push({ path: [...target], items: column.points })
      }),
    )
  }
  return [cells, points]
}

export function registerDataComponents(def, helpers) {
  const { finite, asDomain, booleanValue } = helpers
  def(
    'bounds',
    'Límits numèrics',
    'Matemàtiques',
    ['Nombres'],
    ['Domini'],
    [],
    ([items]) => bounds(items, finite),
    { listInputs: [0] },
  )
  def(
    'remapNumbers',
    'Remapa nombres',
    'Matemàtiques',
    ['Valor', 'Domini inicial', 'Domini final'],
    ['Valor remapat', 'Valor limitat'],
    [undefined, unitDomain, unitDomain],
    (values) => remap(values, finite, asDomain),
  )
  const pattern = { branches: [{ path: [0], items: [false, false, true, true] }] }
  def(
    'cullPattern',
    'Filtra per patró',
    'Llistes',
    ['Llista', 'Patró'],
    ['Llista'],
    [undefined, pattern],
    ([items, mask]) => {
      const keep = mask.map(booleanValue)
      return [keep.length ? items.filter((_, i) => keep[i % keep.length]) : []]
    },
    { listInputs: [0, 1], listOutputs: [0] },
  )
  def('flipMatrix', 'Transposa les branques', 'Llistes', ['Dades'], ['Dades'], [], null, {
    computeTree: flipMatrix,
  })
  def(
    'hexagonal',
    'Graella hexagonal',
    'Corbes',
    ['Pla', 'Radi', 'Columnes', 'Files'],
    ['Cel·les', 'Centres'],
    [world, 1, 5, 5],
    null,
    {
      computeTree: (inputs, params, work, solveMapped) =>
        hexagonal(inputs, params, work, solveMapped, helpers),
    },
  )
}
