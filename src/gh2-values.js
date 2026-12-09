import {colour, fromSpace} from './gh2-colour-space.js'
export {colour} from './gh2-colour-space.js'
// Structured values carry native units and colour channels across wires.
import { child, children, item } from './gh2-archive.js'
import { arithmetic } from './graph-math.js'
import { knownNotation } from './gh2-notations.js'
import { readRandomValue } from './gh2-random-values.js'
import { readGH2Function } from './gh2-functions.js'
import { readStoredField } from './gh2-fields.js'

export const unknown = (reason) => ({ kind: 'unavailable', reason })
export const angle = (value, unit = 0) => {
  const convert = [
    (v) => v,
    (v) => (v * Math.PI) / 180,
    (v) => v * 2 * Math.PI,
    (v) => Math.asin(Math.sqrt(v)),
    (v) => Math.atan(v / 100),
    null,
    (v) => (v * Math.PI) / 180,
  ]
  const radians = convert[unit]?.(value)
  return Number.isFinite(value) && Number.isFinite(radians)
    ? { kind: 'gh2Angle', value, unit, radians }
    : unknown('Angle GH2 sense unitat o valor admès.')
}
export function rectangleValue(plane, xa, xb, ya, yb) {
  const corners = [
    [xa, ya],
    [xb, ya],
    [xb, yb],
    [xa, yb],
    [xa, ya],
  ].map(([x, y]) => plane.origin.map((v, i) => v + x * plane.x[i] + y * plane.y[i]))
  return {
    kind: 'shape',
    op: 'Polyline',
    gh2Type: 'rectangle',
    plane,
    args: [corners],
    x: { kind: 'domain', min: xa, max: xb },
    y: { kind: 'domain', min: ya, max: yb },
  }
}
export const triangleValue = (points) => ({
  kind: 'shape',
  op: 'Polyline',
  gh2Type: 'triangle',
  points,
  args: [[...points, points[0]]],
  plane: { kind: 'plane', origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
})
export function storedColour(channels, alpha, space) {
  try { return fromSpace(space, channels, alpha) }
  catch (error) { return unknown(error.message) }
}
export function readColour(n) {
  if (!n) return unknown('Falta el color GH2.')
  return storedColour(
    [0, 1, 2, 3].map((i) => item(n, 'Channel', i)),
    item(n, 'Alpha'),
    item(n, 'Space'),
  )
}
export function readGradient(n) {
  const gripList = child(n, 'Grips'),
    m = child(n, 'Mapping')
  if (!gripList) return unknown('Falten les parades del gradient GH2.')
  const stops = children(gripList, 'i').map((g) => {
    const incoming = readColour(child(g, 'In')),
      out = child(g, 'Out')
    return { t: item(g, 'Parameter'), incoming, outgoing: out ? readColour(out) : incoming }
  })
  if (
    stops.some(
      (g) => !Number.isFinite(g.t) || g.incoming.kind !== 'colour' || g.outgoing.kind !== 'colour',
    ) ||
    !stops.length
  )
    return unknown('Una parada del gradient té un color o un paràmetre sense conversió.')
  return {
    kind: 'gh2Gradient',
    stops,
    space: item(n, 'Space'),
    interpolation: item(n, 'Interpolation'),
    domain: m ? [item(m, 'WorldLower'), item(m, 'WorldUpper')] : [0,0],
    autoBounds: m ? [item(m, 'AutoLower') === true, item(m, 'AutoUpper') === true] : [false,false],
    range: m ? [item(m, 'GradientLower'), item(m, 'GradientUpper')] : [stops[0].t,stops.at(-1).t],
  }
}
export function readNested(type, n) {
  if(type==='Grasshopper2.Types.Shapes.AssetStyling'){
    const colour=item(n,'Colour'), shading=item(n,'Shading')
    if(!Number.isInteger(colour)||colour<0||colour>5||!Number.isInteger(shading)||shading<0||shading>5)
      return unknown('Estil de figura GH2 sense conversió.')
    return {kind:'gh2AssetStyle',colour,shading}
  }
  if (!n) return undefined
  if (type === 'Grasshopper2.Types.NTuple' && item(n,'__ioid')==='00000000-383b-45f5-af4a-69f0c397db09') {
    const fields=Object.create(null), count=item(n,'Count')
    if(!Number.isSafeInteger(count)||count<0||count>256)return unknown('Tupla GH2 amb longitud invàlida.')
    for(let i=0;i<count;i++){
      const name=item(n,'Name',i),entry=child(n,'Item',i),value=item(entry,'ι'),typeName=item(entry,'τ')?.split(',')[0]
      if(typeof name!=='string'||Object.hasOwn(fields,name)||!['System.String','System.Boolean','System.Int32','System.Double'].includes(typeName)||value==null)
        return unknown('Tupla GH2 amb un camp no interpretable.')
      fields[name]=value
    }
    return {kind:'gh2Tuple',fields}
  }
  if (type === 'Grasshopper2.Data.Path') {
    const indices = item(n, 'Path')
    return Array.isArray(indices) && indices.every(Number.isSafeInteger)
      ? { kind: 'gh2Path', indices }
      : unknown('Camí GH2 amb índexs no vàlids.')
  }
  if(type==='Grasshopper2.Data.Meta.MetaData'&&item(n,'__ioid')==='00000000-3083-4573-b36e-50803b2b2e3f') {
    const entries=Object.create(null),count=item(n,'N')
    if(!Number.isInteger(count)||count<0||count>2048)return unknown('Recompte de metadades GH2 invàlid.')
    for(let i=0;i<count;i++){
      const name=item(n,'n',i),tag=item(n,'t',i),value=item(n,'v',i)
      if(!Array.isArray(name)||!name.length||name.some(x=>typeof x!=='string'||!x))return unknown('Nom de metadada GH2 invàlid.')
      if(tag===50&&child(n,'v',i)?.items.some(x=>x.name==='Space'))entries[name.join('·')]=readColour(child(n,'v',i))
      else if((typeof value==='number'&&Number.isFinite(value))||typeof value==='string'||typeof value==='boolean')entries[name.join('·')]=value
      else return unknown('Valor de metadada GH2 sense conversió: '+name.join('·'))
    }
    return {kind:'gh2Metadata',entries}
  }
  switch (item(n, '__ioid')) {
    case '00000000-b73f-472f-82f8-36e0cfdab6f4':
      return (item(n, 'Segments') ?? []).join('·')
    case '00000000-9e7c-4faf-87c4-673462299b4a':
      return { kind: 'gh2Units', system: item(n, 'System'), factor: item(n, 'Factor') }
    case '00000000-51b5-482e-a9cd-e356b78383d0':
      return angle(item(n, 'Angle'), item(n, 'Kind'))
    case '00000000-c3b4-48fe-9367-bb4402cf6471':
      return readColour(n)
    case '00000000-078f-4d74-9913-1149129256c2':
      return readGradient(n)
    case '00000000-3125-454a-8b89-a08e909aa09d':
      return item(n, 'Constant')
    case '00000000-410c-437a-8a3d-262ac9bf3701': {
      const value = item(n, 'Constant')
      return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
        ? { kind: 'vector', v: value }
        : unknown('Camp vectorial constant GH2 invàlid.')
    }
    case '00000000-4208-446c-b1b3-46c97d6e51e4':
      return { kind: 'gh2Random', algorithm: item(n, 'Algorithm'), seed: item(n, 'Seed') }
    case '00000000-11ac-438f-9612-6833666f90d0':
      return { kind: 'gh2Locus', mode: item(n, 'Kind'), value: item(n, 'Value') }
  }
  return readStoredField(n) ?? readGH2Function(n) ?? readRandomValue(type, n)
}
const decimal = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?'
export function literal(input) {
  const s = String(input ?? '').trim()
  if (new RegExp('^' + decimal + '$').test(s) && Number.isFinite(Number(s))) return Number(s)
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true'
  if (/^"(?:[^"\\]|\\.)*"$/.test(s)) {
    try {
      return JSON.parse(s)
    } catch {}
  }
  const a = s.match(new RegExp('^(' + decimal + ')\\s*(degrees?|deg|°|radians?|rad|turns?)$', 'i'))
  if (a) return angle(Number(a[1]), /^(deg|°)/i.test(a[2]) ? 1 : /^turn/i.test(a[2]) ? 2 : 0)
  const pt = s.match(
    new RegExp(
      '^\\(\\s*(' + decimal + ')\\s*,\\s*(' + decimal + ')(?:\\s*,\\s*(' + decimal + '))?\\s*\\)$',
    ),
  )
  if (pt)
    return pt[3] !== undefined
      ? { kind: 'point', p: pt.slice(1).map(Number) }
      : { kind: 'domain', min: Number(pt[1]), max: Number(pt[2]) }
  const known = knownNotation(s, literal)
  if (known !== undefined) return known
  return unknown('Notació GH2 sense conversió: ' + s.slice(0, 90))
}
export function gh2ValueText(v) {
  if (v?.kind === 'gh2BigInteger') return v.digits
  if(v?.kind==='gh2Path') return '{'+v.indices.join(';')+'}'
  if (v?.kind === 'gh2Angle')
    return (
      String(Number(v.value.toPrecision(12))) +
      ([' rad', '°', ' voltes', ' spread', ' %', '', '°'][v.unit] ?? '')
    )
  if (v?.kind === 'gh2Gradient') return v.name ?? 'Gradient (' + v.stops.length + ' parades)'
  if (v?.kind === 'gh2Function') return v.expression || v.name || 'Funció ' + (v.type ?? '')
  if (v?.gh2Type === 'triangle')
    return 'Triangle (' + v.points.map((p) => p.join(', ')).join(' / ') + ')'
  if (v?.kind === 'gh2Locus') return ['Paràmetre', 'Longitud', 'Fracció', 'Punt'][v.mode] + ' ' + v.value
  if (v?.kind === 'gh2Random') return 'Generador ' + v.algorithm + ' (' + v.seed + ')'
  if (v?.kind === 'colour' && Array.isArray(v.gh2Channels)) {
    const name = {
      0: 'sRGB',
      1: 'RGB lineal',
      2: 'HSL',
      3: 'HSV',
      4: 'H*SP',
      10: 'CMY',
      11: 'CMYK',
      20: 'Lab',
      21: 'XYZ',
      22: 'Yxy',
    }[v.gh2Space]
    return name + ' (' + v.gh2Channels.map((x) => Number(x.toFixed(5))).join(', ') + ')'
  }
  if (v?.kind === 'gh2Drawing') return 'Dibuix'
  if (v?.kind === 'gh2TreeView') return v.paths.length + ' branques'
  if (v?.kind === 'gh2Units') return 'Unitats GH2 ' + v.system + ' (×' + v.factor + ')'
  if (v?.kind === 'gh2Date') return v.iso
  if (v?.kind === 'gh2Datum') return String(v.value)
  return undefined
}
export function expression(code, vars) {
  const conditional=String(code).match(/^\s*(.+?)\s*(<=|>=|==|!=|<|>)\s*([^?]+)\?([^:]+):(.+)$/)
  if(conditional){
    const [,left,op,right,yes,no]=conditional,a=arithmetic(left,vars),b=arithmetic(right,vars)
    const condition={'<':a<b,'>':a>b,'<=':a<=b,'>=':a>=b,'==':a===b,'!=':a!==b}[op]
    return expression(condition?yes:no,vars)
  }
  const s = String(code ?? '').trim()
  if (!s.includes('"') && !/\bround\s*\(/i.test(s)) return arithmetic(s, vars)
  // Format expressions in native examples concatenate quoted text with rounded values.
  const terms = s.match(/"(?:[^"\\]|\\.)*"|[^"+]+|\+/g) || []
  const values = []
  let expectValue = true
  for (const raw of terms) {
    const part = raw.trim()
    if (!part) continue
    if (!expectValue) {
      if (part !== '+') throw Error('Concatenació GH2 no admesa.')
      expectValue = true
      continue
    }
    if (part === '+') throw Error('Falta un valor de la concatenació.')
    if (part.startsWith('"')) values.push(JSON.parse(part))
    else {
      const round = part.match(/^round\s*\(\s*([^,()]+?)\s*(?:,\s*(\d+)\s*)?\)$/i)
      if (round) {
        const n = arithmetic(round[1], vars),
          factor = 10 ** Number(round[2] || 0),
          m = n * factor,
          lo = Math.floor(m)
        values.push((m - lo === 0.5 ? (lo % 2 === 0 ? lo : lo + 1) : Math.round(m)) / factor)
      } else values.push(arithmetic(part, vars))
    }
    expectValue = false
  }
  if (expectValue || !values.length) throw Error('Expressió GH2 incompleta.')
  return values.some((v) => typeof v === 'string') ? values.join('') : values.reduce((a, b) => a + b, 0)
}
