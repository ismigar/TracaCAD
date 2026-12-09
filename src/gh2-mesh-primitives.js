import { torusGrid, noisyTorus } from './gh2-parametric-torus.js'
import { V } from './math.js'
import { meshShape } from './gh2-mesh-data.js'
import { scalarAt } from './gh2-fields.js'

const tau = 2 * Math.PI
const xy = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }
const pointOn = (p, x, y, z = 0) => V.add(p.origin, V.add(V.mul(p.x, x), V.add(V.mul(p.y, y), V.mul(p.n, z))))
const lerp = (a, b, t) => a + (b - a) * t
const subdivisions = (n, min = 1) => {
  if (!Number.isFinite(n)) throw Error('Nombre de divisions invàlid.')
  return Math.max(min, Math.round(n))
}
function size(count) {
  if (count > 250000) throw Error('La malla supera 250.000 facetes.')
}
function grid(nx, ny, at) {
  size(nx * ny)
  const vertices = [],
    faces = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) vertices.push(at(i / nx, j / ny))
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i
      faces.push([k, k + 1, k + nx + 2, k + nx + 1])
    }
  return { vertices, faces }
}
function append(target, part) {
  const start = target.vertices.length
  for (const v of part.vertices) target.vertices.push(v)
  for (const f of part.faces) target.faces.push(f.map((i) => i + start))
}
function subdivideTriangle(a, b, c, n) {
  size(n * n)
  const vertices = [],
    faces = [],
    offset = (j) => j * (n + 1) - (j * (j - 1)) / 2
  const u = V.mul(V.sub(b, a), 1 / n),
    v = V.mul(V.sub(c, a), 1 / n)
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n - j; i++) vertices.push(V.add(a, V.add(V.mul(u, i), V.mul(v, j))))
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n - j; i++) {
      const k = offset(j) + i,
        next = offset(j + 1) + i
      faces.push([k, k + 1, next])
      if (i < n - j - 1) faces.push([k + 1, next + 1, next])
    }
  return { vertices, faces }
}
function rectangleMesh(rect, nx, ny) {
  if (rect?.gh2Type !== 'rectangle') throw Error('Cal un rectangle al seu pla.')
  return meshShape(
    grid(nx, ny, (u, v) =>
      pointOn(rect.plane, lerp(rect.x.min, rect.x.max, u), lerp(rect.y.min, rect.y.max, v)),
    ),
  )
}
function balanced(rect, count) {
  const w = Math.abs(rect.x.max - rect.x.min),
    h = Math.abs(rect.y.max - rect.y.min)
  if (!(w * h > 0)) throw Error('El rectangle té àrea zero.')
  const scale = Math.sqrt(count / (w * h)),
    x = Math.max(1, Math.floor(w * scale)),
    y = Math.max(1, Math.floor(h * scale))
  let nx = x,
    ny = y
  for (let i = Math.max(1, x - 1); i <= x + 1; i++)
    for (let j = Math.max(1, y - 1); j <= y + 1; j++)
      if (Math.abs(count - i * j) < Math.abs(count - nx * ny)) {
        nx = i
        ny = j
      }
  return [rectangleMesh(rect, nx, ny), nx * ny]
}
export function boxPoint(box, x, y, z) {
  const [u, v, w] = box.args
  return pointOn(box.plane, lerp(...u, x), lerp(...v, y), lerp(...w, z))
}
const sides = [
  [0, 1, (u, v) => [u, 1 - v, 0]],
  [0, 1, (u, v) => [u, v, 1]],
  [0, 2, (u, v) => [u, 0, v]],
  [0, 2, (u, v) => [1 - u, 1, v]],
  [1, 2, (u, v) => [0, 1 - u, v]],
  [1, 2, (u, v) => [1, u, v]],
]
function boxMesh(box, dims) {
  if (box?.op !== 'DomainBox') throw Error('Cal una caixa amb tres intervals.')
  size(2 * (dims[0] * dims[1] + dims[0] * dims[2] + dims[1] * dims[2]))
  const result = { vertices: [], faces: [] }
  for (const [x, y, face] of sides)
    append(
      result,
      grid(dims[x], dims[y], (u, v) => boxPoint(box, ...face(u, v))),
    )
  return meshShape(result)
}
function toSphere(shape, data, weld = false) {
  if (shape?.op !== 'Sphere' || !(shape.args[1] > 0)) throw Error('Cal una esfera de radi positiu.')
  const basis = { ...(shape.plane || xy), origin: shape.args[0] },
    r = shape.args[1]
  if (weld) {
    const unique = [],
      seen = new Map(),
      map = data.vertices.map((p) => {
        const k = p.map((x) => Math.round(x * 1e9)).join(',')
        if (!seen.has(k)) {
          seen.set(k, unique.length)
          unique.push(p)
        }
        return seen.get(k)
      })
    data.faces = data.faces.map((f) => f.map((i) => map[i]))
    data.vertices = unique
  }
  const local = data.vertices.map(V.unit)
  return meshShape({
    ...data,
    vertices: local.map((p) => pointOn(basis, ...V.mul(p, r))),
    normals: local.map(([x, y, z]) => V.add(V.mul(basis.x, x), V.add(V.mul(basis.y, y), V.mul(basis.n, z)))),
  })
}
function sphereMesh(shape, nu, nv) {
  size(nu * nv)
  const vertices = [[0, 0, -1]],
    faces = []
  for (let j = 1; j < nv; j++) {
    const lat = (Math.PI * j) / nv - Math.PI / 2
    for (let i = 0; i < nu; i++) {
      const lon = (tau * i) / nu
      vertices.push([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)])
    }
  }
  const top = vertices.length
  vertices.push([0, 0, 1])
  for (let i = 0; i < nu; i++) {
    const k = 1 + i,
      l = 1 + ((i + 1) % nu)
    faces.push([0, l, k])
    for (let j = 0; j < nv - 2; j++) faces.push([k + j * nu, l + j * nu, l + (j + 1) * nu, k + (j + 1) * nu])
    faces.push([k + (nv - 2) * nu, l + (nv - 2) * nu, top])
  }
  return toSphere(shape, { vertices, faces })
}
function icoSphere(shape, n) {
  size(20 * n * n)
  const vertices = [[0, 0, -1]],
    faces = [],
    mesh = { vertices: [], faces: [] }
  for (let ring = 0; ring < 2; ring++)
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI / 2 + ((i + ring / 2) * tau) / 5
      vertices.push([
        (2 * Math.cos(angle)) / Math.sqrt(5),
        (2 * Math.sin(angle)) / Math.sqrt(5),
        (2 * ring - 1) / Math.sqrt(5),
      ])
    }
  vertices.push([0, 0, 1])
  for (let i = 0; i < 5; i++) {
    const next = (i + 1) % 5
    faces.push(
      [0, 1 + next, 1 + i],
      [1 + i, 1 + next, 6 + i],
      [1 + next, 6 + next, 6 + i],
      [6 + i, 6 + next, 11],
    )
  }
  for (const f of faces) append(mesh, subdivideTriangle(...f.map((i) => vertices[i]), n))
  return toSphere(shape, mesh, true)
}
// The six patches follow circular sections through three points on the unit sphere.
function debugSphereWithoutNormals(sphere) {
  if(sphere?.op!=='Sphere' || !(sphere.args[1]>0))throw Error('Cal una esfera de radi positiu.')
  const phi=(1+Math.sqrt(5))/2, vertices=[
    [-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],[0,-1,phi],[0,1,phi],
    [0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1],
  ].map(p=>V.unit(p))
  let faces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]]
  for(let level=0;level<3;level++){
    const edges=new Map()
    function midpoint(a,b){
      const key=Math.min(a,b)+','+Math.max(a,b)
      if(!edges.has(key)){edges.set(key,vertices.length);vertices.push(V.unit(V.add(vertices[a],vertices[b])))}
      return edges.get(key)
    }
    faces=faces.flatMap(([a,b,c])=>{
      const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a)
      return [[a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]]
    })
  }
  const [center,radius]=sphere.args
  return [meshShape({vertices:vertices.map(p=>V.add(center,V.mul(p,radius))),faces,withoutNormals:true})]
}

