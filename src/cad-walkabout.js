import { Vector3 } from 'three'
import { positionViewportCamera, rememberViewport } from './cad-viewport.js'

const numbers = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]
const rotate = (x, n) => (x >>> n) | (x << (32 - n))
// Synchronous SHA-256 is used only to identify a bounded shipped command stream at import time.
// No embedded script is interpreted or passed to an executable.
export function macroDigest(source) {
  const data = source instanceof Uint8Array ? source : new TextEncoder().encode(source),
    size = Math.ceil((data.length + 9) / 64) * 64,
    pad = new Uint8Array(size),
    dv = new DataView(pad.buffer),
    w = new Uint32Array(64)
  pad.set(data)
  pad[data.length] = 128
  dv.setUint32(size - 4, data.length * 8)
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  for (let off = 0; off < size; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + 4 * i)
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15],
        y = w[i - 2]
      w[i] =
        w[i - 16] +
        (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) +
        w[i - 7] +
        (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10))
    }
    let [a, b, c, d, e, f, g, h] = state
    for (let i = 0; i < 64; i++) {
      const t1 =
          h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + numbers[i] + w[i],
        t2 = (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    for (const [i, x] of [a, b, c, d, e, f, g, h].entries()) state[i] += x
  }
  return Array.from(state, (x) => x.toString(16).padStart(8, '0')).join('')
}
const knownWalks = new Map([
  ['de20ffc4f9ad7b2e193bd8a48bc91ef90698c7778091aab45b2810ad07fb30c7', 'WalkStep 0.005'],
  ['1f53f822ecc8bc392ab4fbfff71ae6241878e2ecc0e7f0f74cd9af99723e51cf', 'WalkStep 0.01'],
  ['46fabdffe4652f58bdabdebbac00c37750099b8a512c492a1b97633cc4d4f4d3', 'WalkStep 0.05'],
  ['4387d18d31c9dc2e523e5efe439c1c29f23eed4e42c52c54ba9dd8e899ec641d', 'WalkStep 0.1'],
  ['b041e93abd1e3584e86ae3a84903f607022672f05cb3ed21bd442e3ff597226c', 'WalkStep 0.5'],
  ['d20a644df211b84abe2daaa7f7de7a8be849006d53ff1f486a46c896979e7ae7', 'WalkStep'],
  ['86f110b71c8b41cb1238cda371b801f46ced87942858eb9667cf5065f2024cd3', 'WalkForward'],
  ['1863c80ecc2e3ebaf68b363ed2f46906b73abdf12d4849f3e8a6bc466653f0b4', 'WalkBack'],
  ['5d6fa21eec86863788c4b03f525b63f75458912ae81432cbcabcb10f5f4ef46b', 'WalkLeft'],
  ['f724cbce5e39ba8792986c4240fff85b1e56ce9ac7935a2db2ef71cdd63ae83e', 'WalkRight'],
  ['284167caadf653f5e03caab473c6fd2268f49cd98c87909d06704f66e4999931', 'WalkUp'],
  ['226a8b9ac044398674d3874346198f1d6803047806a4ea1c8ed4120eca797f99', 'WalkDown'],
])
export const walkMacro = (source) =>
  source.length <= 4096 && knownWalks.get(macroDigest(source.trim().replace(/\s+/g, ' ')))
const names = {
  Forward: 'Endavant',
  Back: 'Enrere',
  Left: 'A l’esquerra',
  Right: 'A la dreta',
  Up: 'Amunt',
  Down: 'Avall',
}
export const walkCommands = {
  WalkAbout: ['Activa o desactiva la navegació a peu', 'Vistes', []],
  WalkStep: [
    'Pas de navegació a peu',
    'Vistes',
    [{ type: 'number', measure: 'factor', label: 'Factor del pas' }],
  ],
  ...Object.fromEntries(
    Object.entries(names).map(([name, label]) => ['Walk' + name, ['Navega · ' + label, 'Vistes', []]]),
  ),
}
export function executeWalkAbout(views, cmd, args) {
  if (!Object.hasOwn(walkCommands, cmd)) return false
  if (cmd === 'WalkStep') {
    if (!Number.isFinite(args[0])) throw Error('El pas ha de ser un número finit.')
    views.walkStep = args[0]
    return true
  }
  const v = views.views.find((x) => x.name === views.active)
  if (!v) throw Error('Cal una vista activa.')
  if (cmd === 'WalkAbout') {
    if (!v.camera.isPerspectiveCamera) throw Error('Cal una vista en perspectiva.')
    v.walkAbout = !v.walkAbout
    views.draw()
    return true
  }
  if (v.lockedProjection) throw Error('La projecció de la vista està blocada.')
  moveWalkStep(views,v,cmd)
  return true
}

