import test from 'node:test'
import assert from 'node:assert/strict'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { assertPreservedNativeHistory,nativeHistoryStatus,nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'
import { at, chunk, merge, nested, short, uint, view } from '../src/cad-nurbs-archive.js'
import { axes, midpoint, newLoft } from './helpers/loft-3dm.mjs'

const r=await rhino()
const records=bytes=>nativeNurbsRecords(bytes).map(row=>row.record)

test('synthetic v8 Loft: changing the middle profile recalculates and survives opening only the exported 3DM', t=>{
  const {model,inputs,output}=newLoft(r)
  t.after(()=>model.dispose())
  const original=model.bytes(), [link]=records(original)
  assert.equal(new TextDecoder().decode(original.subarray(24,32)).trim(),'80')
  assert.deepEqual(link.inputs,inputs)
  assert.equal(link.output,output)
  const reopened=new Model(r)
  t.after(()=>reopened.dispose())
  reopened.load(original)
  const status=nativeHistoryStatus(reopened,original)
  assert.equal(status.recalculable,1)
  assert.equal(status.preservedOnly,0)
  const before=midpoint(reopened,output)
  reopened.change(()=>reopened.modify('Move',[inputs[1]],[[0,0,0],[0,0,3]],axes))
  const after=midpoint(reopened,output)
  assert.ok(after[2]>before[2]+2 && after[2]<before[2]+4)
  const updated=reopened.bytes()
  assert.deepEqual(records(updated),[link])
  reopened.load(updated)
  assert.deepEqual(midpoint(reopened,output),after)
})

test('no native records gives geometry mode',t=>{
  const model=new Model(r)
  t.after(()=>model.dispose())
  model.make('Line',[[0,0,0],[5,0,0]])
  assert.equal(nativeHistoryStatus(model,model.bytes()).state,'geometry')
})

// Use the synthetic link as a well-formed record with an unknown command
// revision. This creates a future-format case without including Rhino assets.
function unknownVersion(bytes) {
  let table,eof
  for(let p=32;p<bytes.length;){
    const c=at(bytes,p);p=c.end
    if(c.t===0x10000026)table=c
    if(c.t===0x7fff)eof=c
  }
  const row=at(bytes,table.start), cls=at(bytes,row.start), id=at(bytes,cls.start)
  const data=at(bytes,id.end), body=at(bytes,data.start)
  const c=at(bytes,body.start+44), p=at(bytes,c.end), fields=at(bytes,p.end)
  const rewritten=chunk(body.t,[
    bytes.subarray(body.start,body.start+24),uint(20991231),bytes.subarray(body.start+28,body.start+44),
    ...[c,p,fields].map(x=>nested(bytes.subarray(x.p,x.end))),
    bytes.subarray(fields.end,body.end-4),
  ])
  const cls2=chunk(cls.t,[nested(bytes.subarray(id.p,id.end)),nested(chunk(data.t,[nested(rewritten)])),nested(short(0x80027fff))])
  const h=chunk(table.t,[chunk(row.t,[nested(cls2)]),short(0xffffffff)])
  const tail=bytes.slice(eof.p)
  view(tail).setUint32(12,bytes.length+h.length-(table.end-table.p),true)
  return merge([bytes.subarray(0,table.p),h,bytes.subarray(table.end,eof.p),tail])
}

test('unknown native Loft revision is retained without claiming recalculation; data loss blocks save',t=>{
  const {model}=newLoft(r)
  t.after(()=>model.dispose())
  const original=unknownVersion(model.bytes())
  model.load(original)
  assert.equal(records(original).length,0)
  const report=nativeHistoryStatus(model,original)
  assert.equal(report.recalculable,0)
  assert.equal(report.preservedOnly,1)
  model.make('Line',[[0,0,0],[5,0,0]])
  assert.doesNotThrow(()=>assertPreservedNativeHistory(report,model.bytes()))
  const empty=new Model(r)
  t.after(()=>empty.dispose())
  assert.throws(()=>assertPreservedNativeHistory(report,empty.bytes()),/No es pot desar/)
})

test('a stale known record with a missing parent is protected, not called recalculable',t=>{
  const {model,inputs}=newLoft(r)
  t.after(()=>model.dispose())
  const original=model.bytes(), external=r.File3dm.fromByteArray(original)
  try {
    const objects=external.objects()
    try { objects.delete(inputs[0]) }
    finally { external.delete.call(objects) }
    const incomplete=external.toByteArray()
    assert.equal(records(incomplete).length,1)
    model.load(incomplete)
    const report=nativeHistoryStatus(model,incomplete)
    assert.equal(report.recalculable,0)
    assert.equal(report.preservedOnly,1)
    assert.throws(()=>assertPreservedNativeHistory(report,model.bytes()),/No es pot desar/)
  } finally { external.delete() }
})
