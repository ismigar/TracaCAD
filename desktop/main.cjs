const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session } = require('electron')
const { mkdirSync, mkdtempSync, rmSync } = require('node:fs')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { attachedDocument, checkedPath, currentIdentity, decodeArchive, readArchive, saveArchive } = require('./document.cjs')

const origin = 'tracacad://studio/'
const page = origin + 'index.html'
const assetRoot = app.isPackaged ? path.join(process.resourcesPath, 'traca-web') : path.resolve(__dirname, '../dist')
const assets = new Set([
  'index.html', 'app.js', 'style.css', 'mac-workspace.css', 'rhino-mac-toolbar.css', 'rhino-mac-panel-icons.css',
  'rhino3dm.min.js', 'kernels.js', 'kernel9.js', 'kernel-occ.js', 'kernel-occ-wasm.js', 'oeis-data.js',
])
const { createLayoutKernel } = require('./layout-kernel.cjs')
const nativePlatform = ({'linux-x64':'linux','win32-x64':'windows','darwin-arm64':'macos'})[
  process.platform+'-'+process.arch]
const nativePath = nativePlatform
  ? path.join(app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../dist-native-' + nativePlatform),
      'traca-native', process.platform === 'win32' ? 'TracaGeometry.exe' : 'TracaGeometry')
  : null
const layoutKernel = createLayoutKernel(nativePath)
const namedStyleKernel = createLayoutKernel(nativePath && path.join(path.dirname(nativePath), 'geometry9',
  process.platform === 'win32' ? 'TracaGeometry9.exe' : 'TracaGeometry9'), true)
const args = process.argv.slice(process.defaultApp ? 2 : 1)
const verifying = args[0] === '--verify' || args[0] === '--verify-styles-v9'
let proofDirectory
if (verifying) {
  proofDirectory = mkdtempSync(path.join(os.tmpdir(), 'traca-desktop-verify-'))
  app.setPath('userData', proofDirectory)
  app.disableHardwareAcceleration()
  process.on('exit', () => { try { rmSync(proofDirectory, { recursive: true, force: true }) } catch {} })
} else {
  const profile = path.join(app.getPath('appData'), 'Traça CAD Desktop')
  mkdirSync(profile, { recursive: true, mode: 0o700 })
  app.setPath('userData', profile)
}

// No file:// origin, and the custom scheme is never a route to documents.
protocol.registerSchemesAsPrivileged([{ scheme: 'tracacad', privileges: { standard: true, secure: true } }])
app.enableSandbox()

