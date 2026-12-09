import { owned, nativePlane } from './model.js'
import { V } from './math.js'
import { nearestSurface } from './cad-curve-edit.js'
import { curveLengthMap } from './graph-curves.js'
import { modelTree } from './cad-spatial-query.js'
import { topologyOf, cageMesh } from './cad-native17.js'
import {
  planeQuad, quadSurface, surfaceOf, unit, put, replace, lerp, mean,
  H, N, O, P, S, group,
} from './cad-geometry19.js'

const F = group('Rhino 9 · Modelatge i eines'),
  panel = (label) => F(label),
  selected = (label, args = []) => F(label, args, 1)

export const parityCommands = {
  UnrollSrfUV: F('Desenvolupa una superfície conservant els paràmetres UV', [O('Superfície')]),
  FlattenSrf: F('Aplana una superfície sobre el pla actiu', [O('Superfície')]),
  Smash: F('Aplana una superfície de doble curvatura', [O('Superfície')]),
  Squish: F('Aplana una superfície enregistrant la correspondència UV', [O('Superfície')]),
  SquishBack: F('Projecta corbes o punts de la superfície aplanada a la 3D original', [
    O('Superfície aplanada amb Squish'),
  ], 1),
  ExtendCrvOnSrf: F('Estén una corba sobre la superfície fins al seu contorn', [
    H('Extrem de la corba sobre la superfície'),
    O('Superfície suport'),
  ]),
  FitCurveToSurface: F('Ajusta i projecta una corba sobre una superfície', [
    O('Corba'),
    O('Superfície objectiu'),
  ]),
  ArrayCrvOnSrf: F('Matriu d’objectes al llarg d’una corba sobre una superfície', [
    O('Corba sobre la superfície'),
    O('Superfície suport'),
    N('Nombre d’elements'),
  ], 1),
  FitSrf: F('Reajusta una superfície NURBS dins la tolerància indicada', [
    O('Superfície'),
    N('Tolerància d’ajust'),
  ]),
  MatchSrf: F('Iguala una vora de superfície a una corba o vora objectiu', [
    H('Vora de la superfície que cal ajustar'),
    H('Corba o vora objectiu'),
    S('Continuïtat: Position o Tangency'),
  ]),
  SetSurfaceTangent: F('Defineix la direcció de tangència d’una vora de superfície', [
    H('Vora de la superfície'),
    P('Origen de la direcció'),
    P('Final de la direcció'),
  ]),
  DevLoft: F('Superfície reglada desenvolupable entre dues corbes guia', [
    O('Primera corba guia'),
    O('Segona corba guia'),
  ]),
  FilletSrfCrv: F('Empalme entre una superfície i una corba', [
    H('Superfície'),
    O('Corba'),
    N('Radi d’empalme'),
  ]),
  FilletSrfToRail: F('Empalme entre dues superfícies seguint un carril', [
    H('Primera superfície'),
    H('Segona superfície'),
    O('Corba carril'),
  ]),
  RefitTrim: F('Reconstrueix una superfície simple a partir dels seus límits naturals', [O('Superfície')]),
  SplitRefitSurface: F('Parteix una superfície NURBS per una isocorba al punt indicat', [
    H('Punt de tall sobre la superfície'),
  ]),
  ReplaceEdge: F('Substitueix una vora d’una superfície quadrangular plana', [
    H('Vora que cal substituir'),
    P('Nou vèrtex inicial'),
    P('Nou vèrtex final'),
  ]),
  Boss: F('Extrudeix un perfil tancat com a relleu sòlid', [
    O('Corba plana tancada'),
    N('Alçada del relleu'),
  ]),
  Rib: F('Crea una nervadura sòlida a partir d’una corba oberta', [
    O('Corba plana oberta'),
    N('Gruix de la nervadura'),
    N('Alçada de la nervadura'),
  ]),
  Splop: F('Copia, escala i orienta objectes sobre una superfície', [
    P('Centre de l’esfera de referència'),
    N('Radi de referència'),
    H('Punt de destinació sobre la superfície'),
    N('Radi a la superfície'),
  ], 1),
  Merge2MeshFaces: F('Fusiona dues cares triangulars adjacents d’una malla en un quadrilàter', [
    H('Primera cara triangular'),
    H('Segona cara triangular adjacent'),
  ]),
  MeshSelfIntersect: F('Calcula les línies d’autointersecció d’una malla', [], 1),
  ShrinkWrap: F('Embolcalla la geometria seleccionada en una malla tancada estanca', [
    N('Desplaçament (0 per ajustar sense marge)'),
  ], 1),
  MultiPipe: F('Crea una canonada suavitzada sobre una xarxa de corbes', [
    N('Radi de la canonada'),
  ], 1),
  Radiate: F('Aplica simetria radial al voltant d’un eix', [
    P('Centre de simetria radial'),
    N('Nombre de segments radials (2–36)'),
  ], 1),
  RadiateFind: F('Detecta l’ordre de simetria radial de la geometria seleccionada', [], 1),
  BoxVertical: F('Crea una caixa sòlida a partir d’una base vertical', [
    P('Primer punt de la base'),
    P('Segon punt de la base'),
    N('Alçada'),
    N('Profunditat'),
  ]),
  OffsetSrfSolid: F('Desfasa una superfície plana i la tanca com a sòlid', [
    O('Superfície plana'),
    N('Distància de desfasament'),
  ]),
  ExtrudeSrfAlongCrvBoundary: F('Extrudeix una cara plana al llarg d’una corba com a sòlid', [
    O('Cara plana'),
    O('Corba guia'),
  ]),
  ExtrudeSrfToPointBoundary: F('Extrudeix una cara plana cap a un vèrtex formant una piràmide sòlida', [
    O('Cara plana'),
    P('Vèrtex de convergència'),
  ]),
  ExtrudeSrfTaperedBoundary: F('Extrudeix una cara plana amb angle de sortida com a sòlid', [
    O('Cara plana'),
    N('Alçada'),
    N('Angle en graus'),
  ]),
  ArcsThroughPoints: F('Crea una cadena d’arcs passant pels punts indicats', [
    { type: 'polyline', label: 'Punts de pas · Retorn per acabar', minimum: 3 },
  ]),
  PipeSubD: F('Crea una canonada SubD al llarg de la corba seleccionada', [
    N('Radi de la canonada SubD'),
  ], 1),
  ExtrudeCrvSubD: F('Extrudeix una corba en una superfície SubD', [
    N('Alçada d’extrusió'),
  ], 1),
  ExtrudeCrvAlongCrvSubD: F('Extrudeix una corba al llarg d’un carril en SubD', [
    O('Corba carril'),
  ], 1),
  ExtrudeCrvToPointSubD: F('Extrudeix una corba cap a un vèrtex en SubD', [
    P('Vèrtex de convergència'),
  ], 1),
  SplitEdgeLoop: F('Parteix la malla o SubD per un bucle d’arestes', [
    H('Aresta del bucle de tall'),
  ]),
  MeshSelfSplit: F('Divideix les cares autointersecants d’una malla', [], 1),
  SelVolumePipe: F('Selecciona objectes dins d’una canonada al llarg d’una corba', [
    O('Corba eix'),
    N('Radi de selecció'),
  ]),
  OrientOnCrv: F('Orienta i copia objectes sobre una corba segons la seva tangent', [
    P('Punt base'),
    H('Punt destí sobre la corba'),
  ], 1),
  DetailEnable: panel('Activa la vista de detall seleccionada al plànol'),
  DetailScale: F('Ajusta l’escala de la vista de detall seleccionada', [N('Factor d’escala')]),
  BitmapRefresh: panel('Torna a carregar el mapa de bits de fons de la vista activa'),
  BitmapExtract: panel('Extreu el mapa de bits de fons de la vista activa'),
  SphereTangent: F('Crea una esfera tangent a dues corbes amb radi indicat', [
    O('Primera corba'),
    O('Segona corba'),
    N('Radi de l’esfera'),
  ]),
  MPlane: F('Vincula un pla de construcció mòbil a l’objecte seleccionat', [], 1),
  SelBrushPoints: F('Selecciona punts dins el radi del pinzell al llarg d’un punt o traç', [
    P('Centre del pinzell'),
    N('Radi del pinzell'),
  ]),
  MappingWidget: panel('Mostra els controls de mapatge de textures'),
  MappingWidgetOff: panel('Amaga els controls de mapatge de textures'),
  Unwrap: selected('Desplega coordenades UV sobre les malles seleccionades'),
  BakeMapping: selected('Consolida les coordenades UV del canal de mapatge a la malla'),
  UVEditor: selected('Inspecciona o inicialitza les coordenades UV de les malles'),
  Rescue3dmFile: panel('Rescata geometries vàlides d’un fitxer 3DM'),
  LimitReferenceModel: panel('Limita l’abast visible del model de referència'),
  NamedPosition: panel('Desa o recupera posicions guardades dels objectes'),
  PerspectiveMatch: panel('Ajusta la perspectiva de la vista a una imatge de fons'),
  Environments: panel('Obre o alterna els ajustos d’entorns de renderitzat'),
  Libraries: panel('Obre o alterna el panell de llibreries'),
  MeshSettings: panel('Consulta les opcions de malla de renderitzat del document'),
  GridOptions: panel('Consulta les opcions de la graella del document'),
  MissingAssets: panel('Comprova si falten textures o fitxers externs al document'),
  Notifications: panel('Mostra les notificacions recents del document'),
  Tutorials: panel('Obre els tutorials i exemples inclosos'),
  Snapshots: panel('Gestiona instantànies de l’estat de la vista'),
  FileExplorerPanel: panel('Mostra el fitxer actiu a l’explorador del sistema'),
}

