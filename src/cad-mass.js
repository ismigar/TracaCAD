import { ShapeUtils, Vector2 } from 'three'
import { V, numberText } from './math.js'
import { owned } from './model.js'
import { toNewKernel } from './cad-kernel-bridge.js'
import { bestPlane } from './cad-conics.js'
const specs = {
  Volume: 'Volum',
  VolumeCentroid: 'Centroide de volum',
  VolumeMoments: 'Moments de volum',
  AreaCentroid: 'Centroide d’àrea',
  AreaMoments: 'Moments d’àrea',
  Radius: 'Radi',
  Diameter: 'Diàmetre',
}
export const massCommands = Object.fromEntries(
  Object.entries(specs).map(([k, n]) => [k, [n, 'Anàlisi', [], 1]]),
)
const of = (p) => [p.X, p.Y, p.Z],
  zero = () => Array(10).fill(0),
  add = (a, b, s = 1) => {
    for (let i = 0; i < 10; i++) a[i] += s * b[i]
    return a
  },
  mid = (a, b) => a.map((x, i) => (x + b[i]) / 2)
function addSample(m, p, w, volume = false) {
  const [x, y, z] = p
  if (volume) w /= 3
  const one = volume ? 0.75 : 1,
    two = volume ? 0.6 : 1,
    vals = [
      1,
      x * one,
      y * one,
      z * one,
      x * x * two,
      y * y * two,
      z * z * two,
      x * y * two,
      x * z * two,
      y * z * two,
    ]
  return add(m, vals, w)
}
const gauss = [
  [-0.8611363115940526, 0.34785484513745385],
  [-0.3399810435848563, 0.6521451548625461],
  [0.3399810435848563, 0.6521451548625461],
  [0.8611363115940526, 0.34785484513745385],
]
function evalQuad(surface, u, v, o, volume, flip, w, m) {
  const q = surface.evaluate(u, v, 1)
  if (!q[0]) throw Error('No s’ha pogut avaluar la superfície.')
  const p = V.sub(of(q[1]), o),
    n = V.cross(of(q[2][0]), of(q[2][1]))
  addSample(m, p, w * (volume ? (flip ? -1 : 1) * V.dot(p, n) : Math.hypot(...n)), volume)
}
function rectangle(f, u0, u1, v0, v1, o, vol, flip) {
  const r = zero(),
    du = (u1 - u0) / 2,
    dv = (v1 - v0) / 2
  for (const [x, wx] of gauss)
    for (const [y, wy] of gauss)
      evalQuad(f, u0 + du * (1 + x), v0 + dv * (1 + y), o, vol, flip, wx * wy * du * dv, r)
  return r
}
const barycentric = [
  [1 / 3, 1 / 3, 0.225],
  [0.05971587178977, 0.470142064105115, 0.132394152788506],
  [0.470142064105115, 0.05971587178977, 0.132394152788506],
  [0.470142064105115, 0.470142064105115, 0.132394152788506],
  [0.797426985353087, 0.101286507323456, 0.125939180544827],
  [0.101286507323456, 0.797426985353087, 0.125939180544827],
  [0.101286507323456, 0.101286507323456, 0.125939180544827],
]
function triArea2(a, b, c) {
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
}
function uvLoop(c) {
  const { T0: a, T1: b } = c.domain,
    pts = [],
    at = (t) => {
      const p = c.pointAt(t)
      return [p.X, p.Y]
    },
    scale = V.dist(of(c.pointAt(a)), of(c.pointAt((a + b) / 2))) || 1
  function piece(l, h, A, B, depth) {
    const m = (l + h) / 2,
      C = at(m)
    if (
      depth < 12 &&
      Math.hypot(C[0] - (A[0] + B[0]) / 2, C[1] - (A[1] + B[1]) / 2) > Math.max(1e-8, scale * 1e-5)
    ) {
      piece(l, m, A, C, depth + 1)
      piece(m, h, C, B, depth + 1)
    } else pts.push(A)
  }
  const knots = c.spanVector() || []
  const spans = [a,...knots.filter(t=>Number.isFinite(t) && t>a && t<b),b]
  // Sample each knot span and trim separately to retain sharp corners.
  for (let i=1;i<spans.length;i++) {
    const l=spans[i-1],h=spans[i]
    if (l===h)continue
    const m=(l+h)/2
    piece(l,m,at(l),at(m),0)
    piece(m,h,at(m),at(h),0)
  }
  return pts
}
function integrateFace(m, f, o, volume, t) {
  const out = zero(),
    flip = f.orientationIsReversed,
    du = f.domain(0),
    dv = f.domain(1)
  if (f.isSurface) {
    function visit(u0, u1, v0, v1, coarse, depth) {
      const um = (u0 + u1) / 2,
        vm = (v0 + v1) / 2,
        pieces = [
          [u0, um, v0, vm],
          [um, u1, v0, vm],
          [u0, um, vm, v1],
          [um, u1, vm, v1],
        ],
        terms = pieces.map((p) => rectangle(f, ...p, o, volume, flip)),
        fine = terms.reduce((a, b) => add(a, b), zero()),
        valid = fine.every(
          (v, i) => Math.abs(v - coarse[i]) < 1e-8 * Math.max(1, Math.abs(v), Math.abs(coarse[i])),
        )
      if (valid || depth >= 5) add(out, fine)
      else pieces.forEach((p, i) => visit(...p, terms[i], depth + 1))
    }
    visit(du.T0, du.T1, dv.T0, dv.T1, rectangle(f, du.T0, du.T1, dv.T0, dv.T1, o, volume, flip), 0)
    return out
  }
  const loops = t(f.loops)
  let outer
  const holes = []
  for (let i = 0; i < loops.count; i++) {
    const l = t(loops.get(i)), trims=t(l.trims), p=[]
    for(let j=0;j<trims.count;j++) for(const pt of uvLoop(t(trims.get(j)))) p.push(pt)
    if (l.loopType.value === m.subdKernel.BrepLoopType.Outer.value) outer = p
    else if (l.loopType.value === m.subdKernel.BrepLoopType.Inner.value) holes.push(p)
  }
  if (!outer) throw Error('No s’ha pogut recuperar el contorn paramètric d’una cara.')
  const toVectors = (l) => l.map((p) => new Vector2(...p)),
    all = [...outer, ...holes.flat()]
  const indices = ShapeUtils.triangulateShape(toVectors(outer), holes.map(toVectors))
  if (!indices.length) throw Error('No s’ha pogut triangular el domini de retall.')
  function sampleTriangle(a,b,c) {
    const area = triArea2(a,b,c), values=zero()
    for (const [x, y, w] of barycentric)
      evalQuad(
        f,
        a[0] + (b[0] - a[0]) * x + (c[0] - a[0]) * y,
        a[1] + (b[1] - a[1]) * x + (c[1] - a[1]) * y,
        o,
        volume,
        flip,
        area * w,
        values,
      )
    return values
  }
  function refine(a,b,c,coarse,depth) {
    const ab=mid(a,b),ac=mid(a,c),bc=mid(b,c)
    const pieces=[[a,ab,ac],[ab,b,bc],[ac,bc,c],[ab,bc,ac]]
    const rows=pieces.map(pts=>sampleTriangle(...pts)), fine=rows.reduce((s,row)=>add(s,row),zero())
    if(depth>=5 || fine.every((v,i)=>Math.abs(v-coarse[i])<1e-6*Math.max(1,Math.abs(v),Math.abs(coarse[i]))))
      add(out,fine)
    else pieces.forEach((pts,i)=>refine(...pts,rows[i],depth+1))
  }
  const flat=f.isPlanar(1e-10) && f.degree(0)===1 && f.degree(1)===1
  for (const tri of indices) {
    const pts=tri.map(i=>all[i]),coarse=sampleTriangle(...pts)
    if(flat)add(out,coarse)
    else refine(...pts,coarse,0)
  }
  return out
}
function integrateMesh(g, o, vol, t) {
  if (vol && !g.isClosed) throw Error('La malla ha de quedar tancada per mesurar el volum.')
  const vs = t(g.vertices()),
    fs = t(g.faces()),
    out = zero()
  for (let i = 0; i < fs.count; i++) {
    const row = fs.get(i)
    for (const tri of row[2] === row[3]
      ? [[0, 1, 2]]
      : [
          [0, 1, 2],
          [0, 2, 3],
        ]) {
      const [a, b, c] = tri.map((j) => V.sub(vs.get(row[j]), o)),
        n = V.cross(V.sub(b, a), V.sub(c, a)),
        flux = vol ? V.dot(a, n) : Math.hypot(...n)
      for (const [x, y] of [
        [1 / 6, 1 / 6],
        [2 / 3, 1 / 6],
        [1 / 6, 2 / 3],
      ])
        addSample(out, V.add(a, V.add(V.mul(V.sub(b, a), x), V.mul(V.sub(c, a), y))), flux / 6, vol)
    }
  }
  return out
}
function integrateCurve(g, o) {
  if (!g.isClosed || !g.isPlanar(1e-7)) throw Error('Cal una corba plana tancada per mesurar-ne l’àrea.')
  const [a, b] = g.domain,
    pts = Array.from({ length: 17 }, (_, i) => g.pointAt(a + ((b - a) * i) / 16)),
    { n, o: center } = bestPlane(pts),
    out = zero(),
    base = V.sub(center, o)
  const integrate = (a, b) => {
    const m = zero(),
      sz = (b - a) / 2
    for (const [x, w] of gauss) {
      const u = a + sz * (1 + x),
        q = g.derivativeAt(u, 1),
        d = V.sub(q[0], center),
        j = V.dot(V.cross(d, q[1]), n)
      for (const [s, v] of gauss) {
        const h = (1 + s) / 2
        addSample(m, V.add(base, V.mul(d, h)), ((w * sz * v) / 2) * h * j)
      }
    }
    return m
  }
  const visit = (a, b, z, depth) => {
    const mid = (a + b) / 2,
      l = integrate(a, mid),
      r = integrate(mid, b),
      fine = l.map((x, i) => x + r[i])
    if (depth >= 12 || fine.every((v, i) => Math.abs(v - z[i]) < 1e-9 * Math.max(1, Math.abs(v))))
      add(out, fine)
    else {
      visit(a, mid, l, depth + 1)
      visit(mid, b, r, depth + 1)
    }
  }
  const count = Math.max(4, g.spanCount)
  for (let i = 0; i < count; i++) {
    const l = a + ((b - a) * i) / count,
      h = a + ((b - a) * (i + 1)) / count
    visit(l, h, integrate(l, h), 0)
  }
  return out
}
export function massProperties(m, ids, volume) {
  m.editable(ids)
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
  const o = mid(min, max),
    total = zero()
  for (const id of ids)
    m.withObject(id, (g, a, t) => {
      const r = m.r
      let values
      if (g instanceof r.Mesh) values = integrateMesh(g, o, volume, t)
      else if (!volume && g instanceof r.Curve) values = integrateCurve(g, o)
      else {
        let b =
          g instanceof r.Brep
            ? g
            : g instanceof r.Extrusion
              ? t(g.toBrep(true))
              : g instanceof r.Surface
                ? t(r.Brep.createFromSurface(g))
                : null
        if (!b) throw Error('Cal una malla, una superfície o una corba tancada per a aquesta mesura.')
        if (volume && !b.isSolid) throw Error('El volum requereix una polisuperfície tancada.')
        const newer = toNewKernel(m, b, t),
          f = t(newer.faces)
        values = zero()
        for (let j = 0; j < f.count; j++) add(values, integrateFace(m, t(f.get(j)), o, volume, t))
      }
      if (Math.abs(values[0]) < 1e-12) throw Error('La mesura és nul·la.')
      add(total, values, Math.sign(values[0]))
    })
  const mass = total[0],
    local = total.slice(1, 4).map((n) => n / mass),
    centroid = V.add(o, local),
    diag = total.slice(4, 7).map((v, i) => v - mass * local[i] ** 2),
    off = [
      [0, 1],
      [0, 2],
      [1, 2],
    ].map(([i, j], k) => total[7 + k] - mass * local[i] * local[j]),
    inertia = [diag[1] + diag[2], diag[0] + diag[2], diag[0] + diag[1]]
  return { mass, centroid, inertia, products: off }
}
export function executeMass(m, cmd, ids) {
  if (cmd === 'Radius' || cmd === 'Diameter') {
    m.editable(ids)
    const radii = ids.map((id) =>
      m.withObject(id, (g, _, t) => {
        let rad
        if (g instanceof m.r.Curve) {
          const arc = t(g.tryGetArc?.())
          if (arc) rad = arc.radius
        } else {
          const b =
            g instanceof m.r.Brep
              ? g
              : g instanceof m.r.Extrusion
                ? t(g.toBrep(true))
                : g instanceof m.r.Surface
                  ? t(m.r.Brep.createFromSurface(g))
                  : null
          if (b) {
            const faces = t(toNewKernel(m, b, t).faces)
            for (let i = 0; i < faces.count && !rad; i++) {
              const s = t(faces.get(i))
              for (const k of ['tryGetSphere', 'tryGetCylinder']) {
                const value = s[k]()
                if (value?.[0]) {
                  rad = value[1].Radius
                  break
                }
              }
            }
          }
        }
        if (!(rad > 0)) throw Error('Selecciona un arc, cercle, cilindre o esfera.')
        return rad * (cmd === 'Radius' ? 1 : 2)
      }),
    )
    return { ids: [], message: specs[cmd] + ' · ' + radii.map(numberText).join(', ') + ' ' + m.units }
  }
  const volume = cmd.startsWith('Volume'),
    p = massProperties(m, ids, volume),
    msg = volume ? 'Volum' : 'Àrea',
    suffix = m.units + (volume ? '³' : '²'),
    coordinates = p.centroid.map(numberText).join(', ')
  if (cmd.endsWith('Centroid'))
    return {
      ids: [m.make('Point', [p.centroid])],
      message: 'Centroide · ' + coordinates + ' ' + m.units,
    }
  if (cmd.endsWith('Moments'))
    return {
      ids: [],
      message:
        msg +
        ' · ' +
        numberText(p.mass) +
        ' ' +
        suffix +
        ' · Centroide ' +
        coordinates +
        ' · Moments centrals Ix, Iy, Iz ' +
        p.inertia.map(numberText).join(', ') +
        ' · Productes xy, xz, yz ' +
        p.products.map(numberText).join(', ') +
        ' ' +
        m.units +
        (volume ? '⁵' : '⁴'),
    }
  return { ids: [], message: msg + ' · ' + numberText(p.mass) + ' ' + suffix }
}
