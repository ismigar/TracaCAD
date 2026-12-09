import { ShapeUtils, Vector2 } from 'three'
import { geometryFor } from './display.js'
import { V } from './math.js'
import { owned } from './model.js'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

function numbers(tokens, count) {
  const values = tokens.map(Number)
  if (
    values.length !== count ||
    !values.every(Number.isFinite) ||
    tokens.some((value) => typeof value === 'string' && !decimal.test(value))
  )
    throw Error('El fitxer conté coordenades invàlides.')
  return values
}

function newPart(name, groups = []) {
  return { name, groups, vertices: [], triangles: [], paths: [], points: [] }
}

function normal(a, b, c) {
  return V.cross(V.sub(b, a), V.sub(c, a))
}

// Project onto the least distorted coordinate plane before triangulating a concave face.
function triangulate(vertices, indices) {
  if (indices.length === 3) return [indices]
  let axis = [0, 0, 0]
  const origin = vertices[indices[0]]
  for (let i = 1; i < indices.length - 1; i++)
    axis = V.add(axis, normal(origin, vertices[indices[i]], vertices[indices[i + 1]]))
  const drop = axis.map(Math.abs).indexOf(Math.max(...axis.map(Math.abs)))
  const outline = indices.map((id) => {
    const p = vertices[id]
    return new Vector2(p[(drop + 1) % 3], p[(drop + 2) % 3])
  })
  const faces = ShapeUtils.triangulateShape(outline, [])
  if (faces.length !== indices.length - 2)
    throw Error('La cara OBJ és degenerada o s’interseca amb si mateixa.')
  return faces.map(([i, j, k]) => {
    const [a, b, c] = [indices[i], indices[j], indices[k]]
    return V.dot(normal(vertices[a], vertices[b], vertices[c]), axis) < 0 ? [a, c, b] : [a, b, c]
  })
}

function objIndex(text, count) {
  if (!/^[+-]?\d+$/.test(text)) throw Error('Índex OBJ invàlid.')
  const n = Number(text)
  const index = n < 0 ? count + n : n - 1
  if (!Number.isSafeInteger(index) || index < 0 || index >= count)
    throw Error('Un índex OBJ apunta fora de la llista de coordenades.')
  return index
}

function parseOBJ(bytes, name) {
  const vertices = [],
    parts = [],
    declarations = []
  let object = name,
    groups = [],
    textures = 0,
    normals = 0
  let current, localIndices
  const part = () => {
    if (!current) {
      current = newPart(object, groups)
      localIndices = new Map()
      parts.push(current)
    }
    return current
  }
  const vertexRef = (token) => {
    const [v, t, n, extra] = token.split('/')
    if (extra !== undefined) throw Error('Referència de vèrtex OBJ invàlida.')
    if (t) objIndex(t, textures)
    if (n) objIndex(n, normals)
    return objIndex(v, vertices.length)
  }
  const lines = decoder
    .decode(bytes)
    .replace(/\\\r?\n/g, ' ')
    .split(/\r\n?|\n/)
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row].split('#', 1)[0].trim()
    if (!line) continue
    const [op, ...args] = line.split(/\s+/)
    try {
      if (op === 'v') {
        if (![3, 4, 6, 7].includes(args.length)) throw Error('Cal un vèrtex XYZ.')
        const xyz = numbers(args, args.length)
        if (xyz.length === 4 && xyz[3] !== 1) throw Error('Aquest importador no admet pesos homogenis.')
        const previous = declarations.at(-1)
        if (!previous || previous.object !== object || previous.groups !== groups)
          declarations.push({ object, groups, start: vertices.length })
        vertices.push(xyz.slice(0, 3))
      } else if (op === 'o' || op === 'g') {
        if (op === 'o') object = args.join(' ') || name
        else groups = [...new Set(args)]
        current = null
      } else if (op === 'vt' || op === 'vn') {
        if (op === 'vt' && (args.length < 1 || args.length > 3))
          throw Error('Coordenada de textura invàlida.')
        numbers(args, op === 'vn' ? 3 : args.length)
        if (op === 'vt') textures++
        else normals++
      } else if (op === 'f' || op === 'l' || op === 'p') {
        const min = op === 'f' ? 3 : op === 'l' ? 2 : 1
        if (args.length < min) throw Error('Falten vèrtexs a la primitiva OBJ.')
        const ids = args.map(vertexRef),
          p = part()
        if (op === 'p') {
          for (const id of ids) p.points.push(vertices[id])
        } else if (op === 'l') p.paths.push(ids.map((id) => vertices[id]))
        else {
          const face = ids.map((id) => {
            if (!localIndices.has(id)) {
              localIndices.set(id, p.vertices.length)
              p.vertices.push(vertices[id])
            }
            return localIndices.get(id)
          })
          if (face.length > 3 && face[0] === face.at(-1)) face.pop()
          for (const tri of triangulate(p.vertices, face)) p.triangles.push(tri)
        }
      } else if (!['s', 'mtllib', 'usemtl'].includes(op)) {
        throw Error('Directiva OBJ no admesa: ' + op + '.')
      }
    } catch (err) {
      throw Error('OBJ, línia ' + (row + 1) + '. ' + err.message)
    }
  }
  if (!parts.length)
    for (let i = 0; i < declarations.length; i++) {
      const range = declarations[i],
        points = newPart(range.object, range.groups)
      points.points = vertices.slice(range.start, declarations[i + 1]?.start)
      parts.push(points)
    }
  return parts
}

