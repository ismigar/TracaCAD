const byType = {
  SelPt: 'Point',
  SelPtCloud: 'PointSet',
  SelCrv: 'Curve',
  SelMesh: 'Mesh',
  SelExtrusion: 'Extrusion',
  SelSubD: 'SubD',
  SelBlockInstance: 'InstanceReference',
  SelDot: 'TextDot',
  SelHatch: 'Hatch',
  SelLight: 'Light',
  SelClippingPlane: 'ClipPlane',
}
const byClass = {
  SelDim: 'Dimension',
  SelDimAngular: 'DimAngular',
  SelDimLinear: 'DimLinear',
  SelDimOrdinate: 'DimOrdinate',
  SelDimRadial: 'DimRadial',
  SelDimCentermark: 'Centermark',
  SelText: 'Text',
  SelLeader: 'Leader',
}
const surfaceFilters = new Set([
  'SelSrf',
  'SelPolySrf',
  'SelOpenPolySrf',
  'SelClosedPolysrf',
  'SelOpenSrf',
  'SelClosedSrf',
  'SelTrimmedSrf',
  'SelUntrimmedSrf',
  'SelPlanarSrf',
])
export const selectionActions = [
  ...Object.keys(byType),
  ...Object.keys(byClass),
  ...surfaceFilters,
  'SelBadObjects',
  'SelClosedCrv',
  'SelOpenCrv',
  'SelPlanarCrv',
  'SelLine',
  'SelPolyline',
  'SelClosedMesh',
  'SelOpenMesh',
  'SelNonManifold',
  'Invert',
]

function surfaceMatch(r, g, cmd, own) {
  if (g instanceof r.Extrusion) g = own(g.toBrep(true))
  const brep = g instanceof r.Brep
  if (!brep && !(g instanceof r.Surface)) return false
  const faces = brep ? own(g.faces()) : null
  const single = !faces || faces.count === 1
  switch (cmd) {
    case 'SelSrf':
      return single
    case 'SelPolySrf':
      return !single
    case 'SelOpenPolySrf':
      return !single && !g.isSolid
    case 'SelClosedPolysrf':
      return !single && g.isSolid
    case 'SelClosedSrf':
      return single && g.isSolid
    case 'SelOpenSrf':
      return single && !g.isSolid
    case 'SelTrimmedSrf':
      return single && brep && !g.isSurface
    case 'SelUntrimmedSrf':
      return single && (!brep || g.isSurface)
    case 'SelPlanarSrf':
      return single && (brep ? own(faces.get(0)) : g).isPlanar()
  }
}
function geometryMatch(r, g, cmd, own) {
  if (byType[cmd]) return g.objectType.value === r.ObjectType[byType[cmd]].value
  if (byClass[cmd]) return g instanceof r[byClass[cmd]]
  if (surfaceFilters.has(cmd)) return surfaceMatch(r, g, cmd, own)
  if (cmd === 'SelBadObjects') return !g.isValid
  if (cmd === 'SelNonManifold') {
    if (g instanceof r.Brep) return !g.isManifold
    return g instanceof r.Mesh && !g.isManifold(true)[0]
  }
  if (cmd === 'SelClosedMesh' || cmd === 'SelOpenMesh')
    return g instanceof r.Mesh && g.isClosed === (cmd === 'SelClosedMesh')
  if (!(g instanceof r.Curve)) return false
  switch (cmd) {
    case 'SelClosedCrv':
      return g.isClosed
    case 'SelOpenCrv':
      return !g.isClosed
    case 'SelLine':
      return g.spanCount === 1 && g.isLinear()
    case 'SelPlanarCrv':
      return g.isPlanar()
    case 'SelPolyline':
      return g.isPolyline() && !(g instanceof r.LineCurve)
  }
}
export function selectByCommand(model, command, current) {
  const entries = model.entries().filter((e) => e.visible && !e.locked)
  const selected = new Set(current)
  if (command === 'Invert') return entries.filter((e) => !selected.has(e.id)).map((e) => e.id)
  for (const e of entries)
    if (model.withObject(e.id, (g, a, own) => geometryMatch(model.r, g, command, own)))
      selected.add(e.id)
  return [...selected]
}

