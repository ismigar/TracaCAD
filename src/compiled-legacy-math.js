import { evaluateFormula } from './compiled-expression.js'
import { formatText } from './compiled-format.js'
import { numericIndexOrder } from './compiled-list-order.js'
import { systemRandom } from './gh2-random-values.js'

export const randomGuid = '2ab17f9a-d852-4405-80e1-938c5e57e78d'

const operations = {
  Operator_Addition_OBSOLETE: 'Addition',
  Operator_Subtraction_OBSOLETE: 'Subtraction',
  Operator_Multiplication_OBSOLETE: 'Multiplication',
  Operator_Minimum: 'Minimum',
  Operator_Maximum: 'Maximum',
  Operator_Modulus: 'Modulus',
  Operator_Power: 'Power',
}
const int32 = n => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
const cartesian = value => value?.kind === 'point' || value?.kind === 'vector'
const coords = v => v.p ?? v.v
const withCoords = (kind, points) => kind === 'point' ? {kind,p:points} : {kind,v:points}
const name = value => value?.kind === 'vector' ? 'Vector' : value?.kind === 'point' ? 'Point' : 'Number'
const length = vector => Math.hypot(...vector.v)
const textValue = v => typeof v === 'boolean' ? (v ? 'True' : 'False') : cartesian(v) ? '{'+coords(v).join(', ')+'}' : String(v)
const textOrder = new Intl.Collator('en-US',{caseFirst:'upper'})

function scalar(value, work) {
  if (typeof value !== 'string') return typeof value === 'boolean' ? Number(value) : value
  const parsed = evaluateFormula(value,new Map(),false,work)
  if (typeof parsed === 'number' || typeof parsed === 'boolean') return Number(parsed)
  throw Error('Text could not be evaluated as an expression')
}

function extremes(a, b, context) {
  const values = [a,b].filter(v=>v!=null)
  if (!values.length) return [null,null]
  if (values.some(v=>typeof v==='string')) {
    if (values.some(v=>typeof v!=='string'))
      context.reportItemWarning?.('Since you are comparing text and non-text, all data will be treated as text')
    const [x,y=x] = values.map(textValue)
    return textOrder.compare(x,y)<=0 ? [x,y] : [y,x]
  }
  if (values.some(v=>!['number','boolean'].includes(typeof v) && v?.kind!=='vector')) {
    context.reportItemError?.('Only booleans, integers, numbers and vectors can be handled by this component')
    return [null,null]
  }
  const [x,y=x] = values
  if (x?.kind==='vector' || y?.kind==='vector') {
    if (x?.kind==='vector' && y?.kind==='vector') return length(x)<=length(y)?[x,y]:[y,x]
    context.reportItemError?.('Extremes can only be computed for data items of similar type')
    return [null,null]
  }
  const pair = +x<=+y ? [x,y] : [y,x]
  return typeof x===typeof y ? pair : pair.map(Number)
}

function binary(op, args, context, work, abort) {
  let [a,b] = args
  if (a==null || b==null || a?.kind==='domain' || b?.kind==='domain') return [null]
  if (a?.kind==='complex' || b?.kind==='complex') return [null]
  const integer = args.every((v,i)=>typeof v==='number' ? (context.scalarType(i,v)??int32(v)) : typeof v==='boolean' || typeof v==='string' && /^[+-]?\d+$/.test(v.trim()))
  try {
    a=scalar(a,work)
    b=scalar(b,work)
  } catch (e) {
    if(work.left<0) throw e
    context.reportItemError?.('Text could not be evaluated as an expression')
    return [null]
  }
  if (typeof a==='number' && typeof b==='number') {
    switch (op) {
      case 'Addition': return [a+b]
      case 'Subtraction': return [a-b]
      case 'Multiplication': return [a*b]
      case 'Minimum': return [Math.min(a,b)]
      case 'Maximum': return [Math.max(a,b)]
      case 'Modulus':
        if (integer && b===0) throw abort('Solution exception:Attempted to divide by zero.')
        if (integer && a===-2147483648 && b===-1)
          throw abort('Solution exception:Arithmetic operation resulted in an overflow.')
        return [a%b]
      case 'Power': return [a**b]
    }
  }
  if (cartesian(a) && cartesian(b)) {
    const u=coords(a), v=coords(b), bothVectors=a.kind==='vector' && b.kind==='vector'
    if (op==='Addition') return [withCoords(bothVectors?'vector':'point',u.map((x,i)=>x+v[i]))]
    if (op==='Subtraction') return [withCoords(a.kind==='point' && b.kind==='vector'?'point':'vector',u.map((x,i)=>x-v[i]))]
    if (bothVectors) {
      if (op==='Multiplication') return [u.reduce((sum,x,i)=>sum+x*v[i],0)]
      if (op==='Minimum') return [length(a)<=length(b)?a:b]
      if (op==='Maximum') return [length(a)>=length(b)?a:b]
    }
  }
  if (op==='Multiplication' && (cartesian(a) && typeof b==='number' || cartesian(b) && typeof a==='number')) {
    const [geometry,factor] = cartesian(a) ? [a,b] : [b,a]
    return [withCoords(geometry.kind,coords(geometry).map(x=>x*factor))]
  }
  if (op==='Power' && cartesian(a) && typeof b==='number')
    return [withCoords(a.kind,coords(a).map(x=>x**b))]
  const left=name(a),right=name(b)
  context.reportItemError?.(op+" isn't defined for "+(left===right?'two '+left+'s':'a '+left+' and a '+right))
  return [null]
}

