import test from 'node:test'
import assert from 'node:assert/strict'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { V, planes } from '../src/math.js'
import { CommandLine } from '../src/commands.js'
import { planeFromAutoSelection } from '../src/cad-object-cplanes.js'
import { createPrimitive } from '../src/cad-primitives.js'

const r=await rhino()
const model=t=>{const m=new Model(r);t.after(()=>m.dispose());return m}
const near=(a,b)=>assert.ok(V.dist(a,b)<1e-8,JSON.stringify({a,b}))

test('selected Auto CPlane uses a selected planar curve and ignores a spatial curve',t=>{
  const m=model(t)
  const id=m.make('Polyline',[[0,0,10],[2,0,10],[2,2,12],[0,2,12],[0,0,10]])
  const frame=planeFromAutoSelection(m,id,planes.Top)
  near(frame.origin,[0,-5,5])
  near(frame.n,V.unit([0,-1,1]))
  near(V.cross(frame.x,frame.y),frame.n)
  const spatial=m.make('Polyline',[[0,0,0],[1,0,0],[1,1,1],[0,1,0]])
  assert.equal(planeFromAutoSelection(m,spatial,planes.Top),null)
})

test('selected Auto CPlane follows tangents on an open nonplanar face and respects face identity',t=>{
  const m=model(t)
  const id=createPrimitive(m,'FourPointSurface',[[0,0,0],[4,0,0],[4,4,4],[0,4,0]],planes.Top)
  const centre=planeFromAutoSelection(m,id,planes.Top)
  near(centre.origin,[2,2,1])
  near(centre.n,V.unit([-0.5,-0.5,1]))
  const picked=planeFromAutoSelection(m,id,planes.Top,{id,face:0,point:[1,1,.25]})
  near(picked.origin,[1,1,.25])
  near(picked.n,V.unit([-.25,-.25,1]))
  assert.equal(planeFromAutoSelection(m,id,planes.Top,{id,face:100,point:[0,0,0]}),null)
})

test('incremental X command moves one model unit in active CPlane X and is undoable',t=>{
  const m=model(t)
  const id=m.make('Line',[[0,1,2],[5,1,2]])
  let selected=[id]
  const line=new CommandLine(m,null,{
    view:()=> 'Right',ids:()=>selected,select(v){selected=v},changed(v){selected=v},
    pick(v){selected.push(v)},update(){},guide(){},log(){},notice(){},
  })
  line.input('MoveIncrementX')
  assert.deepEqual(selected,[id])
  near(m.withObject(id,g=>g.pointAtStart),[0,2,2])
  assert.equal(m.undoStack.length,1)
  m.undo()
  near(m.withObject(id,g=>g.pointAtStart),[0,1,2])
  selected=[]
  line.input('MoveIncrementX')
  assert.equal(line.current.collect,true)
  line.click([0,1,2],'Right',id)
  line.enter()
  near(m.withObject(id,g=>g.pointAtStart),[0,2,2])
})
