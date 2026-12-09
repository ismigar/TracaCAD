import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import rhino from 'rhino3dm'
import rhino9 from 'rhino3dm-v9'

import { Model } from '../src/model.js'
import { CommandLine } from '../src/commands.js'
import { executeTransform15 } from '../src/cad-transform-extra.js'
import { executeNurbsSymmetry } from '../src/cad-nurbs-symmetry.js'
import { executeSurfaceEdit } from '../src/cad-surface-edit.js'
import { executeClipping } from '../src/cad-clipping.js'
import { nativeHistoryStatus, nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'

const [r,k]=await Promise.all([rhino(),rhino9()])
const axes={origin:[0,0,0],x:[1,0,0],y:[0,1,0],n:[0,0,1]}
const named={origin:[0,10,0],x:[0,1,0],y:[0,0,1],n:[1,0,0]}
const args=(model,id,vector)=>model.change(()=>model.modify('Move',[id],[[0,0,0],vector],axes))
const points=(m,id)=>m.withObject(id,g=>[g.pointAtStart,g.pointAtEnd])
const bounds=(m,id)=>m.withObject(id,(g,_,t)=>{
  assert.ok(g.isValid)
  const b=t(g.getBoundingBox())
  return [b.min,b.max]
})
const approx=(a,b)=>a.forEach((v,i)=>Array.isArray(v)?approx(v,b[i]):assert.ok(Math.abs(v-b[i])<1e-8,JSON.stringify({a,b})))
const output=process.env.TRACA_3DM_MATRIX_OUT
if(output)mkdirSync(output,{recursive:true})

function verify(t,cmd,build,change,measure,expected){
  const first=new Model(r), second=new Model(r)
  first.subdKernel=k;second.subdKernel=k

  t.after(()=>first.dispose())
  t.after(()=>second.dispose())
  const {input,child}=build(first)
  const original=first.bytes()
  const [present]=nativeNurbsRecords(original)
  assert.equal(present.record.cmd,cmd)
  assert.equal(present.record.output,child)
  assert.ok(present.record.inputs.includes(input))
  second.load(original)
  const status=nativeHistoryStatus(second,original)
  assert.equal(status.recalculable,1)
  assert.equal(status.preservedOnly,0)
  const before=measure(second,child)
  const target=expected(before)
  change(second,input)
  approx(measure(second,child),target)
  const final=second.bytes()
  const [after]=nativeNurbsRecords(final)
  assert.equal(after.record.nativeId,present.record.nativeId)
  assert.equal(after.record.output,child)
  assert.deepEqual(after.record.inputs,present.record.inputs)
  second.load(final)
  approx(measure(second,child),target)
  if(output){
    writeFileSync(join(output,cmd+'.3dm'),original)
    writeFileSync(join(output,cmd+'-traca.3dm'),final)
    writeFileSync(join(output,cmd+'.json'),JSON.stringify({cmd,input,child,before,after:target,record:present.record},null,2))
  }
}

test('Copy RemapCPlane: source edit recalculates its transformed line and preserves native history in a single v8 3DM',t=>{
  verify(t,'RemapCPlane',m=>{
    const input=m.make('Line',[[0,0,0],[4,2,1]])
    m.recordHistory=true
    const [child]=m.change(()=>executeTransform15(m,'RemapCPlane',[input],[named],axes,{copy:'yes'}))
    return {input,child}
  },(m,id)=>args(m,id,[2,3,4]),points,before=>before.map(p=>[p[0]+4,p[1]+2,p[2]+3]))
})

test('Symmetry curve: editing the parent recalculates the mirrored curve while preserving the original native relation',t=>{
  verify(t,'Symmetry',m=>{
    const input=m.make('Curve',[[0,0,0],[2,1,0],[4,3,0],[6,4,0]])
    m.recordHistory=true
    const {ids:[child]}=m.change(()=>executeNurbsSymmetry(m,'SymmetryCrv',[input],
      [{id:input,p:[0,0,0]},[0,0,0],[0,8,0]],axes,{continuity:'position'}))
    return {input,child}
  },(m,id)=>args(m,id,[0,3,2]),points,before=>before.map(p=>[p[0],p[1]+3,p[2]+2]))
})

test('ExtractIsoCurve: a translated surface drives a fixed constant-parameter curve after reopening',t=>{
  verify(t,'ExtractIsoCurve',m=>{
    let selection=[]
    const line=new CommandLine(m,null,{ids:()=>selection,view:()=> 'Top',select(v){selection=v},
      changed(v){selection=v},update(){},guide(){},log(){},notice(){}})
    line.input('Plane 0,0 8,6')
    const [input]=selection
    assert.ok(input)
    m.recordHistory=true
    const [child]=m.change(()=>executeSurfaceEdit(m,'ExtractIsoCurve',[input],['u',[3,1,0]],{},axes))
    return {input,child}
  },(m,id)=>args(m,id,[0,0,2]),points,before=>before.map(p=>[p[0],p[1],p[2]+2]))
})

test('ExtractClippingSlices: moving a sphere updates the closed planar section and preserves its history',t=>{
  verify(t,'ExtractClippingSlices',m=>{
    const input=m.make('Sphere',[[0,0,0],5])
    const [clip]=m.change(()=>executeClipping(m,'ClippingPlane',[],[[-8,-8,1],[8,8,1]],axes,{},'Top',{}))
    m.recordHistory=true
    const {ids:[child]}=m.change(()=>executeClipping(m,'ExtractClippingSlices',
      [clip],[],axes,{thickness:0,location:'center',group:'no'},'Top',{}))
    return {input,child}
  },(m,id)=>args(m,id,[1,0,0]),bounds,before=>before.map(p=>[p[0]+1,p[1],p[2]]))
})
