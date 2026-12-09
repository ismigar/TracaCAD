import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import rhino from 'rhino3dm'
import { Model } from '../src/model.js'
import { CommandLine } from '../src/commands.js'
import { executeSurface17 } from '../src/cad-surface17.js'
import { executeSurfaceEdit } from '../src/cad-surface-edit.js'
import { executeNurbsSymmetry } from '../src/cad-nurbs-symmetry.js'
import { assertPreservedNativeHistory, nativeHistoryStatus, nativeNurbsRecords } from '../src/cad-nurbs-history3dm.js'

const r=await rhino()
const axes={origin:[0,0,0],x:[1,0,0],y:[0,1,0],n:[0,0,1]}
const shift=[0,0,2]
const out=process.env.TRACA_RHINO8_PROOF_OUT
const incoming=process.env.TRACA_RHINO8_PROOF_RETURN
const packaged=process.env.TRACA_RHINO8_PROOF_PACKAGED
if(out)mkdirSync(out,{recursive:false})
const records=bytes=>nativeNurbsRecords(bytes).map(({record})=>record)
// A native Symmetry plane can move with the input while keeping record identity.
function identity(record) {
  const {cmd,output,inputs,nativeId,args}=record
  return {cmd,output,inputs,nativeId,args:cmd==="Symmetry"?args.slice(0,3):args}
}
function verifyIdentity(bytes,record) {
  assert.deepEqual(records(bytes).map(identity),[identity(record)])
}
function measure(m,id,kind) {
  return m.withObject(id,(g,_,t)=>{
    assert.ok(g.isValid)
    if(kind==='curve')return [g.pointAtStart,g.pointAt((g.domain[0]+g.domain[1])/2),g.pointAtEnd]
    const surface=g instanceof r.Surface?g:t(t(g.faces()).get(0))
    const [u0,u1]=surface.domain(0), [v0,v1]=surface.domain(1)
    return [[u0,v0],[u0,v1],[u1,v0],[u1,v1]].map(([u,v])=>surface.pointAt(u,v))
      .sort((a,b)=>a[1]-b[1]||a[0]-b[0]||a[2]-b[2])
  })
}
function near(actual,expected) {
  assert.equal(actual.length,expected.length)
  actual.forEach((v,i)=>Array.isArray(v)?near(v,expected[i]):
    assert.ok(Number.isFinite(v)&&Math.abs(v-expected[i])<1e-6, JSON.stringify({actual,expected})))
}
function translate(m,id) {
  m.change(()=>m.modify('Move',[id],[[0,0,0],shift],axes))
}
const expectedBefore={
  LoftStraight:[[0,0,0],[9,0,0],[0,5,0],[9,5,0]],
  ExtractIsoV:[[3,0,0],[3,3,0],[3,6,0]],
  SymmetrySmooth:[[0,0,0],[-3,1.625,0],[-6,4,0]],
}
function expectedAfter(name, before, z) {
  return before.map(([x,y,a])=>[x,y,a+(name==='LoftStraight'&&y===0?0:z)])
}
const liveCases=process.env.TRACA_RHINO8_PROOF_CASES?.split(',') ?? Object.keys(expectedBefore)
assert.ok(liveCases.length>0&&liveCases.every(name=>Object.hasOwn(expectedBefore,name)))

