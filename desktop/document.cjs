const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const { randomUUID } = require('node:crypto')
const path = require('node:path')

const MAX_BYTES = 128 * 1024 * 1024
const MAX_ENCODED = 4 * Math.ceil(MAX_BYTES / 3)
const ARCHIVE = /^3D Geometry File Format [ ]*[1-9][0-9]?[ ]*$/

function checkedPath(value) {
  if (typeof value !== 'string' || value.includes('\0') || !path.isAbsolute(value) || !/\.3dm$/i.test(value))
    throw Error('Tria un fitxer local .3dm.')
  return path.normalize(value)
}

function validateArchive(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 32 || bytes.length > MAX_BYTES ||
      !ARCHIVE.test(bytes.subarray(0, 32).toString('ascii')))
    throw Error('El 3DM és invàlid o supera els 128 MiB.')
  return bytes
}

function decodeArchive(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > MAX_ENCODED ||
      encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw Error('El contingut que s’ha intentat desar no és un 3DM vàlid.')
  return validateArchive(Buffer.from(encoded, 'base64'))
}

function identity(st) {
  if (!st.isFile() || st.isSymbolicLink())
    throw Error('El document ha de ser un fitxer ordinari.')
  return Object.freeze({ detail: [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join(':'), mode: Number(st.mode & 0o777n) })
}

async function currentIdentity(file) {
  try { return identity(await fs.lstat(file, { bigint: true })) }
  catch (e) { if (e.code === 'ENOENT') return null; throw e }
}

async function readArchive(userPath) {
  const file = checkedPath(userPath)
  const expected = await currentIdentity(file)
  if (!expected) throw Error('No s’ha trobat el 3DM.')
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0))
  try {
    const st = await handle.stat({ bigint: true })
    if (identity(st).detail !== expected.detail || st.size < 32n || st.size > BigInt(MAX_BYTES))
      throw Error('El 3DM ha canviat o supera els 128 MiB.')
    const bytes = Buffer.alloc(Number(st.size))
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) throw Error('El 3DM ha canviat mentre s’obria.')
      offset += bytesRead
    }
    const last = await currentIdentity(file)
    if (last?.detail !== expected.detail) throw Error('El 3DM ha canviat mentre s’obria.')
    return { file, ident: expected, bytes: validateArchive(bytes), modified: Number(st.mtimeMs) }
  } finally { await handle.close() }
}

function attachedDocument(attachment, generation) {
  return attachment && Number.isSafeInteger(generation) && attachment.generation === generation ? attachment : null
}

async function saveArchive(userPath, bytes, expected = null) {
  const file = checkedPath(userPath)
  validateArchive(bytes)
  const staging = path.join(path.dirname(file), '.traca-' + randomUUID() + '.tmp')
  const temp = await fs.open(staging, 'wx', expected?.mode ?? 0o600)
  try {
    try { await temp.writeFile(bytes); await temp.sync() }
    finally { await temp.close() }
    if (expected) {
      if ((await currentIdentity(file))?.detail !== expected.detail)
        throw Error('El fitxer ha canviat fora de Traca CAD. Desa una còpia amb «Desa com a…».')
      await fs.rename(staging, file)
    } else {
      try { await fs.link(staging, file) }
      catch (e) {
        if (e.code === 'EEXIST') throw Error('El fitxer de sortida ja existeix. No s’ha sobreescrit.')
        if (['ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EPERM', 'ENOSYS'].includes(e.code))
          throw Error('Aquesta unitat no permet un desament segur. Desa el 3DM en una altra unitat.')
        throw e
      }
    }
  } finally { await fs.unlink(staging).catch(e => { if (e.code !== 'ENOENT') throw e }) }
  // Removing the temporary hard link changes the saved inode's ctime.
  return await currentIdentity(file)
}

module.exports = { attachedDocument, checkedPath, currentIdentity, decodeArchive, MAX_ENCODED, readArchive, saveArchive, validateArchive }
