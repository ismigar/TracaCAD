import { randomGuid } from './compiled-legacy-math.js'
import { exoticDateGuid, ghCalendars } from './compiled-date.js'
// Edit the original Grasshopper archive, including when an installed third-party component
// has fields or geometry for which Traça has no runtime implementation.
import { readGHArchive, retainedGHBytes, graphFromGHArchive, isEditableGHNumberSlider } from './gh-files.js'
import { binaryGHArchive, xmlGHArchive } from './gh-archive-encode.js'
import { acceptsListLayout, listPortDescription, listPortProfile,listMatchMode,pairedListPorts,replaceNullGuid } from './gh-list-layout.js'
import { variableProfile, variablePort, expressionParameterId } from './gh-variable-ports.js'
import { validateGraph } from './graph.js'

const chunk = (name, index = -1, items = [], chunks = []) => ({ name, index, items, chunks })
const field = (name, type, value, index = -1) => ({ name, index, type, value })
const like = (a, b) => a.toLowerCase() === b.toLowerCase()
const child = (c, n) => c?.chunks.find((v) => like(v.name, n))
const children = (c, n) =>
  (c?.chunks || []).filter((v) => like(v.name, n)).sort((a, b) => a.index - b.index)
const item = (c, n, i = -1) => c?.items.find((v) => like(v.name, n) && v.index === i)
const value = (c, n) => item(c, n)?.value
const fail = (s) => {
  throw Error('Exportació Grasshopper. ' + s)
}
const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
function same(a, b) {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ak = Object.keys(a).filter((k) => a[k] !== undefined),
    bk = Object.keys(b).filter((k) => b[k] !== undefined)
  return ak.length === bk.length && ak.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
}
function set(c, name, type, val, index = -1) {
  const at = c.items.findIndex((i) => like(i.name, name) && i.index === index)
  if (at < 0) c.items.push(field(name, type, val, index))
  else if (!same(c.items[at].value, val)) c.items[at] = field(c.items[at].name, type, val, index)
}
function replaceList(list, name, records) {
  const start = list.findIndex((c) => like(c.name, name))
  const others = list.filter((c) => !like(c.name, name))
  others.splice(start < 0 ? others.length : start, 0, ...records)
  return others
}
function indexed(c, name, type, values) {
  const old = c.items.filter((i) => like(i.name, name)).sort((a, b) => a.index - b.index)
  if (old.length === values.length && old.every((v, i) => v.index === i && v.value === values[i])) return
  c.items = replaceList(
    c.items,
    name,
    values.map((v, i) => field(name, type, v, i)),
  )
}
function portDescription(op, i) {
  const prefix = ['First', 'Second', 'Third'][i] || 'Additional'
  switch (op) {
    case 'addition':
    case 'subtraction':
    case 'multiplication': {
      const words=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth']
      const n=i+1, suffix=n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'})[n%10]||'th'
      return (words[i] || String(n)+suffix)+' item for '+op
    }
    case 'and':
    case 'or':
      return prefix + ' boolean for ' + op.toUpperCase() + ' operation'
    case 'concat':
      return prefix + ' text fragment'
    case 'entwine':
      return 'Data to entwine'
    case 'merge':
      return 'Data stream ' + (i + 1)
    case 'combine':
      return 'Data to combine'
    default:
      return i
        ? 'Input stream ' + (op === 'weave' ? ' ' : '') + (i - 1)
        : (op === 'weave' ? 'Weave' : 'Pick') + ' pattern of input indices'
  }
}
function treeEntries(v) {
  if (v === undefined) return []
  const branches = v && Array.isArray(v.branches) ? v.branches : [{ path: [0], items: [v] }],
    seen = new Set()
  for (const branch of branches) {
    if (
      !Array.isArray(branch.path) ||
      !branch.path.every((n) => Number.isInteger(n) && n >= 0 && n <= 2147483647) ||
      !Array.isArray(branch.items) ||
      seen.has(String(branch.path))
    )
      fail('Estructura de dades persistent invàlida.')
    seen.add(String(branch.path))
  }
  return branches
}
function dataItems(v, kind, prior) {
  const i32 = (n) => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
  let tag, items
  if (kind === 'Culture' && i32(v) && v >= 0) {
    tag='Culture'
    items=[field('LCID',3,v)]
  } else if (typeof v === 'boolean') {
    tag = 'Boolean'
    items = [field('boolean', 1, v)]
  } else if (typeof v === 'string') {
    tag = 'String'
    items = [field('null_string', 1, false), field('string', 10, v)]
  } else if (typeof v === 'number' && Number.isFinite(v)) {
    const integer =
      kind === 'Integer' || (value(prior, 'TypeName') === 'Grasshopper.Kernel.Types.GH_Integer' && i32(v))
    if (integer && !i32(v)) fail('El patró requereix enters de 32 bits.')
    tag = integer ? 'Integer' : 'Number'
    items = [field('number', integer ? 3 : 6, v)]
  } else if (['point', 'vector'].includes(v?.kind)) {
    const point = v.kind === 'point',
      xyz = point ? v.p : v.v
    if (!Array.isArray(xyz) || xyz.length !== 3 || !xyz.every(Number.isFinite))
      fail('Coordenades invàlides.')
    tag = point ? 'Point' : 'Vector'
    items = [field(point ? 'Coordinate' : 'Vector', 51, xyz)]
  } else fail('Aquesta dada persistent editada no té una representació GH1 admesa.')
  if (kind && kind !== tag) fail('El tipus de la dada persistent és incompatible amb el port.')
  return kind ? items : [field('TypeName', 10, 'Grasshopper.Kernel.Types.GH_' + tag), ...items]
}
function rewritePersistent(port, after, before, kind) {
  if (same(after, before)) return
  const original = child(port, 'PersistentData'),
    prior = treeEntries(before),
    next = treeEntries(after)
  if (after === undefined) {
    port.chunks = port.chunks.filter((c) => c !== original)
    return
  }
  const source = children(original, 'Branch'),
    paths = new Map(source.map((c) => [value(c, 'Path'), c]))
  const byPath = new Map(prior.map((b) => [String(b.path), b.items]))
  const b = next.map((branch, i) => {
    const key = '{' + branch.path.join(';') + '}',
      old = paths.get(key)
    const oldValues = byPath.get(String(branch.path)) || [],
      oldItems = new Map(children(old, 'Item').map(c=>[c.index,c]))
    const record = old || chunk('Branch', i)
    record.index = i
    const items = branch.items.flatMap((v,j) => v == null ? [] : [
      same(v,oldValues[j]) && oldItems.has(j) ? oldItems.get(j) : chunk('Item',j,dataItems(v,kind,oldItems.get(j)))
    ])
    set(record, 'Count', 3, branch.items.length)
    set(record, 'Path', 10, key)
    record.chunks = replaceList(record.chunks, 'Item', items)
    return record
  })
  const data = original || chunk('PersistentData')
  set(data, 'Count', 3, b.length)
  data.chunks = replaceList(data.chunks, 'Branch', b)
  if (!original) port.chunks.push(data)
}
function mappedParams(p, exclude) {
  return Object.fromEntries(Object.entries(p).filter(([k]) => !exclude.has(k)))
}
const basic = new Set(['nickname','ghArithmeticNumberTypes'])
const flexible = new Set([
  ...basic,
  'ghVariablePorts',
  'inputNames',
  'optionalPorts',
  'defaults',
  'portModes',
  'portOptions',
  'inputLabels',
  'joinSeparator',
  'nullGaps',
  'flattenInputs',
])
const listEditable = new Set([
  ...basic,
  'ghVariablePorts',
  'inputNames',
  'outputNames',
  'optionalPorts',
  'baseOutputIndex',
  'defaults',
  'portOptions',
  'portModes',
  'inputLabels',
  'outputOptions',
])
function rewriteListPorts(c, old, node, profile, allIds) {
  const p = node.params,
    b = old.params,
    before = b.ghVariablePorts,
    now = p.ghVariablePorts
  const data = child(c, 'ParameterData')
  if (
    !now ||
    !data ||
    !Array.isArray(now.inputs) ||
    !Array.isArray(now.outputs) ||
    now.inputs.length > 2048 ||
    now.outputs.length > 2048 ||
    !same(
      p.inputNames,
      now.inputs.map((v) => v.name),
    ) ||
    !same(
      p.outputNames,
      now.outputs.map((v) => v.name),
    ) ||
    !same(
      p.optionalPorts || [],
      now.inputs.flatMap((v, i) => (v.optional ? [i] : [])),
    ) ||
    !acceptsListLayout(
      p.componentGuid,
      now.inputs.map((v) => v.typeId),
      now.outputs.map((v) => v.typeId),
      p.baseOutputIndex ?? 0,
    )
  )
    fail('Disposició de ports de llista incompatible.')
  if (!pairedListPorts(profile) && !same(now.inputs, before.inputs))
    fail('Les entrades fixes han de conservar la identitat i el tipus.')
  if (
    profile === 'item' &&
    now.outputs[p.baseOutputIndex ?? 0].id !== before.outputs[b.baseOutputIndex ?? 0].id
  )
    fail('La sortida central de List Item ha de conservar la identitat.')
  if (profile === 'sort') {
    if (
      now.inputs.length < 2 ||
      now.inputs[0].id !== before.inputs[0].id ||
      now.outputs[0].id !== before.outputs[0].id
    )
      fail('La llista de claus i almenys un canal de valors són obligatoris.')
  }
  if (pairedListPorts(profile)) {
    const previousInputs = new Map(before.inputs.map((v, i) => [v.id, i])),
      previousOutputs = new Map(before.outputs.map((v, i) => [v.id, i]))
    if (now.inputs.some((v, i) => previousInputs.get(v.id) !== previousOutputs.get(now.outputs[i].id)))
      fail('Els ports de cada canal sincronitzat han de conservar el seu parell.')
  }
  for (const side of ['inputs', 'outputs']) {
    const input = side === 'inputs',
      tag = input ? 'Input' : 'Output'
    const original = children(data, tag + 'Param'),
      seen = new Set()
    const previous = new Map(before[side].map((s, i) => [s.id, i]))
    const updated = now[side].map((s, i) => {
      const oi = previous.get(s.id),
        prior = before[side][oi]
      if (
        !guid.test(s.id) ||
        seen.has(s.id) ||
        (!prior && allIds.has(s.id)) ||
        typeof s.name !== 'string' ||
        typeof s.nickname !== 'string' ||
        typeof s.optional !== 'boolean'
      )
        fail('Identitat o tipus de port incorrecte a ' + p.name + '.')
      seen.add(s.id)
      allIds.add(s.id)
      const port = prior ? original[oi] : chunk(tag + 'Param', i)
      port.index = i
      set(port, 'InstanceGuid', 9, s.id)
      set(port, 'Name', 10, s.name)
      set(port, 'NickName', 10, s.nickname)
      set(port, 'Optional', 1, s.optional)
      if (!prior || s.nickname !== prior.nickname || s.name !== prior.name)
        set(port, 'Description', 10, listPortDescription(profile, side, i, s.nickname))
      if (!prior) {
        set(port, 'SourceCount', 3, 0)
        if (profile !== 'item') set(port, 'Access', 3, 1)
        if (!input && profile !== 'sort') set(port, 'Mutable', 1, false)
      }
      for (const k of input ? ['portModes', 'portOptions', 'inputLabels'] : ['outputOptions'])
        if (!same(p[k]?.[i], prior ? b[k]?.[oi] : undefined))
          fail('Una opció de distribució del port editada requereix una conversió addicional.')
      if (input) {
        const kind =
          profile === 'sort' && i === 0
            ? 'Number'
            : ['item','sift'].includes(profile) && i === 1
              ? 'Integer'
              : profile === 'item' && i === 2
                ? 'Boolean'
                : null
        rewritePersistent(port, p.defaults?.[i], prior ? b.defaults?.[oi] : undefined, kind)
      }
      return port
    })
    set(data, tag + 'Count', 3, updated.length)
    indexed(
      data,
      tag + 'Id',
      9,
      now[side].map((v) => v.typeId),
    )
    data.chunks = replaceList(data.chunks, tag + 'Param', updated)
  }
  if (profile === 'item' && b.baseOutputIndex !== p.baseOutputIndex)
    set(c, 'BaseOutputIndex', 3, p.baseOutputIndex)
}

