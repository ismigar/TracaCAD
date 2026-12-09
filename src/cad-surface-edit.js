import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'
import { closestCurveLocation } from './graph-curves.js'
import { nearestSurface } from './cad-curve-edit.js'
import { recordSurfaces, relocateExtractedIso } from './surface-history.js'
const point = (label) => ({ type: 'point', label }),
  text = (label) => ({ type: 'text', label }),
  cmd = (label, args = []) => [label, 'Superfícies', args, 1]
export const surfaceEditCommands = {
  ConvertToSingleSpans: cmd('Divideix la superfície en trams Bézier', [
    { type: 'confirm', label: 'Direcció U, V o Both i DeleteInput, o Retorn', optional: true },
  ]),
  SplitSurfaceIso: cmd('Parteix la superfície per isocorba', [
    text('Direcció d’isocorba U o V'),
    { type: 'pointOrNumber', label: 'Punt o paràmetre de la isocorba' },
  ]),
  ExtractIsoCurve: cmd('Extreu una isocorba de superfície', [
    text('Direcció de la corba U o V'),
    { type: 'pointOrNumber', label: 'Punt o paràmetre constant' },
  ]),
  MoveExtractedIsocurve: cmd('Mou una isocorba extreta amb historial', [point('Nova posició a la superfície original')]),
  Untrim: cmd('Elimina un contorn de retall', [point('Clica la vora del retall')]),
  UntrimKeep: cmd('Separa un contorn de retall', [point('Clica la vora del retall')]),
  UntrimAll: cmd('Recupera tota la superfície subjacent'),
  UntrimHoles: cmd('Elimina el forat escollit', [point('Clica la vora interior')]),
  UntrimAllHoles: cmd('Elimina tots els forats'),
  UntrimBorder: cmd('Recupera el contorn exterior de la superfície'),
  UntrimBorderKeep: cmd('Separa i conserva el contorn exterior'),
  UntrimHolesKeep: cmd('Separa el contorn del forat escollit', [point('Clica la vora interior')]),
  UntrimAllKeep: cmd('Recupera la superfície i conserva els contorns'),
  UntrimAllHolesKeep: cmd('Separa i conserva tots els contorns interiors'),
  ShrinkTrimmedSrf: cmd('Redueix la superfície subjacent fins als retalls'),
}
export const surfaceVariants = {
  'split pause isocurve': 'SplitSurfaceIso',
  'untrim keeptrimobjects=no': 'Untrim',
  'untrim keeptrimobjects=yes': 'UntrimKeep',
  'untrimholes all': 'UntrimAllHoles',
  'untrimborder keeptrimobjects=no': 'UntrimBorder',
  'untrimborder keeptrimobjects=yes': 'UntrimBorderKeep',
  'untrimholes keeptrimobjects=no': 'UntrimHoles',
  'untrimholes keeptrimobjects=yes': 'UntrimHolesKeep',
  'untrimall keeptrimobjects=no': 'UntrimAll',
  'untrimall keeptrimobjects=yes': 'UntrimAllKeep',
  'untrimholes all keeptrimobjects=no':'UntrimAllHoles',
  'untrimholes all keeptrimobjects=yes':'UntrimAllHolesKeep',
}
export function surfaceOption(cmd, token) {
  if (cmd !== 'ConvertToSingleSpans' || !token.includes('=')) return null
  const [, k, v] = /^_?(direction|deleteinput)=_?(\w+)$/i.exec(token) || [],
    key = k?.toLowerCase(),
    value = v?.toLowerCase()
  if (
    (key === 'direction' && ['u', 'v', 'both'].includes(value)) ||
    (key === 'deleteinput' && ['yes', 'no'].includes(value))
  )
    return { key, value }
  throw Error('Opció de separació per trams invàlida.')
}
function brep(m, g, t) {
  if (g instanceof m.r.Brep) return g
  if (g instanceof m.r.Extrusion) return t(g.toBrep(true))
  if (g instanceof m.r.Surface) return t(m.r.Brep.createFromSurface(g))
  throw Error('Selecciona una superfície o una polisuperfície.')
}
function replace(m, id, g, attr) {
  if (!g?.isValid) throw Error('La superfície resultant no és vàlida.')
  m.objects.delete(id)
  if (m.checkId(m.objects.add(g, attr)) !== id)
    throw Error('No s’ha conservat la identitat de l’objecte.')
  return id
}
function knots(s, dir, t) {
  return t(dir ? s.knotsV() : s.knotsU())
}
function slice(r, s, dir, a, b, t) {
  const cv = t(s.points()),
    count = [cv.countU, cv.countV],
    order = [s.orderU, s.orderV],
    vary = count[dir],
    fixed = count[1 - dir],
    kv = knots(s, dir, t),
    rows = []
  for (let j = 0; j < fixed; j++) {
    const row = t(new r.NurbsCurve(3, s.isRational, order[dir], vary)),
      controls = t(row.points()),
      rk = t(row.knots())
    for (let i = 0; i < kv.count; i++) rk.set(i, kv.get(i))
    for (let i = 0; i < vary; i++) controls.set(i, dir ? cv.get(j, i) : cv.get(i, j))
    const clipped = t(row.trim(a, b))
    if (!clipped) throw Error('No s’ha pogut retallar un tram de superfície.')
    rows.push(t(clipped.toNurbsCurve()))
  }
  const newCount = t(rows[0].points()).count,
    rc = [...count]
  rc[dir] = newCount
  const out = t(r.NurbsSurface.create(3, s.isRational, ...order, ...rc)),
    ocv = t(out.points())
  for (let d = 0; d < 2; d++) {
    const src = d === dir ? t(rows[0].knots()) : knots(s, d, t),
      dst = knots(out, d, t)
    for (let i = 0; i < src.count; i++) dst.set(i, src.get(i))
  }
  for (let j = 0; j < fixed; j++) {
    const c = t(rows[j].points())
    for (let i = 0; i < newCount; i++) ocv.set(dir ? j : i, dir ? i : j, c.get(i))
  }
  if (!out.isValid) throw Error('La superfície retallada és invàlida.')
  return out
}
function copyLoop(r, dest, face, source, t) {
  const loops = t(dest.loops),
    loop = t(loops.add(source.loopType, face)),
    sourceTrims = t(source.trims),
    vs = t(dest.vertices),
    es = t(dest.edges),
    ts = t(dest.trims),
    vertices = new Map(),
    edges = new Map()
  function vertex(v) {
    const id = v.vertexIndex
    if (!vertices.has(id)) vertices.set(id, t(vs.add(v.location, Math.max(0, v.tolerance) || 0)))
    return vertices.get(id)
  }
  for (let i = 0; i < sourceTrims.count; i++) {
    const src = t(sourceTrims.get(i)),
      edge = t(src.edge),
      c2 = t(src.toNurbsCurve()),
      curveId = dest.addTrimCurve(c2)
    if (curveId < 0) throw Error('No s’ha pogut conservar el retall paramètric.')
    let trim
    if (!edge) {
      trim = t(ts.addSingularTrim(vertex(t(src.startVertex)), loop, src.isoStatus, curveId))
    } else {
      if (!edges.has(edge.edgeIndex)) {
        const c3 = t(edge.toNurbsCurve()),
          id = dest.addEdgeCurve(c3),
          start = vertex(t(edge.startVertex)),
          end = vertex(t(edge.endVertex))
        edges.set(edge.edgeIndex, t(es.add(start, end, id, Math.max(edge.tolerance, 0) || 0)))
      }
      trim = t(ts.add(edges.get(edge.edgeIndex), src.isReversed(), loop, curveId))
    }
    if (!trim) throw Error('No s’ha pogut recuperar una vora de retall.')
    trim.trimType = src.trimType
    trim.isoStatus = src.isoStatus
  }
}
function untrim(m, id, old, attr, cmd, p, t) {
  const rk = m.subdKernel,
    src = toNewKernel(m, old, t),
    fs = t(src.faces)
  if (fs.count !== 1)
    throw Error('Extreu la cara de la polisuperfície abans de canviar els seus contorns.')
  const face = t(fs.get(0)),
    loops = t(face.loops),
    list = []
  for (let i = 0; i < loops.count; i++) {
    const l = t(loops.get(i)),
      c = t(l.to3dCurve())
    if (!c) continue
    list.push({ loop: l, curve: c, outer: l.loopType.value === rk.BrepLoopType.Outer.value })
  }
  const holes = cmd.includes('Holes'), border = cmd.startsWith('UntrimBorder')
  const eligible = list.filter(item => (!holes || !item.outer) && (!border || item.outer))
  if (!eligible.length) throw Error('La superfície no conté aquest tipus de retall.')
  const remove = new Set()
  if (cmd.startsWith('UntrimAll') || border) for (const item of eligible) remove.add(item)
  else {
    let best,
      distance = Infinity
    for (const item of eligible) {
      const local = toEditorKernel(m, item.curve, t),
        d = closestCurveLocation(local, p)[2]
      if (d < distance) {
        best = item
        distance = d
      }
    }
    remove.add(best)
  }
  const surface = t(face.duplicateSurface()),
    left = list.filter((x) => !remove.has(x)),
    outer = left.find((x) => x.outer),
    res = t(new rk.Brep()),
    destFaces = t(res.faces),
    dest = outer ? t(destFaces.add(res.addSurface(surface))) : t(destFaces.add(surface))
  if (!dest) throw Error('No s’ha pogut reconstruir la superfície subjacent.')
  dest.orientationIsReversed = face.orientationIsReversed
  for (const x of left) copyLoop(rk, res, dest, x.loop, t)
  res.setTolerancesBoxesAndFlags(true, true, true, true, true, true, true, true)
  res.compact()
  const checked = toEditorKernel(m, res, t),
    out = [replace(m, id, checked, attr)]
  if (cmd.endsWith('Keep'))
    for (const x of remove) out.push(m.checkId(m.objects.addCurve(toEditorKernel(m, x.curve, t), attr)))
  return out
}
function singleSurface(b, t) {
  const faces = t(b.faces())
  if (faces.count !== 1 || !b.isSurface)
    throw Error('Selecciona una superfície d’una sola cara amb els dominis complets.')
  return t(t(faces.get(0)).toNurbsSurface())
}

