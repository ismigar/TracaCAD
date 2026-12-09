import {
  unpack,
  pack,
  parseRoot,
  encodeRoot,
  item,
  child,
  children,
  field,
  chunk,
  error,
} from './gh2-archive.js'
import { mapperFunctions } from './gh2-functions.js'
import { readDrawing } from './gh2-views.js'
import { documentedIndexTypes, gh2Types } from './gh2-types.js'
import { readEmbeddedGeometry } from './gh2-geometry.js'
export { prepareGrasshopper2Geometry } from './gh2-geometry.js'
import {
  literal,
  readNested,
  readColour,
  readGradient,
  storedColour,
  rectangleValue,
  triangleValue,
} from './gh2-values.js'

const empty = () => ({ branches: [] })
const asArray = (v) =>
  v === undefined ? [] : Array.isArray(v) || v instanceof Uint8Array ? Array.from(v) : [v]
const zero = '00000000-0000-0000-0000-000000000000'
const world = { kind: 'plane', origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const point = (p) => ({ kind: 'point', p }),
  unavailable = (reason) => ({ kind: 'unavailable', reason })
const signatures = {
  'System.Double': 1,
  'System.Single': 1,
  'System.DateTime': 1,
  'System.Int32': 1,
  'System.UInt32': 1,
  'System.Boolean': 1,
  'System.String': 1,
  'System.Numerics.Complex': 2,
  'Rhino.Geometry.Point3d': 3,
  'Rhino.Geometry.Vector3d': 3,
  'Rhino.Geometry.Interval': 2,
  'Rhino.Geometry.Plane': 9,
  'Rhino.Geometry.Line': 6,
  'Rhino.Geometry.Circle': 10,
  'Grasshopper2.Types.Shapes.Tube': 13,
  'Rhino.Geometry.Sphere': 10,
  'Rhino.Geometry.Box': 15,
  'Rhino.Geometry.Rectangle3d': 13,
  'Rhino.Geometry.Arc': 12,
  'Grasshopper2.Types.Colour.Colour': 6,
  'Grasshopper2.Types.Shapes.Triangle': 19,
}
function plane(a) {
  const x = a.slice(3, 6),
    y = a.slice(6, 9)
  return {
    kind: 'plane',
    origin: a.slice(0, 3),
    x,
    y,
    n: [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]],
  }
}
function convert(type, raw) {
  const embedded = readEmbeddedGeometry(type, raw)
  if (embedded) return embedded
  const a = asArray(raw)
  if (!Object.hasOwn(signatures, type) || a.length !== signatures[type])
    return unavailable('Dada persistent GH2 sense conversió: ' + (type || 'tipus desconegut'))
  if (type === 'System.String')
    return typeof a[0] === 'string' ? a[0] : unavailable('Text GH2 incorrecte.')
  if (type === 'System.Boolean')
    return typeof a[0] === 'boolean' ? a[0] : unavailable('Booleà GH2 incorrecte.')
  if (type === 'System.DateTime') {
    try {
      const ticks = BigInt(a[0])
      return {
        kind: 'gh2Date',
        ticks: String(ticks),
        iso: new Date(Number(ticks / 10000n) - 62135596800000).toISOString(),
      }
    } catch {
      return unavailable('Data GH2 invàlida.')
    }
  }
  if (type === 'Grasshopper2.Types.Shapes.Tube' && a.slice(0, 12).every(Number.isFinite) && a[12] >= 0)
    return {
      kind: 'gh2Tube',
      plane: plane(a),
      height: a[9],
      radius1: a[10],
      radius2: a[11],
      wall: a[12] === Infinity ? 'solid' : a[12],
    }
  if (!a.every(Number.isFinite)) return unavailable('Dada numèrica persistent GH2 invàlida.')
  if (type === 'System.Numerics.Complex') return {kind:'gh2Complex', real:a[0], imaginary:a[1]}
  if (type.startsWith('System.')) return a[0]
  switch (type.split('.').at(-1)) {
    case 'Colour':
      return storedColour(a.slice(0, 4), a[4], a[5])
    case 'Triangle':
      return triangleValue([a.slice(0, 3), a.slice(3, 6), a.slice(6, 9)])
    case 'Arc': {
      const pl = plane(a),
        at = (t) => pl.origin.map((c, i) => c + a[9] * (pl.x[i] * Math.cos(t) + pl.y[i] * Math.sin(t)))
      return {
        kind: 'shape',
        op: 'Arc',
        gh2Domain: [a[10], a[11]],
        args: [at(a[10]), at((a[10] + a[11]) / 2), at(a[11])],
        plane: pl,
      }
    }
    case 'Point3d':
      return point(a)
    case 'Vector3d':
      return { kind: 'vector', v: a }
    case 'Interval':
      return { kind: 'domain', min: a[0], max: a[1] }
    case 'Plane':
      return plane(a)
    case 'Line':
      return { kind: 'shape', op: 'Line', args: [a.slice(0, 3), a.slice(3, 6)], plane: world }
    case 'Circle':
    case 'Sphere':
      return { kind: 'shape', op: type.split('.').at(-1), args: [a.slice(0, 3), a[9]], plane: plane(a) }
    case 'Box':
      return {
        kind: 'shape',
        op: 'DomainBox',
        args: [a.slice(9, 11), a.slice(11, 13), a.slice(13, 15)],
        plane: plane(a),
      }
    case 'Rectangle3d':
      return rectangleValue(plane(a), a[9], a[10], a[11], a[12])
  }
}
function readData(port, report, recordText) {
  const p = child(port, 'PersistentData')
  if (!p) return undefined
  const paths = children(child(child(p, 'π'), 'Paths'), 'i')
  const branches = children(p, 'β').map((b) => {
    const full = item(b, 'τ') || item(p, 'τ') || '',
      type = full.split(',')[0],
      count = item(b, 'λκ') ?? 0
    const pp = paths.find((p) => p.index === b.index),
      path = item(pp, 'Path', -1)
    if (
      !Array.isArray(path) ||
      !path.every((x) => Number.isInteger(x) && x >= 0) ||
      !Number.isInteger(count) ||
      count < 0 ||
      count > 200000
    )
      error('Camí o comptatge de branca persistent invàlid.')
    const metadata=children(b,'μ')
    const declaredMetadata=item(b,'μκ')
    if(declaredMetadata!==undefined && declaredMetadata!==metadata.length) report('Recompte de metadades persistent inconsistent.')
    const metaByIndex=new Map()
    for(const m of metadata) {
      const value=readNested('Grasshopper2.Data.Meta.MetaData',m)
      if(!Number.isInteger(m.index)||m.index<0||m.index>=count||metaByIndex.has(m.index)) {
        report('Índex de metadades persistent invàlid.');continue
      }
      if(value?.kind!=='gh2Metadata') { report(value?.reason||'Metadades GH2 sense conversió.');continue }
      const entries=value.entries
      if(typeof entries['Record·UserText']==='string') recordText?.(path,m.index,entries['Record·UserText'])
      const {['Record·UserText']:record,...attached}=entries
      if(Object.keys(attached).length)metaByIndex.set(m.index,attached)
    }
    const raw = item(b, 'ι'),
      flat = asArray(raw),
      stride = signatures[type]
    const sparseIndices = new Set([...b.items,...b.children].filter(v=>v.name==='ι'&&v.index>=0).map(v=>v.index))
    const knownNulls = raw===undefined && Number.isInteger(item(b,'νκ')) && count-sparseIndices.size===item(b,'νκ')
    const items = Array.from({ length: count }, (_, i) => {
      if(knownNulls&&!sparseIndices.has(i)) return null
      let v
      if (raw !== undefined && stride && flat.length === count * stride)
        v = convert(type, flat.slice(i * stride, (i + 1) * stride))
      else {
        const nested = child(b, 'ι', i),
          component = (item(b, 'τ', i) || full).split(',')[0]
        v = readNested(component, nested) ?? convert(component, item(b, 'ι', i))
      }
      if (v?.kind === 'unavailable') report(v.reason)
      const meta=metaByIndex.get(i)
      if (!meta || v==null || v.kind==='unavailable') return v
      if(typeof v==='object' && !Array.isArray(v))return {...v,gh2Meta:{...v.gh2Meta,...meta}}
      return {kind:'gh2Datum',value:v,gh2Meta:meta}
    })
    return { path: [...path], items }
  })
  if (branches.length === 1 && branches[0].items.length === 1 && String(branches[0].path) === '0')
    return branches[0].items[0]
  return { branches }
}
function custom(n, key) {
  const c = child(n, 'CustomValues'),
    f = c?.items.find((i) => i.name === 'Key' && i.value === key)
  return f ? item(c, 'Val', f.index) : undefined
}
function objects(root) {
  const o = child(root, 'Objects')
  if (root.name !== 'Document' || !o) error('Falta la taula Objects del document natiu.')
  const all = children(o, 'blob')
  if (item(o, 'No') !== all.length || all.some((b, i) => b.index !== i) || all.length > 5000)
    error('Taula d’objectes GH2 incompleta.')
  return all
}
function ports(o) {
  const params = child(o, 'Parameters')
  if (!params) return { inputs: [o], outputs: [o], floating: true }
  function read(k) {
    const group = child(params, k),
      ports = children(group, 'i')
    if (
      (item(group, 'n') ?? 0) !== ports.length ||
      ports.some((p, i) => p.index !== i) ||
      ports.length > 2048
    )
      error('Índex de port GH2 invàlid.')
    return ports
  }
  return { inputs: read('in'), outputs: read('out'), floating: false }
}
function readGraph(root, fileName, boundaries, depth = 0, mirroredOutputs = new Set()) {
  if (depth > 12) error('El document conté més de dotze nivells de clústers.')
  const warnings = new Set(),
    nodes = [],
    links = [],
    sources = new Map(),
    requests = [],
    outputs = [],
    sinks = new Map(),
    owners = new Set(),
    presetPorts = new Map(),
    pickers = [],
    listeners = [],
    shouts = []
  const warn = (s) => warnings.add(s)
  for (const b of objects(root)) {
    const o = child(b, 'obj'),
      id = item(o, 'id'),
      guid = item(o, '__ioid'),
      spec = gh2Types.get(guid)
    if (!id || id === zero || owners.has(id)) error('Identificador d’objecte GH2 absent o duplicat.')
    owners.add(id)
    const label = item(child(o, 'Nomen'), 'Name') || item(b, 'name') || guid || 'Objecte'
    const nick = item(o, 'UserName') || '',
      params = { name: label, gh2Guid: guid, gh2Class: item(b, 'name') || '', nickname: nick }
    let type = spec && spec.plugin === item(b, 'pId') ? spec.type : 'unsupported'
    const report = (s) => warn((nick || label) + ' · ' + s)
    const disable = (s) => {
      type = 'unsupported'
      report(s)
    }
    const { inputs, outputs: outs, floating } = ports(o)
    if (!floating) {
      for (const [index, port] of inputs.entries()) {
        if (item(port, 'IsIndex') === true && Number.isInteger(item(port, 'Indexing'))) {
          ;(params.gh2Indexing ??= {})[index] = item(port, 'Indexing')
        }
      }
      params.inputNames = inputs.map(
        (port) => item(child(port, 'Nomen'), 'Name') || item(port, 'UserName') || '?',
      )
      params.outputNames = outs.map(
        (port) => item(child(port, 'Nomen'), 'Name') || item(port, 'UserName') || '?',
      )
      const dynamic =
        [
          'gh2Cluster',
          'gh2Expression',
          'gh2FormatText',
          'gh2ExplodeTree',
          'gh2MetaDataFromInputs',
        ].includes(type) ||
        (type === 'gh2Multiply' && inputs.length >= 2 && outs.length === 1)
      if (
        spec &&
        !dynamic &&
        (inputs.length !== spec.inputs.length || outs.length !== spec.outputs.length)
      )
        disable('La signatura de ports difereix de la versió coneguda.')
    }
    const indexed = documentedIndexTypes.get(guid)
    if (indexed) {
      // A label alone is never used to recognise a component. Some GH2
      // versions change port layouts; retain those rather than guessing.
      const matches = (ports, signature) =>
        ports.length === signature.length && ports.every((port, i) =>
          item(child(port, 'Nomen'), 'Name') === signature[i][0] &&
          item(port, 'Access') === signature[i][1])
      if (floating || !matches(inputs, indexed.inputs) || !matches(outs, indexed.outputs)) {
        disable('La signatura de ports difereix de la versió pública coneguda.')
      } else {
        const indexPort = indexed.type === 'gh2ReverseList' ? null : inputs[1]
        const mode = item(indexPort, 'Indexing')
        if (mode !== undefined && (![0, 1, 2, 3].includes(mode) || item(indexPort, 'IsIndex') !== true))
          disable('Mode d’indexació GH2 desconegut.')
        else
          type = indexed.type
      }
    }
    const boundary = boundaries?.get(id)
    if (boundary) {
      if (item(o, 'ClusterBoundary') !== (boundary.type === 'input' ? 1 : 2))
        disable('El port interior del clúster té una direcció incompatible.')
      else {
        type = boundary.type
        params.index = boundary.index
        params.name = boundary.name
      }
    }
    if (type === 'gh2Cluster' && params.gh2Class.endsWith('.Chain')) {
      try {
        const packed = child(o, 'Chain'),
          pins = child(o, 'Pins')
        if (!packed || pins?.items.length || pins?.children.length)
          throw Error('Cadena GH2 amb pins o dades absents.')
        const inside = children(packed, 'blob').map(b => child(b, 'obj'))
        const first = inside.find(x => item(x, 'id') === item(o, 'LeadingObject'))
        const last = inside.find(x => item(x, 'id') === item(o, 'TrailingObject'))
        if (!first || !last) throw Error('La cadena no conté els dos nodes de frontera.')
        const ins = ports(first).inputs, innerOuts = ports(last).outputs
        if (ins.length !== inputs.length || innerOuts.length !== outs.length)
          throw Error('La frontera de la cadena és incompatible.')
        // Some chains serialize the same wire on both the exposed port and its inner endpoint.
        // A true dangling port still produces a diagnostic at the level which owns the wire.
        const innerMirrors = new Set()
        for (const [i, port] of outs.entries())
          for (const target of item(child(port, 'Outputs'), 'Ids') || [])
            innerMirrors.add(item(innerOuts[i], 'id') + '/' + target)
        for (const [i, port] of inputs.entries())
          for (const source of item(child(port, 'Inputs'), 'Ids') || [])
            mirroredOutputs.add(source + '/' + item(ins[i], 'id'))
        const def = readGraph(
          { name: 'Document', children: [{ ...packed, name: 'Objects' }] },
          label,
          undefined,
          depth + 1,
          innerMirrors,
        )
        const lead = def.nodes.find((n) => n.id === item(o, 'LeadingObject')),
          tail = def.nodes.find((n) => n.id === item(o, 'TrailingObject'))
        if (!lead || !tail) throw Error('La cadena no conté els dos nodes de frontera.')
        for (const [side, ends] of [
          ['input', inputs],
          ['output', outs],
        ])
          for (const [i, port] of ends.entries()) {
            const source = side === 'input',
              endpoint = source ? lead : tail,
              j = source ? i : 0,
              k = source ? 0 : i
            if (source) {
              const stale = def.links.filter((l) => l.to === endpoint.id && l.input === i)
              for (const link of stale) {
                const old = def.nodes.find((n) => n.id === link.from)
                if (!old?.params.gh2Missing)
                  throw Error('Una entrada exposada de la cadena ja té una connexió interna.')
                def.links = def.links.filter((l) => l !== link)
                if (!def.links.some((l) => l.from === old.id)) {
                  def.nodes = def.nodes.filter((n) => n !== old)
                  def.warnings = def.warnings.filter((x) => !x.includes(old.params.gh2Missing))
                }
              }
            }
            const boundary = 'chain-' + id + '-' + side + '-' + i
            def.nodes.push({
              id: boundary,
              type: side,
              x: endpoint.x + (source ? -150 : 150),
              y: endpoint.y + 45 * i,
              params: { name: item(child(port, 'Nomen'), 'Name') || side, index: i },
            })
            def.links.push({
              from: source ? boundary : endpoint.id,
              out: k,
              to: source ? endpoint.id : boundary,
              input: j,
            })
          }
        params.gh2Hash = id
        params.definition = def
        for (const warning of def.warnings) report(warning)
      } catch (e) {
        delete params.definition
        disable(e.message)
      }
    } else if (type === 'gh2Cluster') {
      const inner = child(o, 'InnerDocument'),
        pins = child(o, 'Pins'),
        mapped = new Map()
      try {
        if (!inner) throw Error('La definició interior del clúster és absent.')
        if (pins?.items.length || pins?.children.length || custom(o,'LoopSolution')) {
          const types=item(pins,'AboveTypes'),sources=item(pins,'AboveGuids')
          if(!custom(o,'LoopSolution') || types?.length!==1 || types[0]!=='00000000-55e3-406b-857b-f0e9d62663ab' ||
            sources?.length!==1 || pins.children.length || pins.items.some(p=>!['AboveGuids','AboveTypes'].includes(p.name)) ||
            inputs.length!==1 || outs.length!==1 || custom(inputs[0],'LoopAccess')!==0 || custom(outs[0],'LoopCycle')!==0 ||
            (custom(outs[0],'LoopAccum')??2)!==2 || (custom(o,'LoopRepeatIndex')??-1)>=0)
            throw Error('El clúster té una configuració de pins, de retorn o d’acumulació pendent.')
          params.repeatSource=sources[0]
          params.repeatLimit=custom(o,'LoopChicken')??10000
        }
        for (const [side, ports] of [
          ['input', inputs],
          ['output', outs],
        ])
          for (const [i, p] of ports.entries()) {
            const id = custom(p, '__cluster')
            if (!id || mapped.has(id))
              throw Error('La correspondència dels ports del clúster és incompleta.')
            mapped.set(id, {
              type: side,
              index: i,
              name: item(child(p, 'Nomen'), 'Name') || item(p, 'UserName') || side,
            })
          }
        params.gh2Hash = item(o, 'InnerDocumentHash')
        params.definition = readGraph({ ...inner, name: 'Document' }, label, mapped, depth + 1)
        if (
          [...mapped.keys()].some(
            (id) => !params.definition.nodes.some((n) => n.id === id && n.type === mapped.get(id).type),
          )
        )
          throw Error('Un port del clúster no resol cap paràmetre intern.')
        for (const warning of params.definition.warnings) report(warning)
      } catch (e) {
        delete params.definition
        disable(e.message)
      }
    }
    if (type === 'unsupported') report('Component GH2 sense executor: ' + params.gh2Class + '.')
    if (/\.Debug(?:UpperVertices|StackMesh|MeshWithoutNormals)$/.test(params.gh2Class)) params.debugComponent=true
    const portModes = (port, i, out) => {
      const mods = child(port, 'Modifiers')
      let flags = mods?.items.filter((it) => it.name !== '__ioid' && it.value !== false) ?? []
      if (type === 'quickGraph' && flags.some((f) => f.name === 'Sort' && f.value === true)) {
        params.sortOrder = 1
        flags = flags.filter((f) => f.name !== 'Sort')
      }
      if (
        mods?.children.length ||
        flags.some((f) => !['Flatten', 'Graft', 'Simplify', 'Reverse', 'RemoveMetaData','RemoveNullItems','Randomise','Sort'].includes(f.name)) ||
        (flags.some((f) => f.name === 'Flatten') && flags.some((f) => f.name === 'Graft'))
      )
        disable(
          'Modificadors GH2 sense execució equivalent: ' +
            (flags.map((f) => f.name).join(', ') || 'dades addicionals') +
            '.',
        )
      else if (flags.length) {
        const sides = out ? (params.outputOptions ??= {}) : (params.portOptions ??= {})
        const selected = flags.map((f) => f.name)
        sides[i] = {
          mapping: selected.includes('Flatten') ? 1 : selected.includes('Graft') ? 2 : 0,
          simplify: selected.includes('Simplify'),
          reverse: selected.includes('Reverse'),
          ...(selected.includes('Randomise') ? {randomise:true} : {}),
          ...(selected.includes('Sort') ? {sortItems:true} : {}),
          ...(selected.includes('RemoveNullItems') ? {removeNull:true} : {}),
          ...(selected.includes('RemoveMetaData') ? { removeMeta: true } : {}),
        }
      }
      const expr = item(port, 'ExpressionText')
      if (expr && !out) ((params.portOptions ??= {})[i] ??= {}).expression = expr
      if (expr && out) ((params.outputOptions ??= {})[i] ??= {}).gh2Expression = expr
      if (item(port, 'Expression') || child(port, 'Expression'))
        disable('Expressió de port GH2 sense conversió.')
    }
    for (const [i, port] of outs.entries()) {
      const portId = item(port, 'id')
      if (!portId || sources.has(portId)) error('GUID de sortida GH2 absent o duplicat.')
      sources.set(portId, { from: id, out: i })
      for (const target of item(child(port, 'Outputs'), 'Ids') ?? [])
        outputs.push({ source: portId, target })
      if (!floating) portModes(port, i, true)
    }
    for (const [i, port] of inputs.entries()) {
      const portId = item(port, 'id')
      if (!portId || sinks.has(portId)) error('GUID d’entrada GH2 absent o duplicat.')
      sinks.set(portId, { to: id, input: i })
      const preset = child(port, 'Presets')
      if (preset) {
        const entries = preset.items
          .filter((it) => it.name === 'name')
          .map((it) => [it.value, item(preset, 'value', it.index)])
        presetPorts.set(portId, new Map(entries))
      }
      const ids = item(child(port, 'Inputs'), 'Ids') || []
      for (const source of ids) requests.push({ source, target: portId, to: id, input: i })
      portModes(port, i, false)
      const data = readData(port, report,(path,index,text)=>{
        const records=params.inputRecords??={}
        const values=records[i]??=[]
        values.push({path,index,text})
      })
      if (!floating)
        (params.defaults ??= {})[i] =
          data ??
          (item(port, 'Requirement') === 2 && item(port, 'Access') === 0
            ? { branches: [{ path: [0], items: [null] }] }
            : empty())
      else if (data !== undefined) {
        if (['number', 'integer', 'boolean'].includes(type) && !data?.branches) params.value = data
        else if (type !== 'slider') (params.defaults ??= {})[0] = data
      } else if (
        [
          'number',
          'integer',
          'pointParam',
          'lineParam',
          'curveParam',
          'gh2Panel',
          'relay',
          'gh2Data',
        ].includes(type)
      )
        (params.defaults ??= {})[0] = empty()
      if (type === 'slider' && ids.length) disable('Control lliscant amb fonts externes.')
    }
    if (type === 'barGraph') {
      params.gh2Histogram = {
        mode: custom(o, 'BucketCount') ?? -5,
        style: custom(o, 'HistogramStyle') ?? 2,
        palette: custom(o, 'UserPalette'),
      }
      const lo = custom(o, 'LowerRange'),
        hi = custom(o, 'UpperRange')
      if (Number.isFinite(lo)) params.gh2Histogram.lower = lo
      if (Number.isFinite(hi)) params.gh2Histogram.upper = hi
    }
    if (type === 'gh2GraphMapperComponent') {
      try {
        params.functions = mapperFunctions(o)
        if (params.functions.length !== outs.length) throw Error('Ports del mapper GH2 incomplets.')
      } catch (e) {
        disable(e.message)
      }
    }
    if (type === 'gh2Scratch') {
      try {
        params.drawing = readDrawing(o, custom(o, 'Attr.Bounds'))
      } catch (err) {
        disable(err.message)
      }
    }
    if (type === 'gh2TreeViewer' && params.defaults?.[0] === undefined)
      (params.defaults ??= {})[0] = empty()
    if (type === 'slider') {
      const number = child(o, 'InternalNumber')
      params.min = item(number, 'Lower')
      params.max = item(number, 'Upper')
      params.value = item(number, 'Value')
      const digits = item(number, 'Decimals')
      if (
        ![params.min, params.max, params.value, digits].every(Number.isFinite) ||
        !Number.isInteger(digits) ||
        digits < 0 ||
        digits > 28
      )
        disable('Definició de precisió del control desconeguda.')
      else params.step = Number('1e-' + digits)
    }
    if (type === 'boolean' && item(o, 'ToggleState') !== undefined) params.value = item(o, 'ToggleState')
    if (['gh2SquareGrid', 'gh2RectangleGrid'].includes(type) && (custom(o, 'Structure') ?? 0) !== 0)
      disable('L’agrupació de graella GH2 per files o columnes no té conversió.')
    if(type==='gh2PointDensityHistogram') params.histogramStyle=custom(o,'HistogramStyle')??2
    if(['gh2HexagonGrid','gh2RadialGrid'].includes(type)) params.structure=custom(o,'Structure')??0
    if (type === 'gh2LongestList') params.expandMethod = custom(o, 'ExpandMethod') ?? 1
    if (type === 'gh2Data' && params.gh2Class.endsWith('.Shout')) shouts.push({ id, name: nick })
    if (type === 'gh2Data' && params.gh2Class.endsWith('.Listen'))
      listeners.push({ id, source: nick, index: item(o, 'DependencyIndex'), report })
    if (type === 'scribble') params.value = custom(o, 'ScribbleText') ?? ''
    if (type === 'group') {
      const members = item(o, 'Content') ?? []
      if (!Array.isArray(members) || !members.every(value => typeof value === 'string' && guidPattern.test(value)))
        disable('El grup GH2 conté identificadors de membres no vàlids.')
      else params.members = members
      params.value = nick
    }
    if (type === 'gh2Value') {
      const v = String(item(o, 'Text') ?? '').trim()
      const value = literal(v)
      if (value?.kind === 'unavailable') disable(value.reason)
      else params.defaults = { 0: value }
    }
    if (type === 'gh2Preset') {
      const names = item(o, 'UserNames') ?? []
      if (!Array.isArray(names) || !names.every(name => typeof name === 'string'))
        disable('La selecció de predefinits GH2 conté noms no vàlids.')
      else pickers.push({ id, params, names, multi: item(o, 'MultiSelect'), report })
    }
    if(params.gh2Class==='DisplayComponents.Scene.SeasonPin')
      presetPorts.set(id,new Map([['Spring',1],['Summer',2],['Autumn',4],['Winter',8]]))
    if(['gh2CityGraph','gh2Figurine','gh2RoadGraph'].includes(type)) {
      const pins=child(o,'Pins'), i=(item(pins,'AboveTypes')||[]).indexOf('00000000-a521-40a1-83fb-ecfa2539dbbe')
      if(i>=0)params.unitSource=item(pins,'AboveGuids')?.[i]
      if (type==='gh2Figurine') {
        params.figureSeed=item(o,'Seed')??0
        const pinId=(side,type)=>item(pins,side+'Guids')?.[(item(pins,side+'Types')||[]).indexOf(type)]
        params.seasonSource=pinId('Above','00000000-bbb8-4aff-8cf3-a9e374b9cca6')
        params.styleSource=pinId('Below','00000000-127b-461d-a96c-aa2e5090571b')
      }
    }
    if(type==='gh2NumbersToColours')params.numbersAccess=item(inputs[0],'Access')
    if(type==='gh2EmapShader')params.environmentMap=String(item(o,'EnvironmentMap')||'').split(/[\\/]/).at(-1).toLowerCase()
    if(type==='gh2PointOrder') {
      const pins=child(o,'Pins'), types=item(pins,'AboveTypes')||[], ids=item(pins,'AboveGuids')||[]
      const i=types.indexOf('00000000-3b8b-487e-a24a-2083f73e3386')
      if(i>=0)params.displayGradientSource=ids[i]
    }
    if(type==='gh2DisplayMetaObject') {
      const values=child(o,'CustomValues'), entries={}
      const lime=(r,g,b)=>({kind:'colour',r,g,b,a:255})
      const defaults={Colour:lime(116,184,22),Diffuse:lime(148,216,45),Stroke:2,Dashes:4,Symbol:4,Size:8,Angle:0,Glow:.2}
      for(const prop of String(custom(o,'Visibility')||'Colour').split(',').filter(Boolean)) {
        if(!Object.hasOwn(defaults,prop)){disable('Propietat de visualització desconeguda · '+prop);break}
        const key='Meta'+prop, f=values?.items.find(it=>it.name==='Key'&&it.value===key)
        const nested=f&&values.children.find(c=>c.name==='Val'&&c.index===f.index)
        let value=custom(o,key)??defaults[prop]
        if(nested) value=prop==='Colour'||prop==='Diffuse'?readColour(nested):readNested('',nested)
        entries['Display·'+(prop==='Angle'?'SymbolAngle':prop)]=value
      }
      params.displayEntries=entries
      params.defaults={0:{kind:'gh2Metadata',entries:{}}}
    }
    if (type === 'gh2MetaDataFromInputs')
      params.gh2Aliases = inputs.map((p) => item(p, 'UserName') || item(child(p, 'Nomen'), 'Name'))
    if (type === 'gh2Dispatch') params.retainTopology = custom(o, 'RetainTopology') ?? false
    if (type === 'gh2Expression') {
      params.expression = item(o, 'Code') || ''
      params.variables = inputs.map((p, i) => item(p, 'UserName') || ['x', 'y', 'z'][i] || 'v' + i)
    }
    if (type === 'gh2Control') {
      const color = child(o, 'Colour'),
        gradient = child(o, 'Gradient'),
        ang = child(o, 'Angle')
      const v = params.gh2Class.endsWith('.ComplexPickerObject') ? convert('System.Numerics.Complex',item(o,'value',0)) : color ? readColour(color) : gradient ? readGradient(gradient) : readNested('', ang)
      if (v === undefined || v?.kind === 'unavailable')
        disable(v?.reason || 'Control GH2 sense valor llegible.')
      else params.defaults = { 0: v }
    }
    if (type === 'gh2ValueList') {
      const texts = item(o, 'ItemTexts') || [],
        selected = item(o, 'ListSelection') || []
      if (selected.length !== texts.length) disable('La selecció de la llista és incompleta.')
      else {
        const items = texts.filter((_, i) => selected[i]).map(literal),
          unreadable = items.find((x) => x?.kind === 'unavailable')
        if (unreadable) disable(unreadable.reason)
        else params.defaults = { 0: { branches: [{ path: [0], items }] } }
      }
    }
    if (type === 'gh2Text') {
      const val = item(o, 'Contents') ?? ''
      if (item(o, 'Escaping') && val.includes('\\'))
        disable('Seqüències d’escapament de text GH2 sense conversió.')
      else
        params.defaults = {
          0: item(o, 'OneEntryPerLine') ? { branches: [{ path: [0], items: val.split(/\r?\n/) }] } : val,
        }
    }
    if (type === 'unsupported' && floating) {
      if (child(o, 'Inputs')) params.inputNames = [label]
      if (child(o, 'Outputs')) params.outputNames = [label]
    }
    const pivot = params.drawing?.bounds || custom(o, 'Attr.Pivot') || custom(o, 'Attr.Bounds') || [0, 0]
    nodes.push({ id, type, x: pivot[0], y: pivot[1], params })
  }
  const importNotes = nodes.flatMap((node) =>
    (node.params.definition?.importNotes || []).map((note) => (node.params.nickname || node.params.name) + ' · ' + note),
  )
  const known = new Set(requests.map((v) => v.source + '/' + v.target))
  for (const w of outputs) {
    if (known.has(w.source + '/' + w.target) || mirroredOutputs.has(w.source + '/' + w.target)) continue
    const sink = sinks.get(w.target)
    if (sink) {
      requests.push({ ...w, ...sink })
      warn('Cable recuperat de la sortida GH2 amb entrada asimètrica.')
    } else {
      // GH2 enumerates live wires from existing inputs. Keep stale outgoing IDs for inspection.
      importNotes.push('La sortida ' + w.source + ' conserva una referència al port absent ' + w.target + '.')
    }
  }
  for (const r of requests) {
    let src = sources.get(r.source)
    if (!src) {
      src = { from: 'gh2-missing-' + r.source, out: 0 }
      sources.set(r.source, src)
      const to = nodes.find((n) => n.id === r.to)
      nodes.push({
        id: src.from,
        type: 'unsupported',
        x: to.x - 180,
        y: to.y,
        params: { name: 'Font GH2 absent', gh2Missing: r.source },
      })
      warn('Font d’un cable GH2 absent: ' + r.source)
    }
    links.push({ ...src, to: r.to, input: r.input })
  }
  for (const picker of pickers) {
    const targets = outputs
      .filter((w) => sources.get(w.source)?.from === picker.id)
      .map((w) => presetPorts.get(w.target))
      .filter(Boolean)
    const first = targets[0]
    let names = picker.names
    if (!picker.multi && first)
      names = [names.filter((n) => first.has(n)).at(-1) ?? first.keys().next().value]
    const vals = names.map((n) => first?.get(n))
    if (
      !first ||
      vals.some((v) => v === undefined) ||
      targets.some((m) => names.some((n, i) => JSON.stringify(m.get(n)) !== JSON.stringify(vals[i])))
    ) {
      nodes.find((n) => n.id === picker.id).type = 'unsupported'
      picker.report('Falta una definició de predefinits coherent a les entrades de destinació.')
    } else picker.params.defaults = { 0: { branches: [{ path: [0], items: vals }] } }
  }
  for (const n of nodes) {
    for (const opt of Object.values(n.params.portOptions ?? {})) {
      const use = opt.expression?.match(/^x\.Substring\(\s*([A-Za-z_]\w*)\s*\)$/i)
      if (!use) continue
      const matches = shouts.filter((shout) => shout.name === use[1])
      if (matches.length === 1) opt.substringSource = matches[0].id
      else warn('L’expressió GH2 necessita una emissió única anomenada ' + use[1] + '.')
    }
  }
  for (const listener of listeners) {
    const byId = shouts.filter((n) => n.id === listener.source)
    const candidates = byId.length ? byId : shouts.filter((n) => n.name === listener.source)
    if (
      candidates.length === 1 &&
      (listener.index ?? -1) === -1 &&
      !links.some((l) => l.to === listener.id)
    ) {
      links.push({ from: candidates[0].id, out: 0, to: listener.id, input: 0, gh2Wireless: true })
    } else {
      nodes.find((n) => n.id === listener.id).type = 'unsupported'
      listener.report(
        'La font de la connexió sense fils GH2 és absent, ambigua o té un índex sense conversió.',
      )
    }
  }
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const l of links) {
    const n = byId.get(l.to),
      s = byId.get(l.from)
    if (n?.type === 'circle' && l.input === 1 && /Field|Noise/.test(s?.params.gh2Class ?? ''))
      n.type = 'gh2FieldCircle'
  }
  const name = (fileName || 'Grasshopper 2')
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.ghz$/i, '')
  return { name, nodes, links, warnings: [...warnings], ...(importNotes.length ? { importNotes } : {}) }
}
function toBase64(bytes) {
  let data = ''
  for (let i = 0; i < bytes.length; i += 16384)
    data += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(data)
}
function fromBase64(text) {
  if (typeof text !== 'string' || text.length > 134217728) error('Arxiu GH2 conservat invàlid.')
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}

