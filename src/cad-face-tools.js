import { V } from './math.js'
import { toNewKernel, toEditorKernel } from './cad-kernel-bridge.js'

const choose = { type: 'faces', label: 'Clica cares i prem Retorn, o escriu índexs (1,3-5)' }
const distance = { type: 'pointOrNumber', label: 'Distància d’extrusió o punt de destinació' }
const cad = (label, ...specs) => [label, 'Superfícies', specs, 1]
export const faceCommands = {
  ExtractBadSrf: cad('Separa les cares defectuoses de les polisuperfícies'),
  ExtractSrf: cad('Extreu cares de polisuperfície', choose),
  DupFaceBorder: cad('Duplica els contorns de les cares', choose),
  DeleteFaces: cad('Elimina cares de polisuperfície o malla', choose),
  ExtrudeSurface: cad('Extrusió de superfície tapada', distance),
  ExtrudeSurfaceDelete: cad('Extrusió i elimina la superfície d’entrada', distance),
  ExtrudeSurfaceOpen: cad('Extrusió de superfície oberta', distance),
}
export function parseFaceIndices(value, count) {
  if (Array.isArray(value)) {
    if (value.length && value.every((i) => Number.isSafeInteger(i) && i >= 0 && i < count))
      return [...new Set(value)].sort((a, b) => a - b)
  } else if (typeof value === 'string' && /^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(value.trim())) {
    const set = new Set()
    for (const pair of value.trim().split(',')) {
      const [a, b = a] = pair.split('-').map(Number)
      if (a < 1 || b < a || b > count) throw Error('Índex de cara fora de l’interval 1–' + count + '.')
      for (let i = a; i <= b; i++) set.add(i - 1)
    }
    return [...set].sort((a, b) => a - b)
  }
  throw Error('Indica números de cara entre 1 i ' + count + '.')
}
function asBrep(r, g, own) {
  if (g instanceof r.Brep) return g
  if (g instanceof r.Extrusion) return own(g.toBrep(true))
  if (g instanceof r.Surface) return own(r.Brep.createFromSurface(g))
  throw Error('Selecciona cares de superfícies, extrusions o polisuperfícies.')
}
function subset(model, brep, faces, indices, own) {
  if (indices.length === 1) return own(own(faces.get(indices[0])).duplicateFace(false))
  if (indices.length === faces.count) return own(brep.duplicate())
  const source = toNewKernel(model, brep, own),
    result = own(source.duplicateSubBrep(indices))
  const back = toEditorKernel(model, result, own)
  if (!(back instanceof model.r.Brep) || own(back.faces()).count !== indices.length)
    throw Error('El nucli 3DM no ha validat les cares extretes.')
  return back
}
function replace(model, id, shape, attrs) {
  if (shape && !shape.isValid) throw Error('La geometria restant és invàlida.')
  model.objects.delete(id)
  if (shape && model.checkId(model.objects.add(shape, attrs)) !== id)
    throw Error('No s’ha conservat la identitat de la geometria restant.')
}
function faceBorders(model, face, brep, attrs, own) {
  const out = [],
    loops = own(face.loops),
    edges = own(brep.edges())
  for (let i = 0; i < loops.count; i++) {
    const loop = own(loops.get(i)),
      trims = own(loop.trims),
      segments = []
    for (let j = 0; j < trims.count; j++) {
      const trim = own(trims.get(j)),
        index = trim.edgeIndex
      if (index < 0) continue
      const edge = own(own(edges.get(index)).duplicate())
      if (trim.isReversed) edge.reverse()
      segments.push(edge)
    }
    if (!segments.length) continue
    let curve = segments[0]
    if (segments.length > 1) {
      curve = own(new model.r.PolyCurve())
      for (const s of segments)
        if (!curve.appendSegment(s)) throw Error('No s’ha pogut recuperar el contorn exacte de la cara.')
    }
    if (!curve.isValid || !curve.isClosed) throw Error('El contorn de la cara no és tancat.')
    out.push(model.checkId(model.objects.addCurve(curve, attrs)))
  }
  return out
}
function extrude(model, cmd, ids, [amount], axes) {
  const r = model.r,
    output = []
  for (const id of ids)
    model.withObject(id, (g, attr, t) => {
      const brep = asBrep(r, g, t),
        faces = t(brep.faces())
      if (faces.count !== 1) throw Error('Selecciona una superfície individual per extruir-la.')
      const face = t(faces.get(0)),
        uv = [0, 1].map((i) => {
          const d = face.domain(i)
          return (d[0] + d[1]) / 2
        }),
        base = face.pointAt(...uv)
      let n = face.isPlanar(model.settings.modelAbsoluteTolerance) ? face.normalAt(...uv) : axes.n
      if (face.orientationIsReversed) n = V.mul(n, -1)
      const distance = Array.isArray(amount) ? V.dot(V.sub(amount, base), n) : amount
      if (!Number.isFinite(distance) || Math.abs(distance) < 1e-9)
        throw Error('La distància d’extrusió és nul·la.')
      const path = t(new r.LineCurve(base, V.add(base, V.mul(n, distance)))),
        solid = cmd !== 'ExtrudeSurfaceOpen',
        result = t(face.createExtrusion(path, solid))
      if (!result?.isValid || (solid && !result.isSolid))
        throw Error('El nucli no ha pogut construir l’extrusió de la superfície.')
      output.push(model.checkId(model.objects.addBrep(result, attr)))
    })
  if (cmd === 'ExtrudeSurfaceDelete') model.remove(ids)
  return output
}
export function faceToolOption(cmd, raw) {
  if (cmd !== 'ExtractSrf') return null
  const m = /^_?(copy|joinoutput|outputlayer)=_?(\w+)$/i.exec(raw)
  if (!m) return null
  const key = m[1].toLowerCase(),
    value = m[2].toLowerCase()
  if (!(key === 'outputlayer' ? ['current', 'input'] : ['yes', 'no']).includes(value))
    throw Error('Valor d’extracció de cares invàlid.')
  return { key, value }
}
export function executeFaceTool(model, cmd, ids, args, axes, opts = {}) {
  model.editable(ids)
  if (cmd.startsWith('ExtrudeSurface')) return extrude(model, cmd, ids, args, axes)
  const selected = args[0],
    out = []
  for (const id of ids)
    model.withObject(id, (g, attr, t) => {
      const choice = selected instanceof Map ? selected.get(id) : selected
      if (!choice) return
      if (cmd === 'DeleteFaces' && g instanceof model.r.Mesh) {
        const f = t(g.faces()),
          remove = new Set(parseFaceIndices(choice, f.count)),
          remaining = []
        for (let i = 0; i < f.count; i++) if (!remove.has(i)) remaining.push(f.get(i))
        if (!remaining.length) {
          model.objects.delete(id)
          return
        }
        f.clear()
        for (const [a, b, c, d] of remaining) {
          if (c === d) f.addTriFace(a, b, c)
          else f.addQuadFace(a, b, c, d)
        }
        t(g.vertices()).cullUnused()
        t(g.normals()).computeNormals()
        g.compact()
        if (!g.isValid) throw Error('La malla resultant és invàlida.')
        out.push(id)
        return
      }
      const brep = asBrep(model.r, g, t),
        faces = t(brep.faces()),
        indices = parseFaceIndices(choice, faces.count)
      if (cmd === 'DupFaceBorder') {
        for (const i of indices) out.push(...faceBorders(model, t(faces.get(i)), brep, attr, t))
        return
      }
      const picked = new Set(indices),
        left = Array.from({ length: faces.count }, (_, i) => i).filter((i) => !picked.has(i))
      const keep = opts.copy === 'yes'
      const parts =
        cmd === 'DeleteFaces'
          ? []
          : opts.joinoutput === 'yes'
            ? [subset(model, brep, faces, indices, t)]
            : indices.map((i) => subset(model, brep, faces, [i], t))
      if (!keep) {
        const remaining = left.length ? subset(model, brep, faces, left, t) : null
        replace(model, id, remaining, attr)
        if (remaining && cmd === 'DeleteFaces') out.push(id)
      }
      for (const shape of parts) {
        if (!shape || (cmd !== 'ExtractBadSrf' && !shape.isValid)) throw Error('La cara extreta és invàlida.')
        const added = model.checkId(model.objects.addBrep(shape, attr))
        model.withObject(added, (_, a) => {
          a.removeFromAllGroups()
          if (opts.outputlayer === 'current') a.layerIndex = model.activeLayer
        })
        out.push(added)
      }
    })
  return out
}

export async function findBadFaces(model, ids, bridge) {
  model.editable(ids)
  const result=new Map()
  for (const id of ids) {
    const geometry=model.withObject(id,(brep,attr,own)=>{
      if (!(brep instanceof model.r.Brep) || own(brep.faces()).count<2 || brep.isValid) return null
      return brep.encode()
    })
    if (!geometry) continue
    const request={operation:'brep-invalid-faces',geometry}
    const channel=globalThis.webkit?.messageHandlers?.geometryKernel
    if (!bridge && !channel) throw Error('El diagnòstic de cares necessita el nucli geomètric del Mac.')
    const indices=await (bridge ? bridge(request) : channel.postMessage(request))
    if (!Array.isArray(indices) || indices.some(i=>!Number.isSafeInteger(i) || i<0))
      throw Error('El diagnòstic del nucli és invàlid.')
    if (indices.length) result.set(id,indices)
  }
  return result
}
