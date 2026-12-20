import { V, rectangle } from './math.js'
import { nativePlane, owned } from './model.js'

const p = (label) => ({ type: 'point', label }),
  n = (label, measure = 'radius') => ({ type: 'number', label, measure })
const center = p('Centre'),
  first = p('Primer punt'),
  second = p('Segon punt'),
  third = p('Tercer punt')
const radius = n('Radi'),
  height = n('Alçada', 'height'),
  edge = p('Punt de la vora')
const opts = (label, specs, category = 'Dibuix') => [label, category, specs]
const squareModes = Object.freeze({
  SquareInscribed: 'Polygon',
  SquareCircumscribed: 'PolygonAround',
  SquareByEdge: 'PolygonEdge',
})
export const primitiveCommands = {
  Dot: opts(
    'Anotació de punt',
    [{ type: 'text', label: 'Text de l’anotació' }, p('Posició')],
    'Anàlisi',
  ),
  LineBothSides: opts('Línia als dos costats', [center, second]),
  ...Object.fromEntries(
    ['Bisector', 'Angled'].flatMap((kind) =>
      [false, true].map((both) => {
        const angled = kind === 'Angled',
          args = angled
            ? [
                p('Origen de la línia de referència'),
                p('Final de la línia de referència'),
                n('Angle des de la referència', 'factor'),
                p('Extrem de la línia'),
              ]
            : [
                p('Vèrtex de l’angle'),
                p('Punt sobre el primer costat'),
                p('Punt sobre el segon costat'),
                { type: 'pointOrNumber', label: 'Extrem o longitud de la bisectriu' },
              ]
        return [
          'Line' + kind + (both ? 'Both' : ''),
          opts((angled ? 'Línia en angle' : 'Bisectriu') + (both ? ' als dos costats' : ''), args),
        ]
      }),
    ),
  ),
  LineVertical: opts('Línia vertical', [first, height]),
  LineVerticalBoth: opts('Línia vertical als dos costats', [first, height]),
  LineFourPoint: opts('Línia per direcció de referència', [
    first,
    second,
    p('Inici de la línia'),
    p('Final de la línia'),
  ]),
  LineFourPointBoth: opts('Línia per referència als dos costats', [
    first,
    second,
    p('Centre de la línia'),
    p('Final de la línia'),
  ]),
  CircleDiameter: opts('Cercle per diàmetre', [first, second]),
  CircleThreePoint: opts('Cercle per tres punts', [first, second, third]),
  CircleVertical: opts('Cercle vertical', [center, edge]),
  CircleVerticalDiameter: opts('Cercle vertical per diàmetre', [first, second]),
  SphereDiameter: opts('Esfera per diàmetre', [first, second], 'Sòlids'),
  SphereThreePoint: opts('Esfera per tres punts equatorials', [first, second, third], 'Sòlids'),
  SphereFourPoint: opts('Esfera per quatre punts', [first, second, third, p('Quart punt')], 'Sòlids'),
  ArcCenter: opts('Arc per centre i angle', [
    center,
    p('Inici de l’arc'),
    { type: 'pointOrNumber', label: 'Angle en graus o punt final' },
  ]),
  ArcStartEndPoint: opts('Arc per extrems i punt interior', [
    first,
    p('Final de l’arc'),
    p('Punt sobre l’arc'),
  ]),
  ArcStartDirectionEnd: opts('Arc per tangent inicial', [
    first,
    p('Direcció inicial'),
    p('Final de l’arc'),
  ]),
  ArcStartEndDirection: opts('Arc per extrems i tangent', [
    first,
    p('Final de l’arc'),
    p('Direcció inicial'),
  ]),
  RectangleCenter: opts('Rectangle des del centre', [center, second]),
  RectangleThreePoint: opts('Rectangle per tres punts', [first, second, third]),
  RectangleVertical: opts('Rectangle vertical', [first, second, third]),
  Plane: opts('Pla rectangular', [first, second], 'Superfícies'),
  PlaneThreePoint: opts('Pla per tres punts', [first, second, third], 'Superfícies'),
  PlaneVertical: opts('Pla rectangular vertical', [first, second, third], 'Superfícies'),
  BoxCenter: opts('Caixa des del centre de la base', [center, second, height], 'Sòlids'),
  BoxThreePoint: opts('Caixa amb base per tres punts', [first, second, third, height], 'Sòlids'),
  Ellipse: opts('El·lipse per centre i eixos', [
    center,
    p('Extrem del primer eix'),
    p('Extrem del segon eix'),
  ]),
  EllipseDiameter: opts('El·lipse per diàmetre', [first, second, p('Extrem del segon eix')]),
  EllipseCorner: opts('El·lipse inscrita en un rectangle', [first, second]),
  EllipseFoci: opts('El·lipse per focus', [p('Primer focus'), p('Segon focus'), edge]),
  Ellipsoid: opts(
    'El·lipsoide per centre i semieixos',
    [center, p('Extrem del primer eix'), p('Extrem del segon eix'), height],
    'Sòlids',
  ),
  EllipsoidFoci: opts(
    'El·lipsoide per focus',
    [p('Primer focus'), p('Segon focus'), edge, height],
    'Sòlids',
  ),
  Cone: opts('Con', [center, radius, height], 'Sòlids'),
  TruncatedCone: opts('Tronc de con', [center, radius, height, n('Radi superior')], 'Sòlids'),
  Tube: opts('Tub cilíndric', [center, n('Primer radi'), n('Segon radi'), height], 'Sòlids'),
  Torus: opts('Tor', [center, n('Radi principal'), n('Radi del tub')], 'Sòlids'),
  Polygon: opts('Polígon inscrit', [center, edge]),
  PolygonAround: opts('Polígon circumscrit', [center, p('Punt mig del costat')]),
  PolygonEdge: opts('Polígon per costat', [first, second]),
  PolygonStar: opts('Polígon estrellat', [center, edge, n('Segon radi')]),
  SquareInscribed: opts('Quadrat inscrit', [center, p('Cantonada')]),
  SquareCircumscribed: opts('Quadrat circumscrit', [center, p('Punt mig del costat')]),
  SquareByEdge: opts('Quadrat per costat', [p('Inici del costat'), p('Final del costat')]),
  FourPointSurface: opts(
    'Superfície per cantonades',
    [
      first,
      second,
      third,
      { type: 'point', label: 'Quart punt o Retorn per fer triangle', optional: true },
    ],
    'Superfícies',
  ),
  MeshFace: opts(
    'Cara de malla',
    [
      first,
      second,
      third,
      { type: 'point', label: 'Quart punt o Retorn per fer triangle', optional: true },
    ],
    'Malles',
  ),
}
const mid = (a, b) => V.mul(V.add(a, b), 0.5)
function unit(v) {
  const l = Math.hypot(...v)
  if (!(l > 1e-12)) throw Error('Els punts no poden coincidir ni definir una direcció nul·la.')
  return V.mul(v, 1 / l)
}
function project(v, normal) {
  return V.sub(v, V.mul(normal, V.dot(v, normal)))
}
function positive(x) {
  if (!(x > 1e-10)) throw Error('Cal una magnitud positiva.')
  return x
}
function coordinates(axes, origin, u, v) {
  return V.add(origin, V.add(V.mul(axes.x, u), V.mul(axes.y, v)))
}
function frame(x, normal) {
  x = unit(x)
  const n = unit(normal)
  return { x, y: unit(V.cross(n, x)), n }
}
function footprint(cmd, [a, b, c], axes) {
  if (cmd.endsWith('Center')) {
    const diagonal = project(V.sub(b, a), axes.n)
    return rectangle(V.sub(a, diagonal), V.add(a, diagonal), axes)
  }
  if (!cmd.endsWith('Vertical') && !cmd.endsWith('ThreePoint')) return rectangle(a, b, axes)
  const x = unit(project(V.sub(b, a), axes.n)),
    y = cmd.endsWith('Vertical') ? axes.n : unit(V.cross(axes.n, x))
  const width = V.dot(V.sub(b, a), x),
    depth = V.dot(V.sub(c, a), y)
  positive(Math.abs(width))
  positive(Math.abs(depth))
  return [
    a,
    V.add(a, V.mul(x, width)),
    coordinates({ x, y }, a, width, depth),
    V.add(a, V.mul(y, depth)),
    a,
  ]
}
function polygon(cmd, [a, b, r2], axes, sides) {
  if (!Number.isInteger(sides) || sides < 3 || sides > 10000)
    throw Error('Un polígon admet entre 3 i 10.000 costats.')
  const delta = project(V.sub(b, a), axes.n),
    half = Math.PI / sides
  let centre = a,
    x = unit(delta),
    rad = Math.hypot(...delta),
    offset = 0
  if (cmd === 'PolygonAround') {
    rad /= Math.cos(half)
    offset = -half
  }
  if (cmd === 'PolygonEdge') {
    centre = V.add(V.add(a, V.mul(delta, 0.5)), V.mul(V.cross(axes.n, x), rad / (2 * Math.tan(half))))
    x = unit(V.sub(a, centre))
    rad = V.dist(centre, a)
  }
  const local = frame(x, axes.n),
    star = cmd === 'PolygonStar',
    count = star ? sides * 2 : sides
  if (star) positive(r2)
  const pts = Array.from({ length: count }, (_, i) => {
    const ang = offset + (i * 2 * Math.PI) / count,
      rr = star && i % 2 ? r2 : rad
    return coordinates(local, centre, rr * Math.cos(ang), rr * Math.sin(ang))
  })
  return [...pts, pts[0]]
}
function ellipseFrame(cmd, [a, b, c], axes) {
  let origin = cmd === 'Ellipse' ? a : mid(a, b),
    u,
    v,
    x
  if (cmd === 'EllipseCorner') {
    const delta = V.sub(b, a)
    u = Math.abs(V.dot(delta, axes.x)) / 2
    v = Math.abs(V.dot(delta, axes.y)) / 2
    x = axes.x
  } else {
    x = unit(project(V.sub(b, origin), axes.n))
    const y = V.cross(axes.n, x)
    if (cmd === 'EllipseFoci') {
      const pt = V.add(origin, project(V.sub(c, origin), axes.n))
      u = (V.dist(a, pt) + V.dist(b, pt)) / 2
      v = Math.sqrt(Math.max(0, u * u - V.dist(origin, b) ** 2))
    } else {
      u = V.dist(origin, V.add(origin, project(V.sub(b, origin), axes.n)))
      v = Math.abs(V.dot(V.sub(c, origin), y))
    }
  }
  positive(u)
  positive(v)
  return { origin, u, v, local: frame(x, axes.n) }
}
function ellipseGeometry(r, t, cmd, args, axes) {
  const solid = cmd.startsWith('Ellipsoid')
  const { origin, u, v, local } = ellipseFrame(cmd.replace('Ellipsoid', 'Ellipse'), args, axes)
  const d = args[3],
    xf = t(r.Transform.identity()),
    z = solid ? positive(Math.abs(d)) : 1
  const geometry = solid
    ? t(r.Brep.createFromSurface(t(t(new r.Sphere([0, 0, 0], 1)).toNurbsSurface())))
    : t(r.NurbsCurve.createFromCircle(t(new r.Circle([0, 0, 0], 1))))
  for (let i = 0; i < 3; i++) {
    xf['m' + i + '0'] = local.x[i] * u
    xf['m' + i + '1'] = local.y[i] * v
    xf['m' + i + '2'] = local.n[i] * z
    xf['m' + i + '3'] = origin[i]
  }
  if (!geometry.transform(xf) || !geometry.isValid)
    throw Error('Els eixos no defineixen una geometria vàlida.')
  return geometry
}
// Preview the same construction used to commit, without creating model objects.
const rectangles = new Set([
  'Rectangle', 'RectangleCenter', 'RectangleThreePoint', 'RectangleVertical',
  'RectangleRoundedArc', 'RectangleRoundedConic',
])
const ellipses = new Set(['Ellipse', 'EllipseDiameter', 'EllipseCorner', 'EllipseFoci', 'EllipseDeformable'])

