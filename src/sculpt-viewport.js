import * as T from 'three'
import {visibleRayHit} from './viewport-clipping.js'
import { V } from './math.js'
import { tangentAxes } from './jewelry-surface-guides.js'

export function surfaceHit(views, v, pos, filter = () => true) {
  const { width, height, camera } = v
  if (!width || !height) return null
  views.camera(v)
  camera.updateMatrixWorld(true)
  const ray = new T.Raycaster()
  ray.setFromCamera(new T.Vector2((2 * pos.x) / width - 1, 1 - (2 * pos.y) / height), camera)
  const candidates = []
  for (const [id, item] of views.items) {
    if (item.info.locked || !filter(id, item.info)) continue
    item.group.traverse(o => {
      if (o.userData.face) {
        o.updateWorldMatrix(true, false)
        candidates.push(o)
      }
    })
  }
  const hit = visibleRayHit(ray.intersectObjects(candidates,false),views,v)
  if (!hit?.face) return null
  const normal = hit.face.normal
    .clone()
    .applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld))
    .normalize()
    .toArray()
  return {
    id: hit.object.parent.userData.id,
    point: hit.point.toArray(),
    normal,
    faceIndex: hit.object.userData.faceIndex ?? null,
  }
}
export function brushViewPlane(views, v, center, radius) {
  views.camera(v)
  const camera = v.camera
  camera.updateMatrixWorld(true)
  const forward = camera.getWorldDirection(new T.Vector3()),
    depth = new T.Plane().setFromNormalAndCoplanarPoint(forward, new T.Vector3(...center))
  const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize()
  const p = views.screen(v, center),
    edge = views.screen(v, new T.Vector3(...center).addScaledVector(right, radius).toArray())
  const pixels = Math.hypot(edge.x - p.x, edge.y - p.y),
    ray = new T.Raycaster()
  function pointerRay(pos) {
    ray.setFromCamera(new T.Vector2((2 * pos.x) / v.width - 1, 1 - (2 * pos.y) / v.height), camera)
    return ray.ray
  }
  return {
    direction: forward.toArray(),
    up: new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize().toArray(),
    screenDistance(point) {
      const q = views.screen(v, point)
      return q.z >= -1 && q.z <= 1 && pixels > 0
        ? (radius * Math.hypot(q.x - p.x, q.y - p.y)) / pixels
        : Infinity
    },
    point(pos) {
      return pointerRay(pos).intersectPlane(depth, new T.Vector3())?.toArray()
    },
    strokePoint(pos) {
      const line = pointerRay(pos)
      return {
        point: line.closestPointToPoint(new T.Vector3(...center), new T.Vector3()).toArray(),
        viewDirection: line.direction.toArray(),
      }
    },
  }
}
export function radiusAtScreenDepth(views, viewport, point, pixels) {
  views.camera(viewport)
  const camera=viewport.camera
  camera.updateMatrixWorld(true)
  const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0).normalize()
  const a=views.screen(viewport,point)
  const b=views.screen(viewport,new T.Vector3(...point).add(right).toArray())
  const scale=Math.hypot(a.x-b.x,a.y-b.y)
  if (!(scale>0) || !(pixels>0)) throw Error('No es pot calcular el radi del pinzell en aquesta vista.')
  return pixels/scale
}
export function mirrorFromThreePoints([origin, second, third]) {
  const x=V.sub(second,origin), y=V.sub(third,origin), normal=V.cross(x,y)
  if (Math.hypot(...normal) <= Math.max(1e-12,Math.hypot(...x)*Math.hypot(...y)*1e-7))
    throw Error('Els tres punts del mirall han de formar un triangle.')
  return {origin:[...origin],n:V.unit(normal)}
}
export function circleAtPointer(model, views, v, pos) {
  let nearest = null,
    best = 10
  for (const [id, it] of views.items) {
    if (it.info.locked || it.info.kind !== 'Curve') continue
    let candidate = best
    for (const path of it.data.paths || []) {
      for (let i = 1; i < path.length; i++) {
        const p = views.screen(v, path[i - 1]),
          q = views.screen(v, path[i])
        if (p.z > 1 || p.z < -1 || q.z > 1 || q.z < -1) continue
        const dx = q.x - p.x,
          dy = q.y - p.y,
          t = Math.max(0, Math.min(1, ((pos.x - p.x) * dx + (pos.y - p.y) * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(p.x + dx * t - pos.x, p.y + dy * t - pos.y)
        candidate = Math.min(candidate, d)
      }
    }
    if (
      candidate < best &&
      model.withObject(id, (g, a, t) => Boolean(g.tryGetCircle && t(g.tryGetCircle())))
    ) {
      nearest = id
      best = candidate
    }
  }
  return nearest
}
export const sculptDisplayDefaults = { wire: true, points: false, brightness: 1, transparency: 0 }
export function sculptDisplayColor(rgb, factor) {
  return rgb.map(channel => Math.max(0, Math.min(255, Math.trunc(Math.fround(channel * Math.fround(factor))))))
}
export function sculptReference(stroke) {
  return { position: stroke.positions(), index: Uint32Array.from(stroke.data.displayFaces) }
}

export function showSculptPreview(views, stroke, settings = sculptDisplayDefaults, reference) {
  const it = views.items.get(stroke.id)
  if (!it) throw Error('La malla no és visible.')
  const original = it.group,
    originalData = it.data,
    parent = original.parent,
    wasVisible = original.visible,
    group = new T.Group(),
    visuals = new T.Group()
  group.userData.id = stroke.id
  visuals.userData.id = stroke.id
  group.add(visuals)
  const position = new T.BufferAttribute(stroke.positions(), 3),
    vertexMask = stroke.vertexMask(),
    colors = new Float32Array(vertexMask.length * 3)
  const rgb = new T.Color(it.info.color || '#b2a184').getHex(),
    channels = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255],
    color = new T.Color(), protectedColor = new T.Color()
  const mixed = new T.Color()
  const colorAt = (i, m) =>
    mixed
      .copy(color)
      .lerp(protectedColor, m)
      .toArray(colors, i * 3)
  const surface = new T.BufferGeometry(),
    wire = new T.BufferGeometry(),
    index = Uint32Array.from((stroke.remesher?.plan || stroke.data).displayFaces)
  surface.setAttribute('position', position)
  surface.setIndex(new T.BufferAttribute(index, 1))
  const tint = new T.BufferAttribute(colors, 3)
  surface.setAttribute('color', tint)
  surface.computeVertexNormals()
  wire.setAttribute('position', position)
  wire.setIndex(
    new T.BufferAttribute(Uint32Array.from((stroke.remesher?.plan || stroke.data).lineIndices), 1),
  )
  const paint = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide }),
    pen = new T.LineBasicMaterial({ color: '#826c55', transparent: true, opacity: 0.48 }),
    dotMaterial = new T.PointsMaterial({ vertexColors: true, size: 3, sizeAttenuation: false })
  const solid = new T.Mesh(surface, paint),
    outline = new T.LineSegments(wire, pen),
    dotGeometry = new T.BufferGeometry()
  // Drawing indexed triangles as points would repeat a vertex for every incident face.
  dotGeometry.setAttribute('position', position)
  dotGeometry.setAttribute('color', tint)
  const dots = new T.Points(dotGeometry, dotMaterial)
  function clipAtView(renderer, scene, camera) {
    if (!views.planesFor || !views.views) return
    const view = views.views.find(v => v.camera === camera)
    if (view) this.material.clippingPlanes = views.planesFor(view, stroke.id)
  }
  for (const object of [dots, solid, outline]) object.onBeforeRender = clipAtView
  solid.userData.face = true
  solid.renderOrder = 2
  visuals.add(solid, outline, dots)
  let comparison, lastBrightness
  function configure(s) {
    const source = { ...sculptDisplayDefaults, ...s }
    const factor = Math.max(0, Math.min(3, source.brightness))
    if (factor !== lastBrightness) {
      const set = (c, v) => c.setRGB(...sculptDisplayColor(v, factor).map(b => b / 255), T.SRGBColorSpace)
      set(color, channels)
      set(protectedColor, [118, 80, 182])
      vertexMask.forEach((m, i) => colorAt(i, m))
      tint.needsUpdate = true
      lastBrightness = factor
    }
    const opacity = 1 - Math.max(0, Math.min(1, source.transparency))
    paint.opacity = dotMaterial.opacity = opacity
    paint.transparent = dotMaterial.transparent = opacity < 1
    paint.depthWrite = dotMaterial.depthWrite = opacity === 1
    solid.visible = !source.points && opacity > 0
    outline.visible = !source.points && source.wire && opacity > 0
    pen.opacity = .48 * opacity
    dots.visible = Boolean(source.points) && opacity > 0
    if (!comparison && opacity < 1 && reference && !source.points) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(reference.position, 3))
      g.setIndex(new T.BufferAttribute(reference.index, 1))
      g.computeVertexNormals()
      const originalMaterial = new T.MeshPhongMaterial({ color: '#9fa9b1', side: T.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
      comparison = new T.Mesh(g, originalMaterial)
      comparison.onBeforeRender = clipAtView
      visuals.add(comparison)
    }
    if (comparison) comparison.visible = opacity < 1 && !source.points
    views.draw()
  }
  parent.add(group)
  original.visible = false
  it.group = group
  it.data = { ...originalData, paths: [], points: [], meshes: [{ position: position.array, index }] }
  configure(settings)
  return {
    topologyVersion: stroke.remesher?.version ?? 0,
    configure,
    update() {
      const updates = stroke.takeUpdates()
      if (!updates.length) return
      for (const { index: i, point, mask } of updates) {
        position.setXYZ(i, ...point)
        vertexMask[i] = mask
        colorAt(i, mask)
      }
      position.needsUpdate = true
      tint.needsUpdate = true
      surface.computeVertexNormals()
      surface.computeBoundingSphere()
      wire.computeBoundingSphere()
      dotGeometry.computeBoundingSphere()
      views.draw()
    },
    close() {
      original.visible = wasVisible
      if (it.group === group) {
        it.group = original
        it.data = originalData
      }
      parent.remove(group)
      surface.dispose()
      wire.dispose()
      dotGeometry.dispose()
      dotMaterial.dispose()
      if (comparison) {
        comparison.geometry.dispose()
        comparison.material.dispose()
      }
      paint.dispose()
      pen.dispose()
      views.draw()
    },
  }
}
const ns = 'http://www.w3.org/2000/svg'
export function makeBrushCursor(v) {
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'traca-brush-cursor')
  const circle = (color) => {
    const line = document.createElementNS(ns, 'polygon')
    line.setAttribute('fill', 'none')
    line.setAttribute('stroke', color)
    line.setAttribute('stroke-width', '1.6')
    line.setAttribute('stroke-linejoin', 'round')
    svg.append(line)
    return line
  }
  const primary = circle('#e88b30'),
    outer = circle('#74a757')
  return {
    paint(views, hit, radius, spacing = 0) {
      if (!hit || !Number.isFinite(radius) || radius <= 0) {
        svg.style.display = 'none'
        return
      }
      if (!svg.parentNode) v.el.append(svg)
      svg.style.display = 'block'
      const axes = tangentAxes(hit.normal)
      function set(line, r) {
        if (!(r > 0)) {
          line.style.display = 'none'
          return
        }
        line.style.display = ''
        const points = []
        for (let i = 0; i < 60; i++) {
          const a = (i * 2 * Math.PI) / 60
          const p = V.add(hit.point, V.add(V.mul(axes.x, r * Math.cos(a)), V.mul(axes.y, r * Math.sin(a))))
          const q = views.screen(v, p)
          points.push(q.x.toFixed(2) + ',' + q.y.toFixed(2))
        }
        line.setAttribute('points', points.join(' '))
      }
      set(primary, radius)
      set(outer, spacing > 0 ? radius + spacing : 0)
    },
    remove() {
      svg.remove()
    },
  }
}