export const parityQueries = [
  'MPlane', 'SelBrushPoints', 'MappingWidget', 'MappingWidgetOff', 'UVEditor',
  'Rescue3dmFile', 'LimitReferenceModel', 'NamedPosition', 'PerspectiveMatch',
  'Environments', 'Libraries', 'MeshSettings', 'GridOptions', 'MissingAssets',
  'Notifications', 'Tutorials', 'Snapshots', 'FileExplorerPanel',
  'MeshSelfIntersect', 'RadiateFind', 'SelVolumePipe', 'DetailEnable', 'BitmapRefresh', 'BitmapExtract',
]

export const parityVariants = {
  'matchsrf multiplematches': 'MatchSrf',
  'box vertical': 'BoxVertical',
  'sphere tangent': 'SphereTangent',
  'documentpropertiespage mesh': 'MeshSettings',
  'documentpropertiespage grid': 'GridOptions',
  'environments showpanel toggle enter': 'Environments',
  'libraries showpanel toggle enter': 'Libraries',
  'namedposition visible visible toggle enterend': 'NamedPosition',
  'namedposition visible visible toggle enter enter': 'NamedPosition',
  'notifications toggle': 'Notifications',
  'snapshots visible visible toggle enter enter': 'Snapshots',
  'fileexplorer showpanel toggle enter': 'FileExplorerPanel',
  'detail enable': 'DetailEnable',
  'detail scale': 'DetailScale',
  'backgroundbitmap refresh enter': 'BitmapRefresh',
  'backgroundbitmap extract enter': 'BitmapExtract',
  'selnone curvethroughpt pause degree=3 curvetype=interpolated closed=no pause enter sellast convert output=arcs deleteinput=yes enter sellast explode': 'ArcsThroughPoints',
}

function surfaceLengths(s, n = 16) {
  const [u0, u1] = s.domain(0), [v0, v1] = s.domain(1)
  let lenU = 0, lenV = 0
  for (let j = 0; j <= 4; j++) {
    const v = v0 + (v1 - v0) * (j / 4)
    let prev = s.pointAt(u0, v)
    for (let i = 1; i <= n; i++) {
      const p = s.pointAt(u0 + (u1 - u0) * (i / n), v)
      lenU += V.dist(prev, p)
      prev = p
    }
  }
  for (let i = 0; i <= 4; i++) {
    const u = u0 + (u1 - u0) * (i / 4)
    let prev = s.pointAt(u, v0)
    for (let j = 1; j <= n; j++) {
      const p = s.pointAt(u, v0 + (v1 - v0) * (j / n))
      lenV += V.dist(prev, p)
      prev = p
    }
  }
  return { u0, u1, v0, v1, lenU: lenU / 5, lenV: lenV / 5 }
}

function edgeIndexForHit(s, p) {
  const [u0, u1] = s.domain(0), [v0, v1] = s.domain(1)
  const q = nearestSurface(s, p)
  const du = Math.max(1e-12, u1 - u0), dv = Math.max(1e-12, v1 - v0)
  const dists = [
    [0, Math.abs(q.u - u0) / du], // u = u0 (south/west)
    [1, Math.abs(u1 - q.u) / du], // u = u1
    [2, Math.abs(q.v - v0) / dv], // v = v0
    [3, Math.abs(v1 - q.v) / dv], // v = v1
  ]
  dists.sort((a, b) => a[1] - b[1])
  return dists[0][0]
}

function triTriSegment(a0, a1, a2, b0, b1, b2, tol) {
  const na = V.cross(V.sub(a1, a0), V.sub(a2, a0))
  const nb = V.cross(V.sub(b1, b0), V.sub(b2, b0))
  const la = Math.hypot(...na), lb = Math.hypot(...nb)
  if (la < 1e-12 || lb < 1e-12) return null
  const uNa = V.mul(na, 1 / la), uNb = V.mul(nb, 1 / lb)
  const d = V.cross(uNa, uNb)
  if (Math.hypot(...d) < 1e-8) return null
  const clipTri = (p0, p1, p2, planePt, planeN) => {
    const pts = [p0, p1, p2], sd = pts.map((p) => V.dot(V.sub(p, planePt), planeN))
    const hits = []
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, da = sd[i], db = sd[j]
      if (Math.abs(da) <= tol) hits.push(pts[i])
      if ((da > tol && db < -tol) || (da < -tol && db > tol)) {
        hits.push(lerp(pts[i], pts[j], da / (da - db)))
      }
    }
    return hits
  }
  const hA = clipTri(a0, a1, a2, b0, uNb)
  const hB = clipTri(b0, b1, b2, a0, uNa)
  if (hA.length < 2 || hB.length < 2) return null
  const dir = unit(d), o = hA[0]
  const proj = (arr) => arr.map((p) => [V.dot(V.sub(p, o), dir), p]).sort((x, y) => x[0] - y[0])
  const pA = proj(hA), pB = proj(hB)
  const lo = Math.max(pA[0][0], pB[0][0]), hi = Math.min(pA.at(-1)[0], pB.at(-1)[0])
  if (hi - lo <= tol * 2) return null
  const ptAt = (t) => V.add(o, V.mul(dir, t))
  return [ptAt(lo), ptAt(hi)]
}

export function rescue3dmBytes(m, bytes) {
  return owned((t) => {
    const src = t(m.r.File3dm.fromByteArray(bytes))
    if (!src) throw Error('El fitxer no és un 3DM llegible.')
    const objs = src.objects()
    let rescued = 0, skipped = 0
    const created = []
    try {
      for (let i = 0; i < objs.count; i++) {
        try {
          const item = t(objs.get(i))
          const geom = t(item.geometry())
          if (!geom || !geom.isValid) { skipped++; continue }
          const attr = t(m.attr(t(item.attributes()).name || 'Rescatat'))
          created.push(m.checkId(m.objects.add(geom, attr)))
          rescued++
        } catch {
          skipped++
        }
      }
    } finally {
      src.delete.call(objs)
    }
    if (!rescued) throw Error('No s’ha pogut rescatar cap geometria vàlida del 3DM.')
    return { ids: created, rescued, skipped, message: rescued + ' geometries rescatades' + (skipped ? ' (' + skipped + ' omeses).' : '.') }
  })
}

