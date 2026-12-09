import { Triangle, Vector3 } from 'three'
import { solveGraph } from './graph.js'
import { bakeGoldRequests } from './graph-gold-runtime.js'
import { prepareGoldSolidKernel } from './gold-solid-kernel.js'
import { parseGrasshopper } from './gh-files.js'
import { readGoldGraph } from './jewelry-packages.js'
import { tangentAxes } from './jewelry-surface-guides.js'
import { V } from './math.js'
import { owned } from './model.js'

export const meshGemPath = 'Grasshopper Gold/R7/GEMS ON MESH.gh'
export const meshProngPath = 'Grasshopper Gold/R7/PRONGS ON MESH.gh'
const gemHash = 'c8883165662299cc264f3f207dd06544e5d6c376be27b8de1d50e872c7250038'
const prongHash = '524233eaa93e5590436a022343b682f59d2011bc70a7d91b6a0a45470e4fc205'
const sha = async (b) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
export async function goldMeshResource(prong = false, read = readGoldGraph) {
  const name = prong ? meshProngPath : meshGemPath,
    bytes = await read(name)
  if ((await sha(bytes)) !== (prong ? prongHash : gemHash))
    throw Error('El contingut no correspon a la definició R7 verificada de G Gold.')
  const graph = await parseGrasshopper(bytes),
    sliders = {}
  for (const n of graph.nodes.filter((n) => n.type === 'slider'))
    sliders[n.params.nickname] = {
      min: n.params.min,
      max: n.params.max,
      value: n.params.value,
      step: n.params.step,
    }
  if (prong) {
    await prepareGoldSolidKernel(graph)
    return { name, sliders, items: [], prong: true, graph }
  }
  const geom = graph.nodes.find(
    (n) =>
      n.params.name === 'Geometry' &&
      n.params.value?.branches?.some((b) => b.items?.some((v) => v.op === 'Native')),
  )
  const items = geom?.params.value.branches.flatMap((b) => b.items).map((v) => v.args[0])
  if (items?.length !== 2) throw Error('La definició no conté el contorn i el cos de la gemma.')
  return { name, sliders, items, prong: false }
}
// The original player evaluates Mesh Closest Point and interpolates Mesh Eval's vertex normal at that location.
export function goldMeshContact(model, id) {
  const { points, normals, faces } = model.withObject(id, (g, a, t) => {
    if (!(g instanceof model.r.Mesh) || !g.isValid) throw Error('Selecciona una malla vàlida de joieria.')
    const v = t(g.vertices()),
      n = t(g.normals()),
      f = t(g.faces()),
      points = v.toPoint3dArray()
    if (!f.count || f.count > 300000) throw Error('La col·locació de joies admet entre una i 300.000 cares.')
    const faces = []
    for (let i = 0; i < f.count; i++) {
      const [a, b, c, d] = f.get(i)
      faces.push([a, b, c])
      if (c !== d) faces.push([a, c, d])
    }
    const normals = n.count === v.count ? points.map((_, i) => n.get(i)) : null
    return { points: points.map((p) => new Vector3(...p)), normals, faces }
  })
  const tri = new Triangle(),
    test = new Vector3(),
    bary = new Vector3()
  return (point) => {
    const aim = new Vector3(...point),
      nearest = new Vector3()
    let distance = Infinity,
      face
    for (const f of faces) {
      tri.set(points[f[0]], points[f[1]], points[f[2]])
      tri.closestPointToPoint(aim, test)
      const d = test.distanceToSquared(aim)
      if (d < distance) {
        distance = d
        face = f
        nearest.copy(test)
        if (d < 1e-24) break
      }
    }
    if (!face) throw Error('No s’ha pogut projectar el punt a la malla.')
    tri.set(points[face[0]], points[face[1]], points[face[2]])
    const normal = tri.getNormal(new Vector3())
    if (normals && tri.getBarycoord(nearest, bary)) {
      const w = bary.toArray(),
        average = new Vector3()
      face.forEach((v, i) => average.addScaledVector(new Vector3(...normals[v]), w[i]))
      if (average.lengthSq() > 1e-20) normal.copy(average.normalize())
    }
    if (normal.lengthSq() < 0.9) throw Error('La cara no té una normal vàlida.')
    return { point: nearest.toArray(), normal: normal.toArray() }
  }
}
const bankers = (n) => {
  const lo = Math.floor(n),
    f = n - lo
  return Math.abs(f - 0.5) < 1e-10 ? lo + (lo % 2) : Math.round(n)
}
export function goldMeshSize(value, prong = false) {
  const step = prong ? 0.025 : 0.05,
    min = prong ? 0.3 : 0.8,
    max = prong ? 1.2 : 5
  if (!Number.isFinite(value) || value < min || value > max)
    throw Error('La mida queda fora de l’interval de la definició.')
  return bankers(Math.round(value * 1000) / 1000 / step) * step
}
function layerFor(m, name, color) {
  const current = m.layerList().find((l) => l.name.toLowerCase() === name.toLowerCase())
  if (current && (current.locked || !current.visible))
    throw Error('La capa ' + name + ' està oculta o bloquejada.')
  return current?.index ?? m.addLayer(name, color)
}
const plane = (origin, axes) => ({ origin, xAxis: axes.x, yAxis: axes.y, zAxis: axes.n })
function roundProng(r, t, diameter, height, drop, rounding) {
  if (
    ![height, drop, rounding].every(Number.isFinite) ||
    height < 0.1 ||
    height > 1.1 ||
    drop < 0 ||
    drop > 1 ||
    rounding <= 0 ||
    rounding >= height + drop
  )
    throw Error('Revisa l’alçada, l’enfonsament i el cap. El cap ha de ser més curt que la grapa.')
  const radius = diameter / 2,
    z = height - rounding,
    profile = t(new r.PolyCurve()),
    shaft = t(new r.LineCurve([radius, 0, -drop], [radius, 0, z])),
    crown = t(new r.NurbsCurve(3, true, 3, 3)),
    cv = t(crown.points()),
    knots = t(crown.knots()),
    w = Math.SQRT1_2
  ;[
    [radius, 0, z, 1],
    [radius * w, 0, height * w, w],
    [0, 0, height, 1],
  ].forEach((p, i) => cv.set(i, p))
  ;[0, 0, 1, 1].forEach((v, i) => knots.set(i, v))
  if (!profile.appendCurve(shaft) || !profile.appendCurve(crown))
    throw Error('No s’ha pogut construir el perfil de la grapa.')
  const surface = t(r.RevSurface.create(profile, t(new r.Line([0, 0, 0], [0, 0, 1])), 0, 2 * Math.PI))
  const body = t(r.Brep.createFromRevSurface(surface, true, true))
  if (!body?.isValid || !body.isSolid) throw Error('No s’ha pogut tancar la grapa de revolució.')
  return body
}
export function bakeGoldPlayerProngs(model, resource, meshId, contacts, settings, files) {
  if (!contacts.length) throw Error('Indica almenys un punt sobre la malla.')
  const graph = structuredClone(resource.graph)
  const values = { SIZE: settings.size, HEIGHT: settings.height, DROP: settings.drop, FILLET: settings.rounding, TYPE: settings.type }
  for (const slider of graph.nodes.filter(n => n.type === 'slider')) {
    const value = values[slider.params.nickname]
    if (value === undefined) continue
    if (!Number.isFinite(value) || value < slider.params.min || value > slider.params.max)
      throw Error('Valor fora dels límits de la definició · ' + slider.params.nickname)
    slider.params.value = value
  }
  const points = contacts.map(c => ({kind: 'point', p: c.point}))
  const inputs = {}
  for (const node of graph.nodes) {
    if (node.type === 'goldGetGeometry') inputs[node.id] = [{kind:'shape', op:'Reference', args:[meshId]}]
    if (node.type === 'goldGetPoint') inputs[node.id] = {confirmed:points, cursor:points.at(-1)}
  }
  const create = graph.nodes.find(n => n.type === 'goldButton')
  const options = {kernel:model.r, model, gold:{inputs, files, resourcePath:resource.name, pulse:create?.id}}
  const result = solveGraph(graph, null, options)
  if (result.errors.size) throw Error(String(result.errors.values().next().value))
  const requests = [...result.gold.bake.values()].filter(r => r.active)
  if (requests.reduce((n,r) => n+r.rows.length,0) !== contacts.length)
    throw Error('La definició R7 no ha generat una grapa per punt.')
  return bakeGoldRequests(model, requests)
}
export function bakeGoldMeshItems(
  m,
  resource,
  contacts,
  { size, depth = 0, prongOutput = 'guide', height = 0.4, drop = 0.3, rounding = 0.18 },
) {
  if (!contacts?.length) throw Error('Indica almenys un punt sobre la malla.')
  if (!Number.isFinite(depth) || Math.abs(depth) > 1) throw Error('L’alçada ha d’estar entre −1 i 1.')
  const scale = goldMeshSize(size, resource.prong),
    dz = bankers(depth * 100) / 100
  if (resource.prong && !['guide', 'round'].includes(prongOutput))
    throw Error('Sortida de grapa desconeguda.')
  return m.change(() =>
    owned((t) => {
      const round = resource.prong && prongOutput === 'round',
        layer = layerFor(
          m,
          round ? 'PRONG' : resource.prong ? 'Guies · grapes' : 'Gem',
          resource.prong ? '#c080a0' : '#82b4fa',
        )
      const templates = round
        ? [roundProng(m.r, t, scale, height, drop, rounding)]
        : resource.items.map((encoded) => t(m.r.CommonObject.decode(encoded)))
      if (templates.some((g) => !g?.isValid)) throw Error('La geometria de la definició no és vàlida.')
      const result = []
      for (const c of contacts)
        owned((t) => {
          const axes = tangentAxes(c.normal),
            center = V.add(c.point, V.mul(axes.n, dz)),
            target = plane(center, axes)
          if (resource.prong && !round) {
            const circle = t(new m.r.Circle(center, scale / 2))
            circle.plane = target
            const a = t(m.attr('Guia de grapa G Gold'))
            a.layerIndex = layer
            result.push(m.checkId(m.objects.addCircle(circle, a)))
          } else {
            const orient = t(m.r.Transform.planeToPlane(m.r.Plane.worldXY(), target))
            for (const template of templates) {
              const geom = t(template.duplicate())
              if (!geom || (!round && !geom.scale(scale)) || !geom.transform(orient))
                throw Error('No s’ha pogut orientar la joia.')
              const a = t(
                m.attr(
                  round
                    ? 'Grapa arrodonida de Traça'
                    : geom instanceof m.r.Curve
                      ? 'Contorn de gemma G Gold'
                      : 'Gemma G Gold',
                ),
              )
              a.layerIndex = layer
              if (round)
                a.setUserString(
                  'traca.gold.prong.profile.v1',
                  JSON.stringify({ diameter: scale, height, drop, rounding }),
                )
              result.push(m.checkId(m.objects.add(geom, a)))
            }
          }
        })
      return result
    }),
  )
}
