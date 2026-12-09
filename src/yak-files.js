import { Inflate } from 'three/addons/libs/fflate.module.js'

const MiB = 1024 * 1024
const limits = {
  archive: 128 * MiB,
  files: 8192,
  manifest: 256 * 1024,
  resource: 16 * MiB,
  total: 32 * MiB,
}
const utf8 = new TextDecoder('utf-8', { fatal: true })
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const resourceName = /(?:\.rui|\.tracaext\.json)$/i
const runtimeName = /\.(?:rhp|gha|ghpy|ghuser|ghcluster|dll|dylib|so|exe|bundle|py|cs|rb|wasm)$/i
const checksum = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  return c
})

function normalizedPath(bytes) {
  let name
  try {
    name = utf8.decode(bytes).normalize('NFC')
  } catch {
    throw Error('El paquet ZIP conté una ruta que no es pot llegir com a UTF-8.')
  }
  const parts = name.replace(/\/$/, '').split('/')
  if (
    name.length > 1024 ||
    /[\\:\u0000-\u001f\u007f]/.test(name) ||
    parts.some((p) => !p || p === '.' || p === '..')
  )
    throw Error('El paquet ZIP conté una ruta no vàlida.')
  return name
}

// Read only ZIP metadata here. Compiled modules, icons and other unselected files are never inflated.
function directory(bytes) {
  if (bytes.length > limits.archive) throw Error('El paquet ZIP supera els 128 MiB.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (at) => view.getUint16(at, true)
  const u32 = (at) => view.getUint32(at, true)
  const invalid = () => {
    throw Error('L’estructura ZIP del paquet ZIP és invàlida.')
  }
  let end = bytes.length - 22
  const floor = Math.max(0, end - 65535)
  while (end >= floor && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--
  if (end < floor) invalid()
  const count = u16(end + 10),
    start = u32(end + 16)
  if (count > limits.files) throw Error('El paquet ZIP conté més de 8.192 entrades.')
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || start + u32(end + 12) !== end) invalid()
  const files = [],
    seen = new Set()
  let at = start
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || u32(at) !== 0x02014b50) invalid()
    const flags = u16(at + 8),
      method = u16(at + 10),
      crc = u32(at + 16)
    const compressed = u32(at + 20),
      size = u32(at + 24),
      nameLength = u16(at + 28)
    const next = at + 46 + nameLength + u16(at + 30) + u16(at + 32)
    const local = u32(at + 42)
    if (next > end || u16(at + 34) !== 0 || local + 30 > start || u32(local) !== 0x04034b50) invalid()
    if (flags & 1) throw Error('El paquet ZIP conté una entrada xifrada.')
    if (u32(at + 38) >>> 28 === 10) throw Error('El paquet ZIP conté un enllaç simbòlic.')
    const name = normalizedPath(bytes.subarray(at + 46, at + 46 + nameLength))
    const key = name.replace(/\/$/, '').toLowerCase()
    if (seen.has(key)) throw Error('El paquet ZIP repeteix una ruta: ' + name)
    seen.add(key)
    const localNameLength = u16(local + 26)
    const dataAt = local + 30 + localNameLength + u16(local + 28)
    if (
      dataAt + compressed > start ||
      method !== u16(local + 8) ||
      flags !== u16(local + 6) ||
      name !== normalizedPath(bytes.subarray(local + 30, local + 30 + localNameLength))
    )
      invalid()
    if (
      !(flags & 8) &&
      (crc !== u32(local + 14) || compressed !== u32(local + 18) || size !== u32(local + 22))
    )
      invalid()
    if (!name.endsWith('/')) files.push({ name, method, size, compressed, crc, dataAt })
    at = next
  }
  if (at !== end) invalid()
  return files
}