function sequence(notation, count, initial, context, work, abort) {
  if (!notation.trim() || !initial.length) {
    context.reportItemError?.(notation.trim()?'Initial sequence may not be empty':'Notation cannot be empty')
    return []
  }
  const references = []
  const formula = notation.replace(/\[([^\[\]]+)\]/g, (_, reference) => {
    const offset = /^\s*N\s*-\s*(\d+)\s*$/.exec(reference)
    if (!offset || Number(offset[1])===0)
      throw abort('Solution exception:Sequence notation parser did not resolve correctly for: '+reference)
    references.push(Number(offset[1]))
    return 'term'+(references.length-1)
  })
  const values = initial.slice(0,count)
  while (values.length<count) {
    const vars = new Map(references.map((offset,i)=>['term'+i,{value:values.at(-offset)??0,integer:false}]))
    let result
    try { result=evaluateFormula(formula,vars,false,work) }
    catch(e) { if(work.left<0)throw e; result=0 }
    values.push(typeof result==='number'?result:0)
  }
  return values
}

function characters(count, alphabet, template, work, abort) {
  const result=[]
  for(let i=0;alphabet.length && i<count;i++) {
    let n=i+1,label=''
    do {
      n--
      label=alphabet[n%alphabet.length]+label
      n=Math.floor(n/alphabet.length)
      work.consume(1)
    } while(n)
    result.push(formatText([template,label],1,{
      reportItemError(message){throw abort('Solution exception:'+message)},
    },work)[0])
  }
  return result
}

export function legacyMath(spec, args, context, work, {gap,abort,roundEven}) {
  const [a,b,c,d]=args
  if (operations[spec.op]) return binary(operations[spec.op],args,context,work,abort)
  if (spec.op==='Component_Extremes') return extremes(a,b,context)
  if (spec.op==='Component_Tan_OBSOLETE') return [a==null?null:Math.tan(a)]
  if (spec.op==='Component_Factorial_OBSOLETE') {
    if (a==null || a<0) return [null]
    if (a>20) {
      context.reportItemError?.('Factorial resulted in mathematical overflow ('+a+'!)')
      return [null]
    }
    if (a>12) return [gap]
    let product=1
    for(let i=2;i<=a;i++)product*=i
    return [product]
  }
  if (spec.op==='Component_Jitter') {
    const random=systemRandom(c), count=a.length
    const radius=Math.max(0,Math.min(1,b))*count
    work.consume(count)
    if (!Number.isFinite(radius)) throw abort('Solution exception:Value was either too large or too small for an Int32.')
    const keys=a.map((_,i)=>{
      const min=roundEven(Math.max(0,i-radius)),max=roundEven(Math.min(count,i+radius))
      return random.integer(min,Math.max(min,max-1))
    })
    const order=numericIndexOrder(keys)
    return [order.map(i=>a[i]),order]
  }
  const count=Math.max(0,spec.op==='Component_CharSequence'?a:b)
  if (!Number.isSafeInteger(count) || count>150000) throw abort('El resultat supera els 150.000 elements.')
  work.consume(count)
  if (spec.op==='Component_Sequence') return [sequence(a,count,c,context,work,abort)]
  if (spec.op==='Component_CharSequence') return [characters(count,b,c,work,abort)]
  const random=systemRandom(c)
  const min=Math.min(a.min,a.max),max=Math.max(a.min,a.max)
  return [Array.from({length:count},()=>{
    const result=min+random.double()*(max-min)
    if (!d && !context.ghRandomIntegers) return result
    const rounded=roundEven(result)
    if (context.ghRandomIntegers && !int32(rounded)) throw abort('Solution exception:Value was either too large or too small for an Int32.')
    return rounded
  })]
}