function run(t, name, cmd, kind, generate) {
  const m=new Model(r), reloaded=new Model(r)
  t.after(()=>m.dispose())
  t.after(()=>reloaded.dispose())
  const {input,child}=generate(m)
  const original=m.bytes()
  const [rec]=records(original)
  assert.equal(rec.cmd,cmd)
  assert.ok(rec.inputs.includes(input))
  assert.equal(rec.output,child)
  reloaded.load(original)
  const start=measure(reloaded,child,kind)
  assert.equal(nativeHistoryStatus(reloaded,original).recalculable,1)
  translate(reloaded,input)
  const expected=measure(reloaded,child,kind)
  near(start,expectedBefore[name])
  near(expected,expectedAfter(name,start,2))
  const saved=reloaded.bytes()
  verifyIdentity(saved,rec)
  reloaded.load(saved)
  near(measure(reloaded,child,kind),expected)
  const manifest={name,cmd,input,child,kind,shift,before:start,rhinoExpected:expected,record:rec}
  if(out){
    writeFileSync(join(out,name+'.3dm'),original,{flag:'wx'})
    writeFileSync(join(out,name+'.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
  }
  if(packaged){
    // Use the fixture identity from the same run that supplied the app input.
    assert.ok(out===undefined,'Validate packaged output in a separate invocation')
    const fixtureDir=process.env.TRACA_RHINO8_PROOF_INPUT
    assert.ok(fixtureDir,'Provide the saved fixture manifest and original 3DM')
    const fixture=JSON.parse(readFileSync(join(fixtureDir,name+'.json'),'utf8'))
    const baseline=readFileSync(join(fixtureDir,name+'.3dm'))
    const bytes=readFileSync(join(packaged,name+'.3dm'))
    verifyIdentity(baseline,fixture.record)
    verifyIdentity(bytes,fixture.record)
    reloaded.load(baseline)
    const count=reloaded.entries().length
    reloaded.load(bytes)
    assert.equal(reloaded.entries().length,count+1)
    assert.equal(nativeHistoryStatus(reloaded,bytes).recalculable,1)
    near(measure(reloaded,fixture.child,kind),fixture.before)
  }
  if(incoming&&liveCases.includes(name)){
    const fromRhino=readFileSync(join(incoming,name+'-Rhino8.3dm'))
    const fixtureDir=process.env.TRACA_RHINO8_PROOF_INPUT
    assert.ok(fixtureDir,'Provide the fixture manifest used in Rhino')
    const fixture=JSON.parse(readFileSync(join(fixtureDir,name+'.json'),'utf8'))
    verifyIdentity(fromRhino,fixture.record)
    reloaded.load(fromRhino)
    assert.equal(nativeHistoryStatus(reloaded,fromRhino).recalculable,1)
    near(measure(reloaded,fixture.child,kind),fixture.rhinoExpected)
    translate(reloaded,fixture.input)
    near(measure(reloaded,fixture.child,kind),expectedAfter(name,fixture.rhinoExpected,2))
    const result=reloaded.bytes()
    verifyIdentity(result,fixture.record)
    reloaded.load(result)
    near(measure(reloaded,fixture.child,kind),expectedAfter(name,fixture.rhinoExpected,2))
    writeFileSync(join(incoming,name+'-Traça-return.3dm'),result,{flag:'wx'})
  }
}
test('Straight Loft between two open profiles: retain its native record after the higher section moves',t=>{
  run(t,'LoftStraight','Loft','corners',m=>{
    const ids=[0,5].map((y,i)=>m.make('Curve',[[0,y,0],[3,y,i+1],[6,y,i+2],[9,y,0]]))
    m.recordHistory=true
    const [child]=m.change(()=>executeSurface17(m,'LoftSections',ids,[],axes,{style:'straight'}))
    return {input:ids[1],child}
  })
})
test('V isocurve of a single face: retain the native record and curve shape after editing the surface',t=>{
  run(t,'ExtractIsoV','ExtractIsoCurve','curve',m=>{
    let selection=[]
    const line=new CommandLine(m,null,{ids:()=>selection,view:()=> 'Top',select(v){selection=v},
      changed(v){selection=v},update(){},guide(){},log(){},notice(){}})
    line.input('Plane 0,0 8,6')
    const [input]=selection
    assert.ok(input)
    m.recordHistory=true
    const [child]=m.change(()=>executeSurfaceEdit(m,'ExtractIsoCurve',[input],['v',[3,1,0]],{},axes))
    return {input,child}
  })
})
test('Smooth Symmetry at the start of an open curve: the smooth reflected join follows the source',t=>{
  run(t,'SymmetrySmooth','Symmetry','curve',m=>{
    const input=m.make('Curve',[[0,0,0],[2,1,0],[4,3,0],[6,4,0]])
    m.recordHistory=true
    const {ids:[child]}=m.change(()=>executeNurbsSymmetry(m,'SymmetryCrv',[input],
      [{id:input,p:[0,0,0]},[0,0,0],[0,8,0]],axes,{continuity:'smooth'}))
    return {input,child}
  })
})

// Optional live control: Rhino creates and replays Mirror; Traça recognizes a supported reflection.
const mirror=process.env.TRACA_RHINO8_PROOF_MIRROR
if(out){
  const seed=new Model(r)
  try {
    const parent=seed.make('Line',[[2,1,0],[5,4,0]])
    writeFileSync(join(out,'MirrorSeed.3dm'),seed.bytes(),{flag:'wx'})
    writeFileSync(join(out,'MirrorSeed.json'),JSON.stringify({parent}),{flag:'wx'})
  }finally{seed.dispose()}
}
if(mirror)test('A native Rhino Mirror remains byte-identical through the packaged app, then recalculates in Rhino',t=>{
  const m=new Model(r)
  t.after(()=>m.dispose())
  const bytes=name=>readFileSync(join(mirror,name))
  const before=bytes('Mirror-Rhino8.3dm'), packed=bytes('Mirror-roundtrip.3dm')
  const after=bytes('Mirror-recalculated-Rhino8.3dm')
  const original=JSON.parse(bytes('MirrorSeed-result.json'))
  const receipt=JSON.parse(bytes('Mirror-roundtrip-result.json'))
  assert.ok(original.history&&receipt.history&&receipt.recalculated)
  assert.equal(original.rhino,receipt.rhino)
  assert.ok(receipt.rhino.startsWith('8.'))
  m.load(before)
  const report=nativeHistoryStatus(m,before)
  assert.equal(report.recalculable,1)
  assert.equal(report.preservedOnly,0)
  assert.equal(m.entries().length,2)
  near(measure(m,original.child,'curve'),[[-2,1,0],[-3.5,2.5,0],[-5,4,0]])
  assertPreservedNativeHistory(report,packed)
  m.load(packed)
  assert.equal(m.entries().length,3)
  assert.equal(nativeHistoryStatus(m,packed).recalculable,1)
  assert.equal(nativeHistoryStatus(m,packed).preservedOnly,0)
  near(measure(m,original.child,'curve'),[[-2,1,0],[-3.5,2.5,0],[-5,4,0]])
  m.load(after)
  assert.equal(m.entries().length,3)
  near(measure(m,original.parent,'curve'),[[2,1,2],[3.5,2.5,2],[5,4,2]])
  near(measure(m,original.child,'curve'),[[-2,1,2],[-3.5,2.5,2],[-5,4,2]])
})
