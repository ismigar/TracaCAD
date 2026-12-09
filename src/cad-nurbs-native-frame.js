import { Matrix4 } from 'three'
import { V } from './math.js'
import { view, uint, doubles, guid, equal, nested, chunk, at } from './cad-nurbs-archive.js'

const frameGuid = guid('1fc9e6c1-f05d-40e1-a8b4-f5f8cbeae9a1')
const appGuid = guid('e2143a46-bb01-4b0c-ac4d-c34b5652fae0')
const classObject = 0x27ffa,
  userData = 0x27ffd,
  userHeader = 0x2fff9,
  classEnd = 0x80027fff,
  anonymous = 0x40008000
export const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const toMatrix = (a) => new Matrix4().set(...a)
const toRows = (m) => m.transpose().toArray()

export function inverse(a) {
  const m = toMatrix(a)
  if (!Number.isFinite(m.determinant()) || Math.abs(m.determinant()) < 1e-21)
    throw Error('El pla de simetria té una transformació singular.')
  return toRows(m.invert())
}
export const multiply = (a, b) => toRows(toMatrix(a).multiply(toMatrix(b)))
const apply = (m, p, w) =>
  [0, 1, 2].map((i) => m[i * 4] * p[0] + m[i * 4 + 1] * p[1] + m[i * 4 + 2] * p[2] + m[i * 4 + 3] * w)

export function transformHistoryPlane(r, m) {
  const [, , , origin, normal] = r.args
  const x = V.unit(V.cross(r.axes.n, normal)),
    y = V.cross(normal, x)
  const px = V.unit(apply(m, x, 0)),
    py = apply(m, y, 0),
    n = V.unit(V.cross(px, py))
  if (Math.hypot(...n) < 0.99) throw Error('El pla de simetria ha degenerat en transformar la peça.')
  r.args[3] = apply(m, origin, 1)
  r.args[4] = n
  r.axes = { x: px, y: V.mul(n, -1), n: V.cross(n, px) }
}
const unbase = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
function base(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 24576) s += String.fromCharCode(...bytes.subarray(i, i + 24576))
  return btoa(s)
}
function envelope(geometry) {
  const encoding = geometry.encode(),
    b = unbase(encoding.data),
    c = at(b, 0)
  if (c?.t !== classObject || c.end !== b.length)
    throw Error('La geometria no té una classe OpenNURBS reconeixible.')
  const rows = []
  let frame
  for (let p = c.start; p < c.end; ) {
    const r = at(b, p)
    if (!r || r.end > c.end) break
    if (r.t === userData && b[r.start] === 0x22) {
      const h = at(b, r.start + 1)
      if (
        h?.t === userHeader &&
        h.start + 180 <= h.end &&
        equal(b.subarray(h.start, h.start + 16), frameGuid) &&
        equal(b.subarray(h.start + 16, h.start + 32), frameGuid)
      ) {
        const v = at(b, h.end)
        if (v?.t !== anonymous || v.end !== r.end || v.end - v.start !== 132)
          throw Error('La transformació nativa del pla no és compatible.')
        // ON_UserData records its transform in the header. This specific class also
        // archives it in its payload. Keep both in sync when writing from a host
        // that sees this application-defined class as generic ON_UnknownUserData.
        frame = Array.from({ length: 16 }, (_, i) => view(b).getFloat64(v.start + i * 8, true))
        if (!frame.every(Number.isFinite))
          throw Error('La transformació del pla conté valors no vàlids.')
        p = r.end
        continue
      }
    }
    rows.push(r)
    p = r.end
  }
  if (rows.at(-1)?.t !== classEnd || rows.at(-1).end !== c.end)
    throw Error('La classe geomètrica del document és incompleta.')
  return { encoding, b, rows, frame }
}
export const readNativeFrame = (g) => envelope(g).frame || identity
export function attachNativeFrame(model, g, keep) {
  const { encoding, b, rows } = envelope(g),
    value = doubles(identity)
  const header = chunk(userHeader, [
    frameGuid,
    frameGuid,
    uint(1),
    value,
    appGuid,
    Uint8Array.of(1),
    uint(encoding.archive3dm),
    uint(encoding.opennurbs),
  ])
  const frame = chunk(userData, [Uint8Array.of(0x22), nested(header), nested(chunk(anonymous, [value]))])
  const before = rows.slice(0, -1).map((r) => nested(b.subarray(r.p, r.end))),
    last = rows.at(-1)
  const native = chunk(classObject, [...before, nested(frame), nested(b.subarray(last.p, last.end))])
  const result = keep(model.r.CommonObject.decode({ ...encoding, data: base(native) }))
  if (!result?.isValid) throw Error('No s’ha pogut desar el pla de simetria amb la geometria.')
  return result
}
