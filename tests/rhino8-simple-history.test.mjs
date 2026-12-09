import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import rhino from 'rhino3dm'
import {Model} from '../src/model.js'
import {at} from '../src/cad-nurbs-archive.js'
import {planeReflection} from '../src/cad-native-copy-extrusion.js'
import {nativeHistoryStatus,nativeNurbsRecords,assertPreservedNativeHistory} from '../src/cad-nurbs-history3dm.js'

test('Mirror recognition accepts an offset plane reflection, not an inversion, shear or glide',()=>{
  const matrix=[-1,0,0,6,0,1,0,0,0,0,1,0,0,0,0,1]
  near(planeReflection(matrix).origin,[3,0,0])
  for (const [index,value] of [[5,-1],[1,.1],[7,2],[15,0]]) {
    const bad=matrix.slice()
    bad[index]=value
    assert.equal(planeReflection(bad),null)
  }
})

const input=process.env.TRACA_RHINO8_SIMPLE_INPUT
const exchange=process.env.TRACA_RHINO8_SIMPLE_EXCHANGE
const variants=process.env.TRACA_RHINO8_SIMPLE_VARIANTS
const solids=process.env.TRACA_RHINO8_SIMPLE_SOLIDS
const k= input || variants || solids ? await rhino() : null
function near(actual,expected){actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-8))}
function bbox(model,id){
  return model.withObject(id,(g,_,keep)=>{
    const b=keep(g.getBoundingBox(true))
    return [...b.min,...b.max]
  })
}
function raw(bytes){
  for(let i=32;i<bytes.length;){
    const t=at(bytes,i)
    if(t.t===0x10000026)return Buffer.from(bytes.subarray(t.start,at(bytes,t.start).end))
    i=t.end
  }
  throw Error('missing history table')
}
const sha=b=>createHash('sha256').update(b).digest('hex')

if(exchange)mkdirSync(exchange,{recursive:true})
for(const [name,cmd,dir,file,before,caps] of [
  ['Mirror','Mirror',input,'Mirror-Rhino8.3dm',[-5,1,0,-2,4,0]],
  ['ExtrudeCrv','ExtrudeCrv',input,'ExtrudeCrv-native.3dm',[0,0,0,4,3,4],0],
  ['MirrorPolyline','Mirror',variants,'MirrorPolyline-native.3dm',[-3,1,0,0,4,0]],
  ['MirrorCurve','Mirror',variants,'MirrorCurve-native.3dm',[-3,1,0,0,5,0]],
  ['ExtrudeOpen','ExtrudeCrv',variants,'ExtrudeOpen-native.3dm',[0,0,0,4,3,4],0],
  ['ExtrudeSolid','ExtrudeCrv',variants,'ExtrudeSolid-native.3dm',[0,0,0,4,3,4],2],
  ['ExtrudeBoth','ExtrudeCrv',variants,'ExtrudeBoth-native.3dm',[0,0,-4,4,3,4],2],
  ['MirrorBrep','Mirror',solids,'MirrorBrep-native.3dm',[-3,1,0,0,4,3]],
  ['ExtrudeCircle','ExtrudeCrv',solids,'ExtrudeCircle-native.3dm',[-3,-3,-4,3,3,4],2],
  ['ExtrudeNurbsClamped','ExtrudeCrv',solids,'ExtrudeNurbsClamped-native.3dm',[-1,0,0,4.5,13/3,4],2],
]){
  test(name+' real Rhino v8 sample recalculates through Traça, preserves the exact row and reopens',
       {skip:!dir},t=>{
    const bytes=readFileSync(join(dir,file))
    const [decoded]=nativeNurbsRecords(bytes)
    const link=decoded.record, model=new Model(k)
    t.after(()=>model.dispose())
    assert.equal(link.cmd,cmd)
    model.load(bytes)
    assert.equal(nativeHistoryStatus(model,bytes).recalculable,1)
    const checkShape=()=>model.withObject(link.output,g=>{
      if(caps!==undefined) assert.equal(g.capCount,caps)
      if(name==='MirrorBrep') {
        assert.ok(g instanceof k.Brep && g.isSolid && g.isManifold)
        const edges=g.edges()
        try { assert.equal(edges.count,12) } finally { edges.delete() }
      }
    })
    near(bbox(model,link.output),before)
    checkShape()
    const move=()=>model.change(()=>model.modify('Move',link.inputs,[[0,0,0],[0,0,2]],link.axes))
    const shifted=n=>before.map((v,i)=>v+(i%3===2?n:0))
    move()
    near(bbox(model,link.output),shifted(2))
    checkShape()
    const saved=model.bytes()
    assert.equal(sha(raw(saved)),sha(raw(bytes)))
    model.load(saved)
    near(bbox(model,link.output),shifted(2))
    checkShape()
    assert.equal(nativeHistoryStatus(model,saved).recalculable,1)
    if(exchange){
      writeFileSync(join(exchange,name+'.3dm'),saved,{flag:'wx'})
      writeFileSync(join(exchange,name+'.json'),JSON.stringify(link),{flag:'wx'})
    }
    const returned=dir===solids ? process.env.TRACA_RHINO8_SIMPLE_SOLIDS_RETURN : dir===variants ? process.env.TRACA_RHINO8_SIMPLE_VARIANTS_RETURN : process.env.TRACA_RHINO8_SIMPLE_RETURN
    if(returned){
      const out=readFileSync(join(returned,name+'-rhino.3dm'))
      const [next]=nativeNurbsRecords(out)
      assert.equal(next.record.nativeId,link.nativeId)
      assert.deepEqual(next.record.inputs,link.inputs)
      assert.equal(next.record.output,link.output)
      model.load(out)
      assert.equal(nativeHistoryStatus(model,out).recalculable,1)
      near(bbox(model,link.output),shifted(4))
      move()
      near(bbox(model,link.output),shifted(6))
      checkShape()
    }
    // A native command row that points to deleted geometry is opaque even
    // when an external editor preserved stale Traça document strings.
    const tampered=k.File3dm.fromByteArray(saved), objects=tampered.objects()
    try{
      objects.delete(link.inputs[0])
      const bad=tampered.toByteArray()
      model.load(bad)
      const status=nativeHistoryStatus(model,bad)
      assert.equal(status.recalculable,0)
      assert.equal(status.preservedOnly,1)
      assertPreservedNativeHistory(status,model.bytes())
    }finally{tampered.delete()}
  })
}

test('A true periodic Rhino profile stays preserved, even when its native record fields are recognized',
  {skip:!solids}, t=>{
    const model=new Model(k)
    t.after(()=>model.dispose())
    const original=readFileSync(join(solids,'ExtrudeNurbs-native.3dm'))
    model.load(original)
    assert.equal(nativeNurbsRecords(original)[0].record.cmd,'ExtrudeCrv')
    const report=nativeHistoryStatus(model,original)
    assert.equal(report.recalculable,0)
    assert.equal(report.preservedOnly,1)
    model.make('Line',[[0,0,10],[4,4,10]])
    assertPreservedNativeHistory(report,model.bytes())
  })
