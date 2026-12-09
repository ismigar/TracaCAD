// Bridges one geometry at a time through a 3DM v8 archive. The two OpenNURBS modules have
// independent heaps. A CommonObject v6 encoding would discard newer data such as SubD creases.
function tableHandle(document, table, own) {
  own({ delete: () => document.delete.call(table) })
  return table
}
export function toNewKernel(model, source, own) {
  const old = model.r,
    newer = model.subdKernel
  if (!newer) throw Error('El segon nucli 3DM encara no està disponible.')
  const input = own(new old.File3dm()),
    table = tableHandle(input, input.objects(), own)
  const id = model.checkId(table.add(source, own(new old.ObjectAttributes())))
  const document = own(newer.File3dm.fromByteArray(input.toByteArray()))
  if (!document) throw Error('No s’ha pogut transferir la geometria al nucli 3DM.')
  const record = own(tableHandle(document, document.objects, own).findId(id))
  if (!record) throw Error('L’objecte no s’ha conservat a la transferència 3DM.')
  return own(record.geometry)
}
export function editorArchive(model, source, own, dimStyle = null) {
  const newer = model.subdKernel
  if (!source?.isValid) throw Error('El nucli 3DM no ha validat la geometria.')
  const doc = own(new newer.File3dm())
  if (dimStyle) tableHandle(doc, doc.allDimStyles, own).add(dimStyle)
  const id = model.checkId(tableHandle(doc, doc.objects, own).add(source, null))
  const options = own(new newer.File3dmWriteOptions())
  options.version = 8
  options.saveUserData = true
  return { bytes: doc.toByteArray(options), id }
}
export function readEditorArchive(model, { bytes, id }, own) {
  const restored = own(model.r.File3dm.fromByteArray(bytes))
  if (!restored) throw Error('No s’ha pogut recuperar la geometria transferida.')
  const entry = own(tableHandle(restored, restored.objects(), own).findId(id)),
    g = entry && own(entry.geometry())
  if (!g?.isValid) throw Error('El nucli 3DM no ha validat la geometria transferida.')
  return g
}

export function toEditorKernel(model, source, own, dimStyle = null) {
  return readEditorArchive(model, editorArchive(model,source,own,dimStyle),own)
}