function isoParameter(s, varying, target) {
  const fixed = 1-varying
  const domain = s.domain(fixed)
  let k = target
  if (Array.isArray(k)) {
    const near = nearestSurface(s,k)
    k = fixed ? near.v : near.u
  }
  if (!Number.isFinite(k) || k < domain[0] || k > domain[1])
    throw Error('El paràmetre queda fora del domini de la superfície.')
  return { k, domain }
}

function extractIso(s, direction, k, t) {
  const curve = t(s.isoCurve(direction,k))
  if (!curve?.isValid) throw Error('La isocorba és singular.')
  return curve
}

export function validIsoHistoryArgs(args) {
  return Array.isArray(args) && args.length === 2 && [0,1].includes(args[0]) &&
    Number.isFinite(args[1]) && args[1]>=0 && args[1]<=1
}

export function isoPosition(m, parent, direction, point) {
  return m.withObject(parent,(g,_attr,t)=>{
    const s = singleSurface(brep(m,g,t),t)
    const {k,domain} = isoParameter(s,direction,point)
    return (k-domain[0])/(domain[1]-domain[0])
  })
}

export function replaceExtractedIso(m, record) {
  const [parent] = record.inputs, [direction,fraction] = record.args
  return m.withObject(parent,(g,_attr,t)=>{
    const s = singleSurface(brep(m,g,t),t)
    const [min,max] = s.domain(1-direction)
    const curve = extractIso(s,direction,min+fraction*(max-min),t)
    return m.withObject(record.output,(_g,attr)=>replace(m,record.output,curve,attr))
  })
}