export function primitiveUsesFreePoint(cmd, stage) {
  // Ortho can force one dimension to zero and prevent completing the shape.
  // Leave it enabled for steps that only establish a direction.
  return stage === 1 && ['Rectangle', 'RectangleCenter', 'RectangleRoundedArc',
    'RectangleRoundedConic', 'EllipseCorner', 'EllipsoidCorner', 'Plane', 'Box', 'BoxCenter', 'MeshPlane', 'MeshBox', 'SubDBox'].includes(cmd) ||
    stage === 2 && (['RectangleVertical','PlaneVertical'].includes(cmd) || ellipses.has(cmd) && cmd !== 'EllipseCorner' || ['Ellipsoid','EllipsoidFoci','EllipsoidDiameter','MeshEllipsoid'].includes(cmd))
}

export function previewPrimitive(cmd, args, point, axes, sides) {
  const stage = args.length
  if (stage===2 && ['Ellipsoid','EllipsoidFoci','EllipsoidDiameter','MeshEllipsoid'].includes(cmd))
    cmd=cmd==='MeshEllipsoid'?'Ellipse':cmd.replace('Ellipsoid','Ellipse')
  if (stage===2 && cmd==='BoxThreePoint')cmd='RectangleThreePoint'
  if(stage===1 && cmd==='EllipsoidCorner')cmd='EllipseCorner'
  const p = [...args, point]
  const segment = () => [[args.at(-1), point]]
  if (rectangles.has(cmd)) {
    const threePoint = cmd === 'RectangleThreePoint' || cmd === 'RectangleVertical'
    if (threePoint && stage === 1) return segment()
    try {
      return [footprint(cmd, p, axes)]
    } catch {
      return segment()
    }
  }
  if (ellipses.has(cmd)) {
    if (stage === 1 && cmd !== 'EllipseCorner') return segment()
    try {
      const mode = cmd === 'EllipseDeformable' ? 'Ellipse' : cmd
      const { origin, u, v, local } = ellipseFrame(mode, p, axes)
      const curve = Array.from({ length: 64 }, (_, i) => {
        const a = i * Math.PI / 32
        return coordinates(local, origin, u * Math.cos(a), v * Math.sin(a))
      })
      return [[...curve, curve[0]]]
    } catch {
      // Show the established axis while the minor radius is zero.
      return [[args[0], args[1] || point]]
    }
  }
  if (Object.hasOwn(squareModes, cmd) || cmd.startsWith('Polygon')) {
    if (cmd === 'PolygonStar' && stage === 1) return segment()
    return [polygon(squareModes[cmd] ?? cmd, p, axes, squareModes[cmd] ? 4 : sides)]
  }
  return null
}
export function createPrimitive(model, cmd, args, axes, sides = 6) {
  const [a, b, c, d] = args,
    r = model.r
  if (cmd.startsWith('Line')) {
    let start = a,
      end = b
    if (cmd.startsWith('LineVertical')) end = V.add(a, V.mul(axes.n, b))
    if (cmd.startsWith('LineFourPoint')) {
      start = c
      const x = unit(V.sub(b, a))
      end = V.add(c, V.mul(x, V.dot(V.sub(d, c), x)))
    }
    if (cmd.startsWith('LineBisector') || cmd.startsWith('LineAngled')) {
      let direction
      if (cmd.startsWith('LineBisector')) direction = unit(V.add(unit(V.sub(b, a)), unit(V.sub(c, a))))
      else {
        const vector = V.sub(b, a)
        if (Math.abs(V.dot(vector, axes.n)) > 1e-8 * Math.max(1, Math.hypot(...vector)))
          throw Error('La referència angular ha de ser paral·lela al pla actiu.')
        const baseline = unit(project(vector, axes.n)),
          angle = (c * Math.PI) / 180
        direction = V.add(
          V.mul(baseline, Math.cos(angle)),
          V.mul(V.cross(axes.n, baseline), Math.sin(angle)),
        )
      }
      const distance = Array.isArray(d) ? V.dot(V.sub(d, a), direction) : d
      if (Math.abs(distance) < 1e-10) throw Error('La línia ha de tenir una longitud diferent de zero.')
      end = V.add(a, V.mul(direction, distance))
    }
    if (cmd.includes('Both')) start = V.sub(V.mul(start, 2), end)
    return model.make('Line', [start, end], axes)
  }
  if (Object.hasOwn(squareModes, cmd))
    return model.make('Polyline', polygon(squareModes[cmd], args, axes, 4), axes)
  if (cmd.startsWith('Polygon')) return model.make('Polyline', polygon(cmd, args, axes, sides), axes)
  if (cmd === 'ArcStartEndPoint') return model.make('Arc', [a, c, b], axes)
  if (cmd === 'ArcStartDirectionEnd' || cmd === 'ArcStartEndDirection') {
    const end = cmd === 'ArcStartDirectionEnd' ? c : b,
      t = unit(V.sub(cmd === 'ArcStartDirectionEnd' ? b : c, a)),
      chord = V.sub(end, a)
    const y = unit(project(chord, t)),
      radius = V.dot(chord, chord) / (2 * V.dot(chord, y)),
      center = V.add(a, V.mul(y, radius))
    const x = V.mul(y, -1),
      endVec = V.sub(end, center),
      positiveAngle = (Math.atan2(V.dot(endVec, t), V.dot(endVec, x)) + 2 * Math.PI) % (2 * Math.PI)
    return model.make(
      'Arc',
      [
        a,
        coordinates(
          { x, y: t },
          center,
          radius * Math.cos(positiveAngle / 2),
          radius * Math.sin(positiveAngle / 2),
        ),
        end,
      ],
      axes,
    )
  }
  if (cmd === 'ArcCenter') {
    const offset = project(V.sub(b, a), axes.n),
      rad = Math.hypot(...offset),
      loc = frame(offset, axes.n)
    const angle = Array.isArray(c)
      ? (Math.atan2(V.dot(V.sub(c, a), loc.y), V.dot(V.sub(c, a), loc.x)) + 2 * Math.PI) % (2 * Math.PI)
      : (c * Math.PI) / 180
    if (!Number.isFinite(angle) || Math.abs(angle) < 1e-10 || Math.abs(angle) > 2 * Math.PI + 1e-10)
      throw Error('Indica un angle no nul entre −360° i 360°.')
    if (Math.abs(Math.abs(angle) - 2 * Math.PI) < 1e-10) return model.make('Circle', [a, rad], loc)
    const at = (t) => coordinates(loc, a, rad * Math.cos(t), rad * Math.sin(t))
    return model.make('Arc', [at(0), at(angle / 2), at(angle)], loc)
  }
  if (cmd === 'CircleDiameter') {
    const x = unit(V.sub(b, a)),
      normal = project(axes.n, x)
    const local = frame(x, Math.hypot(...normal) > 1e-12 ? normal : project(axes.y, x))
    return model.make('Circle', [mid(a, b), V.dist(a, b) / 2], local)
  }
  if (cmd === 'SphereDiameter') return model.make('Sphere', [mid(a, b), V.dist(a, b) / 2], axes)
  if (cmd.startsWith('CircleVertical')) {
    const origin = cmd.endsWith('Diameter') ? mid(a, b) : a,
      horizontal = project(V.sub(b, origin), axes.n)
    const x = Math.hypot(...horizontal) > 1e-12 ? unit(horizontal) : axes.x
    return model.make('Circle', [origin, V.dist(origin, b)], {
      x,
      y: axes.n,
      n: unit(V.cross(x, axes.n)),
    })
  }
  return owned((t) => {
    const attr = t(model.attr(primitiveCommands[cmd]?.[0] || 'Caixa')),
      o = model.objects
    const add = (g, method) => {
      if (!g?.isValid) throw Error('La construcció geomètrica és degenerada.')
      return model.checkId(o[method](g, attr))
    }
    if (cmd === 'Dot') return model.checkId(o.addTextDot(a, b, attr))
    if (cmd === 'CircleThreePoint' || cmd === 'SphereThreePoint' || cmd === 'SphereFourPoint') {
      const arc = t(r.Arc.createFromPoints(a, b, c))
      if (!arc?.isValid) throw Error('Calen tres punts no alineats.')
      let origin = arc.center,
        radius = arc.radius
      if (cmd === 'CircleThreePoint') {
        const circle = t(new r.Circle(origin, radius))
        circle.plane = arc.plane
        return model.checkId(o.addCircle(circle, attr))
      }
      if (cmd === 'SphereFourPoint') {
        const n = unit(V.cross(V.sub(b, a), V.sub(c, a))),
          q = V.sub(d, origin),
          h = V.dot(q, n)
        positive(Math.abs(h))
        origin = V.add(origin, V.mul(n, (V.dot(q, q) - radius * radius) / (2 * h)))
        radius = V.dist(origin, a)
      }
      return model.make('Sphere', [origin, radius], axes)
    }
    if (cmd.startsWith('Ellipse') || cmd.startsWith('Ellipsoid'))
      return add(
        ellipseGeometry(r, t, cmd, args, axes),
        cmd.startsWith('Ellipsoid') ? 'addBrep' : 'addCurve',
      )
    if (cmd === 'FourPointSurface' || cmd === 'MeshFace') {
      const pts = d ? [a, b, c, d] : [a, b, c]
      unit(V.cross(V.sub(b, a), V.sub(c, a)))
      if (cmd === 'MeshFace') {
        const m = t(new r.Mesh()),
          vs = t(m.vertices()),
          fs = t(m.faces())
        for (const pt of pts) vs.add(...pt)
        if (d) fs.addQuadFace(0, 1, 2, 3)
        else fs.addTriFace(0, 1, 2)
        t(m.normals()).computeNormals()
        return add(m, 'addMesh')
      }
      const surface = t(r.NurbsSurface.create(3, false, 2, 2, 2, 2)),
        controls = t(surface.points())
      t(surface.knotsU()).createUniformKnots(1)
      t(surface.knotsV()).createUniformKnots(1)
      controls.set(0, 0, [...a, 1])
      controls.set(1, 0, [...b, 1])
      controls.set(1, 1, [...c, 1])
      controls.set(0, 1, [...(d || c), 1])
      return add(surface, 'addSurface')
    }
    if (/^(Rectangle|Plane|Box)/.test(cmd)) {
      const pts = footprint(cmd, args, axes)
      if (cmd.startsWith('Rectangle')) return model.make('Polyline', pts, axes)
      const boundary = t(new r.PolylineCurve(pts)),
        x = unit(V.sub(pts[1], pts[0])),
        y = unit(V.sub(pts[3], pts[0])),
        plane = nativePlane({ x, y, n: unit(V.cross(x, y)) }, pts[0])
      if (cmd.startsWith('Plane')) return add(t(r.Brep.createTrimmedPlane(plane, boundary)), 'addBrep')
      return add(
        t(r.Extrusion.createWithPlane(boundary, nativePlane(axes, pts[0]), args.at(-1), true)),
        'addExtrusion',
      )
    }
    positive(b)
    const circle = t(new r.Circle(a, b))
    circle.plane = nativePlane(axes, a)
    if (cmd === 'Tube') {
      positive(c)
      positive(Math.abs(d))
      if (Math.abs(b - c) < 1e-9) throw Error('Els radis del tub han de ser diferents.')
      return add(
        t(r.Extrusion.createPipeExtrusion(t(new r.Cylinder(circle, d)), c, true, true)),
        'addExtrusion',
      )
    }
    let profile,
      height = 1
    if (cmd === 'Torus') {
      positive(c)
      if (c > b) throw Error('El radi del tub supera el radi principal.')
      const at = V.add(a, V.mul(axes.x, b)),
        tube = t(new r.Circle(at, c))
      tube.plane = nativePlane({ x: axes.x, y: axes.n, n: V.mul(axes.y, -1) }, at)
      profile = t(r.NurbsCurve.createFromCircle(tube))
    } else {
      height = c
      positive(Math.abs(c))
      const top = cmd === 'TruncatedCone' ? d : 0
      if (top < 0) throw Error('El radi superior ha de ser positiu o zero.')
      profile = t(
        new r.LineCurve(
          V.add(a, V.mul(axes.x, b)),
          V.add(V.add(a, V.mul(axes.n, c)), V.mul(axes.x, top)),
        ),
      )
    }
    const axis = t(new r.Line(a, V.add(a, V.mul(axes.n, height)))),
      rev = t(r.RevSurface.create(profile, axis, 0, 2 * Math.PI))
    return add(t(r.Brep.createFromRevSurface(rev, cmd !== 'Torus', cmd !== 'Torus')), 'addBrep')
  })
}
