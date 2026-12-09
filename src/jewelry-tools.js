const pt = (label) => ({ type: 'point', label })
const dim = (label) => ({ type: 'number', label, measure: 'radius' })
const number = (label) => ({ type: 'number', label, measure: 'factor' })
const center = pt('Centre')
const girth = dim('Diàmetre de la cintura')
const width = dim('Amplada')
const length = dim('Llargada')
const count = number('Nombre de gemmes')
const brush = [pt('Centre del pinzell'), dim('Radi del pinzell')]
// Each icon names an existing CAD glyph. Labels and input prompts use the document’s units.
const groups = {
  Gemmes: [
    ['RoundGem', 'Gemma rodona', 'Talla facetada amb cintura circular.', 'RoundGem', [center, girth]],
    ['OvalGem', 'Gemma ovalada', 'Talla facetada amb cintura ovalada.', 'OvalGem', [center, length, width]],
    [
      'StepGem',
      'Talla esglaonada',
      'Talla octogonal amb corona i pavelló esglaonats.',
      'StepGem',
      [center, length, width],
    ],
    [
      'PearGem',
      'Talla de pera',
      'Gemma de perfil asimètric amb una punta i una basa arrodonida.',
      'RoundGem',
      [center, length, width],
    ],
    [
      'MarquiseGem',
      'Talla marquesa',
      'Gemma allargada amb dues puntes oposades.',
      'OvalGem',
      [center, length, width],
    ],
    [
      'PrincessGem',
      'Talla princesa',
      'Gemma de cintura quadrada amb quatre cantonades vives.',
      'StepGem',
      [center, dim('Costat de la cintura')],
    ],
  ],
  Encastaments: [
    [
      'SurfaceGemGuide',
      'Guia de gemma sobre superfície',
      'Col·loca cercles de gemma tangents amb una guia de separació.',
      'RoundGem',
      [],
    ],
    [
      'SurfaceProngGuide',
      'Guia de grapa sobre superfície',
      'Col·loca, mou i esborra cercles tangents per a grapes.',
      'ProngSetting',
      [],
    ],
    [
      'ProngSetting',
      'Encast de grapes',
      'Disposa grapes inclinades amb la punta arrodonida al voltant d’una cintura circular.',
      'Cylinder',
      [center, girth, dim('Diàmetre del fil'), dim('Alçada sota la cintura'), number('Nombre de grapes')],
    ],
    [
      'BezelSetting',
      'Encast de bisell',
      'Construeix un bisell obert per sota amb un replà interior de suport.',
      'Tube',
      [center, girth, dim('Gruix de paret'), dim('Alçada total'), dim('Profunditat del replà des de la vora')],
    ],
  ],
  Pavé: [
    [
      'PaveCircle',
      'Pavé circular',
      'Distribueix gemmes rodones sobre una circumferència i comprova la separació.',
      'PaveCircle',
      [center, dim('Radi de la filera'), girth, count],
    ],
    [
      'PaveLine',
      'Pavé en línia',
      'Distribueix gemmes entre els centres de la primera i l’última.',
      'ArrayLinear',
      [pt('Centre de la primera gemma'), pt('Centre de l’última gemma'), girth, count],
    ],
    [
      'PaveGrid',
      'Pavé hexagonal',
      'Distribueix una retícula de gemmes amb files alternades i una separació lliure.',
      'PaveCircle',
      [center, girth, dim('Separació lliure'), number('Columnes'), number('Files')],
    ],
    [
      'PaveCurve',
      'Pavé sobre corba',
      'Distribueix gemmes rodones seguint la longitud d’una corba seleccionada, amb les taules paral·leles al pla de construcció.',
      'Curve',
      [girth, count],
      1,
    ],
  ],
  Talladors: [
    [
      'SeatCutter',
      'Tallador de seient',
      'Crea el volum per sostreure una cavitat amb espatlla circular i pavelló cònic.',
      'Cone',
      [pt('Centre de la cintura'), girth, dim('Profunditat del pavelló'), dim('Alçada sobre la cintura')],
    ],
    [
      'PilotCutter',
      'Tallador amb guia',
      'Crea un volum de perforació amb una guia cilíndrica i una transició cònica.',
      'Cylinder',
      [
        pt('Centre de l’entrada'),
        dim('Diàmetre de l’entrada'),
        dim('Diàmetre de la guia'),
        dim('Profunditat total'),
      ],
    ],
  ],
  Anells: [
    [
      'RingBand',
      'Anella a mida',
      'Crea una banda amb secció rectangular a partir del diàmetre interior.',
      'RingBand',
      [center, dim('Diàmetre interior'), dim('Gruix de la paret'), dim('Amplada de la banda')],
    ],
    [
      'HalfRoundBand',
      'Anella de mitja canya',
      'Crea una banda amb interior cilíndric i exterior de secció semiel·líptica.',
      'Torus',
      [center, dim('Diàmetre interior'), dim('Gruix radial'), dim('Amplada de la banda')],
    ],
  ],
  'Eines de joieria': [
    [
      'RingRail',
      'Guia de talla',
      'Traça un cercle exacte a partir de la circumferència interior, en unitats del document.',
      'Circle',
      [center, dim('Circumferència interior')],
    ],
    [
      'MetalWeight',
      'Pes del metall',
      'Suma el pes de cada malla tancada i extrusió circular recta amb la densitat indicada, en g/cm³.',
      'Distance',
      [number('Densitat del metall (g/cm³)')],
      1,
    ],
  ],
  Escultura: [
    [
      'SculptBrush',
      'Escultura amb pinzell',
      'Esculpeix directament la malla amb traços de ratolí o llapis.',
      'WaxInflate',
      [],
    ],
    [
      'WaxInflate',
      'Infla la cera',
      'Desplaça la malla seleccionada segons les normals amb una caiguda suau al límit del pinzell.',
      'Sphere',
      [...brush, number('Desplaçament signat')],
      1,
    ],
    [
      'WaxSmooth',
      'Suavitza la cera',
      'Apropa els vèrtexs als veïns, tot conservant les vores obertes de la malla.',
      'Sphere',
      [...brush, number('Intensitat entre 0 i 1')],
      1,
    ],
    [
      'WaxFlatten',
      'Aplana la cera',
      'Apropa els vèrtexs al pla que passa pel centre del pinzell i és paral·lel al pla de construcció.',
      'Plane',
      [...brush, number('Intensitat entre 0 i 1')],
      1,
    ],
  ],
}

export const jewelryToolbars = Object.fromEntries(
  Object.entries(groups).map(([label, tools]) => [label, tools.map(([id]) => id)]),
)
export const jewelryTools = Object.fromEntries(
  Object.values(groups)
    .flat()
    .map(([id, label, tooltip, icon]) => [id, { label, tooltip, icon }]),
)
export const jewelryCommands = Object.fromEntries(
  Object.entries(groups).flatMap(([group, tools]) =>
    tools.map(([id, label, , , args, selection = 0]) => [id, [label, group, args, selection]]),
  ),
)
