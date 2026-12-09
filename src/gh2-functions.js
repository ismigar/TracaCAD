import {fitValue} from './gh2-fit.js'
import { simplex2 } from './gh2-fields.js'
import { child, children, item } from './gh2-archive.js'
import {gradientAt} from './gh2-gradient-evaluate.js'
import {channels} from './gh2-colour-space.js'
import { arithmetic } from './graph-math.js'
const descriptor = (type, params = {}) => ({ kind: 'gh2Function', type, ...params })
const finite = (v) => {
  if (!Number.isFinite(v)) throw Error('Valor no finit en una funció GH2.')
  return v
}
const byGuid = {
  '00000000-c6a7-4132-9644-e667fb717885': 'cosine',
  '00000000-abb5-444c-931e-2546942ab678': 'sinc',
  '00000000-1f4c-4573-bafe-b7ad1161b98a': 'linear',
  '00000000-b965-4eec-bbc5-b4e9575ed168': 'constant',
  '00000000-263f-4fff-81a4-d4864ccce250': 'blend',
  '00000000-3d08-4b4e-83b6-6168413571d9': 'interpolation',
  '00000000-bd9c-40ac-9ba3-8354555cf7fc': 'product',
  '00000000-d88f-4a4a-89fa-c635d304bbdc': 'constantA',
  '00000000-84ca-4258-afbc-8229d2878a46': 'identity',
  '00000000-0364-405e-bd1f-67d634a29bd4': 'bumps',
}
function sampleCurve(type, mode, samples) {
  if (
    !Array.isArray(samples) ||
    samples.length < 4 ||
    samples.length % 2 ||
    samples.length > 20000 ||
    !samples.every(Number.isFinite)
  )
    throw Error('Mostres de funció GH2 incorrectes.')
  if (
    (type === 'blend' && !([0, 1, 2, 3, 4, 5].includes(mode) && samples.length === 4)) ||
    (type === 'interpolation' && ![0, 1, 2, 3, 9].includes(mode))
  )
    throw Error('Interpolació funcional GH2 sense equivalència: ' + mode + '.')
  let before = -Infinity
  for (let i = 0; i < samples.length; i += 2) {
    if (!(samples[i] > before)) throw Error('Els paràmetres de la funció GH2 han de ser creixents.')
    before = samples[i]
  }
  return descriptor(type, { mode, samples })
}
export function readGH2Function(n, depth = 0) {
  if (!n || depth > 12) return undefined
  const type = byGuid[item(n, '__ioid')]
  if (!type) return undefined
  try {
    if (type === 'identity') return descriptor(type)
    if (type === 'bumps') {
      const mode = item(n, 'Shape'),
        baseline = finite(item(n, 'Baseline'))
      if (![0, 1, 2, 3].includes(mode)) throw Error('Perfil de campana GH2 desconegut.')
      const bumps = children(child(n, 'Bumps'), 'i').map((b) => [
        finite(item(b, 'Centre')),
        finite(item(b, 'Radius')),
        finite(item(b, 'Amplitude')),
      ])
      if (bumps.some((b) => b[1] <= 0)) throw Error('El radi de campana GH2 no és positiu.')
      return descriptor(type, { mode, baseline, bumps })
    }
    if (type === 'product') {
      const a = readGH2Function(child(n, 'F'), depth + 1),
        b = readGH2Function(child(n, 'G'), depth + 1)
      if (a?.kind !== 'gh2Function' || b?.kind !== 'gh2Function')
        throw Error('El producte de funcions conté un operand desconegut.')
      return descriptor(type, { a, b })
    }
    if (type === 'constant' || type === 'constantA')
      return descriptor('constant', { c: finite(item(n, type === 'constant' ? 'C' : 'A')) })
    if (type === 'linear') return descriptor(type, { a: finite(item(n, 'A')), b: finite(item(n, 'B')) })
    if (type === 'blend' || type === 'interpolation')
      return sampleCurve(
        type,
        item(n, type === 'blend' ? 'Interpolation' : 'Algorithm'),
        item(n, 'Samples'),
      )
    return descriptor(type, {
      a: finite(item(n, 'A')),
      b: finite(item(n, 'B')),
      c: finite(item(n, 'C')),
      d: finite(item(n, 'D')),
    })
  } catch (e) {
    return { kind: 'unavailable', reason: e.message }
  }
}
const splineSeconds=new WeakMap()
function naturalValue(f,t,i){
 const xy=f.samples,x=xy.filter((_,k)=>!(k%2)),y=xy.filter((_,k)=>k%2),n=x.length
 if(t<x[0]||t>x[n-1])return NaN
 let seconds=splineSeconds.get(f)
 if(!seconds){
  const d=new Float64Array(n),c=new Float64Array(n),rhs=new Float64Array(n);d[0]=d[n-1]=1
  for(let j=1;j<n-1;j++){
   const a=x[j]-x[j-1],b=x[j+1]-x[j],m=a/d[j-1]
   d[j]=2*(a+b)-m*c[j-1];c[j]=b;rhs[j]=6*((y[j+1]-y[j])/b-(y[j]-y[j-1])/a)-m*rhs[j-1]
  }
  seconds=new Float64Array(n);for(let j=n-2;j>=0;j--)seconds[j]=(rhs[j]-c[j]*seconds[j+1])/d[j]
  splineSeconds.set(f,seconds)
 }
 const j=i/2,h=x[j+1]-x[j],a=(x[j+1]-t)/h,b=1-a
 return a*y[j]+b*y[j+1]+((a**3-a)*seconds[j]+(b**3-b)*seconds[j+1])*h*h/6
}
function evaluateSamples(f, t) {
  const xs = f.samples,
    m = f.mode
  let i = 0
  for (; i < xs.length - 4 && t > xs[i + 2]; i += 2);
  const k = (t - xs[i]) / (xs[i + 2] - xs[i])
  let u = k
  if (f.type === 'blend') {
    u = Math.min(1, Math.max(0, k))
    if (m === 1 || m === 3) u = u * u * (3 - 2 * u)
    else if (m === 2) u = (1 - Math.cos(Math.PI * u)) / 2
    else if (m === 4) u = u ** 3 * (10 + u * (-15 + 6 * u))
    else if (m === 5) u = u ** 4 * (35 + u * (-84 + u * (70 - 20 * u)))
  } else if (m === 0) u = k < 0.5 ? 0 : 1
  else if (m === 2) return Math.exp((1-u)*Math.log(Math.max(1e-12,xs[i+1]))+u*Math.log(Math.max(1e-12,xs[i+3])))
  else if (m === 3) return naturalValue(f,t,i)
  else if (m === 9) {
    const vs = xs.filter((_, i) => i % 2),
      args = xs.filter((_, i) => !(i % 2))
    if (vs.length > 100) throw Error('Massa nodes per interpolar amb Neville.')
    for (let order = 1; order < vs.length; order++)
      for (let j = 0; j + order < vs.length; j++)
        vs[j] = ((t - args[j]) * vs[j + 1] + (args[j + order] - t) * vs[j]) / (args[j + order] - args[j])
    return vs[0]
  }
  return xs[i + 1] + u * (xs[i + 3] - xs[i + 1])
}
const noiseSample = (x,seed) => -1.1307669258280184*simplex2(0.98*x-0.2*seed,0.2*x+0.98*seed)
function noiseRoot(seed,a,b,steps=10,depth=0) {
  if (b-a<1e-6) return (a+b)/2
  if (depth>30 || steps>200) throw Error('No s’ha pogut determinar la fase del soroll.')
  let x=a,y=noiseSample(a,seed)
  for(let i=1;i<=steps;i++){
    const u=a+(b-a)*i/steps,v=noiseSample(u,seed)
    if(Math.sign(y)!==Math.sign(v))return noiseRoot(seed,x,u,steps,depth+1)
    x=u;y=v
  }
  return noiseRoot(seed,1.5*a-.5*b,1.5*b-.5*a,2*steps,depth+1)
}
export function functionAt(f, t, depth = 0) {
  finite(t)
  if (depth > 20) throw Error('Composició de funcions GH2 massa profunda.')
  if (typeof f === 'number') return finite(f)
  if (f?.kind !== 'gh2Function') throw Error('Cal una funció numèrica GH2.')
  if (!f.type && f.expression) return arithmetic(f.expression, { x: t })
  const x = f.d * t - f.b
  switch (f.type) {
    case 'fitted': return fitValue(f,t)
    case 'noise': {
      const rel=t-f.ox
      return f.oy+f.amplitude*f.weights.reduce((sum,v,i)=>{
        const x=rel*2.7**i*f.frequency + f.roots[i], y=f.seed
        return sum+v*noiseSample(x,y)
      },0)
    }
    case 'hyperbola':return Math.abs(t-f.c)<1e-128?NaN:f.a*t+f.b+f.d/(t-f.c)
    case 'gradientChannel':
      return channels(gradientAt(f.gradient,t),f.gradient.space)[f.channel]
    case 'identity':
      return t
    case 'constant':
      return f.c
    case 'linear':
      return f.a * t + f.b
    case 'cosine':
      return f.a * Math.cos(x) + f.c
    case 'sine':
      return f.a * Math.sin(x) + f.e * t + f.c
    case 'sinc':
      return f.a * (Math.abs(x) < 1e-64 ? 1 : Math.sin(x) / x) + f.c
    case 'bumps':
      return f.bumps.reduce((y, [center, r, a]) => {
        const d = Math.abs((t - center) / r)
        if (f.mode === 3) return y + a * Math.exp(-0.5 * (d / 0.45) ** 2)
        if (d > 1) return y
        return y + a * (f.mode === 0 ? 1 : f.mode === 1 ? 1 - d : (1 + Math.cos(Math.PI * d)) / 2)
      }, f.baseline)
    case 'blend':
    case 'interpolation':
      return evaluateSamples(f, t)
    case 'product':
      return functionAt(f.a, t, depth + 1) * functionAt(f.b, t, depth + 1)
    case 'transition': {
      const w = functionAt(f.weight, t, depth + 1)
      return (1 - w) * functionAt(f.a, t, depth + 1) + w * functionAt(f.b, t, depth + 1)
    }
    default:
      throw Error('La funció GH2 no es pot avaluar.')
  }
}
export function mapperFunctions(o) {
  const fs = child(o, 'Functions')
  if (!fs) throw Error('El mapper GH2 no conté cap funció.')
  return children(fs, 'i').map((n) => {
    const name = item(n, 'UserName'),
      grips = children(child(child(n, 'Arguments'), 'args'), 'i+').map((g) => item(g, 'State')),
      samples = grips.flat()
    if (name === 'Cosine' && grips.length === 2 && samples.length === 4 && samples.every(Number.isFinite)) {
      const [[x,y],[u,v]] = grips
      const d = Math.abs(u-x) < 1e-64 ? 0 : Math.PI/(u-x)
      return descriptor('cosine',{a:d ? (y-v)/2 : 0, b:x*d, c:(y+v)/2, d})
    }
    if (name === 'Blend') return sampleCurve('blend', item(n, 'Interpolation'), samples)
    if (
      name === 'Conic' &&
      grips.length === 4 &&
      grips.every((p) => p.length === 2 && Math.abs(p[0] - p[1]) < 1e-12)
    )
      return descriptor('identity')
    throw Error('El mapper GH2 conté una funció sense conversió: ' + (name || '?') + '.')
  })
}
const trig = (type, [a, d, b, c, e]) => {
  ;[a, b, c, d, e ?? 0].forEach(finite)
  return descriptor(type, { a, b, c, d, e: e ?? 0 })
}
export const functionOps = {
  gh2HyperbolaFunction:([a,b,c,d])=>[descriptor('hyperbola',{a:finite(a),b:finite(b),c:finite(c),d:finite(d)})],
  gh2NoiseFunction:([ox,oy,frequency,amplitude,octaves,decay,angle])=>{
    const seed=angle?.radians??angle
    ;[ox,oy,frequency,amplitude,octaves,decay,seed].forEach(finite)
    const n=Math.max(1,Math.min(8,octaves)), d=Math.max(0,Math.min(1,decay))
    const weights=Array.from({length:Math.ceil(n)},(_,i)=>d**i)
    if(n%1)weights[weights.length-1]*=n%1
    const sum=weights.reduce((a,b)=>a+b,0)
    return [descriptor('noise',{ox,oy,frequency,amplitude,seed,roots:weights.map((_,i)=>i?noiseRoot(seed,5*i-2,5*i+2):0),weights:weights.map(v=>v/sum)})]
  },
  gh2LinearFunction: ([a, b]) => [descriptor('linear', { a: finite(a), b: finite(b) })],
  gh2SineFunction: ([a, d, b, e, c]) => [trig('sine', [a, d, b, c, e])],
  gh2CosineFunction: (args) => [trig('cosine', args)],
  gh2SincFunction: (args) => [trig('sinc', args)],
  gh2InterpolationFunction: ([points, mode]) => [
    sampleCurve('interpolation', mode, points.map((p) => p.p.slice(0, 2)).flat()),
  ],
  gh2TransitionFunction: ([a, b, weight]) => [descriptor('transition', { a, b, weight })],
  gh2GraphMapperComponent: ([v], p) => p.functions.map((f) => functionAt(f, v)),
}
export function graphPaper([b, domain, range, fs]) {
  domain ??= b?.x
  range ??= b?.y
  if (b?.gh2Type !== 'rectangle' || domain?.kind !== 'domain' || range?.kind !== 'domain' || !Array.isArray(fs))
    throw Error('Cal una regió de dibuix, els dominis i almenys una funció.')
  const dx = domain.max - domain.min,
    dy = range.max - range.min
  if (dx === 0 || dy === 0) throw Error('Els intervals del paper mil·limetrat són nuls.')
  const unitsX = b.x.max - b.x.min,
    unitsY = b.y.max - b.y.min
  const place = (x, y) =>
    b.plane.origin.map(
      (o, i) => o + b.plane.x[i] * (b.x.min + x * unitsX) + b.plane.y[i] * (b.y.min + y * unitsY),
    )
  const lines = [b],
    palette = ['#1c7ed6', '#e03131', '#0ca678', '#ae3ec9']
  // Grid intervals on the drawing plane. Darken the coordinate axes independently.
  for (const [axis,lo,hi] of [[0,domain.min,domain.max],[1,range.min,range.max]]) {
    const span=Math.abs(hi-lo), decade=10**Math.floor(Math.log10(span/12))
    const raw=span/(12*decade),step=decade*(raw<=1?1:raw<=2?2:raw<=5?5:10)
    for(let i=Math.ceil(Math.min(lo,hi)/step);i<=Math.floor(Math.max(lo,hi)/step);i++) {
      const t=(i*step-lo)/(hi-lo)
      if(t<1e-12||t>1-1e-12)continue
      lines.push({kind:'shape',op:'Line',args:axis?[place(0,t),place(1,t)]:[place(t,0),place(t,1)],plane:b.plane,previewColor:i===0?'#747b83':'#c4c9cf'})
    }
  }
  for (const [idx, f] of fs.entries()) {
    let part = [],
      prev
    const emit = () => {
      if (part.length > 1)
        lines.push({
          kind: 'shape',
          op: 'Polyline',
          args: [part],
          plane: b.plane,
          previewColor: palette[idx % palette.length],
        })
      part = []
    }
    for (let n = 0; n <= 320; n++) {
      const x = n / 320,
        y = (functionAt(f, domain.min + dx * x) - range.min) / dy
      if (!Number.isFinite(y)) {
        emit()
        prev = undefined
        continue
      }
      if (prev) {
        const [u, v] = prev,
          delta = y - v
        let t0 = 0,
          t1 = 1
        if (delta) {
          const a = -v / delta,
            b = (1 - v) / delta
          t0 = Math.max(0, Math.min(a, b))
          t1 = Math.min(1, Math.max(a, b))
        }
        if (t0 < t1 && !(delta === 0 && (y < 0 || y > 1))) {
          if (!part.length) part.push(place(u + t0 * (x - u), v + t0 * delta))
          part.push(place(u + t1 * (x - u), v + t1 * delta))
          if (t1 < 1) emit()
        } else emit()
      }
      prev = [x, y]
    }
    emit()
  }
  return [lines]
}