function moveWalkStep(views, v, cmd, scale = 1) {
  views.camera(v)
  rememberViewport(views,v.name)
  const d = v.center.clone().sub(v.camera.position),
    size = (views.walkStep ?? 0.05)*scale
  const [x, y, z] = {
    Forward: [d.x, d.y, 0],
    Back: [-d.x, -d.y, 0],
    Left: [-d.y, d.x, 0],
    Right: [d.y, -d.x, 0],
    Up: [0, 0, Math.hypot(d.x, d.y)],
    Down: [0, 0, -Math.hypot(d.x, d.y)],
  }[cmd.slice(4)]
  v.center.x += x * size
  v.center.y += y * size
  v.center.z += z * size
  views.draw()
}

export const isWalking = v => Boolean(v?.walkAbout && v.camera.isPerspectiveCamera && !v.lockedProjection)

const walkKeys = {ArrowUp:'WalkForward', ArrowDown:'WalkBack', ArrowLeft:'WalkLeft', ArrowRight:'WalkRight'}

export function walkKey(views, key) {
  const view = views.views.find(v => v.name === views.active)
  if (!isWalking(view)) return false
  if (Object.hasOwn(walkKeys,key)) return executeWalkAbout(views,walkKeys[key],[])
  if (key !== 'PageUp' && key !== 'PageDown') return false
  const factor = key === 'PageUp' ? 2 : .5
  views.walkStep = Math.min(.5,Math.max(.0001,(views.walkStep ?? .05)*factor))
  return true
}

export function walkWheel(views, view, delta, zoom) {
  if (!delta) return
  if (!zoom) {
    moveWalkStep(views,view,delta < 0 ? 'WalkForward' : 'WalkBack',Math.min(3,Math.abs(delta)/100))
    return
  }
  rememberViewport(views,view.name)
  view.span = Math.max(.0001,Math.min(1e10,view.span*Math.exp(Math.max(-180,Math.min(180,delta))*.002)))
  views.draw()
}

const worldUp = new Vector3(0,0,1)
export function dragWalkCamera(views, view, drag, dx, dy) {
  if (!isWalking(view) || (!dx && !dy)) return
  const eye = view.camera.position.clone(), target = view.center.clone()
  const right = new Vector3().setFromMatrixColumn(view.camera.matrixWorld,0)
  const up = new Vector3().setFromMatrixColumn(view.camera.matrixWorld,1)
  if (!drag.remembered) rememberViewport(views,view.name)
  if (drag.kind === 'walkOrbit' && !drag.walkTargeted) {
    const hit = views.hit(view,{x:view.width/2,y:view.height/2},true)
    if (hit && eye.distanceTo(new Vector3(...hit.point)) > 1e-8) target.fromArray(hit.point)
    drag.walkTargeted = true
  }
  drag.remembered = true
  if (drag.kind === 'walkDolly') {
    const offset = eye.clone().sub(target)
    const span = Math.max(.0001,Math.min(1e10,view.span*Math.exp(Math.max(-2,Math.min(2,dy*.009)))))
    eye.copy(target).addScaledVector(offset,span/view.span)
  } else {
    const offset = eye.clone().sub(target)
    const yaw = -dx*.009
    offset.applyAxisAngle(worldUp,yaw)
    up.applyAxisAngle(worldUp,yaw)
    right.applyAxisAngle(worldUp,yaw)
    const elevation = Math.asin(Math.max(-1,Math.min(1,offset.z/offset.length())))
    const pitch = Math.max(-1.55,Math.min(1.55,elevation+dy*.009))-elevation
    offset.applyAxisAngle(right,-pitch)
    up.applyAxisAngle(right,-pitch)
    if (drag.kind === 'walkOrbit') eye.copy(target).add(offset)
    else target.copy(eye).sub(offset)
  }
  positionViewportCamera(view,eye.toArray(),target.toArray(),up.toArray())
}
