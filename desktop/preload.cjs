const { contextBridge, ipcRenderer } = require('electron')

const documentActions = new Set(['ready', 'state', 'open', 'new', 'save'])
const maxEncoded = 4 * Math.ceil(128 * 1024 * 1024 / 3)
const string = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : ''
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : null

// Nothing is returned from the privileged process, and no caller supplies a file path.
const api = {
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
}
if (ipcRenderer.sendSync('traca:layouts-available') === true) {
  const operations = new Set(['layout-read','layout-signatures','layout-write'])
  api.layout = request => {
    const operation = request?.operation, data = request?.geometry?.data
    if (!operations.has(operation) || typeof data !== 'string' || data.length > maxEncoded ||
        request.geometry.archive3dm !== 80 || request.geometry.opennurbs !== 0 || request.namedSectionStyles === true)
      return Promise.reject(Error('Petició de plànol 3DM v8 no vàlida.'))
    const message = { operation, geometry: { archive3dm:80, opennurbs:0, data } }
    if (operation === 'layout-write') {
      if (!Number.isInteger(request.count) || request.count < 1 || request.count > 128 ||
          typeof request.payload !== 'string' || request.payload.length > 11184812)
        return Promise.reject(Error('Dades de plànol no vàlides.'))
      message.count = request.count
      message.payload = request.payload
    }
    return ipcRenderer.invoke('traca:layout', message)
  }
}
contextBridge.exposeInMainWorld('tracaDesktop', Object.freeze(api))
