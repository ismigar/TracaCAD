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
      name: string(payload?.name, 180), saveAs: payload?.saveAs === true, promote: payload?.promote === true,
      generation: integer(payload?.generation), revision: integer(payload?.revision),
      bytes: typeof payload?.bytes === 'string' && payload.bytes.length <= maxEncoded ? payload.bytes : null,
    }
    ipcRenderer.send('traca:document-action', action, body)
    return true
  },
}
if (ipcRenderer.sendSync('traca:layouts-available') === true) {
  const limits = new Map([
    ['layout-write',128],['layout-import',128],['layout-export',128],['layout-change-space',1024],
    ['section-views-write',8192],['section-clip-write',8192],
  ])
  const operations = new Set(['layout-read','layout-signatures',...limits.keys()])
  api.layout = request => {
    const operation = request?.operation, data = request?.geometry?.data
    if (!operations.has(operation) || typeof data !== 'string' || data.length > maxEncoded ||
        request.geometry.archive3dm !== 80 || request.geometry.opennurbs !== 0 || request.namedSectionStyles === true)
      return Promise.reject(Error('Petició de plànol 3DM v8 no vàlida.'))
    const message = { operation, geometry: { archive3dm:80, opennurbs:0, data } }
    if (limits.has(operation)) {
      if (!Number.isInteger(request.count) || request.count < 1 || request.count > limits.get(operation) ||
          typeof request.payload !== 'string' || request.payload.length > 11184812)
        return Promise.reject(Error('Dades de plànol no vàlides.'))
      message.count = request.count
      message.payload = request.payload
    }
    if (operation === 'layout-import') {
      if (typeof request.source !== 'string' || request.source.length > 4*Math.ceil(64*1024*1024/3))
        return Promise.reject(Error('Plantilla 3DM no vàlida.'))
      message.source = request.source
    }
    return ipcRenderer.invoke('traca:layout', message)
  }
}
if (ipcRenderer.sendSync('traca:named-styles-available') === true) {
  const operations = new Set(['layout-read','layout-signatures','section-styles-read','section-styles-edit',
    'section-styles-detach','section-styles-attach'])
  api.namedStyles = request => {
    const operation = request?.operation, version = request?.geometry?.archive3dm, data = request?.geometry?.data
    if (!operations.has(operation) || !(version===90 || version===80 && operation==='layout-signatures') ||
        typeof data!=='string' || data.length>maxEncoded || request.geometry.opennurbs!==0)
      return Promise.reject(Error('Petició d’estils de secció 3DM v9 no vàlida.'))
    const message = { operation, geometry: {archive3dm:version,opennurbs:0,data} }
    if (operation === 'section-styles-edit') {
      message.id = string(request.id,36)
      const action = request.action ?? 'edit'
      if (!['edit','create','assign'].includes(action))
        return Promise.reject(Error('Operació d’estils de secció no vàlida.'))
      message.action = action
      if (action === 'assign') {
        if (!Array.isArray(request.targets) || !request.targets.length || request.targets.length>256)
          return Promise.reject(Error('Selecció d’estils de secció no vàlida.'))
        message.target = string(request.target,1)
        message.targets = request.targets.map(id=>string(id,36))
      } else {
        if (action === 'create') message.name = string(request.name,128)
        message.color = request.color===null?null:string(request.color,7)
        message.width = request.width
      }
    }
    if (operation === 'section-styles-attach') {
      if (typeof request.source!=='string' || request.source.length > 4*Math.ceil(64*1024*1024/3) ||
          request.copies!==undefined && (typeof request.copies!=='string' || request.copies.length>72*65536))
        return Promise.reject(Error('L’origen o les referències dels estils no són vàlids.'))
      message.source = request.source
      message.copies = request.copies
    }
    return ipcRenderer.invoke('traca:named-styles', message)
  }
}
contextBridge.exposeInMainWorld('tracaDesktop', Object.freeze(api))