// A persistent mark at each protected vertex remains visible between brush strokes.
export function makeMaskDisplay(views) {
  const geometry = new T.BufferGeometry(),
    material = new T.PointsMaterial({
      color: '#9a67d3',
      size: 4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
    dots = new T.Points(geometry, material),
    canvases = new Map()
  dots.renderOrder = 5
  dots.frustumCulled = false
  dots.visible = false
  views.scene.add(dots)
  let position = new T.BufferAttribute(new Float32Array(0), 3)
  geometry.setAttribute('position', position)
  let samples = [],
    frame = 0
  function render() {
    frame = 0
    for (const v of views.views) {
      if (v.renderer || v.el.hidden) continue
      let canvas = canvases.get(v)
      if (!samples.length && !canvas) continue
      if (!canvas) {
        canvas = document.createElement('canvas')
        canvas.className = 'traca-mask-dots'
        v.el.append(canvas)
        canvases.set(v, canvas)
      }
      const w = Math.max(1, v.width),
        h = Math.max(1, v.height)
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, w, h)
      views.camera(v)
      v.camera.updateMatrixWorld(true)
      ctx.fillStyle = '#985bcb'
      for (const { p, w: weight } of samples) {
        const q = views.screen(v, p)
        if (q.z < -1 || q.z > 1 || q.x < 0 || q.y < 0 || q.x > w || q.y > h) continue
        ctx.globalAlpha = 0.3 + 0.6 * weight
        ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3)
      }
      ctx.globalAlpha = 1
    }
  }
  function redraw() {
    if (!frame && (samples.length || canvases.size)) frame = requestAnimationFrame(render)
  }
  return {
    show(next) {
      samples = next
      if (samples.length > position.count) {
        geometry.dispose()
        position = new T.BufferAttribute(
          new Float32Array(3 * Math.max(samples.length, position.count * 2)),
          3,
        )
        geometry.setAttribute('position', position)
      }
      samples.forEach(({ p }, i) => position.setXYZ(i, ...p))
      position.needsUpdate = true
      geometry.setDrawRange(0, samples.length)
      dots.visible = Boolean(next.length)
      redraw()
      views.draw()
    },
    redraw,
    close() {
      if (frame) cancelAnimationFrame(frame)
      for (const c of canvases.values()) c.remove()
      views.scene.remove(dots)
      geometry.dispose()
      material.dispose()
      views.draw()
    },
  }
}
