import test from 'node:test'
import assert from 'node:assert/strict'
import pack from '../src/default-toolbars.json' with { type: 'json' }
import { isKnownCommand } from '../src/commands.js'
import { execFileSync } from 'node:child_process'
import { workspaceUiCommands } from '../src/public-workspace.js'
import { principalOptions } from '../src/principal-options.js'
test('all public toolbar buttons resolve to Traça CAD commands', () => {
  const ui = new Set(workspaceUiCommands)
  const cmds = new Map(pack.manifest.commands.map(c => [c.id,c.label]))
  for (const { buttons } of pack.manifest.toolbars)
    for (const { left, right } of buttons) for(const key of [left,right].filter(Boolean)) assert.ok(ui.has(cmds.get(key)) || isKnownCommand(cmds.get(key)), key)
})

test('the bundled model toolbar is Principal and has no duplicates',()=>{
  execFileSync(process.execPath,['scripts/build-workspace-toolbars.mjs','--check'])
  assert.deepEqual(pack.manifest.toolbars.map(b=>b.id),['public-main'])
  assert.deepEqual(Object.keys(pack.layout.bars),['public-main'])
})

test('Principal exposes the observed Rhino 9 Mac sequence using the corresponding native Traça actions',()=>{
  const bars=new Map(pack.manifest.toolbars.map(({id,buttons})=>[id,buttons]))
  const ids=new Map(pack.manifest.commands.map(({id,label})=>[id,label]))
  const expected=[
    'CancelAndDeselect','Point','Polyline','Curve','Circle','Ellipse','ArcCenter','Rectangle',
    'Polygon','Fillet','EditPtOn','PointsOn','Plane','FilletSrf','Box','SolidUnion',
    'SubDBox','QuadRemesh','MeshBox','MeshFromBrep','Join','Explode','Trim','Split',
    'Group','Ungroup','TextObject','PushPull','Project','Dir','Move','Copy',
    'Rotate','Scale','Array','Align','FlowAlongSrf','Check','Block','HistoryOptions',
  ]
  const primary=bars.get('public-main')
  assert.deepEqual(primary.map(s=>ids.get(s.left)),expected)
  const alternates=primary.map(s=>ids.get(s.right))
  assert.equal(alternates[19],'ToNurbs')
  assert.equal(alternates[23],'SplitSurfaceIso')
  assert.equal(alternates[32],'Rotate3D')
  assert.equal(alternates[4],undefined)
})

test('the 31 context menus only dispatch locally recognized Traça commands',()=>{
  const groups=Object.values(principalOptions)
  assert.equal(groups.length,31)
  assert.equal(groups.flat().filter(x=>typeof x==='string').length,542)
  assert.equal(groups.flat().filter(x=>typeof x==='object').length,5)
  for(const rows of groups) for(const entry of rows){
    if(typeof entry==='string')assert.ok(isKnownCommand(entry),entry)
    else assert.ok(entry.unavailable)
  }
  assert.deepEqual(principalOptions.Circle.slice(0,3),['Circle','CircleDiameter','CircleThreePoint'])
})
