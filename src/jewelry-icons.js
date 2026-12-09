const cuts = {
  RoundGem: [
    [12, 2],
    [19, 5],
    [22, 12],
    [19, 19],
    [12, 22],
    [5, 19],
    [2, 12],
    [5, 5],
  ],
  OvalGem: [
    [12, 2],
    [17, 4],
    [20, 10],
    [19, 17],
    [15, 21],
    [9, 22],
    [5, 18],
    [4, 11],
    [7, 5],
  ],
  StepGem: [
    [7, 3],
    [17, 3],
    [21, 7],
    [21, 17],
    [17, 21],
    [7, 21],
    [3, 17],
    [3, 7],
  ],
  PearGem: [
    [12, 1],
    [15, 6],
    [19, 11],
    [20, 16],
    [17, 20],
    [12, 22],
    [7, 20],
    [4, 16],
    [5, 11],
    [9, 6],
  ],
  MarquiseGem: [
    [19, 2],
    [19, 8],
    [17, 14],
    [12, 19],
    [5, 22],
    [5, 16],
    [7, 10],
    [12, 5],
  ],
  PrincessGem: [
    [3, 3],
    [21, 3],
    [21, 21],
    [3, 21],
  ],
}
function polygon(c, pts, fill, stroke) {
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = 0.7
    c.stroke()
  }
}
function gem(c, outer) {
  const inner = outer.map(([x, y]) => [12 + (x - 12) * 0.51, 12 + (y - 12) * 0.51])
  const facets = ['#c3f6fa', '#85cfe8', '#529bc3', '#33789f', '#3f93b9', '#67b7ce', '#b3e7eb', '#86d5dd']
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length
    polygon(c, [outer[i], outer[j], inner[i]], facets[i % 8], '#317a9c')
    polygon(c, [outer[j], inner[j], inner[i]], facets[(i + 2) % 8], '#317a9c')
  }
  polygon(c, inner, '#a8e3eb', '#4687a0')
}
function stroke(c, path, color, width) {
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke(new Path2D(path))
}
function stone(c, x, y, r) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = '#7ed9e2'
  c.fill()
  c.strokeStyle = '#267b94'
  c.lineWidth = 0.8
  c.stroke()
}
export function drawJewelryIcon(c, id) {
  const amber = '#ce9340',
    gold = '#edbf6f',
    green = '#6ab9a1'
  if (cuts[id]) {
    gem(c, cuts[id])
    return true
  }
  if (['RingBand', 'HalfRoundBand', 'RingRail', 'BezelSetting'].includes(id)) {
    const shape = new Path2D(
      'M2 14 C2 6 10 2 16 3 C22 4 23 10 21 15 C17 23 4 23 2 16 Z M5 14 C8 19 17 16 19 11 C19 5 9 6 6 11 Z',
    )
    c.fillStyle = id === 'RingRail' ? '#8cb6c0' : gold
    c.fill(shape, 'evenodd')
    c.strokeStyle = id === 'RingRail' ? '#376e84' : amber
    c.lineWidth = 1
    c.stroke(shape)
    if (id === 'HalfRoundBand') stroke(c, 'M4 16 C10 23 20 16 21 11', '#fff1b0', 1.2)
    if (id === 'BezelSetting') stone(c, 12, 11, 4)
    return true
  }
  if (id === 'ProngSetting') {
    gem(c, cuts.RoundGem)
    for (const [x, y] of [
      [5, 5],
      [19, 5],
      [5, 19],
      [19, 19],
    ]) {
      c.beginPath()
      c.arc(x, y, 2.8, 0, Math.PI * 2)
      c.fillStyle = gold
      c.fill()
      c.lineWidth = 1
      c.strokeStyle = amber
      c.stroke()
    }
    return true
  }
  if (id.startsWith('Pave')) {
    let points
    if (id === 'PaveCircle')
      points = Array.from({ length: 8 }, (_, i) => [
        12 + 8 * Math.cos((i * Math.PI) / 4),
        12 + 8 * Math.sin((i * Math.PI) / 4),
      ])
    else if (id === 'PaveGrid')
      points = [
        [5, 6],
        [12, 6],
        [19, 6],
        [8, 12],
        [15, 12],
        [5, 18],
        [12, 18],
        [19, 18],
      ]
    else if (id === 'PaveCurve')
      points = [
        [3, 15],
        [7, 9],
        [12, 8],
        [17, 12],
        [21, 16],
      ]
    else
      points = [
        [4, 19],
        [9, 14],
        [14, 9],
        [19, 4],
      ]
    for (const [x, y] of points) stone(c, x, y, id === 'PaveLine' ? 3.1 : 2.5)
    return true
  }
  if (id === 'PilotCutter' || id === 'SeatCutter') {
    polygon(
      c,
      [
        [3, 5],
        [21, 5],
        [14, 13],
        [14, 17],
        [12, 22],
        [10, 17],
        [10, 13],
      ],
      '#a1b9c9',
      '#47718c',
    )
    stroke(c, 'M4 5 Q12 1 20 5 Q12 9 4 5 M12 8 V18', '#e3eef3', 1)
    if (id === 'SeatCutter') stroke(c, 'M6 11 L12 14 L18 11', amber, 1.5)
    return true
  }
  if (id === 'MetalWeight') {
    stroke(c, 'M12 3 V20 M4 7 L20 5 M6 7 L2 15 H10 L6 7 M18 5 L14 13 H22 L18 5 M7 21 H17', gold, 1.7)
    return true
  }
  if (id.startsWith('Wax')) {
    polygon(
      c,
      [
        [2, 14],
        [8, 9],
        [16, 9],
        [22, 13],
        [17, 19],
        [7, 20],
      ],
      green,
      '#448c77',
    )
    stroke(c, 'M3 14 L9 15 L16 12 L21 13 M9 15 L7 19 M16 12 L17 18', '#b9eed1', 0.95)
    stroke(
      c,
      id === 'WaxInflate'
        ? 'M12 12 V2 M8 6 L12 2 L16 6'
        : id === 'WaxSmooth'
          ? 'M4 6 C9 1 14 9 20 4'
          : 'M5 5 H19 M12 2 V10 M9 7 L12 10 L15 7',
      '#e4b66f',
      1.6,
    )
    return true
  }
  return false
}
