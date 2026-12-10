// Small interface map: component IDs, serialized types and ports corroborated against
// Public component specs by GUID plus the GroupObject ID in the GH2 SDK.
// No bundled sample graph, plugin code or extended compatibility catalog.
// Latest port shapes can differ; the GHZ reader keeps unsupported variants unchanged.
const data = [
  [
    "gh2Circle2Pt",
    "CurveComponents.Circles.Circle2Points",
    "00000000-5770-4f95-a477-2fdb55b46ea7",
    "Circle 2 Points",
    "00000000-cad3-4d9b-9200-fa69d1e03b09",
    "Curve Geometry",
    [
      [
        "Plane",
        "00000000-e464-4017-848d-6af9795f5ceb",
        0
      ],
      [
        "First Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ],
      [
        "Second Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ],
    [
      [
        "Circle",
        "00000000-2aff-4e42-a622-b86d1d4d2cd9",
        0
      ]
    ]
  ],
  [
    "circle3pt",
    "CurveComponents.Circles.Circle3Points",
    "00000000-7d76-4df4-9d79-32f424b26979",
    "Circle 3 Points",
    "00000000-cad3-4d9b-9200-fa69d1e03b09",
    "Curve Geometry",
    [
      [
        "First Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ],
      [
        "Second Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ],
      [
        "Third Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ],
    [
      [
        "Circle",
        "00000000-2aff-4e42-a622-b86d1d4d2cd9",
        0
      ]
    ]
  ],
  [
    "circle",
    "CurveComponents.Circles.CircleRadius",
    "00000000-391b-41f7-bae4-b1bf31c66a9e",
    "Circle Radius",
    "00000000-cad3-4d9b-9200-fa69d1e03b09",
    "Curve Geometry",
    [
      [
        "Plane",
        "00000000-e464-4017-848d-6af9795f5ceb",
        0
      ],
      [
        "Radius",
        "00000000-dc9e-4c92-9eb7-93e06da50fef",
        0
      ]
    ],
    [
      [
        "Circle",
        "00000000-2aff-4e42-a622-b86d1d4d2cd9",
        0
      ]
    ]
  ],
  [
    "line",
    "CurveComponents.Lines.Line2Points",
    "00000000-2dc1-4223-9ebd-f20a3d8d7256",
    "Line 2 Points",
    "00000000-cad3-4d9b-9200-fa69d1e03b09",
    "Curve Geometry",
    [
      [
        "Start Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ],
      [
        "End Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ],
    [
      [
        "Line",
        "00000000-237b-43b1-8f6e-728f76a883a7",
        0
      ]
    ]
  ],
  [
    "polyline",
    "CurveComponents.Polygons.PolylineNPoints",
    "00000000-6aaa-4a27-833e-f663e666b121",
    "Polyline From Points",
    "00000000-cad3-4d9b-9200-fa69d1e03b09",
    "Curve Geometry",
    [
      [
        "Points",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        1
      ],
      [
        "Closed",
        "00000000-2188-4ad6-bf77-e46a358ddaea",
        0
      ]
    ],
    [
      [
        "Polyline",
        "00000000-1739-4e73-97e3-d6e4ce89ca27",
        0
      ]
    ]
  ],
  [
    "gh2Panel",
    "Grasshopper2.Parameters.Special.DataPanelObject",
    "00000000-1b2e-45d0-b808-a7806c466338",
    "Panel",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "slider",
    "Grasshopper2.Parameters.Special.NumberSliderObject",
    "00000000-984c-4141-ab95-3491434e7569",
    "Slider",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "relay",
    "Grasshopper2.Parameters.Special.Relay",
    "00000000-d237-4592-bb5c-682ce98c9dce",
    "Relay",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Text",
    "Grasshopper2.Parameters.Special.TextInputObject",
    "00000000-c565-42c0-a45a-1d697b475f74",
    "Text Input",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "boolean",
    "Grasshopper2.Parameters.Special.ToggleObject",
    "00000000-cc5d-450c-b4cd-15407551aaf6",
    "Toggle",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Value",
    "Grasshopper2.Parameters.Special.ValueObject",
    "00000000-8d8a-4ec9-b94f-c4d355341bd6",
    "Value",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.BoxParameter",
    "00000000-f077-4a25-88fb-76708ff51aa1",
    "Box",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.CircleParameter",
    "00000000-2aff-4e42-a622-b86d1d4d2cd9",
    "Circle",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "curveParam",
    "Grasshopper2.Parameters.Standard.CurveParameter",
    "00000000-46a2-4908-8575-16ecfa63d203",
    "Curve",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "integer",
    "Grasshopper2.Parameters.Standard.IntegerParameter",
    "00000000-f9e1-49e0-abd8-2e9f2778160f",
    "Integer",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.IntervalParameter",
    "00000000-bc10-4ca1-b0cf-077d2e0e33d5",
    "Interval",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "lineParam",
    "Grasshopper2.Parameters.Standard.LineParameter",
    "00000000-237b-43b1-8f6e-728f76a883a7",
    "Line",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "number",
    "Grasshopper2.Parameters.Standard.NumberParameter",
    "00000000-46cc-48d0-8f88-b9b346dc3f5d",
    "Number",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.PlaneParameter",
    "00000000-e464-4017-848d-6af9795f5ceb",
    "Plane",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "pointParam",
    "Grasshopper2.Parameters.Standard.Point3Parameter",
    "00000000-5a4a-454a-afdc-af1d77fc66e8",
    "Point",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.RectangleParameter",
    "00000000-74c1-4d72-a0b1-5676775ba6b4",
    "Rectangle",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.SphereParameter",
    "00000000-e73f-493f-92fc-121a187d83fb",
    "Sphere",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.TextParameter",
    "00000000-8449-47a1-bd31-a648532645eb",
    "Text",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "gh2Data",
    "Grasshopper2.Parameters.Standard.VectorParameter",
    "00000000-c5ea-463a-858d-80bb00893bae",
    "Vector",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "scribble",
    "Grasshopper2.SpecialObjects.ScribbleObject",
    "00000000-8a6e-46ef-8fbd-f7be5aaee57c",
    "Scribble",
    "00000000-390c-4df5-8778-eca7227dc7cb",
    "Grasshopper",
    [],
    []
  ],
  [
    "addition",
    "MathsComponents.Operators.Addition",
    "00000000-a9e2-4ef6-a4d8-a8f87f93757f",
    "Addition",
    "00000000-745e-4e2f-ac1b-8aa179bb0973",
    "Mathematics",
    [
      [
        "Value A",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ],
      [
        "Value B",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ]
    ],
    [
      [
        "Sum",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ]
    ]
  ],
  [
    "multiply",
    "MathsComponents.Operators.Multiplication",
    "00000000-e4fe-4f60-b2b5-28a52b3047ca",
    "Multiplication",
    "00000000-745e-4e2f-ac1b-8aa179bb0973",
    "Mathematics",
    [
      [
        "Value A",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ],
      [
        "Value B",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ]
    ],
    [
      [
        "Product",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        2
      ]
    ]
  ],
  [
    "negative",
    "MathsComponents.Operators.Negative",
    "00000000-7c09-46f9-aa88-8c49817f7173",
    "Negative",
    "00000000-745e-4e2f-ac1b-8aa179bb0973",
    "Mathematics",
    [
      [
        "Value",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        0
      ]
    ],
    [
      [
        "Negated Value",
        "00000000-c218-4f8a-87b9-d6dccb507842",
        0
      ]
    ]
  ],
  [
    "sphere",
    "SurfaceComponents.Spheres.SphereRadius",
    "00000000-1f91-4999-b83c-03309ecd79f9",
    "Sphere From Radius",
    "00000000-f198-491c-a030-006c704b13ba",
    "Surface Geometry",
    [
      [
        "Base Plane",
        "00000000-e464-4017-848d-6af9795f5ceb",
        0
      ],
      [
        "Radius",
        "00000000-dc9e-4c92-9eb7-93e06da50fef",
        0
      ]
    ],
    [
      [
        "Sphere",
        "00000000-e73f-493f-92fc-121a187d83fb",
        0
      ]
    ]
  ],
  [
    "distance",
    "VectorComponents.Analysis.PointDistance",
    "00000000-e9e2-4ab0-b3de-831b9afbe05a",
    "Distance",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "First Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ],
      [
        "Second Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ],
    [
      [
        "Distance",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ]
  ],
  [
    "pointXYZ",
    "VectorComponents.Points.PointFromXyz",
    "00000000-b15a-45b0-bcc2-10631a570cc6",
    "Point XYZ",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "X Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Y Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Z Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ],
    [
      [
        "Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ]
  ],
  [
    "deconstructPoint",
    "VectorComponents.Points.PointToXyz",
    "00000000-56a6-4f0c-bee7-d268169d91d2",
    "Dissect Point",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "Point",
        "00000000-5a4a-454a-afdc-af1d77fc66e8",
        0
      ]
    ],
    [
      [
        "X Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Y Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Z Coordinate",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ]
  ],
  [
    "vectorXYZ",
    "VectorComponents.Vectors.VectorFromXyz",
    "00000000-2a71-4e16-b773-cd8282ff692d",
    "Vector XYZ",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "X Component",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Y Component",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ],
      [
        "Z Component",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ],
    [
      [
        "Vector",
        "00000000-c5ea-463a-858d-80bb00893bae",
        0
      ]
    ]
  ],
  [
    "gh2UnitX",
    "VectorComponents.Vectors.VectorWorldX",
    "00000000-423d-4109-b2ac-8acb84e7a6e4",
    "World X",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "Magnitude",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ],
    [
      [
        "Vector",
        "00000000-c5ea-463a-858d-80bb00893bae",
        0
      ]
    ]
  ],
  [
    "gh2UnitY",
    "VectorComponents.Vectors.VectorWorldY",
    "00000000-704f-48c6-a251-78576e507179",
    "World Y",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "Magnitude",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ],
    [
      [
        "Vector",
        "00000000-c5ea-463a-858d-80bb00893bae",
        0
      ]
    ]
  ],
  [
    "gh2UnitZ",
    "VectorComponents.Vectors.VectorWorldZ",
    "00000000-6a5e-44e1-b37f-fa3e473bb951",
    "World Z",
    "00000000-11c0-451e-afb1-f9fc504b479e",
    "Vector Maths",
    [
      [
        "Magnitude",
        "00000000-46cc-48d0-8f88-b9b346dc3f5d",
        0
      ]
    ],
    [
      [
        "Vector",
        "00000000-c5ea-463a-858d-80bb00893bae",
        0
      ]
    ]
  ]
]
const grasshopper = '00000000-390c-4df5-8778-eca7227dc7cb'
const control = (type, className, guid, name) =>
  [type, 'Grasshopper2.Parameters.Special.' + className, guid, name, grasshopper, 'Grasshopper', [], []]
// IDs, labels and access from the public component specifications; no example assets are bundled.
// https://developer.rhino3d.com/api/gh2/type/grasshopper2.specialobjects.groupobject/
const useful = [
  ['group', 'Grasshopper2.SpecialObjects.GroupObject', '00000000-a510-4750-84a8-2494cf1a3b17',
    'Group', grasshopper, 'Grasshopper', [], []],
  // The SDK exposes these types; each document carries its own variable ports.
  ['gh2Cluster', 'Grasshopper2.Components.Standard.Chain', '00000000-3baf-4e2d-8f59-4be3e23087bf',
    'Chain', grasshopper, 'Grasshopper', [], []],
  ['gh2Cluster', 'Grasshopper2.Components.Standard.Cluster', '00000000-5b8c-4ffa-b0d9-38e86ca1f51d',
    'Cluster', grasshopper, 'Grasshopper', [], []],
  control('gh2Data', 'Shout', '00000000-0f71-4e41-9379-bbc5c94e3bfb', 'Shout'),
  control('gh2Data', 'Listen', '00000000-0400-48a6-95da-69f309009e06', 'Listen'),
  control('gh2Preset', 'PresetPickerObject', '00000000-e0cf-4b05-8593-87c92b14d2c1', 'Preset Picker'),
  control('gh2Control', 'ProtractorObject', '00000000-d535-44e2-8c42-bc955b7924a7', 'Protractor'),
  control('gh2ValueList', 'ValueListObject', '00000000-58e4-43e4-970c-354ece1e30cd', 'Value List'),
  control('gh2Control', 'ColourSwatchObject', '00000000-065a-44c8-9d5e-832f8e6e69a6', 'Colour Swatch'),
  control('gh2Control', 'GradientEditorObject', '00000000-68a4-4c1a-a559-73f466031ec2', 'Gradient Editor'),
  ['gh2Move', 'TransformComponents.Rigid.Move', '00000000-66ce-4411-a8c7-d145bc30fd36',
    'Move', '00000000-7e83-41e4-b87b-d6b4014789d3', 'Transform',
    [['Shape', null, 0], ['Motion', null, 0]], [['Moved Shape', null, 0], ['Transformation', null, 0]]],
  ['gh2EvaluateLength', 'CurveComponents.Analysis.EvaluateLength', '00000000-8ade-46bb-a617-f82c63fe3926',
    'Evaluate At Length', '00000000-cad3-4d9b-9200-fa69d1e03b09', 'Curve',
    [['Curve', null, 0], ['Length', null, 0], ['Normalised', null, 0]], [['Point', null, 0], ['Tangent', null, 0], ['Locus', null, 0]]],
  ['gh2MeshVertices', 'MeshComponents.Analysis.MeshVertices', '00000000-85fa-4416-8bf7-e9634a86a3a6',
    'Mesh Vertices', '00000000-aef1-42fd-aa9b-cae05d3ede3d', 'Mesh',
    [['Mesh', null, 0]], [['Vertices', null, 1], ['Normals', null, 1], ['Colours', null, 1]]],
]
// The public interface shows the component GUID and ports, but not the owning
// assembly GUID. These records are import-only and require the exact port shape.
export const documentedImportTypes = new Map([
  ['00000000-93db-4e9b-b58d-69a782fba1fd', {
    type: 'gh2ItemFromIndex', indexPort: 1, inputs: [['List', 1], ['Index', 0]], outputs: [['Item', 0]],
  }],
  ['00000000-1790-4c5e-b073-86e3c88b37c9', {
    type: 'gh2CullByIndex', indexPort: 1, inputs: [['List', 1], ['Indices', 1]], outputs: [['Culled List', 1], ['Culling Pattern', 1]],
  }],
  ['00000000-ef5a-4d61-b822-84bfbe046f5b', {
    type: 'gh2ReverseList', inputs: [['List', 1]], outputs: [['Result', 1]],
  }],
  ['00000000-b225-4ed6-9ad0-cb2b5ce95b54', {
    type: 'gh2FacetFromIndices',
    inputs: [['First Index', 0], ['Second Index', 0], ['Third Index', 0], ['Fourth Index', 0]],
    outputs: [['Facet', 0]],
  }],
  ['00000000-ae75-4caf-bbb3-dd6763f96f2a', {
    type: 'gh2IndicesFromFacet',
    inputs: [['Facet', 0]],
    outputs: [['First Index', 0], ['Second Index', 0], ['Third Index', 0], ['Fourth Index', 0]],
  }],
  ['00000000-36c5-48d6-8c50-9f204a0da577', {
    type: 'gh2ConstructMesh',
    inputs: [['Vertices', 1], ['Facets', 1], ['Normals', 1], ['Colours', 1]],
    outputs: [['Mesh', 0]],
  }],
  ['00000000-9061-4517-ae25-d44891f88351', {
    type: 'gh2MeshCounts', inputs: [['Mesh', 0]],
    outputs: [['Vertex Count', 0], ['Facet Count', 0], ['Edge Count', 0]],
  }],
  ['00000000-1d6f-45d3-b7d4-ee4e25f83f6e', {
    type: 'gh2MeshFacet', indexPort: 1, inputs: [['Mesh', 0], ['Facet Index', 0]],
    outputs: [['Facet', 0], ['Facet Normal', 0]],
  }],
  ['00000000-b8c0-4cd2-87cf-d21e27937897', {
    type: 'gh2MeshVertex', indexPort: 1, inputs: [['Mesh', 0], ['Vertex Index', 0]],
    outputs: [['Vertex Point', 0], ['Vertex Normal', 0], ['Vertex Colour', 0]],
  }],
  ['00000000-6d2b-410d-a583-a0e93be0ddba', {
    type: 'gh2VertexRoommates', indexPort: 1, inputs: [['Mesh', 0], ['Vertex Index', 0]],
    outputs: [['Roommate Indices', 1], ['Roommate Count', 0]],
  }],
  ['00000000-8dbc-42a8-98ac-d9a2c4ba1eb2', {
    type: 'gh2VertexFacets', indexPort: 1, inputs: [['Mesh', 0], ['Vertex Index', 0]],
    outputs: [['Direct Facets', 1], ['Indirect Facets', 1]],
  }],
])
export const gh2Types = new Map([...data, ...useful].map(([type, className, guid, name, plugin, library, inputs, outputs]) =>
  [guid, {type, className, guid, name, plugin, library, inputs, outputs}]))
