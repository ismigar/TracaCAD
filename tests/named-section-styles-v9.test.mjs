import test from 'node:test'
import assert from 'node:assert/strict'
import { sameNamedStyles } from '../src/interop-3dm9.js'

test('named style verification ignores AppKit dictionary ordering but not identity, hatch or table order', () => {
  const scheme = [{ id:'id-a', name:'Tall A', style:{ width:3.75, color:'#915213', pattern:-2, hatchScale:2 } },
    { id:'id-b', name:'Tall B', style:{ width:1, color:null } }]
  const webkit = [{ style:{ hatchScale:2, pattern:-2, color:'#915213', width:3.75 }, name:'Tall A', id:'id-a' },
    { name:'Tall B', id:'id-b', style:{ color:null, width:1 } }]
  assert.ok(sameNamedStyles(scheme,webkit))
  assert.ok(!sameNamedStyles(scheme,[...webkit].reverse()))
  assert.ok(!sameNamedStyles(scheme,[{ ...webkit[0], id:'id-c' },webkit[1]]))
  assert.ok(!sameNamedStyles(scheme,[{ ...webkit[0], style:{...webkit[0].style, hatchScale:3} },webkit[1]]))
})
