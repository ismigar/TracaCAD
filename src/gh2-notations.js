// Colours and scientific palettes are the named sRGB samples used by the native
// notation reader. The ocean palettes come from cmocean (matplotlib.org/cmocean)
// and the numbered swatches from Open Color (github.com/yeun/open-color).
const names = {
  raspberry: 'e30b5c',
  telemagenta: 'cf3476',
  popstar: 'be4f62',
  gunmetal: '6e6e6b',
  viridian: '40826d',
  'sunbird green': '02725d',
  'hortense blue': '234d77',
  indigo: '21395f',
  rajah: 'fbab60',
  saffron: 'f4c431',
  flax: 'eedc82',
  'viridine green': 'd9e49b',
  'tea green': 'd0f0c0',
  'ice blue': '99ffff',

  'blue 7': '1c7ed6',
  'blue 8': '1971c2',
  'red 7': 'f03e3e',
  'cyan 7': '1098ad',
  'teal 7': '0ca678',
  white: 'ffffff',
  crimson: '8b1a32',
  orange: 'ff7f00',
}
const numbered = {
  yellow: 'fff9db fff3bf ffec99 ffe066 ffd43b fcc419 fab005 f59f00 f08c00 e67700',
  teal: 'e6fcf5 c3fae8 96f2d7 63e6be 38d9a9 20c997 12b886 0ca678 099268 087f5b',
  lime: 'f4fce3 e9fac8 d8f5a2 c0eb75 a9e34b 94d82d 82c91e 74b816 66a80f 5c940d',
}
const palettes = {
  matter: ['feedb0', 'f29668', 'ce4356', '841c63', '2f0f3e'],
  haline: ['2a186c', '2132a2', '0f5a91', '287689', '3b9287', '4faf7e', '78cb68', 'c4dd65', 'fdef9a'],
  tempo: ['fff6f4', 'a3c2a2', '2c947f', '1b5867', '151d44'],
  'lemon,lime': ['fdd906', 'bfff00'],
}
const bareText = new Set([
  '100m',
  '10m',
  '1m',
  'Amsterdam Noord',
  'Apricot,Cherry,Eggplant',
  'Delft',
  'Haarlem',
  'Hailuoto',
  'Helsinki',
  'Leeuwarden',
  'Lemon,Lime,Orange,Kumquat,Banana',
  'Pear,Orange,Kumquat,Dewberry',
  'Rhino',
  'Turku',
  'U',
  'V',
  'cross',
  'length',
  'length / (6*Exp(-3.5 * Abs(grade + 0.05)))',
  'max(rise, 0)',
  'round',
  'square',
])
const col = (hex) => ({
  kind: 'colour',
  r: parseInt(hex.slice(0, 2), 16),
  g: parseInt(hex.slice(2, 4), 16),
  b: parseInt(hex.slice(4), 16),
  a: 255,
})
export function knownNotation(s, parse) {
  const shade = /^(yellow|teal|lime) ([0-9])$/i.exec(s)
  if (shade) return col(numbered[shade[1].toLowerCase()].split(' ')[Number(shade[2])])
  const hex = names[s.toLowerCase()]
  if (hex) return col(hex)
  const palette = s.match(/^(.+?)(?: from ([-\d.]+) to ([-\d.]+))?$/i)
  const stops = palettes[palette?.[1].toLowerCase()]
  if (stops)
    return {
      kind: 'gh2Gradient',
      name: palette[1],
      space: 0,
      interpolation: 10,
      domain: [Number(palette[2] ?? 0), Number(palette[3] ?? 1)],
      range: [0, 1],
      stops: stops.map((h, i) => ({ t: i / (stops.length - 1), incoming: col(h), outgoing: col(h) })),
    }
  if (bareText.has(s)) return s
  if (/^\[.*\]$/.test(s)) {
    const items = s
      .slice(1, -1)
      .split(',')
      .map((x) => parse(x.trim()))
    if (items.every((x) => x?.kind !== 'unavailable')) return { branches: [{ path: [0], items }] }
  }
  const range = s.match(/^(-?\d+)\.\.(?:(#)(\d+)\.\.)?(-?\d+)$/)
  if (range) {
    const from = Number(range[1]),
      last = Number(range[4]),
      steps = range[2] ? Number(range[3]) : Math.abs(last - from),
      step = range[2] ? last : Math.sign(last - from)
    if (steps <= 100000)
      return {
        branches: [{ path: [0], items: Array.from({ length: steps + 1 }, (_, i) => from + step * i) }],
      }
  }
  if (['cos(x)', 'sin(x) + 0.5'].includes(s)) return { kind: 'gh2Function', expression: s }
  return undefined
}
