// Native parameter class IDs in GH1 ParameterData. Slot names can be changed by the author.
const generic = '8ec86459-bf01-4409-baee-174d0d2b13d0'
const integer = '2e3ab970-8545-46bb-836c-1c11e5610bce'
const boolean = 'cb95db89-6165-43b6-9c41-5702bc5bf137'
const number = '3e8ca6be-fda8-4aaf-b5c0-3c54c8bb7312'
const matchDefinitions = [
  ['5a13ec19-e4e9-43da-bf65-f93025fa87ca','TrimMode',2,
    ['Sense retall','Retalla l’inici','Retalla el final','Interpela']],
  ['8440fd1b-b6e0-4bdb-aa93-4ec295c213e9','PaddingMode',2,
    ['Sense farciment','Repeteix el primer','Repeteix l’últim','Interpela','Repeteix en cicle','Repeteix en mirall']],
  ['36947590-f0cb-4807-a8f9-9c90c9b20621','CrossMode',1,
    ['Per defecte','Totes les combinacions','Exclou la diagonal','Exclou índexs coincidents',
      'Triangle inferior','Triangle inferior estricte','Triangle superior','Triangle superior estricte']],
]
const matchModes = new Map(matchDefinitions.map(([guid,field,defaultMode,labels])=>[guid,{field,defaultMode,labels}]))
export const replaceNullGuid='f3230ecb-3631-4d6f-86f2-ef4b2ed37f45'
export const listMatchMode = guid => matchModes.get(guid)
export const pairedListPorts = profile => profile==='sort' || profile==='match'
export function acceptsListLayout(guid, ins, outs, base) {
  if (matchModes.has(guid)) return ins.length>0 && ins.length===outs.length && [...ins,...outs].every(id=>id===generic)
  switch (guid) {
    case '59daf374-bc21-4a5e-8282-5504fb7ae9ae':
      return (
        ins.length === 3 &&
        ins[0] === generic &&
        ins[1] === integer &&
        ins[2] === boolean &&
        outs.length > 0 &&
        outs.every((id) => id === generic) &&
        Number.isInteger(base) &&
        base >= 0 &&
        base < outs.length
      )
    case '3249222f-f536-467a-89f4-f0353fba455a':
      return (
        ins.length === 2 &&
        ins[0] === generic &&
        ins[1] === integer &&
        outs.length > 0 &&
        outs.every((id) => id === generic)
      )
    case '6f93d366-919f-4dda-a35e-ba03dd62799b':
      return (
        ins.length > 0 &&
        ins.length === outs.length &&
        ins[0] === number &&
        outs[0] === number &&
        ins.slice(1).every((id) => id === generic) &&
        outs.slice(1).every((id) => id === generic)
      )
    default:
      return true
  }
}

const listItem = '59daf374-bc21-4a5e-8282-5504fb7ae9ae'
const sift = '3249222f-f536-467a-89f4-f0353fba455a'
const sort = '6f93d366-919f-4dda-a35e-ba03dd62799b'
const profiles = new Map([
  [listItem, 'item'],
  [sift, 'sift'],
  [sort, 'sort'],
  ...matchDefinitions.map(([id])=>[id,'match']),
])
export function listPortProfile(node) {
  const guid = node?.params?.componentGuid || node?.type?.match(/^gha\.[^:]+:gh-([a-f0-9-]+)$/i)?.[1]
  return profiles.get(guid?.toLowerCase())
}