const name = { type: 'text', label: 'Nom del grup d’ocultació' }
export const objectCommands = {
  Group: ['Agrupa objectes', 'Edició', [], 1],
  Ungroup: ['Desagrupa objectes', 'Edició', [], 1],
  RemoveFromGroup: ['Treu dels grups', 'Edició', [], 1],
  ChangeToCurrentLayer: ['Mou a la capa activa', 'Edició', [], 1],
  SetLayerToObject: ['Activa la capa de l’objecte', 'Edició', [], 1],
  TriangulateMesh: ['Triangula les cares de malla', 'Malles', [], 1],
  Hide: ['Oculta objectes', 'Edició', [], 1],
  HideNamed: ['Oculta un grup amb nom', 'Edició', [name], 1],
  Show: ['Mostra objectes ocults', 'Edició', []],
  ShowNamed: ['Mostra un grup ocult', 'Edició', [name]],
  HideSwap: ['Intercanvia objectes visibles i ocults', 'Edició', []],
  Lock: ['Bloca objectes', 'Edició', [], 1],
  Unlock: ['Desbloca objectes', 'Edició', []],
  LockSwap: ['Intercanvia objectes blocats i lliures', 'Edició', []],
  CopyInPlace: ['Copia al mateix lloc', 'Transformació', [], 1],
  Check: ['Comprova la geometria', 'Anàlisi', [], 1],
  Flip: ['Inverteix el sentit', 'Edició', [], 1],
}
const hiddenGroup = 'traca:hidden-group'
// Rhino stores nested memberships as consecutive group indices on the object attributes.
function outerGroup(model, id) {
  return model.withObject(id, (_, a) => a.getGroupList().at(-1))
}
export function pickGroupMembers(model, id) {
  const outer = outerGroup(model, id)
  if (outer === undefined) return [id]
  return model
    .entries()
    .filter(
      (e) =>
        e.visible && !e.locked && model.withObject(e.id, (_, a) => a.getGroupList().includes(outer)),
    )
    .map((e) => e.id)
}
function groups(model, cmd, ids) {
  model.editable(ids)
  if (cmd === 'RemoveFromGroup') {
    for (const id of ids) model.withObject(id, (_, a) => a.removeFromAllGroups())
    return ids
  }
  const table = model.doc.groups()
  try {
    if (cmd === 'Group') {
      let number = table.count + 1,
        label
      while (true) {
        label = 'Grup ' + number++
        const exists = table.findName(label)
        if (!exists) break
        exists.delete()
      }
      const g = new model.r.Group()
      try {
        g.name = label
        table.add(g)
      } finally {
        g.delete()
      }
      const added = table.findName(label)
      if (!added) throw Error('No s’ha pogut afegir el grup al document.')
      try {
        for (const id of ids) model.withObject(id, (_, a) => a.addToGroup(added.index))
      } finally {
        added.delete()
      }
    } else {
      const remove = new Set(ids.map((id) => outerGroup(model, id)).filter((i) => i !== undefined))
      if (!remove.size) throw Error('La selecció no pertany a cap grup.')
      for (const e of model.entries())
        model.withObject(e.id, (_, a) => {
          for (const i of a.getGroupList()) if (remove.has(i)) a.removeFromGroup(i)
        })
      for (const i of remove) table.deleteIndex(i)
    }
    return ids
  } finally {
    Object.getPrototypeOf(Object.getPrototypeOf(table)).delete.call(table)
  }
}
export function executeObjectCommand(model, cmd, selected, args) {
  if (['Group', 'Ungroup', 'RemoveFromGroup'].includes(cmd)) return groups(model, cmd, selected)
  if (cmd === 'ChangeToCurrentLayer') {
    model.properties(selected, { layerIndex: model.activeLayer })
    return selected
  }
  if (cmd === 'SetLayerToObject') {
    if (selected.length !== 1) throw Error('Tria un sol objecte per activar-ne la capa.')
    model.activeLayer = model.withObject(selected[0], (_, a) => a.layerIndex)
    return selected
  }
  if (cmd === 'TriangulateMesh') {
    model.editable(selected)
    for (const id of selected)
      model.withObject(id, (g, a, t) => {
        if (!(g instanceof model.r.Mesh)) throw Error('Selecciona malles per triangular.')
        const fs = t(g.faces())
        if (fs.quadCount && !fs.convertQuadsToTriangles())
          throw Error('No s’han pogut triangular els quadrilàters.')
        t(g.normals()).computeNormals()
      })
    return selected
  }
  if (cmd === 'CopyInPlace')
    return model.modify('Copy', selected, [
      [0, 0, 0],
      [0, 0, 0],
    ])
  if (cmd === 'Check') {
    const diagnostics = selected.map((id) =>
      model.withObject(id, (g, a) => {
        const [valid, log] = g.isValidWithLog
        return (
          (a.name || id) + ' · ' + (valid ? 'vàlid' : 'invàlid') + (log.trim() ? ' · ' + log.trim() : '')
        )
      }),
    )
    return { ids: selected, message: diagnostics.join('\n') }
  }
  if (cmd === 'Flip') {
    model.editable(selected)
    for (const id of selected)
      model.withObject(id, (g, a, own) => {
        const r = model.r
        if (g instanceof r.Curve && g.reverse()) return
        if (g instanceof r.Brep && !g.isSolid) {
          g.flip()
          return
        }
        if (g instanceof r.Mesh) {
          const faces = own(g.faces())
          for (let i = 0; i < faces.count; i++) {
            const [a, b, c, d] = faces.get(i)
            if (c === d) faces.setTriFace(i, a, c, b)
            else faces.setQuadFace(i, a, d, c, b)
          }
          own(g.normals()).computeNormals()
          return
        }
        throw Error('Tria corbes, polisuperfícies obertes o malles per invertir-ne el sentit.')
      })
    return selected
  }
  const modes = model.r.ObjectMode
  const group = String(args[0] || '').trim()
  if (cmd.endsWith('Named') && !group) throw Error('Cal un nom de grup.')
  const toHide = cmd === 'Hide' || cmd === 'HideNamed',
    toLock = cmd === 'Lock'
  if (toHide || toLock) {
    model.editable(selected)
    for (const id of selected)
      model.withObject(id, (_, a) => {
        if (toHide) a.setUserString(hiddenGroup, cmd === 'HideNamed' ? group : '')
        a.mode = toLock ? modes.Locked : modes.Hidden
      })
    return []
  }
  const restoreLock = cmd === 'Unlock' || cmd === 'LockSwap'
  const swap = cmd === 'LockSwap' || cmd === 'HideSwap'
  for (const entry of model.entries())
    model.withObject(entry.id, (_, a) => {
      const mode = a.mode.value
      const target = restoreLock ? modes.Locked : modes.Hidden
      if (mode === target.value) {
        if (cmd === 'ShowNamed' && a.getUserString(hiddenGroup).toLowerCase() !== group.toLowerCase())
          return
        a.mode = modes.Normal
        if (!restoreLock) a.setUserString(hiddenGroup, '')
      } else if (swap && mode === modes.Normal.value && entry.visible && !entry.locked) {
        if (!restoreLock) a.setUserString(hiddenGroup, '')
        a.mode = target
      }
    })
  return []
}