export function parseGrasshopper2(input, fileName = 'Grasshopper 2') {
  const { bytes, entries } = unpack(input)
  const graph = readGraph(parseRoot(entries['Document.root']), fileName)
  graph.gh2Source = { archive: toBase64(bytes), fileName }
  return graph
}
const io = {
  parameterSet: '00000000-1193-48a8-aaee-b330e55149a0',
  links: '00000000-79ac-4cfd-be35-e0ac16d15c1e',
  names: '00000000-0e65-44e3-a44e-f81c20ec53b1',
  mods: '00000000-d22a-4b09-92af-cec49036f042',
  paths: '00000000-955f-4788-8d91-8c0271508d9a',
  path: '00000000-4edf-4b84-8cc9-4112a11949d4',
  slider: '00000000-ae61-4a68-ad31-356dbdee157f',
  constant: '00000000-3125-454a-8b89-a08e909aa09d',
}
const ioField = (id) => field('__ioid', 128, id)
function put(node, name, type, value, index = -1) {
  if (!node) error('Falta una secció que no es pot substituir.')
  const where = node.items.findIndex((f) => f.name === name && f.index === index),
    f = field(name, type, value, index)
  if (where === -1) node.items.push(f)
  else node.items[where] = f
}
function putChild(node, c) {
  const i = node.children.findIndex((s) => s.name === c.name && s.index === c.index)
  if (i < 0) node.children.push(c)
  else node.children[i] = c
}
function sorted(value) {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sorted(value[k])]),
    )
  if (Array.isArray(value)) return value.map(sorted)
  return value
}
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
function diff(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k]))
}
const sys = (t) =>
  t + ', System.Private.CoreLib, Version=10.0.0.0, Culture=neutral, PublicKeyToken=7cec85d7bea7798e'
