import { V } from './math.js'
import { owned } from './model.js'
import { lengthOf } from './cad-tools.js'
const t = (label) => ({ type: 'text', label }),
  n = (label) => ({ type: 'number', measure: 'factor', label }),
  p = (label) => ({ type: 'point', label })
const selection = (label, ...args) => [label, 'Selecció', args]
const edit = (label, min = 0, ...args) => [label, 'Edició', args, min]
export const queryCommands = {
  SelName: selection('Selecciona per nom', t('Nom o patró de l’objecte')),
  SelID: selection('Selecciona per identificador', t('GUID de l’objecte')),
  SelLayer: selection('Selecciona per capa', t('Nom o patró de la capa')),
  SelLayerNumber: selection('Selecciona per índex de capa', n('Índex de capa (comença a 0)')),
  SelKey: selection('Selecciona per clau d’usuari', t('Clau')),
  SelValue: selection('Selecciona per valor d’usuari', t('Valor')),
  SelKeyValue: selection('Selecciona per clau i valor', t('Clau'), t('Valor')),
  SelGroup: selection('Selecciona un grup amb nom', t('Nom del grup')),
  SelColor: selection('Selecciona per color', t('Color #RRGGBB o R,G,B')),
  SelShortCrv: selection('Selecciona corbes curtes', n('Longitud màxima')),
}
export const documentCommands = {
  CrvStart: edit('Marca l’inici de les corbes', 1),
  CrvEnd: edit('Marca el final de les corbes', 1),
  LayerCurrent: edit('Activa una capa', 0, t('Nom de la capa')),
  LayerShowAll: edit('Mostra totes les capes'),
  ChangeLayer: edit('Canvia objectes de capa', 1, t('Nom de la capa de destinació')),
  CopyToLayer: edit('Copia objectes a una capa', 1, t('Nom de la capa de destinació')),
  RebuildMeshNormals: edit('Recalcula les normals de malla', 1),
  CullDegenerateMeshFaces: edit('Elimina cares degenerades de malla', 1),
  QuadrangulateMesh: edit('Converteix triangles adjacents en quadrilàters', 1),
  ...Object.fromEntries(
    [
      ['PointLight', 'Llum puntual', [p('Posició')]],
      ['DirectionalLight', 'Llum direccional', [p('Origen'), p('Destinació')]],
      [
        'Spotlight',
        'Focus de llum',
        [
          p('Centre del cercle il·luminat'),
          { type: 'number', measure: 'radius', label: 'Radi del con' },
          p('Posició del focus'),
        ],
      ],
      ['LinearLight', 'Llum lineal', [p('Primer extrem'), p('Segon extrem')]],
      [
        'RectangularLight',
        'Llum rectangular',
        [p('Primer vèrtex'), p('Segon vèrtex de la base'), p('Amplada del rectangle')],
      ],
    ].map(([id, label, args]) => [id, [label, 'Render', args]]),
  ),
}
const fold = (s) => String(s).normalize('NFC').toLowerCase()
function matcher(pattern) {
  // Keep wildcards data-only and bound the backtracking of repeated stars.
  const tokens = [],
    str = Array.from(fold(pattern))
  for (let i = 0; i < str.length; i++) {
    const c = str[i]
    if (c === '~' && i + 1 < str.length) tokens.push({ value: str[++i] })
    else if (c === '*' || c === '?') {
      if (c !== '*' || tokens.at(-1)?.op !== '*') tokens.push({ op: c })
    } else tokens.push({ value: c })
  }
  return (input) => {
    const chars = Array.from(fold(input))
    let j = 0,
      k = 0,
      lastStar = -1,
      retry = 0
    while (k < chars.length) {
      const t = tokens[j]
      if (t?.op === '?' || t?.value === chars[k]) {
        j++
        k++
      } else if (t?.op === '*') {
        lastStar = j++
        retry = k
      } else if (lastStar !== -1) {
        j = lastStar + 1
        k = ++retry
      } else return false
    }
    while (tokens[j]?.op === '*') j++
    return j === tokens.length
  }
}
function layerPaths(model) {
  const list = model.layerList(),
    byId = new Map(list.map((l) => [l.id, l]))
  return list.map((l) => {
    const names = [l.name],
      seen = new Set([l.id])
    let parent = byId.get(l.parent)
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id)
      names.unshift(parent.name)
      parent = byId.get(parent.parent)
    }
    return { ...l, path: names.join('::') }
  })
}
function requestedColor(raw) {
  const h = String(raw).trim().toLowerCase()
  if (/^#[\da-f]{6}$/.test(h)) return h
  if (/^\d{1,3},\d{1,3},\d{1,3}$/.test(h)) {
    const rgb = h.split(',').map(Number)
    if (rgb.every((c) => c >= 0 && c <= 255))
      return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('')
  }
  throw Error('Escriu un color #RRGGBB o R,G,B.')
}
export function queryObjects(m, cmd, args, current) {
  const [a, b] = args,
    entries = m.entries().filter((e) => e.visible && !e.locked),
    selected = new Set(current)
  const matches = matcher(a),
    matchesB = b == null ? null : matcher(b)
  const paths = cmd === 'SelLayer' ? new Map(layerPaths(m).map((l) => [l.index, l.path])) : null
  const color = cmd === 'SelColor' ? requestedColor(a) : null
  let group
  if (cmd === 'SelID' && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(a))
    throw Error('GUID no vàlid.')
  if (cmd === 'SelLayerNumber' && (!Number.isInteger(a) || a < 0))
    throw Error('L’índex de capa ha de ser un enter positiu o zero.')
  if (cmd === 'SelShortCrv' && !(a > 0)) throw Error('La longitud ha de ser positiva.')
  if (cmd === 'SelGroup') {
    const table = m.doc.groups()
    try {
      const g = table.findName(a)
      if (!g) throw Error('Grup desconegut.')
      try {
        group = g.index
      } finally {
        g.delete()
      }
    } finally {
      m.doc.delete.call(table)
    }
  }
  for (const e of entries) {
    const ok = m.withObject(e.id, (g, attr) => {
      if (cmd === 'SelName') return matches(attr.name || '')
      if (cmd === 'SelID') return fold(e.id) === fold(a)
      if (cmd === 'SelLayer') return matches(paths.get(e.layer))
      if (cmd === 'SelLayerNumber') return e.layer === a
      if (cmd === 'SelGroup') return attr.getGroupList().includes(group)
      if (cmd === 'SelColor') return e.color.toLowerCase() === color
      if (cmd === 'SelShortCrv') return g instanceof m.r.Curve && lengthOf(m, g, 1e-8).value < a
      return attr
        .getUserStrings()
        .some(([key, value]) =>
          cmd === 'SelKey'
            ? matches(key)
            : cmd === 'SelValue'
              ? matches(value)
              : matches(key) && matchesB(value),
        )
    })
    if (ok) selected.add(e.id)
  }
  return [...selected]
}
function nativeLight(m, cmd, [a, b, c]) {
  return owned((keep) => {
    const light = keep(new m.r.Light())
    light.lightStyle =
      m.r.LightStyle[
        {
          PointLight: 'WorldPoint',
          Spotlight: 'WorldSpot',
          DirectionalLight: 'WorldDirectional',
          LinearLight: 'WorldLinear',
          RectangularLight: 'WorldRectangular',
        }[cmd]
      ]
    light.location = cmd === 'Spotlight' ? c : a
    if (cmd === 'Spotlight') {
      const dir = V.sub(a, c),
        len = Math.hypot(...dir)
      if (!(len > 1e-9 && b > 0)) throw Error('El con del focus necessita radi i longitud.')
      light.direction = dir
      light.spotAngleRadians = Math.atan2(b, len)
    } else if (cmd !== 'PointLight') {
      const edge = V.sub(b, a),
        len = Math.hypot(...edge)
      if (!(len > 1e-9)) throw Error('Calen dos punts diferents per al llum.')
      if (cmd === 'DirectionalLight') light.direction = edge
      else {
        light.length = edge
        if (cmd === 'RectangularLight') {
          const x = V.mul(edge, 1 / len),
            delta = V.sub(c, a),
            width = V.sub(delta, V.mul(x, V.dot(x, delta)))
          if (Math.hypot(...width) < 1e-9)
            throw Error('El llum rectangular necessita una amplada positiva.')
          light.width = width
          light.direction = V.mul(V.unit(V.cross(edge, width)), -1)
        }
      }
    }
    light.intensity = 1
    light.diffuse = { r: 255, g: 255, b: 255, a: 255 }
    light.isEnabled = true
    light.name = documentCommands[cmd][0]
    if (!light.isValid) throw Error('Els punts no produeixen un llum vàlid.')
    return [m.checkId(m.objects.add(light, keep(m.attr(light.name))))]
  })
}
export function executeDocumentTool(m, cmd, ids, args) {
  if (cmd === 'CrvStart' || cmd === 'CrvEnd') {
    m.editable(ids)
    return ids.map((id) =>
      m.withObject(id, (g, a, t) => {
        if (!(g instanceof m.r.Curve)) throw Error('Selecciona corbes per marcar-ne els extrems.')
        const p = cmd === 'CrvStart' ? g.pointAtStart : g.pointAtEnd
        return m.checkId(m.objects.addPoint(p, t(m.attr(documentCommands[cmd][0]))))
      }),
    )
  }
  if (documentCommands[cmd][1] === 'Render') return nativeLight(m, cmd, args)
  if (cmd === 'LayerShowAll') {
    for (const l of m.layerList()) if (!l.visible) m.editLayer(l.index, { visible: true })
    return ids
  }
  if (['LayerCurrent', 'CopyToLayer', 'ChangeLayer'].includes(cmd)) {
    const layers = layerPaths(m),
      requested = fold(args[0]),
      matches = layers.filter((l) => fold(l.path) === requested || fold(l.name) === requested)
    if (matches.length !== 1) throw Error('Tria una capa existent amb un nom o camí únic.')
    const target = matches[0],
      effective = m.effectiveLayer(target.index)
    if (!effective.visible || effective.locked)
      throw Error('La capa de destinació està oculta o blocada.')
    if (cmd === 'LayerCurrent') {
      m.activeLayer = target.index
      return ids
    }
    m.editable(ids)
    if (cmd === 'ChangeLayer') {
      m.properties(ids, { layerIndex: target.index })
      return ids
    }
    return ids.map((id) =>
      m.withObject(id, (g, attr) => {
        const copy = m.checkId(m.objects.add(g, attr))
        m.withObject(copy, (_, a) => {
          a.layerIndex = target.index
        })
        return copy
      }),
    )
  }
  m.editable(ids)
  for (const id of ids)
    m.withObject(id, (g, attr, t) => {
      if (!(g instanceof m.r.Mesh)) throw Error('Selecciona una malla poligonal.')
      const f = t(g.faces())
      if (cmd === 'CullDegenerateMeshFaces') {
        f.cullDegenerateFaces()
        t(g.vertices()).cullUnused()
        g.compact()
      }
      if (cmd === 'QuadrangulateMesh') f.convertTrianglesToQuads((5 * Math.PI) / 180, 0.5)
      t(g.normals()).computeNormals()
      if (!g.isValid) throw Error('No s’ha pogut obtenir una malla vàlida.')
    })
  return ids
}
