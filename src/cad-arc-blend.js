import { V } from './math.js'
import { owned } from './model.js'
import { closestCurveLocation } from './graph-curves.js'
import { group, H, put, replace } from './cad-geometry19.js'
import { biarcSolutions, optimizeBiarc } from './cad-biarc.js'

const control = { type: 'confirm', optional: true, label: 'Tria un extrem o la unió i mou el punter. Clica per fixar. Relació numèrica, 0 per equilibrar els radis o Retorn per crear. Opcions: AlternateSolution, RadiusDifference, Trim, Join.' }
export const arcBlendCommands = {
  ArcBlend: group('Corbes')('Uneix dues corbes amb dos arcs circulars tangents', [H('Primera corba, prop de l’extrem que vols unir'), H('Segona corba, prop de l’extrem que vols unir'), control]),
}
export function arcBlendOption(cmd, raw) {
  if (cmd !== 'ArcBlend') return null
  const [key, value] = raw.toLowerCase().split('=').map(s => s.replace(/^_/, ''))
  if (['join', 'trim', 'alternatesolution'].includes(key)) {
    if (['yes','true','sí','si'].includes(value)) return { key, value: true }
    if (['no','false'].includes(value)) return { key, value: false }
    throw Error('Indica Yes o No.')
  }
  if (key === 'ratio' || key === 'radiusdifference') {
    const n = Number(value)
    if (!value || !Number.isFinite(n) || (key === 'ratio' && n < 0)) throw Error('Valor numèric de la unió invàlid.')
    return { key: 'adjustment', value: key === 'ratio' ? { ratio: n } : { difference: n } }
  }
  return null
}

function endFrame(model, hit, i, moved) {
  return model.withObject(hit.id, (c, attr, keep) => {
    if (!(c instanceof model.r.Curve) || c.isClosed) throw Error('Selecciona una corba oberta amb un extrem definit.')
    const [lo, hi] = c.domain, start = c.pointAtStart, end = c.pointAtEnd
    const atEnd = V.dist(hit.p, end) < V.dist(hit.p, start)
    let t = atEnd ? hi : lo
    if (moved) {
      t = closestCurveLocation(c, moved)[1]
      if (Math.abs(t - lo) <= 1e-12 * (hi - lo)) t = lo
      if (Math.abs(t - hi) <= 1e-12 * (hi - lo)) t = hi
    }
    const interior = t > lo && t < hi, increasing = i === 0 ? atEnd : !atEnd
    if (t === (atEnd ? lo : hi)) throw Error('L’ajust deixaria la corba d’entrada sense longitud.')
    // For a parameter on a kink, ask the actual retained side for its one-sided tangent.
    const piece = interior ? keep(c.trim(atEnd ? lo : t, atEnd ? t : hi)) : c
    if (!piece?.isValid) throw Error('No es pot avaluar la tangent de la part que es conserva.')
    return { p: c.pointAt(t), t: V.mul(atEnd ? piece.tangentAtEnd : piece.tangentAtStart, increasing ? 1 : -1), atEnd, parameter: t, interior, id: hit.id, increasing }
  })
}
function frames(m, hits, o) {
  const ends = hits.map((h, i) => endFrame(m, h, i, o.locations?.[i]))
  if (ends[0].id === ends[1].id && ends[0].atEnd === ends[1].atEnd) throw Error('Tria els extrems oposats de la mateixa corba.')
  if (V.dist(ends[0].p, ends[1].p) <= 1e-12) throw Error('Els dos punts de connexió coincideixen.')
  return ends
}
function solution(m, ends, o) {
  const [a,b] = ends, adjustment = o.adjustment || { ratio: 1 }, alt = Boolean(o.alternatesolution)
  let s
  if (adjustment.point) s = optimizeBiarc(a,b,alt,v => V.dist(v.joint, adjustment.point))
  else if (adjustment.ratio === 0 || 'difference' in adjustment) {
    const target = adjustment.difference || 0
    s = optimizeBiarc(a,b,alt,v => Math.abs(v.difference - target))
    if ('difference' in adjustment && s && Math.abs(s.difference - target) > m.settings.modelAbsoluteTolerance)
      throw Error('La diferència de radis sol·licitada no es pot obtenir amb els extrems actuals.')
  } else s = biarcSolutions(a.p, a.t, b.p, b.t, adjustment.ratio)[alt ? 1 : 0]
  if (!s) throw Error(alt ? 'Aquests extrems no admeten una segona solució circular.' : 'Els extrems i les tangents no admeten dos arcs circulars regulars.')
  return s
}
function arc(m, k, s) {
  const a = k(m.r.Arc.createFromPoints(s.start, s.mid, s.end))
  if (!a?.isValid) throw Error('No s’ha pogut crear l’arc circular amb la precisió del document.')
  return a
}
function polycurve(m, k, segments) {
  const p = k(new m.r.PolyCurve())
  for (const c of segments) if (!p.appendSegment(c)) throw Error('Els extrems no permeten una policorba contínua.')
  p.removeNesting()
  if (!p.isValid) throw Error('La unió de les corbes no és vàlida.')
  return p
}
function sideCurve(m, e, trim, k, other = null) {
  return m.withObject(e.id, c => {
    let [lo, hi] = c.domain
    if (trim) for (const item of [e,other].filter(Boolean)) {
      if (item.atEnd) hi = item.parameter
      else lo = item.parameter
    }
    if (!(hi > lo)) throw Error('Les posicions dels extrems s’han creuat.')
    const piece = k(lo === c.domain[0] && hi === c.domain[1] ? c.duplicate() : c.trim(lo,hi))
    if (!piece?.isValid) throw Error('No s’ha pogut retallar la corba d’entrada.')
    return piece
  })
}
export function executeArcBlend(m, cmd, ids, hits, axes, o = {}) {
  return owned(k => {
    const ends = frames(m,hits,o), [a,b] = ends, s = solution(m,ends,o)
    const arcs = [s.left,s.right].map(seg => k(m.r.ArcCurve.createFromArc(arc(m,k,seg))))
    const unique = [...new Set(ends.map(e => e.id))], same = unique.length === 1
    if (o.join || o.trim) m.editable(unique)
    if (o.join) {
      if (!o.trim && ends.some(e => e.interior)) throw Error('Activa Trim=Yes per unir una connexió situada a l’interior d’una corba.')
      const side = ends.slice(0, same ? 1 : 2).map(e => {
        const c = sideCurve(m,e,o.trim,k,same ? b : null)
        if (!e.increasing && !c.reverse()) throw Error('No s’ha pogut orientar la corba.')
        return c
      })
      const total = polycurve(m,k,[side[0], ...arcs, ...side.slice(1)])
      m.withObject(a.id,(g,attr) => replace(m,a.id,total,attr))
      if (!same) m.objects.delete(b.id)
      return [a.id]
    }
    if (o.trim) {
      for (const e of ends.slice(0,same ? 1 : 2)) {
        if (!e.interior && !(same && b.interior)) continue
        const trimmed = sideCurve(m,e,true,k,same ? b : null)
        m.withObject(e.id,(g,attr) => replace(m,e.id,trimmed,attr))
      }
    }
    return [put(m,polycurve(m,k,arcs),k,'ArcBlend')]
  })
}

