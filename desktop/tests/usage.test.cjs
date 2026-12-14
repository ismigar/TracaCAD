const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createUsage, installUsage } = require('../usage.cjs')

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'traca-usage-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const events = []
  let time = Date.UTC(2026, 11, 14)
  const options = {
    directory, platform: 'linux', version: '2.160.3', now: () => new Date(time),
    send: async (url, request) => {
      events.push({ url, ...request, body: JSON.parse(request.body) })
      return { ok: true }
    },
  }
  return { options, events, advance: ms => { time += ms } }
}

test('packaged opt-in only, daily deduplication and same-day change of version', async t => {
  assert.equal(installUsage({ isPackaged: false }, null, 'linux'), null)
  const { options, events, advance } = fixture(t)
  const first = createUsage(options)
  await first.report()
  assert.deepEqual(fs.readdirSync(options.directory), [])
  assert.equal(events.length, 0)
  await first.toggle()
  const launch = createUsage(options)
  await launch.report()
  assert.equal(events.length, 1)
  const { url, body, method, credentials, redirect } = events[0]
  assert.equal(url, 'https://gnosi-growth-dashboard.gnosi-ismigar-growth.workers.dev/api/usage/tracacad')
  assert.deepEqual([method, credentials, redirect], ['POST', 'omit', 'error'])
  assert.match(body.id, /^[a-f0-9-]{14}4[a-f0-9-]{21}$/)
  assert.deepEqual(body, { id: body.id, version: options.version, platform: 'linux', kind: 'start' })
  const updated = createUsage({ ...options, version: '2.160.4' })
  await updated.report()
  advance(86400000)
  await updated.checkActivity(true, 300)
  await updated.checkActivity(false, 0)
  assert.equal(events.length, 2)
  await updated.checkActivity(true, 299)
  assert.deepEqual(events.map(e => e.body.kind), ['start', 'update', 'active'])
  assert.ok(events.every(e => e.body.id === body.id))
  await updated.toggle()
  assert.equal(createUsage(options).enabled(), false)
  assert.deepEqual(fs.readdirSync(options.directory), [])
  await updated.toggle()
  assert.notEqual(events.at(-1).body.id, body.id)
})

test('failed sends are retried, cancellation prevents a late response restoring consent', async t => {
  const { options, advance } = fixture(t)
  const requests = []
  let finish
  const usage = createUsage({ ...options, send: (_, request) => {
    requests.push(request)
    return new Promise(resolve => { finish = resolve })
  } })
  const first = usage.toggle()
  await usage.report()
  finish({ ok: false })
  await first
  await usage.report()
  assert.equal(requests.length, 1)
  advance(60001)
  const second = usage.report()
  assert.equal(JSON.parse(requests[1].body).kind, 'start')
  usage.toggle()
  assert.equal(requests[1].signal.aborted, true)
  finish({ ok: true })
  await second
  assert.equal(createUsage(options).enabled(), false)
})

test('malformed local preference never enables sharing', async t => {
  const { options, events } = fixture(t)
  fs.writeFileSync(path.join(options.directory, 'usage-v1.json'), '{"enabled":true,"id":"my document"}')
  await createUsage(options).report()
  assert.deepEqual(events, [])
})
