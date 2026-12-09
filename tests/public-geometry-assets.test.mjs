import test from 'node:test'
import assert from 'node:assert/strict'
import loadRhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { executeSubD } from '../src/cad-subd.js'
import { clippingState, executeClipping } from '../src/cad-clipping.js'
import { parsePAT, standardHatches, writePAT } from '../src/hatch-patterns.js'
import { planes } from '../src/math.js'
import { figurine } from '../src/gh2-figurines.js'
import { addGraphGeometry } from '../src/graph-geometry.js'

const r=await loadRhino()
const make = t => { const m=new Model(r); t.after(()=>m.dispose()); return m }

test('els 27 models SubD regenerats són sòlids i conserven les subdivisions al 3DM', t => {
  const m=make(t); const ids=[]
  for(let x=1;x<=3;x++)for(let y=1;y<=3;y++)for(let z=1;z<=3;z++){
    const [id]=m.change(()=>executeSubD(m,'SubDBox',[],[[0,0,0],[4,5,0],-2],planes.Top,[x,y,z]))
    ids.push([id,2*(x*y+y*z+z*x)])
  }
  m.load(m.bytes())
  for(const [id,faces] of ids)m.withObject(id, g=>{
    assert.ok(g instanceof r.SubD && g.isValid && g.isSolid)
    assert.equal(g.faceCount,faces)
  })
})

test('el retall sintètic s’orienta al pla i persisteix després de reobrir',t=>{
  const m=make(t)
  const [id]=m.change(()=>executeClipping(m,'ClippingPlane',[],[[2,3,4],[12,7,4]],planes.Top,{},'Top',null,null))
  m.load(m.bytes())
  const [clip]=clippingState(m,'Top')
  assert.equal(clip.id,id)
  assert.ok(clip.normal.every((x,j)=>Math.abs(x-[0,0,1][j])<1e-10))
})

test('els patrons oberts són exportables a PAT sense canviar les línies',()=>{
  const patterns=standardHatches.filter(p=>p.fill===1)
  assert.equal(patterns.length,8)
  const reopened=parsePAT(writePAT(patterns))
  assert.deepEqual(reopened.map(p=>p.name),patterns.map(p=>p.name))
  for(let i=0;i<patterns.length;i++) {
    assert.equal(reopened[i].lines.length,patterns[i].lines.length)
    for(let j=0;j<patterns[i].lines.length;j++)
      assert.ok(reopened[i].lines[j].every((v,k)=>Math.abs(v-patterns[i].lines[j][k])<1e-10))
  }
})

test('les figures de Traça donen geometria vàlida, inclosa la silueta amb cadira',t=>{
  const m=make(t)
  for(const name of ['Stander','Wheelchair','Pupil']){
    const [shape,reference]=figurine([{p:[1,2,3]},name],{modelUnitSystem:4})
    assert.equal(reference.op,'Circle')
    const id=addGraphGeometry(m,shape)
    m.withObject(id,g=>assert.ok(g instanceof r.Mesh&&g.isValid&&g.isClosed))
  }
})
