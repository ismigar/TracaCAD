import { expression } from './gh2-values.js'
import { resolveGH2Index } from './gh2-indexing.js'

export function count(v, limit = 100000) {
  if (!Number.isInteger(v) || v < 0 || v > limit) throw Error('El comptatge GH2 és fora de límits.')
  return v
}
const seq = (n, fn) => Array.from({ length: count(n) }, (_, i) => fn(i))
const index = (x, n, end = false) => {
  if (!Number.isInteger(x) || x < 0 || x >= n + (end ? 1 : 0))
    throw Error('Índex GH2 fora de la llista.')
  return x
}
export function expand(list, target, method) {
  const n = list.length,
    h = count(target) - n
  if (h <= 0 || !n) return [...list]
  if (method === 0) return [...Array(h).fill(list[0]), ...list]
  if (method === 1) return [...list, ...Array(h).fill(list[n - 1])]
  if (method === 5) return seq(target, (i) => list[i % n])
  if (method === 6) return seq(target, (i) => list[Math.floor(i / n) % 2 ? n - 1 - (i % n) : i % n])
  if (method === 7)
    return seq(target, (i) => list[n < 2 ? 0 : n - 1 - Math.abs((i % (2 * n - 2)) - (n - 1))])
  throw Error('Mètode d’expansió de llista GH2 sense implementació: ' + method)
}
function insert([list, items, indices]) {
  const result = [...list],
    positions = indices.map((i) => index(i, list.length, true))
  if (!positions.length || !items.length) throw Error('Calen elements i índexs per inserir.')
  count(list.length + Math.max(items.length, indices.length))
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i],
      vs =
        i === positions.length - 1 && items.length > positions.length
          ? items.slice(i)
          : [items[Math.min(i, items.length - 1)]]
    result.splice(p, 0, ...vs)
    for (let j = i + 1; j < positions.length; j++) if (positions[j] >= p) positions[j] += vs.length
  }
  return [result]
}
const key = (v) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .filter((k) => k !== 'gh2Meta')
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  )
const unique = (list) => [...new Map(list.map((v) => [key(v), v])).values()]
export const listTreeOperators = {
  gh2LongestList: (inputs, p, work) => {
    const branchCount = Math.max(0, ...inputs.map((t) => t.branches.length))
    const widths = seq(branchCount, (i) =>
      Math.max(
        0,
        ...inputs.map((t) => t.branches[Math.min(i, t.branches.length - 1)]?.items.length ?? 0),
      ),
    )
    return inputs.map((tree) => {
      if (!tree.branches.length) return { branches: [] }
      const last = tree.branches.at(-1)
      return {
        branches: widths.map((width, i) => {
          const branch = tree.branches[i] ?? last,
            path = [...branch.path]
          if (i >= tree.branches.length) path[path.length - 1] += i - tree.branches.length + 1
          work.consume(width)
          return { path, items: expand(branch.items, width, p.expandMethod ?? 1) }
        }),
      }
    })
  },
  gh2FragmentList: ([data, indices, method], p, work) => {
    if (
      [data, indices, method].some((t) => t.branches.length !== 1) ||
      method.branches[0].items.length !== 1
    )
      throw Error('Fragmentació de múltiples branques GH2 sense equivalència verificada.')
    const list = data.branches[0].items,
      mode = method.branches[0].items[0]
    if (![0, 1, 2, 3].includes(mode)) throw Error('Opció de fragmentació GH2 desconeguda.')
    const boundaries = [...new Set(indices.branches[0].items)].sort((a, b) => a - b)
    if (boundaries.some((i) => !Number.isInteger(i) || i < 0 || i >= list.length))
      throw Error('Límit de fragmentació fora de la llista.')
    let start = 0
    const rows = []
    for (const i of boundaries) {
      if (i === 0 && (mode === 0 || mode === 3)) continue
      const end = i + (mode === 1 || mode === 3 ? 1 : 0)
      rows.push(list.slice(start, end))
      start = i + (mode === 1 || mode === 2 ? 1 : 0)
    }
    rows.push(list.slice(start))
    work.consume(rows.length + rows.reduce((n, x) => n + x.length, 0))
    return [{ branches: rows.map((items, i) => ({ path: [i], items })) }]
  },
}
export const listOperators = {
  gh2Expression: (values, p) => [
    expression(
      p.expression,
      Object.fromEntries(values.map((v, i) => [p.variables[i].toLowerCase(), v])),
    ),
  ],
  gh2RepeatItems: ([items, n, all]) => {
    count(items.length * count(n))
    return [
      all
        ? seq(items.length * n, (i) => items[i % items.length])
        : items.flatMap((v) => Array(n).fill(v)),
    ]
  },
  gh2RepeatList: ([items, n, method]) => {
    count(n)
    if (!items.length) return [[]]
    const target =
      method === 0
        ? n
        : method === 1
          ? Math.floor(n / items.length) * items.length
          : method === 2
            ? Math.ceil(n / items.length) * items.length
            : NaN
    return [seq(target, (i) => items[i % items.length])]
  },
  gh2ExpandList: ([a, n, m]) => [expand(a, n, m)],
  gh2SplitList: ([a, i]) => {
    const n = index(i, a.length, true)
    return [a.slice(0, n), a.slice(n)]
  },
  gh2InsertIntoList: insert,
  gh2ItemFromIndex: ([a, i],p={}) => (p.outputNames??['Item']).map(label => {
    const offset=Number(label.match(/ [+-]\d+$/)?.[0]??0),start=typeof i==='boolean'?Number(i):i
    if (!a.length) return null
    const k = resolveGH2Index(start+offset, a.length, p.gh2Indexing?.[1])
    if (k === null) throw Error('Índex GH2 fora de la llista.')
    return a[k]
  }),
  gh2ListLength: ([a]) => [a.length],
  gh2BracketList: ([a, b, c]) => [[...(a == null ? [] : [a]), ...b, ...(c == null ? [] : [c])]],
  gh2StackItems: ([items, pattern]) => {
    const result = []
    for (const [i, repeats] of pattern.entries()) {
      if (repeats == null || i >= items.length) continue
      const n = Number(repeats)
      if (!Number.isInteger(n)) throw Error('El patró de repetició requereix enters.')
      if (n > 0) {
        count(result.length + n)
        for (let j = 0; j < n; j++) result.push(items[i])
      }
    }
    return [result]
  },
  gh2TextSplit: ([a, s]) => {
    if (typeof a !== 'string' || typeof s !== 'string') throw Error('Calen text i separador.')
    return [s ? a.split(s) : [...a]]
  },
  gh2SetIntersection: ([a, b]) => {
    const set = new Set(b.map(key))
    return [unique(a).filter((x) => set.has(key(x)))]
  },
  gh2SetSubtraction: ([a, b]) => {
    const set = new Set(b.map(key))
    return [unique(a).filter((x) => !set.has(key(x)))]
  },
  gh2SetExclusion: ([a, b]) => {
    const sa = new Set(a.map(key)),
      sb = new Set(b.map(key))
    return [[...unique(a).filter((x) => !sb.has(key(x))), ...unique(b).filter((x) => !sa.has(key(x)))]]
  },
}
