import { formatText } from './compiled-format.js'

const precedence = {
  or:1, xor:1, and:2, '=':3, '<>':3, '!=':3, '<':3, '>':3, '<=':3, '>=':3,
  '&':4, '+':5, '-':5, '*':6, '/':6, '%':6, '^':7,
}
const int32 = n => Number.isInteger(n) && n>=-2147483648 && n<=2147483647
const data = (value, integer=int32(value)) => ({value,integer})
const explicitNull = Symbol('expression null')

function ghText(value) {
  if (value==null || value===explicitNull) return ''
  if (typeof value==='boolean') return value?'True':'False'
  if (value.kind==='point'||value.kind==='vector') return '{'+(value.p||value.v).join(', ')+'}'
  return String(value)
}
function typeName(item) {
  const {value}=item
  if (typeof value==='number') return item.integer?'int':'double'
  if (typeof value==='boolean') return 'bool'
  return value?.kind || typeof value
}
function asNumber(item) {
  const v=item.value
  if(typeof v==='number')return item
  if(typeof v==='string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))
    return data(Number(v),/^[+-]?\d+$/.test(v.trim()) && int32(Number(v)))
  return null
}
function truth(v) {
  if (typeof v==='number')return v!==0
  return typeof v==='boolean' ? v : /^true$/i.test(ghText(v))
}
function binary(op,a,b) {
  const left=a.value,right=b.value, label={and:'Λ',or:'∨',xor:'⊕'}[op]??op
  if (left==null || left===explicitNull) throw Error('Left hand value of operator '+label+' is Null')
  if (right==null || right===explicitNull) throw Error('Right hand value of operator '+label+' is Null')
  if (op==='&') return data(ghText(left)+ghText(right))
  if (op==='xor' && a.integer && b.integer) return data((left ^ right)!==0)
  if (op==='and'||op==='or'||op==='xor')
    return data(op==='and'?truth(left)&&truth(right):op==='or'?truth(left)||truth(right):truth(left)!==truth(right))
  const x=asNumber(a),y=asNumber(b)
  if (['=','<>','!=','<','>','<=','>='].includes(op)) {
    const u=x&&y?x.value:left,v=x&&y?y.value:right
    return data({'=':u===v,'<>':u!==v,'!=':u!==v,'<':u<v,'>':u>v,'<=':u<=v,'>=':u>=v}[op])
  }
  if (!x || !y) throw Error('Operator '+label+' not defined for '+typeName(a)+' and '+typeName(b))
  const p=x.value,q=y.value
  if (q===0 && (op==='/'||op==='%')) throw Error('Division by zero')
  const result={'+':()=>p+q,'-':()=>p-q,'*':()=>p*q,'/':()=>p/q,'%':()=>p%q,'^':()=>p**q}[op]()
  return data(result,(op==='+'||op==='-')&&x.integer&&y.integer&&int32(result))
}

const unaryFunctions = {
  sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,
  sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,sqrt:Math.sqrt,exp:Math.exp,ln:Math.log,
  log10:Math.log10,abs:Math.abs,floor:Math.floor,ceiling:Math.ceil,int:Math.floor,
}
const functions = new Set([...Object.keys(unaryFunctions),'atan2','pow','log','min','max','mean','sum','round','if','format','length'])
function callFunction(key,args,work) {
  if(key==='if')return truth(args[0]?.value)?args[1]:args[2]
  if(key==='length')return data(ghText(args[0]?.value).length)
  if(key==='format') {
    const values=args.slice(1).map(a=>{
      const value=a.value
      return value===explicitNull?null:value?.kind==='point'||value?.kind==='vector'?ghText(value):value
    })
    return data(formatText([ghText(args[0]?.value),...values],1,{
      scalarType:index=>args[index]?.integer,
      reportItemError(message){throw Error(message)},
    },work,true)[0])
  }
  const numbers=args.map(asNumber)
  if(numbers.some(v=>!v))throw Error('Function '+key+' requires numbers')
  const [a,b]=numbers.map(v=>v.value)
  if(key==='round') {
    const digits=Math.max(0,Math.min(15,Math.round(b??0))),scale=10**digits
    const n=a*scale,floor=Math.floor(n)
    return data((n-floor===0.5 ? floor+(floor%2!==0) : Math.round(n))/scale,false)
  }
  if(key==='min'||key==='max') {
    return numbers.reduce((best,n)=>((key==='min'&&n.value<best.value)||(key==='max'&&n.value>best.value))?n:best)
  }
  if(key==='mean'||key==='sum') {
    const sum=numbers.reduce((total,x)=>total+x.value,0)
    return data(key==='mean'?sum/numbers.length:sum,false)
  }
  if(key==='pow')return data(a**b,false)
  if(key==='atan2')return data(Math.atan2(a,b),false)
  if(key==='log')return data(b===undefined?Math.log(a):Math.log(a)/Math.log(b),false)
  return data(unaryFunctions[key](a),['floor','ceiling','int'].includes(key)||key==='abs'&&numbers[0].integer)
}

export function evaluateFormula(source, vars, legacy, work) {
  const text=source.trim()
  if(text.length>4096)throw Error('L’expressió supera el límit de mida.')
  const tokens=[]
  const pattern=/\s*(?:(\d+(?:\.\d*)?|\.\d+)([eE][+-]?\d+)?|("(?:[^"\\]|\\.)*")|([\p{L}_][\p{L}_\p{N}]*)|(>=|<=|!=|<>|[-+*/%^(),!<>=&]))/uy
  const unexpected = symbol => { throw Error('Invalid expression: Unexpected symbol encountered ('+symbol+')') }
  for(let offset=0;offset<text.length;) {
    pattern.lastIndex=offset
    const m=pattern.exec(text)
    if(!m)unexpected(text.slice(offset).trimStart()[0]??'')
    work.consume(1)
    if(m[1])tokens.push({literal:data(Number(m[1]+(m[2]||'')),!m[2]&&!m[1].includes('.')&&int32(Number(m[1]))),raw:m[1]})
    else if(m[3])tokens.push({literal:data(JSON.parse(m[3])),raw:m[3]})
    else {
      const raw=m[4]??m[5], key=raw.toLowerCase()
      if (key==='&'&&text[pattern.lastIndex]==='&')unexpected('&')
      tokens.push({key:!legacy&&key==='mod'?'%':key,raw})
    }
    offset=pattern.lastIndex
  }
  let index=0
  const key=()=>tokens[index]?.key
  function parse(min,depth) {
    if(depth>64)throw Error('Expressió massa profunda.')
    const token=tokens[index++], id=token?.key
    let value
    if(token?.literal)value=token.literal
    else if(id==='(') {
      value=parse(0,depth+1)
      if(key()!==')')unexpected(tokens[index]?.raw??'')
      index++
    } else if(id==='+'||id==='-'||id==='not') {
      if(id==='not'&&key()==='(') {
        index++
        value=data(!truth(parse(0,depth+1).value))
        if(key()!==')')unexpected(tokens[index]?.raw??'')
        index++
      } else {
        const operand=parse(8,depth+1)
        if(id==='not')value=data(!truth(operand.value))
        else {
          const n=asNumber(operand)
          if(!n)throw Error('Operator '+id+' not defined for '+typeName(operand))
          value=data(id==='-'?-n.value:n.value,n.integer)
        }
      }
    } else if(id===')'||id===','||id==='!'||!token||Object.hasOwn(precedence,id)) {
      unexpected(id==='and'?'Λ':id??'')
    } else if(functions.has(id)&&key()==='(') {
      const args=[]
      index++
      do {
        args.push(parse(0,depth+1))
        if(key()!==',')break
        index++
      }while(true)
      if(key()!==')')unexpected(tokens[index]?.raw??'')
      index++
      value=callFunction(id,args,work)
    } else if(vars.has(id))value=vars.get(id)
    else if(id==='true'||id==='false')value=data(id==='true')
    else if(id==='null')value=data(explicitNull)
    else if(id==='nan')value=data(NaN,false)
    else if(id==='pi'||id==='e')value=data(id==='pi'?Math.PI:Math.E,false)
    else throw Error('Unknown variable encountered: '+token.raw)
    while(Object.hasOwn(precedence,key())&&precedence[key()]>=min) {
      const op=tokens[index++].key
      value=binary(op,value,parse(precedence[op]+1,depth+1))
    }
    return value
  }
  const result=parse(0,0)
  if(index<tokens.length)throw Error('A number of tokens could not be evaluated: {'+tokens.slice(index).map(t=>t.raw).join(', ')+'}')
  return result.value
}

export function expressionValue(spec,args,context,work) {
  const mode=spec.expressionMode
  const stored=mode==='stored'||mode==='storedLegacy'
  const source=stored?context.ghExpression??(mode==='stored'?'Format("{0}, {1}", x, y)':''):args[0]
  if (typeof source!=='string' || !source.trim()) return null
  const values=(stored?args:args.slice(1)).map(v=>v?.kind==='vector'?{kind:'point',p:v.v}:v??null)
  const names=(context.ghVariablePorts?.inputs?.map(p=>p.nickname)??context.ghLegacyExpressionNames??spec.nicknames).slice(stored?0:1)
  const vars=new Map(names.map((name,i)=>[name.toLowerCase(),data(mode==='massLegacy'?null:values[i],context.scalarType?.(i+(stored?0:1),values[i])??int32(values[i]))]))
  const numeric=mode==='numericLegacy'
  const modern=mode==='stored'||mode==='evaluate'
  const shown=modern?names.join(', '):values.map(ghText).join(numeric?',':', ')
  const label=mode==='evalLegacy'||mode==='massLegacy'?'Expression generated an error: ':
    numeric?'Equation generated an error for ('+shown+'): ':
    'Expression generated an error for ('+(modern?'':' ')+shown+'): '
  try {
    const answer=evaluateFormula(source,vars,mode==='evalLegacy'||mode==='massLegacy'||numeric,work)
    if (numeric&&typeof answer!=='number') {
      context.reportItemError?.('Equation failed to return a number for: '+(values.length===1?shown:'('+shown+')'))
      return null
    }
    if (answer==null || answer===explicitNull) {
      if (mode==='massLegacy') context.reportItemError?.('Expression returned a NULL value')
      else context.reportItemWarning?.(modern?'Expression failed to return a value for: '+shown:
        'Equation failed to return a value for:  '+shown)
      return null
    }
    return answer
  } catch(e) {
    context.reportItemError?.(label+e.message)
    return null
  }
}
