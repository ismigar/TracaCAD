const { spawn } = require('node:child_process')
const { constants, accessSync } = require('node:fs')
const path = require('node:path')
const { decodeArchive, validateArchive } = require('./document.cjs')

const commands = new Set(['layout-read', 'layout-signatures', 'layout-write'])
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
  if (operation === 'layout-write') {
    const encoded = request.payload
    count = request.count
    if (!Number.isInteger(count) || count < 1 || count > 128 ||
        typeof encoded !== 'string' || !encoded.length || encoded.length > 4 * Math.ceil(payloadLimit/3) ||
        encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
      throw Error('Les dades de plànol no són vàlides.')
    payload = Buffer.from(encoded, 'base64')
    if (!payload.length || payload.length > payloadLimit) throw Error('Les dades de plànol superen el límit.')
  }
  return { operation, archive, count, payload }
}
function resultForLayouts(operation, bytes) {
  if (operation === 'layout-write') {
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
function run(helper, { operation, archive, count, payload }) {
  const outputLimit = operation === 'layout-write' ? modelLimit : 8 * 1024 * 1024
  return new Promise((resolve, reject) => {
    const child = spawn(helper, [operation, '80', '0', String(count), String(archive.length)], {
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
function createLayoutKernel(helper) {
  let available = false, waiting = 0, pendingBytes = 0, tail = Promise.resolve()
  if (helper) {
    try { accessSync(helper, constants.X_OK); available = true } catch {}
  }
  return {
    available,
    async request(request) {
      if (!available) throw Error('No hi ha ajudant de plànols en aquesta edició.')
      const input = requestForLayouts(request)
      const size = input.archive.length + (input.payload?.length || 0)
      if (waiting >= 4 || pendingBytes + size > 192 * 1024 * 1024)
        throw Error('Hi ha massa plànols pendents de comprovar.')
      waiting++
      pendingBytes += size
      const result = tail.then(async () => resultForLayouts(input.operation, await run(helper, input)))
      tail = result.catch(() => {})
      try { return await result }
      finally { waiting--; pendingBytes -= size }
    },
  }
}

module.exports = { createLayoutKernel, requestForLayouts, resultForLayouts }
