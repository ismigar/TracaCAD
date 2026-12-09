import { writeMissingBlockFields20 } from './cad-block-fields20.js'
import { owned } from './model.js'
const nil = '00000000-0000-0000-0000-000000000000',
  text = (label) => ({ type: 'text', label }),
  point = (label) => ({ type: 'point', label }),
  obj = (label) => ({ type: 'object', label }),
  cfg = (label, s = [], n = 0) => [label, 'Blocs i grups', s, n]
export const blockCommands = {
  Block: cfg('Defineix un bloc', [point('Punt base del bloc'), text('Nom de la definició')], 1),
  Insert: cfg('Insereix una instància de bloc', [text('Nom de la definició'), point('Punt d’inserció')]),
  ExplodeBlock: cfg('Explota les instàncies de bloc', [], 1),
  ReplaceBlock: cfg('Substitueix la definició dels blocs', [text('Nom de la definició substituta')], 1),
  BlockResetScale: cfg('Recupera l’escala original dels blocs', [], 1),
  CreateUniqueBlock: cfg(
    'Crea una definició de bloc independent',
    [text('Nom de la nova definició')],
    1,
  ),
  SelBlockInstanceNamed: cfg('Selecciona instàncies de bloc pel nom', [text('Nom del bloc')]),
  SelMirroredBlocks: cfg('Selecciona instàncies de bloc reflectides'),
  AddToGroup: cfg(
    'Afegeix al grup d’un altre objecte',
    [obj('Clica un membre del grup de destinació')],
    1,
  ),
  UngroupAll: cfg('Treu tots els nivells de grup de la selecció', [], 1),
  SetGroupName: cfg('Canvia el nom del grup', [text('Nom nou')], 1),
  ModelBasePoint: cfg('Punt base del model', [point('Punt base per a la inserció')]),
}
export const blockQueries = new Set(['SelBlockInstanceNamed', 'SelMirroredBlocks'])
export function blockOption(cmd, s) {
  if (cmd !== 'Insert' || !s.includes('=')) return null
  const [k, val] = s.toLowerCase().replace(/_/g, '').split('='),
    v = Number(val)
  if (
    ['scale', 'angle', 'rotation'].includes(k) &&
    val &&
    Number.isFinite(v) &&
    (k !== 'scale' || Math.abs(v) > 1e-12)
  )
    return { key: k === 'rotation' ? 'angle' : k, value: v }
  throw Error('Opció d’inserció invàlida.')
}
export function blockDefinitions(m, t) {
  return t(m.doc.instanceDefinitions())
}
function definitionBy(m, table, name, t, required = true) {
  const norm = name.trim().toLocaleLowerCase()
  for (let i = 0; i < table.count; i++) {
    const d = t(table.get(i))
    if (d?.name.toLocaleLowerCase() === norm) return d
  }
  if (required) throw Error('Definició de bloc desconeguda «' + name + '».')
  return null
}
function member(m, id, t) {
  const ob = t(m.objects.findId(id))
  if (!ob) throw Error('El bloc conté una referència absent.')
  return [t(ob.geometry()), t(ob.attributes())]
}
function declare(m, table, name, base, rows, t) {
  if (!name?.trim() || name.length > 128 || definitionBy(m, table, name, t, false))
    throw Error('Tria un nom de bloc únic d’entre 1 i 128 caràcters.')
  const i = table.add(
    name,
    '',
    '',
    '',
    base,
    rows.map((r) => r[0]),
    rows.map((r) => r[1]),
  )
  if (i < 0) throw Error('No s’ha pogut crear la definició de bloc.')
  return t(table.findIndex(i))
}
function insert(m, def, xf, a, t) {
  writeMissingBlockFields20(m,def,a)
  const instance = t(new m.r.InstanceReference(def.id, xf))
  return m.checkId(m.objects.addInstanceObject(instance, a))
}
function uniqueXf(m, xf, t) {
  const a = t(m.r.Transform.identity())
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) a['m' + j + i] = xf['m' + j + i]
  return a
}
function copyAttributes(m, a, t) {
  const doc = t(new m.r.File3dm()),
    table = doc.objects()
  t({ delete: () => doc.delete.call(table) })
  const id = m.checkId(table.addPoint([0, 0, 0], a))
  return t(t(table.findId(id)).attributes())
}
export function executeBlocks(m, cmd, ids, args, ax, o) {
  return owned((t) => {
    const r = m.r,
      table = blockDefinitions(m, t)
    if (blockQueries.has(cmd)) {
      const name = args[0]?.toLocaleLowerCase()
      return {
        ids: [
          ...new Set([
            ...ids,
            ...m
              .entries()
              .filter(
                (e) =>
                  e.kind === 'InstanceReference' &&
                  e.visible &&
                  !e.locked &&
                  m.withObject(e.id, (g, a, own) =>
                    cmd === 'SelMirroredBlocks'
                      ? own(g.xform).determinant < 0
                      : t(table.findId(g.parentIdefId))?.name.toLocaleLowerCase() === name,
                  ),
              )
              .map((e) => e.id),
          ]),
        ],
      }
    }
    if (cmd === 'ModelBasePoint') {
      if (!('modelBasePoint' in m.settings)) throw Error('El nucli no admet el punt base del model.')
      m.settings.modelBasePoint = args[0]
      return ids
    }
    if (cmd === 'Insert') {
      const def = definitionBy(m, table, args[0], t),
        xf = t(r.Transform.translationVector(args[1])),
        s = o.scale ?? 1,
        angle = ((o.angle || 0) * Math.PI) / 180,
        rotation = t(r.Transform.rotation(angle, ax.n, [0, 0, 0])),
        sc = t(r.Transform.scale([0, 0, 0], s))
      return [
        insert(
          m,
          def,
          t(r.Transform.multiply(xf, t(r.Transform.multiply(rotation, sc)))),
          t(m.attr(def.name)),
          t,
        ),
      ]
    }
    m.editable(ids)
    if (['AddToGroup', 'UngroupAll', 'SetGroupName'].includes(cmd)) {
      const gr = m.doc.groups()
      t({ delete: () => m.doc.delete.call(gr) })
      if (cmd === 'UngroupAll') {
        for (const id of ids) m.withObject(id, (g, a) => a.removeFromAllGroups())
        return ids
      }
      const index = m.withObject(cmd === 'AddToGroup' ? args[0] : ids[0], (g, a) =>
        a.getGroupList().at(-1),
      )
      if (index === undefined) throw Error('Tria un objecte que formi part d’un grup.')
      if (cmd === 'AddToGroup') for (const id of ids) m.withObject(id, (g, a) => a.addToGroup(index))
      else {
        const group = t(gr.findIndex(index)),
          dup = t(gr.findName(args[0]))
        if (dup && dup.index !== index) throw Error('El nom de grup ja existeix.')
        group.name = args[0]
        if (t(gr.findIndex(index)).name !== args[0])
          throw Error('El 3DM ha rebutjat el nou nom de grup.')
      }
      return ids
    }
    if (cmd === 'Block') {
      const def = declare(
          m,
          table,
          args[1],
          args[0],
          ids.map((i) => member(m, i, t)),
          t,
        ),
        id = insert(m, def, t(r.Transform.translationVector(args[0])), t(m.attr(def.name)), t)
      m.remove(ids)
      return [id]
    }
    const out = []
    let unique = null
    for (const id of ids) {
      const [g, a] = member(m, id, t)
      if (!(g instanceof r.InstanceReference))
        throw Error('La selecció ha de contenir instàncies de bloc.')
      const d = t(table.findId(g.parentIdefId)),
        xf = t(g.xform)
      if (!d) throw Error('La instància no té definició local.')
      if (cmd === 'ExplodeBlock') {
        for (const kid of d.getObjectIds()) {
          const [z, ca] = member(m, kid, t),
            shape = t(z.duplicate()),
            caCopy = copyAttributes(m, ca, t)
          caCopy.mode = r.ObjectMode.Normal
          if (!shape.transform(xf)) throw Error('No s’ha pogut transformar un membre del bloc.')
          out.push(m.checkId(m.objects.add(shape, caCopy)))
        }
        m.remove([id])
        continue
      }
      let def = d,
        transform = xf
      if (cmd === 'ReplaceBlock') def = definitionBy(m, table, args[0], t)
      if (cmd === 'CreateUniqueBlock') {
        if (!unique)
          unique = {
            src: d.id,
            def: declare(
              m,
              table,
              args[0],
              [0, 0, 0],
              d.getObjectIds().map((k) => member(m, k, t)),
              t,
            ),
          }
        if (d.id !== unique.src) throw Error('Tria instàncies de la mateixa definició.')
        def = unique.def
      }
      if (cmd === 'BlockResetScale') {
        transform = uniqueXf(m, xf, t)
        for (let j = 0; j < 3; j++) {
          const v = [0, 1, 2].map((i) => transform['m' + i + j]),
            l = Math.hypot(...v)
          if (l < 1e-12) throw Error('La transformació del bloc és singular.')
          for (let i = 0; i < 3; i++) transform['m' + i + j] = v[i] / l
        }
      }
      m.objects.delete(id)
      const result = insert(m, def, transform, a, t)
      if (result !== id) throw Error('S’ha perdut la identitat de la instància.')
      out.push(result)
    }
    return out
  })
}

export function createDrawingBlock(m, name, base, ids, attr, t) {
  const table = blockDefinitions(m, t),
    d = declare(
      m,
      table,
      name,
      base,
      ids.map((id) => member(m, id, t)),
      t,
    ),
    ref = insert(m, d, t(m.r.Transform.translationVector(base)), attr, t)
  const members=d.getObjectIds()
  if(members.length!==ids.length)throw Error('La definició de bloc no conté tots els objectes.')
  ids.forEach((id,index)=>{
    const memberId=members[index],style=m.clipStyles.get(id)
    if(style)m.clipStyles.set(memberId,style)
    if(m.namedSectionStyles)m.sectionStyleCopies.set(memberId,m.sectionStyleCopies.get(id)||id)
  })
  m.remove(ids)
  return ref
}