function readEntry(bytes, file, max) {
  if (file.size > max || file.compressed > max + 65536)
    throw Error('El recurs ZIP supera la mida admesa: ' + file.name)
  const data = bytes.subarray(file.dataAt, file.dataAt + file.compressed)
  let out
  if (file.method === 0) {
    if (data.length !== file.size) throw Error('La mida del recurs ZIP és incorrecta.')
    out = data.slice()
  } else if (file.method === 8) {
    if (!data.length) throw Error('El recurs ZIP no conté cap flux DEFLATE.')
    out = new Uint8Array(file.size)
    let length = 0
    const stream = new Inflate((chunk) => {
      if (length + chunk.length > out.length) throw Error('El recurs ZIP supera la mida declarada.')
      out.set(chunk, length)
      length += chunk.length
    })
    // A small compressed input slice also bounds transient output if a declaration is inaccurate.
    for (let at = 0; at < data.length; at += 4096)
      stream.push(data.subarray(at, at + 4096), at + 4096 >= data.length)
    if (length !== out.length) throw Error('La mida del recurs ZIP és incorrecta.')
  } else throw Error('Mètode de compressió ZIP no admès a ' + file.name)
  let crc = 0xffffffff
  for (const byte of out) crc = checksum[(crc ^ byte) & 255] ^ (crc >>> 8)
  if ((crc ^ 0xffffffff) >>> 0 !== file.crc)
    throw Error('La suma CRC del recurs ZIP és incorrecta: ' + file.name)
  return out
}

