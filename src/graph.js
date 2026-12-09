import { assertPortableInputTrees } from './portable-graph-extension.js'
import { typedSetInput } from './compiled-set.js'
import { registerGH1MeshAnalysis } from './graph-gh1-mesh-analysis.js'
import { registerGoldRuntime, newGoldRuntime } from './graph-gold-runtime.js'
import { registerGoldPaths } from './graph-gold-paths.js'
import { registerGoldCurveBuild } from './graph-gold-curve-build.js'
import { registerGoldGeometry, goldPortValue, prepareGoldValue, transform as goldTransform } from './graph-gold-geometry.js'
import { registerGoldSurfaces } from './graph-gold-surfaces.js'
import { registerGoldOperations } from './graph-gold-operations.js'
import { registerGoldMesh } from './graph-gold-mesh.js'
import { registerGoldDimPipe } from './graph-gold-dim-pipe.js'
import { registerGoldData } from './graph-gold-data.js'
import { gh2ValueText } from './gh2-values.js'
import { repeatCluster } from './gh2-loop.js'
import { debugMeshConsumer,debugMeshSession } from './gh2-debug-state.js'
import { compiledGraphComponent } from './release-compiled-gh.js'
import { registerGrasshopper2Components } from './graph-gh2.js'
import { V, planes } from './math.js'
import { arithmetic } from './graph-math.js'
import { expression as gh2Formula } from './gh2-values.js'
import { registerMeshSpray } from './graph-mesh-spray.js'
import { registerTracaJewelry } from './graph-traca-jewelry.js'
import { networkGeometry } from './gh2-network.js'
import { registerCurveComponents } from './graph-curves.js'
import { registerGraphCharts, graphPoint, chartFor } from './graph-charts.js'
import { registerDataComponents } from './graph-data.js'
import { registerSpatialComponents } from './graph-spatial.js'
import { registerIntersection } from './graph-intersection.js'
import { registerKangaroo, kangarooStateFor } from './graph-kangaroo.js'

