import { linearSystem } from './gh2-splines.js'
import { xyz } from './graph-gh2-geometry.js'

// Variable projection: solve all linear coefficients of the model for each value
// of the remaining (frequency or logarithmic asymptote) parameter.
function regression(ps, features) {
  const first = features(ps[0][0]),
    n = first.length,
    m = Array.from({ length: n }, () => Array(n).fill(0)),
    rhs = Array.from({ length: n }, () => [0])
  for (const [x, y] of ps) {
    const row = features(x)
    for (let i = 0; i < n; i++) {
      rhs[i][0] += row[i] * y
      for (let j = 0; j <= i; j++) m[i][j] += row[i] * row[j]
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) m[j][i] = m[i][j]
  let coeff
  try {
    coeff = linearSystem(m, rhs).map((v) => v[0])
  } catch {
    return { sse: Infinity }
  }
  let sse = 0
  for (const [x, y] of ps) {
    const a = features(x)
    let v = -y
    for (let i = 0; i < n; i++) v += coeff[i] * a[i]
    sse += v * v
  }
  return { coeff, sse }
}
function nonlinear(test, lo, hi, count) {
  let best = { sse: Infinity },
    kBest = 0
  const step = (hi - lo) / count
  for (let k = 0; k <= count; k++) {
    const t = lo + k * step,
      r = test(t)
    if (r.sse < best.sse) {
      best = { ...r, t }
      kBest = k
    }
  }
  if (!Number.isFinite(best.sse)) throw Error('Les mostres no determinen els coeficients de la funció.')
  let a = lo + (kBest - 1) * step,
    b = lo + (kBest + 1) * step
  for (let i = 0; i < 72; i++) {
    const x = (2 * a + b) / 3,
      y = (a + 2 * b) / 3,
      f = test(x),
      g = test(y)
    if (f.sse < best.sse) best = { ...f, t: x }
    if (g.sse < best.sse) best = { ...g, t: y }
    if (f.sse < g.sse) b = y
    else a = x
  }
  return best
}
export function fitValue(f, x) {
  const [a, b, c, d] = f.coeff
  if (f.fit === 11) return a * Math.sin(f.t * x) + b * Math.cos(f.t * x) + c * x + d
  if (f.fit === 10) return a * Math.log(x - f.pole) + b
  let v = 0
  for (let i = f.coeff.length - 1; i >= 0; i--) v = (v * (x - f.center)) / f.scale + f.coeff[i]
  return v
}
function model(samples, kind, lo, hi, sourceCount) {
  const span = hi - lo
  if (kind >= 0 && kind <= 7) {
    const center = (lo + hi) / 2,
      scale = span / 2
    const { coeff } = regression(samples, (x) =>
      Array.from({ length: kind + 2 }, (_, j) => ((x - center) / scale) ** j),
    )
    if (!coeff) throw Error('L’ajust polinòmic necessita més abscisses diferents.')
    return { kind: 'gh2Function', type: 'fitted', fit: kind, coeff, center, scale }
  }
  if (kind === 11) {
    const calc = (w) => regression(samples, (x) => [Math.sin(w * x), Math.cos(w * x), x, 1])
    const { coeff, t } = nonlinear(
      calc,
      Math.PI / span,
      (Math.PI * (sourceCount - 1)) / span,
      Math.max(64, Math.min(2048, sourceCount * 2)),
    )
    return { kind: 'gh2Function', type: 'fitted', fit: kind, coeff, t }
  }
  if (kind === 10) {
    const calc = (t) => {
      const pole = lo - span * Math.exp(t)
      return regression(samples, (x) => [Math.log(x - pole), 1])
    }
    const { coeff, t } = nonlinear(calc, -22, 13, 100)
    return { kind: 'gh2Function', type: 'fitted', fit: kind, coeff, pole: lo - span * Math.exp(t) }
  }
  throw Error('La família de funcions no disposa d’un ajust GH2 verificat.')
}
export function fitFunction([samples, kind, metric, trimming, threshold]) {
  if (metric !== 0 || ![0, 1].includes(trimming))
    throw Error('L’ajust GH2 admet mínims quadrats, amb percentatge de descart opcional.')
  if (trimming && !Number.isFinite(threshold)) throw Error('Cal un percentatge de mostres a descartar.')
  const ps = samples.map((p) => xyz(p).slice(0, 2)),
    n = ps.length,
    required = kind === 11 ? 5 : kind === 10 ? 3 : kind + 2
  if (n > 3500 || n < required || !(required > 0)) throw Error('Nombre de mostres incompatible amb l’ajust.')
  const lo = Math.min(...ps.map((row) => row[0])),
    hi = Math.max(...ps.map((row) => row[0]))
  if (!(hi > lo)) throw Error('Totes les abscisses són idèntiques.')
  let ids = Array.from({ length: n }, (_, i) => i),
    f
  const target = trimming
    ? Math.max(required, n - Math.floor((n * Math.max(0, Math.min(100, threshold))) / 100))
    : n
  while (true) {
    f = model(
      ids.map((i) => ps[i]),
      kind,
      lo,
      hi,
      n,
    )
    if (ids.length <= target) break
    const scores = ids
      .map((i) => [i, Math.abs(fitValue(f, ps[i][0]) - ps[i][1])])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    const limit = Math.min(ids.length - target, Math.max(1, Math.trunc(ids.length / 50)))
    const drop = new Set(scores.slice(0, limit).map((row) => row[0]))
    ids = ids.filter((i) => !drop.has(i))
  }
  return [f, ps.map(([x, y]) => fitValue(f, x) - y), ids]
}
