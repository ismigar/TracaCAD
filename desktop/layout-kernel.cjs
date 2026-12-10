const { spawn } = require('node:child_process')
const { constants, accessSync } = require('node:fs')
const path = require('node:path')
const { decodeArchive, validateArchive } = require('./document.cjs')

const limits = new Map([
  ['layout-write', 128], ['layout-import', 128], ['layout-export', 128], ['layout-change-space', 1024],
  ['section-views-write', 8192], ['section-clip-write', 8192],
])
const commands = new Set(['layout-read', 'layout-signatures', ...limits.keys()])
const namedOperations = new Set(['layout-read', 'layout-signatures', 'section-styles-read',
  'section-styles-edit', 'section-styles-detach', 'section-styles-attach'])
const namedWrites = new Set(['section-styles-edit', 'section-styles-detach', 'section-styles-attach'])
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const modelLimit = 128 * 1024 * 1024
const payloadLimit = 8 * 1024 * 1024
const header = bytes => Number(bytes.subarray(24, 32).toString('ascii').trim())

function requestForLayouts(request) {
  const operation = request?.operation
  if (!commands.has(operation) || request.geometry?.archive3dm !== 80 || request.geometry?.opennurbs !== 0 ||
      request.namedSectionStyles === true) throw Error('Aquesta operació no forma part dels plànols 3DM v8 d’aquesta edició.')
  const archive = decodeArchive(request.geometry.data)
  if (header(archive) !== 80) throw Error('Es requereix un fitxer 3DM v8.')
  let count = 0, payload = null
  if (limits.has(operation)) {
    const encoded = request.payload
    count = request.count
    if (!Number.isInteger(count) || count < 1 || count > limits.get(operation) ||
        typeof encoded !== 'string' || !encoded.length || encoded.length > 4 * Math.ceil(payloadLimit/3) ||
        encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
      throw Error('Les dades de plànol no són vàlides.')
    payload = Buffer.from(encoded, 'base64')
    if (!payload.length || payload.length > payloadLimit) throw Error('Les dades de plànol superen el límit.')
  }
  if (operation === 'layout-change-space' &&
      (payload.length !== 73 + 72*count || !new RegExp('^[PM](?:'+uuid+')+$','i').test(payload.toString('latin1'))))
    throw Error('Les dades de canvi d’espai no són vàlides.')
  if (operation === 'layout-import' || operation === 'layout-export') {
    if (payload.length !== 36*count || !new RegExp('^(?:'+uuid+')+$','i').test(payload.toString('latin1')))
      throw Error('La selecció de plànols no és vàlida.')
  }
  if (operation === 'layout-import') {
    if (typeof request.source !== 'string' || request.source.length > 4*Math.ceil(64*1024*1024/3))
      throw Error('La plantilla ha de ser un 3DM v8 de fins a 64 MiB.')
    const source = decodeArchive(request.source)
    if (source.length > 64 * 1024 * 1024 || header(source) !== 80)
      throw Error('La plantilla ha de ser un 3DM v8 de fins a 64 MiB.')
    const prefix = Buffer.alloc(4)
    prefix.writeUInt32LE(source.length)
    payload = Buffer.concat([prefix, payload, source])
  }
  return { operation, archive, count, payload }
}
function requestForNamedStyles(request) {
  const operation = request?.operation, version = request.geometry?.archive3dm
  if (!namedOperations.has(operation) || request.geometry?.opennurbs !== 0 ||
      !(version === 90 || version === 80 && operation === 'layout-signatures'))
    throw Error('Aquesta operació no forma part dels estils de secció del 3DM v9.')
  const archive = decodeArchive(request.geometry.data)
  if (header(archive) !== version) throw Error('La versió 3DM indicada no coincideix amb l’arxiu.')
  let payload = null, count = 0
  if (operation === 'section-styles-edit') {
    const { id, width, color } = request
    const action = request.action ?? 'edit'
    const validUuid = new RegExp('^'+uuid+'$','i')
    if (typeof id !== 'string' || !validUuid.test(id) || !['edit','create','assign'].includes(action))
      throw Error('Tria un estil i una operació vàlids.')
    count = 1
    if (action === 'assign') {
      const { target, targets } = request
      if (!['L','O'].includes(target) || !Array.isArray(targets) || !targets.length ||
          targets.length > (target==='L'?1:256) ||
          !targets.every(value=>typeof value==='string' && validUuid.test(value)) ||
          new Set(targets.map(value=>value.toLowerCase())).size!==targets.length)
        throw Error('Les destinacions de l’estil de secció no són vàlides.')
      payload = Buffer.from('='+id+target+targets.join(''),'ascii')
    } else {
      if (!Number.isFinite(width) || width<0.01 || width>100 ||
          color !== null && (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)))
        throw Error('Tria un color i gruix de vora vàlids.')
      const bytes = Buffer.alloc(8)
      bytes.writeDoubleLE(width)
      const boundary = color===null?Buffer.alloc(4):Buffer.from('01'+color.slice(1),'hex')
      const parts = [Buffer.from(action==='create'?'+'+id:id,'ascii'), bytes, boundary]
      if (action === 'create') {
        const { name } = request
        if (typeof name !== 'string' || !name.length || name!==name.trim() ||
            Buffer.byteLength(name,'utf8')>128 || /[\x00-\x1f\x7f]/.test(name))
          throw Error('El nom de l’estil no és vàlid.')
        parts.push(Buffer.from(name,'utf8'))
      }
      payload = Buffer.concat(parts)
    }
  } else if (operation === 'section-styles-attach') {
    const copies = request.copies ?? ''
    if (typeof copies !== 'string' || copies.length % 72 || copies.length > 72*65536 ||
        copies.length && !new RegExp('^(?:'+uuid+')+$','i').test(copies))
      throw Error('Les referències dels estils de secció no són vàlides.')
    if (typeof request.source !== 'string' || request.source.length > 4*Math.ceil(64*1024*1024/3))
      throw Error('L’origen dels estils ha de ser un 3DM v9 de fins a 64 MiB.')
    const source = decodeArchive(request.source)
    if (source.length > 64*1024*1024 || header(source)!==90)
      throw Error('L’origen dels estils ha de ser un 3DM v9 de fins a 64 MiB.')
    const prefix = Buffer.alloc(4)
    prefix.writeUInt32LE(source.length)
    count = copies.length/72
    payload = Buffer.concat([prefix,source,Buffer.from(copies,'ascii')])
  }
  return {operation,version,archive,count,payload}
}

