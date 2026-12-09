export function panelIcon(key) {
  const glyph = document.createElement('i')
  glyph.dataset.rhinoPanelIcon = key
  glyph.setAttribute('aria-hidden','true')
  return glyph
}
export function snapGlyph(key) {
  const names = {intersection:'int', perpendicular:'perp'}
  return panelIcon('snap-' + (names[key] || key))
}
