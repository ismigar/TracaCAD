const one = (items, path = [0]) => ({ branches: [{ path, items }] })
const all = (t) => t.branches.flatMap((b) => b.items)
const base = (v) => (v?.kind === 'gh2Datum' ? v.value : v)
function valueKey(raw) {
  const v = base(raw)
  if (v == null || ['number', 'string', 'boolean'].includes(typeof v)) return typeof v + ':' + String(v)
  if (v.kind === 'point' || v.kind === 'vector') return v.kind + ':' + (v.p ?? v.v).join(',')
  if (v.kind === 'domain') return 'interval:' + v.min + ':' + v.max
  if (v.kind === 'colour') return 'colour:' + ['r', 'g', 'b', 'a'].map((k) => v[k]).join(',')
  if (v.kind === 'gh2Angle') return 'angle:' + v.radians
  throw Error('Aquest tipus de valor no té comparador GH2 per crear un conjunt.')
}
export const dataAnalysisOps = {
  gh2CreateSet: ([items]) => {
    const keys = new Set(),
      values = [],
      mask = items.map((v) => {
        const k = valueKey(v)
        if (keys.has(k)) return false
        keys.add(k)
        values.push(v)
        return true
      })
    return [values, mask]
  },
  gh2Sift: ([items, pattern], p = {}) => {
    const n = p.outputNames?.length ?? 2
    if (!pattern.length || !Number.isInteger(n) || n < 1 || n > 50)
      throw Error('Patró o nombre de sortides del sedàs invàlid.')
    const buckets = Array.from({ length: n }, () => items.map(() => null))
    for (let i = 0; i < items.length; i++) {
      const raw = base(pattern[i % pattern.length])
      if (raw == null) continue
      const j = typeof raw === 'boolean' ? Number(raw) : raw
      if (!Number.isInteger(j) || j < 0 || j >= n) throw Error('Un índex del sedàs és fora dels ports.')
      buckets[j][i] = items[i]
    }
    return buckets
  },
  gh2ExtractMetaData: ([data, ...names]) =>
    names.map((n) => data?.gh2Meta?.[String(n?.value ?? n)] ?? null),
}
export const dataAnalysisTrees = {
  gh2TreeLength: ([t]) => [one([t.branches.reduce((v, b) => v + b.items.length, 0)])],
  gh2TreeStatistics: ([t]) => {
    const a = all(t),
      non = a.filter((v) => base(v) != null)
    return [
      a.length,
      non.length,
      a.length - non.length,
      a.filter((v) => v?.gh2Meta && Object.keys(v.gh2Meta).length).length,
    ].map((v) => one([v]))
  },
  gh2TreeTopology: ([t]) => [
    one([t.branches.length]),
    one(t.branches.map((b) => ({ kind: 'gh2Path', indices: [...b.path] }))),
    one(t.branches.map((b) => b.items.length)),
  ],
  gh2FlattenTree: ([t, paths]) => {
    const vs = all(paths)
    if (vs.length !== 1) throw Error('El camí de destinació del graf ha de ser únic.')
    let path = vs[0]?.indices ?? vs[0]
    if (Number.isSafeInteger(path)) path = [path]
    if (!Array.isArray(path) || !path.every(Number.isSafeInteger))
      throw Error('Camí GH2 de destinació invàlid.')
    return [one(all(t), path)]
  },
  gh2UnflattenTree: ([t, guide]) => {
    const data = all(t)
    if (data.length !== all(guide).length)
      throw Error('El nombre d’elements de la guia i les dades difereix.')
    let i = 0
    return [
      {
        branches: guide.branches.map((b) => {
          const items = data.slice(i, i + b.items.length)
          i += items.length
          return { path: [...b.path], items }
        }),
      },
    ]
  },
}