function parseSTL(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = bytes.length >= 84 ? view.getUint32(80, true) : 0
  const parts = []
  let part, known
  const start = (label) => {
    part = newPart(label || name)
    parts.push(part)
    known = new Map()
  }
  const addTriangle = (points) => {
    part.triangles.push(
      points.map((point) => {
        const key = point.join(',')
        if (!known.has(key)) {
          known.set(key, part.vertices.length)
          part.vertices.push(point)
        }
        return known.get(key)
      }),
    )
  }
  // Checking the record length first handles binary headers that also begin with "solid".
  if (bytes.length >= 84 && bytes.length === 84 + count * 50) {
    start(name)
    for (let i = 0, offset = 84; i < count; i++, offset += 50) {
      const points = []
      for (let j = 0; j < 3; j++) {
        const start = offset + 12 + j * 12
        points.push(
          numbers(
            [0, 4, 8].map((k) => view.getFloat32(start + k, true)),
            3,
          ),
        )
      }
      addTriangle(points)
    }
    return parts
  }
  const header = new TextDecoder().decode(bytes.subarray(0, 100)).trimStart()
  if (!/^solid(?:\s|$)/i.test(header)) throw Error('La mida o la capçalera STL és invàlida.')
  const lines = decoder
    .decode(bytes)
    .split(/\r\n?|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  let at = 0
  const consume = (pattern) => {
    const line = lines[at++]
    if (line === undefined || !pattern.test(line))
      throw Error('L’estructura del fitxer STL ASCII és invàlida.')
    return line
  }
  while (at < lines.length) {
    start(
      consume(/^solid(?:\s|$)/i)
        .slice(5)
        .trim(),
    )
    while (at < lines.length && !/^endsolid(?:\s|$)/i.test(lines[at])) {
      const facet = consume(/^facet\s+normal\s+/i)
      numbers(facet.split(/\s+/).slice(2), 3)
      consume(/^outer\s+loop$/i)
      const points = []
      for (let i = 0; i < 3; i++)
        points.push(
          numbers(
            consume(/^vertex\s+/i)
              .split(/\s+/)
              .slice(1),
            3,
          ),
        )
      consume(/^endloop$/i)
      consume(/^endfacet$/i)
      addTriangle(points)
    }
    consume(/^endsolid(?:\s|$)/i)
  }
  return parts
}

export function meshObject(model, part, attr) {
  return owned((t) => {
    const mesh = t(new model.r.Mesh()),
      vertices = t(mesh.vertices()),
      faces = t(mesh.faces())
    for (const p of part.vertices) {
      if (!p.every((n) => Number.isFinite(Math.fround(n))))
        throw Error('Coordenada fora del rang de la malla.')
      vertices.add(...p)
    }
    for (const tri of part.triangles) {
      if (!Math.hypot(...normal(...tri.map((i) => part.vertices[i]))))
        throw Error('La malla conté una cara degenerada.')
      faces.addTriFace(...tri)
    }
    t(mesh.normals()).computeNormals()
    if (!mesh.isValid) throw Error('El fitxer conté una malla invàlida.')
    return model.checkId(model.objects.addMesh(mesh, attr))
  })
}

export function importMeshFile(model, input, fileName) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const name = fileName
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.[^.]+$/, '')
  const ext = fileName.toLowerCase().split('.').at(-1)
  if (ext !== 'stl' && ext !== 'obj') throw Error('Tria un fitxer OBJ o STL.')
  const parts = ext === 'stl' ? parseSTL(bytes, name) : parseOBJ(bytes, name)
  const ids = [],
    table = model.doc.groups()
  try {
    for (const part of parts)
      owned((t) => {
        if (!part.triangles.length && !part.paths.length && !part.points.length) return
        const attr = t(model.attr(part.name))
        for (const label of part.groups) {
          let group = t(table.findName(label))
          if (!group) {
            const next = t(new model.r.Group())
            next.name = label
            table.add(next)
            group = t(table.findName(label))
          }
          if (!group) throw Error('No s’ha pogut crear el grup OBJ ' + label + '.')
          attr.addToGroup(group.index)
        }
        if (part.triangles.length) ids.push(meshObject(model, part, attr))
        for (const path of part.paths) ids.push(model.checkId(model.objects.addPolyline(path, attr)))
        if (part.points.length === 1)
          ids.push(model.checkId(model.objects.addPoint(part.points[0], attr)))
        else if (part.points.length) {
          const cloud = t(new model.r.PointCloud())
          cloud.addRangePoints(part.points)
          ids.push(model.checkId(model.objects.addPointCloud(cloud, attr)))
        }
      })
  } finally {
    model.doc.delete.call(table)
  }
  if (!ids.length) throw Error('El fitxer no conté cap geometria importable.')
  return ids
}

