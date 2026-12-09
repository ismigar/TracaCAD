// Points, paths and labels can share a draw call even when they have different graph IDs.
export function graphPreviewItems(values, meshDataFor) {
  const items = [], groups = new Map()
  let complex = 0, skipped = 0, failure = ''
  for (const v of values) {
    const meta = v.gh2Meta || {}, c = meta['Display·Colour']
    const color = c?.kind === 'colour'
      ? '#' + [c.r, c.g, c.b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')
      : v.previewColor
    const isPoint = v.kind === 'point', isTag = v.kind === 'textTag'
    const isPath = v.kind === 'shape' && (v.op === 'Line' || v.op === 'Polyline')
    if (!isPoint && !isTag && !isPath) {
      if (complex++ >= 750) { skipped++; continue }
      try { items.push({ data: meshDataFor(v), color, style: meta, material: v.previewMaterial, count: 1 }) }
      catch (error) { failure ||= error.message }
      continue
    }
    const style = {}
    for (const k of ['orderArrow','Display·Stroke','Display·Size','Display·Symbol','Display·SymbolAngle','Display·Dashes'])
      if (meta[k] != null) style[k] = meta[k]
    const key = JSON.stringify([color, style])
    let group = groups.get(key)
    if (!group) {
      group = { data: { points: [], paths: [], labels: [], meshes: [] }, color, style, count: 0 }
      groups.set(key, group)
      items.push(group)
    }
    group.count++
    if (isPoint) group.data.points.push(v.p)
    else if (isPath) group.data.paths.push(v.op === 'Line' ? v.args : v.args[0])
    else {
      const { plane, text, height, color, justification, verticalAlign, font, bold, italic } = v
      group.data.points.push(plane.origin)
      group.data.labels.push({ p: plane.origin, x: plane.x, y: plane.y, text, height, color, justification, verticalAlign, font, bold, italic })
    }
  }
  return { items, skipped, failure }
}
