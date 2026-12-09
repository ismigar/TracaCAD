import { V } from './math.js'

const count = (label) => ({ type: 'number', label, measure: 'factor' })
export const pointCloudCommands = {
  PointCloudContour: [
    'Contorn a través de punts',
    'Corbes',
    [
      { type: 'point', label: 'Punt base dels plans de contorn' },
      { type: 'point', label: 'Direcció perpendicular als plans de contorn' },
    ],
    1,
  ],
  PointCloudSection: [
    'Secció a través de punts',
    'Corbes',
    [
      { type: 'point', label: 'Inici de la secció' },
      { type: 'point', label: 'Final de la secció' },
    ],
    1,
  ],
  SplitPointCloud: [
    'Parteix un núvol de punts amb una línia',
    'Edició',
    [
      { type: 'point', label: 'Inici de la línia de tall en vista paral·lela' },
      { type: 'point', label: 'Final de la línia de tall' },
    ],
    1,
  ],
  ReducePointCloud: [
    'Redueix un núvol de punts',
    'Edició',
    [count('Nombre de punts a eliminar aleatòriament')],
    1,
  ],
  ReducePointCloudPercent: [
    'Redueix un percentatge del núvol',
    'Edició',
    [count('Percentatge de punts a eliminar')],
    1,
  ],
}

function cloudAttributes(g) {
  return {
    points: g.getPoints(),
    normals: g.containsNormals ? g.getNormals() : null,
    colors: g.containsColors ? g.getColors() : null,
    values: g.containsValues ? g.getValues() : null,
  }
}
function subset(m, g, column, mask, wanted, t) {
  // v8 does not expose the point hidden flag by index. Removal on a duplicate retains
  // those runtime flags as well as every parallel data array.
  if (g.containsHiddenFlags) {
    const result = t(g.duplicate())
    for (let i = g.count - 1; i >= 0; i--) if (mask[i] !== wanted) result.removeAt(i)
    return result
  }
  const result = t(new m.r.PointCloud())
  for (const [key, val] of g.getUserStrings()) result.setUserString(key, val)
  for (let i = 0; i < g.count; i++)
    if (mask[i] === wanted) {
      const p = column.points[i],
        n = column.normals?.[i],
        c = column.colors?.[i],
        value = column.values?.[i]
      if (column.values && (n || c))
        result.addPointNormalColorValue(p, n || [0, 0, 0], c || { r: 0, g: 0, b: 0, a: 255 }, value)
      else if (column.values) result.addPointValue(p, value)
      else if (n && c) result.addPointNormalColor(p, n, c)
      else if (n) result.addPointNormal(p, n)
      else if (c) result.addPointColor(p, c)
      else result.add(p)
    }
  if (!column.normals && result.containsNormals) result.clearNormals()
  if (!column.colors && result.containsColors) result.clearColors()
  return result
}
export function executePointCloud(m, cmd, ids, args, screenNormal) {
  m.editable(ids)
  if (ids.length !== 1) throw Error('Selecciona un sol núvol de punts.')
  const [id] = ids
  return m.withObject(id, (g, attr, t) => {
    if (!(g instanceof m.r.PointCloud) || g.count < 2)
      throw Error('Selecciona un núvol de dos punts o més.')
    const data = cloudAttributes(g),
      mask = new Uint8Array(g.count)
    if (cmd === 'SplitPointCloud') {
      if (!screenNormal) throw Error('Cal fer el tall en una vista amb projecció paral·lela.')
      const normal = V.cross(V.sub(args[1], args[0]), screenNormal),
        len = Math.hypot(...normal)
      if (len < 1e-10) throw Error('Els punts no defineixen una línia de tall a la vista.')
      const unit = V.mul(normal, 1 / len)
      let right = 0
      for (const [i, p] of data.points.entries()) {
        mask[i] = V.dot(V.sub(p, args[0]), unit) > 0 ? 1 : 0
        right += mask[i]
      }
      if (!right || right === g.count) throw Error('La línia ha de deixar punts a banda i banda.')
      const left = subset(m, g, data, mask, 0, t),
        other = subset(m, g, data, mask, 1, t)
      const added = [left, other].map((part) => m.checkId(m.objects.add(part, attr)))
      m.remove([id])
      return added
    }
    const percent = cmd === 'ReducePointCloudPercent',
      amount = args[0]
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      (percent ? amount >= 100 : !Number.isSafeInteger(amount))
    )
      throw Error('Indica una quantitat vàlida de punts a eliminar.')
    let discard = percent ? Math.round((g.count * amount) / 100) : amount
    if (discard < 1 || discard >= g.count)
      throw Error('Cal eliminar almenys un punt i conservar-ne un altre.')
    // Uniform selection without replacement, in the original point order. Allocates one byte per point.
    for (let i = 0; i < g.count && discard; i++) {
      if (Math.random() * (g.count - i) < discard) {
        mask[i] = 1
        discard--
      }
    }
    const result = subset(m, g, data, mask, 0, t)
    m.objects.delete(id)
    if (m.checkId(m.objects.add(result, attr)) !== id)
      throw Error('No s’ha conservat el núvol original.')
    return [id]
  })
}
