import { gh2Histogram, drawGH2Bars } from './gh2-histogram.js'
import { arithmetic } from './graph-math.js'
import { V, planes } from './math.js'

const world = { kind: 'plane', origin: [0, 0, 0], ...planes.Top }
const digits = new Intl.NumberFormat('ca', { maximumFractionDigits: 3 })

function coordinate(v) {
  const n =
    typeof v === 'string' && (!v.trim() || !Number.isFinite(Number(v))) ? arithmetic(v) : Number(v)
  if (!Number.isFinite(n)) throw Error('Cal una coordenada finita.')
  return n
}

export function graphPoint(value) {
  const p =
    value?.op === 'Circle'
      ? value.args?.[0]
      : Array.isArray(value)
        ? value
        : value?.p || value?.v || value?.origin
  if (!Array.isArray(p) || p.length !== 3) throw Error('Cal un punt o vector amb tres coordenades.')
  return { kind: 'point', p: p.map(coordinate) }
}

function tagPlane(v) {
  const origin = graphPoint(v).p
  if (v?.kind !== 'plane') return { ...world, origin }
  const x = V.unit(graphPoint(v.x || v.xAxis).p)
  const n = V.unit(V.cross(x, graphPoint(v.y || v.yAxis).p))
  if (!Math.hypot(...n)) throw Error('El pla de l’etiqueta té eixos degenerats.')
  return { kind: 'plane', origin, x, y: V.cross(n, x), n }
}

function cssColour(colour, fallback) {
  if (typeof colour === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(colour))
    return colour
  if (
    !colour ||
    !['r', 'g', 'b'].every((k) => Number.isInteger(colour[k]) && colour[k] >= 0 && colour[k] <= 255)
  )
    return fallback
  const values = [colour.r, colour.g, colour.b]
  if (colour.a !== undefined && colour.a !== 255)
    values.push(Math.max(0, Math.min(255, Math.round(colour.a))))
  return '#' + values.map((v) => v.toString(16).padStart(2, '0')).join('')
}

export function registerGraphCharts(def) {
  def(
    'textTag3d',
    'Etiqueta 3D',
    'Visualització',
    ['Ubicació', 'Text', 'Alçada', 'Color', 'Alineació'],
    [],
    [undefined, undefined, 1, undefined, 7],
    ([location, text, height, colour, justification], params = {}) => {
      if (
        text == null ||
        !String(text).trim() ||
        !(Number(height) > 0) ||
        !Number.isFinite(Number(height))
      )
        return []
      const j = Number(justification)
      const plane = tagPlane(location)
      const color = cssColour(colour, null)
      params.collectPreview?.({
        kind: 'textTag',
        text: String(text),
        plane,
        height: Number(height),
        color: color?.length === 9 && color.endsWith('00') ? null : color,
        justification: Number.isInteger(j) && j >= 1 && j <= 9 ? j : 7,
      })
      return []
    },
    { optional: [1, 3] },
  )
  def('barGraph', 'Histograma', 'Visualització', ['Valors'], ['Valors'], [], ([values]) => [values], {
    listInputs: [0],
    listOutputs: [0],
  })
  def('quickGraph', 'Gràfic de valors', 'Visualització', ['Valors'], [], [], () => [], {
    listInputs: [0],
  })
}

function chartValue(value) {
  const n =
    typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN
  return Number.isFinite(n) ? n : null
}

/** For Quick Graph with multiple wires, pass their source trees separately to retain branch boundaries. */
export function chartFor(node, inputTree) {
  const inputs = Array.isArray(inputTree) ? inputTree : [inputTree]
  const branches = inputs.flatMap((tree) =>
    (tree?.branches || []).map((b) => ({
      path: [...b.path],
      values: b.items.map(chartValue),
    })),
  )
  let min = Infinity,
    max = -Infinity,
    count = 0,
    omitted = 0
  for (const b of branches)
    for (const n of b.values) {
      if (n === null) {
        omitted++
        continue
      }
      min = Math.min(min, n)
      max = Math.max(max, n)
      count++
    }
  const info = { kind: node.type, count, omitted, min: count ? min : null, max: count ? max : null }
  const p = node.params || {}
  if (node.type === 'barGraph') {
    if (p.gh2Histogram) return gh2Histogram(p.gh2Histogram, branches, info)
    const barCount = p.barCount ?? 10
    if (!Number.isSafeInteger(barCount) || barCount < 1 || barCount > 10000)
      throw Error('El nombre d’intervals de l’histograma ha d’estar entre 1 i 10.000.')
    const color = cssColour(p.barColor, '#ff005a')
    if (!count || max - min < 1e-6)
      return {
        ...info,
        color,
        bins: [{ min: info.min, max: info.max, count, height: count ? 1 : 0 }],
        peak: count,
      }
    const step = (max - min) / barCount
    const bins = Array.from({ length: barCount }, (_, i) => ({
      min: min + i * step,
      max: min + (i + 1) * step,
      count: 0,
      height: 0,
    }))
    const factor = barCount * (1 / (max - min))
    for (const b of branches)
      for (const n of b.values)
        if (n !== null) bins[Math.min(barCount - 1, Math.floor(factor * (n - min)))].count++
    const peak = Math.max(...bins.map((b) => b.count))
    for (const b of bins) b.height = b.count / peak
    return { ...info, color, bins, peak }
  }
  if (node.type !== 'quickGraph') throw Error('Tipus de gràfic desconegut.')
  const order = p.sortOrder ?? 0
  if (![0, 1, 2].includes(order)) throw Error('Ordre del gràfic no admès.')
  const series = []
  for (const [i, b] of branches.entries()) {
    if (!b.values.some((v) => v !== null)) continue
    if (order)
      b.values.sort((a, b) =>
        a === null ? (b === null ? 0 : 1) : b === null ? -1 : order === 1 ? a - b : b - a,
      )
    series.push({ ...b, color: 'hsl(' + (360 * i) / branches.length + ', 100%, 30%)' })
  }
  let axisMin = count ? min : 0,
    axisMax = count ? max : 1
  if (axisMax - axisMin < 1e-12) {
    axisMin -= 0.5e-12
    axisMax += 0.5e-12
  }
  return { ...info, series, axisMin, axisMax }
}

