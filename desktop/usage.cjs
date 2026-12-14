const { randomUUID } = require('node:crypto')
const { readFileSync, writeFileSync, renameSync, rmSync } = require('node:fs')
const path = require('node:path')
const labels = require('./usage.json')

const endpoint = 'https://gnosi-growth-dashboard.gnosi-ismigar-growth.workers.dev/api/usage/tracacad'

function createUsage({ directory, version, platform, send = fetch, now = () => new Date() }) {
  const file = path.join(directory, 'usage-v1.json')
  let state, pending, lastAttempt
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    if (saved.enabled === true && typeof saved.id === 'string' &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(saved.id)) state = saved
  } catch {} // No explicit choice, no network.

  function save(next) {
    const temp = file + '.' + randomUUID()
    try {
      writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
      renameSync(temp, file)
      state = next
    } finally {
      rmSync(temp, { force: true })
    }
  }

  async function report() {
    if (!state || pending) return
    const time = now()
    const day = time.toISOString().slice(0, 10)
    if (lastAttempt && time - lastAttempt >= 0 && time - lastAttempt < 60000) return
    if (state.day === day && state.version === version) return
    const kind = !state.version ? 'start' : state.version === version ? 'active' : 'update'
    lastAttempt = time
    const request = pending = new AbortController()
    try {
      const result = await send(endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: state.id, version, platform, kind }),
      })
      if (result.ok && pending === request) save({ enabled: true, id: state.id, version, day })
    } catch {} // Retry at the next activity check, never block the editor.
    finally { if (pending === request) pending = undefined }
  }

  function toggle() {
    if (!state) {
      save({ enabled: true, id: randomUUID() })
      return report()
    }
    lastAttempt = undefined
    pending?.abort()
    pending = undefined
    rmSync(file, { force: true })
    state = undefined
  }

  function checkActivity(focused, idle) {
    if (focused && idle >= 0 && idle < 300) return report()
  }
  return { enabled: () => !!state, toggle, report, checkActivity }
}

function installUsage(app, dialog, platform, getWindow, powerMonitor) {
  if (!app.isPackaged || !platform) return null
  const text = labels[app.getSystemLocale().split(/[-_]/)[0]] || labels.en
  const usage = createUsage({ directory: app.getPath('userData'), version: app.getVersion(), platform })
  const check = () => { if (getWindow()?.isFocused()) void usage.report() }
  app.on('browser-window-focus', () => setImmediate(check))
  setInterval(() => {
    if (!usage.enabled()) return
    void usage.checkActivity(getWindow()?.isFocused(), powerMonitor.getSystemIdleTime())
  }, 3600000).unref()
  return { label: text.menu, submenu: [{
    label: text.title, type: 'checkbox', checked: usage.enabled(),
    click(item) {
      item.checked = usage.enabled()
      const choice = dialog.showMessageBoxSync({
        type: 'question', message: text.title, detail: text.detail,
        buttons: [text.cancel, usage.enabled() ? text.disable : text.enable], cancelId: 0, defaultId: 0,
      })
      if (choice !== 1) return
      try { usage.toggle() } catch { dialog.showErrorBox(text.menu, text.error) }
      item.checked = usage.enabled()
    },
  }] }
}

module.exports = { createUsage, installUsage }