export function executeSurfaceEdit(m, cmd, ids, args, options = {}, axes) {
  if (cmd === 'MoveExtractedIsocurve') {
    if (ids.length !== 1) throw Error('Selecciona una sola isocorba extreta amb historial.')
    m.editable(ids,{ignoreHistoryLock:true})
    return [relocateExtractedIso(m,ids[0],args[0])]
  }
  m.editable(ids)
  const out = []
  for (const id of ids)
    m.withObject(id, (g, attr, t) => {
      const b = brep(m, g, t)
      if (cmd.startsWith('Untrim')) {
        out.push(...untrim(m, id, b, attr, cmd, args[0], t))
        return
      }
      if (cmd === 'ShrinkTrimmedSrf') {
        const newer = toNewKernel(m, b, t),
          fs = t(newer.faces)
        if (!fs.shrinkFaces()) throw Error('La superfície ja és ajustada o no es pot reduir.')
        out.push(replace(m, id, toEditorKernel(m, newer, t), attr))
        return
      }
      const s = singleSurface(b,t)
      const add = shape => m.checkId(m.objects.add(shape,attr))
      if (cmd === 'ConvertToSingleSpans') {
        const breaks = [0, 1].map((i) =>
          options.direction && options.direction !== 'both' && options.direction !== ['u', 'v'][i]
            ? s.domain(i)
            : s.getSpanVector(i),
        )
        if ((breaks[0].length - 1) * (breaks[1].length - 1) > 10000)
          throw Error('La divisió supera els 10.000 trams.')
        for (let i = 1; i < breaks[0].length; i++) {
          const u = slice(m.r, s, 0, breaks[0][i - 1], breaks[0][i], t)
          for (let j = 1; j < breaks[1].length; j++)
            out.push(add(slice(m.r, u, 1, breaks[1][j - 1], breaks[1][j], t)))
        }
        if (options.deleteinput === 'yes') m.objects.delete(id)
        return
      }
      const label = String(args[0]).toLowerCase()
      if (!['u', 'v'].includes(label)) throw Error('La direcció ha de ser U o V.')
      const varying = label === 'u' ? 0 : 1, fixed = 1-varying
      const {k,domain:d} = isoParameter(s,varying,args[1])
      if (cmd === 'ExtractIsoCurve') {
        const output = add(extractIso(s,varying,k,t))
        if (m.recordHistory) recordSurfaces(m,cmd,[id],[varying,(k-d[0])/(d[1]-d[0])],axes,[output])
        out.push(output)
        return
      }
      if (k === d[0] || k === d[1]) throw Error('Tria un punt interior al domini.')
      const left = slice(m.r, s, fixed, d[0], k, t),
        right = slice(m.r, s, fixed, k, d[1], t)
      out.push(add(left), add(right))
      m.remove([id])
    })
  return out
}
