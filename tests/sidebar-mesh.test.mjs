import test from 'node:test'
import assert from 'node:assert/strict'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { executeMeshFromBrep } from '../src/cad-mesh-from-brep.js'

test('the mesh button adds an editable mesh and keeps the original B-rep',async()=>{
  const r=await rhino()
  const m=new Model(r)
  const box=m.make('Box',[[0,0,0],[40,30,0],15])
  const [id]=m.change(()=>executeMeshFromBrep(m,'MeshFromBrep',[box]))
  assert.notEqual(id,box)
  assert.ok(m.entries().some(o=>o.id===box&&o.kind!=='Mesh'))
  m.withObject(id,(g,_,own)=>{
    assert.ok(g instanceof r.Mesh&&g.isValid&&g.isClosed)
    assert.equal(own(g.vertices()).count,8)
    assert.equal(own(g.faces()).count,12)
  })
  const line=m.make('Line',[[0,0,0],[10,10,0]])
  assert.throws(()=>m.change(()=>executeMeshFromBrep(m,'MeshFromBrep',[box,line])),/Selecciona superfícies/)
  assert.deepEqual(new Set(m.entries().map(o=>o.id)),new Set([box,id,line]))
})
