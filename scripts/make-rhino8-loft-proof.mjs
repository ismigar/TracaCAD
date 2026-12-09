import path from 'node:path'
import fs from 'node:fs/promises'
import rhino from 'rhino3dm'
import { axes,midpoint,newLoft } from '../tests/helpers/loft-3dm.mjs'

const destination=process.argv[2]
if(!destination)throw Error('Ús: node scripts/make-rhino8-loft-proof.mjs <directori-nou>')
await fs.mkdir(destination)
const r=await rhino()
const {model,inputs,output}=newLoft(r)
try{
  const open=path.join(destination,'Traça - Loft inicial.3dm')
  await fs.writeFile(open,model.bytes(),{flag:'wx'})
  const initial=midpoint(model,output)
  model.change(()=>model.modify('Move',[inputs[1]],[[0,0,0],[0,0,3]],axes))
  const edited=path.join(destination,'Traça - Loft editat.3dm')
  await fs.writeFile(edited,model.bytes(),{flag:'wx'})
  console.log(JSON.stringify({open,edited,middleProfile:inputs[1],output,initial,afterTraça:midpoint(model,output)},null,2))
}finally{model.dispose()}
