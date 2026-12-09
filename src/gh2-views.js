import { item, child } from './gh2-archive.js'

const identities = {
  '00000000-504b-42db-b4b0-d84bf059c324': 'line',
  '00000000-e0b1-4b8b-a586-44a7321a3800': 'bezier',
  '00000000-fe3b-4d29-86dd-de7b4eb8414b': 'circle',
  '00000000-9acb-4674-aff8-2d3477ac3b29': 'arc',
  '00000000-751d-4c4f-a2e8-d5a42a82316e': 'rectangle',
}
const shades = [
  ['#dee2e6', '#495057'],
  ['#ffa8a8', '#f03e3e'],
  ['#faa2c1', '#d6336c'],
  ['#e599f7', '#ae3ec9'],
  ['#b197fc', '#7048e8'],
  ['#91a7ff', '#4263eb'],
  ['#74c0fc', '#1c7ed6'],
  ['#66d9e8', '#1098ad'],
  ['#63e6be', '#0ca678'],
  ['#8ce99a', '#37b24d'],
  ['#c0eb75', '#74b816'],
  ['#ffe066', '#f59f00'],
  ['#ffc078', '#f76707'],
]
export function readDrawing(o, bounds) {
  const source = child(o, 'Shape'),
    style = child(o, 'Style'),
    type = identities[item(source, '__ioid')]
  if (!type || !style || !Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite))
    throw Error('La forma o els límits del dibuix GH2 són desconeguts.')
  const pairs =
    type === 'line'
      ? item(source, 'Line')
      : type === 'bezier'
        ? item(source, 'Bezier')
        : (type === 'circle'
            ? ['Centre', 'Radius']
            : type === 'rectangle'
              ? ['A', 'B']
              : ['A', 'B', 'C']
          ).flatMap((k) => item(source, k) ?? [])
  const expected = { line: 4, bezier: 8, circle: 4, rectangle: 4, arc: 6 }
  if (!Array.isArray(pairs) || pairs.length !== expected[type] || !pairs.every(Number.isFinite))
    throw Error('Coordenades del dibuix GH2 invàlides.')
  const stroke = item(style, 'Stroke'),
    family = item(style, 'Colour'),
    arrow = item(style, 'ArrowHead') ?? 0,
    arrowSize = item(style, 'ArrowSize') ?? 1
  if (
    !(stroke >= 0 && stroke <= 1024) ||
    !Number.isSafeInteger(family) ||
    family < -1 ||
    family >= shades.length ||
    !Number.isInteger(arrow) ||
    arrow < 0 ||
    arrow > 3 ||
    !Number.isFinite(arrowSize) ||
    arrowSize < 0
  )
    throw Error('Estil de dibuix GH2 desconegut.')
  return {
    kind: 'gh2Drawing',
    type,
    pairs,
    bounds,
    stroke,
    family,
    double: Boolean(item(style, 'Double')),
    arrow,
    arrowSize,
  }
}
function arc([x, y, u, v, z, w]) {
  const cross = (u - x) * (w - y) - (v - y) * (z - x)
  if (Math.abs(cross) < 1e-9) return 'M ' + x + ' ' + y + ' L ' + u + ' ' + v + ' L ' + z + ' ' + w
  const ab = Math.hypot(x - u, y - v),
    bc = Math.hypot(u - z, v - w),
    ac = Math.hypot(z - x, w - y),
    radius = (ab * bc * ac) / (2 * Math.abs(cross))
  const large = (x - u) * (z - u) + (y - v) * (w - v) > 0 ? 1 : 0
  return (
    'M ' +
    x +
    ' ' +
    y +
    ' A ' +
    radius +
    ' ' +
    radius +
    ' 0 ' +
    large +
    ' ' +
    (cross > 0 ? 1 : 0) +
    ' ' +
    z +
    ' ' +
    w
  )
}
export function scratchPath(art) {
  const [x, y, u, v] = art.pairs
  switch (art.type) {
    case 'line':
      return 'M ' + x + ' ' + y + ' L ' + u + ' ' + v
    case 'bezier':
      return 'M ' + x + ' ' + y + ' C ' + art.pairs.slice(2).join(' ')
    case 'arc':
      return arc(art.pairs)
    case 'rectangle':
      return 'M ' + x + ' ' + y + ' H ' + u + ' V ' + v + ' H ' + x + ' Z'
    case 'circle': {
      const r = Math.hypot(u - x, v - y)
      return (
        'M ' +
        (x + r) +
        ' ' +
        y +
        ' a ' +
        r +
        ' ' +
        r +
        ' 0 1 0 ' +
        -2 * r +
        ' 0 a ' +
        r +
        ' ' +
        r +
        ' 0 1 0 ' +
        r * 2 +
        ' 0'
      )
    }
    default:
      throw Error('Forma GH2 desconeguda.')
  }
}
export function viewElement(value, doc = globalThis.document, id = '') {
  if (value.kind === 'gh2TreeView') {
    const pre = doc.createElement('pre')
    pre.className = 'ge-tree-view'
    pre.textContent =
      value.paths
        .slice(0, 128)
        .map((row) => '{' + row.path.join(';') + '}  ' + row.count)
        .join('\n') + (value.paths.length > 128 ? '\n…' : '')
    pre.setAttribute('aria-label', 'Branques i nombre d’elements')
    return pre
  }
  const create = (name, attrs = {}) => {
    const el = doc.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
    return el
  }
  const a = value,
    [x, y, w, h] = a.bounds,
    svg = create('svg', {
      viewBox: [x, y, Math.max(1, w), Math.max(1, h)].join(' '),
      width: Math.max(1, w),
      height: Math.max(1, h),
      role: 'img',
      'aria-label': 'Dibuix GH2 · ' + a.type,
    })
  const palette = shades[a.family] ?? ['#ced4da', '#343a40'],
    path = scratchPath(a),
    supported = ['line', 'bezier', 'arc'].includes(a.type)
  const add = (color, width, arrows = false) => {
    const style = {
      d: path,
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }
    if (arrows && a.arrow && supported) {
      const key = 'gh2-arrow-' + id.replace(/[^a-zA-Z0-9_-]/g, '')
      const marker = create('marker', {
        id: key,
        viewBox: '0 0 10 10',
        refX: 9,
        refY: 5,
        markerWidth: 3 * a.arrowSize,
        markerHeight: 3 * a.arrowSize,
        orient: 'auto-start-reverse',
      })
      marker.append(
        create('path', { d: 'M 1 1 L 9 5 L 1 9', fill: 'none', stroke: color, 'stroke-width': 1.5 }),
      )
      const defs = create('defs')
      defs.append(marker)
      svg.append(defs)
      if (a.arrow & 1) style['marker-start'] = 'url(#' + key + ')'
      if (a.arrow & 2) style['marker-end'] = 'url(#' + key + ')'
    }
    svg.append(create('path', style))
  }
  add(palette[1], a.stroke, true)
  if (a.double && a.stroke > 1) add(palette[0], a.stroke - Math.min(4, a.stroke / 2))
  return svg
}
export function registerGH2Views(def) {
  def('gh2Scratch', 'Dibuix', 'Grasshopper 2', [], ['Dibuix'], [], (_, p) => [p.drawing])
  def('gh2TreeViewer', 'Visor d’arbre', 'Grasshopper 2', ['Dades'], ['Estructura'], [], null, {
    computeTree: ([tree]) => [
      {
        branches: [
          {
            path: [0],
            items: [
              {
                kind: 'gh2TreeView',
                paths: tree.branches.map((b) => ({ path: b.path, count: b.items.length })),
              },
            ],
          },
        ],
      },
    ],
  })
}