const rh = (t) =>
  t + ', RhinoCommon, Version=9.0.26287.302, Culture=neutral, PublicKeyToken=552281e97c755530'
const gh = (t) => t + ', Grasshopper2, Version=9.99.9999.9999, Culture=neutral, PublicKeyToken=null'
const scalarField = 'Grasshopper2.Types.Fields.Field',
  constantField = 'Grasshopper2.Types.Fields.Standard.ConstantScalarField'
const mid = '00000000-46cc-48d0-8f88-b9b346dc3f5d',
  integerId = '00000000-f9e1-49e0-abd8-2e9f2778160f'
const paramLiteral = new Map([
  [mid, 'System.Double'],
  [integerId, 'System.Int32'],
  ['00000000-5a4a-454a-afdc-af1d77fc66e8', 'Rhino.Geometry.Point3d'],
  ['00000000-e464-4017-848d-6af9795f5ceb', 'Rhino.Geometry.Plane'],
  ['00000000-dc9e-4c92-9eb7-93e06da50fef', scalarField],
])
function continuous(n, label) {
  if (typeof n !== 'number' || !Number.isFinite(n)) error('Cal un nombre finit per a ' + label + '.')
  return n
}
function coords(v) {
  const p = Array.isArray(v) ? v : (v?.p ?? v?.v)
  if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
    error('Coordenades de punt GH2 invàlides.')
  return p
}
function literalParts(v, t) {
  if (t === 'System.Double' || t === scalarField) return [continuous(v, t)]
  if (t === 'System.Int32') {
    if (!Number.isInteger(v) || v < -2147483648 || v > 2147483647) error('Enter GH2 fora de rang.')
    return [v]
  }
  if (t === 'Rhino.Geometry.Point3d') return coords(v)
  if (t === 'Rhino.Geometry.Plane') {
    if (v?.kind !== 'plane') return [...coords(v), ...world.x, ...world.y]
    const x = coords(v.x ?? v.xAxis),
      y = coords(v.y ?? v.yAxis)
    if (
      Math.abs(Math.hypot(...x) - 1) > 1e-9 ||
      Math.abs(Math.hypot(...y) - 1) > 1e-9 ||
      Math.abs(x.reduce((d, k, i) => d + k * y[i], 0)) > 1e-9
    )
      error('El pla necessita dos eixos ortonormals.')
    return [...coords(v.origin), ...x, ...y]
  }
  error('Tipus persistent GH2 sense escriptura: ' + t + '.')
}
function persistentTree(v, t) {
  const full = t === scalarField ? gh(t) : t.startsWith('System.') ? sys(t) : rh(t)
  const bs = v?.branches ?? [{ path: [0], items: [v] }]
  if (!Array.isArray(bs) || bs.length > 10000) error('Arbre de dades GH2 invàlid.')
  const paths = [],
    branches = [],
    seen = new Set()
  for (const [i, b] of bs.entries()) {
    if (
      !Array.isArray(b.path) ||
      !b.path.length ||
      !b.path.every((x) => Number.isInteger(x) && x >= 0 && x <= 2147483647) ||
      !Array.isArray(b.items) ||
      seen.has(b.path.join(';'))
    )
      error('Branca GH2 invàlida.')
    seen.add(b.path.join(';'))
    paths.push(chunk('i', [field('Path', -4, b.path), ioField(io.path)], [], i))
    const items = [field('λκ', 4, b.items.length), field('τ', 16384, full)],
      nested = []
    if (t === scalarField) {
      for (const [j, v] of b.items.entries()) {
        items.push(field('τ', 16384, gh(constantField), j))
        nested.push(
          chunk('ι', [field('Constant', 1024, literalParts(v, t)[0]), ioField(io.constant)], [], j),
        )
      }
    } else
      items.push(
        field(
          'ι',
          t === 'System.Int32' ? -4 : -1024,
          b.items.flatMap((v) => literalParts(v, t)),
        ),
      )
    branches.push(chunk('β', items, nested, i))
  }
  branches.push(chunk('π', [ioField(io.paths)], [chunk('Paths', [field('n', 4, paths.length)], paths)]))
  return chunk('PersistentData', [field('τ', 16384, full)], branches)
}
function sliderSettings(p) {
  const min = continuous(p.min ?? 0, 'mínim'),
    max = continuous(p.max ?? 10, 'màxim'),
    value = continuous(p.value ?? 5, 'control'),
    step = continuous(p.step ?? 0.1, 'pas')
  const digits = Math.round(-Math.log10(step))
  if (
    !Number.isInteger(digits) ||
    digits < 0 ||
    digits > 15 ||
    Number('1e-' + digits) !== step ||
    !(min < max && min <= value && value <= max) ||
    ![min, max, value].every((v) => Number(v.toFixed(digits)) === v)
  )
    error('El control natiu GH2 requereix increments decimals i valors alineats amb la precisió.')
  return { min, max, value, digits }
}
function setSlider(o, params) {
  const { min, max, value, digits } = sliderSettings(params),
    s = child(o, 'InternalNumber')
  if (!s) error('Falta el control numèric natiu.')
  put(s, 'Decimals', 4, digits)
  put(s, 'Lower', 2048, min)
  put(s, 'Upper', 2048, max)
  put(s, 'Value', 2048, value)
  const br = child(child(o, 'PersistentData'), 'β', 0)
  if (br && item(br, 'λκ') === 1 && br.items.some((i) => i.name === 'ι' && i.index === -1)) {
    const t = br.items.find((i) => i.name === 'ι' && i.index === -1).type
    if (Math.abs(t) !== 1024) error('Format de valor intern del control GH2 desconegut.')
    put(br, 'ι', t, t < 0 ? [value] : value)
  } else if (child(o, 'PersistentData'))
    error('El control conté més dades associades que un valor únic.')
  else putChild(o, persistentTree(value, 'System.Double'))
}
function moveNative(obj, dx, dy) {
  function translate(n) {
    const c = child(n, 'CustomValues')
    if (c)
      for (const key of ['Attr.Pivot', 'Attr.Bounds']) {
        const k = c.items.find((f) => f.name === 'Key' && f.value === key)
        if (!k) continue
        const val = c.items.find((f) => f.name === 'Val' && f.index === k.index)
        if (!val || !Array.isArray(val.value) || ![-512, -1024].includes(val.type))
          error('Coordenades natives opaques.')
        const v = [...val.value]
        v[0] += dx
        v[1] += dy
        put(c, 'Val', val.type, v, k.index)
      }
  }
  translate(obj)
  const pp = ports(obj)
  if (!pp.floating) for (const p of [...pp.inputs, ...pp.outputs]) translate(p)
}
function updateWires(blobs, graphNodes, links) {
  const byId = new Map(),
    groups = new Map(),
    seen = new Set()
  function group(port, side) {
    const g = child(port, side)
    if (g && !groups.has(g)) groups.set(g, [])
    return g
  }
  for (const [i, blob] of blobs.entries()) {
    const obj = child(blob, 'obj'),
      ps = ports(obj)
    const inPorts = ps.inputs.map((p) => ({ id: item(p, 'id'), w: group(p, 'Inputs') }))
    const outPorts = ps.outputs.map((p) => ({ id: item(p, 'id'), w: group(p, 'Outputs') }))
    byId.set(graphNodes[i].id, { inPorts, outPorts })
  }
  for (const l of links) {
    const start = byId.get(l.from)?.outPorts[l.out],
      end = byId.get(l.to)?.inPorts[l.input]
    if (!Number.isInteger(l.out) || !Number.isInteger(l.input) || !start?.w || !end?.w)
      error('Cable sense un port GH2 identificable.')
    const key = start.id + '/' + end.id
    if (seen.has(key)) error('Cable GH2 duplicat.')
    seen.add(key)
    groups.get(start.w).push(end.id)
    groups.get(end.w).push(start.id)
  }
  for (const [g, v] of groups) put(g, 'Ids', -128, v)
}
function writeImported(graph) {
  const { archive, fileName } = graph.gh2Source,
    { bytes, entries } = unpack(fromBase64(archive)),
    root = parseRoot(entries['Document.root'])
  const original = readGraph(root, fileName)
  if (same(graph.nodes, original.nodes) && same(graph.links, original.links)) return bytes
  const blobs = objects(root),
    byId = new Map(graph.nodes.map((n) => [n.id, n]))
  if (byId.size !== original.nodes.length || graph.nodes.length !== original.nodes.length)
    error('L’edició estructural d’un GHZ importat encara no admet afegir o suprimir objectes.')
  for (const [i, old] of original.nodes.entries()) {
    const n = byId.get(old.id)
    if (!n || n.type !== old.type || diff(old, n).some((k) => !['x', 'y', 'params'].includes(k)))
      error('Canvi de tipus o d’identitat GH2 sense conversió.')
    if (i >= blobs.length) {
      if (!same(n, old)) error('Una font absent no es pot editar.')
      continue
    }
    const o = child(blobs[i], 'obj'),
      p = n.params ?? {},
      changes = diff(old.params, p)
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) error('Posició de node invàlida.')
    if (n.x !== old.x || n.y !== old.y) moveNative(o, n.x - old.x, n.y - old.y)
    const allowed =
      old.params.gh2Class.endsWith('.Listen') || old.params.gh2Class.endsWith('.Shout')
        ? []
        : ['nickname']
    if (n.type === 'slider') allowed.push('value', 'min', 'max', 'step')
    if (n.type === 'number' || n.type === 'integer') allowed.push('value', 'defaults')
    if (changes.some((k) => !allowed.includes(k)))
      error(
        'Propietat de «' +
          (old.params.name || old.type) +
          '» sense escriptura fidel: ' +
          changes.filter((k) => !allowed.includes(k)).join(', ') +
          '.',
      )
    if (changes.includes('nickname')) {
      if (typeof p.nickname !== 'string') error('Nom de component GH2 invàlid.')
      put(o, 'UserName', 16384, p.nickname)
    }
    if (n.type === 'slider' && changes.some((k) => k !== 'nickname')) setSlider(o, p)
    if (['number', 'integer'].includes(n.type) && changes.some((k) => k !== 'nickname')) {
      const d = child(o, 'PersistentData')
      if (d?.children.some((b) => item(b, 'μκ') > 0 || b.children.some((s) => s.name === 'μ')))
        error('El valor conserva metadades GH2 pròpies. Canviar-lo perdria aquestes metadades.')
      const value = p.defaults?.[0] ?? p.value
      if (value === undefined) error('Falta el valor persistent GH2.')
      putChild(o, persistentTree(value, n.type === 'number' ? 'System.Double' : 'System.Int32'))
    }
  }
  if (!same(original.links, graph.links)) {
    if (original.nodes.length !== blobs.length)
      error('El document conté fonts externes absents i impedeix modificar-ne els cables.')
    if (
      !same(
        original.links.filter((l) => l.gh2Wireless),
        graph.links.filter((l) => l.gh2Wireless),
      )
    )
      error('L’edició d’una dependència sense fils GH2 encara no admet desament fidel.')
    updateWires(
      blobs,
      original.nodes,
      graph.links.filter((l) => !l.gh2Wireless),
    )
  }
  return pack({ ...entries, 'Document.root': encodeRoot(root) })
}
const authored = new Set([
  'slider',
  'number',
  'integer',
  'pointParam',
  'pointXYZ',
  'vectorXYZ',
  'line',
  'circle',
  'sphere',
  'circle3pt',
  'distance',
  'gh2Panel',
])
const localDefaults = {
  number: [0],
  integer: [0],
  pointParam: [],
  pointXYZ: [0, 0, 0],
  vectorXYZ: [0, 0, 0],
  line: [point([0, 0, 0]), point([10, 0, 0])],
  circle: [world, 5],
  sphere: [world, 5],
  circle3pt: [],
  distance: [point([0, 0, 0]), point([1, 0, 0])],
}
const guidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
function nativeGuid() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  const s = [...b].map((n) => n.toString(16).padStart(2, '0')).join('')
  return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join('-')
}
function nomen(name, chapter = 'Params') {
  return chunk('Nomen', [
    field('Chapter', 16384, chapter),
    field('Info', 16384, ''),
    field('Name', 16384, name),
    field('Rank', 4, 21),
    field('Section', 16384, ''),
    field('Slot', 4, 0),
    ioField(io.names),
  ])
}
function attrs(x, y, pivot = true) {
  const items = [
    field('Count', 4, pivot ? 2 : 1),
    field('Key', 16384, 'Attr.Bounds', 0),
    field('Typ', 4, 106, 0),
    field('Val', -512, [x, y, 90, 28], 0),
  ]
  if (pivot)
    items.push(
      field('Key', 16384, 'Attr.Pivot', 1),
      field('Typ', 4, 102, 1),
      field('Val', -512, [x, y], 1),
    )
  return chunk('CustomValues', items)
}
function groupLinks(side) {
  return chunk(side, [field('Ids', -128, []), ioField(io.links)])
}
function paramNode(label, id, guid, x, y, access, children = [], index = -1, name = 'i', nickname) {
  const fields = [
    field('Access', 4, access),
    field('AccessVariability', 4, 0),
    field('ExpressionEnabled', 1, true),
    field('Requirement', 4, 0),
    ioField(guid),
    field('id', 128, id),
  ]
  if (nickname) fields.push(field('UserName', 16384, nickname))
  return chunk(
    name,
    fields,
    [
      attrs(x, y, name === 'obj'),
      groupLinks('Inputs'),
      chunk('Modifiers', [ioField(io.mods)]),
      nomen(label),
      groupLinks('Outputs'),
      ...children,
    ],
    index,
  )
}
function fresh(graph) {
  if (
    graph.warnings ||
    Object.keys(graph).some((k) => !['format', 'version', 'name', 'nodes', 'links'].includes(k))
  )
    error('El graf conté metadades que no es poden exportar a GH2.')
  const ids = new Set(),
    used = new Set(),
    libraries = new Map(),
    blobs = []
  for (const n of graph.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id || ids.has(n.id))
      error('Identificador local duplicat o buit.')
    ids.add(n.id)
    const type = n.type,
      p = n.params ?? {}
    if (!authored.has(type)) error('Component sense escriptura GH2: ' + (p.nickname || type) + '.')
    const spec = [...gh2Types.values()].find((s) => s.type === type)
    const allowed = [
      'nickname',
      'defaults',
      ...(['number', 'integer', 'slider'].includes(type) ? ['value'] : []),
      ...(type === 'slider' ? ['min', 'max', 'step'] : []),
    ]
    if (
      Object.keys(p).some((k) => !allowed.includes(k)) ||
      Object.keys(n).some((k) => !['id', 'type', 'x', 'y', 'params'].includes(k))
    )
      error('Opcions del component «' + (p.nickname || type) + '» sense conversió GH2.')
    const x = continuous(n.x, 'posició X'),
      y = continuous(n.y, 'posició Y'),
      nodeId = guidPattern.test(n.id) ? n.id.toLowerCase() : nativeGuid()
    if (used.has(nodeId) || nodeId === zero) error('Identitat GH2 duplicada o buida.')
    used.add(nodeId)
    const component = spec.inputs.length > 0 || spec.outputs.length > 0,
      ins = component ? spec.inputs.length : type === 'slider' ? 0 : 1
    if (
      p.defaults &&
      (typeof p.defaults !== 'object' ||
        Object.keys(p.defaults).some((k) => !/^\d+$/.test(k) || +k >= ins))
    )
      error('Valor per a un port GH2 inexistent.')
    if (p.nickname !== undefined && typeof p.nickname !== 'string') error('Nom GH2 incorrecte.')
    let o
    if (!component) {
      o = paramNode(
        spec.name,
        nodeId,
        spec.guid,
        x,
        y,
        type === 'slider' ? 0 : 2,
        [],
        -1,
        'obj',
        p.nickname,
      )
      if (type === 'slider') {
        o.children.push(chunk('InternalNumber', [ioField(io.slider)]))
        put(o, 'GripDisplay', 4, 2)
        put(o, 'GripColour', -512, [0.2, 0.44, 0.36, 1])
        setSlider(o, p)
      } else if (type !== 'gh2Panel') {
        if (p.value !== undefined && p.defaults?.[0] !== undefined && !same(p.value, p.defaults[0]))
          error('Hi ha dos valors persistents diferents al mateix port.')
        const value = p.defaults?.[0] ?? p.value ?? localDefaults[type]?.[0]
        if (value !== undefined) putChild(o, persistentTree(value, paramLiteral.get(spec.guid)))
      } else {
        if (p.defaults) error('El panell de dades GH2 obté els valors dels cables.')
        for (const [k, v] of Object.entries({
          ShowColumns: true,
          ShowIndices: true,
          ShowItems: true,
          ShowMetas: false,
          ShowPaths: true,
          ShowTypes: false,
        }))
          put(o, k, 1, v)
        put(o, 'VerticalOffset', 1024, 0)
      }
    } else {
      const makeSide = (side, ports) =>
        chunk(
          side,
          [field('n', 4, ports.length)],
          ports.map(([name, guid, access], i) => {
            const children = [],
              v = p.defaults?.[i] ?? localDefaults[type]?.[i]
            if (side === 'in' && v !== undefined) {
              const t = paramLiteral.get(guid)
              if (!t) error('Tipus del port «' + name + '» sense escriptura GH2.')
              children.push(persistentTree(v, t))
            }
            return paramNode(
              name,
              nativeGuid(),
              guid,
              x + (side === 'in' ? -30 : 35),
              y + i * 20,
              access,
              children,
              i,
            )
          }),
        )
      o = chunk(
        'obj',
        [field('Threading', 4, 0), ioField(spec.guid), field('id', 128, nodeId)],
        [
          attrs(x, y),
          nomen(spec.name, spec.library),
          chunk(
            'Parameters',
            [field('MetaMixingBehaviour', 4, 2), ioField(io.parameterSet)],
            [makeSide('in', spec.inputs), makeSide('out', spec.outputs)],
          ),
        ],
      )
      if (p.nickname) put(o, 'UserName', 16384, p.nickname)
    }
    const kind =
      (component ? 'component' : 'parameter') +
      ': ' +
      (p.nickname ? '"' + p.nickname + '"' : '«unnamed»')
    blobs.push(
      chunk(
        'blob',
        [
          field('kind', 16384, kind),
          field('name', 16384, spec.className),
          field('pId', 128, spec.plugin),
          field('pName', 16384, spec.library),
        ],
        [o],
        blobs.length,
      ),
    )
    if (!libraries.has(spec.plugin)) libraries.set(spec.plugin, { name: spec.library, ids: new Set() })
    libraries.get(spec.plugin).ids.add(spec.guid)
  }
  updateWires(blobs, graph.nodes, graph.links)
  const root = chunk(
    'Document',
    [field('ViewportDragging', 1, false)],
    [
      chunk('Backup', [field('Method', 4, 0)]),
      chunk(
        'Display',
        [
          field('DrawMeshes', 1, true),
          field('DrawWires', 1, true),
          field('Enabled', 1, true),
          field('OnlySelected', 1, false),
          field('RuleCount', 4, 0),
          field('Throttling', 64, 10000000n),
        ],
        [chunk('_namedRules')],
      ),
      chunk('Objects', [field('No', 4, blobs.length)], blobs),
    ],
  )
  const req = chunk(
    'Requirements',
    [field('count', 4, libraries.size)],
    [...libraries].map(([id, lib], i) =>
      chunk(
        'plugin',
        [
          field('core', 1, true),
          field('id', 128, id),
          field('name', 16384, lib.name),
          field('objects', -128, [...lib.ids]),
          field('version', 8192, [9, 99, 9999, 9999]),
        ],
        [],
        i,
      ),
    ),
  )
  const version = new Uint8Array(25),
    dv = new DataView(version.buffer)
  version[0] = 2
  dv.setUint32(5, 61110891, true)
  dv.setBigInt64(9, 638384544000000000n, true)
  dv.setBigInt64(17, 621355968000000000n + BigInt(Date.now()) * 10000n, true)
  return pack({ version, 'Document.root': encodeRoot(root), 'Requirements.root': encodeRoot(req) })
}
export function encodeGrasshopper2(graph) {
  if (
    !graph ||
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.links) ||
    graph.nodes.length > 5000 ||
    graph.links.length > 30000
  )
    error('Graf GH2 invàlid.')
  return graph.gh2Source ? writeImported(graph) : fresh(graph)
}
