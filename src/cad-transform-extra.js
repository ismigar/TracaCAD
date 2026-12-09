import { V } from './math.js'
import { owned } from './model.js'
import { recordSurfaces } from './surface-history.js'
const p = (label) => ({ type: 'point', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  o = (label) => ({ type: 'object', label }),
  cfg = (label, args = [], need = 1) => [label, 'Transformació', args, need],
  a = p('Primer punt'),
  b = p('Segon punt'),
  origin = p('Origen'),
  factor = n('Factor d’escala')
export const transform15 = {
  Orient: cfg('Orienta amb dos punts', [
    p('Primer punt de referència'),
    p('Segon punt de referència'),
    p('Primer punt de destinació'),
    p('Segon punt de destinació'),
  ]),
  Orient3Pt: cfg('Orienta amb tres punts', [
    ...[
      'Origen de referència',
      'Eix X de referència',
      'Punt del pla de referència',
      'Origen de destinació',
      'Eix X de destinació',
      'Punt del pla de destinació',
    ].map(p),
  ]),
  ScaleNU: cfg('Escala independent per eixos', [origin, n('Factor X'), n('Factor Y'), n('Factor Z')]),
  ScaleEach: cfg('Escala cada objecte entorn del seu centre', [factor]),
  ScalePositions: cfg('Escala les posicions dels objectes', [origin, factor]),
  RemapCPlane: cfg('Reorienta en un altre pla de construcció', [
    { type: 'viewportTarget', label: 'Clica una vista o indica CPlane o View i el nom' },
  ]),
  ProjectToCPlane: cfg('Aplana sobre el pla de construcció'),
  CutPlane: cfg('Pla de tall perpendicular al pla de construcció', [a, b]),
  PointGrid: cfg(
    'Graella de punts',
    [
      a,
      p('Vèrtex oposat de la graella'),
      {
        type: 'number',
        measure: 'height',
        label: 'Alçada de la matriu (Retorn per un pla)',
        optional: true,
      },
    ],
    0,
  ),
  MatchLayer: cfg('Assigna la capa de referència', [o('Selecciona l’objecte amb la capa desitjada')]),
  TweenCurves: cfg('Corbes intermèdies', [
    o('Selecciona la segona corba'),
    { ...n('Nombre de corbes intermèdies (Retorn per 1)'), optional: true },
  ]),
}
export function transform15Option(cmd, s) {
  if (!Object.hasOwn(transform15, cmd) || !s.includes('=')) return null
  const [, k, v] = /^_?(\w+)=_?(.*)$/i.exec(s) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase(),
    count = Number(v)
  if (
    cmd === 'PointGrid' &&
    ['xpointcount', 'ypointcount', 'zpointcount'].includes(key) &&
    Number.isSafeInteger(count) &&
    count >= 1 &&
    count <= 512
  )
    return { key, value: count }
  if (
    (['Orient', 'Orient3Pt', 'ScaleNU', 'ScaleEach', 'ScalePositions'].includes(cmd) &&
      key === 'copy' &&
      ['yes', 'no'].includes(value)) ||
    (cmd === 'ProjectToCPlane' && key === 'deleteinput' && ['yes', 'no'].includes(value)) ||
    (['Orient', 'Orient3Pt'].includes(cmd) &&
      key === 'scale' &&
      ['yes', 'no', '1d', '3d'].includes(value)) ||
    (cmd === 'ScaleEach' &&
      key === 'origin' &&
      ['boundingboxmiddlecenter', 'boundingboxbottomcenter'].includes(value))
  )
    return { key, value }
  throw Error('Opció de transformació invàlida.')
}
const unit = (p) => {
    if (Math.hypot(...p) < 1e-10) throw Error('Els punts no determinen un eix.')
    return V.unit(p)
  },
  half = (a, b) => V.mul(V.add(a, b), 0.5)
function axes(x, guide) {
  x = unit(x)
  let n = V.cross(x, guide)
  if (Math.hypot(...n) < 1e-9) n = V.cross(x, Math.abs(x[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1])
  n = unit(n)
  return { x, y: V.cross(n, x), n }
}
function xfMatrix(r, a, b, u, v, scales, t) {
  const xf = t(r.Transform.identity())
  for (let i = 0; i < 3; i++) {
    let off = b[i]
    for (let j = 0; j < 3; j++) {
      const n = [0, 1, 2].reduce((s, k) => s + v[k][i] * scales[k] * u[k][j], 0)
      xf['m' + i + j] = n
      off -= n * a[j]
    }
    xf['m' + i + '3'] = off
  }
  return xf
}
function corners(box) {
  return Array.from({ length: 8 }, (_, i) => [0, 1, 2].map((k) => (i & (1 << k) ? box.max : box.min)[k]))
}
function rPlane(m, t, a, b, c, d) {
  const l = t(new m.r.LineCurve(a, b)),
    h = t(new m.r.LineCurve(d, c))
  return t(m.r.NurbsSurface.createRuledSurface(l, h))
}
export function validRemapFrame(frame) {
  if (!frame) return false
  const { origin = [0, 0, 0], x, y, n } = frame
  return [origin, x, y, n].every(vector =>
    Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite)
  ) && Math.abs(V.dot(V.cross(x, y), n) - 1) < 1e-8 &&
    [x, y, n].every(vector => Math.abs(Math.hypot(...vector) - 1) < 1e-8)
}

export function remapTransform(model, source, target, keep) {
  if (!validRemapFrame(source) || !validRemapFrame(target))
    throw Error('El pla de construcció no és vàlid.')
  const zero = [0, 0, 0]
  return xfMatrix(model.r, source.origin || zero, target.origin || zero,
    [source.x, source.y, source.n], [target.x, target.y, target.n], [1, 1, 1], keep)
}

function remapObjects(model, ids, source, target, copy, child) {
  return owned(keep => {
    const transform = remapTransform(model, source, target, keep)
    return ids.map(id => model.withObject(id, (geometry, attributes, retain) => {
      const shape = retain(geometry.duplicate())
      if (!shape?.transform(transform) || !shape.isValid)
        throw Error('Aquest objecte no admet la transformació sol·licitada.')
      const add = (replacing, attr) => {
        if (replacing) model.objects.delete(replacing)
        const result = model.checkId(model.objects.add(shape, attr))
        if (replacing ? result !== replacing : result === id)
          throw Error('No s’ha pogut assignar la identitat de l’objecte reorientat.')
        return result
      }
      if (child) return model.withObject(child, (_, attr) => add(child, attr))
      return add(copy ? null : id, attributes)
    }))
  })
}

export function regenerateRemapCopy(model, record) {
  return remapObjects(model, record.inputs, record.axes, record.args[0], true, record.output)
}

export function executeTransform15(m, cmd, ids, args, ax, opts = {}) {
  const r = m.r,
    [a, b, c, d, e, f] = args,
    I = [ax.x, ax.y, ax.n],
    world = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    o = [0, 0, 0]
  if (cmd === 'PointGrid')
    return owned((t) => {
      const [x, y, z] = [opts.xpointcount ?? 5, opts.ypointcount ?? 5, opts.zpointcount ?? (c ? 2 : 1)],
        delta = V.sub(b, a),
        sx = V.dot(delta, ax.x),
        sy = V.dot(delta, ax.y)
      if (x * y * z > 250000 || (x > 1 && !sx) || (y > 1 && !sy) || (z > 1 && !c))
        throw Error('Recomptes o dimensions de la graella no vàlids.')
      const cloud = t(new r.PointCloud()),
        range = (n, i, v) => (n > 1 ? (v * i) / (n - 1) : 0)
      for (let k = 0; k < z; k++)
        for (let j = 0; j < y; j++)
          for (let i = 0; i < x; i++)
            cloud.add(
              V.add(
                a,
                V.add(
                  V.mul(ax.x, range(x, i, sx)),
                  V.add(V.mul(ax.y, range(y, j, sy)), V.mul(ax.n, range(z, k, c || 0))),
                ),
              ),
            )
      return [m.checkId(m.objects.add(cloud, t(m.attr('Graella de punts'))))]
    })
  m.editable(ids)
  if (cmd === 'RemapCPlane') {
    const copy = opts.copy === 'yes'
    const outputs = remapObjects(m, ids, ax, a, copy)
    if (copy && m.recordHistory) recordSurfaces(m, cmd, ids, [a], ax, outputs)
    return outputs
  }
  if (cmd === 'MatchLayer') {
    const target = m.withObject(a, (_, attr) => attr.layerIndex)
    for (const id of ids) m.withObject(id, (_, attr) => (attr.layerIndex = target))
    return ids
  }
  if (cmd === 'TweenCurves') {
    if (ids.length !== 1) throw Error('Selecciona la primera corba.')
    return m.withObject(ids[0], (g, attr, t) =>
      m.withObject(a, (h, _, t2) => {
        if (!(g instanceof r.Curve && h instanceof r.Curve)) throw Error('Cal seleccionar dues corbes.')
        const n = b ?? 1
        if (!Number.isSafeInteger(n) || n < 1 || n > 200) throw Error('Tria d’1 a 200 corbes.')
        const A = t(g.toNurbsCurve()),
          B = t2(h.toNurbsCurve()),
          p = t(A.points()),
          q = t2(B.points()),
          k = t(A.knots()),
          l = t2(B.knots())
        if (A.degree !== B.degree || p.count !== q.count || k.count !== l.count)
          throw Error('El mètode per punts de control necessita dues corbes de la mateixa estructura.')
        for (let i = 0; i < k.count; i++)
          if (
            Math.abs(
              (k.get(i) - k.get(0)) / (k.get(k.count - 1) - k.get(0)) -
                (l.get(i) - l.get(0)) / (l.get(l.count - 1) - l.get(0)),
            ) > 1e-9
          )
            throw Error('Els vectors de nusos de les corbes són incompatibles.')
        return Array.from({ length: n }, (_, i) => {
          const f = (i + 1) / (n + 1),
            curve = t(A.duplicate()),
            cv = t(curve.points())
          for (let j = 0; j < p.count; j++) {
            const x = p.get(j),
              y = q.get(j)
            cv.set(
              j,
              x.map((v, k) => v * (1 - f) + y[k] * f),
            )
          }
          if (!curve.isValid) throw Error('Corba intermèdia invàlida.')
          return m.checkId(m.objects.addCurve(curve, attr))
        })
      }),
    )
  }
  if (cmd === 'CutPlane')
    return owned((t) => {
      const x = unit(V.sub(V.sub(b, a), V.mul(ax.n, V.dot(V.sub(b, a), ax.n)))),
        z = ax.n,
        table = ids.flatMap((id) => m.withObject(id, (g, _, t) => corners(t(g.getBoundingBox())))),
        span = table.map((p) => V.dot(V.sub(p, a), x)),
        up = table.map((p) => V.dot(V.sub(p, a), z)),
        lo = Math.min(...span, 0),
        hi = Math.max(...span, V.dist(a, b)),
        y0 = Math.min(...up, 0),
        y1 = Math.max(...up, 0),
        pad = Math.max(m.settings.modelAbsoluteTolerance * 10, 0.05 * Math.max(hi - lo, y1 - y0)),
        at = (u, v) => V.add(a, V.add(V.mul(x, u), V.mul(z, v))),
        s = rPlane(
          m,
          t,
          at(lo - pad, y0 - pad),
          at(hi + pad, y0 - pad),
          at(hi + pad, y1 + pad),
          at(lo - pad, y1 + pad),
        )
      return [m.checkId(m.objects.addSurface(s, t(m.attr('Pla de tall'))))]
    })
  return owned((t) => {
    let common
    if (cmd === 'Orient' || cmd === 'Orient3Pt') {
      const tri = cmd === 'Orient3Pt',
        src = tri ? axes(V.sub(b, a), V.sub(c, a)) : axes(V.sub(b, a), ax.n),
        dest = tri ? axes(V.sub(e, d), V.sub(f, d)) : axes(V.sub(d, c), ax.n),
        s = V.dist(tri ? d : c, tri ? e : d) / V.dist(a, b),
        scale = opts.scale || 'no',
        factors = scale === 'no' ? [1, 1, 1] : scale === '1d' ? [s, 1, 1] : [s, s, s]
      common = xfMatrix(r, a, tri ? d : c, [src.x, src.y, src.n], [dest.x, dest.y, dest.n], factors, t)
    }
    if (cmd === 'ScaleNU') {
      if ([b, c, d].some((v) => !Number.isFinite(v) || Math.abs(v) < 1e-9))
        throw Error('Els factors d’escala no poden ser zero.')
      common = xfMatrix(r, a, a, I, I, [b, c, d], t)
    }
    if (cmd === 'ProjectToCPlane') {
      const origin = ax.origin || o
      common = xfMatrix(r, origin, origin, I, I, [1, 1, 0], t)
    }
    const copy = opts.copy === 'yes' || (cmd === 'ProjectToCPlane' && opts.deleteinput !== 'yes')
    return ids.map((id) =>
      m.withObject(id, (g, attr, keep) => {
        let xform = common
        if (cmd === 'ScaleEach' || cmd === 'ScalePositions') {
          const box = keep(g.getBoundingBox()),
            center = half(box.min, box.max),
            f = cmd === 'ScaleEach' ? a : b
          if (!Number.isFinite(f) || !f) throw Error('Factor d’escala invàlid.')
          if (cmd === 'ScalePositions') {
            const to = V.add(a, V.mul(V.sub(center, a), f))
            xform = xfMatrix(r, center, to, world, world, [1, 1, 1], keep)
          } else {
            const local =
              opts.origin === 'boundingboxbottomcenter' ? [center[0], center[1], box.min[2]] : center
            xform = xfMatrix(r, local, local, world, world, [f, f, f], keep)
          }
        }
        let shape = keep(g.duplicate())
        if (cmd === 'ProjectToCPlane' && shape instanceof r.Curve) shape = keep(shape.toNurbsCurve())
        if ((cmd === 'ScaleNU' || (cmd === 'Orient' && opts.scale === '1d')) && !shape.isDeformable)
          shape.makeDeformable()
        if (!shape.transform(xform) || !shape.isValid)
          throw Error('Aquest objecte no admet la transformació sol·licitada.')
        if (!copy) m.objects.delete(id)
        const result = m.checkId(m.objects.add(shape, attr))
        if (!copy && result !== id) throw Error('No s’ha conservat la identitat de l’objecte.')
        return result
      }),
    )
  })
}
