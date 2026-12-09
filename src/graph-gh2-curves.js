import { V } from './math.js'
import { withCurve, registerCurveComponents, curveLengthMap } from './graph-curves.js'
import { count } from './graph-gh2-list.js'
const pt = (p) => ({ kind: 'point', p }),
  vec = (v) => ({ kind: 'vector', v }),
  locus = (t) => ({ kind: 'gh2Locus', mode: 0, value: t })
let nativeDivide
registerCurveComponents((id, _name, _category, _inputs, _outputs, _defaults, compute) => {
  if (id === 'divideCurve') nativeDivide = compute
})
const valid = (v, name) => {
  if (!Number.isFinite(v)) throw Error('Valor de corba no vàlid: ' + name)
  return v
}
const unit = (v) => {
  const m = Math.hypot(...v)
  if (!(m > 0)) throw Error('Tram de longitud zero.')
  return V.mul(v, 1 / m)
}
function simple(g) {
  if (g?.op === 'Circle') {
    const [c, r] = g.args,
      pl = g.plane,
      l = 2 * Math.PI * r
    if (!(r > 0)) throw Error('Radi de cercle invàlid.')
    return {
      closed: true,
      length: l,
      end: 2 * Math.PI,
      at: (t) => [
        pt(c.map((v, i) => v + r * (pl.x[i] * Math.cos(t) + pl.y[i] * Math.sin(t)))),
        vec(pl.x.map((x, i) => -x * Math.sin(t) + pl.y[i] * Math.cos(t))),
      ],
      lengthToParameter: (v) => v / r,
    }
  }
  if (g?.op === 'Line' || g?.op === 'Polyline') {
    const points = g.op === 'Line' ? g.args : g.args[0],
      segs = points.slice(1).map((p, i) => V.dist(p, points[i]))
    const lengths = [0]
    for (const s of segs) lengths.push(lengths.at(-1) + s)
    const total = lengths.at(-1)
    if (!(total > 0)) throw Error('Corba de longitud zero.')
    const end = points.length - 1
    return {
      closed: V.dist(points[0], points.at(-1)) < 1e-12,
      length: total,
      end,
      at: (t) => {
        const i = Math.min(end - 1, Math.max(0, Math.floor(t))),
          d = V.sub(points[i + 1], points[i])
        return [pt(V.add(points[i], V.mul(d, t - i))), vec(unit(d))]
      },
      lengthToParameter: (v) => {
        let i = lengths.findIndex((k) => k >= v) - 1
        i = Math.max(0, Math.min(end - 1, i))
        return i + (v - lengths[i]) / segs[i]
      },
    }
  }
  return null
}
function evaluate([g, l, normalised], p, byLength) {
  const c = simple(g)
  if (c) {
    const v = l?.kind === 'gh2Locus' ? l.value : l,
      mode = l?.kind === 'gh2Locus' ? l.mode : byLength ? (normalised ? 2 : 1) : 0
    if (![0, 1, 2].includes(mode)) throw Error('Lloc de corba GH2 no admès.')
    const t = mode === 0 ? v : c.lengthToParameter(mode === 2 ? v * c.length : v)
    if (!Number.isFinite(t) || t < 0 || t > c.end)
      throw Error('El lloc queda fora del domini de la corba.')
    return byLength ? [...c.at(t), locus(t)] : c.at(t)
  }
  return withCurve(g, p, (c) => {
    const value=valid(l?.value??l,'paràmetre')
    const mode=l?.kind==='gh2Locus'?l.mode:byLength?(normalised?2:1):0
    let t=value
    if(mode===1||mode===2){
      const m=curveLengthMap(c),distance=mode===2?m.total*value:value
      if(distance<0||distance>m.total+1e-9)throw Error('La longitud és fora de la corba.')
      t=m.parameter(distance)
    }else if(mode!==0)throw Error('Tipus de lloc GH2 desconegut.')
    if(t<c.domain[0]||t>c.domain[1])throw Error('Paràmetre fora de la corba.')
    const result=[pt(c.pointAt(t)),vec(c.tangentAt(t))]
    return byLength?[...result,locus(t)]:result
  })
}
function division([g, n, k, start, end], p) {
  if (n?.op === 'Circle') n = Math.round(2*Math.PI*n.args[1])
  if (count(n, 20000) < 1) throw Error('Cal almenys una divisió.')
  const c = simple(g)
  if ((start !== undefined && start !== 1) || (end !== undefined && end !== 1))
    throw Error('Opció d’extrem GH2 sense equivalència verificada.')
  if (c && !(k && g.op === 'Polyline')) {
    const rows = Array.from({ length: n + (c.closed ? 0 : 1) }, (_, i) => {
      const t = c.lengthToParameter((c.length * i) / n)
      return [...c.at(t), locus(t)]
    })
    return [0, 1, 2].map((i) => rows.map((x) => x[i]))
  }
  const [points, tangents, ts] = nativeDivide([g, n, Boolean(k)], p)
  return [points, tangents, ts.map(locus)]
}
export const curveOperators = {
  gh2DivideByCount_Obsolete: division,
  gh2DivideByCount: division,
  gh2EvaluateCurve: (a, p) => evaluate(a, p, false),
  gh2EvaluateLength: (a, p) => evaluate(a, p, true),
}
