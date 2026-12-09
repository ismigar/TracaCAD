import test from 'node:test'
import assert from 'node:assert/strict'
import pack from '../src/default-toolbars.json' with { type: 'json' }
import { isKnownCommand } from '../src/commands.js'
import { macTabs } from '../src/rhino-mac-toolbar.js'
test('all public toolbar buttons resolve to Traça CAD commands', () => {
  const ui = new Set(['Export3dm9','ZoomIn','ZoomOut'])
  const cmds = new Map(pack.manifest.commands.map(c => [c.id,c.label]))
  for (const { id } of macTabs) assert.ok(pack.manifest.toolbars.find(b=>b.id===id))
  for (const { buttons } of pack.manifest.toolbars)
    for (const { left } of buttons) assert.ok(ui.has(cmds.get(left)) || isKnownCommand(cmds.get(left)), left)
})
