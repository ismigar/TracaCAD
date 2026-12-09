const palette = {
  yellow3: '#ffe066',
  orange3: '#ffc078',
  pink3: '#faa2c1',
  violet3: '#b197fc',
  blue3: '#74c0fc',
  lime3: '#c0eb75',
  teal3: '#63e6be',
  cyan3: '#66d9e8',
  lime4: '#a9e34b',
}
const roundEven = (v) => (v % 1 === 0.5 ? 2 * Math.round(v / 2) : Math.round(v))
export function histogramCount(mode, min, max, n) {
  if (mode > 0) return mode
  if (max <= min || !n) return 1
  if (mode === -1 || mode === -2) return Math.max(1, roundEven(max - min))
  if (mode === -3) return Math.max(1, Math.floor(Math.sqrt(n)))
  if (mode === -4) return Math.max(1, Math.floor(Math.cbrt(n)))
  const count = Math.max(2, roundEven(1 + 3.322 * Math.log2(n)))
  if (mode === -5) return count
  if (mode === -6)
    return count < 16 ? [2, 2, 2, 3, 4, 5, 6, 6, 8, 10, 10, 10, 12, 12, 15, 15][count] : count + 1
  throw Error('Mètode d’intervals de l’histograma GH2 desconegut.')
}
export function gh2Histogram(options, branches, info) {
  const { mode, style } = options
  if (![0, 1, 2, 3].includes(style))
    throw Error('Estil d’histograma GH2 sense representació: ' + style + '.')
  let lo = options.lower ?? info.min ?? 0,
    hi = options.upper ?? info.max ?? 1
  if (hi < lo) [lo, hi] = [hi, lo]
  if (mode === -1) {
    lo = Math.floor(lo)
    hi = Math.ceil(hi)
  }
  if (mode === -2) {
    lo = Math.floor(lo + 0.5) - 0.5
    hi = Math.ceil(hi - 0.5) + 0.5
  }
  const contains = (v) => Number.isFinite(v) && v >= lo && v <= hi
  const groups = branches.map((b) => ({ ...b, values: b.values.filter(contains) })),
    count = groups.reduce((n, g) => n + g.values.length, 0)
  const n = histogramCount(mode, lo, hi, count)
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000 || n * Math.max(1, groups.length) > 150000)
    throw Error('Massa intervals per dibuixar l’histograma GH2.')
  const step = (hi - lo) / n,
    bins = Array.from({ length: n }, (_, i) => ({
      min: lo + i * step,
      max: lo + (i + 1) * step,
      count: 0,
      series: [],
    }))
  const colours = String(options.palette ?? '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .split('|')
  let peak = 0
  groups.forEach((group, ix) => {
    const freq = new Uint32Array(n)
    for (const v of group.values) {
      const ix = step ? Math.min(n - 1, Math.max(0, Math.ceil((v - lo) / step) - 1)) : 0
      freq[ix]++
    }
    for (const [i, f] of freq.entries()) {
      const b = bins[i]
      b.count += f
      b.series.push({
        count: f,
        path: group.path,
        color: palette[colours[ix % colours.length]] ?? 'hsl(' + ((ix * 137.5) % 360) + ' 58% 48%)',
      })
      peak = Math.max(peak, style === 3 ? b.count : f)
    }
  })
  return {
    ...info,
    kind: 'barGraph',
    count,
    omitted: info.omitted + (info.count - count),
    min: lo,
    max: hi,
    bins,
    peak,
    gh2Style: style,
  }
}
export function drawGH2Bars(chart, svg, root, left, bottom, step, height, format) {
  for (const [i, bin] of chart.bins.entries()) {
    const series = chart.gh2Style === 1 ? [...bin.series].sort((a, b) => b.count - a.count) : bin.series
    let previous = 0
    for (const group of series) {
      if (!group.count || !chart.peak) continue
      const h = (height * group.count) / chart.peak
      const rect = svg('rect', {
        x: left + i * step + 0.04 * step,
        y: bottom - previous - h,
        width: step * 0.92,
        height: h,
        fill: group.color,
        'fill-opacity': chart.gh2Style === 2 && series.length > 1 ? 0.56 : 1,
      })
      rect.append(
        svg(
          'title',
          {},
          '{' +
            group.path.join(';') +
            '} · ' +
            format(bin.min) +
            ' – ' +
            format(bin.max) +
            ' · ' +
            group.count +
            ' valors',
        ),
      )
      root.append(rect)
      if (chart.gh2Style === 3) previous += h
    }
  }
}
