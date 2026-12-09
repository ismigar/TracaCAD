import { V } from './math.js'
import { owned } from './model.js'
const integer = (axis) => ({
    type: 'number',
    measure: 'count',
    label: 'Nombre d’elements en ' + axis + ' (inclou l’original)',
  }),
  space = (axis) => ({
    type: 'pointOrNumber',
    label: 'Espaiat en ' + axis + ' o punt del rectangle de separació',
  })
export const arrayCommands = {
  Array: [
    'Matriu rectangular',
    'Transformació',
    [
      ...['X', 'Y', 'Z'].map(integer),
      space('X'),
      space('Y'),
      { type: 'number', measure: 'height', label: 'Espaiat en Z', optional: true },
    ],
    1,
  ],
  ArrayPolar: [
    'Matriu polar',
    'Transformació',
    [
      { type: 'point', label: 'Centre de rotació' },
      integer('el cercle'),
      {
        type: 'number',
        measure: 'angle',
        label: 'Angle total en graus · Retorn per 360°',
        optional: true,
      },
    ],
    1,
  ],
}
export function arrayOption(cmd, token) {
  if (cmd !== 'ArrayPolar' || !token.includes('=')) return null
  const [, k, value] = /^_?(rotate|zoffset|stepangle)=_?(.*)$/i.exec(token) || [],
    key = k?.toLowerCase()
  if (key === 'rotate' && /^(yes|no)$/i.test(value)) return { key, value: value.toLowerCase() }
  if (['zoffset', 'stepangle'].includes(key) && value?.trim() && Number.isFinite(Number(value)))
    return { key, value: Number(value) }
  throw Error('Opció de matriu polar invàlida.')
}
function centers(m, ids) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const id of ids)
    m.withObject(id, (g, _, t) => {
      const box = t(g.getBoundingBox())
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(min[j], box.min[j])
        max[j] = Math.max(max[j], box.max[j])
      }
    })
  return min.map((x, j) => (x + max[j]) / 2)
}
export function executeArray(m, cmd, ids, args, axes, opts = {}) {
  m.editable(ids)
  const valid = (n) => Number.isSafeInteger(n) && n >= 1,
    rows = []
  if (cmd === 'Array') {
    const [nx, ny, nz, dx, dy, dz = 0] = args
    if (![nx, ny, nz].every(valid) || nx * ny * nz < 2 || nx * ny * nz * ids.length > 10000)
      throw Error('La matriu ha de contenir de 2 a 10.000 elements.')
    let spacing = [dx, dy, dz]
    if (Array.isArray(dx) && Array.isArray(dy)) {
      const delta = V.sub(dy, dx)
      spacing = [V.dot(delta, axes.x), V.dot(delta, axes.y), dz]
    }
    if (spacing.some((d, j) => !Number.isFinite(d) || ([nx, ny, nz][j] > 1 && Math.abs(d) < 1e-10)))
      throw Error('Indica una separació no nul·la per cada eix amb còpies.')
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++)
          if (x || y || z)
            rows.push({
              offset: V.add(
                V.mul(axes.x, x * spacing[0]),
                V.add(V.mul(axes.y, y * spacing[1]), V.mul(axes.n, z * spacing[2])),
              ),
            })
  } else {
    const [center, count, angle = 360] = args
    if (
      !valid(count) ||
      count < 2 ||
      count * ids.length > 10000 ||
      !Number.isFinite(angle) ||
      (!angle && !opts.stepangle)
    )
      throw Error('Nombre d’elements o angle de matriu polar invàlid.')
    const step =
        ((opts.stepangle ?? angle / (Math.abs(Math.abs(angle) - 360) < 1e-9 ? count : count - 1)) *
          Math.PI) /
        180,
      anchor = opts.rotate === 'no' ? centers(m, ids) : null
    for (let i = 1; i < count; i++)
      rows.push({ center, angle: i * step, anchor, offset: V.mul(axes.n, i * (opts.zoffset ?? 0)) })
  }
  const out = []
  for (const row of rows)
    owned((t) => {
      const xf = row.center ? t(m.r.Transform.rotation(row.angle, axes.n, row.center)) : null
      let delta = row.offset
      if (row.anchor) {
        const d = V.sub(row.anchor, row.center),
          c = Math.cos(row.angle),
          s = Math.sin(row.angle),
          v = V.add(
            V.mul(d, c),
            V.add(V.mul(V.cross(axes.n, d), s), V.mul(axes.n, V.dot(axes.n, d) * (1 - c))),
          )
        delta = V.add(delta, V.sub(v, d))
      }
      for (const id of ids)
        m.withObject(id, (g, a, keep) => {
          const copy = keep(g.duplicate())
          if (xf && !row.anchor && !copy.transform(xf)) throw Error('La rotació de la còpia ha fallat.')
          if (delta.some((v) => v !== 0) && !copy.translate(delta))
            throw Error('El desplaçament de la còpia ha fallat.')
          out.push(m.checkId(m.objects.add(copy, a)))
        })
    })
  return out
}
