// Grasshopper 1 built-in component and parameter identities, checked against McNeel's GH/GHX
// samples. A floating parameter is addressed by its own instance GUID. A component is wired
// through its output parameter GUID. Saved parameter values use the native typed GH tree.
// https://github.com/mcneel/rhino-developer-samples/tree/9/rhino.inside/dotnet/SampleRunGrasshopper
// https://github.com/mcneel/rhino.inside-revit/tree/1.x/dist/Examples%20Package/dist/Rhino.Inside/Revit
const xyz = [0, 0, 0]
const world = { kind: 'plane', origin: xyz, x: [1, 0, 0], y: [0, 1, 0] }
const types = new Map([
  ['slider', ['57da07bd-ecab-415d-9d86-af36d7073abc', 'Number Slider', 'Slider', [], ['Number', 'N']]],
  [
    'number',
    [
      '3e8ca6be-fda8-4aaf-b5c0-3c54c8bb7312',
      'Number',
      'Num',
      [['Number', 'N', 'number', 0]],
      ['Number', 'N'],
    ],
  ],
  [
    'series',
    [
      'e64c5fb1-845c-4ab1-8911-5f338516ba67',
      'Series',
      'Series',
      [
        ['Start', 'S', 'number', 0],
        ['Step', 'N', 'number', 1],
        ['Count', 'C', 'integer', 10],
      ],
      ['Series', 'S'],
    ],
  ],
  [
    'pointXYZ',
    [
      '3581f42a-9592-4549-bd6b-1c0fc39d067b',
      'Construct Point',
      'Pt',
      [
        ['X coordinate', 'X', 'number', 0],
        ['Y coordinate', 'Y', 'number', 0],
        ['Z coordinate', 'Z', 'number', 0],
      ],
      ['Point', 'Pt'],
    ],
  ],
  [
    'line',
    [
      '4c4e56eb-2f04-43f9-95a3-cc46a14f495a',
      'Line',
      'Ln',
      [
        ['Start Point', 'A', 'point', xyz],
        ['End Point', 'B', 'point', [10, 0, 0]],
      ],
      ['Line', 'L'],
    ],
  ],
  [
    'circle',
    [
      '807b86e3-be8d-4970-92b5-f8cdcb45b06b',
      'Circle',
      'Cir',
      [
        ['Plane', 'P', 'plane', world],
        ['Radius', 'R', 'number', 5],
      ],
      ['Circle', 'C'],
    ],
  ],
  [
    'sphere',
    [
      'dabc854d-f50e-408a-b001-d043c7de151d',
      'Sphere',
      'Sph',
      [
        ['Base', 'B', 'plane', world],
        ['Radius', 'R', 'number', 5],
      ],
      ['Sphere', 'S'],
    ],
  ],
])

