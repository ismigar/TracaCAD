import test from 'node:test'
import assert from 'node:assert/strict'
import pack from '../src/default-toolbars.json' with { type: 'json' }
import { isKnownCommand } from '../src/commands.js'
import { execFileSync } from 'node:child_process'
import { workspaceUiCommands } from '../src/public-workspace.js'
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

test('Principal exposes the published Rhino 9 sequence using the corresponding native Traça actions',()=>{
  const bars=new Map(pack.manifest.toolbars.map(({id,buttons})=>[id,buttons]))
  const ids=new Map(pack.manifest.commands.map(({id,label})=>[id,label]))
  const expected=[
    'CancelAndDeselect','Point','Polyline','Curve','Circle','Ellipse','Arc','Rectangle',
    'Polygon','Fillet','Plane','FilletSrf','Box','SolidUnion','Project','SubDBox',
    'MeshFromBrep','Join','Explode','Trim','Split','Group','Ungroup','EditPtOn',
    'PointsOn','TextObject','Move','Copy','Rotate','Scale','Dir','Array','Align',
    'FlowAlongSrf','PushPull','Check','Block','HistoryOptions',
  ]
  const primary=bars.get('public-main')
  assert.deepEqual(primary.map(s=>ids.get(s.left)),expected)
  const alternates=primary.map(s=>ids.get(s.right))
  assert.equal(alternates[16],'ToNurbs')
  assert.equal(alternates[20],'SplitSurfaceIso')
  assert.equal(alternates[28],'Rotate3D')
  assert.equal(alternates[4],undefined)
})