function rewriteVariable(c, old, node, spec, allIds) {
  const b = old.params,
    p = node.params,
    data = spec.legacy ? c : child(c, 'ParameterData'),
    tag = spec.legacy ? 'param_input' : 'InputParam',
    prior = b.ghVariablePorts,
    now = p.ghVariablePorts
  if (!data || !now || p.variablePortError || !same(now.outputs, prior.outputs))
    fail('Les sortides o la signatura variable han canviat.')
  const list = now.inputs
  if (
    !Array.isArray(list) ||
    list.length < (spec.legacy ? 0 : spec.min) ||
    list.length > 2048 ||
    !same(
      p.inputNames,
      list.map((v) => v.name),
    ) ||
    !same(
      p.optionalPorts || [],
      list.flatMap((v, i) => (v.optional ? [i] : [])),
    )
  )
    fail('Disposició de ports incompatible.')
  const oldPorts = children(data, tag),
    byId = new Map(prior.inputs.map((v, i) => [v.id, i]))
  const used = new Set()
  const kind = spec.op === 'and' || spec.op === 'or' ? 'Boolean' : spec.op === 'concat' ? 'String' : null
  const ports = list.map((v, i) => {
    const oi = byId.get(v.id),
      was = oi === undefined ? null : prior.inputs[oi]
    if (
      !guid.test(v.id) ||
      used.has(v.id) ||
      (!was && allIds.has(v.id)) ||
      v.typeId !== variablePort(spec, i).typeId ||
      typeof v.name !== 'string' ||
      typeof v.nickname !== 'string'
    )
      fail('Identitat o tipus de port incorrecte a ' + node.params.name + '.')
    used.add(v.id)
    allIds.add(v.id)
    const port = was ? oldPorts[oi] : chunk(tag, i)
    port.index = i
    set(port, 'InstanceGuid', 9, v.id)
    set(port, 'Name', 10, v.name)
    set(port, 'NickName', 10, v.nickname)
    if ((!was || oi !== i) && spec.op!=='expression') {
      const describe = index => spec.formatBase ?
        'Data to insert at {'+(index-spec.formatBase)+'} '+(spec.formatBase===1?'tags':'placeholders') :
        spec.legacy ? 'Input stream #'+index : portDescription(spec.op,index)
      const expected = describe(i)
      if (!was || value(port, 'Description') === describe(oi))
        set(port, 'Description', 10, expected)
    }
    if (!was || v.optional !== was.optional) set(port, 'Optional', 1, !!v.optional)
    if (!was) {
      set(port, 'SourceCount', 3, 0)
      if (spec.formatBase || spec.op==='expression') set(port,'Mutable',1,false)
      if (spec.legacy) {
        set(port, 'Access', 3, 2)
        set(port, 'Mutable', 1, false)
      }
    }
    for (const k of ['portModes', 'portOptions', 'inputLabels'])
      if (!same(p[k]?.[i], was ? b[k]?.[oi] : undefined))
        fail('Una opció de distribució del port editada requereix una conversió addicional.')
    if (v.typeId===expressionParameterId) {
      const current=p.defaults?.[i]??'', previous=b.defaults?.[oi]??''
      if (!same(current,previous)) {
        if(typeof current!=='string') fail('La fórmula del port ha de ser un text.')
        set(port,'Equation',10,current)
      }
      return port
    }
    rewritePersistent(
      port,
      p.defaults?.[i],
      was ? b.defaults?.[oi] : undefined,
      spec.pattern && i === 0 ? 'Integer' : spec.formatBase && i<spec.formatBase ? (i===0?'String':'Culture') : kind,
    )
    return port
  })
  if (spec.formatBase && list.slice(0,spec.formatBase).some((v,i)=>v.id!==prior.inputs[i].id))
    fail('La plantilla i la cultura han de conservar la seva identitat.')
  if (spec.expressionBase===1 && list[0].id!==prior.inputs[0].id)
    fail('El port de l’expressió ha de conservar la seva identitat.')
  if (spec.pattern && list[0].id !== prior.inputs[0].id) fail('El patró ha de conservar la seva identitat.')
  if (spec.legacy) {
    const input=child(c,'VariableInput')
    if (!input) fail('Falta el registre variable original de Merge Multiple.')
    set(input,'Count',3,ports.length)
    indexed(input,'ID',9,list.map(v=>v.typeId))
    indexed(input,'Name',10,list.map(v=>v.name))
    indexed(input,'Description',10,ports.map(port=>value(port,'Description')))
    indexed(input,'Access',3,ports.map(port=>value(port,'Access')))
    indexed(input,'Mutable',1,ports.map(port=>value(port,'Mutable')===true))
    indexed(input,'Optional',1,list.map(v=>v.optional))
  } else {
    set(data,'InputCount',3,ports.length)
    indexed(data,'InputId',9,list.map(p=>p.typeId))
  }
  data.chunks = replaceList(data.chunks,tag,ports)
  const prop =
    spec.op === 'concat'
      ? ['joinSeparator', 'JoinSeparator', 10]
      : spec.op === 'weave'
        ? ['nullGaps', 'NullGaps', 1]
        : spec.op === 'entwine'
          ? ['flattenInputs', 'FlattenInputs', 1]
          : null
  if (prop && !same(b[prop[0]], p[prop[0]])) set(c, prop[1], prop[2], p[prop[0]])
}
function objectIO(obj) {
  const c = child(obj, 'Container'),
    data = child(c, 'ParameterData')
  const ins = children(data || c, data ? 'InputParam' : 'param_input'),
    outs = children(data || c, data ? 'OutputParam' : 'param_output')
  return { id: value(c, 'InstanceGuid'), c, ins, outs, floating: !data && !ins.length && !outs.length }
}
function wireTargets(graph, outputs) {
  const byTarget = new Map()
  for (const { to, input, from, out } of graph.links) {
    const guid = outputs.get(from)?.[out]
    if (!guid) fail('No es pot identificar una sortida per al cable seleccionat.')
    if (!byTarget.has(to)) byTarget.set(to, new Map())
    const indices = byTarget.get(to)
    if (!indices.has(input)) indices.set(input, [])
    indices.get(input).push(guid)
  }
  return byTarget
}
function moveNode(c, b, n) {
  if (n.x === b.x && n.y === b.y) return
  let attrs = child(c, 'Attributes')
  if (!attrs) {
    attrs = chunk('Attributes')
    c.chunks.push(attrs)
  }
  const bounds = item(attrs, 'Bounds'),
    pivot = item(attrs, 'Pivot')
  if (bounds) {
    const v = [...bounds.value]
    v[0] += n.x - b.x
    v[1] += n.y - b.y
    set(attrs, 'Bounds', bounds.type, v)
  }
  if (pivot || !bounds) set(attrs, 'Pivot', pivot?.type || 31, [n.x, n.y])
}
export async function encodeImportedGH(graph, format = graph.ghPortArchive?.format) {
  if (!['gh', 'ghx'].includes(format)) fail('Format de sortida incorrecte.')
  validateGraph(graph)
  const bytes = await retainedGHBytes(graph.ghPortArchive)
  const archive = await readGHArchive(bytes, true)
  if (archive.format !== graph.ghPortArchive.format) fail('El format de l’origen conservat és incoherent.')
  const baseline = await graphFromGHArchive(archive.root),
    definition = child(archive.root, 'Definition')
  // The Workbench uses the input file name for an archive with an empty document name.
  // It is a display fallback; an unmodified archive keeps its original document title.
  const titleChanged = graph.name !== baseline.name && graph.name !== graph.ghPortArchive.titleFallback
  if (titleChanged) {
    const props = child(definition, 'DefinitionProperties')
    if (!props || typeof graph.name !== 'string') fail('El nom del document és invàlid.')
    set(props, 'Name', 10, graph.name)
  }
  if (
    !titleChanged &&
    archive.format === format &&
    same(baseline.nodes, graph.nodes) &&
    same(baseline.links, graph.links)
  )
    return bytes
  const previous = new Map(baseline.nodes.map((n) => [n.id, n])),
    records = children(child(definition, 'DefinitionObjects'), 'Object').map(objectIO)
  const entries = new Map(records.map((o) => [o.id, o])),
    ids = new Set(),
    outputs = new Map()
  for (const o of records) {
    for (const p of [o.c, ...o.ins, ...o.outs]) ids.add(value(p, 'InstanceGuid'))
    outputs.set(o.id, o.floating ? [o.id] : o.outs.map((p) => value(p, 'InstanceGuid')))
  }
  for (const n of baseline.nodes)
    if (n.params?.sourceGuid && !entries.has(n.id)) outputs.set(n.id, [n.params.sourceGuid])
  if (graph.nodes.length !== previous.size)
    fail(
      'Afegir o eliminar components requereix una altra conversió. Pots desar aquests canvis com a graf de Traça.',
    )
  const originalWires = wireTargets(baseline, outputs)
  for (const n of graph.nodes) {
    if (listPortProfile(previous.get(n.id)) && n.params?.ghVariablePorts?.outputs)
      outputs.set(n.id,n.params.ghVariablePorts.outputs.map(v=>v.id))
  }
  const wires = wireTargets(graph, outputs)
  for (let n of graph.nodes) {
    const old = previous.get(n.id),
      o = entries.get(n.id)
    if (!old || old.type !== n.type) fail('Identitat o classe de component modificada.')
    if (!o) {
      if (!same(old, n)) fail('Una font absent ha canviat.')
      continue
    }
    const spec = variableProfile(old),
      profile = listPortProfile(old),
      editable = !!((spec || profile) && old.params.ghVariablePorts && !old.params.variablePortError && !old.params.compiledListIssue)
    if (editable && (profile || spec?.operand || spec?.legacy || spec?.formatBase || spec?.op==='expression') && !n.params.ghVariablePorts) {
      if (!same(n.params.inputNames,old.params.inputNames) || !same(n.params.outputNames,old.params.outputNames) ||
          (n.params.baseOutputIndex??0)!==(old.params.baseOutputIndex??0)) fail('El disseny del graf anterior no correspon als ports guardats.')
      n={...n,params:{...n.params,ghVariablePorts:old.params.ghVariablePorts}}
    }
    const excluded = new Set(editable ? (profile ? listEditable : flexible) : basic)
    if (spec?.expressionBase===0) {
      excluded.add('ghExpression')
      if (n.params.ghExpression!==old.params.ghExpression) {
        if(typeof n.params.ghExpression!=='string') fail('L’expressió ha de ser un text.')
        set(o.c,'Expression',10,n.params.ghExpression)
      }
    }
    if (old.params.componentGuid===randomGuid) {
      excluded.add('ghRandomIntegers')
      if ((n.params.ghRandomIntegers??false)!==old.params.ghRandomIntegers) {
        if(typeof n.params.ghRandomIntegers!=='boolean') fail('L’opció d’enters ha de ser booleana.')
        let table=child(o.c,'ValueTable')
        if(!table) {
          table=chunk('ValueTable')
          o.c.chunks.push(table)
        }
        set(table,'Integers',1,n.params.ghRandomIntegers)
      }
    }
    if (old.params.componentGuid===replaceNullGuid) {
      excluded.add('replaceInvalids')
      const mode=n.params.replaceInvalids??old.params.replaceInvalids
      if (typeof mode!=='boolean') fail('Opció de substitució de valors invàlids incorrecta.')
      if (mode!==old.params.replaceInvalids) set(o.c,'ReplaceInvalids',1,mode)
    }
    const matching=listMatchMode(old.params.componentGuid)
    if (matching) {
      excluded.add('listMatchMode')
      const mode=n.params.listMatchMode??old.params.listMatchMode
      if (!Number.isInteger(mode)||mode<0||mode>=matching.labels.length) fail('Mode d’aparellament invàlid.')
      if (mode!==old.params.listMatchMode) set(o.c,matching.field,3,mode)
    }
    if (old.params.componentGuid===exoticDateGuid) {
      excluded.add('ghCalendar')
      if (n.params.ghCalendar!==old.params.ghCalendar) {
        if (!ghCalendars.some(v=>v.id===n.params.ghCalendar)) fail('El calendari seleccionat no és vàlid.')
        set(o.c,'Calendar',3,n.params.ghCalendar)
      }
    }
    if (isEditableGHNumberSlider(old) && n.params.value !== old.params.value) {
      const slider = child(o.c, 'Slider'), nativeValue = item(slider, 'Value')
      const next = n.params.value
      const { min, max, step } = old.params
      const units = next / step
      if (nativeValue?.type !== 6 || !Number.isFinite(next) ||
          next < min || next > max || !Number.isSafeInteger(Math.round(units)) ||
          Math.abs(units - Math.round(units)) > Math.max(1e-8, Math.abs(units) * Number.EPSILON * 4))
        fail('El valor del control no correspon als límits o a la precisió del Grasshopper original.')
      excluded.add('value')
      set(slider, 'Value', nativeValue.type, next)
    }
    if (!same(mappedParams(n.params, excluded), mappedParams(old.params, excluded)))
      fail('El component ' + old.params.name + ' té propietats editades que encara no es poden escriure.')
    if (n.params.nickname !== old.params.nickname) set(o.c, 'NickName', 10, n.params.nickname)
    if (n.type === 'group' && (n.x !== old.x || n.y !== old.y))
      fail('La posició del grup es calcula a partir dels membres.')
    moveNode(o.c, old, n)
    const before = originalWires.get(n.id),
      after = wires.get(n.id)
    let formerly
    if (editable) {
      formerly = new Map(old.params.ghVariablePorts.inputs.map((v, i) => [v.id, i]))
      if (!same(n.params, old.params)) {
        if(profile) rewriteListPorts(o.c,old,n,profile,ids)
        else rewriteVariable(o.c, old, n, spec, ids)
      }
      const data = child(o.c,'ParameterData')
      o.ins = children(data||o.c,data?'InputParam':'param_input')
    }
    const ports = o.floating ? [o.c] : o.ins
    if (after && Array.from(after.keys()).some((i) => !ports[i]))
      fail('Un cable apunta fora dels ports presents.')
    for (const [i, port] of ports.entries()) {
      const oi = formerly ? formerly.get(value(port, 'InstanceGuid')) : i,
        original = before?.get(oi) || [],
        current = after?.get(i) || []
      if (!same(original, current)) {
        indexed(port, 'Source', 9, current)
        set(port, 'SourceCount', 3, current.length)
      }
    }
  }
  return format === 'gh' ? binaryGHArchive(archive.root) : xmlGHArchive(archive.root)
}