/** Compact node graphic. Labels, native SVG titles and the accessible description expose its numeric meaning. */
export function graphChartElement(chart, doc = document) {
  const svg = (name, attrs = {}, text) => {
    const element = doc.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [key, val] of Object.entries(attrs)) element.setAttribute(key, String(val))
    if (text !== undefined) element.textContent = text
    return element
  }
  const bar = chart.kind === 'barGraph'
  const heading = bar ? 'Freqüència per interval' : 'Valor per posició'
  const label =
    heading +
    ' · ' +
    chart.count +
    ' valors' +
    (chart.omitted ? ' · ' + chart.omitted + ' sense valor' : '')
  const root = svg('svg', {
    class: 'graph-chart',
    viewBox: '0 0 190 100',
    width: '100%',
    height: 100,
    role: 'img',
    'aria-label': label,
  })
  const axes = bar
    ? 'L’eix horitzontal mostra els intervals de valors. L’eix vertical mostra quants valors cauen dins de cada interval.'
    : 'Cada línia representa una branca. La posició dels elements avança d’esquerra a dreta. Totes les línies comparteixen l’escala vertical de valors.'
  root.append(
    svg('title', {}, label),
    svg('desc', {}, axes),
    svg('text', { x: 7, y: 12, fill: 'currentColor', 'font-size': 9 }, heading),
  )
  if (!chart.count) {
    root.append(
      svg(
        'text',
        { x: 95, y: 55, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': 10 },
        'Sense dades',
      ),
    )
    return root
  }
  const left = 32,
    right = 181,
    top = 23,
    bottom = 76,
    span = right - left,
    height = bottom - top
  root.append(
    svg('path', {
      d: `M${left} ${top}V${bottom}H${right}`,
      stroke: 'currentColor',
      'stroke-opacity': 0.42,
      fill: 'none',
    }),
  )
  const tick = { fill: 'currentColor', 'font-size': 8 }
  root.append(
    svg(
      'text',
      { ...tick, x: left - 3, y: top + 3, 'text-anchor': 'end' },
      digits.format(bar ? chart.peak : chart.max),
    ),
    svg(
      'text',
      { ...tick, x: left - 3, y: bottom, 'text-anchor': 'end' },
      digits.format(bar ? 0 : chart.min),
    ),
  )
  if (bar) {
    const step = span / chart.bins.length
    if (chart.gh2Style !== undefined)
      drawGH2Bars(chart, svg, root, left, bottom, step, height, (v) => digits.format(v))
    else
      for (const [i, bin] of chart.bins.entries()) {
        const h = height * bin.height
        const rect = svg('rect', {
          x: left + i * step + Math.min(0.6, step * 0.06),
          y: bottom - h,
          width: step * 0.93,
          height: h,
          fill: chart.color,
        })
        rect.append(
          svg(
            'title',
            {},
            digits.format(bin.min) + ' – ' + digits.format(bin.max) + ' · ' + bin.count + ' valors',
          ),
        )
        root.append(rect)
      }
  } else {
    for (const s of chart.series) {
      let path = '',
        previous = false,
        lastX = 0,
        lastY = 0
      const dot = (x, y) => root.append(svg('circle', { cx: x, cy: y, r: 2, fill: s.color }))
      for (const [i, v] of s.values.entries()) {
        if (v === null) {
          if (previous) dot(lastX, lastY)
          previous = false
          continue
        }
        const x = left + (s.values.length === 1 ? 0.5 : i / (s.values.length - 1)) * span
        const y =
          bottom -
          (chart.axisMax === chart.axisMin
            ? 0.5
            : (v - chart.axisMin) / (chart.axisMax - chart.axisMin)) *
            height
        path += (previous ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)
        if (i > 0 && !previous) dot(x, y)
        previous = true
        lastX = x
        lastY = y
      }
      if (path) {
        const track = svg('path', { d: path, fill: 'none', stroke: s.color, 'stroke-width': 1.6 })
        track.append(
          svg('title', {}, 'Branca {' + s.path.join(';') + '} · ' + s.values.length + ' posicions'),
        )
        root.append(track)
      }
    }
  }
  const bottomLabel = { ...tick, y: 91 }
  root.append(
    svg('text', { ...bottomLabel, x: left }, bar ? digits.format(chart.min) : 'Inici'),
    svg(
      'text',
      { ...bottomLabel, x: right, 'text-anchor': 'end' },
      bar ? digits.format(chart.max) : 'Fi de branca',
    ),
  )
  return root
}