function exportParts(model, ids, obj) {
  if (!ids.length) throw Error('Selecciona almenys un objecte per exportar.')
  const table = model.doc.groups()
  try {
    return Array.from(new Set(ids), (id) => {
      const part = model.withObject(id, (g, a, t) => {
        const kind = model.types.get(g.objectType.value)
        if (kind === 'InstanceReference')
          throw Error('L’exportació de blocs a OBJ/STL no està disponible.')
        const groups = obj
          ? a
              .getGroupList()
              .map((i) => t(table.findIndex(i))?.name)
              .filter(Boolean)
          : []
        const part = newPart(a.name || kind, groups)
        part.kind = kind
        return part
      })
      const data = geometryFor(model, id)
      if (data.partial || data.labels?.length)
        throw Error('L’objecte «' + part.name + '» conté geometria sense tesel·lar.')
      if (['Point', 'PointSet', 'Curve'].includes(part.kind)) {
        if (!obj) throw Error('STL admet cares triangulars. La selecció conté punts o corbes.')
        part.paths = data.paths
        part.points = data.points
        if (!part.paths.length && !part.points.length) throw Error('L’objecte és buit.')
        return part
      }
      if (!data.meshes.length) throw Error('L’objecte «' + part.name + '» no té cap malla exportable.')
      for (const { position, index } of data.meshes) {
        const offset = part.vertices.length
        for (let i = 0; i < position.length; i += 3)
          part.vertices.push(numbers([position[i], position[i + 1], position[i + 2]], 3))
        let count = 0
        for (let i = 0; i < index.length; i += 3) {
          const tri = [index[i], index[i + 1], index[i + 2]]
          if (!tri.every((n) => Number.isInteger(n) && n >= 0 && n < position.length / 3))
            throw Error('La tesel·lació conté un índex invàlid.')
          const absolute = tri.map((n) => n + offset)
          // A surface pole can create a zero-area triangle. Its adjacent triangle covers the face.
          if (!Math.hypot(...normal(...absolute.map((j) => part.vertices[j])))) continue
          part.triangles.push(absolute)
          count++
        }
        if (!count) throw Error('Una cara de l’objecte no té triangles vàlids.')
      }
      return part
    })
  } finally {
    model.doc.delete.call(table)
  }
}

const cleanName = (s) => s.replace(/[\r\n#]/g, ' ').trim() || 'Objecte'

function writeOBJ(parts) {
  const lines = ['# Traça CAD · OBJ'],
    vertex = (p) => {
      lines.push('v ' + numbers(p, 3).join(' '))
      return ++count
    }
  let count = 0
  for (const part of parts) {
    lines.push(
      'o ' + cleanName(part.name),
      'g ' + part.groups.map((g) => cleanName(g).replace(/\s+/g, '_')).join(' '),
    )
    const offset = count + 1
    for (const p of part.vertices) vertex(p)
    for (const tri of part.triangles) lines.push('f ' + tri.map((i) => i + offset).join(' '))
    for (const path of part.paths) lines.push('l ' + path.map(vertex).join(' '))
    for (const p of part.points) lines.push('p ' + vertex(p))
  }
  return encoder.encode(lines.join('\n') + '\n')
}

function writeSTL(parts, binary) {
  const count = parts.reduce((n, p) => n + p.triangles.length, 0)
  const bytes = binary ? new Uint8Array(84 + count * 50) : null
  const view = binary ? new DataView(bytes.buffer) : null
  const lines = []
  let offset = 84
  if (binary) {
    bytes.set(encoder.encode('Traca CAD'))
    view.setUint32(80, count, true)
  }
  for (const part of parts) {
    if (!binary) lines.push('solid ' + cleanName(part.name))
    for (const tri of part.triangles) {
      const p = tri.map((i) => part.vertices[i].map(binary ? Math.fround : Number))
      const n = V.unit(normal(...p))
      if (!n.every(Number.isFinite) || !Math.hypot(...n))
        throw Error('Un triangle no es pot representar amb la precisió del format STL.')
      if (binary) {
        for (const vec of [n, ...p])
          for (const value of vec) {
            view.setFloat32(offset, value, true)
            offset += 4
          }
        offset += 2
      } else {
        lines.push('  facet normal ' + n.join(' '), '    outer loop')
        for (const v of p) lines.push('      vertex ' + v.join(' '))
        lines.push('    endloop', '  endfacet')
      }
    }
    if (!binary) lines.push('endsolid ' + cleanName(part.name))
  }
  return binary ? bytes : encoder.encode(lines.join('\n') + '\n')
}

export function exportMeshFile(model, ids, format) {
  const type = format.toLowerCase()
  if (!['obj', 'stl', 'stl-binary', 'stl-ascii'].includes(type))
    throw Error('Format d’exportació desconegut.')
  const obj = type === 'obj',
    parts = exportParts(model, ids, obj)
  return obj ? writeOBJ(parts) : writeSTL(parts, type !== 'stl-ascii')
}