export function arcBlendAdjusting(c) { return c?.cmd === 'ArcBlend' && c.args.length === 2 }
export function previewArcBlend(m, c, h, options = c.advancedOptions) {
  if (!arcBlendAdjusting(c)) return
  try {
    const ends = frames(m,c.args,options), s = solution(m,ends,options)
    if (options === c.advancedOptions) c.arcBlendHandles = [ends[0].p,ends[1].p,s.joint]
    const lines = owned(k => [s.left,s.right].map(seg => {
      const a = arc(m,k,seg), [lo,hi] = a.angleDomain
      return Array.from({length:33},(_,i) => a.pointAt(lo + (hi-lo)*i/32))
    }))
    h.guide(lines)
  } catch (error) { h.guide([]); if (options === c.advancedOptions) { c.arcBlendHandles = null; h.notice(error.message) } }
  h.update()
}
function dragOptions(c, point) {
  return c.arcBlendHandle === 2 ? {...c.advancedOptions,adjustment:{point}} :
    {...c.advancedOptions,locations:{...c.advancedOptions.locations,[c.arcBlendHandle]:point}}
}
export function arcBlendMove(m,c,point,h) {
  if (c.arcBlendHandle != null) previewArcBlend(m,c,h,dragOptions(c,point))
}
export function arcBlendClick(m,c,point,id,h) {
  if (c.arcBlendHandle != null) {
    c.advancedOptions = dragOptions(c,point)
    c.arcBlendHandle = null
    previewArcBlend(m,c,h)
    return
  }
  const handles = c.arcBlendHandles
  if (handles) {
    const tolerance = Math.max(m.settings.modelAbsoluteTolerance * 2,V.dist(handles[0],handles[1]) * .012)
    const nearest = handles.map((p,i) => ({i,d:V.dist(point,p)})).sort((a,b) => a.d-b.d)[0]
    if (nearest.d <= tolerance) { c.arcBlendHandle = nearest.i; h.update(); return }
  }
  if (id && c.args.some(e => e.id === id)) {
    const candidates = c.args.map((e,i) => ({...e,i})).filter(e => e.id === id)
    const hit = candidates.length === 1 ? candidates[0] : candidates.sort((a,b) => V.dist(a.p,point)-V.dist(b.p,point))[0]
    c.advancedOptions.locations = {...c.advancedOptions.locations,[hit.i]:point}
  } else c.advancedOptions.adjustment = {point}
  previewArcBlend(m,c,h)
}