let window, ready = false, busy = false, attachment = null, allowClose = false, allowQuit = false
let readyResolve, saveProof, verifySaveTo
const pendingFiles = []
const extension = /\.3dm$/i
function argumentsToFiles(values, cwd = process.cwd()) {
  return values.filter(p => typeof p === 'string' && !p.startsWith('-') && extension.test(p))
    .map(p => path.resolve(cwd, p))
}
function whenEditorReady() {
  if (ready) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('L’editor de Traca CAD no s’ha iniciat.')), 45_000)
    readyResolve = () => { clearTimeout(timeout); resolve() }
  })
}
function evaluate(code) {
  if (!window || window.isDestroyed() || window.webContents.getURL() !== page)
    throw Error('La finestra de Traca CAD no està disponible.')
  return window.webContents.executeJavaScript(code)
}
function call(method, ...values) {
  // method is always a hardcoded identifier supplied by this main process.
  const quoted = JSON.stringify(values).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return evaluate('window.traca.' + method + '(...' + quoted + ')')
}
const documentGeneration = () => call('desktopDocumentGeneration')
const state = () => evaluate('(()=>{const s=traca.state();return {revision:s.revision,dirty:s.dirty,name:s.name,count:s.items.length,archiveVersion:s.archiveVersion,error:s.error}})()')
function tell(message, failed = false) {
  if (ready && window && !window.isDestroyed()) {
    void call(failed ? 'reportError' : 'notify', String(message)).catch(() => {})
  }
}
function messageOf(e) {
  return e?.message || String(e)
}
async function exclusive(operation) {
  if (!ready || busy) { tell('Espera que acabi l’operació actual.'); return false }
  busy = true
  try { return await operation() }
  catch (e) {
    if (verifying) throw e
    tell(messageOf(e), true)
    return false
  } finally {
    busy = false
    if (!verifying && pendingFiles.length) setImmediate(flushFileQueue)
  }
}
async function mayReplace() {
  if (!(await state()).dirty) return true
  const result = await dialog.showMessageBox(window, {
    type: 'warning', title: 'Canvis sense desar', message: 'Vols descartar els canvis del model actual?',
    detail: 'Pots cancel·lar i desar el model abans de continuar.', buttons: ['Cancel·la', 'Descarta'],
    cancelId: 0, defaultId: 0, noLink: true,
  })
  return result.response === 1
}
function safeFileName(name) {
  const clean = (typeof name === 'string' ? name.split(/[\\/]/).at(-1) : '')
    .replace(/[\x00-\x1f<>:"|?*]/g, '_').trim().slice(0, 170)
  return (clean || 'Sense títol').replace(/\.3dm$/i, '') + '.3dm'
}
function defaultFilePath(name) { return path.join(app.getPath('documents'), safeFileName(name)) }

async function openFile(userPath) {
  const payload = await readArchive(userPath)
  const prior = await documentGeneration()
  const result = await call('openNativeFile', payload.bytes.toString('base64'), path.basename(payload.file), payload.modified)
  const generation = await documentGeneration()
  if (!['document', 'copy'].includes(result) || !Number.isSafeInteger(generation) || generation === prior)
    throw Error('Traca CAD no ha pogut obrir aquest 3DM.')
  // Rhino 9 may deliberately become an independent editable v8 copy.
  attachment = result === 'document' ? { file: payload.file, ident: payload.ident, generation } : null
  return { generation, result }
}
const openFromDialog = () => exclusive(async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Obre un model · Traca CAD',
    properties: ['openFile'], filters: [{ name: 'Models 3DM', extensions: ['3dm'] }],
  })
  if (result.canceled || !result.filePaths.length || !(await mayReplace())) return false
  return openFile(result.filePaths[0])
})
const newDocument = () => exclusive(async () => {
  if (!(await mayReplace())) return false
  await call('newDocument')
  attachment = null
  return true
})
async function chooseVerifySaveFormat(version=null) {
  await call('command', 'SaveAs')
  if (!(await evaluate(`(() => {
    const select = document.querySelector('#dialog[open] #save-as-format')
    if (!select || select.value !== String(traca.state().archiveVersion)) return false
    if (${version===9}) {
      select.value='9'
      select.dispatchEvent(new Event('change'))
    }
    select.form.requestSubmit()
    return true
  })()`))) throw Error('El selector de versió del desament no està disponible.')
}
async function chooseSaveDestination(data, attached) {
  if (verifying) {
    const file=checkedPath(verifySaveTo ?? path.resolve(args[2]))
    return attached?.file===file ? attached : { file, ident:null }
  }
  if (attached && !data.saveAs) return attached
  const chosen = await dialog.showSaveDialog(window, {
    title: 'Desa un model · Traca CAD',
    defaultPath: attached && data.promote ? path.join(path.dirname(attached.file),safeFileName(data.name)) :
      attached?.file ?? defaultFilePath(data.name),
    filters: [{ name: 'Models 3DM', extensions: ['3dm'] }],
  })
  if (chosen.canceled || !chosen.filePath) return null
  const selected = chosen.filePath
  const file = checkedPath(extension.test(selected) ? selected : selected + '.3dm')
  return { file, ident: attached?.file === file ? attached.ident : await currentIdentity(file) }
}
async function handleSave(data) {
  return exclusive(async () => {
    if (!data || !Number.isSafeInteger(data.revision) || !Number.isSafeInteger(data.generation) ||
        typeof data.saveAs !== 'boolean') throw Error('La petició de desament no és vàlida.')
    const generation = await documentGeneration()
    if (generation !== data.generation) throw Error('El model actiu ha canviat. No s’ha desat cap fitxer.')
    const attached=attachedDocument(attachment,generation)
    const destination = await chooseSaveDestination(data, attached)
    if (!destination) return false
    if (await documentGeneration() !== generation)
      throw Error('S’ha obert un altre model durant el desament. No s’ha escrit cap fitxer.')
    const archive=decodeArchive(data.bytes)
    if (data.promote) {
      if (!data.saveAs || archive.subarray(24,32).toString('ascii').trim()!=='90')
        throw Error('La promoció requereix un fitxer 3DM v9 vàlid.')
      if (destination.ident || destination.file===attached?.file)
        throw Error('Tria un fitxer nou per conservar l’original v8.')
    }
    const ident = await saveArchive(destination.file, archive, destination.ident)
    if (await documentGeneration() === generation) {
      attachment = { file: destination.file, ident, generation }
      await call('saved', path.basename(destination.file), data.revision, data.promote === true)
    } else {
      tell('S’ha desat el model anterior; el model actual no ha canviat.')
    }
    return true
  })
}
function installMenu() {
  const command = name => () => { if (ready && !busy) void call('command', name).catch(e => tell(messageOf(e), true)) }
  const mainItems = [
    { label: 'Fitxer', submenu: [
      { label: 'Nou', accelerator: 'CmdOrCtrl+N', click: () => void newDocument() },
      { label: 'Obre…', accelerator: 'CmdOrCtrl+O', click: () => void openFromDialog() },
      { type: 'separator' },
      { label: 'Desa', accelerator: 'CmdOrCtrl+S', click: command('Save') },
      { label: 'Desa com a…', accelerator: 'CmdOrCtrl+Shift+S', click: command('SaveAs') },
      { type: 'separator' }, { label: 'Tanca', accelerator: 'CmdOrCtrl+W', click: () => window?.close() },
    ] },
    { label: 'Edita', submenu: [
      { label: 'Desfés', accelerator: 'CmdOrCtrl+Z', click: command('Undo') },
      { label: 'Refés', accelerator: 'CmdOrCtrl+Shift+Z', click: command('Redo') },
      { type: 'separator' }, { role: 'cut', label: 'Retalla' }, { role: 'copy', label: 'Copia' },
      { role: 'paste', label: 'Enganxa' }, { role: 'selectAll', label: 'Selecciona-ho tot' },
    ] },
    { label: 'Vista', submenu: [
      { label: 'Enquadra el model', click: command('ZoomExtents') },
      ...(layoutKernel.available ? [{ label: 'Pàgina amb un detall', click: command('LayoutOne') }] : []),
      { role: 'togglefullscreen', label: 'Pantalla completa' },
    ] },
  ]
  if (!verifying && app.hasSingleInstanceLock()) {
    const privacy = require('./usage.cjs').installUsage(app, dialog, nativePlatform, () => window, require('electron').powerMonitor)
    if (privacy) mainItems.push(privacy)
  }
  if (process.platform === 'darwin') mainItems.unshift({ role: 'appMenu' })
  Menu.setApplicationMenu(Menu.buildFromTemplate(mainItems))
}
async function serveAsset(request) {
  const url = new URL(request.url)
  const name = url.pathname.slice(1)
  if (request.method !== 'GET' || url.protocol !== 'tracacad:' || url.host !== 'studio' ||
      url.username || url.password || url.search || !assets.has(name))
    return new Response('No disponible', { status: 404 })
  try {
    const type = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript'
    return new Response(await fs.readFile(path.join(assetRoot, name)), { headers: {
      'Content-Type': type + '; charset=utf-8',
      'Content-Security-Policy': "frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'",
      'X-Content-Type-Options': 'nosniff',
    } })
  } catch { return new Response('Recurs no disponible', { status: 404 }) }
}
function createWindow(ses) {
  ready = false; allowClose = false; attachment = null
  window = new BrowserWindow({
    show: !verifying, width: 1250, height: 860, minWidth: 720, minHeight: 510, title: 'Traca CAD',
    webPreferences: {
      session: ses, preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false, webviewTag: false,
      webSecurity: true, allowRunningInsecureContent: false, devTools: false,
      backgroundThrottling: !verifying,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  for (const event of ['will-navigate', 'will-redirect', 'will-frame-navigate', 'will-attach-webview'])
    window.webContents.on(event, e => e.preventDefault())
  window.webContents.on('render-process-gone', (_, detail) => {
    ready = false
    if (verifying) { console.error('Render process gone:', detail.reason); app.exit(1) }
  })
  window.on('close', e => {
    if (allowClose || allowQuit || !ready || verifying) return
    e.preventDefault()
    void exclusive(async () => {
      if (!(await mayReplace())) return false
      allowClose = true
      window?.close()
      return true
    })
  })
  window.on('closed', () => { window = null; ready = false })
  void window.loadURL(page).catch(e => {
    console.error(messageOf(e))
    if (verifying) app.exit(1)
    else dialog.showErrorBox('Traca CAD', 'No s’han pogut carregar els recursos locals de Traca CAD.')
  })
}
async function flushFileQueue() {
  if (!ready || busy || verifying) return
  const selected = pendingFiles.splice(0, 1)[0]
  if (!selected) return
  const more = pendingFiles.splice(0).length
  await exclusive(async () => {
    if (!(await mayReplace())) return false
    const result = await openFile(selected)
    if (more) tell('S’ha obert el primer 3DM. Aquesta edició obre un sol model per finestra.')
    return result
  })
}

function editorFrame(event) {
  return Boolean(window && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame &&
    event.senderFrame?.url === page)
}
ipcMain.on('traca:layouts-available', event => { event.returnValue = editorFrame(event) && layoutKernel.available })
ipcMain.handle('traca:layout', (event, request) => {
  if (!editorFrame(event)) throw Error('Origen de plànol no autoritzat.')
  return layoutKernel.request(request)
})
ipcMain.on('traca:named-styles-available', event => { event.returnValue = editorFrame(event) && namedStyleKernel.available })
ipcMain.handle('traca:named-styles', (event, request) => {
  if (!editorFrame(event)) throw Error('Origen d’estils de secció no autoritzat.')
  return namedStyleKernel.request(request)
})
ipcMain.on('traca:document-action', (event, action, data) => {
  if (!editorFrame(event)) return
  switch (action) {
    case 'ready':
      ready = true
      readyResolve?.()
      void flushFileQueue()
      break
    case 'state':
      if (typeof data?.name === 'string') window.setTitle((data.dirty === true ? '● ' : '') + safeFileName(data.name) + ' · Traca CAD')
      if (process.platform === 'darwin') window.setDocumentEdited(data?.dirty === true)
      break
    case 'new': if (!verifying) void newDocument(); break
    case 'open': if (!verifying) void openFromDialog(); break
    case 'save': {
      if (verifying && !saveProof) return
      void handleSave(data).then(result => { if (verifying) saveProof?.resolve(result) })
        .catch(e => { if (verifying) saveProof?.reject(e); else tell(messageOf(e), true) })
      break
    }
  }
})

async function verifyNamedStyles() {
  const input=checkedPath(path.resolve(args[1])), output=checkedPath(path.resolve(args[2]))
  if (!namedStyleKernel.available || input===output || await currentIdentity(output))
    throw Error('Cal l’ajudant d’estils v9 i una destinació nova.')
  await whenEditorReady()
  const original=await readArchive(input)
  const geometry=bytes=>({archive3dm:90,opennurbs:0,data:bytes.toString('base64')})
  const read=request=>namedStyleKernel.request(request)
  const list=bytes=>read({operation:'section-styles-read',geometry:geometry(bytes)})
  const boundaries=async bytes=>(await read({operation:'layout-read',geometry:geometry(bytes)})).sectionBoundaries
  const {styles}=await list(original.bytes)
  if (styles.length!==1 || (await openFile(input)).result!=='document' || (await state()).archiveVersion!==9)
    throw Error('El 3DM v9 amb estils no s’ha pogut obrir en mode editable.')
  await call('command','SectionStyles')
  const ok=await evaluate(`(async()=>{
    for(let i=0;i<200;i++){
      const width=document.querySelector('#dialog[open] [data-named-style-width]')
      const color=document.querySelector('#dialog[open] [data-named-style-color]')
      if (width && color) {
        width.value='3.75';if(!color.disabled)color.value='#915213';width.form.requestSubmit()
        return true
      }
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    return false
  })()`)
  if (!ok) throw Error('No s’ha obert el formulari dels estils v9.')
  if (!(await evaluate(`(async()=>{
    for(let i=0;i<400;i++){
      if (traca.state().dirty && !document.querySelector('#dialog[open] [data-named-style-width]')) return true
      await new Promise(resolve=>setTimeout(resolve,25))
    }
    return false
  })()`))) throw Error('L’edició nativa de l’estil v9 no s’ha completat.')
  // Exercise an independent geometry edit before normal Save; style records must be reattached.
  await call('command','Point 9,8,7')
  const dirty=await state()
  if (!dirty.dirty || dirty.count!==2) throw Error('El punt de prova no s’ha afegit.')
  verifySaveTo=output
  const saved=new Promise((resolve,reject)=>{saveProof={resolve,reject}})
  await chooseVerifySaveFormat()
  if (!(await saved)) throw Error('No s’ha desat el 3DM v9 editat.')
  saveProof=null
  const written=(await readArchive(output)).bytes
  const expected={...styles[0],style:{...styles[0].style,width:3.75,color:styles[0].style.color===null?null:'#915213'}}
  const report=await boundaries(written)
  const before=await boundaries(original.bytes)
  if (JSON.stringify((await list(written)).styles)!==JSON.stringify([expected]) ||
      Object.keys(report.layers).join()!==Object.keys(before.layers).join() ||
      Object.keys(report.objects).length!==Object.keys(before.objects).length ||
      !Object.values(report.objects).every(row=>JSON.stringify(row.style)===JSON.stringify(expected.style)) ||
      !(await readArchive(input)).bytes.equals(original.bytes) ||
      (await openFile(output)).result!=='document' || (await state()).count!==2)
    throw Error('El 3DM reobert no conserva la geometria, els estils i els vincles originals.')
  console.log('PASS 3DM v9 · formulari d’estils · geometria editada · desat i reobert · estil i vincles conservats')
  app.exit(0)
}

async function verify() {
  if (args.length !== 3) throw Error('Ús: Traca CAD --verify ENTRADA.3dm SORTIDA.3dm')
  const input = checkedPath(path.resolve(args[1])), output = checkedPath(path.resolve(args[2]))
  if (input === output || await currentIdentity(output)) throw Error('La sortida de proves ha de ser un fitxer nou.')
  await whenEditorReady()
  const isolation = await evaluate("typeof require==='undefined'&&typeof process==='undefined'&&typeof tracaDesktop.post==='function'&&Object.keys(tracaDesktop).every(k=>k==='post'||k==='layout'||k==='namedStyles')")
  if (app.isPackaged && nativePlatform && !layoutKernel.available)
    throw Error('El paquet no conté l’ajudant de plànols.')
  if (!isolation) throw Error('S’ha perdut l’aïllament d’Electron.')
  const original = await openFile(input)
  if (original.result !== 'document') throw Error('La prova requereix un 3DM editable sense conversió a còpia.')
  const before = await state()
  const savedInput = attachment
  try { await openFile(output); throw Error('Un fitxer inexistent no s’hauria d’obrir.') }
  catch (e) { if (e.message !== 'No s’ha trobat el 3DM.') throw e }
  if (attachment !== savedInput || await documentGeneration() !== original.generation)
    throw Error('Una obertura errònia ha modificat l’associació del document.')
  await call('command', 'Box 0,0,0 12,12,0 8')
  const edited = await state()
  if (!edited.dirty || edited.count !== before.count + 1) throw Error('La caixa de prova no s’ha afegit.')
  if (layoutKernel.available) await call('command', 'LayoutOne')
  const waiting = new Promise((resolve, reject) => { saveProof = { resolve, reject } })
  await call('command', 'Save')
  if (!(await waiting)) throw Error('L’editor no ha desat el document de prova.')
  saveProof = null
  const saved = await state()
  if (saved.dirty || attachment?.file !== output) throw Error('El document desat no coincideix amb l’editor.')
  await openFile(output)
  const reopened = await state()
  if (reopened.count !== edited.count || reopened.dirty || reopened.archiveVersion !== before.archiveVersion)
    throw Error('El 3DM reobert no conserva la geometria ni la versió d’arxiu esperades.')
  if (layoutKernel.available) {
    // Read the saved file independently of the editor's document text.
    const readNative = async file => {
      const { bytes } = await readArchive(file)
      const geometry = {archive3dm:80, opennurbs:0, data:bytes.toString('base64')}
      const report = await layoutKernel.request({operation:'layout-read', geometry})
      const signatures = await layoutKernel.request({operation:'layout-signatures', geometry})
      return { bytes, report, signatures }
    }
    const { bytes, report, signatures } = await readNative(output)
    if (report.skipped !== 0 || report.pages.length !== 1 || report.pages[0].details.length !== 1 ||
        report.pages[0].width !== 297 || report.pages[0].height !== 210 || signatures.pages.length !== 1 ||
        Object.keys(signatures.details).length !== 1)
      throw Error('El 3DM desat no conté el plànol A4 i el detall natius.')
    console.log('PASS ' + (({ win32:'Windows', linux:'Linux', darwin:'macOS' })[process.platform]) + ' OpenNURBS · A4 297 × 210 mm · 1 detall · signatures després de reobrir')
    if (process.platform === 'win32') {
      // Edit the existing page in its actual properties form, not a second synthetic creation.
      await call('command', 'LayoutProperties')
      const renamed = 'Plànol A4 verificat · Windows'
      const submitted = await evaluate(`(async()=> {
        for(let i=0;i<80;i++) {
          const form=document.querySelector('#dialog[open] form.formrow')
          const name=form?.querySelector('input[type="text"]')
          if(name && document.querySelector('#dialogtitle')?.textContent==='Propietats de la pàgina'){
            name.value=${JSON.stringify(renamed)};form.requestSubmit();return true
          }
          await new Promise(resolve=>setTimeout(resolve,25))
        }
        return false
      })()`)
      if (!submitted || !(await state()).dirty) throw Error('No s’ha pogut editar el plànol natiu existent.')
      verifySaveTo = checkedPath(path.join(proofDirectory, 'Plànol-editat.3dm'))
      const secondSave = new Promise((resolve, reject) => { saveProof = { resolve, reject } })
      await chooseVerifySaveFormat()
      if (!(await secondSave)) throw Error('No s’ha pogut desar una còpia del plànol editat.')
      saveProof = null
      await openFile(verifySaveTo)
      const result = await readNative(verifySaveTo)
      const previous = report.pages[0]
      const current = result.report.pages[0]
      if (result.report.skipped || result.report.pages.length !== 1 || !current ||
          current.id !== previous.id || current.name !== renamed ||
          current.width !== previous.width || current.height !== previous.height ||
          JSON.stringify(current.details) !== JSON.stringify(previous.details) ||
          JSON.stringify(result.signatures.details) !== JSON.stringify(signatures.details) ||
          result.signatures.pages.length !== 1 || result.signatures.pages[0] === signatures.pages[0] ||
          !(await readArchive(output)).bytes.equals(bytes) || (await state()).count !== reopened.count)
        throw Error('L’edició del títol ha alterat el plànol, el detall o el model original.')
      console.log('PASS Windows OpenNURBS · títol editat · mateix plànol, detall, escales i geometria · original intacte')
    }
    // Real installed UI, IPC and the packaged native helper, with only synthetic 3DM data.
    const advance = async expression => {
      if (!(await evaluate(expression))) throw Error('No s’ha pogut preparar la prova avançada de plànols.')
    }
    const awaitUI = expression => evaluate(`(async()=> {
      for(let i=0;i<200;i++) {
        if (${expression}) return true
        await new Promise(resolve=>setTimeout(resolve,25))
      }
      return false
    })()`)
    await call('command', 'ImportLayout')
    const templateBase64 = JSON.stringify(bytes.toString('base64'))
    await advance(`(()=> {
      const field=document.querySelector('[data-layout-import-source]')
      if (!field) return false
      const dt=new DataTransfer()
      const template=Uint8Array.from(atob(${templateBase64}), c=>c.charCodeAt(0))
      dt.items.add(new File([template],'template.3dm'))
      field.files=dt.files; field.dispatchEvent(new Event('change'))
      return true
    })()`)
    if (!(await awaitUI("document.querySelector('[data-layout-import-page]:checked')")))
      throw Error('El selector de plantilles no ha detectat la pàgina.')
    await evaluate("document.querySelector('[data-layout-import-source]').form.requestSubmit()")
    if (!(await awaitUI("!document.querySelector('#dialog[open] [data-layout-import-source]')")))
      throw Error('La importació de la plantilla no s’ha completat.')
    await evaluate("document.querySelector('#dialog[open]')?.close()")
    const idsBeforePoint = JSON.stringify(await evaluate('traca.state().items.map(item=>item.id)'))
    await call('command', 'Point 20,30,0')
    const point = await evaluate(`traca.state().items.find(item=>!${idsBeforePoint}.includes(item.id))?.id`)
    if (!point) throw Error('No s’ha pogut crear el punt de prova.')
    const pointId = JSON.stringify(point)
    await call('command', 'ChangeSpace')
    if (!(await awaitUI("document.querySelector('#dialog[open] [data-change-space-objects]')")))
      throw Error('No s’ha obert el formulari de canvi d’espai.')
    await advance(`(()=> {
      const list=document.querySelector('[data-change-space-objects]')
      list.value=${pointId}
      if(list.value!==${pointId}) return false
      list.form.requestSubmit()
      return true
    })()`)
    if (!(await awaitUI(`!traca.state().items.some(item=>item.id===${pointId})`)))
      throw Error('El punt no s’ha mogut a l’espai de paper.')
    await evaluate("document.querySelector('#dialog[open]')?.close()")
    verifySaveTo = checkedPath(path.join(proofDirectory, 'Plànols-avançats.3dm'))
    const finalSave = new Promise((resolve, reject) => { saveProof = { resolve, reject } })
    await chooseVerifySaveFormat()
    if (!(await finalSave)) throw Error('No s’han pogut desar els plànols avançats.')
    saveProof = null
    await openFile(verifySaveTo)
    const advanced = await readNative(verifySaveTo)
    if (advanced.report.skipped || advanced.report.pages.length !== 2 ||
        advanced.report.pages.some(item=>item.details.length!==1) || (await state()).count!==reopened.count ||
        !(await readArchive(output)).bytes.equals(bytes))
      throw Error('La reobertura ha perdut els plànols, els detalls o la geometria original.')
    await call('command', 'ChangeSpace')
    if (!(await awaitUI("document.querySelector('#dialog[open] [data-change-space-objects]')")))
      throw Error('No s’ha obert el formulari de canvi d’espai després de reobrir.')
    await advance(`(()=> {
      const page=document.querySelector('[data-change-space-page]')
      const direction=document.querySelector('[data-change-space-direction]')
      const list=document.querySelector('[data-change-space-objects]')
      const copy=document.querySelector('[data-change-space-copy]')
      for (const option of page.options) {
        page.value=option.value; page.dispatchEvent(new Event('change'))
        direction.value='M'; direction.dispatchEvent(new Event('change'))
        list.value=${pointId}
        if(list.value===${pointId}) break
      }
      if(list.value!==${pointId}) return false
      copy.checked=true
      list.form.requestSubmit()
      return true
    })()`)
    if (!(await awaitUI(`traca.state().items.length===${reopened.count+1} &&
                       !traca.state().items.some(item=>item.id===${pointId})`)))
      throw Error('No s’ha pogut copiar al model el punt desat a l’espai de paper.')
    console.log('PASS OpenNURBS · plantilla importada · punt mogut al paper, desat i reobert · còpia del paper al model')
    await evaluate("document.querySelector('#dialog[open]')?.close()")
    await call('command', 'ExportLayout')
    const selected = advanced.report.pages[0]
    const templateOutput = checkedPath(path.join(proofDirectory, 'Plantilla-reutilitzable.3dm'))
    const download = new Promise((resolve, reject) => {
      const session = window.webContents.session
      const expire = setTimeout(()=>{session.removeListener('will-download', saveLayout);reject(Error('No s’ha iniciat l’exportació de la plantilla.'))},15000)
      function saveLayout(_event,item) {
        clearTimeout(expire)
        item.setSavePath(templateOutput)
        item.once('done', (_done, status)=>status==='completed'?resolve():reject(Error('La plantilla no s’ha pogut descarregar.')))
      }
      session.once('will-download',saveLayout)
    })
    // Handle a potential timeout while the export form is being located.
    void download.catch(()=>{})
    if (!(await awaitUI("document.querySelector('#dialog[open] [data-layout-export-page]')")))
      throw Error('No s’ha obert el formulari d’exportació de la plantilla.')
    await advance(`(()=> {
      const checks = [...document.querySelectorAll('#dialog[open] [data-layout-export-page]')]
      for (const check of checks) check.checked=check.dataset.layoutExportPage===${JSON.stringify(selected.id)}
      if(checks.filter(check=>check.checked).length!==1) return false
      checks[0].form.requestSubmit()
      return true
    })()`)
    await download
    const exported = await readNative(templateOutput)
    if (exported.report.skipped || exported.report.pages.length!==1 ||
        JSON.stringify(exported.report.pages[0])!==JSON.stringify(selected) ||
        exported.signatures.pages[0]!==advanced.signatures.pages[0] ||
        Object.entries(exported.signatures.details).length!==1 ||
        Object.entries(exported.signatures.details).some(([id, signature])=>advanced.signatures.details[id]!==signature))
      throw Error('La plantilla exportada no ha conservat la pàgina, el detall i l’escala.')
    await openFile(templateOutput)
    if ((await state()).count!==reopened.count+1)
      throw Error('La plantilla exportada no ha conservat la geometria de model.')
    // Re-import into the original synthetic archive, not over the one just exported.
    const reimported = await layoutKernel.request({
      operation:'layout-import', geometry:{archive3dm:80, opennurbs:0, data:bytes.toString('base64')},
      source:exported.bytes.toString('base64'), count:1, payload:Buffer.from(selected.id,'ascii').toString('base64'),
    })
    const restored = await layoutKernel.request({
      operation:'layout-read', geometry:{archive3dm:80, opennurbs:0, data:reimported},
    })
    if (restored.skipped || restored.pages.length!==2 ||
        !restored.pages.some(page=>page.id!==report.pages[0].id&&page.width===selected.width&&page.height===selected.height&&
          page.details.length===1&&JSON.stringify(page.details[0].rect)===JSON.stringify(selected.details[0].rect)&&
          page.details[0].pose?.span===selected.details[0].pose?.span))
      throw Error('La plantilla exportada no es pot reutilitzar sense perdre el detall i l’escala.')
    console.log('PASS OpenNURBS · plantilla exportada pel formulari · 3DM reobert i reimportat · pàgina, detall i model conservats')


  }
  // The actual selector, bytes-only preload bridge and save acknowledgement must agree.
  await call('newDocument')
  attachment=null
  await call('command','Point 1,2,3')
  verifySaveTo=checkedPath(path.join(proofDirectory,'Versio-v9.3dm'))
  let promoted=new Promise((resolve,reject)=>{saveProof={resolve,reject}})
  await chooseVerifySaveFormat(9)
  if (!(await promoted) || (await state()).archiveVersion!==9 ||
      (await readArchive(verifySaveTo)).bytes.subarray(24,32).toString('ascii').trim()!=='90')
    throw Error('El selector no ha desat un 3DM v9 o el document no l’ha adoptat.')
  await call('command','Point 4,5,6')
  promoted=new Promise((resolve,reject)=>{saveProof={resolve,reject}})
  await call('command','Save')
  if (!(await promoted) || (await openFile(verifySaveTo)).result!=='document' ||
      (await state()).count!==2 || (await state()).archiveVersion!==9)
    throw Error('El desament posterior ha perdut el format v9 o la geometria de prova.')
  saveProof=null
  console.log('PASS Save As · el selector activa v9 · un altre desament conserva v9 · 3DM amb dos punts reobert')
  console.log('PASS Electron', process.versions.electron, '· IPC aïllat · 3DM v' + reopened.archiveVersion,
    '· obertura, edició, desament i reobertura ·', before.count, '→', reopened.count, 'objectes')
  app.exit(0)
}

app.on('open-file', (event, file) => {
  if (verifying || !extension.test(file)) return
  event.preventDefault()
  pendingFiles.push(path.resolve(file))
  void flushFileQueue()
})
if (!verifying) {
  if (!app.requestSingleInstanceLock()) app.quit()
  else {
    pendingFiles.push(...argumentsToFiles(args))
    app.on('second-instance', (_, argv, cwd) => {
      pendingFiles.push(...argumentsToFiles(argv.slice(process.defaultApp ? 2 : 1), cwd))
      if (window?.isMinimized()) window.restore()
      window?.focus()
      void flushFileQueue()
    })
  }
}
app.whenReady().then(async () => {
  const ses = session.fromPartition(verifying ? 'traca-verification' : 'persist:traca-desktop')
  ses.protocol.handle('tracacad', serveAsset)
  ses.setPermissionRequestHandler((_, __, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !(
    request.url.startsWith(origin) || request.url.startsWith('blob:') || request.url.startsWith('data:')
  ) }))
  installMenu()
  createWindow(ses)
  app.on('activate', () => { if (!window) createWindow(ses) })
  if (verifying) {
    const deadline = setTimeout(() => { console.error('Temps d’espera de la prova d’Electron.'); app.exit(1) }, 90_000)
    await (args[0]==='--verify-styles-v9'?verifyNamedStyles():verify()).finally(() => clearTimeout(deadline))
  }
}).catch(e => {
  console.error(messageOf(e))
  if (!verifying) dialog.showErrorBox('Traca CAD', 'No s’ha pogut iniciar l’editor local.')
  app.exit(1)
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || verifying) { allowQuit = true; app.quit() }
})
