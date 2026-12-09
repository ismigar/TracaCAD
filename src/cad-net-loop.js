export function regularLoop(net,edge){
  const incident=new Map()
  for(const e of net.edges.values())for(const v of [e.a,e.b]){
    if(!incident.has(v))incident.set(v,[])
    incident.get(v).push(e)
  }
  const result=[edge],seen=new Set(result)
  function follow(vertex){
    let e=edge
    for(;;) {
      const neighbors=incident.get(vertex),other=neighbors.filter(n=>n!==e&&!n.faces.some(f=>e.faces.includes(f)))
      if(!other.length) return
      if(other.length!==1 || neighbors.length!==4)throw Error('El bucle no és regular en aquest vèrtex SubD.')
      const next=other[0]
      if(seen.has(next))return
      seen.add(next);result.push(next);e=next;vertex=e.a===vertex?e.b:e.a
    }
  }
  follow(edge.a);follow(edge.b)
  return result
}
