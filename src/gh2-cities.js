import { unzlibSync } from 'three/addons/libs/fflate.module.js'
import { roads } from './gh2-road-data.js'
const names = [null, 'Amsterdam', 'Amersfoort', 'Delft', 'Maastricht', 'Nijmegen']
const cache = new Map()
const unitsToMetres = {
  0: 1,
  1: 0.000001,
  2: 0.001,
  3: 0.01,
  4: 1,
  5: 1000,
  6: 2.54e-8,
  7: 0.0000254,
  8: 0.0254,
  9: 0.3048,
  10: 1609.344,
  12: 1e-10,
  13: 1e-9,
  14: 0.1,
  15: 10,
  16: 100,
  17: 1000000,
  18: 1e9,
  19: 0.9144,
}
const modelMetres = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048, µm: 1e-6, u: 1 }
const lengthUnits = { µm: 1, μm: 1, mm: 2, cm: 3, m: 4, km: 5, in: 8, ft: 9, mi: 10, yd: 19 }
export function unitPinValue(value, model) {
  if (value?.kind === 'gh2Units') return value
  if (typeof value === 'string' && value.trim().toLowerCase() === 'rhino')
    return { kind: 'gh2Units', system: 4, factor: modelMetres[model?.units ?? 'u'] }
  const match = typeof value === 'string' && /^\s*(\d+(?:\.\d+)?)\s*(µm|μm|mm|cm|km|m|in|ft|mi|yd)\s*$/i.exec(value)
  if (!match || !(Number(match[1]) > 0)) throw Error('Unitat de longitud GH2 desconeguda.')
  return { kind: 'gh2Units', system: lengthUnits[match[2].toLowerCase()], factor: Number(match[1]) }
}
export function cityGraph([index, elevation, speed], p = {}) {
  const name = names[index],
    data = roads[name]
  if (!data || !Number.isFinite(elevation) || ![0, 1, 2].includes(speed))
    throw Error('Ciutat, elevació o velocitat fora de les opcions GH2.')
  const scale = metresPerUnit(p)
  if (!cache.has(name)) {
    const packed = Uint8Array.from(atob(data.pointsAndRoads), (c) => c.charCodeAt(0))
    cache.set(name, JSON.parse(new TextDecoder().decode(unzlibSync(packed))))
  }
  const [xs, ys, zs, a, b, oneWay, speeds] = cache.get(name)
  return [
    {
      kind: 'gh2Network',
      nodes: xs.map((x, i) => ({
        p: [(x * data.scale) / scale, (ys[i] * data.scale) / scale, (zs[i] * 0.1 * elevation) / scale],
        meta: {},
      })),
      edges: a.map((s, i) => ({
        a: s,
        b: b[i],
        both: !oneWay[i],
        meta: speed && speeds[i] > 0 ? { Speed: speeds[i] / (speed === 2 ? 1.609344 : 1) } : {},
      })),
    },
  ]
}
export function metresPerUnit(p) {
  const pin=p.gh2Units
  const scale=pin ? unitsToMetres[pin.system]*pin.factor : modelMetres[p.model?.units ?? 'u']
  if (!(scale>0 && Number.isFinite(scale))) throw Error('Unitat de mesura GH2 desconeguda.')
  return scale
}
