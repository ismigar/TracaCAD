// GH_IO stores a tree of named, indexed, typed records. Same-format writes retain each
// original binary value or XML element, including plug-in data that Traça does not interpret.
import { deflateSync } from 'three/addons/libs/fflate.module.js'
import { archiveBase64 } from './gh-files.js'

const utf8 = new TextEncoder()
const floatText = (n) =>
  Number.isNaN(n)
    ? 'NaN'
    : n === Infinity
      ? 'Infinity'
      : n === -Infinity
        ? '-Infinity'
        : Object.is(n, -0)
          ? '-0'
          : String(n)
const typeNames = Object.fromEntries(
  [
    [1, 'bool'],
    [2, 'byte'],
    [3, 'int32'],
    [4, 'int64'],
    [5, 'single'],
    [6, 'double'],
    [7, 'decimal'],
    [8, 'date'],
    [9, 'guid'],
    [10, 'string'],
    [20, 'bytearray'],
    [21, 'doublearray'],
    [30, 'drawing_point'],
    [31, 'drawing_pointf'],
    [32, 'drawing_size'],
    [33, 'drawing_sizef'],
    [34, 'drawing_rectangle'],
    [35, 'drawing_rectanglef'],
    [36, 'drawing_color'],
    [37, 'drawing_bitmap'],
    [50, 'point2d'],
    [51, 'point3d'],
    [52, 'point4d'],
    [60, 'interval1d'],
    [61, 'interval2d'],
    [70, 'line'],
    [71, 'boundingbox'],
    [72, 'plane'],
    [80, 'version'],
  ].map(([k, v]) => [k, 'gh_' + v]),
)
const axes = new Map(
  [
    [30, 'X Y'],
    [31, 'X Y'],
    [32, 'W H'],
    [33, 'W H'],
    [34, 'X Y W H'],
    [35, 'X Y W H'],
    [50, 'X Y'],
    [51, 'X Y Z'],
    [52, 'X Y Z W'],
    [60, 'A B'],
    [61, 'Au Bu Av Bv'],
    [70, 'Ax Ay Az Bx By Bz'],
    [71, 'Xmin Ymin Zmin Xmax Ymax Zmax'],
    [72, 'Ox Oy Oz Xx Xy Xz Yx Yy Yz'],
    [80, 'Major Minor Revision'],
  ].map(([k, v]) => [k, v.split(' ')]),
)
const integerShapes = new Set([30, 32, 34, 80])
const singleShapes = new Set([31, 33, 35])
const fail = (message) => {
  throw Error('No s’ha pogut escriure el fitxer Grasshopper. ' + message)
}
function numeric(size, method, value) {
  const out = new Uint8Array(size)
  new DataView(out.buffer)[method](0, value, true)
  return out
}
const i32 = (v) => numeric(4, 'setInt32', v)
const f32 = (v) => numeric(4, 'setFloat32', v)
const f64 = (v) => numeric(8, 'setFloat64', v)
function join(arrays) {
  let size = 0
  for (const a of arrays) size += a.length
  if (size > 96 * 1024 * 1024) fail('L’arxiu supera els 96 MiB.')
  const bytes = new Uint8Array(size)
  let at = 0
  for (const a of arrays) {
    bytes.set(a, at)
    at += a.length
  }
  return bytes
}
function binaryString(s) {
  const data = utf8.encode(s),
    prefix = []
  let n = data.length
  while (n >= 128) {
    prefix.push((n % 128) + 128)
    n = Math.floor(n / 128)
  }
  prefix.push(n)
  return join([Uint8Array.from(prefix), data])
}
function decimalParts(raw) {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
    word = (i) => BigInt(v.getUint32(i, true))
  return {
    mantissa: word(0) | (word(4) << 32n) | (word(8) << 64n),
    scale: (v.getUint32(12, true) >>> 16) & 255,
    negative: !!(v.getUint32(12, true) >>> 31),
  }
}
function decimalText(raw) {
  const { mantissa, scale, negative } = decimalParts(raw)
  const digits = String(mantissa).padStart(scale + 1, '0')
  return (negative ? '-' : '') + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
}
function decimalBytes(s) {
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(s)
  if (!m) fail('Decimal GH_IO invàlid.')
  const scale = (m[3] || '').length,
    n = BigInt(m[2] + (m[3] || ''))
  if (scale > 28 || n >= 1n << 96n) fail('Decimal fora del rang GH_IO.')
  const flags = (scale << 16) | (m[1] === '-' ? 0x80000000 : 0)
  return join([0, 32, 64].map((b) => i32(Number((n >> BigInt(b)) & 0xffffffffn))).concat([i32(flags)]))
}
function streamBytes(item) {
  const el = item.element?.getElementsByTagName(item.type === 37 ? 'bitmap' : 'stream')[0]
  if (!el) fail('Falta el contingut binari de ' + item.name + '.')
  const bytes = Uint8Array.from(atob((el.textContent || '').replace(/\s/g, '')), (c) => c.charCodeAt(0))
  const n = Number(el.getAttribute('length'))
  if (!Number.isSafeInteger(n) || n !== bytes.length) fail('Mida de flux invàlida a ' + item.name + '.')
  return bytes
}
function binaryValue(i) {
  if (i.raw) return i.raw
  const t = i.type,
    v = i.value
  if (axes.has(t)) {
    const a = axes.get(t)
    if (!Array.isArray(v) || v.length !== a.length) fail('Coordenades invàlides a ' + i.name + '.')
    return join(v.map(integerShapes.has(t) ? i32 : singleShapes.has(t) ? f32 : f64))
  }
  switch (t) {
    case 1:
      return Uint8Array.of(v ? 1 : 0)
    case 2:
      return Uint8Array.of(v)
    case 3:
      return i32(v)
    case 4:
    case 8:
      return numeric(8, 'setBigInt64', BigInt(v))
    case 5:
      return f32(v)
    case 6:
      return f64(v)
    case 7:
      return decimalBytes(i.element?.textContent.trim() ?? String(v))
    case 9: {
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) fail('GUID invàlid.')
      const s = v
        .replaceAll('-', '')
        .match(/../g)
        .map((h) => parseInt(h, 16))
      return Uint8Array.from([3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15], (n) => s[n])
    }
    case 10:
      return binaryString(v)
    case 20:
    case 21:
    case 37: {
      const bytes = streamBytes(i)
      if (t === 21 && bytes.length % 8) fail('Vector de doubles no alineat.')
      return join([i32(t === 21 ? bytes.length / 8 : bytes.length), bytes])
    }
    case 36: {
      const argb = i.element?.textContent.trim()
      if (argb === 'empty') return Uint8Array.of(0, 0, 0, 0)
      if (![v.a, v.r, v.g, v.b].every((n) => Number.isInteger(n) && n >= 0 && n <= 255))
        fail('Color no representable a ' + i.name + '.')
      return Uint8Array.of(v.b, v.g, v.r, v.a)
    }
    default:
      fail('Tipus GH_IO desconegut (' + t + ').')
  }
}
function binaryChunk(root, pieces) {
  pieces.push(binaryString(root.name), i32(root.index), i32(root.items.length), i32(root.chunks.length))
  for (const i of root.items) pieces.push(binaryString(i.name), i32(i.index), i32(i.type), binaryValue(i))
  for (const c of root.chunks) binaryChunk(c, pieces)
}
export function binaryGHArchive(root) {
  const pieces = []
  binaryChunk(root, pieces)
  return deflateSync(join(pieces))
}
function xmlText(s) {
  const text = String(s)
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text))
    fail('Hi ha un caràcter que XML 1.0 no admet.')
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
const attr = (value) =>
  xmlText(value)
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '&#10;')
    .replaceAll('\r', '&#13;')
    .replaceAll('\t', '&#9;')