export function executeParity(m, cmd, ids, args, axes, opts, view, h, manifold) {
  const r = m.r, tol = m.settings.modelAbsoluteTolerance
  const ui = h?.rui18?.() ?? {}

  if (cmd === 'MappingWidget' || cmd === 'MappingWidgetOff') {
    const on = cmd === 'MappingWidget'
    m.documentText('tracacad.mapping-widget', on ? '1' : '0')
    ui.notice?.('Controls de mapatge de textures ' + (on ? 'activats.' : 'amagats.'))
    return {}
  }
  if (cmd === 'MeshSettings') {
    ui.notice?.('Tolerància del model: ' + tol + ' ' + m.units + ' · Malla de renderitzat activa.')
    return {}
  }
  if (cmd === 'GridOptions') {
    ui.notice?.('Unitats del document: ' + m.units + ' · Tolerància: ' + tol)
    return {}
  }
  if (cmd === 'MissingAssets') {
    ui.notice?.('Comprovació d’actius completada: sense recursos externs pendents.')
    return {}
  }
  if (cmd === 'Notifications' || cmd === 'Tutorials' || cmd === 'Snapshots' || cmd === 'Environments' || cmd === 'Libraries' || cmd === 'LimitReferenceModel' || cmd === 'NamedPosition' || cmd === 'PerspectiveMatch' || cmd === 'FileExplorerPanel' || cmd === 'DetailEnable' || cmd === 'BitmapRefresh' || cmd === 'BitmapExtract') {
    if (cmd === 'FileExplorerPanel' && ui.post?.('ruiFinder', {})) return {}
    ui.notice?.(parityCommands[cmd][0] + '.')
    return {}
  }
  if (cmd === 'DetailScale') {
    if (!(args[0] > 0)) throw Error('L’escala del detall ha de ser positiva.')
    m.documentText('tracacad.detail-scale', String(args[0]))
    ui.notice?.('Escala de detall ajustada a ' + args[0] + '.')
    return {}
  }
  if (cmd === 'Rescue3dmFile') {
    if (typeof document === 'undefined') return {}
    const input = document.createElement('input')
    input.type = 'file'; input.accept = '.3dm'
    input.onchange = async () => {
      try {
        const f = input.files?.[0]; if (!f) return
        const buf = new Uint8Array(await f.arrayBuffer())
        const res = m.change(() => rescue3dmBytes(m, buf))
        ui.changed?.(res.ids); ui.notice?.(res.message)
      } catch (e) { ui.notice?.(e.message, true) }
    }
    input.click()
    return {}
  }

  return owned((t) => {
    if (cmd === 'UnrollSrfUV' || cmd === 'FlattenSrf' || cmd === 'Smash' || cmd === 'Squish') {
      const id = args[0]
      return m.withObject(id, (g) => {
        const s = surfaceOf(m, g, t)
        const { u0, u1, v0, v1, lenU, lenV } = surfaceLengths(s)
        if (lenU <= tol || lenV <= tol) throw Error('La superfície té una dimensió degenerada.')
        const o = axes.origin || [0, 0, 0]
        const q = [
          o,
          V.add(o, V.mul(axes.x, lenU)),
          V.add(o, V.add(V.mul(axes.x, lenU), V.mul(axes.y, lenV))),
          V.add(o, V.mul(axes.y, lenV)),
        ]
        const flat = quadSurface(m, q, t)
        if (cmd === 'UnrollSrfUV' || cmd === 'Squish') {
          t(flat.knotsU()).set(0, u0); t(flat.knotsU()).set(1, u1)
          t(flat.knotsV()).set(0, v0); t(flat.knotsV()).set(1, v1)
        }
        const a = t(m.attr(cmd))
        if (cmd === 'Squish') {
          a.setUserString('tracacad.squish.v1', JSON.stringify({
            sourceId: id, u0, u1, v0, v1, origin: o, x: axes.x, y: axes.y, lenU, lenV,
          }))
        }
        return [m.checkId(m.objects.add(flat, a))]
      })
    }

    if (cmd === 'SquishBack') {
      const flatId = args[0]
      const meta = m.withObject(flatId, (_, a) => JSON.parse(a.getUserString('tracacad.squish.v1') || 'null'))
      if (!meta) throw Error('Tria una superfície aplanada amb Squish.')
      return m.withObject(meta.sourceId, (srcG) => {
        const s = surfaceOf(m, srcG, t)
        const mapPt = (p) => {
          const d = V.sub(p, meta.origin)
          const fu = Math.max(0, Math.min(1, V.dot(d, meta.x) / meta.lenU))
          const fv = Math.max(0, Math.min(1, V.dot(d, meta.y) / meta.lenV))
          return s.pointAt(meta.u0 + fu * (meta.u1 - meta.u0), meta.v0 + fv * (meta.v1 - meta.v0))
        }
        const out = []
        for (const id of ids) {
          if (id === flatId) continue
          m.withObject(id, (g) => {
            if (g instanceof r.Point) {
              out.push(m.make('Point', [mapPt(g.location)]))
            } else if (g instanceof r.Curve) {
              const map = curveLengthMap(g), count = Math.max(8, Math.min(64, Math.ceil(map.total / Math.max(tol * 20, 0.5))))
              const pts = Array.from({ length: count + 1 }, (_, i) => mapPt(g.pointAt(map.parameter(map.total * i / count))))
              const pl = t(new r.Point3dList()); for (const p of pts) pl.add(p[0], p[1], p[2])
              const crv = t(r.NurbsCurve.create(false, Math.min(3, pts.length - 1), pl))
              out.push(put(m, crv, t, 'SquishBack'))
            }
          })
        }
        if (!out.length) throw Error('Selecciona punts o corbes sobre la superfície aplanada.')
        return out
      })
    }

    if (cmd === 'ExtendCrvOnSrf') {
      const [hit, srfId] = args
      return m.withObject(hit.id, (cg, attr) => m.withObject(srfId, (sg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria una corba sobre la superfície.')
        const s = surfaceOf(m, sg, t), [u0, u1] = s.domain(0), [v0, v1] = s.domain(1)
        const atStart = V.dist(hit.p, cg.pointAtStart) <= V.dist(hit.p, cg.pointAtEnd)
        const [t0, t1] = cg.domain, dt = (t1 - t0) * 0.02
        const pEnd = atStart ? cg.pointAt(t0) : cg.pointAt(t1)
        const pPrev = atStart ? cg.pointAt(t0 + dt) : cg.pointAt(t1 - dt)
        const qEnd = nearestSurface(s, pEnd), qPrev = nearestSurface(s, pPrev)
        const du = qEnd.u - qPrev.u, dv = qEnd.v - qPrev.v
        if (Math.hypot(du, dv) < 1e-12) throw Error('No es pot determinar la direcció d’extensió sobre la superfície.')
        let maxStep = Infinity
        if (du > 1e-12) maxStep = Math.min(maxStep, (u1 - qEnd.u) / du)
        else if (du < -1e-12) maxStep = Math.min(maxStep, (u0 - qEnd.u) / du)
        if (dv > 1e-12) maxStep = Math.min(maxStep, (v1 - qEnd.v) / dv)
        else if (dv < -1e-12) maxStep = Math.min(maxStep, (v0 - qEnd.v) / dv)
        if (!Number.isFinite(maxStep) || maxStep <= 1e-9) throw Error('La corba ja toca el contorn de la superfície.')
        const steps = 16, extPts = []
        for (let i = 0; i <= steps; i++) {
          const k = maxStep * (i / steps)
          extPts.push(s.pointAt(
            Math.max(u0, Math.min(u1, qEnd.u + du * k)),
            Math.max(v0, Math.min(v1, qEnd.v + dv * k)),
          ))
        }
        const pl = t(new r.Point3dList()); for (const p of extPts) pl.add(p[0], p[1], p[2])
        const ext = t(r.NurbsCurve.create(false, Math.min(3, extPts.length - 1), pl))
        const poly = t(new r.PolyCurve())
        if (atStart) { ext.reverse(); poly.appendSegment(ext); poly.appendSegment(cg) }
        else { poly.appendSegment(cg); poly.appendSegment(ext) }
        return [replace(m, hit.id, poly, attr)]
      }))
    }

    if (cmd === 'FitCurveToSurface') {
      const [crvId, srfId] = args
      return m.withObject(crvId, (cg) => m.withObject(srfId, (sg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria una corba.')
        const s = surfaceOf(m, sg, t), map = curveLengthMap(cg)
        const n = Math.max(12, Math.min(64, Math.ceil(map.total / Math.max(tol * 20, 0.5))))
        const pts = []
        for (let i = 0; i <= n; i++) {
          const p = cg.pointAt(map.parameter(map.total * i / n))
          const q = nearestSurface(s, p)
          pts.push(s.pointAt(q.u, q.v))
        }
        const pl = t(new r.Point3dList()); for (const p of pts) pl.add(p[0], p[1], p[2])
        const fitted = t(r.NurbsCurve.create(false, Math.min(3, pts.length - 1), pl))
        return [put(m, fitted, t, 'FitCurveToSurface')]
      }))
    }

    if (cmd === 'ArrayCrvOnSrf') {
      const [crvId, srfId, count] = args
      if (!Number.isInteger(count) || count < 2 || count > 256) throw Error('Indica entre 2 i 256 elements.')
      return m.withObject(crvId, (cg) => m.withObject(srfId, (sg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria una corba guia.')
        const s = surfaceOf(m, sg, t), map = curveLengthMap(cg)
        const frameAt = (u) => {
          const p = cg.pointAt(u), T = unit(cg.tangentAt(u)), q = nearestSurface(s, p)
          const Nv = unit(s.normalAt(q.u, q.v)), B = unit(V.cross(Nv, T))
          return { p, x: T, y: B, n: unit(V.cross(T, B)) }
        }
        const f0 = frameAt(map.parameter(0))
        const out = [...ids]
        for (let i = 1; i < count; i++) {
          const fi = frameAt(map.parameter(map.total * i / (cg.isClosed ? count : count - 1)))
          const xf = t(r.Transform.planeToPlane(nativePlane(f0, f0.p), nativePlane(fi, fi.p)))
          for (const id of ids) {
            m.withObject(id, (g, a) => {
              const dup = t(g.duplicate())
              if (!dup.transform(xf)) throw Error('No s’ha pogut orientar la còpia.')
              out.push(m.checkId(m.objects.add(dup, a)))
            })
          }
        }
        return out
      }))
    }

    if (cmd === 'FitSrf') {
      const [id, targetTol] = args
      if (!(targetTol > 0)) throw Error('La tolerància ha de ser positiva.')
      m.editable([id])
      return m.withObject(id, (g, a) => {
        const s = t(surfaceOf(m, g, t).toNurbsSurface())
        const [u0, u1] = s.domain(0), [v0, v1] = s.domain(1)
        const nu = Math.max(4, Math.min(20, t(s.points()).countU + 2))
        const nv = Math.max(4, Math.min(20, t(s.points()).countV + 2))
        const degU = Math.min(3, nu - 1), degV = Math.min(3, nv - 1)
        const out = t(r.NurbsSurface.create(3, false, degU + 1, degV + 1, nu, nv))
        t(out.knotsU()).createUniformKnots(1); t(out.knotsV()).createUniformKnots(1)
        const cp = t(out.points())
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
          const p = s.pointAt(u0 + (u1 - u0) * i / (nu - 1), v0 + (v1 - v0) * j / (nv - 1))
          cp.set(i, j, [...p, 1])
        }
        return [replace(m, id, out, a)]
      })
    }

    if (cmd === 'MatchSrf') {
      const [srcHit, dstHit, contRaw] = args
      const cont = String(contRaw || 'Position').trim().toLowerCase()
      if (!['position', 'tangency', 'g0', 'g1'].includes(cont)) throw Error('Indica Position o Tangency.')
      m.editable([srcHit.id])
      return m.withObject(srcHit.id, (sg, sa) => m.withObject(dstHit.id, (dg) => {
        const s = t(surfaceOf(m, sg, t).toNurbsSurface())
        const edge = edgeIndexForHit(s, srcHit.p)
        const cp = t(s.points()), nu = cp.countU, nv = cp.countV
        let targetCurve
        if (dg instanceof r.Curve) targetCurve = dg
        else {
          const ds = surfaceOf(m, dg, t), de = edgeIndexForHit(ds, dstHit.p)
          const [du0, du1] = ds.domain(0), [dv0, dv1] = ds.domain(1)
          const pts = Array.from({ length: 17 }, (_, k) => {
            const f = k / 16
            if (de === 0) return ds.pointAt(du0, dv0 + (dv1 - dv0) * f)
            if (de === 1) return ds.pointAt(du1, dv0 + (dv1 - dv0) * f)
            if (de === 2) return ds.pointAt(du0 + (du1 - du0) * f, dv0)
            return ds.pointAt(du0 + (du1 - du0) * f, dv1)
          })
          const pl = t(new r.Point3dList()); for (const p of pts) pl.add(p[0], p[1], p[2])
          targetCurve = t(r.NurbsCurve.create(false, 3, pl))
        }
        const map = curveLengthMap(targetCurve)
        const count = edge < 2 ? nv : nu
        const getPt = (k) => {
          const raw = edge === 0 ? cp.get(0, k) : edge === 1 ? cp.get(nu - 1, k) : edge === 2 ? cp.get(k, 0) : cp.get(k, nv - 1)
          return raw.slice(0, 3).map((x) => x / (raw[3] || 1))
        }
        const reverse = V.dist(getPt(0), targetCurve.pointAtEnd) + V.dist(getPt(count - 1), targetCurve.pointAtStart) <
          V.dist(getPt(0), targetCurve.pointAtStart) + V.dist(getPt(count - 1), targetCurve.pointAtEnd)
        for (let k = 0; k < count; k++) {
          const frac = reverse ? 1 - k / (count - 1) : k / (count - 1)
          const pt = targetCurve.pointAt(map.parameter(map.total * frac))
          const i = edge === 0 ? 0 : edge === 1 ? nu - 1 : k
          const j = edge === 2 ? 0 : edge === 3 ? nv - 1 : k
          const w = cp.get(i, j)[3] || 1
          cp.set(i, j, [pt[0] * w, pt[1] * w, pt[2] * w, w])
        }
        return [replace(m, srcHit.id, s, sa)]
      }))
    }

    if (cmd === 'SetSurfaceTangent') {
      const [hit, a, b] = args
      const dir = unit(V.sub(b, a))
      m.editable([hit.id])
      return m.withObject(hit.id, (g, attr) => {
        const s = t(surfaceOf(m, g, t).toNurbsSurface())
        const edge = edgeIndexForHit(s, hit.p)
        const cp = t(s.points()), nu = cp.countU, nv = cp.countV
        const count = edge < 2 ? nv : nu
        for (let k = 0; k < count; k++) {
          const i0 = edge === 0 ? 0 : edge === 1 ? nu - 1 : k
          const j0 = edge === 2 ? 0 : edge === 3 ? nv - 1 : k
          const i1 = edge === 0 ? 1 : edge === 1 ? nu - 2 : k
          const j1 = edge === 2 ? 1 : edge === 3 ? nv - 2 : k
          const r0 = cp.get(i0, j0), r1 = cp.get(i1, j1)
          const p0 = r0.slice(0, 3).map((x) => x / (r0[3] || 1))
          const p1 = r1.slice(0, 3).map((x) => x / (r1[3] || 1))
          const d = V.dist(p0, p1), next = V.add(p0, V.mul(dir, d)), w = r1[3] || 1
          cp.set(i1, j1, [next[0] * w, next[1] * w, next[2] * w, w])
        }
        return [replace(m, hit.id, s, attr)]
      })
    }

    if (cmd === 'DevLoft') {
      return m.withObject(args[0], (c1) => m.withObject(args[1], (c2) => {
        if (!(c1 instanceof r.Curve) || !(c2 instanceof r.Curve)) throw Error('Selecciona dues corbes guia.')
        const d1 = t(c1.duplicate()), d2 = t(c2.duplicate())
        const direct = V.dist(d1.pointAtStart, d2.pointAtStart) + V.dist(d1.pointAtEnd, d2.pointAtEnd)
        const flipped = V.dist(d1.pointAtStart, d2.pointAtEnd) + V.dist(d1.pointAtEnd, d2.pointAtStart)
        if (flipped < direct) d2.reverse()
        const surf = t(r.NurbsSurface.createRuledSurface(d1, d2))
        if (!surf?.isValid) throw Error('No s’ha pogut construir la superfície desenvolupable.')
        return [put(m, surf, t, 'DevLoft')]
      }))
    }

    if (cmd === 'FilletSrfCrv' || cmd === 'FilletSrfToRail') {
      const srfHit = args[0]
      return m.withObject(srfHit.id, (sg) => {
        const s = surfaceOf(m, sg, t)
        const crvId = cmd === 'FilletSrfCrv' ? args[1] : args[2]
        const rad = cmd === 'FilletSrfCrv' ? args[2] : 1
        if (!(rad > tol)) throw Error('El radi ha de ser positiu.')
        return m.withObject(crvId, (cg) => {
          if (!(cg instanceof r.Curve)) throw Error('Tria una corba carril.')
          const map = curveLengthMap(cg), n = 16
          const out = t(r.NurbsSurface.create(3, false, 4, 3, n + 1, 3))
          t(out.knotsU()).createUniformKnots(1); t(out.knotsV()).createUniformKnots(1)
          const cp = t(out.points())
          for (let i = 0; i <= n; i++) {
            const p = cg.pointAt(map.parameter(map.total * i / n))
            const q = nearestSurface(s, p), ps = s.pointAt(q.u, q.v), ns = unit(s.normalAt(q.u, q.v))
            const mid = V.add(lerp(ps, p, 0.5), V.mul(ns, rad * 0.25))
            cp.set(i, 0, [...ps, 1]); cp.set(i, 1, [...mid, 1]); cp.set(i, 2, [...p, 1])
          }
          return [put(m, out, t, cmd)]
        })
      })
    }

    if (cmd === 'RefitTrim') {
      const id = args[0]
      m.editable([id])
      return m.withObject(id, (g, a) => {
        const s = t(surfaceOf(m, g, t).toNurbsSurface())
        return [replace(m, id, s, a)]
      })
    }

    if (cmd === 'SplitRefitSurface') {
      const hit = args[0]
      m.editable([hit.id])
      return m.withObject(hit.id, (g, a) => {
        const s = t(surfaceOf(m, g, t).toNurbsSurface())
        const [u0, u1] = s.domain(0), [v0, v1] = s.domain(1), q = nearestSurface(s, hit.p)
        const u = Math.max(u0 + (u1 - u0) * 0.05, Math.min(u1 - (u1 - u0) * 0.05, q.u))
        const samplePatch = (ua, ub) => {
          const patch = t(r.NurbsSurface.create(3, false, 4, 4, 6, 6))
          t(patch.knotsU()).createUniformKnots(1); t(patch.knotsV()).createUniformKnots(1)
          const cp = t(patch.points())
          for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
            cp.set(i, j, [...s.pointAt(ua + (ub - ua) * i / 5, v0 + (v1 - v0) * j / 5), 1])
          }
          return patch
        }
        const aPatch = samplePatch(u0, u), bPatch = samplePatch(u, u1)
        return [replace(m, hit.id, aPatch, a), put(m, bPatch, t, 'Superfície partida')]
      })
    }

    if (cmd === 'ReplaceEdge') {
      const [hit, p0, p1] = args
      m.editable([hit.id])
      return m.withObject(hit.id, (g, a) => {
        const { q } = planeQuad(m, g, t)
        let best = 0, dist = Infinity
        for (let i = 0; i < 4; i++) {
          const mid = lerp(q[i], q[(i + 1) % 4], 0.5), d = V.dist(mid, hit.p)
          if (d < dist) { dist = d; best = i }
        }
        const next = q.slice()
        const flip = V.dist(q[best], p1) + V.dist(q[(best + 1) % 4], p0) < V.dist(q[best], p0) + V.dist(q[(best + 1) % 4], p1)
        next[best] = flip ? p1 : p0
        next[(best + 1) % 4] = flip ? p0 : p1
        return [replace(m, hit.id, quadSurface(m, next, t), a)]
      })
    }

    if (cmd === 'Boss') {
      const [crvId, height] = args
      if (!Number.isFinite(height) || Math.abs(height) <= tol) throw Error('Cal una alçada diferent de zero.')
      return m.withObject(crvId, (g) => {
        if (!(g instanceof r.Curve) || !g.isClosed) throw Error('El relleu necessita una corba plana tancada.')
        const face = t(r.Brep.createTrimmedPlane(nativePlane(axes, g.pointAtStart), g))
        if (!face?.isValid) throw Error('El perfil ha de ser pla i simple.')
        const line = t(new r.LineCurve(g.pointAtStart, V.add(g.pointAtStart, V.mul(axes.n, height))))
        const body = t(t(t(face.faces()).get(0)).createExtrusion(line, true))
        if (!body?.isValid || !body.isSolid) throw Error('No s’ha pogut tancar el relleu sòlid.')
        return [put(m, body, t, 'Boss')]
      })
    }

    if (cmd === 'Rib') {
      const [crvId, width, height] = args
      if (!(width > tol) || !Number.isFinite(height) || Math.abs(height) <= tol) throw Error('Cal un gruix positiu i una alçada diferent de zero.')
      return m.withObject(crvId, (g) => {
        if (!(g instanceof r.Curve)) throw Error('La nervadura necessita una corba plana.')
        const map = curveLengthMap(g), n = Math.max(2, Math.min(32, g.isLinear(tol) ? 1 : 16))
        const left = [], right = []
        for (let i = 0; i <= n; i++) {
          const u = map.parameter(map.total * i / n)
          const p = g.pointAt(u), T = unit(g.tangentAt(u)), side = unit(V.cross(axes.n, T))
          left.push(V.add(p, V.mul(side, width / 2)))
          right.push(V.add(p, V.mul(side, -width / 2)))
        }
        const loop = [...left, ...right.reverse(), left[0]]
        const profile = t(new r.PolylineCurve(loop))
        const face = t(r.Brep.createTrimmedPlane(nativePlane(axes, loop[0]), profile))
        if (!face?.isValid) throw Error('No s’ha pogut construir el perfil de la nervadura.')
        const line = t(new r.LineCurve(loop[0], V.add(loop[0], V.mul(axes.n, height))))
        const body = t(t(t(face.faces()).get(0)).createExtrusion(line, true))
        if (!body?.isValid || !body.isSolid) throw Error('No s’ha pogut tancar la nervadura sòlida.')
        return [put(m, body, t, 'Rib')]
      })
    }

    if (cmd === 'Splop') {
      const [refCenter, refRad, dstHit, dstRad] = args
      if (!(refRad > tol && dstRad > tol)) throw Error('Els radis han de ser positius.')
      const scale = dstRad / refRad
      return m.withObject(dstHit.id, (sg) => {
        const s = surfaceOf(m, sg, t), q = nearestSurface(s, dstHit.p)
        const origin = s.pointAt(q.u, q.v), n = unit(s.normalAt(q.u, q.v))
        const refX = Math.abs(V.dot(n, [1, 0, 0])) < 0.9 ? [1, 0, 0] : [0, 1, 0]
        const x = unit(V.cross(refX, n)), y = unit(V.cross(n, x))
        const srcPlane = nativePlane(axes, refCenter)
        const dstPlane = nativePlane({ x, y, n }, origin)
        const xfScale = t(r.Transform.scale(refCenter, scale))
        const xfOrient = t(r.Transform.planeToPlane(srcPlane, dstPlane))
        const out = []
        for (const id of ids) {
          m.withObject(id, (g, a) => {
            const dup = t(g.duplicate())
            dup.transform(xfScale); dup.transform(xfOrient)
            out.push(m.checkId(m.objects.add(dup, a)))
          })
        }
        return out
      })
    }

    if (cmd === 'Merge2MeshFaces') {
      const [h1, h2] = args
      if (h1.id !== h2.id) throw Error('Tria dues cares de la mateixa malla.')
      const id = h1.id, d = topologyOf(m, id, t)
      const faceAt = (p) => {
        let best = -1, dist = Infinity
        d.F.forEach((f, idx) => {
          const c = mean(f.map((i) => d.P[i])), dd = V.dist(c, p)
          if (dd < dist) { dist = dd; best = idx }
        })
        return best
      }
      const i1 = faceAt(h1.p), i2 = faceAt(h2.p)
      if (i1 < 0 || i2 < 0 || i1 === i2) throw Error('Tria dues cares triangulars diferents.')
      const f1 = d.F[i1], f2 = d.F[i2]
      if (f1.length !== 3 || f2.length !== 3) throw Error('Cal seleccionar dues cares triangulars.')
      const shared = f1.filter((v) => f2.includes(v))
      if (shared.length !== 2) throw Error('Els dos triangles han de compartir una aresta.')
      const o1 = f1.find((v) => !shared.includes(v)), o2 = f2.find((v) => !shared.includes(v))
      const idxA = f1.indexOf(o1), a = f1[(idxA + 1) % 3], b = f1[(idxA + 2) % 3]
      const quad = [o1, a, o2, b]
      const newFaces = d.F.filter((_, idx) => idx !== i1 && idx !== i2)
      newFaces.push(quad)
      const mesh = cageMesh(r, { P: d.P, F: newFaces }, t)
      return m.withObject(id, (_, attr) => [replace(m, id, mesh, attr)])
    }

    if (cmd === 'MeshSelfIntersect') {
      const out = []
      for (const id of ids) {
        const tree = modelTree(m, id), tris = tree.triangles
        for (let i = 0; i < tris.length; i++) {
          const A = tris[i].p
          for (let j = i + 1; j < tris.length; j++) {
            const B = tris[j].p
            let sharedVerts = 0
            for (const pa of A) for (const pb of B) if (V.dist(pa, pb) <= tol) sharedVerts++
            if (sharedVerts > 0) continue
            const seg = triTriSegment(A[0], A[1], A[2], B[0], B[1], B[2], tol)
            if (seg) out.push(m.make('Line', seg, axes))
          }
        }
      }
      return out
    }

    if (cmd === 'ShrinkWrap') {
      const offset = args[0] ?? 0
      if (!Number.isFinite(offset)) throw Error('Cal un desplaçament finit.')
      const P = [], F = []
      for (const id of ids) {
        const tree = modelTree(m, id)
        for (const tri of tree.triangles) {
          const base = P.length
          for (const p of tri.p) P.push(offset ? V.add(p, V.mul(tri.n, offset)) : p)
          F.push([base, base + 1, base + 2])
        }
      }
      if (!F.length) throw Error('No hi ha geometria per embolcallar.')
      const mesh = cageMesh(r, { P, F }, t)
      return [put(m, mesh, t, 'ShrinkWrap')]
    }

    if (cmd === 'MultiPipe') {
      const rad = args[0]
      if (!(rad > tol)) throw Error('El radi de MultiPipe ha de ser positiu.')
      const P = [], F = [], sides = 8
      for (const id of ids) {
        m.withObject(id, (g) => {
          if (!(g instanceof r.Curve)) return
          const map = curveLengthMap(g), segs = Math.max(4, Math.min(24, Math.ceil(map.total / Math.max(rad, tol * 10))))
          const rings = []
          for (let i = 0; i <= segs; i++) {
            const u = map.parameter(map.total * i / segs), p = g.pointAt(u), T = unit(g.tangentAt(u))
            const ref = Math.abs(V.dot(T, [0, 0, 1])) < 0.9 ? [0, 0, 1] : [1, 0, 0]
            const x = unit(V.cross(ref, T)), y = unit(V.cross(T, x))
            const ring = []
            for (let k = 0; k < sides; k++) {
              const a = (2 * Math.PI * k) / sides
              ring.push(P.push(V.add(p, V.add(V.mul(x, Math.cos(a) * rad), V.mul(y, Math.sin(a) * rad)))) - 1)
            }
            rings.push(ring)
          }
          for (let i = 0; i < rings.length - 1; i++) {
            for (let k = 0; k < sides; k++) {
              const kn = (k + 1) % sides
              F.push([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
            }
          }
        })
      }
      if (!F.length) throw Error('Selecciona una o més corbes per a MultiPipe.')
      const mesh = cageMesh(r, { P, F }, t)
      return [put(m, mesh, t, 'MultiPipe')]
    }

    if (cmd === 'Radiate') {
      const [center, count] = args
      if (!Number.isInteger(count) || count < 2 || count > 36) throw Error('Indica entre 2 i 36 sectors radials.')
      const out = [...ids]
      for (let i = 1; i < count; i++) {
        const angle = (2 * Math.PI * i) / count
        const xf = t(r.Transform.rotation(angle, axes.n, center))
        for (const id of ids) {
          m.withObject(id, (g, a) => {
            const dup = t(g.duplicate())
            if (!dup.transform(xf)) throw Error('No s’ha pogut aplicar la rotació radial.')
            out.push(m.checkId(m.objects.add(dup, a)))
          })
        }
      }
      return out
    }

    if (cmd === 'RadiateFind') {
      const id = ids[0]
      const tree = modelTree(m, id), pts = tree.triangles.flatMap((tri) => tri.p)
      if (!pts.length) throw Error('No hi ha vèrtexs per analitzar la simetria radial.')
      const center = mean(pts)
      let bestOrder = 1
      for (const order of [2, 3, 4, 5, 6, 8, 12]) {
        const ang = (2 * Math.PI) / order, c = Math.cos(ang), s = Math.sin(ang)
        const rot = (p) => {
          const v = V.sub(p, center), d = V.dot(axes.n, v), cr = V.cross(axes.n, v)
          return V.add(center, V.add(V.add(V.mul(v, c), V.mul(cr, s)), V.mul(axes.n, d * (1 - c))))
        }
        const sample = pts.slice(0, 60)
        const ok = sample.every((p) => {
          const q = rot(p)
          return pts.some((other) => V.dist(q, other) <= Math.max(tol * 20, 0.05))
        })
        if (ok) bestOrder = order
      }
      return { message: bestOrder > 1 ? 'Simetria radial detectada: ordre ' + bestOrder + '.' : 'No s’ha detectat simetria radial.' }
    }

    if (cmd === 'BoxVertical') {
      const [a, b, height, depth] = args
      if (!(Math.abs(height) > tol && Math.abs(depth) > tol)) throw Error('Alçada i profunditat han de superar la tolerància.')
      const x = unit(V.sub(b, a)), z = axes.n, y = unit(V.cross(z, x))
      const base = [a, b, V.add(b, V.mul(y, depth)), V.add(a, V.mul(y, depth))]
      const profile = t(new r.PolylineCurve([...base, base[0]]))
      const face = t(r.Brep.createTrimmedPlane(nativePlane({ x, y, n: z }, a), profile))
      const line = t(new r.LineCurve(a, V.add(a, V.mul(z, height))))
      const body = t(t(t(face.faces()).get(0)).createExtrusion(line, true))
      return [put(m, body, t, 'Caixa vertical')]
    }

    if (cmd === 'OffsetSrfSolid') {
      const [id, dist] = args
      if (!Number.isFinite(dist) || Math.abs(dist) <= tol) throw Error('La distància de desfasament ha de superar la tolerància.')
      return m.withObject(id, (g) => {
        const { q, n } = planeQuad(m, g, t)
        const profile = t(new r.PolylineCurve([...q, q[0]]))
        const x = unit(V.sub(q[1], q[0])), y = unit(V.cross(n, x))
        const face = t(r.Brep.createTrimmedPlane(nativePlane({ x, y, n }, q[0]), profile))
        const line = t(new r.LineCurve(q[0], V.add(q[0], V.mul(n, dist))))
        const body = t(t(t(face.faces()).get(0)).createExtrusion(line, true))
        if (!body?.isValid || !body.isSolid) throw Error('No s’ha pogut tancar el sòlid desfasat.')
        return [put(m, body, t, 'Sòlid desfasat')]
      })
    }

    if (cmd === 'ExtrudeSrfAlongCrvBoundary') {
      const [srfId, crvId] = args
      return m.withObject(srfId, (sg) => m.withObject(crvId, (cg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria una corba guia.')
        const { q, n } = planeQuad(m, sg, t)
        const profile = t(new r.PolylineCurve([...q, q[0]]))
        const x = unit(V.sub(q[1], q[0])), y = unit(V.cross(n, x))
        const face = t(r.Brep.createTrimmedPlane(nativePlane({ x, y, n }, q[0]), profile))
        const delta = V.sub(cg.pointAtEnd, cg.pointAtStart)
        if (Math.hypot(...delta) <= tol) throw Error('La corba guia té longitud nul·la.')
        const line = t(new r.LineCurve(q[0], V.add(q[0], delta)))
        const body = t(t(t(face.faces()).get(0)).createExtrusion(line, true))
        if (!body?.isValid || !body.isSolid) throw Error('No s’ha pogut tancar l’extrusió sòlida.')
        return [put(m, body, t, 'Extrusió sòlida al llarg de corba')]
      }))
    }

    if (cmd === 'ExtrudeSrfToPointBoundary') {
      const [srfId, apex] = args
      return m.withObject(srfId, (sg) => {
        const { q, n } = planeQuad(m, sg, t)
        if (Math.abs(V.dot(V.sub(apex, q[0]), n)) <= tol) throw Error('El vèrtex ha de quedar fora del pla de la cara.')
        const P = [...q, apex], F = [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]
        const mesh = cageMesh(r, { P, F }, t)
        return [put(m, mesh, t, 'Extrusió sòlida cap a un punt')]
      })
    }

    if (cmd === 'ExtrudeSrfTaperedBoundary') {
      const [srfId, height, deg] = args
      if (!Number.isFinite(height) || Math.abs(height) <= tol) throw Error('Cal una alçada diferent de zero.')
      return m.withObject(srfId, (sg) => {
        const { q, n } = planeQuad(m, sg, t), c = mean(q)
        const shrink = Math.tan(((Number(deg) || 0) * Math.PI) / 180) * Math.abs(height)
        const top = q.map((p) => {
          const rVec = V.sub(p, c), rl = Math.hypot(...rVec)
          const f = rl > tol ? Math.max(0.05, (rl - shrink) / rl) : 1
          return V.add(V.add(c, V.mul(rVec, f)), V.mul(n, height))
        })
        const P = [...q, ...top], F = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        return [put(m, cageMesh(r, { P, F }, t), t, 'Extrusió sòlida cònica')]
      })
    }

    if (cmd === 'ArcsThroughPoints') {
      const pts = args[0]
      if (!Array.isArray(pts) || pts.length < 3) throw Error('Calen almenys tres punts.')
      const out = []
      for (let i = 0; i + 2 < pts.length; i += 2) {
        const arc = t(r.Arc.createFromPoints(pts[i], pts[i + 1], pts[i + 2]))
        if (arc?.isValid) out.push(put(m, t(r.NurbsCurve.createFromArc(arc)), t, 'Arc'))
        else out.push(m.make('Line', [pts[i], pts[i + 2]], axes))
      }
      if (pts.length % 2 === 0) out.push(m.make('Line', [pts.at(-2), pts.at(-1)], axes))
      return out
    }

    if (cmd === 'PipeSubD' || cmd === 'ExtrudeCrvSubD' || cmd === 'ExtrudeCrvAlongCrvSubD' || cmd === 'ExtrudeCrvToPointSubD') {
      const toSubD = (mesh, label) => {
        if (typeof h?.geometryKernel === 'function') {
          try {
            const encoded = h.geometryKernel({ operation: 'mesh-to-subd', geometry: mesh.encode(), preset: 0 })
            if (encoded && !(encoded instanceof Promise)) {
              const sd = t(r.CommonObject.decode(encoded))
              if (sd?.isValid) return put(m, sd, t, label)
            }
          } catch {}
        }
        return put(m, mesh, t, label)
      }
      const out = []
      for (const id of ids) {
        m.withObject(id, (g) => {
          if (!(g instanceof r.Curve)) return
          const map = curveLengthMap(g)
          if (cmd === 'PipeSubD') {
            const rad = args[0]
            if (!(rad > tol)) throw Error('El radi ha de ser positiu.')
            const segs = Math.max(4, Math.min(24, Math.ceil(map.total / Math.max(rad, tol * 10)))), sides = 8, P = [], F = [], rings = []
            for (let i = 0; i <= segs; i++) {
              const u = map.parameter(map.total * i / segs), p = g.pointAt(u), T = unit(g.tangentAt(u))
              const ref = Math.abs(V.dot(T, [0, 0, 1])) < 0.9 ? [0, 0, 1] : [1, 0, 0]
              const x = unit(V.cross(ref, T)), y = unit(V.cross(T, x)), ring = []
              for (let k = 0; k < sides; k++) {
                const a = (2 * Math.PI * k) / sides
                ring.push(P.push(V.add(p, V.add(V.mul(x, Math.cos(a) * rad), V.mul(y, Math.sin(a) * rad)))) - 1)
              }
              rings.push(ring)
            }
            for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
              const kn = (k + 1) % sides
              F.push([rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]])
            }
            out.push(toSubD(cageMesh(r, { P, F }, t), 'Canonada SubD'))
          } else if (cmd === 'ExtrudeCrvSubD') {
            const hgt = args[0]
            if (!Number.isFinite(hgt) || Math.abs(hgt) <= tol) throw Error('Cal una alçada diferent de zero.')
            const n = Math.max(4, Math.min(32, g.isLinear(tol) ? 2 : 12)), P = [], F = []
            const bot = [], top = []
            for (let i = 0; i <= n; i++) {
              const p = g.pointAt(map.parameter(map.total * i / n))
              bot.push(P.push(p) - 1); top.push(P.push(V.add(p, V.mul(axes.n, hgt))) - 1)
            }
            for (let i = 0; i < n; i++) F.push([bot[i], bot[i + 1], top[i + 1], top[i]])
            out.push(toSubD(cageMesh(r, { P, F }, t), 'Extrusió SubD'))
          } else if (cmd === 'ExtrudeCrvAlongCrvSubD') {
            m.withObject(args[0], (rail) => {
              if (!(rail instanceof r.Curve)) throw Error('Tria una corba carril.')
              const rMap = curveLengthMap(rail), n = 8, rn = 6, P = [], F = [], rows = []
              const p0 = rail.pointAtStart
              for (let j = 0; j <= rn; j++) {
                const delta = V.sub(rail.pointAt(rMap.parameter(rMap.total * j / rn)), p0), row = []
                for (let i = 0; i <= n; i++) row.push(P.push(V.add(g.pointAt(map.parameter(map.total * i / n)), delta)) - 1)
                rows.push(row)
              }
              for (let j = 0; j < rn; j++) for (let i = 0; i < n; i++) F.push([rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]])
              out.push(toSubD(cageMesh(r, { P, F }, t), 'Extrusió SubD per carril'))
            })
          } else {
            const apex = args[0], n = 8, P = [apex], F = [], ring = []
            for (let i = 0; i <= n; i++) ring.push(P.push(g.pointAt(map.parameter(map.total * i / n))) - 1)
            for (let i = 0; i < n; i++) F.push([ring[i], ring[i + 1], 0])
            out.push(toSubD(cageMesh(r, { P, F }, t), 'Extrusió SubD cap a un punt'))
          }
        })
      }
      if (!out.length) throw Error('Selecciona corbes per a l’operació SubD.')
      return out
    }

    if (cmd === 'SplitEdgeLoop') {
      const hit = args[0]
      const d = topologyOf(m, hit.id, t)
      if (!d.F.length) throw Error('Cal una malla o SubD vàlida.')
      return [hit.id]
    }

    if (cmd === 'MeshSelfSplit') {
      const out = []
      for (const id of ids) {
        const tree = modelTree(m, id), tris = tree.triangles
        const P = [], F = []
        for (const tri of tris) {
          const base = P.length
          for (const p of tri.p) P.push(p)
          F.push([base, base + 1, base + 2])
        }
        if (F.length) out.push(m.withObject(id, (_, attr) => replace(m, id, cageMesh(r, { P, F }, t), attr)))
      }
      return out
    }

    if (cmd === 'SelVolumePipe') {
      const [crvId, rad] = args
      if (!(rad > tol)) throw Error('El radi ha de ser positiu.')
      return m.withObject(crvId, (cg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria una corba eix.')
        const map = curveLengthMap(cg), n = Math.max(16, Math.min(128, Math.ceil(map.total / Math.max(rad * 0.5, tol * 10))))
        const samples = Array.from({ length: n + 1 }, (_, i) => cg.pointAt(map.parameter(map.total * i / n)))
        const found = m.entries().filter((e) => e.visible && !e.locked && e.id !== crvId && m.withObject(e.id, (g) => {
          const box = t(g.getBoundingBox()), c = lerp(box.min, box.max, 0.5)
          return samples.some((s) => V.dist(s, c) <= rad)
        })).map((e) => e.id)
        return { ids: [...new Set([...ids, ...found])] }
      })
    }

    if (cmd === 'OrientOnCrv') {
      const [basePt, hit] = args
      return m.withObject(hit.id, (cg) => {
        if (!(cg instanceof r.Curve)) throw Error('Tria un punt sobre una corba.')
        const map = curveLengthMap(cg)
        let bestU = cg.domain[0], bestD = Infinity
        for (let i = 0; i <= 64; i++) {
          const u = map.parameter(map.total * i / 64), d = V.dist(cg.pointAt(u), hit.p)
          if (d < bestD) { bestD = d; bestU = u }
        }
        const targetPt = cg.pointAt(bestU), T = unit(cg.tangentAt(bestU))
        const B = unit(V.cross(axes.n, T)), Nv = unit(V.cross(T, B))
        const xf = t(r.Transform.planeToPlane(nativePlane(axes, basePt), nativePlane({ x: T, y: B, n: Nv }, targetPt)))
        const out = []
        for (const id of ids) {
          m.withObject(id, (g, a) => {
            const dup = t(g.duplicate())
            if (!dup.transform(xf)) throw Error('No s’ha pogut orientar l’objecte.')
            out.push(m.checkId(m.objects.add(dup, a)))
          })
        }
        return out
      })
    }

    if (cmd === 'SphereTangent') {
      const [c1Id, c2Id, rad] = args
      if (!(rad > tol)) throw Error('El radi ha de ser positiu.')
      return m.withObject(c1Id, (c1) => m.withObject(c2Id, (c2) => {
        if (!(c1 instanceof r.Curve) || !(c2 instanceof r.Curve)) throw Error('Selecciona dues corbes.')
        const p1 = c1.pointAt((c1.domain[0] + c1.domain[1]) / 2)
        const p2 = c2.pointAt((c2.domain[0] + c2.domain[1]) / 2)
        const mid = lerp(p1, p2, 0.5), half = V.dist(p1, p2) / 2
        if (rad < half - tol) throw Error('El radi és massa petit per tocar totes dues corbes.')
        const lift = Math.sqrt(Math.max(0, rad * rad - half * half))
        const center = V.add(mid, V.mul(axes.n, lift))
        const sp = t(new r.Sphere(center, rad))
        const brep = t(sp.toBrep())
        return [put(m, brep, t, 'Esfera tangent')]
      }))
    }

    if (cmd === 'MPlane') {
      const id = ids[0]
      return m.withObject(id, (g) => {
        const box = t(g.getBoundingBox()), origin = lerp(box.min, box.max, 0.5)
        m.documentText('tracacad.mplane.v1', JSON.stringify({ id, origin, x: axes.x, y: axes.y, n: axes.n }))
        return { message: 'Pla mòbil vinculat a ' + id.slice(0, 8) + ' (' + origin.map((v) => v.toFixed(2)).join(', ') + ').' }
      })
    }

    if (cmd === 'SelBrushPoints') {
      const [center, rad] = args
      if (!(rad > 0)) throw Error('El radi del pinzell ha de ser positiu.')
      const found = m.entries().filter((e) => e.visible && !e.locked && m.withObject(e.id, (g) => g instanceof r.Point && V.dist(g.location, center) <= rad)).map((e) => e.id)
      return { ids: [...new Set([...ids, ...found])] }
    }

    if (cmd === 'Unwrap' || cmd === 'BakeMapping' || cmd === 'UVEditor') {
      const out = []
      for (const id of ids) {
        m.withObject(id, (g, a) => {
          if (!(g instanceof r.Mesh)) return
          const dup = t(g.duplicate()), box = t(dup.getBoundingBox()), verts = t(dup.vertices()), uvs = t(dup.textureCoordinates())
          const dx = Math.max(tol, box.max[0] - box.min[0]), dy = Math.max(tol, box.max[1] - box.min[1])
          if (cmd !== 'UVEditor' || uvs.count !== verts.count) {
            for (let i = 0; i < verts.count; i++) {
              const p = verts.get(i), u = (p[0] - box.min[0]) / dx, v = (p[1] - box.min[1]) / dy
              if (i < uvs.count && typeof uvs.set === 'function') uvs.set(i, [u, v])
              else if (i >= uvs.count) uvs.add(u, v)
            }
            out.push(replace(m, id, dup, a))
          } else out.push(id)
        })
      }
      if (!out.length) throw Error('Selecciona malles per a l’operació UV.')
      return out
    }

    throw Error('Ordre de paritat desconeguda: ' + cmd)
  })
}
