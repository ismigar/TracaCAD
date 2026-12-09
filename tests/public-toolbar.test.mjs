import test from 'node:test'
import assert from 'node:assert/strict'
import pack from '../src/default-toolbars.json' with { type: 'json' }
import { isKnownCommand } from '../src/commands.js'
import { execFileSync } from 'node:child_process'
import { workspaceUiCommands } from '../src/public-workspace.js'
import { macTabs } from '../src/rhino-mac-toolbar.js'
test('all public toolbar buttons resolve to Traça CAD commands', () => {
  const ui = new Set(workspaceUiCommands)
  const cmds = new Map(pack.manifest.commands.map(c => [c.id,c.label]))
  for (const { id } of macTabs) assert.ok(pack.manifest.toolbars.find(b=>b.id===id))
  for (const { buttons } of pack.manifest.toolbars)
    for (const { left, right } of buttons) for(const key of [left,right].filter(Boolean)) assert.ok(ui.has(cmds.get(key)) || isKnownCommand(cmds.get(key)), key)
})

test('expanded workspace ships the full Traça ribbon and two-column modelling rail',()=>{
  execFileSync(process.execPath,['scripts/build-workspace-toolbars.mjs','--check'])
  assert.equal(macTabs.length,15)
  const bars=new Map(pack.manifest.toolbars.map(({id,buttons})=>[id,buttons]))
  assert.ok(bars.get('public-bar-0').length>=20)
  assert.ok(bars.get('public-main').length>=36)
  assert.equal(bars.get('public-main-1').length,bars.get('public-main-2').length)
  assert.deepEqual(bars.get('public-bar-0').slice(0,7).map(b=>b.left),['public-new','public-open','public-save','public-pageprint','public-cut','public-copytoclipboard','public-paste'])
  assert.equal(bars.get('public-bar-0').find(b=>b.left==='public-save').right,'public-saveas')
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
  assert.deepEqual(bars.get('public-main-1').map(s=>ids.get(s.left)),expected.filter((_,i)=>!(i%2)))
  assert.deepEqual(bars.get('public-main-2').map(s=>ids.get(s.left)),expected.filter((_,i)=>i%2))
  assert.equal(bars.get('public-main-traca').length,40)
})
