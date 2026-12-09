// The two diagnostic components deliberately mutate a shared mesh. Retain only their graph-local inputs.
const sessions=new WeakMap()
export const debugMeshConsumer=type=>type==='gh2DebugUpperVertices'||type==='gh2DebugStackMesh'

export function debugMeshSession(graph) {
  const consumers=new Set(graph.nodes.filter(n=>debugMeshConsumer(n.type)).map(n=>n.id))
  if(!consumers.size)return null
  let state=sessions.get(graph)
  if(!state){state={sources:new Map(),nodes:new Map()};sessions.set(graph,state)}
  for(const link of graph.links)if(consumers.has(link.to)&&!state.sources.has(link.from))state.sources.set(link.from,new Map())
  const messages=new Map()
  return {
    messages,
    retain(id,outputs){
      const cache=state.sources.get(id)
      if(!cache)return outputs
      return outputs.map((t,out)=>({branches:t.branches.map(b=>({
        path:b.path,items:b.items.map((value,i)=>{
          if(value?.op!=='PolygonMesh')return value
          const key=[out,b.path.join(';'),i].join('/'),signature=JSON.stringify(value.args[0])
          const old=cache.get(key)
          if(old?.signature===signature)return old.value
          const retained={...value,args:[structuredClone(value.args[0])]}
          cache.set(key,{signature,value:retained})
          return retained
        }),
      }))}))
    },
    evaluate(node,inputs,links,duplicate,run){
      const signature=JSON.stringify([duplicate,links.map(l=>[l.from,l.out,l.input]),inputs.map(t=>t.branches.map(b=>[b.path,b.items.length]))])
      const values=inputs.flatMap(t=>t.branches.flatMap(b=>b.items))
      let previous=state.nodes.get(node)
      if(!previous || previous.signature!==signature || values.length!==previous.values.length || values.some((v,i)=>previous.values[i]!==v)){
        const notes=[]
        const out=run(!duplicate,detail=>notes.push(detail))
        previous={signature,values,out,notes}
        state.nodes.set(node,previous)
      }
      messages.set(node,previous.notes)
      return previous.out
    },
  }
}

