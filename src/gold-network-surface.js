import { V } from './math.js'
import { owned } from './model.js'
import { withCurve } from './graph-curves.js'

// Four longitudinal guides with two periodic elliptic end sections. Elevating each
// rational quarter-conic to a cubic also gives independent tangent handles when the
// intermediate rail positions cease to describe an exact ellipse.
export function ringNetworkSurface([longitudinal, transverse, continuity], p) {
  if (longitudinal.length !== 4 || transverse.length !== 2 || ![0,1,2].includes(continuity))
    throw Error('Aquesta xarxa requereix quatre guies longitudinals i dos contorns el·líptics tancats.')
  return owned((keep) => {
    const r = p.kernel || p.model.r, tol = p.model?.settings.modelAbsoluteTolerance || 0.001
    const nurbs = (g) => withCurve(g, p, c => keep(c.toNurbsCurve()))
    const rails = longitudinal.map(nurbs), sections = transverse.map(nurbs)
    if (rails.some(c => c.isClosed) || sections.some(c => !c.isClosed))
      throw Error('La xarxa necessita quatre guies obertes i dos contorns tancats.')
    for (const c of [...rails, ...sections]) c.domain = [0, 1]
    const controls = rails.map(c => keep(c.points())), vectors = rails.map(c => keep(c.knots()).toList())
    const knots = vectors[0], n = controls[0].count
    if (!rails.every((c,i) => c.degree === rails[0].degree && controls[i].count === n &&
      vectors[i].every((v,j) => Math.abs(v - knots[j]) < 1e-10)))
      throw Error('Les guies de la xarxa requereixen nusos longitudinals compatibles.')
    // Match actual end stations independently of the order and direction of the selected rails.
    const ordered = [], used = new Set()
    for (let j = 0; j < 4; j++) {
      const start = sections[0].pointAt(j/4), finish = sections[1].pointAt(j/4)
      const i = rails.findIndex((c,k) => !used.has(k) &&
        ((V.dist(start,c.pointAtStart) <= tol && V.dist(finish,c.pointAtEnd) <= tol) ||
         (V.dist(start,c.pointAtEnd) <= tol && V.dist(finish,c.pointAtStart) <= tol)))
      if (i < 0) throw Error('Les guies no coincideixen amb els quadrants dels dos contorns.')
      if (V.dist(start,rails[i].pointAtEnd) < V.dist(start,rails[i].pointAtStart)) {
        rails[i].reverse()
        if (keep(rails[i].knots()).toList().some((v,j) => Math.abs(v-knots[j]) > 1e-10))
          throw Error('La inversió de la guia requereix compatibilitzar-ne els nusos.')
      }
      ordered.push(controls[i]); used.add(i)
    }
    const s = keep(r.NurbsSurface.create(3,true,rails[0].degree+1,4,n,13))
    const cp = keep(s.points()), ku = keep(s.knotsU()), kv = keep(s.knotsV())
    knots.forEach((k,j) => ku.set(j,k))
    for (let j=0;j<kv.count;j++) kv.set(j,Math.floor(j/3)/4)
    const w2 = Math.SQRT1_2, weight = (1+2*w2)/3, handle = w2/(1+2*w2)
    for (let i=0;i<n;i++) {
      const ref = ordered.map(values => values.get(i)), uWeight = ref[0][3]
      if (!(uWeight > 0) || ref.some(a => Math.abs(a[3]-uWeight)>1e-10*uWeight))
        throw Error('Els pesos de les guies de la xarxa no són compatibles.')
      const p = ref.map(a => a.slice(0,3).map(v=>v/uWeight))
      const put = (j,v,w) => { const h=uWeight*w; cp.set(i,j,[...v.map(x=>x*h),h]) }
      for (let j=0;j<4;j++) {
        const a=p[j], b=p[(j+1)%4], c=p[(j+2)%4], d=p[(j+3)%4]
        put(3*j,a,1)
        put(3*j+1,V.add(a,V.mul(V.sub(b,d),handle)),weight)
        put(3*j+2,V.sub(b,V.mul(V.sub(c,a),handle)),weight)
      }
      put(12,p[0],1)
    }
    if (!s.isValid || !s.isClosed(1)) throw Error('La xarxa periòdica no ha produït una superfície vàlida.')
    for (const [i,section] of sections.entries()) for (let j=0;j<=64;j++) {
      const v=j/64
      if (V.dist(s.pointAt(i,v),section.pointAt(v))>tol)
        throw Error('La superfície no reprodueix el contorn transversal dins la tolerància.')
    }
    return [{ kind:'shape', op:'Native', typeName:'Rhino.Geometry.NurbsSurface', args:[s.encode()] }]
  })
}
