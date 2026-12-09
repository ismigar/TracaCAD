import { Model } from '../../src/model.js'
import { CommandLine } from '../../src/commands.js'

export const axes={x:[1,0,0],y:[0,1,0],n:[0,0,1]}

export function newLoft(r) {
  const model=new Model(r)
  const inputs=[0,5,10].map((y,i)=>model.make('Curve',[
    [0,y,0], [3,y,i+1], [6,y,3-i/2], [9,y,0],
  ]))
  let selection=[...inputs]
  const line=new CommandLine(model,null,{
    ids:()=>selection,view:()=> 'Top',select(v){selection=v},
    changed(v){selection=v},update(){},guide(){},log(){},notice(){},
  })
  model.recordHistory=true
  line.input('LoftSections')
  if(selection.length!==1||inputs.includes(selection[0])) {
    model.dispose()
    throw Error('Ha fallat la construcció del Loft sintètic.')
  }
  return {model,inputs,output:selection[0]}
}

export function midpoint(model,id) {
  const r=model.r
  return model.withObject(id,(g,_,t)=>{
    const surface=g instanceof r.Surface?g:t(t(g.faces()).get(0))
    return surface.pointAt(...[0,1].map(i=>surface.domain(i).reduce((a,b)=>a+b)/2))
  })
}
