import { count } from './graph-gh2-list.js'
import { V } from './math.js'

function bool(v) {
  if (v === true || v === false) return v
  if (Number.isFinite(v)) return v !== 0
  if (typeof v === 'string' && /^(true|false)$/i.test(v)) return v.toLowerCase() === 'true'
  throw Error('La màscara ha de contenir valors booleans.')
}
const one = (items, path = [0]) => ({ branches: [{ path, items }] })
const valueOf = (v) => (v?.kind === 'gh2Datum' ? v.value : v)
function decorate(v, meta) {
  return typeof v === 'object' && v !== null
    ? { ...v, gh2Meta: { ...v.gh2Meta, ...meta } }
    : { kind: 'gh2Datum', value: v, gh2Meta: { ...meta } }
}
function pointAnchor(shape) {
  if (shape?.kind === 'point') return shape.p
  if (shape?.kind === 'plane') return shape.origin
  if (shape?.op === 'Line') return V.mul(V.add(shape.args[0], shape.args[1]), 0.5)
  if (shape?.gh2Type === 'rectangle') return V.mul(V.add(shape.args[0][0], shape.args[0][2]), 0.5)
  if (['Circle', 'Sphere'].includes(shape?.op)) return shape.args[0]
  throw Error('No es pot determinar el centre de la figura per a l’etiqueta GH2.')
}
const tag = (position, text) => ({
  kind: 'textTag',
  text,
  plane: { kind: 'plane', origin: position, x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
  color: '#222222',
  height: 1,
  justification: 0,
})
function formatOne(v, s) {
  if (!s) return String(valueOf(v) ?? '')
  if (!Number.isFinite(v)) throw Error('El format GH2 requereix un nombre finit.')
  const fixed = /^(?:0(?:\.(0+))?|[Ff](\d+))$/.exec(s)
  if (fixed) return v.toFixed(fixed[1]?.length ?? Number(fixed[2] ?? 0))
  if (/^[Gg]$/.test(s)) return String(v)
  const fraction = /^0\.([#]+)$/.exec(s)
  if (fraction) return Number(v.toFixed(fraction[1].length)).toString()
  throw Error('Format numèric GH2 sense conversió: ' + s)
}
function textFormat([template, ...args]) {
  if (typeof template !== 'string') throw Error('La plantilla Text Format ha de ser text.')
  const out = template.replace(
    /\{\{|\}\}|\{(\d+)(?:,\s*(-?\d+))?(?::([^{}]+))?\}|[{}]/g,
    (token, k, align, f) => {
      if (token === '{{') return '{'
      if (token === '}}') return '}'
      if (k === undefined || Number(k) >= args.length) throw Error('Plantilla Text Format incompleta.')
      let s = formatOne(args[Number(k)], f)
      if (align) {
        const n = Number(align)
        if (Math.abs(n) > 5000) throw Error('Amplada del format excessiva.')
        s = n < 0 ? s.padEnd(-n) : s.padStart(n)
      }
      return s
    },
  )
  return [out]
}
function statIndices(list) {
  const samples = list
    .map((v, i) => ({ v: valueOf(v), i }))
    .filter((x) => Number.isFinite(x.v))
    .sort((a, b) => a.v - b.v || a.i - b.i)
  if (!samples.length) throw Error('Falten nombres finits per consultar els índexs estadístics.')
  const mean = samples.reduce((t, x) => t + x.v / samples.length, 0)
  const near = samples.reduce((b, x) =>
    Math.abs(x.v - mean) < Math.abs(b.v - mean) ||
    (Math.abs(x.v - mean) === Math.abs(b.v - mean) && x.i < b.i)
      ? x
      : b,
  )
  return [samples[0].i, samples.at(-1).i, near.i, samples[Math.floor((samples.length - 1) / 2)].i]
}
function deltaDate(a, b, t) {
  const ticks = BigInt(a.ticks) + BigInt(Math.round(Number(BigInt(b.ticks) - BigInt(a.ticks)) * t)),
    iso = new Date(Number(ticks / 10000n) - 62135596800000).toISOString()
  return { kind: 'gh2Date', ticks: String(ticks), iso }
}
function interpolate([list, t, mode]) {
  if (!list.length) throw Error('Falten mostres per interpolar.')
  if (list.length === 1) return [list[0]]
  const index = Math.max(0, Math.min(1, t)) * (list.length - 1),
    i = Math.floor(index)
  let f = index - i
  if (!f) return [list[i]]
  if (mode === 0) return [list[Math.round(index)]]
  if (mode === 1) return [list[i]]
  if (mode !== 2 && !(mode === 3 && list.length === 2))
    throw Error('El mètode d’interpolació GH2 requereix més dades o un executor específic.')
  const a = list[i],
    b = list[i + 1]
  if (typeof a === 'number' && typeof b === 'number') return [a + (b - a) * f]
  if (a?.kind === 'gh2Date' && b?.kind === 'gh2Date') return [deltaDate(a, b, f)]
  if (a?.kind === 'point' && b?.kind === 'point')
    return [{ kind: 'point', p: a.p.map((v, k) => v + f * (b.p[k] - v)) }]
  throw Error('Tipus de mostra GH2 sense interpolació.')
}
const split = (items, pattern) => {
  const mask = pattern.filter((v) => v != null).map(bool)
  if (!mask.length) throw Error('Cal una màscara no buida.')
  return [items.filter((_, i) => mask[i % mask.length]), items.filter((_, i) => !mask[i % mask.length])]
}
function smooth([x, k]) {
  if (x <= 0) return [0, 0]
  if (x >= 1) return [1, 0]
  if (k === 3) return [x * x * (3 - 2 * x), 6 * x * (1 - x)]
  if (k === 5) return [x ** 3 * (10 + x * (-15 + 6 * x)), 30 * x * x * (1 - x) ** 2]
  if (k === 7) return [x ** 4 * (35 + x * (-84 + x * (70 - 20 * x))), 140 * x ** 3 * (1 - x) ** 3]
  throw Error('Ordre de suavització GH2 desconegut.')
}
export const dataOps = {
  gh2FormatText: textFormat,
  gh2ReplaceText: ([input, find, replace]) => {
    let s = String(input),
      count = 0
    for (const [i, f] of find.entries()) {
      if (!f) throw Error('Cerca de text buida.')
      const parts = s.split(f)
      count += parts.length - 1
      s = parts.join(String(replace[Math.min(i, replace.length - 1)] ?? ''))
    }
    return [s, count]
  },
  gh2IndexStatistics: ([items]) => statIndices(items),
  gh2SmoothStep: smooth,
  gh2Interpolate: interpolate,
  gh2OffsetPairs: ([list, a, b]) => {
    if (![a, b].every(Number.isInteger)) throw Error('L’índex de desplaçament ha de ser enter.')
    const xs = [],
      ys = []
    for (let i = 0; i < list.length; i++)
      if (i + a >= 0 && i + b >= 0 && i + a < list.length && i + b < list.length) {
        xs.push(list[i + a])
        ys.push(list[i + b])
      }
    return [xs, ys]
  },
  gh2Dispatch: ([list, pattern], p) => {
    if (!p.retainTopology) return split(list, pattern)
    const mask = pattern.map(bool)
    if (!mask.length) throw Error('Cal una màscara no buida.')
    return [true, false].map((flag) => list.map((v, i) => (mask[i % mask.length] === flag ? v : null)))
  },
  gh2CullByPattern: ([list, pattern]) => {
    const [removed, kept] = split(list, pattern)
    return [kept, removed.length]
  },
  gh2Ceiling: ([v]) => {
    const c = Math.ceil(v)
    return [c, c - v]
  },
  gh2MetaDataFromInputs: (vs, p) => {
    const entries = {}
    for (const [i, v] of vs.entries())
      if (v != null && p.gh2Aliases?.[i]) entries[p.gh2Aliases[i].replace(/[.·]/g, '·')] = valueOf(v)
    return [{ kind: 'gh2Metadata', entries }]
  },
  gh2AssignMetaData: ([v, m]) => {
    if (m?.kind !== 'gh2Metadata') throw Error('Calen metadades GH2.')
    return [decorate(v, m.entries)]
  },
  gh2DotFromMeta: ([s, keys, include]) => {
    const items = s?.gh2Meta ?? {},
      names = keys.length ? keys.map(String) : Object.keys(items)
    if (!names.length) throw Error('La figura no té metadades per a la seva etiqueta.')
    const text = names
      .filter((k) => Object.hasOwn(items, k))
      .map((k) => (include ? k + ' = ' : '') + String(items[k]))
      .join('\n')
    return text ? [tag(pointAnchor(s), text)] : [undefined]
  },
}
export const treeOps = {
  gh2ExplodeTree: ([tree], p) => {
    const n = p.outputNames.length
    if (tree.branches.length !== n)
      throw Error('Els ports GH2 no coincideixen amb les branques de l’arbre.')
    return tree.branches.map((b) => one([...b.items]))
  },
  gh2Permutations: ([data, limits, random], p, work) => {
    if (data.branches.length !== 1)
      throw Error('Les permutacions GH2 amb múltiples branques encara no tenen conversió.')
    if (random.branches.some((b) => b.items.some((v) => v != null)))
      throw Error('Ordre aleatori de permutacions GH2 sense equivalència verificada.')
    const list = data.branches[0].items,
      limit = count(limits.branches[0]?.items[0], 100000)
    if (list.length > 10) throw Error('El càlcul de permutacions supera la mida admesa.')
    const branches = [],
      used = new Set(),
      row = []
    function walk() {
      if (branches.length >= limit) return
      if (row.length === list.length) {
        work.consume(row.length)
        branches.push({ path: [0, branches.length + 1], items: row.map((i) => list[i]) })
        return
      }
      for (let i = 0; i < list.length && branches.length < limit; i++)
        if (!used.has(i)) {
          used.add(i)
          row.push(i)
          walk()
          row.pop()
          used.delete(i)
        }
    }
    walk()
    return [{ branches }, one([branches.length])]
  },
}
