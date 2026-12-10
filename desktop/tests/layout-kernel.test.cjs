const test = require('node:test')
const assert = require('node:assert/strict')
const { mkdtemp, writeFile, rm } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createLayoutKernel, requestForLayouts, resultForLayouts } = require('../layout-kernel.cjs')
const fixture = version => Buffer.concat([Buffer.from('3D Geometry File Format ' + String(version).padStart(8, ' ')),Buffer.alloc(64)])
const geometry = (version=80) => ({archive3dm:80,opennurbs:0,data:fixture(version).toString('base64')})
test('Linux layout accepts only fixed operations, actual 3DM v8 and bounded binary payload', () => {
  const request = requestForLayouts({operation:'layout-read',geometry:geometry(),path:'/not-an-argument'})
  assert.deepEqual(Object.keys(request),['operation','archive','count','payload'])
  assert.deepEqual(request.archive,fixture(80))
  assert.equal(request.count,0)
  assert.throws(()=>requestForLayouts({operation:'layout-purge',geometry:geometry()}), /no forma part/)
  assert.throws(()=>requestForLayouts({operation:'layout-read',geometry:geometry(90)}), /3DM v8/)
  assert.throws(()=>requestForLayouts({operation:'layout-read',geometry:geometry(),namedSectionStyles:true}), /no forma part/)
  assert.throws(()=>requestForLayouts({operation:'layout-write',geometry:geometry(),count:129,payload:'AAAA'}), /no són vàlides/)
  assert.throws(()=>requestForLayouts({operation:'layout-write',geometry:geometry(),count:1,payload:'abc!'}), /no són vàlides/)
  assert.deepEqual(requestForLayouts({operation:'layout-write',geometry:geometry(),count:1,payload:'AAAB'}).payload,Buffer.from([0,0,1]))
})
test('Native layout output is checked before modifying any document', async () => {
  const unavailable=createLayoutKernel(null)
  assert.equal(unavailable.available,false)
  await assert.rejects(unavailable.request({operation:'layout-read',geometry:geometry()}),/No hi ha ajudant/)
  assert.throws(()=>resultForLayouts('layout-write',fixture(90)), /no s’ha pogut desar/)
  assert.throws(()=>resultForLayouts('layout-read',Buffer.from('{"pages":[{}],"skipped":0}')), /no és vàlida/)
  assert.deepEqual(resultForLayouts('layout-read',Buffer.from('{"pages":[{"details":[]}],"skipped":0}')),{pages:[{details:[]}],skipped:0})
  assert.deepEqual(resultForLayouts('layout-signatures',Buffer.from('{"pages":["a"],"details":{}}')),{pages:['a'],details:{}})
})

test('Layout reads and saves are serialized without rejecting a second legitimate request', {skip: process.platform === 'win32'}, async t => {
  const temp=await mkdtemp(path.join(os.tmpdir(),'traca-layout-test-'))
  t.after(()=>rm(temp,{recursive:true,force:true}))
  const helper=path.join(temp,'helper')
  await writeFile(helper,"#!/bin/sh\ncat >/dev/null\nprintf '%s' '{\"pages\":[],\"skipped\":0}'\n",{mode:0o700})
  const kernel=createLayoutKernel(helper)
  const request = {operation:'layout-read',geometry:geometry()}
  const output=await Promise.all([kernel.request(request),kernel.request(request)])
  assert.deepEqual(output,[{pages:[],skipped:0},{pages:[],skipped:0}])
})

test('advanced layouts accept only v8 templates and exact UUID packets', () => {
  const page = '15cb40ac-3316-443a-bda0-6a36fa4cc001'
  const packet = text => Buffer.from(text).toString('base64')
  const template = {operation:'layout-import',geometry:geometry(),count:1,payload:packet(page),source:geometry().data}
  const parsed = requestForLayouts(template)
  assert.equal(parsed.payload.readUInt32LE(), fixture(80).length)
  assert.equal(parsed.payload.subarray(4,40).toString('ascii'), page)
  assert.throws(()=>requestForLayouts({...template,source:geometry(90).data}),/plantilla/)
  assert.throws(()=>requestForLayouts({...template,count:2}),/selecció/)
  assert.equal(requestForLayouts({...template,operation:'layout-export'}).payload.toString('ascii'),page)
  const move = {operation:'layout-change-space',geometry:geometry(),count:1,payload:packet('P'+page.repeat(4))}
  assert.equal(requestForLayouts(move).payload.length,145)
  assert.throws(()=>requestForLayouts({...move,payload:packet('X'+page.repeat(4))}),/canvi d’espai/)
  assert.throws(()=>requestForLayouts({...move,operation:'refresh-embedded-block'}),/no forma part/)
})

test('named style request preserves inherited color, and refuses malformed explicit color', () => {
  const {requestForNamedStyles} = require('../layout-kernel.cjs')
  const id='15cb40ac-3316-443a-bda0-6a36fa4cc001'
  const sample={operation:'section-styles-edit', geometry:{archive3dm:90,opennurbs:0,
    data:fixture(90).toString('base64')},id,width:3.75,color:null}
  const uncolored=requestForNamedStyles(sample)
  assert.equal(uncolored.payload.readDoubleLE(36),3.75)
  assert.deepEqual(uncolored.payload.subarray(44),Buffer.from([0,0,0,0]))
  const explicit=requestForNamedStyles({...sample,color:'#915213'})
  assert.deepEqual(explicit.payload.subarray(44),Buffer.from([1,0x91,0x52,0x13]))
  assert.throws(()=>requestForNamedStyles({...sample,color:'#invalid'}),/color/)
  assert.throws(()=>requestForNamedStyles({...sample,color:undefined}),/color/)
  const target='22222222-2222-2222-2222-222222222222'
  const created=requestForNamedStyles({...sample,action:'create',name:'Acabat d’obra'})
  assert.equal(created.payload.subarray(0,37).toString(),'+'+sample.id)
  assert.equal(created.payload.subarray(49).toString(),'Acabat d’obra')
  const assigned=requestForNamedStyles({...sample,action:'assign',target:'O',targets:[target]})
  assert.equal(assigned.payload.toString(),'='+sample.id+'O'+target)
  assert.throws(()=>requestForNamedStyles({...sample,action:'assign',target:'O',targets:[target,target]}),/destinacions/)
  assert.throws(()=>requestForNamedStyles({...sample,action:'assign',target:'L',targets:[target,sample.id]}),/destinacions/)
  assert.throws(()=>requestForNamedStyles({...sample,action:'create',name:'é'.repeat(65)}),/nom/)
})
