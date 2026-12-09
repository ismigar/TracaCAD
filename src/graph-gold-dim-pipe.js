import { V } from './math.js'
import { owned } from './model.js'
import { withCurve, withNative } from './graph-curves.js'
import { pipeShape } from './cad-pipes.js'
import { toEditorKernel } from './cad-kernel-bridge.js'

export const goldDimPipeGuids = {
  '888f9c3c-f1e1-4344-94b0-5ee6a45aee11': 'goldPipeVariable',
  'dd8adea0-2aec-45eb-9709-4c061d055935': 'goldDefineLinearDimension',
}
function numeric(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value)
  if (!Number.isFinite(value)) throw Error('Cal un nombre finit.')
  return value
}
const native = (g, name) => ({kind: 'shape', op:'Native', args:[g.encode()], typeName:'Rhino.Geometry.' + name})
function variablePipe([rail, stations, radii, cap = 0], params) {
  const style = ['none', 'flat', 'round'][numeric(cap)]
  if (!style) throw Error('La tapa del tub ha de ser 0, 1 o 2.')
  return withCurve(rail, params, (g, r) => owned((keep) => {
    const model = params.model || {r, settings:{modelAbsoluteTolerance: .001}}
    const pipe = pipeShape(model, g, radii.map(numeric), g.isClosed ? 'none' : style, 'local', keep, stations.map(numeric))
    return [[native(pipe, 'Brep')]]
  }))
}
function styleFor(model, name, keep) {
  const table = model.doc.dimstyles()
  keep({delete: () => model.doc.delete.call(table)})
  const useCurrent = !name || String(name).toLowerCase() === 'default'
  for (let i = 0; i < table.count; i++) {
    const s = keep(table.get(i))
    if (s && (useCurrent || s.name.toLowerCase() === String(name).toLowerCase()))
      return keep(model.subdKernel.CommonObject.decode(s.encode()))
  }
  if (!useCurrent) throw Error('El document no conté l’estil de cota «' + name + '».')
  const style = keep(new model.subdKernel.DimensionStyle())
  // An unattached style has no persistent id. Resolve a default in an isolated style table.
  const doc = keep(new model.subdKernel.File3dm())
  const styles = doc.allDimStyles
  keep({delete: () => doc.delete.call(styles)})
  style.name = 'Default'
  styles.add(style)
  return keep(styles.get(0))
}
function point(value) {
  const p = value?.p ?? value
  if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
    throw Error('Cal un punt tridimensional.')
  return p
}
function dimension([first, second, plane, offset = 0, styleName, text], params) {
  const {model} = params
  const r = model?.subdKernel
  if (!r) throw Error('Cal carregar el nucli d’anotacions 3DM.')
  if (plane?.kind === 'shape') {
    plane = withNative(plane, params, (geom, k) => owned(keep => {
      const faces = geom instanceof k.Brep ? keep(geom.faces()) : null
      const s = faces?.count === 1 ? keep(faces.get(0)) : geom
      if (!(s instanceof k.Surface) || !s.isPlanar(model.settings.modelAbsoluteTolerance))
        throw Error('La cara escollida per orientar la cota ha de ser plana.')
      const u=s.domain(0), v=s.domain(1), [ok,frame]=s.frameAt((u[0]+u[1])/2,(v[0]+v[1])/2)
      if (!ok) throw Error('La cara no defineix un pla de cota.')
      return frame
    }))
  }
  const a = point(first), b = point(second), delta = V.sub(b, a)
  const n = plane ? V.unit(plane.n || plane.zAxis || V.cross(plane.x || plane.xAxis, plane.y || plane.yAxis))
    : Math.hypot(delta[0], delta[1]) < 1e-10 ? [0,1,0] : V.unit(V.cross(delta, [-delta[1],delta[0],0]))
  const projected = V.sub(delta, V.mul(n, V.dot(n, delta))), length = Math.hypot(...projected)
  if (length < 1e-10) throw Error('Els punts de cota coincideixen al pla de mesura.')
  const x = V.mul(projected, 1/length), y = V.unit(V.cross(n, x))
  const origin = plane?.origin ? V.sub(a, V.mul(n, V.dot(V.sub(a, plane.origin), n))) : a
  return owned((keep) => {
    const style = styleFor(model, styleName, keep)
    const g = keep(new r.LinearDimension())
    g.aligned = true
    g.dimensionStyleId = style.id
    g.plane = new r.Plane(new r.Point3d(...origin), new r.Vector3d(...x), new r.Vector3d(...y))
    g.setLocations(new r.Point2d(0, 0), new r.Point2d(length, 0), new r.Point2d(length/2, numeric(offset ?? 0)))
    if (text != null && String(text).length) g.textFormula = String(text)
    g.updateDimensionText(style, r.UnitSystem.values[model.settings.modelUnitSystem.value] || r.UnitSystem.Millimeters)
    return [native(toEditorKernel(model, g, keep, style), 'LinearDimension')]
  })
}
export function registerGoldDimPipe(def) {
  def('goldPipeVariable','Tub de radi variable','Superfícies',['Rail','Paràmetres','Radis','Tapes'],['Tub'],[],variablePipe,
    {gold:true,listInputs:[1,2],listOutputs:[0]})
  def('goldDefineLinearDimension','Cota lineal','Anotació',['Punt 1','Punt 2','Pla','Separació','Estil','Text'],['Cota'],[],dimension,
    {gold:true,optional:[2,3,4,5]})
}
