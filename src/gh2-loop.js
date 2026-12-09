// .NET String.GetHashCode on macOS uses Marvin over UTF-16 with a seed chosen per process.
const hashSeed=new Uint32Array(2)
globalThis.crypto.getRandomValues(hashSeed)
const rotate=(value,bits)=>(value<<bits)|(value>>>(32-bits))

export function textHash(value,seed=hashSeed) {
  let text
  if(typeof value==='string')text=value
  else if(value?.kind==='point')text=value.p.join(',')
  else if(typeof value==='number' && Number.isFinite(value))text=String(value)
  else throw Error('Aquest valor no té conversió a text per al resum de Grasshopper.')
  let [a,b]=seed
  function block(word) {
    a=(a+word)|0
    b^=a
    a=(rotate(a,20)+b)|0
    b=rotate(b,9)^a
    a=(rotate(a,27)+b)|0
    b=rotate(b,19)
  }
  let i=0
  for(;i+1<text.length;i+=2)block(text.charCodeAt(i)|(text.charCodeAt(i+1)<<16))
  block(i<text.length?text.charCodeAt(i)|0x800000:0x80)
  block(0)
  return a^b
}

// Single-input, item-access feedback and merged accumulation. Every initial item owns a distinct output path.
export function repeatCluster(source,repeats,iterate,work,limit) {
  if(!Number.isSafeInteger(repeats)||repeats<0)throw Error('El pin de repeticions necessita un enter positiu o zero.')
  const branches=[]
  let calls=0, index=0
  for(const initial of source.branches.flatMap(b=>b.items)){
    let value=initial
    const path=[index++],items=[]
    for(let i=0;i<repeats;i++){
      if(++calls>limit)throw Error('S’ha assolit el límit d’iteracions del clúster.')
      work.consume(1)
      const [output]=iterate([{branches:[{path,items:[value]}]}])
      const result=output.branches.flatMap(b=>b.items)
      if(!result.length)break
      if(result.length!==1)throw Error('El retorn del bucle ramifica les iteracions. Cal un únic element per pas.')
      value=result[0]
      items.push(value)
    }
    if(items.length)branches.push({path,items})
  }
  return [{branches}]
}