const origin = [0, 0, 0]
const point = (p) => ({ kind: 'point', p })
const vector = (v) => ({ kind: 'vector', v })
const domain = (min, max) => ({ kind: 'domain', min, max })
const world = { kind: 'plane', origin, x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const shape = (op, args, plane = world) => ({ kind: 'shape', op, args, plane })
const listLimit = 20000
const finite = (x) => {
  if(x?.kind==='gh2Datum')x=x.value
  const n =
    typeof x === 'string' && (!x.trim() || !Number.isFinite(Number(x))) ? arithmetic(x) : Number(x)
  if (!Number.isFinite(n)) throw Error('Cal un nombre finit.')
  return n
}
const evenRound = (x) => {
  const a = Math.floor(x)
  return x - a === 0.5 ? (a % 2 === 0 ? a : a + 1) : Math.round(x)
}
const count = (x) => {
  const n = Math.round(finite(x))
  if (n < 0 || n > listLimit) throw Error('La longitud de la llista és fora del rang admès.')
  return n
}
const asVec = (x) => {
  const raw = Array.isArray(x) ? x : x?.p || x?.v || x?.origin
  if (!Array.isArray(raw) || raw.length !== 3) throw Error('Cal un punt o vector amb tres coordenades.')
  return raw.map(finite)
}
const asPlane = (x) => {
  if (x?.kind !== 'plane') return { ...world, origin: asVec(x) }
  const ux = unit(x.x || x.xAxis),
    uy = x.y || x.yAxis,
    normal = unit(V.cross(ux, uy))
  return { kind: 'plane', origin: asVec(x.origin), x: ux, y: V.cross(normal, ux), n: normal }
}
const asDomain = (x) => {
  if (typeof x === 'string') {
    const parts = x.trim().split(/\s+to\s+|\.\./i)
    if (parts.length === 2) return parts.map(finite)
  }
  if (x?.kind === 'domain') return [finite(x.min), finite(x.max)]
  if (Array.isArray(x) && x.length === 2) return x.map(finite)
  return [0, finite(x)]
}
const unit = (x) => {
  if (Math.hypot(...x) < 1e-12) throw Error('El vector té longitud zero.')
  return V.unit(x)
}
const positive = (n) => {
  n = finite(n)
  if (n <= 0) throw Error('La magnitud ha de ser positiva.')
  return n
}
const validGeom = (g) => {
  if (!['point', 'shape'].includes(g?.kind)) throw Error('Falta geometria.')
  return g
}
export const isGeometry = (g) => g?.kind === 'point' || g?.kind === 'shape'
export const components = Object.create(null)
function def(type, label, category, inputs, outputs, defaults, compute, extra = {}) {
  components[type] = { type, label, category, inputs, outputs, defaults, compute, ...extra }
}
const one = (value) => [value]
const pi = Math.PI
def('number', 'Nombre', 'Paràmetres', ['Valor'], ['N'], [], ([x], p) => one(finite(x ?? p.value ?? 0)), {
  optional: [0],
  editable: 'value',
})
def(
  'integer',
  'Enter',
  'Paràmetres',
  ['Valor'],
  ['I'],
  [],
  ([x], p) => one(Math.round(finite(x ?? p.value ?? 0))),
  { optional: [0], editable: 'value' },
)
def(
  'boolean',
  'Booleà',
  'Paràmetres',
  ['Valor'],
  ['B'],
  [],
  ([x], p) => one(booleanValue(x ?? p.value ?? false)),
  { optional: [0], editable: 'value' },
)
def('ghButton','Botó momentani','Paràmetres',[],['B'],[],(_,p)=>one(p.buttonDown === true))
def('slider', 'Control lliscant', 'Paràmetres', [], ['N'], [], (_, p) => one(finite(p.value ?? 5)), {
  editable: 'slider',
})
def(
  'panel',
  'Panell',
  'Paràmetres',
  ['Dades'],
  ['Text'],
  [],
  ([x], p) => one(x == null ? String(p.value ?? '') : valueText(x)),
  { optional: [0], editable: 'text' },
)
def('relay', 'Relé', 'Paràmetres', ['Dades'], ['Dades'], [], ([x]) => one(x))
def('pi', 'Pi', 'Matemàtiques', ['Factor'], ['π'], [1], ([x]) => one(pi * finite(x)))
function booleanValue(x) {
  if (typeof x === 'string') {
    const s = x.trim().toLowerCase()
    if (['false', '0', 'no', ''].includes(s)) return false
    if (['true', '1', 'sí'].includes(s)) return true
  }
  if (typeof x === 'boolean' || typeof x === 'number') return Boolean(x)
  throw Error('Cal un valor booleà.')
}
for (const [type, label, fn, defs] of [
  ['addition', 'Suma', (x, y) => x + y, [0, 0]],
  ['subtraction', 'Resta', (x, y) => x - y, [0, 0]],
  ['multiply', 'Multiplicació', (x, y) => x * y, [1, 1]],
  ['division', 'Divisió', (x, y) => x / y, [1, 1]],
  ['modulo', 'Mòdul', (x, y) => x % y, [1, 1]],
  ['power', 'Potència', Math.pow, [2, 2]],
  ['minimum', 'Mínim', Math.min, [0, 1]],
  ['maximum', 'Màxim', Math.max, [0, 1]],
  ['greater', 'Major que', (x, y) => x > y, [0, 1]],
  ['less', 'Menor que', (x, y) => x < y, [0, 1]],
  ['equals', 'Igualtat', (x, y) => x === y, [0, 0]],
])
  def(type, label, 'Matemàtiques', ['A', 'B'], ['Resultat'], defs, ([a, b]) => {
    const v = fn(finite(a), finite(b))
    return one(typeof v === 'boolean' ? v : finite(v))
  })
for (const [type, label, fn] of [
  ['abs', 'Valor absolut', Math.abs],
  ['negative', 'Negatiu', (x) => -x],
  ['sqrt', 'Arrel quadrada', Math.sqrt],
  ['sine', 'Sinus', Math.sin],
  ['cosine', 'Cosinus', Math.cos],
  ['tangent', 'Tangent', Math.tan],
  ['radians', 'Graus a radians', (x) => (x * pi) / 180],
  ['degrees', 'Radians a graus', (x) => (x * 180) / pi],
  ['floor', 'Arrodoneix avall', Math.floor],
  ['ceil', 'Arrodoneix amunt', Math.ceil],
])
  def(type,label,'Matemàtiques',['X'],['Resultat'],[0],([x],p)=>{
    if(type==='negative' && p.componentGuid && x?.kind==='vector')return one(vector(V.mul(x.v,-1)))
    return one(finite(fn(finite(x))))
  })
def('round', 'Arrodoneix', 'Matemàtiques', ['X'], ['Proper', 'Avall', 'Amunt'], [0], ([x]) => {
  x = finite(x)
  const lower = Math.floor(x)
  return [x - lower === 0.5 ? (lower % 2 === 0 ? lower : lower + 1) : Math.round(x), lower, Math.ceil(x)]
})
def('domain', 'Domini', 'Matemàtiques', ['Inici', 'Final'], ['Domini'], [0, 1], ([a, b]) =>
  one(domain(finite(a), finite(b))),
)
def(
  'deconstructDomain',
  'Descompon domini',
  'Matemàtiques',
  ['Domini'],
  ['Inici', 'Final'],
  [domain(0, 1)],
  ([x]) => asDomain(x),
)
def(
  'series',
  'Sèrie',
  'Llistes',
  ['Inici', 'Pas', 'Quants'],
  ['Sèrie'],
  [0, 1, 10],
  ([a, s, n]) => one(Array.from({ length: count(n) }, (_, i) => finite(a) + i * finite(s))),
  { listOutputs: [0] },
)
def(
  'range',
  'Rang',
  'Llistes',
  ['Domini', 'Passos'],
  ['Rang'],
  [domain(0, 1), 10],
  ([d, n]) => {
    const [a, b] = asDomain(d),
      k = count(n)
    if (k === 0) throw Error('Cal almenys un pas.')
    return one(Array.from({ length: k + 1 }, (_, i) => a + ((b - a) * i) / k))
  },
  { listOutputs: [0] },
)
def(
  'listLength',
  'Longitud de llista',
  'Llistes',
  ['Llista'],
  ['Longitud'],
  [],
  ([l]) => one(l.length),
  { listInputs: [0] },
)
def(
  'listItem',
  'Element de llista',
  'Llistes',
  ['Llista', 'Índex', 'Cíclic'],
  ['Element'],
  [undefined, 0, true],
  ([l, i, w], p) => {
    if (!l.length && p.componentGuid) return []
    if (!l.length) throw Error('La llista és buida.')
    const first = Math.round(finite(i)) - (p.baseOutputIndex || 0)
    return Array.from({ length: p.outputNames?.length || 1 }, (_, j) => {
      let k = first + j
      if (booleanValue(w)) k = ((k % l.length) + l.length) % l.length
      return k < 0 || k >= l.length ? undefined : l[k]
    })
  },
  { listInputs: [0] },
)
def(
  'reverse',
  'Inverteix llista',
  'Llistes',
  ['Llista'],
  ['Llista'],
  [],
  ([l]) => one([...l].reverse()),
  { listInputs: [0], listOutputs: [0] },
)
def(
  'dispatch',
  'Distribueix',
  'Llistes',
  ['Llista', 'Patró'],
  ['A', 'B'],
  [undefined, { branches: [{ path: [0], items: [true, false] }] }],
  ([l, p]) => {
    if (!p.length) throw Error('El patró és buit.')
    const a = [],
      b = []
    l.forEach((x, i) => (booleanValue(p[i % p.length]) ? a : b).push(x))
    return [a, b]
  },
  { listInputs: [0, 1], listOutputs: [0, 1] },
)
for (const [t, label] of [
  ['merge', 'Combina'],
  ['flatten', 'Aplana arbre'],
  ['graft', 'Empelta arbre'],
  ['simplify', 'Simplifica camins'],
])
  def(t, label, 'Arbres', t === 'merge' ? ['A', 'B'] : ['Arbre'], ['Arbre'], [], null)
def('pointXYZ', 'Construeix punt', 'Geometria', ['X', 'Y', 'Z'], ['Punt'], [0, 0, 0], (a) =>
  one(point(a.slice(0, 3).map(finite))),
)
def(
  'deconstructPoint',
  'Descompon punt',
  'Geometria',
  ['Punt'],
  ['X', 'Y', 'Z'],
  [point(origin)],
  ([x]) => asVec(x),
)
def(
  'vectorXYZ',
  'Construeix vector',
  'Geometria',
  ['X', 'Y', 'Z'],
  ['Vector', 'Longitud'],
  [0, 0, 0],
  (a) => {
    const v = a.slice(0, 3).map(finite)
    return [vector(v), Math.hypot(...v)]
  },
)
def(
  'deconstructVector',
  'Descompon vector',
  'Geometria',
  ['Vector'],
  ['X', 'Y', 'Z'],
  [vector([0, 0, 1])],
  ([v]) => asVec(v),
)
for (const [i, d] of ['x', 'y', 'z'].entries())
  def(
    'unit' + d.toUpperCase(),
    'Unitat ' + d.toUpperCase(),
    'Geometria',
    ['Factor'],
    ['Vector'],
    [1],
    ([f]) => one(vector(origin.map((_, j) => (i === j ? finite(f) : 0)))),
  )
def(
  'vector2Pt',
  'Vector entre punts',
  'Geometria',
  ['A', 'B', 'Unitari'],
  ['Vector', 'Longitud'],
  [point(origin), point([1, 0, 0]), false],
  ([a, b, u]) => {
    const v = V.sub(asVec(b), asVec(a))
    return [vector(booleanValue(u) ? unit(v) : v), Math.hypot(...v)]
  },
)
def(
  'amplitude',
  'Amplitud',
  'Geometria',
  ['Vector', 'Longitud'],
  ['Vector'],
  [vector([0, 0, 1]), 1],
  ([a, b]) => one(vector(V.mul(unit(asVec(a)), finite(b)))),
)
def(
  'distance',
  'Distància',
  'Geometria',
  ['A', 'B'],
  ['Distància'],
  [point(origin), point([1, 0, 0])],
  ([a, b]) => one(V.dist(asVec(a), asVec(b))),
)
for (const [id, title, ax] of [
  ['xyPlane', 'Pla XY', planes.Top],
  ['yzPlane', 'Pla YZ', planes.Right],
  ['xzPlane', 'Pla XZ', planes.Front],
])
  def(id, title, 'Geometria', ['Origen'], ['Pla'], [point(origin)], ([o]) =>
    one({ kind: 'plane', origin: asVec(o), ...ax }),
  )
def(
  'constructPlane',
  'Construeix pla',
  'Geometria',
  ['Origen', 'Eix X', 'Eix Y'],
  ['Pla'],
  [point(origin), vector([1, 0, 0]), vector([0, 1, 0])],
  ([o, x, y]) => {
    const ux = unit(asVec(x)),
      n = unit(V.cross(ux, asVec(y)))
    return one({ kind: 'plane', origin: asVec(o), x: ux, y: V.cross(n, ux), n })
  },
)
def(
  'deconstructPlane',
  'Descompon pla',
  'Geometria',
  ['Pla'],
  ['Origen', 'X', 'Y', 'Z'],
  [world],
  ([p]) => {
    p = asPlane(p)
    return [point(p.origin), vector(p.x), vector(p.y), vector(p.n)]
  },
)
def(
  'line',
  'Línia',
  'Corbes',
  ['Inici', 'Final'],
  ['Línia'],
  [point(origin), point([10, 0, 0])],
  ([a, b]) => one(shape('Line', [asVec(a), asVec(b)])),
)
def('circle', 'Cercle', 'Corbes', ['Pla / centre', 'Radi'], ['Cercle'], [world, 5], ([o, r]) => {
  const pl = asPlane(o)
  return one(shape('Circle', [pl.origin, positive(r)], pl))
})
def(
  'rectangle',
  'Rectangle',
  'Corbes',
  ['Pla', 'Domini X', 'Domini Y', 'Radi'],
  ['Rectangle', 'Longitud'],
  [world, domain(0, 10), domain(0, 6), 0],
  ([o, x, y, r]) => {
    const pl = asPlane(o),
      [a, b] = asDomain(x),
      [c, d] = asDomain(y)
    if (finite(r) !== 0) throw Error('El rectangle arrodonit encara no està implementat.')
    const at = (i, j) => V.add(pl.origin, V.add(V.mul(pl.x, i), V.mul(pl.y, j)))
    return [
      shape('Polyline', [[at(a, c), at(b, c), at(b, d), at(a, d), at(a, c)]]),
      2 * (Math.abs(b - a) + Math.abs(d - c)),
    ]
  },
)
def(
  'polyline',
  'Polilínia',
  'Corbes',
  ['Vèrtexs', 'Tanca'],
  ['Polilínia'],
  [undefined, false],
  ([pts, closed]) => {
    const p = pts.map(asVec)
    if (p.length < 2) throw Error('Calen almenys dos punts.')
    if (booleanValue(closed) && V.dist(p[0], p.at(-1)) > 1e-9) p.push(p[0])
    return one(shape('Polyline', [p]))
  },
  { listInputs: [0] },
)
def(
  'controlCurve',
  'Corba NURBS',
  'Corbes',
  ['Punts'],
  ['Corba'],
  [],
  ([pts]) => {
    if (pts.length < 3) throw Error('Calen almenys tres punts.')
    return one(shape('Curve', [pts.map(asVec)]))
  },
  { listInputs: [0] },
)
def('sphere', 'Esfera', 'Sòlids', ['Pla / centre', 'Radi'], ['Esfera'], [world, 5], ([o, r]) =>
  one(shape('Sphere', [asPlane(o).origin, positive(r)])),
)
def(
  'cylinder',
  'Cilindre',
  'Sòlids',
  ['Base', 'Radi', 'Alçada'],
  ['Cilindre'],
  [world, 3, 10],
  ([o, r, h]) => {
    const pl = asPlane(o)
    return one(shape('Cylinder', [pl.origin, positive(r), finite(h)], pl))
  },
)
def(
  'box',
  'Caixa per dominis',
  'Sòlids',
  ['Pla', 'X', 'Y', 'Z'],
  ['Caixa'],
  [world, domain(0, 10), domain(0, 8), domain(0, 6)],
  ([pl, x, y, z]) => one(shape('DomainBox', [asDomain(x), asDomain(y), asDomain(z)], asPlane(pl))),
)
def(
  'move',
  'Desplaça',
  'Transformació',
  ['Geometria', 'Vector'],
  ['Geometria', 'Transformació'],
  [undefined, vector([0, 0, 1])],
  ([g, v], p) => {
    const delta = asVec(v)
    if (p.componentGuid && g === null) return [null, { kind: 'transform', translation: delta }]
    if (p.componentGuid && ['goldGroup','vector'].includes(g?.kind)) return goldTransform(g,p,r=>r.Transform.translationVector(delta))
    const moved = g?.kind === 'plane' ? {...g,origin:V.add(g.origin,delta)} : g?.kind === 'point' ? point(V.add(g.p,delta)) : shape('Move', [validGeom(g), delta])
    return [moved, { kind: 'transform', translation: delta }]
  },
)
def(
  'scale',
  'Escala',
  'Transformació',
  ['Geometria', 'Centre', 'Factor'],
  ['Geometria', 'Transformació'],
  [undefined, point(origin), 1],
  ([g, c, f], p) => {
    const center = asVec(c),
      factor = positive(f)
    if (p.componentGuid && ['goldGroup','point','vector','plane'].includes(g?.kind)) return goldTransform(g,p,r=>r.Transform.scale(center,factor))
    return [shape('Scale', [validGeom(g), center, factor]), { kind: 'transform', scale: factor, center }]
  },
)
def(
  'rotate',
  'Gira',
  'Transformació',
  ['Geometria', 'Angle (rad)', 'Pla'],
  ['Geometria', 'Transformació'],
  [undefined, 0, world],
  ([g, a, pl], p) => {
    pl = asPlane(pl)
    a = finite(a)
    if (p.componentGuid && ['goldGroup','point','vector','plane'].includes(g?.kind)) return goldTransform(g,p,r=>r.Transform.rotation(a,pl.n,pl.origin))
    return [
      shape('Rotate', [validGeom(g), pl.origin, a], pl),
      { kind: 'transform', angle: a, plane: pl },
    ]
  },
)
def(
  'extrude',
  'Extrusió',
  'Superfícies',
  ['Corba', 'Direcció'],
  ['Superfície'],
  [undefined, vector([0, 0, 5])],
  ([g, v]) => one(shape('Extrude', [validGeom(g), asVec(v)])),
)
def(
  'loft',
  'Superfície reglada',
  'Superfícies',
  ['Corbes'],
  ['Superfície'],
  [],
  ([gs]) => {
    if (gs.length !== 2) throw Error('La superfície reglada requereix dues corbes.')
    return one(shape('Loft', gs.map(validGeom)))
  },
  { listInputs: [0] },
)
def(
  'format',
  'Format de text',
  'Text',
  ['Format', 'Cultura', '0'],
  ['Text'],
  ['{0}', 127, 0],
  ([fmt, culture, ...values]) => one(formatText(culture, fmt, values)),
)
def('concat', 'Concatena', 'Text', ['A', 'B'], ['Text'], ['', ''], (a) => one(a.map(valueText).join('')))
def(
  'colourSwatch',
  'Mostra de color',
  'Visualització',
  [],
  ['Color'],
  [],
  (_, p) => one(asColour(p.value ?? '#638c9a')),
  { editable: 'colour' },
)
def(
  'colour',
  'Color',
  'Visualització',
  ['Color'],
  ['Color'],
  [],
  ([x], p) => one(asColour(x ?? p.value ?? '#638c9a')),
  { optional: [0] },
)
def('splitAHSL', 'Separa AHSL', 'Visualització', ['Color'], ['A', 'H', 'S', 'L'], [], ([c]) => {
  c = asColour(c)
  const r = c.r / 255,
    g = c.g / 255,
    b = c.b / 255,
    m = Math.max(r, g, b),
    n = Math.min(r, g, b),
    d = m - n,
    l = (m + n) / 2
  let h = 0
  if (d) h = m === r ? (g - b) / d + (g < b ? 6 : 0) : m === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [c.a / 255, h / 6, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]
})
def(
  'expression',
  'Expressió',
  'Matemàtiques',
  ['x'],
  ['Resultat'],
  [0],
  (vals, p) => {
    const vars = Object.create(null)
    vals.forEach((v, i) => {
      vars[String(p.inputNames?.[i] || ['x', 'y', 'z'][i] || 'v' + i).toLowerCase()] = finite(v)
    })
    return one(arithmetic(p.expression || 'x', vars))
  },
  { editable: 'expression' },
)
def('pointParam', 'Paràmetre de punt', 'Geometria', ['Punt'], ['Punt'], [], ([x]) => one(x?.kind==='point' && x.gh2Meta ? {...graphPoint(x),gh2Meta:x.gh2Meta} : graphPoint(x)))
for (const [id, label] of [
  ['lineParam', 'Paràmetre de línia'],
  ['curveParam', 'Paràmetre de corba'],
])
  def(id, label, 'Corbes', ['Corba'], ['Corba'], [], ([g]) => one(validGeom(g)))
def(
  'box2pt',
  'Caixa de dos punts',
  'Sòlids',
  ['A', 'B', 'Pla'],
  ['Caixa'],
  [point(origin), point([10, 8, 6]), world],
  ([a, b, pl]) => {
    pl = asPlane(pl)
    const lo = V.sub(asVec(a), pl.origin),
      hi = V.sub(asVec(b), pl.origin)
    return one(
      shape(
        'DomainBox',
        [pl.x, pl.y, pl.n].map((v) => [V.dot(lo, v), V.dot(hi, v)]),
        pl,
      ),
    )
  },
)
def(
  'circle3pt',
  'Cercle per tres punts',
  'Corbes',
  ['A', 'B', 'C'],
  ['Cercle', 'Pla', 'Radi'],
  [],
  ([pa, pb, pc]) => {
    const a = asVec(pa),
      u = V.sub(asVec(pb), a),
      v = V.sub(asVec(pc), a),
      n = V.cross(u, v),
      den = 2 * V.dot(n, n)
    if (den < 1e-16) throw Error('Els punts del cercle són col·lineals.')
    const ctr = V.add(
      a,
      V.mul(V.add(V.mul(V.cross(v, n), V.dot(u, u)), V.mul(V.cross(n, u), V.dot(v, v))), 1 / den),
    )
    const x = unit(V.sub(a, ctr)),
      norm = unit(n),
      pl = { kind: 'plane', origin: ctr, x, y: V.cross(norm, x), n: norm },
      r = V.dist(ctr, a)
    return [shape('Circle', [ctr, r], pl), pl, r]
  },
)
def(
  'meshPlane',
  'Malla plana',
  'Malles',
  ['Rectangle', 'Divisions X', 'Divisions Y'],
  ['Malla', 'Àrea'],
  [{ kind: 'rectangle', plane: world, x: domain(0, 10), y: domain(0, 10) }, 10, 10],
  ([r, n, m]) => {
    const pl = asPlane(r.plane || r),
      [x1, x2] = asDomain(r.x ?? 10),
      [y1, y2] = asDomain(r.y ?? 10)
    n = count(n)
    m = count(m)
    if (!n || !m || n * m > 20000) throw Error('Subdivisió de malla fora de rang.')
    return [shape('GridMesh', [[x1, x2], [y1, y2], n, m], pl), Math.abs((x2 - x1) * (y2 - y1))]
  },
)
def(
  'average',
  'Mitjana',
  'Llistes',
  ['Valors'],
  ['Mitjana'],
  [],
  ([a]) => {
    if (!a.length) throw Error('Llista buida.')
    const kind = a[0]?.kind
    const isPoint = kind === 'point', isVector = kind === 'vector'
    if ((isPoint || isVector) && a.every(v => v?.kind === kind)) {
      const axis = isPoint ? 'p' : 'v'
      return [{kind, [axis]: [0, 1, 2].map(i => a.reduce((sum, v) => sum + finite(v[axis][i]), 0) / a.length)}]
    }
    return one(a.reduce((s, v) => s + finite(v), 0) / a.length)
  },
  { listInputs: [0] },
)
def(
  'sortList',
  'Ordena',
  'Llistes',
  ['Claus', 'Valors'],
  ['Claus', 'Valors'],
  [],
  ([keys, vals]) => {
    const indexed = keys.map((v, i) => ({ v, i })).sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0))
    if (vals.length && vals.length !== keys.length)
      throw Error('Les dues llistes tenen longituds diferents.')
    return [indexed.map((o) => o.v), vals.length ? indexed.map((o) => vals[o.i]) : []]
  },
  {
    listInputs: [0, 1],
    listOutputs: [0, 1],
    defaults: [undefined, { branches: [{ path: [0], items: [] }] }],
  },
)
def(
  'interpolateData',
  'Interpola dades',
  'Llistes',
  ['Dades', 'Paràmetre'],
  ['Dades'],
  [undefined, 0.5],
  ([a, t], p) => {
    if (!a.length) throw Error('La llista és buida.')
    const k = Math.max(0, Math.min(1, finite(t))) * (a.length - 1),
      i = Math.floor(k),
      u = k - i,
      lo = a[i],
      hi = a[Math.min(i + 1, a.length - 1)],
      mode = p.interpolation ?? 2
    if (mode === 1) return one(u <= 0.5 ? lo : hi)
    if (![2, 3, 4].includes(mode)) throw Error('Mode d’interpolació pendent · ' + mode)
    const sample = (val) => {
      const b = val(lo),
        c = val(hi),
        color = lo?.kind === 'colour',
        prev = i > 0 ? val(a[i - 1]) : color ? b : 2 * b - c,
        after = i + 2 < a.length ? val(a[i + 2]) : color ? c : 2 * c - b
      if (mode === 2) return b + (c - b) * u
      if (mode === 4)
        return (
          0.5 *
          (2 * b +
            (-prev + c) * u +
            (2 * prev - 5 * b + 4 * c - after) * u * u +
            (-prev + 3 * b - 3 * c + after) * u * u * u)
        )
      const a3 = after - c - prev + b,
        a2 = prev - b - a3,
        a1 = c - prev
      return ((a3 * u + a2) * u + a1) * u + b
    }
    if (lo?.kind === 'colour' && hi?.kind === 'colour')
      return one(
        Object.fromEntries([
          ['kind', 'colour'],
          ...['r', 'g', 'b', 'a'].map((key) => [
            key,
            Math.max(0, Math.min(255, evenRound(sample((v) => v[key])))),
          ]),
        ]),
      )
    if (lo?.kind === 'point' && hi?.kind === 'point')
      return one(point([0, 1, 2].map((j) => sample((v) => asVec(v)[j]))))
    return one(sample(finite))
  },
  { listInputs: [0] },
)
def(
  'customPreview',
  'Previsualització personalitzada',
  'Visualització',
  ['Geometria', 'Color'],
  [],
  [undefined, '#4b9397'],
  ([g, m], p) => {
    const previewMaterial = m?.kind==='material' ? m : undefined
    const color = asColour(m?.diffuse || m)
    const hex='#'+[color.r,color.g,color.b].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('')
    const emit=value=>{
      if(p.componentGuid && value==null)return
      if(p.componentGuid && value?.kind==='goldGroup')value.members.forEach(emit)
      else if(p.componentGuid && value?.kind==='textTag')p.collectPreview?.({...value,color})
      else p.collectPreview?.({...validGeom(value),previewColor:hex,...(previewMaterial && {previewMaterial})})
    }
    emit(g)
    return []
  },
)
def(
  'gradient',
  'Gradient',
  'Visualització',
  ['Límit inferior', 'Límit superior', 'Paràmetre'],
  ['Color'],
  [0, 1, 0],
  ([a, b, t], p) => {
    a = finite(a)
    b = finite(b)
    if (a === b) throw Error('Els límits del gradient coincideixen.')
    const stops = p.stops || [
      { t: 0, left: '#253963', right: '#253963' },
      { t: 1, left: '#eac56b', right: '#eac56b' },
    ]
    if (!stops.length) return one(asColour('#ffffff'))
    t = (finite(t) - a) / (b - a)
    let upper = stops.findIndex((s) => s.t >= t)
    if (upper < 0 || t >= stops.at(-1).t) return one(asColour(stops.at(-1).right))
    if (upper === 0 || stops[upper].t === t) return one(asColour(stops[upper].left))
    const lo = stops[upper - 1],
      hi = stops[upper],
      l = asColour(lo.right),
      h = asColour(hi.left)
    let u = (t - lo.t) / (hi.t - lo.t)
    if (p.linear === false) u = (1 - Math.cos(Math.PI * u)) / 2
    return one({
      kind: 'colour',
      ...Object.fromEntries(['r', 'g', 'b', 'a'].map((k) => [k, evenRound(l[k] + (h[k] - l[k]) * u)])),
    })
  },
)
def(
  'valueList',
  'Llista de valors',
  'Paràmetres',
  [],
  ['Valor'],
  [],
  (_, p) => {
    const opts = p.options || [{ name: 'Valor', value: 1, selected: true }]
    const selected = opts.filter((o) => o.selected)
    if (p.listMode !== 0 && selected.length > 1) throw Error('La llista només admet una selecció.')
    if (selected.some((o) => o.value === undefined || o.value?.kind === 'unavailable'))
      throw Error('Una opció seleccionada conté una expressió encara no compatible.')
    return one(selected.map((o) => o.value))
  },
  { listOutputs: [0] },
)
def('input', 'Entrada de connector', 'Connectors', [], ['Valor'], [], null)
def('output', 'Sortida de connector', 'Connectors', ['Valor'], ['Valor'], [], ([v]) => one(v))
for (const [t, label] of [
  ['scribble', 'Nota'],
  ['group', 'Grup'],
])
  def(t, label, 'Anotacions', [], [], [], () => [])