function resultForLayouts(operation, bytes, version=80) {
  if (namedWrites.has(operation)) {
    if (header(validateArchive(bytes)) !== 90) throw Error('No s’ha pogut conservar el format 3DM v9.')
    return bytes.toString('base64')
  }
  if (operation === 'section-styles-read') {
    const {styles,links} = JSON.parse(bytes.toString('utf8'))
    if (!Array.isArray(styles) || styles.length > 8192 ||
        !styles.every(row=>row && new RegExp('^'+uuid+'$','i').test(row.id) &&
          typeof row.name==='string' && Number.isFinite(row.style?.width)))
      throw Error('La resposta d’estils de secció no és vàlida.')
    const validUuid = new RegExp('^'+uuid+'$','i')
    if (!Array.isArray(links) || !links.every(row=>Array.isArray(row) && row.length===4 &&
        ['L','O','R'].includes(row[0]) && row.slice(1,3).every(id=>typeof id==='string' && validUuid.test(id)) &&
        Number.isInteger(row[3])))
      throw Error('Les referències dels estils de secció no són vàlides.')
    return {styles,links}
  }
  if (limits.has(operation)) {
    if (header(validateArchive(bytes)) !== 80) throw Error('El plànol no s’ha pogut desar en 3DM v8.')
    return bytes.toString('base64')
  }
  const value = JSON.parse(bytes.toString('utf8'))
  if (!value || !Array.isArray(value.pages)) throw Error('La resposta de plànols no és vàlida.')
  if (operation === 'layout-read') {
    if (!Number.isInteger(value.skipped) || !value.pages.every(p => p && Array.isArray(p.details)))
      throw Error('La resposta de plànols no és vàlida.')
  } else if (!value.details || typeof value.details !== 'object' ||
      !value.pages.every(p => typeof p === 'string')) throw Error('Les signatures dels plànols no són vàlides.')
  return value
}
function run(helper, { operation, archive, count, payload, version=80 }) {
  const outputLimit = (limits.has(operation) || namedWrites.has(operation)) ? modelLimit : 8 * 1024 * 1024
  return new Promise((resolve, reject) => {
    const child = spawn(helper, [operation, String(version), '0', String(count), String(archive.length)], {
      cwd: path.dirname(helper),
      env: process.platform === 'win32'
        ? { SystemRoot: process.env.SystemRoot, PATH: path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32') }
        : { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PATH: '/usr/bin:/bin' },
      stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    })
    let failure, length = 0
    const chunks = []
    const timeout = setTimeout(() => abort(Error('La comprovació dels plànols ha excedit el temps màxim.')), 30_000)
    function abort(error) { failure ??= error; child.kill('SIGKILL') }
    child.on('error', e => { clearTimeout(timeout); reject(e) })
    child.stdin.on('error', e => abort(e))
    child.stdout.on('data', chunk => {
      length += chunk.length
      if (length > outputLimit) abort(Error('La resposta dels plànols supera el límit.'))
      else chunks.push(chunk)
    })
    child.on('close', code => {
      clearTimeout(timeout)
      if (failure) return reject(failure)
      if (code !== 0) return reject(Error('OpenNURBS no ha pogut completar l’operació de plànols (codi ' + code + ').'))
      resolve(Buffer.concat(chunks, length))
    })
    if (payload) child.stdin.write(archive)
    child.stdin.end(payload || archive)
  })
}
function createLayoutKernel(helper, named=false) {
  let available = false, waiting = 0, pendingBytes = 0, tail = Promise.resolve()
  if (helper) {
    try { accessSync(helper, constants.X_OK); available = true } catch {}
  }
  return {
    available,
    async request(request) {
      if (!available) throw Error('No hi ha ajudant de plànols en aquesta edició.')
      const input = named ? requestForNamedStyles(request) : requestForLayouts(request)
      const size = input.archive.length + (input.payload?.length || 0)
      if (waiting >= 4 || pendingBytes + size > 192 * 1024 * 1024)
        throw Error('Hi ha massa plànols pendents de comprovar.')
      waiting++
      pendingBytes += size
      const result = tail.then(async () => {
        const bytes = await run(helper, input)
        return resultForLayouts(input.operation, limits.has(input.operation) && !bytes.length &&
          (input.operation === 'layout-write' || input.operation === 'section-clip-write') ? input.archive : bytes, input.version)
      })
      tail = result.catch(() => {})
      try { return await result }
      finally { waiting--; pendingBytes -= size }
    },
  }
}

module.exports = { createLayoutKernel, requestForLayouts, requestForNamedStyles, resultForLayouts }