const attributes = (i) => ' name="' + attr(i.name) + '"' + (i.index >= 0 ? ' index="' + i.index + '"' : '')
function xmlBody(i) {
  const t = i.type,
    v = i.value
  if (axes.has(t))
    return axes
      .get(t)
      .map((name, n) => '<' + name + '>' + floatText(v[n]) + '</' + name + '>')
      .join('')
  if (t === 36) return '<ARGB>' + [v.a, v.r, v.g, v.b].join(';') + '</ARGB>'
  if (t === 7 && i.raw) return decimalText(i.raw)
  if (t === 20 || t === 21 || t === 37) {
    if (!i.raw) fail('No es pot recuperar el flux de ' + i.name + '.')
    const bytes = i.raw.subarray(4)
    const tag = t === 37 ? 'bitmap' : 'stream'
    return '<' + tag + ' length="' + bytes.length + '">' + archiveBase64(bytes) + '</' + tag + '>'
  }
  if (t === 5 || t === 6) return floatText(v)
  // Entity references preserve CR under XML line-end normalization.
  return xmlText(v).replaceAll('\r', '&#13;')
}
function xmlItem(i) {
  if (!typeNames[i.type]) fail('Tipus GH_IO desconegut (' + i.type + ').')
  return (
    '<item' +
    attributes(i) +
    ' type_name="' +
    typeNames[i.type] +
    '" type_code="' +
    i.type +
    '">' +
    xmlBody(i) +
    '</item>'
  )
}
function xmlChunk(c, root = false) {
  const tag = root ? 'Archive' : 'chunk'
  return (
    '<' +
    tag +
    attributes(c) +
    '>' +
    (c.items.length
      ? '<items count="' + c.items.length + '">' + c.items.map(xmlItem).join('') + '</items>'
      : '') +
    (c.chunks.length
      ? '<chunks count="' + c.chunks.length + '">' + c.chunks.map((k) => xmlChunk(k)).join('') + '</chunks>'
      : '') +
    '</' +
    tag +
    '>'
  )
}
function children(el, name) {
  return Array.from(el.childNodes).filter((n) => n.nodeType === 1 && n.localName.toLowerCase() === name)
}
function reconcile(el, list, groupName, tag, toElement) {
  const doc = el.ownerDocument
  let group = children(el, groupName)[0]
  if (!group && !list.length) return
  if (!group) {
    group = doc.createElement(groupName)
    el.appendChild(group)
  }
  const desired = list.map(toElement),
    current = children(group, tag)
  if (current.length === desired.length && current.every((e, i) => e === desired[i])) return
  group.setAttribute('count', String(desired.length))
  const retained = new Set(desired)
  for (const old of current) if (!retained.has(old)) group.removeChild(old)
  let cursor = children(group, tag)[0] || null
  for (const e of desired) {
    if (e !== cursor) group.insertBefore(e, cursor)
    else {
      let n = e.nextSibling
      while (n && !(n.nodeType === 1 && n.localName.toLowerCase() === tag)) n = n.nextSibling
      cursor = n
    }
  }
}
function applyXml(c, doc) {
  let el = c.element
  if (!el) {
    el = doc.createElement('chunk')
    el.setAttribute('name', c.name)
  }
  if (c.index >= 0 && el.getAttribute('index') !== String(c.index))
    el.setAttribute('index', String(c.index))
  reconcile(el, c.items, 'items', 'item', (i) => {
    if (i.element) return i.element
    const item = new DOMParser().parseFromString(xmlItem(i), 'application/xml').documentElement
    return doc.importNode(item, true)
  })
  reconcile(el, c.chunks, 'chunks', 'chunk', (child) => applyXml(child, doc))
  return el
}
export function xmlGHArchive(root) {
  let body
  if (root.element) {
    const doc = root.element.ownerDocument
    applyXml(root, doc)
    body = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^?]*\?>\s*/i, '')
  } else body = xmlChunk(root, true)
  const bytes = utf8.encode('<?xml version="1.0" encoding="utf-8"?>\n' + body)
  if (bytes.length > 96 * 1024 * 1024) fail('L’arxiu XML supera els 96 MiB.')
  return bytes
}
