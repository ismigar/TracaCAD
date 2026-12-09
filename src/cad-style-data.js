export function documentStyle(model, keep, preferred) {
  const table = model.doc.dimstyles()
  keep({ delete: () => model.doc.delete.call(table) })
  if (!table.count) {
    const s = keep(new model.r.DimensionStyle())
    s.name = 'Traça'
    table.add(s)
  }
  const selected=preferred||model.documentText('tracacad.dimstyle.current')
  const native = (selected&&keep(table.findId(selected)))||keep(table.get(0))
  if (!native) throw Error('No hi ha cap estil de cota disponible.')
  const style = keep(model.subdKernel.CommonObject.decode(native.encode()))
  if (!style) throw Error('No s’ha pogut convertir l’estil de cota.')
  return style
}