function asColour(v) {
  if (typeof v === 'string' && /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) {
    const s = v.replace('#', '')
    return {
      kind: 'colour',
      r: parseInt(s.slice(0, 2), 16),
      g: parseInt(s.slice(2, 4), 16),
      b: parseInt(s.slice(4, 6), 16),
      a: s.length === 8 ? parseInt(s.slice(6), 16) : 255,
    }
  }
  const p = Array.isArray(v) ? { r: v[0], g: v[1], b: v[2], a: v[3] } : v
  if (!p || ![p.r, p.g, p.b].every(Number.isFinite)) throw Error('Color desconegut.')
  return { kind: 'colour', r: p.r, g: p.g, b: p.b, a: p.a ?? 255 }
}
function formatText(culture, format, values) {
  const locale =
    { 127: 'en-US', 1033: 'en-US', 1034: 'es-ES', 1027: 'ca-ES', 1036: 'fr-FR', 1031: 'de-DE' }[
      culture
    ] ||
    String(culture || 'en-US').trim() ||
    'en-US'
  return String(format).replace(
    /\{\{|\}\}|\{(\d+)(?:,\s*(-?\d+))?(?::([^}]*))?\}/g,
    (whole, i, align, fmt) => {
      if (whole === '{{') return '{'
      if (whole === '}}') return '}'
      if (+i >= values.length) throw Error('Falta l’argument ' + i + ' del format.')
      let s = valueText(values[i])
      if (fmt) {
        const n = finite(values[i]),
          m = /^([fFnNpPeEgGdD])(\d*)$/.exec(fmt),
          pattern = /^([0#,]+)(?:\.([0#]+))?$/.exec(fmt)
        if (m) {
          const k = m[1].toUpperCase(),
            digits = m[2] ? Math.min(20, Number(m[2])) : k === 'G' ? 15 : 2
          if (k === 'E') s = n.toExponential(digits)
          else if (k === 'D') s = Math.trunc(n).toString().padStart(digits, '0')
          else if (k === 'G') s = Number(n.toPrecision(Math.max(1, digits))).toString()
          else
            s = n.toLocaleString(locale, {
              style: k === 'P' ? 'percent' : 'decimal',
              useGrouping: k === 'N',
              minimumFractionDigits: digits,
              maximumFractionDigits: digits,
            })
        } else if (pattern) {
          const decimals = pattern[2] || ''
          s = n.toLocaleString(locale, {
            useGrouping: pattern[1].includes(','),
            minimumFractionDigits: decimals.replaceAll('#', '').length,
            maximumFractionDigits: decimals.length,
          })
        } else throw Error('Format numèric pendent «' + fmt + '».')
      }
      const width = Math.min(300, Math.abs(Number(align || 0)))
      return Number(align) < 0 ? s.padEnd(width) : s.padStart(width)
    },
  )
}
registerGoldRuntime(def)
registerGoldPaths(def)
registerGoldData(def)
registerGoldSurfaces(def)
registerGoldDimPipe(def)
registerGoldMesh(def)
registerGoldOperations(def)
registerGoldGeometry(def)
registerGoldCurveBuild(def)
registerIntersection(def)
registerGH1MeshAnalysis(def)
registerKangaroo(def)
registerSpatialComponents(def, { asVec, asPlane, booleanValue })
registerGraphCharts(def)
registerDataComponents(def, { finite, asDomain, booleanValue, asPlane })
registerMeshSpray(def)
registerTracaJewelry(def)
registerGrasshopper2Components(def)
registerCurveComponents(def)

export function valueText(v) {
  if (v == null) return '∅'
  if (typeof v === 'number') return Number.isSafeInteger(v) ? String(v) : Number(v.toPrecision(9)).toString()
  if (typeof v === 'string' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return v.map(valueText).join(', ')
  const formatted=gh2ValueText(v)
  if (formatted !== undefined) return formatted
  if (v.kind === 'point' || v.kind === 'vector') return '(' + asVec(v).map(valueText).join(', ') + ')'
  if (v.kind === 'goldControl') return v.label || v.control
  if (v.kind === 'ghPath') return '{' + v.path.join(';') + '}'
  if (v.kind === 'domain') return valueText(v.min) + ' … ' + valueText(v.max)
  if (v.kind === 'domain2') return 'U ' + valueText(v.u) + ', V ' + valueText(v.v)
  if (v.kind === 'complex') return valueText(v.real) + (v.imag < 0 ? ' − ' : ' + ') + valueText(Math.abs(v.imag)) + 'i'
  if (v.kind === 'colour') return 'RGB(' + [v.r, v.g, v.b].join(', ') + ')'
  if (v.kind === 'material') return 'Material · '+valueText(v.diffuse)
  return v.op || { plane: 'Pla', transform: 'Transformació' }[v.kind] || 'Dades'
}
export const blankGraph = () => ({ name: 'Definició nova', nodes: [], links: [] })
export function exampleGraph() {
  return {
    name: 'Columna de cercles',
    nodes: [
      {
        id: 'step',
        type: 'slider',
        x: 30,
        y: 50,
        params: { nickname: 'Pas vertical', value: 5, min: 1, max: 12, step: 0.5 },
      },
      { id: 'series', type: 'series', x: 252, y: 60, params: { defaults: { 0: 0, 2: 6 } } },
      { id: 'point', type: 'pointXYZ', x: 490, y: 64, params: {} },
      {
        id: 'radius',
        type: 'slider',
        x: 490,
        y: 240,
        params: { nickname: 'Radi', value: 6, min: 1, max: 15, step: 0.5 },
      },
      { id: 'circle', type: 'circle', x: 742, y: 110, params: {} },
    ],
    links: [
      { from: 'step', out: 0, to: 'series', input: 1 },
      { from: 'series', out: 0, to: 'point', input: 2 },
      { from: 'point', out: 0, to: 'circle', input: 0 },
      { from: 'radius', out: 0, to: 'circle', input: 1 },
    ],
  }
}
export function validateGraph(g) {
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.links))
    throw Error('La definició ha de contenir nodes i connexions.')
  if (g.nodes.length > 5000 || g.links.length > 30000) throw Error('La definició supera la mida admesa.')
  const ids = new Set()
  for (const n of g.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id || ids.has(n.id) || typeof n.type !== 'string')
      throw Error('Node sense identitat única o tipus.')
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) throw Error('Coordenades del node invàlides.')
    ids.add(n.id)
  }
  for (const l of g.links)
    if (
      !l ||
      !ids.has(l.from) ||
      !ids.has(l.to) ||
      ![l.input, l.out].every((i) => Number.isSafeInteger(i) && i >= 0 && i < 2048)
    )
      throw Error('Hi ha una connexió que no correspon a cap port vàlid.')
  return g
}
const emptyTree = () => ({ branches: [] })
const branch = (items, path = [0]) => ({ branches: [{ path, items }] })
const tree = (v) => (v?.branches ? v : branch(v === undefined ? [] : [v]))
const pathKey = (p) => p.join(';')
function comparePath(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}
export function treeItems(t) {
  return t?.branches.flatMap((b) => b.items) || []
}
function mergeTrees(ts) {
  const map = new Map()
  for (const t of ts)
    for (const b of t.branches) {
      const k = pathKey(b.path),
        old = map.get(k)
      if (old) {
        for (const x of b.items) old.items.push(x)
      } else map.set(k, { path: b.path, items: [...b.items] })
    }
  return { branches: [...map.values()].sort((a, b) => comparePath(a.path, b.path)) }
}
function treeOp(type, inputs, preserveEmptyGraft = false) {
  const t = mergeTrees(inputs)
  if (type === 'flatten') return branch(treeItems(t))
  if (type === 'graft')
    return {
      branches: t.branches.flatMap((b) => preserveEmptyGraft && !b.items.length
        ? [{path:[...b.path,0],items:[]}]
        : b.items.map((x, i) => ({ path: [...b.path, i], items: [x] }))),
    }
  if (type === 'simplify' && t.branches.length > 1) {
    const first = t.branches[0].path
    const kept = first.map(
      (x, i) => !t.branches.every((b) => b.path.length === first.length && b.path[i] === x),
    )
    if (kept.some(Boolean))
      return {
        branches: t.branches.map((b) => ({ path: b.path.filter((_, i) => kept[i]), items: b.items })),
      }
  }
  return t
}
function transformPort(t, mode, options = {}) {
  if (options.mapping && ![1, 2].includes(options.mapping))
    throw Error('Distribució de dades desconeguda · ' + options.mapping)
  const mapping = mode || { 1: 'flatten', 2: 'graft' }[options.mapping]
  if (mapping) t = treeOp(mapping, [t], options.preserveEmptyGraft)
  if (options.simplify && mapping !== 'simplify') t = treeOp('simplify', [t])
  if (options.reverse || options.invert || options.expression || options.gh2Expression || options.removeMeta || options.removeNull || options.sortItems || options.randomise) {
    t = {
      branches: t.branches.map((b) => {
        let items = [...b.items]
        if(options.removeNull)items=items.filter(x=>x!=null)
        if(options.sortItems)items.sort((a,b)=>{
          if(a==null||b==null)return a==null?(b==null?0:-1):1
          if(typeof a===typeof b && ['number','string','boolean'].includes(typeof a))return a<b?-1:a>b?1:0
          throw Error('No hi ha cap ordre GH2 definit per a aquestes dades.')
        })
        if(options.randomise)for(let i=items.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]]
        }
        if (options.removeMeta) items = items.map((x) => {
          if (x?.kind === 'gh2Datum') return x.value
          if (!x?.gh2Meta) return x
          const { gh2Meta, ...value } = x
          return value
        })
        if (options.reverse) items.reverse()
        if (options.gh2Expression) items=items.map(x=>{
          if(x?.kind==='vector' && /^\s*x\s*[*/]\s*[+-]?[\d.]+\s*$/.test(options.gh2Expression))
            return {...x,v:x.v.map(value=>gh2Formula(options.gh2Expression,{x:value}))}
          return gh2Formula(options.gh2Expression,{x})
        })
        if (options.invert) items = items.map((x) => !booleanValue(x))
        if (options.expression)
          items = items.map((x) => {
            if (options.substringSource) {
              const offset = options.substringOffset
              if (typeof x !== 'string' || !Number.isInteger(offset) || offset < 0 || offset > x.length)
                throw Error('La posició de la subcadena GH2 és invàlida.')
              return x.slice(offset)
            }
            if (options.gh2Input) {
              const concat = options.expression.match(/^("(?:[^"\\]|\\.)*")\s*\+\s*x\s*\+\s*("(?:[^"\\]|\\.)*")$/)
              if (concat && ['string','number','boolean'].includes(typeof x))
                return JSON.parse(concat[1]) + String(x) + JSON.parse(concat[2])
            }
            if (!options.gh2Input && x?.kind==='vector' && /^\s*(?:[+-]?\s*x(?:\s*[*/]\s*[+-]?[\d.]+)*|[+-]?[\d.]+\s*\*\s*x)\s*$/i.test(options.expression))
              return vector(x.v.map(num=>arithmetic(options.expression,{x:num})))
            const v = options.gh2Input && (x?.kind === 'point' || x?.kind === 'vector')
              ? Math.hypot(...(x.p ?? x.v)) : x
            return arithmetic(options.expression, { x: finite(v) })
          })
        return { path: b.path, items }
      }),
    }
  }
  return t
}
export function componentFor(n, registry) {
  const base = compiledGraphComponent(n, registry, components) || components[n.type] || registry?.component(n.type)
  const saved = n.params || {}
  if (base?.portableGraph) return { ...base, label: saved.nickname || base.label }
  const inputs = saved.inputNames || saved.portNames?.inputs || saved.inputs,
    outputs = saved.outputNames || saved.portNames?.outputs || saved.outputs
  const labels = (arr) =>
    Array.isArray(arr) && arr.length
      ? arr.map((s) => (typeof s === 'string' ? s : String(s?.name || s?.label || 'Port')))
      : null
  if (!base)
    return {
      type: n.type,
      label: saved.name || n.type,
      category: 'Pendent',
      inputs: labels(inputs) || [],
      outputs: labels(outputs) || ['Resultat'],
      unsupported: true,
    }
  return {
    ...base,
    ...((n.type === 'gh2Cluster' || n.type === 'goldCluster' && !saved.clusterIssue) && saved.definition ? {graph:saved.definition} : {}),
    ...(['divideCurve','goldDiscontinuity'].includes(n.type) && saved.componentGuid ? { separateIterations: true } : {}),
    ...(n.type === 'brepLine' && saved.limitToFirst
      ? { listOutputs: [], separateIterations: false }
      : {}),
    label: saved.nickname || base.label,
    inputs: labels(inputs) || base.inputs,
    outputs: labels(outputs) || base.outputs,
  }
}
function solveMapped(spec, inputs, params, work) {
  const result = spec.outputs.map(emptyTree)
  const specificity = (bs) =>
    bs.reduce((max, b) => Math.max(max, b.path.length * 2 + (b.path.some((i) => i !== 0) ? 1 : 0)), 0)
  const branches = inputs.reduce(
    (best, t) =>
      t.branches.length > best.length ||
      (t.branches.length === best.length && specificity(t.branches) > specificity(best))
        ? t.branches
        : best,
    [],
  )
  const paths = branches.length ? branches.map((b) => b.path) : [[0]]
  let instanceIndex=0
  for (const [bi, path] of paths.entries()) {
    const rows = inputs.map((t) => {
      const b =
        t.branches.find((b) => pathKey(b.path) === pathKey(path)) ||
        t.branches[Math.min(bi, t.branches.length - 1)]
      return b?.items || []
    })
    const repeated = rows.filter((_, i) => !spec.listInputs?.includes(i))
    if (repeated.some((a) => !a.length)) continue
    // GH geometry constructors return without setting an output when their required
    // GetDataList receives no data, including the closed outputs of a Stream Gate.
    if (params.componentGuid && ['polyline','nurbsCurve','goldInterpolate','goldFitPlane','goldFitCircle'].includes(spec.type) && !rows[0]?.length) continue
    const length = Math.max(1, ...repeated.map((a) => a.length))
    const out = spec.outputs.map(() => [])
    for (let j = 0; j < length; j++) {
      work.consume(1)
      const vals = rows.map((a, i) => (spec.listInputs?.includes(i) ? a : a[Math.min(j, a.length - 1)]))
      if (spec.workCost) work.consume(spec.workCost(vals))
      const iteration = spec.type==='gh2Figurine' ? {...params, gh2Iteration:instanceIndex++} :
        spec.gold && (paths.length > 1 || length > 1) ? {...params, uiSlot:path.join('.')+'~'+j} : params
      const returned = spec.compute(vals, iteration)
      if (spec.separateIterations && length > 1) {
        returned.forEach((items, k) =>
          result[k].branches.push({ path: [...path, j], items: Array.isArray(items) ? items : [items] }),
        )
        work.consume(returned.reduce((n, a) => n + (Array.isArray(a) ? a.length : 1), 0))
        continue
      }
      for (let k = 0; k < out.length; k++) {
        if (returned[k] === undefined) continue
        if (spec.listOutputs?.includes(k)) {
          work.consume(returned[k].length)
          for (const v of returned[k]) out[k].push(v)
        } else out[k].push(returned[k])
      }
    }
    if (!spec.separateIterations || length === 1)
      out.forEach((items, i) => result[i].branches.push({ path: [...path], items }))
  }
  return result
}
export function solveGraph(graph, registry, options = {}) {
  validateGraph(graph)
  const gold = options.goldRuntime || newGoldRuntime(options.gold || {})
  const active = new Set(),
    nodes = new Map(graph.nodes.map((n) => [n.id, n])),
    incoming = new Map(),
    results = new Map(),
    errors = new Map(),
    warnings = new Map(),
    previews = new Map(),
    charts = new Map()
  const work = options.work || {
    left: 150000,
    consume(n) {
      this.left -= n
      if (this.left < 0) throw Error('La definició supera el pressupost de càlcul local.')
    },
  }
  const debug=debugMeshSession(graph)
  for (const link of graph.links) {
    if (!incoming.has(link.to)) incoming.set(link.to, [])
    incoming.get(link.to).push(link)
  }
  function warn(id, message) {
    if (!warnings.has(id)) warnings.set(id, new Set())
    warnings.get(id).add(message)
  }
  function solve(id) {
    if (results.has(id)) return results.get(id)
    if (errors.has(id)) throw Error(errors.get(id))
    if (active.has(id)) throw Error('Cicle de dependències al graf.')
    active.add(id)
    let nativeInputs
    try {
      const n = nodes.get(id),
        spec = componentFor(n, registry),
        p = n.params || {},
        links = incoming.get(id) || []
      if (spec.unsupported) throw Error('Component sense implementació · ' + spec.label)
      const portCount = Math.max(spec.inputs.length, ...links.map((l) => l.input + 1))
      if (
        portCount > spec.inputs.length &&
        !['format', 'merge', 'concat', 'expression'].includes(n.type)
      )
        throw Error('Nombre de ports incompatible amb el component.')
      const context = { ...p, kernel:options.kernel, model:options.model, gold, nodeId:(options.instancePrefix || '')+id,
        sources:(index)=>links.filter((l)=>l.input===index).map((l)=>nodes.get(l.from)) }
      if (n.type === 'ghButton') context.buttonDown = options.pressedButtons?.has(context.nodeId) === true
      if (spec.category === 'Kangaroo' && spec.computeTree) {
        context.kangarooStates = kangarooStateFor(options.kangarooGraph || graph)
        context.grabGesture = options.grabGesture
      }
      if (spec.variableInputs) context.reportItemWarning = message => warn(id,message)
      if(spec.compiledArithmetic||spec.compiledList)
        context.sourceOutputs=index=>links.filter(l=>l.input===index).map(l=>({node:nodes.get(l.from),out:l.out}))
      const nativeTree=spec.compiledList||spec.compiledArithmetic||spec.compiledMerge||spec.compiledMathLegacy
      if (nativeTree || spec.gold && p.componentGuid) {
        const localErrors = new Set()
        context.reportItemError = message => {
          if(!nativeTree) {errors.set(id,message);return}
          localErrors.add(message)
          errors.set(id,[...localErrors].join('\n'))
        }
        context.reportItemWarning = message => warn(id, message)
      }
      context.nativeInput = (value, decode) => {
        nativeInputs ??= new Map()
        if (!nativeInputs.has(value)) nativeInputs.set(value, decode())
        return nativeInputs.get(value)
      }
      if(p.unitSource) {
        const units = treeItems(solve(p.unitSource)[0])
        if (units.length !== 1 || units[0]?.kind !== 'gh2Units') throw Error('El pin d’unitats GH2 no dóna una unitat única.')
        context.gh2Units = units[0]
      }
      const readPort = (i) => {
        const ls = links.filter((l) => l.input === i)
        let value
        if (ls.length) {
          value = mergeTrees(
            ls.map((l) => {
              const source = solve(l.from)
              if (!source[l.out]) throw Error('Sortida no implementada del node ' + l.from)
              return spec.compiledSet ? typedSetInput(source[l.out]) : source[l.out]
            }),
          )
        } else {
          const persistentNull = n.type==='goldData' && p.componentGuid==='8ec86459-bf01-4409-baee-174d0d2b13d0'
          const v = (nativeTree || persistentNull) && Object.hasOwn(p.defaults || {}, i) ? p.defaults[i] : p.defaults?.[i] ?? spec.defaults?.[i]
          if (i === 0 && p.references?.length) {
            if (!options.resolveReference)
              throw Error('Falta el model que conté la geometria referenciada.')
            value = branch(p.references.map((id) => ['goldGeometry','goldBrep','goldData'].includes(n.type) && options.model
              ? options.model.withObject(id,g=>g instanceof options.model.r.Point?point(g.location):shape('Reference',[id])) : options.resolveReference(id, n.type)))
          } else if (v !== undefined) value = tree(v)
          else if (spec.variableInputs || nativeTree) value = emptyTree()
          else if (i === 0 && n.type === 'goldFlipCurve' && p.componentGuid?.toLowerCase() === '22990b1f-9be6-477c-ad89-f775cd347105') {
            warn(id, 'L’entrada de corba no ha rebut dades.')
            value=emptyTree()
          }
          else if (n.type==='goldFilter' && i>0) value=emptyTree()
          else if (spec.graph) value = emptyTree()
          else if (spec.optional?.includes(i) || spec.gold && p.optionalPorts?.includes(i)) value = branch([null])
          else if (spec.graph || n.type === 'merge' || n.type === 'goldTabs') value = emptyTree()
          else throw Error('Connecta l’entrada ' + (spec.inputs[i] || i) + '.')
        }
        if (spec.compiledSet && !ls.length) value=typedSetInput(value,p.ghArithmeticNumberTypes?.[i])
        if (p.componentGuid && !n.type.startsWith('gh2')) value = { branches:value.branches.map(b=>({
          path:b.path,items:b.items.map(v=>goldPortValue(n.type,i,prepareGoldValue(v,p.portOptions?.[i],context),context))})) }
        const portOptions = p.portOptions?.[i]
        if (p.gh2Class && portOptions?.expression) {
          let offset
          if (portOptions.substringSource) {
            const vals = treeItems(solve(portOptions.substringSource)[0])
            if (vals.length !== 1) throw Error('L’emissió GH2 de la subcadena requereix un sol índex.')
            offset = vals[0]
          }
          return transformPort(value, p.portModes?.[i], {...portOptions, gh2Input:true, substringOffset:offset})
        }
        return transformPort(value, p.portModes?.[i], spec.compiledMerge ? {...portOptions,preserveEmptyGraft:true} : portOptions)
      }
      // Grasshopper's Cull Pattern has no iterations without list data. In a
      // definition with a UI feedback wire, the pattern can depend on a later pass.
      if (n.type === 'cullPattern' && p.componentGuid && !links.some(l=>l.input===0) && (spec.compiledList ? !Object.hasOwn(p.defaults || {},0) : p.defaults?.[0] == null)) {
        if (spec.compiledList) warn(id,'Input parameter L failed to collect data')
        const rows = [emptyTree()]
        results.set(id,rows)
        return rows
      }
      if (n.type === 'goldFilter' || n.type === 'goldGate') {
        const filter = n.type === 'goldFilter', switches = treeItems(readPort(filter ? 0 : 1))
        const index = Number(switches[0])
        if (!Number.isInteger(index) || switches.some((v)=>Number(v)!==index))
          throw Error('Cal un únic índex enter per seleccionar el flux.')
        const count = filter ? portCount - 1 : spec.outputs.length
        if (index < 0 || index >= count) throw Error('L’índex del flux és fora del rang.')
        const answer = filter ? [readPort(index+1)] : spec.outputs.map((_,i)=>i===index?readPort(0):emptyTree())
        const rows = answer.map((t,i)=>transformPort(t,null,p.outputOptions?.[i]))
        results.set(id,rows)
        return rows
      }
      const inputs = Array.from({length:portCount},(_,i)=>readPort(i))
      if (n.type === 'quickGraph' || n.type === 'barGraph') {
        const sourceTrees =
          n.type === 'quickGraph' && links.length > 1 && !p.portOptions?.[0]
            ? links.filter((l) => l.input === 0).map((l) => solve(l.from)[l.out])
            : inputs[0]
        charts.set(id, chartFor(n, sourceTrees))
      }
      let outputs
      if (n.type === 'panel' && p.panelLines && !links.length) outputs = [branch(String(p.value??'').split(/\r\n|\r|\n/))]
      else if (n.type === 'input') outputs = [options.externalInputs?.[p.index] || branch([p.value ?? 0])]
      else if (!spec.variableInputs && ['merge', 'flatten', 'graft', 'simplify'].includes(n.type))
        outputs = [treeOp(n.type, inputs)]
      else if (spec.graph) {
        if (spec.portableGraph) assertPortableInputTrees(inputs)
        const chain = options.chain || []
        const identity = n.type === 'goldCluster' ? 'gh1:'+id : n.type === 'gh2Cluster' && p.gh2Hash ? n.type+':'+p.gh2Hash : n.type
        if (chain.includes(identity) || chain.length >= 20)
          throw Error('Dependència cíclica entre connectors.')
        const iterate = externalInputs => {
          const sub = solveGraph(spec.graph, registry, {
            work,
            kernel: options.kernel,
            model: options.model,
            resolveReference: options.resolveReference,
            kangarooGraph: options.kangarooGraph || graph,
            goldRuntime: gold, instancePrefix:context.nodeId+'/',
            inspectGoldCluster: options.inspectGoldCluster,
            duplicateDebugInputs: options.duplicateDebugInputs,
            externalInputs,
            chain: [...chain, identity],
          })
          if (n.type==='goldCluster' && options.inspectGoldCluster) options.inspectGoldCluster(context.nodeId,spec.graph,sub)
          for (const notes of sub.warnings.values()) for (const note of notes) warn(id, note)
          if (sub.errors.size) {
            for (const [nodeId,message] of sub.errors) {
              if (!sub.results.has(nodeId) || n.type !== 'goldCluster') throw Error('Connector · ' + message)
            }
            errors.set(id,'Connector · ' + [...sub.errors.values()][0])
          }
          return spec.outputs.map((_, index) => {
            const port = spec.graph.nodes.find((x) => x.type === 'output' && x.params.index === index)
            return sub.results.get(port?.id)?.[0] || emptyTree()
          })
        }
        if(p.repeatSource && !spec.portableGraph){
          const values=treeItems(solve(p.repeatSource)[0])
          if(values.length!==1)throw Error('El pin de repeticions ha de donar un únic valor.')
          outputs=repeatCluster(inputs[0],values[0],iterate,work,p.repeatLimit)
        } else outputs=iterate(inputs)
      } else if (n.type === 'customPreview' || n.type === 'textTag3d' || n.type === 'goldTag' || n.type === 'goldVectorPreview' || n.type === 'goldPointList' || n.type === 'gh2DrawText3D' || n.type === 'gh2PointOrder' || n.type === 'gh2EmapShader') {
        const values = []
        const gradient=p.displayGradientSource?treeItems(solve(p.displayGradientSource)[0])[0]:undefined
        outputs = solveMapped(spec, inputs, { ...context, displayGradient:gradient, collectPreview: (v) => values.push(v) }, work)
        previews.set(id, values)
      } else if (spec.type==='gh2Figurine') {
        const pin=(id,value)=>id?solve(id)[0]:{branches:[{path:[0],items:[value]}]}
        outputs=solveMapped(spec,[...inputs,pin(p.seasonSource,1),pin(p.styleSource,null)],context,work)
      } else if(debug && debugMeshConsumer(n.type)){
        outputs=debug.evaluate(id,inputs,links,!!options.duplicateDebugInputs,(mutateShared,debugNote)=>
          solveMapped(spec,inputs,{...context,mutateShared,debugNote},work))
      } else if (spec.computeTree) outputs = spec.computeTree(inputs, context, work, solveMapped)
      else
        outputs = solveMapped(spec, inputs, context, work)
      if (p.outputOptions) outputs = outputs.map((t, i) => transformPort(t, null, p.outputOptions[i]))
      if(debug && !debugMeshConsumer(n.type))outputs=debug.retain(id,outputs)
      results.set(id, outputs)
      return outputs
    } catch (e) {
      const message = String(e.message || e)
      errors.set(id, message)
      throw Error(message)
    } finally {
      if (nativeInputs) for (const object of nativeInputs.values()) object?.delete()
      active.delete(id)
    }
  }
  for (const n of graph.nodes)
    try {
      solve(n.id)
    } catch {}
  if (!options.goldRuntime && !options.settingsApplied && gold.contentsChanged)
    return solveGraph(graph, registry, {...options,settingsApplied:true,gold:{...options.gold,settings:gold.settings}})
  return { results, errors, warnings, previews, charts, gold, debugMessages:debug?.messages }
}
export function outputGeometry(graph, solved, id) {
  const outgoing = new Set(graph.links.map((l) => l.from))
  const ids = id
    ? [id]
    : graph.nodes.filter((n) => !outgoing.has(n.id) && n.params?.preview !== false).map((n) => n.id)
  return ids.flatMap(
    (nodeId) =>
      solved.previews?.get(nodeId) ||
      (solved.results.get(nodeId) || []).flatMap((t) => treeItems(t).flatMap(v=>v?.kind==='gh2Network'?networkGeometry(v):v?.kind==='vector'&&v.gh2Meta?.['Display·Anchor']?.p?[{kind:'shape',op:'Line',args:[v.gh2Meta['Display·Anchor'].p,V.add(v.gh2Meta['Display·Anchor'].p,v.v)],gh2Meta:{...v.gh2Meta,orderArrow:'end'}}]:isGeometry(v)?[v]:[])),
  )
}
