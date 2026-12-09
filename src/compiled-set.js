export const isCompiledSetGuid = () => false
const numericStorage = new WeakMap()
const doubleBits = new DataView(new ArrayBuffer(8))
const scalarType = value => value?.kind === 'setDouble' ? 'number'
  : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value
const scalar = value => value?.kind==='setDouble' ? value.value : value
const vector = value => value?.p || value?.v
const isNumber = value => ['number','integer','boolean'].includes(scalarType(value))
const normalize = n => Number(n.toFixed(9))
const supported = value => value==null || ['integer','number','boolean','string'].includes(scalarType(value)) ||
  ['point','vector','colour','complex','domain'].includes(value?.kind)
const typed = (value, double) => typeof value==='number' && Number.isInteger(value) && double
  ? {kind:'setDouble',value} : value

export function typedSetInput(tree, types) {
  return {branches: tree.branches.map(b=>{
    const carried = numericStorage.get(b.items)
    const saved = types?.[b.path.join(';')]
    return {...b,items:b.items.map((v,i)=>typed(v, carried?.[i] || saved?.[i]?.[0]==='d' && saved[i][1]===v))}
  })}
}

export function plainSetOutput(tree) {
  return {branches:tree.branches.map(b=>{
    const items=b.items.map(scalar)
    if (b.items.some(v=>v?.kind==='setDouble')) numericStorage.set(items,b.items.map(v=>v?.kind==='setDouble'))
    return {...b,items}
  })}
}

function key(v) {
  const shape=v?.kind
  if (shape==='colour') return 'colour:'+['a','r','g','b'].map(k=>v[k]).join(',')
  if (shape==='point'||shape==='vector') return shape+':'+vector(v).map(normalize).join(',')
  if (shape==='domain') return 'domain:'+normalize(v.min)+','+normalize(v.max)
  if (shape==='complex') return 'complex:'+normalize(v.real)+','+normalize(v.imag)
  const type=scalarType(v), value=scalar(v)
  return type+':'+(type==='number' ? normalize(value) : type==='string' ? value.normalize('NFC') : value)
}

function equal(a,b) {
  if (a?.kind===b?.kind && ['point','vector'].includes(a?.kind))
    return vector(a).every((n,i)=>Math.abs(n-vector(b)[i])<=1e-9)
  return key(a)===key(b)
}

function doubleHash(n) {
  doubleBits.setFloat64(0,normalize(n),true)
  return doubleBits.getInt32(0,true)^doubleBits.getInt32(4,true)
}

function bucket(v) {
  if (typeof v==='boolean') return Number(v)
  const type=scalarType(v)
  if (type==='integer') return v
  if (type==='number') return doubleHash(scalar(v))
  if (v?.kind==='point'||v?.kind==='vector') return vector(v).reduce((h,n)=>h^doubleHash(n),0)
  if (v?.kind==='domain') return doubleHash(v.min)^doubleHash(v.max)
  if (v?.kind==='complex') return doubleHash(v.real)^doubleHash(v.imag)
  if (v?.kind==='colour') return (v.a<<24)|(v.r<<16)|(v.g<<8)|v.b
  return key(v)
}

function distinct(list) {
  const set=new Map()
  for (const x of list) if (x!=null && !set.has(key(x))) set.set(key(x),x)
  return set
}
const filter = (items,set,keep) => items.filter(x=>x!=null && set.has(key(x))===keep)

function intersection(rows) {
  let prior=distinct(rows[0]??[])
  for (const next of rows.slice(1)) prior=distinct(filter(next,prior,true))
  const groups=new Map()
  for (const value of prior.values()) {
    const hash=bucket(value)
    if (!groups.has(hash)) groups.set(hash,[])
    groups.get(hash).push(value)
  }
  return [...groups.values()].flat()
}

function distanceText(a,b,work) {
  const x=String(a).normalize('NFC'), y=String(b).normalize('NFC')
  work.consume((x.length+1)*(y.length+1))
  let row=Array.from({length:y.length+1},(_,i)=>i)
  for (let i=1;i<=x.length;i++) {
    const next=[i]
    for (let j=1;j<=y.length;j++) {
      const cost=x[i-1]===y[j-1] ? 0 : x[i-1].toLowerCase()===y[j-1].toLowerCase() ? 0.5 : 1
      next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+cost)
    }
    row=next
  }
  return row[y.length]
}

function nearestDistance(a,b,work) {
  if (key(a)===key(b)) return 0
  if (vector(a) && vector(b)) return Math.hypot(...vector(a).map((n,i)=>n-vector(b)[i]))
  if (isNumber(a) && isNumber(b)) return Math.abs(Number(scalar(a))-Number(scalar(b)))
  if (isNumber(a) && typeof b==='string' && b.trim() && Number.isFinite(Number(b)))
    return Math.abs(Number(scalar(a))-Number(b))
  if (typeof a==='string' || typeof b==='string') return distanceText(scalar(a),scalar(b),work)
  return Infinity
}

