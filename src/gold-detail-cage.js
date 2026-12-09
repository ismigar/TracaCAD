import { V } from './math.js'
import {
  cageNurbs,
  restNurbsSamples,
  prepareCageFit,
  fitCageControls,
  writeCageNurbs,
  measureCageNurbs,
  replaceCageFace,
} from './gold-detail-nurbs.js'

const key = 'traca.gold.cage.v1'
const vec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
const basis = (n, i, t) =>
  n === 1 ? 1 : n === 2 ? [1 - t, t][i] : [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3][i]
const pos = (k, dims) => [k % dims[0], Math.floor(k / dims[0]) % dims[1], Math.floor(k / (dims[0] * dims[1]))]

function shiftAt(p, box, dims, offsets) {
  const t = p.map((v, i) =>
    dims[i] === 1 ? 0 : Math.min(1, Math.max(0, (v - box[0][i]) / (box[1][i] - box[0][i]))),
  )
  const q = [...p]
  for (const [k, delta] of offsets) {
    const h = pos(k, dims),
      weight = h.reduce((w, i, j) => w * basis(dims[j], i, t[j]), 1)
    for (let i = 0; i < 3; i++) q[i] += weight * delta[i]
  }
  return q
}
export class GoldCage {
  constructor(model, ids, count) {
    if (count !== 2 && count !== 4) throw Error('La gàbia admet les configuracions 2 i 4 del paquet G Gold.')
    this.model = model
    this.ids = [...new Set(ids)].sort()
    this.count = count
    this.revision = model.revision
    this.nurbs = new Map()
    this.lastDeviation = null
    this.doc = model.doc
    model.editable(this.ids)
    const data = new Map()
    let saved = true,
      common = null,
      total = 0
    for (const id of this.ids) {
      const record = model.withObject(id, (g, a, t) => {
        let points, signature, structure, notes
        if (g instanceof model.r.Mesh) points = t(g.vertices()).toPoint3dArray()
        else if (g instanceof model.r.Point) points = [g.location]
        else {
          const n = cageNurbs(model.r, g, t)
          if (!n)
            throw Error(
              'Selecciona una malla, un punt, una corba NURBS o una superfície NURBS sense retalls.',
            )
          points = n.points
          signature = n.signature
          structure = {
            curve: n.curve,
            nu: n.nu,
            nv: n.nv,
            knots: n.knots,
            weights: n.weights,
            orders: n.orders,
          }
          if (n.brep) notes = { face: n.face.getUserStrings(), surface: n.underlying.getUserStrings() }
        }
        let state
        try {
          state = JSON.parse(a.getUserString(key) || 'null')
        } catch {}
        return { points, state, signature, structure, notes }
      })
      total += record.points.length
      if (total > 100000) throw Error('La gàbia interactiva admet un màxim de 100.000 vèrtexs.')
      if (!record.points.length || !record.points.every(vec))
        throw Error('La selecció conté geometria buida o invàlida.')
      const s = record.state
      if (
        !s ||
        s.version !== 1 ||
        s.count !== count ||
        s.nurbs !== record.signature ||
        !Array.isArray(s.members) ||
        s.members.join() !== this.ids.join() ||
        !Array.isArray(s.rest) ||
        s.rest.length !== record.points.length ||
        !s.rest.every(vec) ||
        s.box?.length !== 2 ||
        !s.box.every(vec) ||
        !Array.isArray(s.offsets) ||
        s.offsets.length > count ** 3 ||
        !s.offsets.every(
          (x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < count ** 3 && vec(x[1]),
        )
      )
        saved = false
      if (s && saved) {
        const shared = JSON.stringify([s.box, s.offsets])
        if (common && common !== shared) saved = false
        common = shared
      }
      data.set(id, record)
    }
    const first = data.values().next().value.state
    this.offsets = new Map()
    this.rest = new Map()
    if (saved) {
      this.box = first.box
      this.dims = this.box[0].map((v, k) => (this.box[1][k] - v > 1e-9 ? count : 1))
      this.offsets = new Map(first.offsets)
      if ([...this.offsets.keys()].some((i) => i >= this.dims.reduce((a, b) => a * b, 1))) saved = false
      const shift = (p) => shiftAt(p, this.box, this.dims, this.offsets)
      for (const record of data.values())
        if (saved) {
          const rest = record.state.rest
          const projected = record.structure
            ? fitCageControls(prepareCageFit(record.structure, rest), rest, shift)
            : rest.map(shift)
          saved = projected.every((p, i) => V.dist(p, record.points[i]) < 1e-6)
        }
    }
    if (!saved) {
      this.offsets = new Map()
      const min = [Infinity, Infinity, Infinity],
        max = min.map(() => -Infinity)
      for (const { points } of data.values())
        for (const p of points)
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], p[k])
            max[k] = Math.max(max[k], p[k])
          }
      this.box = [min, max]
      this.dims = min.map((v, k) => (max[k] - v > 1e-9 ? count : 1))
    }
    for (const [id, d] of data) this.rest.set(id, saved ? d.state.rest : d.points)
    for (const [id, d] of data)
      if (d.signature) {
        const samples = model.withObject(id, (g, _a, t) => restNurbsSamples(model.r, g, t, this.rest.get(id)))
        const notes = d.notes
        if (saved && notes && d.state.notes)
          for (const name of ['face', 'surface']) {
            const prior = d.state.notes[name]
            if (
              Array.isArray(prior) &&
              prior.every((v) => Array.isArray(v) && v.length === 2 && v.every((s) => typeof s === 'string'))
            )
              notes[name] = [...new Map([...prior, ...notes[name]])]
          }
        this.nurbs.set(id, {
          signature: d.signature,
          samples,
          notes,
          fit: prepareCageFit(d.structure, this.rest.get(id)),
        })
      }
    this.total = this.dims.reduce((a, b) => a * b, 1)
  }
  handle(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.total)
      throw Error('Punt de control de gàbia invàlid.')
    const ijk = pos(index, this.dims),
      base = this.box[0].map(
        (x, k) => x + (this.dims[k] === 1 ? 0 : ijk[k] / (this.dims[k] - 1)) * (this.box[1][k] - x),
      )
    return V.add(base, this.offsets.get(index) || [0, 0, 0])
  }
  move(index, delta) {
    this.handle(index)
    if (!vec(delta)) throw Error('El desplaçament de la gàbia ha de tenir tres components finits.')
    if (!delta.some(Boolean)) return false
    const m = this.model
    if (m.revision !== this.revision || m.doc !== this.doc)
      throw Error('La selecció ha canviat. Torna a obrir la gàbia.')
    m.editable(this.ids)
    const next = new Map(this.offsets),
      sum = V.add(next.get(index) || [0, 0, 0], delta)
    if (sum.some((v) => Math.abs(v) > 1e-12)) next.set(index, sum)
    else next.delete(index)
    let deviation = null
    m.change(() => {
      for (const id of this.ids)
        m.withObject(id, (g, a, t) => {
          const rest = this.rest.get(id)
          if (g instanceof m.r.Mesh) {
            const vs = t(g.vertices())
            if (vs.count !== rest.length) throw Error('La topologia de la malla ha canviat.')
            for (let i = 0; i < rest.length; i++)
              if (!vs.setPoint3dAt(i, shiftAt(rest[i], this.box, this.dims, next)))
                throw Error('Vèrtex de la gàbia invàlid.')
            g.destroyTopology()
            g.destroyTree()
            t(g.normals()).computeNormals()
          } else if (g instanceof m.r.Point) g.location = shiftAt(rest[0], this.box, this.dims, next)
          else {
            const s = cageNurbs(m.r, g, t),
              original = this.nurbs.get(id)
            if (!s || s.signature !== original?.signature)
              throw Error('Els pesos, nusos o graus NURBS han canviat.')
            const shift = (p) => shiftAt(p, this.box, this.dims, next)
            writeCageNurbs(s, fitCageControls(original.fit, rest, shift))
            const measured = measureCageNurbs(s, original.samples, shift)
            deviation = {
              max: Math.max(deviation?.max || 0, measured.max),
              samples: (deviation?.samples || 0) + measured.samples,
            }
            if (s.brep) {
              a.setUserString(
                key,
                JSON.stringify({
                  version: 1,
                  count: this.count,
                  box: this.box,
                  members: this.ids,
                  offsets: [...next],
                  rest,
                  nurbs: original.signature,
                  notes: original.notes,
                }),
              )
              replaceCageFace(m, id, g, a, t, s, original.notes)
              return
            }
          }
          if (!g.isValid) throw Error('El desplaçament ha generat geometria invàlida.')
          a.setUserString(
            key,
            JSON.stringify({
              version: 1,
              count: this.count,
              box: this.box,
              members: this.ids,
              offsets: [...next],
              rest,
              nurbs: this.nurbs.get(id)?.signature,
            }),
          )
        })
    })
    this.lastDeviation = deviation
    this.offsets = next
    this.revision = m.revision
    return true
  }
}
