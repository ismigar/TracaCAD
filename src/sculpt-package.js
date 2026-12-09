// Content identities of the sculpting package linked by the creator and the two public surface-guide RHPs.
const sculptor = {
  id: 'gg-sculptor',
  alias: 'gg_sculptor',
  original: 'GG_Sculptor',
  action: 'SculptBrush',
  detail:
    'Tretze pinzells per a malles i gàbies SubD. Inclou gir per gest, escala tridimensional, estirament normal i suavitzat amb restriccions de partícules.',
}
const targets = new Map([
  ['07bbf68bfe5fca56680d42da28643b068e894ca665c6f5e5c188849aae55c03f', sculptor],
  ['60f4c6fcd4cefe49439d232737b33c43469f46da2cf970f1e897197ed3655451', sculptor],
  ['bd84db390d384274d802c00e25a574b0eb075b21cb45b07616aa0a37a1a6375c', sculptor],
  ['982f6a2686f8747cbd9de5765b81f7f54e7cff95d4868982d0438ad6165fbff3', sculptor],
  ['5679213c24281a9599724d87f6de0d97712bebdc58b85ec794af3a7d5ec68483', sculptor],
  ['10e284dc4f2c11fa96de2288dc26a3e5cc5dd16d1cdee5371d09aae6b7498173', sculptor],
  ['62c03f61f2c118e7bf6193fc836ceeafbffeb2bda2a2533fd0856c4333cad4ca', sculptor],
  ['63ab6644d00f1bf66fecfecfe92d0fa85f66eb501c9e21255c34f28b8b22727c', sculptor],
  [
    '5bff4018165664bd12f3c37fc653bff1c904d85a75298d99378d7b395d72df96',
    {
      id: 'gg-gems-on-surface',
      alias: 'gemsonsurface',
      original: 'GemsONsurface',
      action: 'SurfaceGemGuide',
      detail: 'Cercles guia tangents per a gemmes amb amplada de separació visible durant la col·locació.',
    },
  ],
  [
    '4e5deb3dfe5cbb8f9df67f1b09b3dae1311251cec1a9dd2e7f5d5eacb17a8ed9',
    {
      id: 'gg-prongs-on-surface',
      alias: 'prongsonsurface',
      original: 'ProngsONsurface',
      action: 'SurfaceProngGuide',
      detail: 'Cercles guia tangents per a grapes amb un diàmetre ajustable.',
    },
  ],
])
function adapterManifest(match) {
  const title = match.original + ' · adaptador de Traça'
  return {
    format: 'traca-extension',
    version: 1,
    id: 'traca.adapter.' + match.id,
    name: title,
    commands: [{ id: match.alias, label: match.original, steps: [match.action] }],
    toolbars: [{ id: 'gg-tools', label: title, buttons: [{ left: match.alias }] }],
  }
}
export const sculptAdapterManifests = [...new Set(targets.values())].map(adapterManifest)

export async function recognizeSculptPackage(input, name = '') {
  if (!/\.(rhi|rhp|zip)$/i.test(name)) return null
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input
  if (!(bytes instanceof Uint8Array) || ![476505, 595456, 43520, 630568, 771072, 837202, 1160192, 657280, 863616].includes(bytes.length)) return null
  if (!globalThis.crypto?.subtle) return null
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
  const match = targets.get(hash)
  if (!match) return null
  return {
    manifest: adapterManifest(match),
    warnings: ['Adaptació independent de Traça per al paquet identificat per SHA-256. ' + match.detail],
    unsupported: [],
    coverage: { adapter: 'Traça', binaryExecution: false, sha256: hash, commands: 1 },
  }
}