function interpolate(values,t,p,roundEven) {
  const items=values.filter(x=>x!=null)
  if (items.length<2) {
    p.reportItemWarning?.('Calen dues dades per interpolar.')
    return [items[0]??null]
  }
  const i=Math.max(0,Math.min(1,t))*(items.length-1)
  const a=items[Math.floor(i)],b=items[Math.ceil(i)], f=i-Math.floor(i)
  const mix=(x,y)=>x+(y-x)*f
  if (items.every(isNumber)) {
    const v=mix(Number(scalar(a)),Number(scalar(b)))
    return [items.some(x=>scalarType(x)==='number') ? typed(v,true) : roundEven(v)]
  }
  if (items.every(x=>typeof x==='string')) return [null]
  if (items.every(x=>x?.kind===a?.kind) && ['point','vector'].includes(a?.kind)) {
    const field=a.kind==='point' ? 'p' : 'v'
    return [{kind:a.kind,[field]:a[field].map((x,k)=>mix(x,b[field][k]))}]
  }
  if (items.every(x=>x?.kind==='colour')) {
    return [{kind:'colour',...Object.fromEntries(['a','r','g','b'].map(k=>[k,roundEven(mix(a[k],b[k]))]))}]
  }
  p.reportItemError?.('La llista conté tipus que no es poden interpolar conjuntament.')
  return [null]
}

export function setValue(op,args,p,work,roundEven) {
  const [a,b,c]=args
  switch (op) {
    case 'Component_CreateSet':
    case 'Component_CreateSet_OBSOLETE': {
      const values=[], mapping=[], indices=new Map()
      for (const v of a) {
        if (v==null) {mapping.push(-1);continue}
        const k=key(v)
        if (!indices.has(k)) {indices.set(k,values.length);values.push(v)}
        mapping.push(indices.get(k))
      }
      return op.endsWith('OBSOLETE') ? [values] : [values,mapping]
    }
    case 'Component_SetUnion':
    case 'Component_SetUnion_OBSOLETE': return [[...distinct(args.flat()).values()]]
    case 'Component_SetIntersection': return [intersection(args.filter(x=>x.length))]
    case 'Component_SetIntersection_OBSOLETE': return [filter(b,distinct(a),true)]
    case 'Component_SetDifference': return [filter(a,distinct(b),false)]
    case 'Component_SetSymmetricDifference': return [[...filter(a,distinct(b),false),...filter(b,distinct(a),false)]]
    case 'Component_IsSubset': return [filter(b,distinct(a),false).length===0]
    case 'Component_IsDisjoint': return [filter(b,distinct(a),true).length===0]
    case 'Component_SetCarthesianProduct':
      if (a.length!==b.length) {p.reportItemError?.('Els dos conjunts han de tenir el mateix nombre d’elements.');return [[]]}
      return [a.map((v,i)=>[v,b[i]])]
    case 'Component_SetTripleMajority': {
      const A=distinct(a), B=distinct(b), C=distinct(c)
      return [[...distinct([...filter(b,A,true),...c.filter(x=>x!=null&&(A.has(key(x))||B.has(key(x))))]).values()]]
    }
    case 'Component_ReplaceSetMembers': {
      if (!c.length) return [filter(a,distinct(b),false)]
      if (b.includes(null)) {p.reportItemError?.('El patró de substitució conté un nul.');return []}
      if (b.length!==c.length) {p.reportItemError?.('Les llistes de cerca i substitució han de tenir la mateixa longitud.');return [[]]}
      const map=new Map()
      b.forEach((v,i)=>{const k=key(v);if(!map.has(k))map.set(k,c[i])})
      return [a.map(v=>{
        if (v?.kind==='point'||v?.kind==='vector') {
          work.consume(b.length)
          const i=b.findIndex(x=>equal(v,x))
          return i<0?v:c[i]
        }
        const k=key(v)
        return map.has(k)?map.get(k):v
      })]
    }
    case 'Component_SetMemberIndex': {
      const hits=a.flatMap((x,i)=>x!=null && equal(x,b) ? [i] : [])
      return [hits,hits.length]
    }
    case 'Component_RemoveConsecutive': {
      const values=[]
      let dropped=0
      for (const v of a) if (v!=null) {
        if (values.length && equal(values.at(-1),v)) dropped++
        else values.push(v)
      }
      if (b && values.length>1 && equal(values[0],values.at(-1))) {values.pop();dropped++}
      return [values,dropped]
    }
    case 'Component_FindNearest': {
      let best=Infinity,index=-1
      b.forEach((x,i)=>{
        if (x==null) return
        const score=nearestDistance(x,a,work)
        if (score<best) {best=score;index=i}
      })
      if (index<0) p.reportItemWarning?.('No s’ha trobat cap dada comparable.')
      return [index<0?null:b[index],index]
    }
    case 'Component_KeyMemberSearch': {
      if (a.length!==b.length) {p.reportItemError?.('Cada clau necessita un valor.');return [null]}
      const i=a.findIndex(v=>v!=null && equal(v,c))
      if (i<0) p.reportItemWarning?.('No s’ha trobat la clau.')
      return [i<0?null:b[i]]
    }
    case 'Component_InterpolateData': return interpolate(a,b,p,roundEven)
  }
}

export function setRow(s,rows,p,work) {
  const rawPositions=new Set(s.op==='Component_SetCarthesianProduct' ? [0,1] : [])
  if (s.op==='Component_ReplaceSetMembers') rawPositions.add(2)
  if (s.op==='Component_KeyMemberSearch') rawPositions.add(1)
  if (s.op==='Component_InterpolateData') rawPositions.add(0)
  return rows.map((row,i)=>{
    work.consume(row.length)
    if (rawPositions.has(i)) return row
    if (row.some(v=>!supported(v))) p.reportItemError?.('El tipus de dada no admet el comparador de conjunts.')
    return row.filter(supported)
  })
}
