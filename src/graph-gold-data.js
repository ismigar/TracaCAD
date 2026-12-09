import { goldGeometryText } from './graph-gold-geometry.js'
import { V } from './math.js'
const values = (t) => t?.branches.flatMap((b) => b.items) || []
const branch = (items) => ({ branches: [{ path: [0], items }] })
function textValue(value) {
  if (typeof value !== 'number') return String(value)
  if (value === Number.MAX_VALUE) return 'MaxValue'
  if (value === -Number.MAX_VALUE) return 'MinValue'
  if (value === Number.MIN_VALUE) return 'Epsilon'
  if (!Number.isFinite(value)) return String(value)
  const magnitude = Math.abs(value)
  if (magnitude < 1e6 && Math.abs(value - Math.trunc(value)) < 1e-12) return String(Math.trunc(value))
  const halfTurns = Math.round(2 * value / Math.PI)
  if (halfTurns && magnitude < 1000 * Math.PI && Math.abs(value - halfTurns * Math.PI / 2) < 1e-12) {
    if (halfTurns === 2) return 'Pi'
    if (halfTurns === -2) return '-Pi'
    return halfTurns / 2 + ' * Pi'
  }
  const trim = s => s.replace(/(\.\d*?[1-9])0+$|\.0+$/, (_, decimal) => decimal || '.0')
  if (magnitude >= 1e6 || magnitude < 1e-5) {
    const [digits, exponent] = value.toExponential(4).split('e')
    return trim(digits) + 'e' + exponent
  }
  return trim(value.toFixed(6))
}
const pathOf = (v) => {
  if (v?.kind === 'ghPath') return v.path
  const text = String(v ?? '')
  if (/^\d+$/.test(text)) return [Number(text)]
  if (!/^\{\d+(;\d+)*\}$/.test(text)) throw Error('Cal un camí de branca com {0;1}.')
  return text.slice(1, -1).split(';').map(Number)
}
function hsv(h, s, v) {
  const c = v * s,
    x = c * (1 - Math.abs(((h * 6) % 2) - 1)),
    m = v - c
  return [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][Math.floor(h * 6) % 6].map((t) => Math.round((t + m) * 255))
}
export function registerGoldData(def) {
  const set = (id, title, ins, outs, fn, extra = {}) =>
    def(id, title, 'Dades', ins, outs, [], fn, { gold: true, ...extra })
  set('goldCluster', 'Clúster', ['Entrada'], ['Sortida'], (_, p) => {
    throw Error(p.clusterIssue || 'Falta la definició interna de clúster.')
  })
  set('goldFilter', 'Selecciona el flux', ['Port', '0', '1'], ['Flux'], null)
  set('goldGate', 'Distribueix el flux', ['Flux', 'Port'], ['0', '1'], null)
  set('goldData', 'Dades', ['Valor'], ['Dades'], ([v]) => {
    if (v?.kind === 'unavailable') throw Error(v.reason)
    return [v]
  })
  set('goldText', 'Text', ['Valor'], ['Text'], ([v], p) => [goldGeometryText(v, p)])
  set('goldVector', 'Vector', ['Vector'], ['Vector'], ([v]) => {
    if (v?.kind === 'vector') return [v]
    if (v?.kind === 'point') return [{ kind: 'vector', v: v.p }]
    if (v?.op === 'Line') return [{ kind: 'vector', v: V.sub(v.args[1], v.args[0]) }]
    throw Error('Cal un vector o una línia.')
  })
  set(
    'goldMassAdd',
    'Suma acumulada',
    ['Valors'],
    ['Resultat', 'Sumes parcials'],
    ([values]) => {
      let sum = 0
      const partial = values.map((v) => {
        const n = Number(v)
        if (!Number.isFinite(n)) throw Error('La suma acumulada requereix nombres finits.')
        return (sum += n)
      })
      return [sum, partial]
    },
    { listInputs: [0], listOutputs: [1] },
  )
  set('goldConcat', 'Concatena text', ['A', 'B'], ['Text'], (v) => [
    v
      .filter((x) => x != null)
      .map(textValue)
      .join(''),
  ])
  set(
    'goldMatch',
    'Compara text',
    ['Text', 'Patró', 'RegEx', 'Majúscules'],
    ['Coincideix'],
    ([text, pattern, regex, sensitive]) => {
      if (regex) throw Error('L’expressió regular arbitrària no s’executa en aquesta operació.')
      // Match simple wildcard patterns in bounded time without evaluating arbitrary regular expressions.
      const input = String(text),
        p = String(pattern)
      if (input.length * p.length > 2000000) throw Error('Patró massa llarg.')
      const s = sensitive ? input : input.toLowerCase(),
        f = sensitive ? p : p.toLowerCase()
      let prev = Array(s.length + 1).fill(false)
      prev[0] = true
      for (const ch of f) {
        const row = Array(s.length + 1).fill(false)
        row[0] = prev[0] && ch === '*'
        for (let i = 1; i < row.length; i++)
          row[i] = ch === '*' ? prev[i] || row[i - 1] : (ch === '?' || ch === s[i - 1]) && prev[i - 1]
        prev = row
      }
      return [prev[s.length]]
    },
  )
  set(
    'goldCullIndex',
    'Elimina índexs',
    ['Llista', 'Índexs', 'Cíclic'],
    ['Llista'],
    ([list, indices, wrap]) => {
      const n = list.length,
        skip = new Set(
          indices
            .map(Number)
            .filter(Number.isInteger)
            .map((i) => (wrap && n ? ((i % n) + n) % n : i)),
        )
      return [list.filter((_, i) => !skip.has(i))]
    },
    { listInputs: [0, 1], listOutputs: [0] },
  )
  set('goldBranch', 'Branca de l’arbre', ['Arbre', 'Camí'], ['Branca'], null, {
    computeTree: ([t, paths]) => [
      {
        branches: values(paths).map((v) => {
          const path = pathOf(v),
            b = t.branches.find((x) => String(x.path) === String(path))
          return { path, items: b?.items || [] }
        }),
      },
    ],
  })
  set('goldTreeStats', 'Estadístiques de l’arbre', ['Arbre'], ['Camins', 'Longituds', 'Branques'], null, {
    computeTree: ([t]) => [
      branch(t.branches.map((b) => ({ kind: 'ghPath', path: b.path }))),
      branch(t.branches.map((b) => b.items.length)),
      branch([t.branches.length]),
    ],
  })
  set(
    'goldGroup',
    'Agrupa geometria',
    ['Objectes'],
    ['Grup'],
    ([xs]) => (xs.length ? [{ kind: 'goldGroup', members: xs }] : []),
    { listInputs: [0] },
  )
  set('goldGroupParam', 'Grup', ['Grup'], ['Grup'], ([g]) => {
    if (g?.kind !== 'goldGroup') throw Error('Cal un grup.')
    return [g]
  })
  set(
    'goldUngroup',
    'Desagrupa',
    ['Grup'],
    ['Objectes'],
    ([g]) => {
      if (g?.kind !== 'goldGroup') throw Error('Cal un grup.')
      return [g.members]
    },
    { listOutputs: [0] },
  )
  set(
    'goldSortPoints',
    'Ordena punts',
    ['Punts'],
    ['Punts', 'Índexs'],
    ([ps]) => {
      const sorted = ps
        .map((p, i) => ({ p, i }))
        .sort((a, b) => {
          for (let i = 0; i < 3; i++) {
            const d = a.p.p[i] - b.p.p[i]
            if (d) return d
          }
          return a.i - b.i
        })
      return [sorted.map((a) => a.p), sorted.map((a) => a.i)]
    },
    { listInputs: [0], listOutputs: [0, 1] },
  )
  set(
    'goldSortText',
    'Ordena text',
    ['Claus', 'Valors', 'Cultura'],
    ['Claus', 'Valors'],
    ([keys, data, culture]) => {
      data = data.filter((x) => x != null)
      if (data.length && data.length !== keys.length) throw Error('El nombre de claus i valors és diferent.')
      const pairs = keys
        .map((key, i) => [key, i])
        .sort((a, b) =>
          String(a[0]).localeCompare(String(b[0]), typeof culture === 'string' ? culture : 'en'),
        )
      return [pairs.map((a) => a[0]), data.length ? pairs.map((a) => data[a[1]]) : []]
    },
    { listInputs: [0, 1], listOutputs: [0, 1] },
  )
  for (const [type, isHSL] of [
    ['goldHSV', false],
    ['goldHSL', true],
  ])
    set(
      type,
      'Color ' + (isHSL ? 'HSL' : 'HSV'),
      ['Alfa', 'To', 'Saturació', 'Valor'],
      ['Color'],
      ([a, h, s, v]) => {
        if (![a, h, s, v].every(Number.isFinite)) throw Error('Calen canals de color finits.')
        h = ((h % 1) + 1) % 1
        a = Math.max(0, Math.min(1, a))
        s = Math.max(0, Math.min(1, s))
        v = Math.max(0, Math.min(1, v))
        if (isHSL) {
          const max = v + s * Math.min(v, 1 - v)
          s = max ? 2 * (1 - v / max) : 0
          v = max
        }
        const [r, g, b] = hsv(h % 1, s, v)
        return [{ kind: 'colour', r, g, b, a: Math.round(a * 255) }]
      },
    )
}
