const { contextBridge, ipcRenderer } = require('electron')

const documentActions = new Set(['ready', 'state', 'open', 'new', 'save'])
const maxEncoded = 4 * Math.ceil(128 * 1024 * 1024 / 3)
const string = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : ''
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null

// Nothing is returned from the privileged process, and no caller supplies a file path.
contextBridge.exposeInMainWorld('tracaDesktop', Object.freeze({
  post(action, payload) {
    if (!documentActions.has(action)) return false
    let body
    if (action === 'state') body = { name: string(payload?.name, 180), dirty: payload?.dirty === true }
    if (action === 'save') body = {
      name: string(payload?.name, 180), saveAs: payload?.saveAs === true,
      generation: integer(payload?.generation), revision: integer(payload?.revision),
      bytes: typeof payload?.bytes === 'string' && payload.bytes.length <= maxEncoded ? payload.bytes : null,
    }
    ipcRenderer.send('traca:document-action', action, body)
    return true
  },
}))
