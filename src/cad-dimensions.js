import { documentStyle } from './cad-style-data.js'
import { advancedAnnotationDisplay } from './cad-annotations.js'
import { V, numberText } from './math.js'
import { owned } from './model.js'
import { toEditorKernel } from './cad-kernel-bridge.js'
const p = (label) => ({ type: 'point', label })
const points = [
  p('Primer punt de referència'),
  p('Segon punt de referència'),
  p('Posició de la línia de cota'),
]
const kinds = {
  Auto: 'Lineal',
  Horizontal: 'Horitzontal',
  Vertical: 'Vertical',
  Aligned: 'Alineada',
  Rotated: 'Girada',
}
export const dimensionCommands = {}
for (const [kind, label] of Object.entries(kinds))
  for (const chain of [false, true]) {
    const args =
      kind === 'Rotated'
        ? [p('Primer punt de la direcció de cota'), p('Segon punt de la direcció'), ...points]
        : points
    dimensionCommands['Dimension' + kind + (chain ? 'Chain' : '')] = [
      'Cota ' + label.toLowerCase() + (chain ? ' contínua' : ''),
      'Anotació',
      args,
    ]
  }
const scripts = new Map()
for (const chain of [false, true]) {
  const c = chain ? 'yes' : 'no',
    suffix = chain ? 'Chain' : ''
  scripts.set('dim continue=' + c, 'DimensionAuto' + suffix)
  scripts.set('dim continue=' + c + ' pause pause horizontal', 'DimensionHorizontal' + suffix)
  scripts.set('dim continue=' + c + ' pause pause vertical', 'DimensionVertical' + suffix)
  scripts.set('dimaligned continue=' + c, 'DimensionAligned' + suffix)
  scripts.set('dimrotated pause pause continue=' + c, 'DimensionRotated' + suffix)
}
export const dimensionMacro = (signature) => scripts.get(signature)
function norm(v) {
  const len = Math.hypot(...v)
  if (len < 1e-10) throw Error('Els punts de cota coincideixen.')
  return V.mul(v, 1 / len)
}
function basis(cmd, a, b, c, axes, anglePoints) {
  if (cmd.includes('Rotated')) {
    const delta = V.sub(anglePoints[1], anglePoints[0])
    return norm(V.sub(delta, V.mul(axes.n, V.dot(axes.n, delta))))
  }
  const delta = V.sub(b, a),
    x = V.dot(delta, axes.x),
    y = V.dot(delta, axes.y)
  if (cmd.includes('Aligned')) return norm(V.add(V.mul(axes.x, x), V.mul(axes.y, y)))
  if (cmd.includes('Horizontal')) return axes.x
  if (cmd.includes('Vertical')) return axes.y
  if (Math.abs(x) < 1e-10) return axes.y
  if (Math.abs(y) < 1e-10) return axes.x
  const offset = V.sub(c, V.mul(V.add(a, b), 0.5))
  return Math.abs(V.dot(offset, axes.y)) - Math.abs(y) / 2 >=
    Math.abs(V.dot(offset, axes.x)) - Math.abs(x) / 2
    ? axes.x
    : axes.y
}
export function createDimension(m, cmd, args, axes, chain) {
  if (!m.subdKernel) throw Error('El nucli de cotes 3DM encara no està disponible.')
  return owned((keep) => {
    const a = chain ? chain.last : args.at(-3),
      b = chain ? args[0] : args.at(-2),
      c = chain ? chain.location : args.at(-1),
      n = chain ? chain.normal : axes.n
    const x = chain ? chain.x : basis(cmd, a, b, c, axes, args),
      y = norm(V.cross(n, x)),
      delta = V.sub(b, a),
      size = V.dot(delta, x)
    if (Math.abs(size) < 1e-10) throw Error('La longitud projectada de la cota és nul·la.')
    const r = m.subdKernel,
      style = documentStyle(m, keep),
      g = keep(new r.LinearDimension())
    g.aligned = cmd.includes('Aligned')
    g.dimensionStyleId = style.id
    g.plane = new r.Plane(new r.Point3d(...a), new r.Vector3d(...x), new r.Vector3d(...y))
    const uv = (q) => {
      const d = V.sub(q, a)
      return new r.Point2d(V.dot(d, x), V.dot(d, y))
    }
    g.setLocations(new r.Point2d(0, 0), uv(b), uv(c))
    g.updateDimensionText(
      style,
      r.UnitSystem.values[m.settings.modelUnitSystem.value] || r.UnitSystem.Millimeters,
    )
    const object = toEditorKernel(m, g, keep, style)
    if (
      !(object instanceof m.r.DimLinear) ||
      !object.isValid ||
      Math.abs(
        V.dist(fromWorld(object.points.arrowpt1), fromWorld(object.points.arrowpt2)) - Math.abs(size),
      ) > 1e-6
    )
      throw Error('No s’ha conservat la mesura de la cota en format 3DM.')
    const id = m.checkId(m.objects.add(object, keep(m.attr('Cota ' + numberText(Math.abs(size))))))
    if(m.dimensionLayerName){const layer=m.layerList().find(l=>l.name===m.dimensionLayerName&&l.visible&&!l.locked);if(!layer)throw Error('Capa de cotes absent o blocada.');m.withObject(id,(g,a)=>{a.layerIndex=layer.index})}
    return { id, next: { last: b, location: c, x, normal: n } }
  })
}
const fromWorld = (p) => [p.X, p.Y, p.Z]
export function dimensionDisplay(model, g) {
  if (!(g instanceof model.r.DimLinear)) return advancedAnnotationDisplay(model, g)
  const convert = (p) => {
    const xyz = fromWorld(p)
    return xyz.every((v) => Number.isFinite(v) && Math.abs(v) < 1e200) ? xyz : null
  }
  return owned((keep) => {
    const pts = g.points,
      a = convert(pts.arrowpt1),
      b = convert(pts.arrowpt2),
      t = convert(pts.textpt)
    if (!a || !b || !t) return null
    const styles = model.doc.dimstyles()
    keep({ delete: () => model.doc.delete.call(styles) })
    const style = keep(styles.findId(g.dimensionStyleId)) || keep(new model.r.DimensionStyle())
    const native = g.getDisplayLines(style),
      lines = keep(native.lines)
    keep(native.text_rect)
    const paths = []
    for (let i = 0; i < lines.size(); i++) {
      const l = keep(lines.get(i))
      if (l?.isValid) paths.push([l.from, l.to])
    }
    if (!paths.length) {
      const a0 = convert(pts.defpt1),
        b0 = convert(pts.defpt2)
      if (a0) paths.push([a0, a])
      if (b0) paths.push([b0, b])
      paths.push([a, b])
    }
    const delta = V.sub(b, a),
      size = Math.hypot(...delta)
    if (size > 1e-10) {
      const dir = V.mul(delta, 1 / size),
        n = g.plane.zAxis,
        l = Math.min(style.arrowLength || 1, size / 4),
        side = V.mul(V.cross(n, dir), l * 0.25)
      for (const [tip, sign] of [
        [a, 1],
        [b, -1],
      ]) {
        const heel = V.add(tip, V.mul(dir, sign * l))
        paths.push([V.add(heel, side), tip, V.sub(heel, side)])
      }
    }
    const text = g.plainText || numberText(size)
    return {
      points: [],
      meshes: [],
      paths,
      labels: [{ text: text.replace('<>', numberText(size)), p: t }],
      partial: false,
    }
  })
}