const names = {
  1: 'bool',
  3: 'int32',
  5: 'single',
  6: 'double',
  8: 'date',
  9: 'guid',
  10: 'string',
  30: 'drawing_point',
  31: 'drawing_pointf',
  35: 'drawing_rectanglef',
  36: 'drawing_color',
  51: 'point3d',
  72: 'plane',
  80: 'version',
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail = (message) => {
  throw new Error('Exportació GHX: ' + message)
}
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const owns = (v, k) => Object.prototype.hasOwnProperty.call(v, k)
function keys(v, allowed, context) {
  if (!record(v)) fail(context + ' ha de ser un objecte.')
  for (const k of Object.keys(v))
    if (!allowed.includes(k)) fail(context + ' conté una opció sense conversió: ' + k + '.')
}
function finite(v, context) {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(context + ' requereix un nombre finit.')
  return v
}
function escape(v) {
  if (
    typeof v !== 'string' ||
    /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(v)
  )
    fail('Text incompatible amb XML 1.0.')
  return v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\r', '&#13;')
}
function field(name, code, data, index) {
  const body = record(data)
    ? Object.entries(data)
        .map(([tag, v]) => '<' + tag + '>' + escape(String(v)) + '</' + tag + '>')
        .join('')
    : escape(String(data))
  return (
    '<item name="' +
    name +
    '"' +
    (index === undefined ? '' : ' index="' + index + '"') +
    ' type_name="gh_' +
    names[code] +
    '" type_code="' +
    code +
    '">' +
    body +
    '</item>'
  )
}
function section(name, items = [], chunks = [], index, root = false) {
  const tag = root ? 'Archive' : 'chunk'
  const group = (tag, members) =>
    members.length
      ? '<' + tag + ' count="' + members.length + '">' + members.join('') + '</' + tag + '>'
      : ''
  return (
    '<' +
    tag +
    ' name="' +
    name +
    '"' +
    (index === undefined ? '' : ' index="' + index + '"') +
    '>' +
    group('items', items) +
    group('chunks', chunks) +
    '</' +
    tag +
    '>'
  )
}
function coordinates(v, context) {
  if (!Array.isArray(v) || v.length !== 3) fail(context + ' requereix tres coordenades.')
  return v.map((n) => finite(n, context))
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function unit(v, context) {
  const len = Math.hypot(...v)
  if (!(len > 1e-12) || !Number.isFinite(len)) fail(context + ' té eixos degenerats.')
  return v.map((n) => n / len)
}
function point(v, context) {
  if (record(v)) {
    if (v.kind !== 'point') fail(context + ' requereix un punt.')
    keys(v, ['kind', 'p'], context)
    v = v.p
  }
  return coordinates(v, context)
}
function literal(value, kind, context) {
  if (kind === 'number' || kind === 'integer') {
    const n = finite(
      typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())
        ? Number(value)
        : value,
      context,
    )
    if (kind === 'integer' && (!Number.isInteger(n) || n < -2147483648 || n > 2147483647))
      fail(context + ' requereix un enter de 32 bits.')
    return field('number', kind === 'number' ? 6 : 3, n)
  }
  if (kind === 'point') {
    const [X, Y, Z] = point(value, context)
    return field('Coordinate', 51, { X, Y, Z })
  }
  let o,
    x = world.x,
    y = world.y
  if (value?.kind === 'plane') {
    keys(value, ['kind', 'origin', 'x', 'y', 'xAxis', 'yAxis', 'n'], context)
    if ((owns(value, 'x') && owns(value, 'xAxis')) || (owns(value, 'y') && owns(value, 'yAxis')))
      fail(context + ' té eixos ambigus.')
    o = coordinates(value.origin, context)
    x = unit(coordinates(value.x || value.xAxis, context), context)
    const n = unit(cross(x, coordinates(value.y || value.yAxis, context)), context)
    y = cross(n, x)
    if (owns(value, 'n') && coordinates(value.n, context).some((a, i) => Math.abs(a - n[i]) > 1e-10))
      fail(context + ' té una normal incompatible.')
  } else o = point(value, context)
  return field('plane', 72, {
    Ox: o[0],
    Oy: o[1],
    Oz: o[2],
    Xx: x[0],
    Xy: x[1],
    Xz: x[2],
    Yx: y[0],
    Yy: y[1],
    Yz: y[2],
  })
}
function persistence(v, kind, context) {
  let branches = [{ path: [0], items: [v] }]
  if (record(v) && owns(v, 'branches')) {
    keys(v, ['branches'], context)
    if (!Array.isArray(v.branches)) fail(context + ' conté un arbre invàlid.')
    branches = v.branches
  }
  const seen = new Set()
  const children = branches.map((branch, i) => {
    keys(branch, ['path', 'items'], context)
    if (
      !Array.isArray(branch.path) ||
      !branch.path.length ||
      branch.path.some((n) => !Number.isInteger(n) || n < 0 || n > 2147483647) ||
      !Array.isArray(branch.items)
    )
      fail(context + ' conté una branca invàlida.')
    const path = '{' + branch.path.join(';') + '}'
    if (seen.has(path)) fail(context + ' conté dues branques amb el camí ' + path + '.')
    seen.add(path)
    return section(
      'Branch',
      [field('Count', 3, branch.items.length), field('Path', 10, path)],
      branch.items.map((value, j) => section('Item', [literal(value, kind, context)], [], j)),
      i,
    )
  })
  return section('PersistentData', [field('Count', 3, branches.length)], children)
}
function gridIndex(n, context) {
  const i = Math.round(n)
  if (
    !Number.isSafeInteger(i) ||
    Math.abs(n - i) > Math.min(1e-6, Math.max(1, Math.abs(n)) * Number.EPSILON * 8)
  )
    fail(context + ' no coincideix amb el pas del control.')
  return i
}
function sliderChunk(p, context) {
  const lo = finite(p.min ?? 0, context),
    hi = finite(p.max ?? 10, context)
  const v = finite(p.value ?? 5, context),
    step = finite(p.step ?? 0.1, context)
  if (
    !(step > 0 && hi > lo && v >= lo && v <= hi) ||
    [lo, hi, step, v].some((n) => Math.abs(n) >= 7.922816251426434e28 || Number(n.toPrecision(15)) !== n)
  )
    fail(context + ' té un domini incompatible amb la precisió decimal del control GH.')
  const last = gridIndex((hi - lo) / step, context),
    index = gridIndex((v - lo) / step, context)
  if (last < 1 || last >= 1000000000) fail(context + ' té massa posicions per al control GH.')
  function decimalPlaces(n) {
    const [mantissa, exponent = '0'] = String(n).toLowerCase().split('e')
    return Math.max(0, (mantissa.split('.')[1] || '').length - Number(exponent))
  }
  const digits = Math.max(decimalPlaces(lo), decimalPlaces(step))
  if (digits > 8) fail(context + ' supera els vuit decimals del control GH.')
  const quantum = Number('1e-' + digits),
    factor = gridIndex(step / quantum, context)
  const native = factor === 1
  // GH_NumberSlider.CurrentValue rounds AFTER evaluating its expression, using the
  // widget's own accuracy. Use a decimal index of the same precision as the result.
  // For 1..12 by 0.5, a raw 0..2.2 by 0.1 evaluates as 1 + x * 5 (1..12 by 0.5).
  const raw = (i) => Number((i * quantum).toFixed(digits))
  const fields = [
    field('Digits', 3, digits),
    field('GripDisplay', 3, 1),
    field('Interval', 3, digits ? 0 : 1),
    field('Min', 6, native ? lo : 0),
    field('Max', 6, native ? hi : raw(last)),
    field('Value', 6, native ? v : raw(index)),
    field('SnapCount', 3, 0),
  ]
  if (!native) fields.push(field('Expression', 10, lo + ' + x * ' + factor))
  return section('Slider', fields)
}
function attributes(x, y, width, height, left = false) {
  return section('Attributes', [
    field('Bounds', 35, { X: left ? x : x - width / 2, Y: left ? y : y - height / 2, W: width, H: height }),
    field('Pivot', 31, { X: x, Y: y }),
  ])
}
const identity = (id, name, nickname) => [
  field('Description', 10, ''),
  field('InstanceGuid', 9, id),
  field('Name', 10, name),
  field('NickName', 10, nickname),
]
const sourceFields = (ids) => [
  ...ids.map((s, i) => field('Source', 9, s, i)),
  field('SourceCount', 3, ids.length),
]
function modeFields(mode, context) {
  if (mode === undefined) return []
  if (mode === 'flatten' || mode === 'graft') return [field('Mapping', 3, mode === 'flatten' ? 1 : 2)]
  if (mode === 'simplify') return [field('SimplifyData', 1, true)]
  fail(context + ' conté un mode de port sense conversió: ' + mode + '.')
}
function validPortMap(v, length, context) {
  if (!record(v)) fail(context + ' exigeix un objecte indexat per port.')
  for (const index of Object.keys(v))
    if (!/^(0|[1-9]\d*)$/.test(index) || Number(index) >= length)
      fail(context + ' conté un port inexistent: ' + index + '.')
}
function nodeChunk(node, index, uuidForPort) {
  const { type, params: p, x, y, spec, instance, output, sources } = node
  const [guid, name, nick, ins, out] = spec
  const context = 'El component «' + (p.nickname || name) + '»'
  if (owns(p, 'nickname') && typeof p.nickname !== 'string') fail(context + ' té un nom invàlid.')
  if (owns(p, 'preview') && typeof p.preview !== 'boolean')
    fail(context + ' té una previsualització invàlida.')
  if (owns(p, 'defaults')) validPortMap(p.defaults, ins.length, context)
  if (owns(p, 'portModes')) validPortMap(p.portModes, ins.length, context)
  const info = identity(instance, name, p.nickname ?? nick)
  if (p.preview === false) info.push(field('Hidden', 1, true))
  const floating = type === 'slider' || type === 'number'
  const children = [
    attributes(x, y, floating ? 125 : 100, floating ? 20 : Math.max(24, 20 * ins.length + 4), floating),
  ]
  if (floating) {
    info.push(
      field('Optional', 1, false),
      ...sourceFields(sources[0] || []),
      ...modeFields(p.portModes?.[0], context),
    )
    if (type === 'slider') children.push(sliderChunk(p, context))
    else {
      if (
        owns(p, 'value') &&
        owns(p.defaults || {}, 0) &&
        JSON.stringify(p.value) !== JSON.stringify(p.defaults[0])
      )
        fail(context + ' té dos valors persistents diferents.')
      children.push(persistence(p.defaults?.[0] ?? p.value ?? 0, 'number', context))
    }
  } else {
    for (const [i, [label, short, kind, defaultValue]] of ins.entries()) {
      const fields = [
        ...identity(uuidForPort(), label, short),
        field('Optional', 1, false),
        ...sourceFields(sources[i]),
        ...modeFields(p.portModes?.[i], context),
      ]
      const val = owns(p.defaults || {}, i) ? p.defaults[i] : defaultValue
      children.push(
        section(
          'param_input',
          fields,
          [
            attributes(x - 34, y + 20 * (i - (ins.length - 1) / 2), 30, 20),
            persistence(val, kind, context + ' · ' + label),
          ],
          i,
        ),
      )
    }
    children.push(
      section(
        'param_output',
        [...identity(output, ...out), field('Optional', 1, false), ...sourceFields([])],
        [attributes(x + 34, y, 30, 20)],
        0,
      ),
    )
  }
  return section(
    'Object',
    [field('GUID', 9, guid), field('Name', 10, name)],
    [section('Container', info, children)],
    index,
  )
}

/** Encode an authored Traça graph as a Grasshopper 1 XML archive. Fail closed on unrepresented state. */
export function encodeGraphGHX(graph) {
  if (
    record(graph) &&
    (owns(graph, 'warnings') ||
      (Array.isArray(graph.nodes) && graph.nodes.some((n) => owns(n?.params || {}, 'componentGuid'))))
  ) {
    fail(
      'La definició prové d’una importació. Cal el fitxer Grasshopper original per conservar-ne totes les propietats.',
    )
  }
  keys(graph, ['format', 'version', 'name', 'nodes', 'links'], 'La definició')
  if (
    (owns(graph, 'format') && graph.format !== 'traca-graph') ||
    (owns(graph, 'version') && graph.version !== 1)
  )
    fail('Format o versió del graf incompatible.')
  if (
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.links) ||
    graph.nodes.length > 20000 ||
    graph.links.length > 100000
  )
    fail('Nombre de nodes o cables invàlid.')
  if (owns(graph, 'name') && typeof graph.name !== 'string') fail('El nom de la definició ha de ser text.')
  const usedGuids = new Set()
  for (const n of graph.nodes)
    if (typeof n?.id === 'string' && uuid.test(n.id)) {
      const id = n.id.toLowerCase()
      if (usedGuids.has(id) || id === '00000000-0000-0000-0000-000000000000')
        fail('GUID de component buit o duplicat.')
      usedGuids.add(id)
    }
  function newGuid() {
    let id
    do {
      const b = crypto.getRandomValues(new Uint8Array(16))
      b[6] = (b[6] & 15) | 64
      b[8] = (b[8] & 63) | 128
      const h = [...b].map((v) => v.toString(16).padStart(2, '0')).join('')
      id = [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
    } while (usedGuids.has(id))
    usedGuids.add(id)
    return id
  }
  const nodes = new Map()
  for (const original of graph.nodes) {
    keys(original, ['id', 'type', 'x', 'y', 'params'], 'Un node')
    const { id, type, x, y, params = {} } = original
    if (typeof id !== 'string' || !id || nodes.has(id)) fail('Identificador de node buit o duplicat.')
    const spec = types.get(type)
    if (!spec)
      fail(
        'Component sense representació GHX: ' +
          (params?.nickname || params?.name || type) +
          ' (' +
          type +
          ').',
      )
    const allowed = ['nickname', 'preview', 'defaults', 'portModes']
    if (type === 'slider') allowed.push('min', 'max', 'value', 'step')
    if (type === 'number') allowed.push('value')
    keys(params, allowed, 'El component «' + id + '»')
    if (![x, y].every((a) => Number.isFinite(Math.fround(finite(a, 'La posició de «' + id + '»')))))
      fail('Posició de llenç fora del rang admès.')
    const instance = uuid.test(id) ? id.toLowerCase() : newGuid()
    nodes.set(id, {
      type,
      params,
      x,
      y,
      spec,
      instance,
      output: type === 'slider' || type === 'number' ? instance : newGuid(),
      sources: spec[3].map(() => []),
      dependents: [],
      incoming: 0,
    })
  }
  for (const wire of graph.links) {
    keys(wire, ['from', 'out', 'to', 'input'], 'Un cable')
    const from = nodes.get(wire.from),
      to = nodes.get(wire.to)
    if (
      !from ||
      !to ||
      wire.out !== 0 ||
      !Number.isInteger(wire.input) ||
      wire.input < 0 ||
      wire.input >= to.sources.length
    )
      fail('Cable amb un node o port inexistent.')
    const kind = to.spec[3][wire.input][2]
    if (
      !(kind === 'point' || kind === 'plane'
        ? from.type === 'pointXYZ'
        : ['number', 'slider', 'series'].includes(from.type))
    )
      fail('Conversió de cable sense equivalència comprovada: ' + from.spec[1] + ' → ' + to.spec[1] + '.')
    if (to.sources[wire.input].includes(from.output)) fail('Cable duplicat per al mateix port.')
    to.sources[wire.input].push(from.output)
    from.dependents.push(to)
    to.incoming++
  }
  const ready = [...nodes.values()].filter((n) => !n.incoming)
  for (let i = 0; i < ready.length; i++)
    for (const next of ready[i].dependents) if (!--next.incoming) ready.push(next)
  if (ready.length !== nodes.size) fail('El graf conté un cicle de dependències.')
  const document = section('DocumentHeader', [
    field('DocumentID', 9, newGuid()),
    field('Preview', 10, 'Shaded'),
    field('PreviewMeshType', 3, 1),
    field('PreviewNormal', 36, { ARGB: '100;150;0;0' }),
    field('PreviewSelected', 36, { ARGB: '100;0;150;0' }),
  ])
  const properties = section(
    'DefinitionProperties',
    [
      field('Date', 8, 621355968000000000n + BigInt(Date.now()) * 10000n),
      field('Description', 10, ''),
      field('Name', 10, graph.name ?? 'Traça CAD'),
    ],
    [
      section('Revisions', [field('RevisionCount', 3, 0)]),
      section('Projection', [field('Target', 30, { X: 0, Y: 0 }), field('Zoom', 5, 1)]),
      section('Views', [field('ViewCount', 3, 0)]),
    ],
  )
  const objects = section(
    'DefinitionObjects',
    [field('ObjectCount', 3, nodes.size)],
    Array.from(nodes.values(), (n, i) => nodeChunk(n, i, newGuid)),
  )
  const definition = section(
    'Definition',
    [field('plugin_version', 80, { Major: 1, Minor: 0, Revision: 7 })],
    [
      document,
      properties,
      section('RcpLayout', [field('GroupCount', 3, 0)]),
      section('GHALibraries', [field('Count', 3, 0)]),
      objects,
    ],
  )
  const xml =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    section(
      'Root',
      [field('ArchiveVersion', 80, { Major: 0, Minor: 2, Revision: 2 })],
      [definition],
      undefined,
      true,
    )
  return new TextEncoder().encode(xml)
}