function manifestInfo(bytes) {
  // The Yak manifest expresses these two fields as top-level YAML scalars. Do not evaluate tags or aliases.
  const info = new Map()
  let started = false,
    ended = false
  for (const line of utf8.decode(bytes).split(/\r\n?|\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    if (/^---(?:\s+#.*)?\s*$/.test(line)) {
      if (started || ended) throw Error('El manifest Yak ha de contenir un sol document YAML.')
      started = true
      continue
    }
    if (/^\.\.\.(?:\s+#.*)?\s*$/.test(line)) {
      ended = true
      continue
    }
    if (ended) throw Error('El manifest Yak ha de contenir un sol document YAML.')
    started = true
    const match =
      /^(name|version|platform|"name"|"version"|"platform"|'name'|'version'|'platform'):(?:[ \t]+(.*?)|[ \t]*)$/.exec(
        line,
      )
    if (!match) continue
    const key = match[1].replace(/["']/g, '')
    if (info.has(key)) throw Error('El manifest Yak repeteix el camp ' + key + '.')
    let value = (match[2] || '').replace(/[ \t]+#.*$/, '').trim()
    if (/^".*"$/.test(value)) value = JSON.parse(value)
    else if (/^'.*'$/.test(value)) value = value.slice(1, -1).replace(/''/g, "'")
    info.set(key, value)
  }
  const name = info.get('name'),
    version = info.get('version')
  if (!name || !/^[a-z0-9_-]+$/i.test(name)) throw Error('El manifest Yak necessita un nom vàlid a l’arrel.')
  // Yak accepts System.Version as well as semantic versions. A source-only "$version" must be resolved by yak build.
  const system = /^\d+\.\d+(?:\.\d+){0,2}$/
  const semver =
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-z0-9-]+(?:\.[a-z0-9-]+)*)?(?:\+[a-z0-9-]+(?:\.[a-z0-9-]+)*)?$/i
  if (!version || !(system.test(version) || semver.test(version)))
    throw Error('El manifest Yak necessita una versió vàlida.')
  return { name, version, platform: info.get('platform')?.toLowerCase() }
}

function macFramework(name) {
  const standard = /^netstandard(1|2)\.(\d+)$/i.exec(name)
  if (standard && Number(standard[2]) <= (standard[1] === '2' ? 1 : 6))
    return Number(standard[1]) * 10 + Number(standard[2])
  const modern = /^net([5-9]|10)\.0(?:-(macos)(?:\d+(?:\.\d+)*)?)?$/i.exec(name)
  return modern ? Number(modern[1]) * 100 + (modern[2] ? 1 : 0) : -1
}

export function parseYak(input, archiveName = '', { compiled = false } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const files = directory(bytes)
  const manifest = files.find((f) => f.name === 'manifest.yml')
  if (!manifest) throw Error('Falta manifest.yml a l’arrel del paquet Yak.')
  const { name, version, platform } = manifestInfo(readEntry(bytes, manifest, limits.manifest))
  // Older packages can carry the distribution platform only in their external filename.
  const windows = platform === 'win' || platform === 'windows' || /-win\.yak$/i.test(archiveName)
  const candidates = windows
    ? []
    : files.filter((f) => resourceName.test(f.name) || (compiled && /\.(?:rhp|gha)$/i.test(f.name)))
  const frameworks = [
    ...new Set(
      candidates
        .map((f) => f.name.split('/'))
        .filter((p) => p.length === 2)
        .map((p) => p[0])
        .filter((p) => macFramework(p) >= 0),
    ),
  ]
  frameworks.sort((a, b) => macFramework(b) - macFramework(a) || byName(a, b))
  const selected = new Map()
  for (const file of candidates.filter((f) => !f.name.includes('/')))
    selected.set(file.name.toLowerCase(), file)
  for (const file of candidates) {
    const path = file.name.split('/')
    if (path.length === 2 && path[0] === frameworks[0]) selected.set(path[1].toLowerCase(), file)
  }
  const chosen = [...selected.values()].sort((a, b) => byName(a.name, b.name))
  if (chosen.reduce((sum, f) => sum + f.size, 0) > limits.total)
    throw Error('Els recursos seleccionats del paquet Yak superen els 32 MiB.')
  const resources = chosen.map((file) => ({
    name: file.name,
    bytes: readEntry(bytes, file, limits.resource),
  }))
  const included = new Set([manifest.name, ...chosen.map((f) => f.name)])
  const unsupported = files
    .map((f) => f.name)
    .filter((n) => !included.has(n))
    .sort(byName)
  const warnings = []
  const modules = new Set()
  for (const path of unsupported) {
    const parts = path.split('/'),
      index = parts.findIndex((part) => runtimeName.test(part))
    if (index >= 0) modules.add(parts.slice(0, index + 1).join('/'))
  }
  if (windows) warnings.push('La distribució Yak està marcada per a Windows.')
  if (modules.size)
    warnings.push(
      'El paquet conté ' +
        modules.size +
        ' connectors o components que necessiten un altre entorn d’execució.',
    )
  if (candidates.length > chosen.length)
    warnings.push('Hi ha recursos duplicats o situats en una carpeta de destinació que no s’ha seleccionat.')
  if (frameworks.length) warnings.push('S’han seleccionat els recursos de ' + frameworks[0] + '.')
  if (!resources.length) warnings.push('El paquet no conté cap recurs compatible.')
  return { name, version, resources, unsupported, warnings }
}

// Legacy RHI installers can put plug-ins several directories below the ZIP root.
export function parseRhi(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const files = directory(bytes)
  const candidates = files.filter((f) => resourceName.test(f.name) || /\.(?:rhp|gha)$/i.test(f.name))
  const groups = new Map()
  for (const f of candidates) {
    const name = f.name.split('/').at(-1).toLowerCase()
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(f)
  }
  const chosen = [],
    warnings = []
  for (const [name, variants] of groups) {
    if (variants.length === 1) chosen.push(variants[0])
    else
      warnings.push('Diverses variants de ' + name + '. Importa individualment el mòdul que vols fer servir.')
  }
  if (chosen.reduce((sum, f) => sum + f.size, 0) > limits.total)
    throw Error('Els recursos seleccionats del paquet RHI superen els 32 MiB.')
  const resources = chosen.map((f) => ({ name: f.name, bytes: readEntry(bytes, f, limits.resource) }))
  const selected = new Set(chosen.map((f) => f.name))
  const unsupported = files.map((f) => f.name).filter((n) => !selected.has(n) && runtimeName.test(n))
  if (!resources.length) warnings.push('El paquet RHI no conté cap recurs compatible sense ambigüitat.')
  return { resources, warnings, unsupported }
}