function section(a, m, b, t) {
  const n = V.unit(V.cross(V.sub(m, a), V.sub(b, a))),
    origin = V.mul(n, V.dot(n, a))
  const radius = V.dist(a, origin),
    x = V.unit(V.sub(a, origin)),
    y = V.cross(n, x),
    end = V.sub(b, origin)
  const angle = Math.atan2(V.dot(y, end), V.dot(x, end))
  const k = (angle > 0 ? angle : angle + tau) * t
  return V.add(origin, V.mul(V.add(V.mul(x, Math.cos(k)), V.mul(y, Math.sin(k))), radius))
}
function quadSphere(shape, n) {
  size(6 * n * n)
  const mesh = { vertices: [], faces: [] },
    a = 1 / Math.sqrt(3),
    b = Math.SQRT1_2
  const top = grid(n, n, (u, v) =>
    section(
      section([-a, -a, a], [-b, 0, b], [-a, a, a], v),
      section([0, -b, b], [0, 0, 1], [0, b, b], v),
      section([a, -a, a], [b, 0, b], [a, a, a], v),
      u,
    ),
  )
  for (const rotate of [
    ([x, y, z]) => [x, y, z],
    ([x, y, z]) => [x, -z, y],
    ([x, y, z]) => [z, x, y],
    ([x, y, z]) => [-x, z, y],
    ([x, y, z]) => [-z, -x, y],
    ([x, y, z]) => [x, -y, -z],
  ]) {
    append(mesh, { vertices: top.vertices.map(rotate), faces: top.faces })
  }
  return toSphere(shape, mesh, true)
}
function tubeMesh([tube, nu, nz, nc]) {
  if (tube?.kind !== 'gh2Tube' && tube?.gh2Type !== 'tube') throw Error('Cal un tub amb pla, radis i gruix.')
  const { plane, height, radius1, radius2 } = tube,
    wall = tube.wall === 'solid' ? Infinity : tube.wall
  if (
    !plane ||
    ![height, radius1, radius2].every(Number.isFinite) ||
    radius1 < 0 ||
    radius2 < 0 ||
    !(radius1 + radius2 > 0) ||
    height === 0 ||
    !(wall >= 0)
  )
    throw Error('Dimensions del tub invàlides.')
  nu = subdivisions(nu, 3)
  nz = subdivisions(nz)
  nc = subdivisions(nc)
  size(2 * nu * (nz + nc))
  const result = { vertices: [], faces: [] }
  function strip(z0, r0, z1, r1, steps, reverse = false) {
    if (r0 === 0 && r1 === 0) return
    let last = []
    for (let j = 0; j <= steps; j++) {
      const r = lerp(r0, r1, j / steps),
        z = lerp(z0, z1, j / steps),
        ring = []
      for (let i = 0; i < (r === 0 ? 1 : nu); i++) {
        ring.push(result.vertices.length)
        result.vertices.push(pointOn(plane, r * Math.cos((tau * i) / nu), r * Math.sin((tau * i) / nu), z))
      }
      if (j)
        for (let i = 0; i < nu; i++) {
          const f = [
            last[i % last.length],
            last[(i + 1) % last.length],
            ring[(i + 1) % ring.length],
            ring[i % ring.length],
          ]
          const face = [...new Set(f)]
          result.faces.push(reverse !== height < 0 ? face.reverse() : face)
        }
      last = ring
    }
  }
  strip(0, radius1, height, radius2, nz)
  if (wall > 0) {
    const lo = Math.max(0, radius1 - wall),
      hi = Math.max(0, radius2 - wall)
    strip(0, lo, 0, radius1, nc)
    strip(height, radius2, height, hi, nc)
    if (lo || hi) {
      const apex = radius1 === radius2 ? 0 : (height * (wall - radius1)) / (radius2 - radius1)
      const start = lo === 0 ? apex : 0,
        end = hi === 0 ? apex : height
      strip(start, lo, end, hi, Math.max(1, Math.round(nz * Math.abs((end - start) / height))), true)
    }
  }
  return [meshShape(result)]
}
export const primitiveMeshOperators = {
  gh2MeshTube: tubeMesh,
  gh2MeshRectangle: ([r, x, y]) => [rectangleMesh(r, subdivisions(x), subdivisions(y))],
  gh2MeshRectangleBalanced: ([r, c]) => balanced(r, subdivisions(c)),
  gh2MeshTriangle: ([t, n]) => {
    if (t?.gh2Type !== 'triangle') throw Error('Cal un triangle.')
    return [meshShape(subdivideTriangle(...t.points, subdivisions(n)))]
  },
  gh2MeshBox: ([b, ...d]) => [
    boxMesh(
      b,
      d.map((x) => subdivisions(x)),
    ),
  ],
  gh2BoxFromCentre: ([p, ...d]) => {
    if (p?.kind !== 'plane') throw Error('Cal un pla de centre.')
    const dims = d.map((f) => Math.abs(scalarAt(f, p.origin)) / 2)
    return [{ kind: 'shape', op: 'DomainBox', args: dims.map((r) => [-r, r]), plane: p }]
  },
  gh2MeshSphere: ([s, x, y]) => [sphereMesh(s, subdivisions(x, 3), subdivisions(y, 2))],
  gh2MeshQuadSphere: ([s, n]) => [quadSphere(s, subdivisions(n))],
  gh2MeshIcoSphere: ([s, n]) => [icoSphere(s, subdivisions(n))],
  gh2DebugMeshWithoutNormals: ([s]) => debugSphereWithoutNormals(s),
  gh2MeshTorus: (args) => [meshShape(torusGrid(...args))],
  gh2TorusFromAxis: ([axis, r, wavelength, amplitude], params = {}) => {
    if (axis?.op !== 'Circle' || !(r > 0) || !(axis.args[1] > 0))
      throw Error('Cal un cercle i un radi de tub positius.')
    if (Math.abs(amplitude) >= 1e-8)
      return [noisyTorus(axis,r,wavelength,amplitude,params.kernel??params.model?.r)]
    return [
      {
        kind: 'shape',
        op: 'Torus',
        plane: axis.plane,
        args: [axis.args[0], axis.args[1], Math.min(r, axis.args[1])],
      },
    ]
  },
}
