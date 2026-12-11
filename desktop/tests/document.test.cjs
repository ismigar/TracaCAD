const assert = require('node:assert/strict')
const test = require('node:test')
const { mkdtemp, readdir, readFile, rm, symlink, writeFile } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { attachedDocument, checkedPath, decodeArchive, readArchive, saveArchive } = require('../document.cjs')

// Only disk/IPC validation is tested here. --verify uses a real Rhino archive and the actual editor.
function example(suffix = 'synthetic') {
  return Buffer.from('3D Geometry File Format       80' + suffix, 'ascii')
}
async function temporary(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'traca-test-3dm-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('reads ordinary 3DM and only accepts a bounded 3DM IPC representation', async t => {
  const dir = await temporary(t)
  const file = path.join(dir, 'model.3DM')
  const bytes = example()
  await writeFile(file, bytes)
  assert.deepEqual((await readArchive(file)).bytes, bytes)
  assert.deepEqual(decodeArchive(bytes.toString('base64')), bytes)
  assert.throws(() => decodeArchive('Invalid !!'), /no és un 3DM/)
  assert.throws(() => decodeArchive(Buffer.from('not 3dm').toString('base64')), /3DM és invàlid/)
  assert.throws(() => checkedPath('relative.3dm'), /fitxer local/)
  assert.throws(() => checkedPath(path.join(dir, 'model.txt')), /fitxer local/)
  await assert.rejects(readArchive(path.join(dir, 'missing.3dm')), /No s’ha trobat/)
})

test('new save is atomic and never replaces an existing path without identity', async t => {
  const dir = await temporary(t), file = path.join(dir, 'new.3dm')
  await saveArchive(file, example('first'))
  await assert.rejects(saveArchive(file, example('second')), /No s’ha sobreescrit/)
  assert.deepEqual(await readFile(file), example('first'))
  assert.deepEqual(await readdir(dir), ['new.3dm'])
})

test('saved identity supports updates but blocks overwriting a file modified outside Traça', async t => {
  const dir = await temporary(t), file = path.join(dir, 'original.3dm')
  const first = await saveArchive(file, example('first'))
  const second = await saveArchive(file, example('current'), first)
  assert.notEqual(first.detail, second.detail)
  await writeFile(file, example('externally-modified'))
  await assert.rejects(saveArchive(file, example('lost-update'), second), /ha canviat fora de Traca CAD/)
  assert.deepEqual(await readFile(file), example('externally-modified'))
  assert.deepEqual(await readdir(dir), ['original.3dm'])
})

test('symlink cannot be read or replaced as an ordinary 3DM', { skip: process.platform === 'win32' }, async t => {
  const dir = await temporary(t), original = path.join(dir, 'original.3dm'), alias = path.join(dir, 'alias.3dm')
  const version = await saveArchive(original, example())
  await symlink(original, alias)
  await assert.rejects(readArchive(alias), /fitxer ordinari/)
  await assert.rejects(saveArchive(alias, example('other'), version), /fitxer ordinari/)
  assert.deepEqual(await readFile(original), example())
})

test('an unrelated same-name browser import must use Save As before attaching a file', () => {
  const previous = { file: '/old-project/model.3dm', generation: 1 }
  assert.equal(attachedDocument(previous, 1), previous)
  assert.equal(attachedDocument(previous, 2), null)
  assert.equal(attachedDocument(previous, undefined), null)
  assert.equal(attachedDocument(null, 1), null)
})