export function allowsListPort(profile, count, base, index, action) {
  if (!Number.isInteger(index) || index < 0 || index > count) return false
  if (action === 'insert') {
    if (count >= 2048) return false
    if (profile === 'item') return index === 0 || index === count
    return profile === 'sift' || profile === 'match' || (profile === 'sort' && index > 0)
  }
  if (action !== 'remove' || count <= 1 || index >= count) return false
  if (profile === 'item') return index !== base && (index === 0 || index === count - 1)
  if (profile === 'sort') return count > 2 && index > 0
  return profile === 'sift' || profile === 'match'
}
function defaultPorts(profile, makeId) {
  const create = (name, nickname, typeId, optional = false) => ({
    id: makeId(),
    name,
    nickname,
    typeId,
    optional,
  })
  if (profile === 'match')
    return {
      inputs:['A','B'].map(n=>create('List ('+n+')',n,generic,true)),
      outputs:['A','B'].map(n=>create('List ('+n+')',n,generic)),
    }
  if (profile === 'sort')
    return {
      inputs: [create('Keys', 'K', number), create('Values A', 'A', generic, true)],
      outputs: [create('Keys', 'K', number), create('Values A', 'A', generic)],
    }
  return profile === 'sift'
    ? {
        inputs: [create('List', 'L', generic), create('Sift Pattern', 'P', integer)],
        outputs: [create('Output 0', '0', generic), create('Output 1', '1', generic)],
      }
    : {
        inputs: [create('List', 'L', generic), create('Index', 'i', integer), create('Wrap', 'W', boolean)],
        outputs: [create('Item', 'i', generic)],
      }
}
function initialPorts(profile, p, makeId) {
  const slots = defaultPorts(profile, makeId)
  if (!p.inputNames && !p.outputNames) return slots
  const names = p.outputNames || slots.outputs.map((v) => v.name)
  if (
    !names.length ||
    names.length > 2048 ||
    (profile === 'item' && (p.baseOutputIndex ?? 0) >= names.length)
  )
    throw Error('Disposició anterior dels ports incompatible.')
  if (pairedListPorts(profile)) {
    const ins = p.inputNames || names
    if (ins.length !== names.length || ins.length < (profile==='sort'?2:1))
      throw Error('Els canals de Sort List estan desemparellats.')
    const pairs = ins.map((n, i) => {
      const nickname = profile==='match' ? /^List \((.+)\)$/.exec(n)?.[1]
        : i===0 ? 'K' : typeof n==='string' && n.startsWith('Values ') ? n.slice(7) : null
      if (!nickname) throw Error('No es pot identificar el sobrenom del canal antic.')
      return { name: n, nickname, typeId: profile==='match'||i ? generic : number }
    })
    return {
      inputs: pairs.map((v, i) => ({ ...v, id: makeId(), optional: profile==='match'||i>0 })),
      outputs: pairs.map((v, i) => ({ ...v, name: names[i], id: makeId(), optional: false })),
    }
  }
  if (p.inputNames) {
    if (p.inputNames.length !== slots.inputs.length)
      throw Error('Les entrades fixes anteriors són incompatibles.')
    slots.inputs.forEach((v, i) => {
      v.name = p.inputNames[i]
    })
  }
  slots.outputs = names.map((name, i) => {
    const k = i - (p.baseOutputIndex ?? 0)
    const nickname = profile === 'sift' ? String(i) : k === 0 ? 'i' : k < 0 ? String(k) : '+' + k
    return { id: makeId(), name, nickname, typeId: generic, optional: false }
  })
  return slots
}
function uniqueLetter(ports) {
  const used = new Set(ports.map((v) => v.nickname))
  for (let i = 1; ; i++) {
    let name = '',
      j = i
    while (j) {
      j--
      name = String.fromCharCode(65 + (j % 26)) + name
      j = Math.floor(j / 26)
    }
    if (!used.has(name)) return name
  }
}
export function listPortDescription(profile, side, index, nickname) {
  if (profile === 'sift') return 'Output for sift index ' + index
  if (profile === 'match') return side==='inputs' ? 'List ('+nickname+') to operate on' : 'Adjusted list ('+nickname+')'
  if (profile === 'item') return 'Item at {' + nickname + "'}"
  return side === 'inputs'
    ? 'Optional list of values to sort synchronously'
    : 'Synchronous values in ' + nickname
}
function shiftOptions(src, fields, shift, dst) {
  for (const k of fields) {
    if (!src[k]) continue
    const next = Array.isArray(src[k]) ? [] : {}
    for (const [ix, v] of Object.entries(src[k])) {
      const j = shift(Number(ix))
      if (j >= 0) next[j] = v
    }
    dst[k] = next
  }
}
/** Sort List edits its synchronised data input/output pairs through the input side. */
export function editListPort(graph, node, index, action, makeId = () => crypto.randomUUID()) {
  const profile = listPortProfile(node),
    p = node.params || {}
  if (!profile || p.compiledListIssue || p.variablePortError)
    throw Error('Aquest component no admet aquesta edició de ports.')
  const saved = p.ghVariablePorts || initialPorts(profile, p, makeId)
  const base = p.baseOutputIndex ?? 0
  const count = saved.outputs.length
  if (!allowsListPort(profile, count, base, index, action))
    throw Error('Posició o nombre de ports fora del rang admès.')
  const ins = saved.inputs.map((v) => ({ ...v })),
    outs = saved.outputs.map((v) => ({ ...v }))
  const insert = action === 'insert',
    paired = pairedListPorts(profile)
  const nextBase =
    profile === 'item' && (insert ? index <= base : index < base) ? base + (insert ? 1 : -1) : base
  if (insert) {
    const nickname = paired ? uniqueLetter(ins) : ''
    const port = { name: profile==='match' ? 'List ('+nickname+')' : paired ? 'Values '+nickname : '', nickname, typeId: generic, optional: false }
    outs.splice(index, 0, { ...port, id: makeId() })
    if (paired) ins.splice(index, 0, { ...port, id: makeId(), optional: true })
  } else {
    outs.splice(index, 1)
    if (paired) ins.splice(index, 1)
  }
  outs.forEach((port, i) => {
    if (profile === 'item') {
      const offset = i - nextBase,
        nickname = offset === 0 ? 'i' : offset < 0 ? String(offset) : '+' + offset
      Object.assign(port, { name: offset ? 'Item ' + nickname : 'Item', nickname })
    } else if (profile === 'sift') Object.assign(port, { name: 'Output ' + i, nickname: String(i) })
    else if (i > 0 || profile==='match') {
      const nickname = ins[i].nickname
      ins[i].name = profile==='match' ? 'List ('+nickname+')' : 'Values '+nickname
      Object.assign(port, { name: ins[i].name, nickname })
    }
  })
  const shift = (i) => (insert ? (i >= index ? i + 1 : i) : i > index ? i - 1 : i === index ? -1 : i)
  const next = {
    ...p,
    ghVariablePorts: { inputs: ins, outputs: outs },
    inputNames: ins.map((v) => v.name),
    outputNames: outs.map((v) => v.name),
  }
  if (profile === 'item') next.baseOutputIndex = nextBase
  if (paired) {
    next.optionalPorts = ins.flatMap((v, i) => (v.optional ? [i] : []))
    shiftOptions(p, ['defaults', 'portOptions', 'portModes', 'inputLabels'], shift, next)
  }
  shiftOptions(p, ['outputOptions'], shift, next)
  graph.links = graph.links.flatMap((l) => {
    const input = paired && l.to === node.id ? shift(l.input) : l.input,
      out = l.from === node.id ? shift(l.out) : l.out
    return input < 0 || out < 0 ? [] : input === l.input && out === l.out ? [l] : [{ ...l, input, out }]
  })
  node.params = next
}
