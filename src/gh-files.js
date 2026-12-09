import { randomGuid } from './compiled-legacy-math.js'
import { isCompiledSetGuid } from './compiled-set.js'
import { dateFromTicks } from './gh-date.js'
import { exoticDateGuid, isCompiledDateGuid } from './compiled-date.js'
// GH and GHX serialize the same GH_IO chunk and item tree. Public format reference:
// https://developer.rhino3d.com/api/gh1/type/gh-io.types.gh-types/
const archiveLimit = 96 * 1024 * 1024
const decoder = new TextDecoder('utf-8', { fatal: true })
const zeroId = '00000000-0000-0000-0000-000000000000'
const fileError = (message) => new Error(`Fitxer Grasshopper: ${message}`)

import { deflateSync } from 'three/addons/libs/fflate.module.js'
// The release has no profiles derived from compiled MathComponents.
const expressionProfiles = new Map()
const typedUnaryFunctions = new Set()
const nativeUnaryIntegerTypes = new Set(['a3371040-e552-4bc8-b0ff-10a840258e88','28124995-cf99-4298-b6f4-c75a8e379f18'])
import { acceptsListLayout, listPortProfile,listMatchMode,replaceNullGuid } from './gh-list-layout.js'
import {variableByGuid,variableProfile,collectVariableArchive,archivePortRecords,legacyMergeByGuid,collectLegacyMergeArchive} from './gh-variable-ports.js'
import { kangarooGuids } from './graph-kangaroo-ids.js'

const componentTypes = new Map(
  Object.entries({
    ...kangarooGuids,
    '08d45f16-c708-4ede-8fd3-b70a0a7abd8f': 'ghMeshFaceBoundariesLegacy',
    'ba2d8f57-0738-42b4-b5a5-fe4d853517eb': 'ghMeshParts',
    '2b9bf01d-5fe5-464c-b0b3-b469eb5f2efb': 'ghMeshEdges',
    '2a27f87c-61c5-47c2-a0b7-7863f31a3594': 'goldStretch',
    'c8cb6a5c-2ffd-4095-ba2a-5c35015e09e4': 'goldPopulateGeometry',
    '6b5812f5-bb36-4d74-97fc-5a1f2f77452d': 'goldPullCurve',
    '931e6030-ccb3-4a7b-a89a-99dcce8770cd': 'goldIntersectCurves',
    '902289da-28dc-454b-98d4-b8f8aa234516': 'goldPullPoint',
    '57b2184c-8931-4e70-9220-612ec5b3809a': 'goldPatch',
    'afbf2fe0-4965-48d2-8470-9e991540093b': 'goldMeshSplit',
    'ef6b26f4-f820-48d6-b0c5-85898ef8888b': 'goldSplitBrep',
    '20ef81e8-df15-4a0c-acf1-993a7607cafb': 'goldBrepCurve',
    '3eba04bc-00e8-416d-b58f-a3dc8b3e22e2': 'goldTrimBrep',
    '6eaffbb2-3392-441a-8556-2dc126aa8910': 'goldCullDuplicates',
    '9cacad37-b09f-4b54-b2b1-1ccdc2e3ffea': 'goldSporph',
    '904e4b56-484a-4814-b35f-aa4baf362117': 'goldIntersectBreps',
    'ba9bb57a-61cf-4207-a1c4-994e371ba4f9': 'goldVoronoi3D',
    '03f22640-ff80-484e-bb53-a4025c5faa07': 'goldSplitMultiple',
    '71506fa8-9bf0-432d-b897-b2e0c5ac316c': 'goldNetworkSurface',
    'f241e42e-8983-4ed3-b869-621c07630b00': 'goldSurfaceDimensions',
    '404f75ac-5594-4c48-ad8a-7d0f472bbf8a': 'goldPrincipalCurvature',
    '7db14002-c09c-4d7b-9f80-e4e2b00dfa1d': 'goldSplitSurface',
    '6fb21315-a032-400e-a80f-248687f5507f': 'goldFilletDistance',
    'a3f9f19e-3e6c-4ac7-97c3-946de32c3e8e': 'goldFitCurve',
    'c3d1f2b8-8596-4e8d-8861-c28ba8ffb4f4': 'goldFlipSurface',
    'be6636b2-2f1a-4d42-897b-fdef429b6f17': 'goldExtrudePoint',
    'c77a8b3b-c569-4d81-9b59-1c27299a1c45': 'goldFourPoint',
    '3dfb9a77-6e05-4016-9f20-94f78607d672': 'goldRotate3D',
    '139619d2-8b18-47b6-b3b9-bf4fec0d6eb1': 'goldTweenCurve',
    'c3249da4-3f8e-4400-833e-e4e984d28657': 'goldFlow',
    '62cc9684-6a39-422e-aefa-ed44643557b9': 'goldExtendCurve',
    '2956d989-3599-476f-bc92-1d847aff98b6': 'goldToPolyline',
    '15204c6d-bba8-403d-9e8f-6660ab8e0df5': 'goldMergeGroup',
    '42ad8dc1-b0c0-40df-91f5-2c46e589e6c2': 'goldSeam',
    'b6d7ba20-cf74-4191-a756-2216a36e30a7': 'goldRotateVector',
    '23862862-049a-40be-b558-2418aacbd916': 'goldDeArc',
    'cdee962f-4202-456b-a1b4-f3ed9aa0dc29': 'goldRevolution',
    '76f85ee4-5a88-4511-8ba7-30df07e50533': 'goldMeshSphereEx',
    'bb6666e7-d0f4-41ec-a257-df2371619f13': 'goldSweepOne',
    '69f3e5ee-4770-44b3-8851-ae10ae555398': 'goldPerpFrame',
    'cc14daa5-911a-4fcc-8b3b-1149bf7f2eeb': 'goldPointList',
    'c9785b8e-2f30-4f90-8ee3-cca710f82402': 'goldEntwine',
    'dcaa922d-5491-4826-9a22-5adefa139f43': 'goldTangentThree',
    '04887d01-504c-480e-b2a2-01ea19cc5922': 'goldTextSplit',
    'a7a41d0a-2188-4f7a-82cc-1a2c4e4ec850': 'goldLoft',
    '983c7600-980c-44da-bc53-c804067f667f': 'goldPerpFrames',
    'fab11c30-2d9c-4d15-ab3c-2289f1ae5c21': 'goldSolidDifference',
    '4f3147f4-9fcd-4a7e-be0e-b1841caa5f97': 'goldMeshDifference',
    '9fa1b081-b1c7-4a12-a163-0aa8da9ff6c4': 'goldArc3', // Arc 3Pt
    '2f407944-81c3-4062-a485-276454ec4b8c': 'goldFillet', // Fillet
    '9333c5b3-11f9-423c-bbb5-7e5156430219': 'goldRebuild', // Rebuild Curve
    '14cf43b6-5eb9-460f-899c-bdece732213a': 'goldBlendPt', // Blend Curve Pt
    '5909dbcb-4950-4ce4-9433-7cf9e62ee011': 'goldBlend', // Blend Curve
    'b7c12ed1-b09a-4e15-996f-3fa9f3f16b1c': 'goldCurvePlane', // Curve | Plane
    '06bfa260-f2c2-4b7c-a99b-0b754e76b67b': 'goldDot', // Define Text Dot
    '3092caf0-7cf9-4885-bcc0-e635d878832a': 'goldTrimRegion', // Trim with Region
    'c277f778-6fdf-4890-8f78-347efb23c406': 'goldPipe', // Pipe
    '26949c81-9b50-43b7-ac49-3203deb6eec7': 'goldTrimRegions', // Trim with Regions
    '84627490-0fb2-4498-8138-ad134ee4cb36': 'goldCurveCurve', // Curve | Curve
    '4fe828e8-fa95-4cc5-9a8c-c33856ecc783': 'goldBrepPlane', // Brep | Plane
  '60e7defa-8b21-4ee1-99aa-a9223d6134ff':'goldMeshBrep',
  '1b0ee096-cc76-4847-8941-04a9e256de76':'goldMeshSettings',
  '4bc9dbbf-fec8-4348-a3af-e33e7edc8e7b':'goldMeshJoin',
  '888f9c3c-f1e1-4344-94b0-5ee6a45aee11': 'goldPipeVariable',
  'dd8adea0-2aec-45eb-9709-4c061d055935': 'goldDefineLinearDimension',
  '1addcc85-b04e-46e6-bd4a-6f6c93bf7efd': 'goldJoinBreps',
  '4b87eb13-f87c-4ff1-ae0e-6c9f1f2aecbd': 'goldFilletEdge',
  '75164624-395a-4d24-b60b-6bf91cab0194': 'goldSweepTwo',
  'b648d933-ddea-4e75-834c-8f6f3793e311': 'goldCapHoles',
  '6e5de495-ba76-42d0-9985-a5c265e9aeca': 'goldRuledSurface',
  '962034e9-cc27-4394-afc4-5c16e3447cf9': 'goldExtrude',
  '5b850221-b527-4bd6-8c62-e94168cd6efa': 'goldMassAdd', // Mass Addition
  '2b2a4145-3dff-41d4-a8de-1ea9d29eef33': 'goldInterpolate', // Interpolate
  '2ad2a4d4-3de1-42f6-a4b8-f71835f35710': 'goldShatter', // Shatter
  'be52336f-a2e1-43b1-b5f5-178ba489508a': 'goldFitCircle', // Circle Fit
  '59aaebf8-6654-46b7-8386-89223c773978': 'goldSortAlong', // Sort Along Curve
  '269eaa85-9997-4d77-a9ba-4c58cb45c9d3': 'goldDiscontinuity', // Discontinuity
  '4beead95-8aa2-4613-8bb9-24758a0f5c4c': 'goldClosestBrep', // Brep Closest Point
  'e76040ec-3b91-41e1-8e00-c74c23b89391': 'goldAlignPlane', // Align Plane
  '439a55a5-2f9e-4f66-9de2-32f24fec2ef5': 'goldPlaneSurface', // Plane Surface
  '4a9e9a8e-0943-4438-b360-129c30f2bb0f': 'goldClosestSurface', // Surface Closest Point
  'f6f14b09-6497-4564-8403-09e4eb5a6b82': 'goldRotatePlane', // Rotate Plane
  '353b206e-bde5-4f02-a913-b3b8a977d4b9': 'goldEvalSurface', // Evaluate Surface
  'c73e1ed0-82a2-40b0-b4df-8f10e445d60b': 'goldFlipPlane', // Flip Plane
  '33bfc73c-19b2-480b-81e6-f3523a012ea6': 'goldFitPlane', // Plane Fit
  '224f7648-5956-4b26-80d9-8d771f3dfd5d': 'goldVolume',
  'd4bc9653-c770-4bee-a31d-d120cbb75b39': 'goldPlanar',
  'd6ba0398-70a7-46e7-a068-274486eb0acb': 'goldListen', // Value Listener
  '76eb5930-7b2b-4a11-839e-d3c00990af8b': 'goldAppearance', // Adjust Element Appearance
  '0e1bdb06-2fe7-4fbc-b194-15227efdc8a7': 'goldPosition', // Adjust Element Positioning
  'baf92e4a-c2ca-47d1-99c1-5e78631994d5': 'goldToggle', // Create Toggle
  '73b5e187-b35d-45bd-8495-9e06b429bc07': 'goldAdd', // Add Elements
  '14a1ee78-6536-43b2-b6d8-4b26a736f0a9': 'goldWindowProperties', // Set Window Properties
  '318dacd7-9073-4ede-b043-a0c132eb77e0': 'goldMD', // MD Slider
  'a9ec5ddf-0ed9-4c67-90ac-ae5586390f12': 'goldStatus', // Window Status
  'cc2b626f-6eff-4d08-9829-2877560693f4': 'goldEvaluate', // Evaluate
  'c77acc8a-fe64-43f0-9485-d23744f6152e': 'goldSlider', // Create Slider
  '30edb451-7870-4204-a6a3-e38745f42590': 'goldStack', // Create Stack
  '9a5b87d6-046e-4c33-9aca-5af2f7503047': 'goldButton', // Create Button
  '58aee14d-8214-4e76-8d51-3432cd30b3ac': 'goldCommand', // Create Rhino Command Button
  '106d7436-7223-454a-a2da-57ee118e6815': 'goldWindow', // Launch Transparent Window
  '772378d0-45f9-40a5-875a-8dff08bfe315': 'goldBake', // Bake Objects
  'e4292421-5ac9-4652-b400-7a42e5c0ef06': 'goldAttributes', // Define Object Attributes
  'a0188226-c749-43ff-8622-dc57dc76b339': 'goldLayer', // Define Layer
  'ac2bc2cb-70fb-4dd5-9c78-7e1ea97fe278': 'goldGeometry', // Geometry
  '81a69431-0aee-4b30-bb1b-131a8eeb2b7f': 'goldPick', // Create Rhino Pick Button
  'eaf93260-86b3-4ae7-82d2-58e683deae7b': 'goldTabs', // Tabbed View
  'de729e8e-4ff8-444a-8330-1fcfc70f1755': 'goldDirectory', // Directory Contents
  'eeafc956-268e-461d-8e73-ee05c6f72c01': 'goldFilter', // Stream Filter
  'f31d8d7a-7536-4ac8-9c96-fde6ecda4d0a': 'goldCluster', // Cluster
  '2e205f24-9279-47b2-b414-d06dcd0b21a7': 'goldArea', // Area
  '22990b1f-9be6-477c-ad89-f775cd347105': 'goldFlipCurve', // Flip Curve
  '4d2a06bd-4b0f-4c65-9ee0-4220e4c01703': 'scale', // Scale
  '8ec86459-bf01-4409-baee-174d0d2b13d0': 'goldData', // Data
  '11bbd48b-bb0a-4f1b-8167-fa297590390d': 'goldEnds', // End Points
  'b844ab20-b7ae-4a21-99d5-83c5666a7432': 'goldLabel', // Create Label
  'c75b62fa-0a33-4da7-a5bd-03fd0068fd93': 'goldLength', // Length
  '378d0690-9da0-4dd1-ab16-1d15246e7c22': 'goldOrient', // Orient
  '7f6a9d34-0470-4bb7-aadd-07496bcbe572': 'goldCurveFraction', // Point On Curve
  '919e146f-30ae-4aae-be34-4d72f555e7da': 'goldBrep', // Brep
  'a3c49442-c136-4553-9a0d-637d5fbf27d4': 'goldVisibility', // Hide/Show Element
  '3b220754-4114-4170-b6c3-b286b86ed524': 'goldTag', // Text Tag
  '3cec9da4-eb68-4063-9325-57850921a8b2': 'goldExpander', // Create Expander
  '3756c55f-95c3-442c-a027-6b3ab0455a94': 'goldMatch', // Match Text
  'fad344bc-09b1-4855-a2e6-437ef5715fe3': 'yzPlane', // YZ Plane
  '8a270d94-fbd4-49f0-8cfe-5fb43ce85bee': 'goldSetExpander', // Set Expander
  '290f418a-65ee-406a-a9d0-35699815b512': 'goldScaleNU', // Scale NU
  '71fcc052-6add-4d70-8d97-cfb37ea9d169': 'goldGate', // Stream Gate
  '3ac8e589-37f5-477d-aa61-6699702c5728': 'goldRotateAxis', // Rotate Axis
  '3ede854e-c753-40eb-84cb-b48008f14fd4': 'goldText', // Text
  'a3371040-e552-4bc8-b0ff-10a840258e88': 'negative', // Negative
  'd8332545-21b2-4716-96e3-8559a9876e17': 'dispatch', // Dispatch
  '2013e425-8713-42e2-a661-b57e78840337': 'goldConcat', // Concatenate
  '07b9d48c-bfc5-4f49-a449-50ffe4e6d4c7': 'goldSetLabel', // Set Label Contents
  '501aecbb-c191-4d13-83d6-7ee32445ac50': 'goldCullIndex', // Cull Index
  'afb96615-c59a-45c9-9cac-e27acb1c7ca0': 'goldExplode', // Explode
  'd114323a-e6ee-4164-946b-e4ca0ce15efa': 'goldCircleNormal', // Circle CNR
  '874eebe7-835b-4f4f-9811-97e031c41597': 'goldGroup', // Group
  'fc6ae741-ecd1-432f-abb4-36b3f439c6f5': 'goldDropdown', // Create Pulldown Menu
  '8cc3a196-f6a0-49ea-9ed9-0cb343a3ae64': 'xzPlane', // XZ Plane
  '6b021f56-b194-4210-b9a1-6cef3b7d0848': 'goldEvalLength', // Evaluate Length
  'd98497d6-c164-4499-aedb-78d04c09eba4': 'goldSetList', // Set List Contents
  'ccc7b468-e743-4049-891f-299432545898': 'goldMiddle', // Curve Middle
  '8d372bdc-9800-45e9-8a26-6e33c5253e21': 'goldDeBrep', // Deconstruct Brep
  '0148a65d-6f42-414a-9db7-9a9b2eb78437': 'goldEdges', // Brep Edges
  'db7d83b1-2898-4ef9-9be5-4e94b4e2048d': 'goldDeBox', // Deconstruct Box
  '3a710c1e-1809-4e19-8c15-82adce31cd62': 'goldBranch', // Tree Branch
  '575660b1-8c79-4b8d-9222-7ab4a6ddb359': 'goldRect2Pt', // Rectangle 2Pt
  '323f3245-af49-4489-8677-7a2c73664077': 'goldClosed', // Closed
  'cfb6b17f-ca82-4f5d-b604-d4f69f569de3': 'goldPlaneNormal', // Plane Normal
  '75eec078-a905-47a1-b0d2-0934182b1e3d': 'goldPlaneOrigin', // Plane Origin
  '0a6b8a40-57a4-4d8d-9f09-f34869655d1e': 'goldWindow', // Launch Window
  'a45f59c8-11c1-4ea7-9e10-847061b80d75': 'goldUngroup', // Ungroup
  '4e86ba36-05e2-4cc0-a0f5-3ad57c91f04e': 'goldSortPoints', // Sort Points
  '41dd7ba9-1f53-49d9-af42-a9270b0e9454': 'goldGetGeometry', // Get Geometry
  '997704ba-c1d3-4262-9090-927c81347ce6': 'goldGetPoint', // Get Point
  'b2dc090f-b022-4264-8889-87e22979336e': 'goldMeshEval', // Mesh Eval
  'a559fee2-4b76-4370-8042-c7440cd75049': 'goldMeshClosest', // Mesh Closest Point
  'fc6979e4-7e91-4508-8e05-37c680779751': 'goldEvalCurve', // Evaluate Curve
  '5958a658-20c2-4a2b-86ba-4d1b81bf5348': 'goldHSV', // Colour HSV
  '2dddb05e-5503-4506-8f9e-5c0f4c35f8b0': 'goldList', // Create List Box
  '99bee19d-588c-41a0-b9b9-1d00fb03ea1a': 'goldTreeStats', // Tree Statistics
  'cec16c67-7b8b-41f7-a5a5-f675177e524b': 'goldSortText', // Sort Text
  'a45d68b3-c299-4b17-bdae-7975f216cec6': 'goldHSL', // Colour HSL
  'bc3e379e-7206-4e7b-b63a-ff61f4b38a3e': 'constructPlane', // Construct Plane
  '429cbba9-55ee-4e84-98ea-876c44db879a': 'goldSubcurve', // Sub Curve
  '66d2a68e-2f1d-43d2-a53b-c6a4d17e627b': 'goldControlPolygon', // Control Polygon
  '7b36b876-9451-46f5-8220-a200d969cc66': 'goldGetNumber', // Get Number
  '11e95a7b-1e2c-4b66-bd95-fcad51f8662a': 'goldVectorPreview', // Vector Display Ex
  'b0851fc0-ab55-47d8-bdda-cc6306a40176': 'goldGroupParam', // Group
  '3cd2949b-4ea8-4ffb-a70c-5c380f9f46ea': 'deconstructPlane', // Deconstruct Plane
  '6e21dbe5-ecb8-4530-8a22-7cd713cf40d5': 'goldChecklist', // Create Checklist
  '11a5a354-fc1b-4cea-894a-bbeb71a23db5': 'goldSetChecklist', // Set Checklist Contents
  '16ef3e75-e315-4899-b531-d3166b42dac9': 'goldVector', // Vector
  'd2d2a900-780c-4d58-9a35-1f9d8d35df6f': 'cosine', // Cosine
  '7663efbb-d9b8-4c6a-a0da-c3750a7bbe77': 'sine', // Sine
  'aa333235-5922-424c-9002-1e0b866a854b': 'goldPointOrient', // Point Oriented
  '0d2ccfb3-9d41-4759-9452-da6a522c3eaa': 'pi', // Pi
  '088f694c-6b70-4baf-afe4-5bfd46526d6f': 'goldLabel', // Create Text Block
  'a1e21ba0-2f60-41df-bb5a-619802c5af9a': 'goldSetLabel', // Set TextBlock Contents
  '448de216-3a12-43cf-a135-e3bfafc87744': 'input', // Cluster input hook
  'a4b285fe-2e13-4204-b65c-189aa6704da5': 'output', // Cluster output hook
    '00027467-0d24-4fa7-b178-8dc0ac5f42ec': 'valueList',
    '57da07bd-ecab-415d-9d86-af36d7073abc': 'slider',
    'bcac2747-348b-4edd-ae1f-77a782cebbdd': 'slider', // Control Knob
    '33bcf975-a0b2-4b54-99fd-585c893b9e88': 'number', // Digit Scroller
    '3e8ca6be-fda8-4aaf-b5c0-3c54c8bb7312': 'number',
    '59e0b89a-e487-49f8-bab8-b5bab16be14c': 'panel',
    'c552a431-af5b-46a9-a8a4-0fcbc27ef596': 'group',
    '7f5c6c55-f846-4a08-9c9a-cfdc285cc6fe': 'scribble',
    'b6236720-8d88-4289-93c3-ac4c99f9b97b': 'relay',
    'fbac3e32-f100-4292-8692-77240a42fd1a': 'pointParam', // Floating Point parameter
    'd5967b9f-e8ee-436b-a8ad-29fdcecf32d5': 'curveParam', // Floating Curve parameter
    '8529dbdf-9b6f-42e9-8e1f-c7a2bde56a70': 'lineParam', // Floating Line parameter
    'd1028c72-ff86-4057-9eb0-36c687a4d98c': 'relay', // Floating Circle parameter
    'c9482db6-bea9-448d-98ff-fed6d69a8efc': 'relay', // Floating Box parameter
    '1e936df3-0eea-4246-8549-514cb8862b7a': 'goldMeshParam', // Floating Mesh parameter
    'deaf8653-5528-4286-807c-3de8b8dad781': 'goldSurfaceParam', // Floating Surface parameter
    '3581f42a-9592-4549-bd6b-1c0fc39d067b': 'pointXYZ',
    '56b92eab-d121-43f7-94d3-6cd8f0ddead8': 'vectorXYZ',
    '4c4e56eb-2f04-43f9-95a3-cc46a14f495a': 'line',
    '807b86e3-be8d-4970-92b5-f8cdcb45b06b': 'circle',
    'd93100b6-d50b-40b2-831a-814659dc38e3': 'rectangle',
    '2a43ef96-8f87-4892-8b94-237a47e8d3cf': 'box2pt',
    'dabc854d-f50e-408a-b001-d043c7de151d': 'sphere',
    '0373008a-80ee-45be-887d-ab5a244afc29': 'cylinder',
    '71b5b089-500a-4ea6-81c5-2f960441a0e8': 'polyline',
    '93b8e93d-f932-402c-b435-84be04d87666': 'distance',
    'e9eb1dcf-92f6-4d4d-84ae-96222d60f56b': 'move',
    'e64c5fb1-845c-4ab1-8911-5f338516ba67': 'series',
    '9445ca40-cc73-4861-a455-146308676855': 'range',
    'a0d62394-a118-422d-abb3-6af115c75b25': 'addition',
    '9c007a04-d0d9-48e4-9da3-9ba142bc4d46': 'subtraction',
    'ce46b74e-00c9-43c4-805a-193b69ea4a11': 'multiply',
    '9c85271f-89fa-4e9f-9f4a-d75802120ccc': 'division',
    '758d91a0-4aec-47f8-9671-16739a8a2c5d': 'format',
    '9c53bac0-ba66-40bd-8154-ce9829b9db1a': 'colourSwatch',
    '203a91c3-287a-43b6-a9c5-ebb96240a650': 'colour',
    '0a1331c8-c58d-4b3f-a886-47051532e35e': 'splitAHSL',
    '8adbf481-7589-4a40-b490-006531ea001d': 'meshPlane',
    'edcf10e1-02a0-48a4-ae2d-70c50d903dc8': 'meshSpray',
    '4c619bc9-39fd-4717-82a6-1e07ea237bbe': 'lineSDL',
    'dde71aef-d6ed-40a6-af98-6b0673983c82': 'nurbsCurve',
    '2162e72e-72fc-4bf8-9459-d4d82fa8aa14': 'divideCurve',
    '2dc44b22-b1dd-460a-a704-6462d6e91096': 'curveClosestPoint',
    '0bb3d234-9097-45db-9998-621639c87d3b': 'boundingBox',
    'a10e8cdf-7c7a-4aac-aa70-ddb7010ab231': 'boxCorners',
    '3a0c7bda-3d22-4588-8bab-03f57a52a6ea': 'planeOffset',
    '47886835-e3ff-4516-a3ed-1b419f055464': 'circle3pt',
    '5a41528b-12b9-40dc-a3f2-842034d267c4': 'textTag3d',
    'e1905a16-da43-4705-bd65-41d34328c4e6': 'barGraph',
    '2b69bf71-4e69-43aa-b7be-4f6ce7e45bef': 'quickGraph',
    'f44b92b0-3b5b-493a-86f4-fd7408c3daf3': 'bounds',
    '2fcc2743-8339-4cdf-a046-a1f17439191d': 'remapNumbers',
    '008e9a6f-478a-4813-8c8a-546273bc3a6b': 'cullPattern',
    '41aa4112-9c9b-42f4-847e-503b9d90e4c7': 'flipMatrix',
    '125dc122-8544-4617-945e-bb9a0c101c50': 'hexagonal',
    'a72b0bd3-c7a7-458e-875d-09ae1624638c': 'pointInCurve',
    '1a38d325-98de-455c-93f1-bca431bc1243': 'offsetCurve',
    'ed0742f9-6647-4d95-9dfd-9ad17080ae9c': 'brepLine',
    'bc984576-7aa6-491f-a91d-e444c33675a7': 'graphMapper',
    'f12daa2f-4fd5-48c1-8ac3-5dea476912ca': 'mirror',
    '23285717-156c-468f-a691-b242488c06a6': 'projectPlane',
    '9d2583dd-6cf5-497c-8c40-c9a290598396': 'arcSED',
    '8073a420-6bec-49e3-9b18-367f6fd76ac3': 'joinCurves',
    '9df5e896-552d-4c8c-b9ca-4fc147ffa022': 'expression',
    '537b0419-bbc2-4ff4-bf08-afe526367b2c': 'customPreview',
    'e168ff6b-e5c0-48f1-b831-f6996bf3b459': 'interpolateData',
    '6da9f120-3ad0-4b6e-9fe0-f8cde3a649b7': 'gradient',
    '2e3ab970-8545-46bb-836c-1c11e5610bce': 'integer',
    'a8b97322-2d53-47cd-905e-b932c3ccd74e': 'ghButton',
    '2e78987b-9dfb-42a2-8b76-3923ac8bd91a': 'boolean',
    'cb95db89-6165-43b6-9c41-5702bc5bf137': 'boolean',
    '1817fd29-20ae-4503-b542-f0fb651e67d7': 'listLength',
    '59daf374-bc21-4a5e-8282-5504fb7ae9ae': 'listItem',
    '7986486c-621a-48fb-8f27-a28a22c91cc9': 'average',
    '6f93d366-919f-4dda-a35e-ba03dd62799b': 'sortList',
    '3cadddef-1e2b-4c09-9390-0e8f78f7609f': 'merge',
    '87e1d9ef-088b-4d30-9dda-8a7448a17329': 'graft',
    'd1a28e95-cf96-4936-bf34-8bf142d731bf': 'domain',
    '825ea536-aebb-41e9-af32-8baeb2ecb590': 'deconstructDomain',
    '934ede4a-924a-4973-bb05-0dc4b36fae75': 'vector2Pt',
    '6ec39468-dae7-4ffa-a766-f2ab22a2c62e': 'amplitude',
    '79f9fbb3-8f1d-4d9a-88a9-f7961b1012cd': 'unitX',
    'd3d195ea-2d59-4ffa-90b1-8b7ff3369f69': 'unitY',
    '9103c240-a6a9-4223-9b42-dbd19bf38e2b': 'unitZ',
    '17b7152b-d30d-4d50-b9ef-c9fe25576fc2': 'xyPlane',
    'b7798b74-037e-4f0c-8ac7-dc1043d093e0': 'rotate',
    'a4cd2751-414d-42ec-8916-476ebf62d7fe': 'radians',
  }),
)

const valueShapes = new Map([
  [30, ['i32', 2]],
  [31, ['f32', 2]],
  [32, ['i32', 2]],
  [33, ['f32', 2]],
  [34, ['i32', 4]],
  [35, ['f32', 4]],
  [50, ['f64', 2]],
  [51, ['f64', 3]],
  [52, ['f64', 4]],
  [60, ['f64', 2]],
  [61, ['f64', 4]],
  [70, ['f64', 6]],
  [71, ['f64', 6]],
  [72, ['f64', 9]],
  [80, ['i32', 3]],
])

class BinaryReader {
  constructor(bytes, retain = false) {
    this.retain = retain
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.at = 0
  }
  take(size) {
    if (!Number.isSafeInteger(size) || size < 0 || size > this.bytes.length - this.at)
      throw fileError('bloc binari truncat o de mida incorrecta')
    const position = this.at
    this.at += size
    return position
  }
  u8() {
    return this.view.getUint8(this.take(1))
  }
  i32() {
    return this.view.getInt32(this.take(4), true)
  }
  u32() {
    return this.view.getUint32(this.take(4), true)
  }
  f32() {
    return this.view.getFloat32(this.take(4), true)
  }
  f64() {
    return this.view.getFloat64(this.take(8), true)
  }
  count() {
    const count = this.i32()
    if (count < 0 || count > this.bytes.length - this.at) throw fileError('recompte binari incorrecte')
    return count
  }
  string() {
    let size = 0
    for (let place = 0; place < 5; place++) {
      const byte = this.u8()
      size += (byte & 127) * 128 ** place
      if (byte < 128) {
        const start = this.take(size)
        return decoder.decode(this.bytes.subarray(start, this.at))
      }
    }
    throw fileError('longitud de text incorrecta')
  }
  guid() {
    const at = this.take(16)
    const hex = (order) => order.map((i) => this.bytes[at + i].toString(16).padStart(2, '0')).join('')
    return [
      [3, 2, 1, 0],
      [5, 4],
      [7, 6],
      [8, 9],
      [10, 11, 12, 13, 14, 15],
    ]
      .map(hex)
      .join('-')
  }
  value(type) {
    const shape = valueShapes.get(type)
    if (shape) return Array.from({ length: shape[1] }, () => this[shape[0]]())
    switch (type) {
      case 1:
        return this.u8() !== 0
      case 2:
        return this.u8()
      case 3:
        return this.i32()
      case 4:
      case 8:
        return String(this.view.getBigInt64(this.take(8), true))
      case 5:
        return this.f32()
      case 6:
        return this.f64()
      case 7: {
        const lo = this.u32(),
          mid = this.u32(),
          hi = this.u32(),
          flags = this.u32()
        const mantissa = BigInt(lo) | (BigInt(mid) << 32n) | (BigInt(hi) << 64n)
        return (Number(mantissa) / 10 ** ((flags >>> 16) & 255)) * (flags >>> 31 ? -1 : 1)
      }
      case 9:
        return this.guid()
      case 10:
        return this.string()
      case 20:
      case 37: {
        // Embedded geometry and preview bitmaps are length-prefixed.
        const size = this.count()
        const from = this.take(size)
        return type === 20 ? this.bytes.subarray(from, from + size) : null
      }
      case 21: {
        const count = this.count()
        if (count > (this.bytes.length - this.at) / 8) throw fileError('vector numèric truncat')
        return Array.from({ length: count }, () => this.f64())
      }
      case 36: {
        const b = this.u8(),
          g = this.u8(),
          r = this.u8(),
          a = this.u8()
        return { kind: 'colour', r, g, b, a }
      }
      default:
        throw fileError(`tipus d’element binari desconegut (${type})`)
    }
  }
  chunk(depth = 0) {
    if (depth > 192) throw fileError('arbre de dades massa profund')
    const name = this.string(),
      index = this.i32()
    const itemCount = this.count(),
      chunkCount = this.count()
    const items = [],
      chunks = []
    for (let i = 0; i < itemCount; i++) {
      const name = this.string(),
        index = this.i32(),
        type = this.i32()
      const start = this.at
      const item = { name, index, type, value: this.value(type) }
      if (this.retain) item.raw = this.bytes.subarray(start, this.at)
      items.push(item)
    }
    for (let i = 0; i < chunkCount; i++) chunks.push(this.chunk(depth + 1))
    return { name, index, items, chunks }
  }
}

function elementChildren(element, tag) {
  if (!element) return []
  return Array.from(element.childNodes).filter(
    (el) => el.nodeType === 1 && (!tag || el.localName.toLowerCase() === tag),
  )
}
function xmlValue(element, type) {
  const parts = elementChildren(element)
  const raw = element.textContent || ''
  if (type === 10) return raw
  if (type === 9) return raw.trim().replace(/[{}]/g, '').toLowerCase()
  if (type === 1) return raw.trim().toLowerCase() === 'true'
  if (type === 20 && element.getAttribute('name') === 'ON_Data') {
    const encoded = raw.replace(/\s/g, '')
    if (encoded.length > archiveLimit * 1.4) throw fileError('geometria incrustada massa gran')
    try {
      return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    } catch {
      return null
    }
  }
  if (type === 20 || type === 37) return null
  if (type === 36) {
    const [a, r, g, b] = raw.trim().split(';').map(Number)
    return { kind: 'colour', r, g, b, a }
  }
  if (parts.length) {
    // GH_IO composites can store coordinates flat or in nested interval/point elements.
    return Array.from(element.getElementsByTagName('*'))
      .filter((el) => !elementChildren(el).length)
      .map((el) => Number(el.textContent.trim()))
  }
  if ([2, 3, 5, 6, 7].includes(type) && raw.trim() !== '') return Number(raw.trim())
  return raw.trim()
}
function xmlChunk(element, depth = 0, retain = false) {
  if (depth > 192) throw fileError('arbre XML massa profund')
  const name = element.getAttribute('name') || element.localName
  const index = (el) => (el.hasAttribute('index') ? Number(el.getAttribute('index')) : -1)
  const items = elementChildren(elementChildren(element, 'items')[0], 'item').map((el) => {
    const type = Number(el.getAttribute('type_code'))
    return { name: el.getAttribute('name') || '', index: index(el), type, value: xmlValue(el, type), ...(retain && { element: el }) }
  })
  const children = elementChildren(elementChildren(element, 'chunks')[0], 'chunk')
  return { name, index: index(element), items, chunks: children.map((el) => xmlChunk(el, depth + 1, retain)), ...(retain && { element }) }
}
function parseXml(source, retain = false) {
  if (source.length > archiveLimit) throw fileError('el document XML supera el límit de lectura')
  if (/<!DOCTYPE\b/i.test(source)) throw fileError('el format GHX no admet declaracions DOCTYPE')
  const doc = new DOMParser().parseFromString(source, 'application/xml')
  if (
    doc.getElementsByTagName('parsererror').length ||
    doc.documentElement?.localName.toLowerCase() !== 'archive'
  )
    throw fileError('el document no és un arxiu GHX XML vàlid')
  return xmlChunk(doc.documentElement, 0, retain)
}
function xmlText(bytes) {
  if ((bytes[0] === 255 && bytes[1] === 254) || (bytes[0] === 60 && bytes[1] === 0))
    return new TextDecoder('utf-16le').decode(bytes)
  if ((bytes[0] === 254 && bytes[1] === 255) || (bytes[0] === 0 && bytes[1] === 60))
    return new TextDecoder('utf-16be').decode(bytes)
  let i = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0
  while ([9, 10, 13, 32].includes(bytes[i])) i++
  return bytes[i] === 60 ? decoder.decode(bytes) : null
}
async function inflate(bytes) {
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const reader = stream.getReader()
    const chunks = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > archiveLimit) {
        await reader.cancel()
        throw fileError('l’arxiu descomprimit supera el límit de lectura')
      }
      chunks.push(value)
    }
    const result = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      result.set(chunk, offset)
      offset += chunk.length
    }
    return result
  } catch (error) {
    if (String(error.message).startsWith('Fitxer Grasshopper')) throw error
    throw fileError('no s’ha pogut descomprimir el fitxer .gh')
  }
}
const child = (node, name) => node?.chunks.find((c) => c.name.toLowerCase() === name.toLowerCase())
const children = (node, name) =>
  (node?.chunks || [])
    .filter((c) => c.name.toLowerCase() === name.toLowerCase())
    .sort((a, b) => a.index - b.index)
const values = (node, name) =>
  (node?.items || [])
    .filter((i) => i.name.toLowerCase() === name.toLowerCase())
    .sort((a, b) => a.index - b.index)
    .map((i) => i.value)
const value = (node, name) => values(node, name)[0]
const domain = (a) => ({ kind: 'domain', min: a[0], max: a[1] })
const plane = (a) => ({
  kind: 'plane',
  origin: a.slice(0, 3),
  xAxis: a.slice(3, 6),
  yAxis: a.slice(6, 9),
})
const unavailable = (message) => ({ kind: 'unavailable', reason: message })
// A model shape uses local construction-plane axes, whereas a GH input accepts named GH axes.
function modelPlane(coords) {
  const { origin, xAxis: x, yAxis: y } = plane(coords)
  return {
    kind: 'plane',
    origin,
    x,
    y,
    n: [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]],
  }
}

// GH1 carries openNURBS geometry in a compressed record containing four data fields.
// Read these primitive fields directly. Construction of geometry belongs to the local model kernel.
function readGeometryRecord(bytes) {
  const r = new BinaryReader(bytes)
  const expect = (v, target) => {
    if (v !== target) throw Error('format de geometria incrustada no reconegut')
  }
  expect(r.u8(), 0)
  const rootId = r.i32()
  expect(r.i32(), -1)
  expect(r.i32(), 1)
  expect(r.i32(), 0)
  expect(r.u8(), 12)
  const library = r.i32()
  if (!/^RhinoCommon(?:,|$)/.test(r.string())) throw Error('biblioteca de geometria desconeguda')
  expect(r.u8(), 5)
  expect(r.i32(), rootId)
  const typeName = r.string()
  if (!/^Rhino\.Geometry\.[A-Za-z0-9]+$/.test(typeName)) throw Error('tipus de geometria desconegut')
  expect(r.i32(), 4)
  for (const name of ['version', 'archive3dm', 'opennurbs', 'data']) expect(r.string(), name)
  for (const tag of [0, 0, 0, 7, 8, 8, 8, 2]) expect(r.u8(), tag)
  expect(r.i32(), library)
  const version = r.i32(),
    archive3dm = r.i32(),
    opennurbs = r.i32()
  expect(version, 10000)
  expect(r.u8(), 9)
  const dataId = r.i32()
  expect(r.u8(), 15)
  expect(r.i32(), dataId)
  const size = r.count()
  expect(r.u8(), 2)
  const start = r.take(size)
  expect(r.u8(), 11)
  if (bytes.subarray(r.at).some((b) => b !== 0))
    throw Error('dades addicionals de geometria no reconegudes')
  let binary = ''
  for (let i = start; i < start + size; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(start + size, i + 16384)))
  return {
    kind: 'shape',
    op: 'Native',
    args: [{ version, archive3dm, opennurbs, data: btoa(binary) }],
    typeName,
  }
}
async function decodeEmbedded(root) {
  let total = 0
  async function visit(chunk, depth = 0) {
    if (depth > 32) throw fileError('massa nivells interns a la definició')
    const cluster = value(chunk, 'ClusterDocument')
    if (cluster instanceof Uint8Array) {
      try {
        const payload = await inflate(cluster)
        total += payload.length
        if (total > archiveLimit) throw fileError('els clústers superen el límit de lectura')
        const document = await readBinary(payload, 'Document')
        await visit(document, depth + 1)
        chunk.cluster = extractGraph(document)
      } catch (e) {
        if (total > archiveLimit) throw e
        chunk.clusterIssue = 'Document intern de clúster inaccessible: ' + e.message
      }
    }
    for (const item of chunk.items)
      if (item.name === 'ON_Data' && item.value instanceof Uint8Array) {
        try {
          const plain = await inflate(item.value)
          total += plain.length
          if (total > archiveLimit)
            throw fileError('el conjunt de geometria incrustada supera el límit de lectura')
          item.value = readGeometryRecord(plain)
        } catch (e) {
          if (total > archiveLimit) throw e
          item.value = { kind: 'unavailable', reason: 'geometria incrustada no admesa' }
        }
      }
    for (const child of chunk.chunks) await visit(child, depth)
  }
  await visit(root)
  return root
}
function literal(node) {
  const ref = value(node, 'RefID')
  if (ref && ref !== zeroId) return unavailable(`referència a l’objecte Rhino ${ref}`)
  const path = value(node, 'path')
  if (typeof path === 'string' && /^\{(?:-?\d+(?:;-?\d+)*)?\}$/.test(path))
    return {kind:'ghPath',path:path.slice(1,-1).split(';').filter(Boolean).map(Number)}
  if (value(node,'real') !== undefined && value(node,'imaginary') !== undefined)
    return {kind:'complex',real:value(node,'real'),imag:value(node,'imaginary')}
  const datetime = value(node, 'datetime')
  if (typeof datetime==='string' && /^\d{1,19}$/.test(datetime)) {
    try { return dateFromTicks(BigInt(datetime)) } catch { return unavailable('data persistent fora de rang') }
  }
  const embedded = value(node, 'ON_Data')
  if (embedded?.kind) return embedded
  if (value(node, 'LoftType') !== undefined) {
    const names = ['Adjust', 'Closed', 'LoftEnds', 'LoftSimp', 'LoftType', 'Rebuild', 'Refit']
    return {kind: 'goldLoftOptions', ...Object.fromEntries(names.map(name => [name, value(node, name)]))}
  }
  const p = value(node, 'Plane'),
    size = value(node, 'Size')
  const diffuse = value(node, 'diffuse')
  if (diffuse)
    return {
      kind: 'material',
      diffuse,
      specular: value(node, 'specular'),
      emission: value(node, 'emission'),
      shine: value(node, 'shine'),
      transparency: value(node, 'transparency'),
    }
  if (p && value(node, 'Radius') !== undefined)
    return {
      kind: 'shape',
      op: 'Circle',
      args: [p.slice(0, 3), value(node, 'Radius')],
      plane: modelPlane(p),
    }
  if (p && value(node, 'Z') && value(node, 'X') && value(node, 'Y'))
    return {
      kind: 'shape',
      op: 'DomainBox',
      args: ['X', 'Y', 'Z'].map((n) => value(node, n)),
      plane: modelPlane(p),
    }
  if (p && size) return { kind: 'rectangle', plane: plane(p), x: domain(size), y: domain(size.slice(2)) }
  if (p && node.items.some((i) => !['plane', 'refid', 'typename'].includes(i.name.toLowerCase())))
    return unavailable('geometria composta sense conversió')
  if (p) return plane(p)
  const segment = value(node, 'Line')
  if (Array.isArray(segment) && segment.length === 6) return {kind:'shape',op:'Line',args:[segment.slice(0,3),segment.slice(3)]}
  const pt = value(node, 'Coordinate'),
    vector = value(node, 'Vector'),
    iv = value(node, 'Interval')
  if (pt) return { kind: 'point', p: pt }
  if (value(node,'TypeName')==='Grasshopper.Kernel.Types.GH_Point' && !ref)
    return {kind:'invalidDatum',type:'point',reason:'Point is equal to the Point3d.Unset constant.'}
  if (vector) return { kind: 'vector', v: vector }
  if (iv) return domain(iv)
  for (const name of ['Number', 'Boolean', 'String', 'Text', 'Colour', 'Color', 'LCID']) {
    const found = value(node, name)
    if (found !== undefined) return found
  }
  return unavailable(node.items.map((i) => i.name).join(', ') || 'valor no reconegut')
}
function persistent(container, warn, context) {
  const tree = child(container, 'PersistentData')
  if (!tree) return undefined
  const branches = children(tree, 'Branch').map((branch) => {
    const raw = value(branch, 'Path') || '{0}'
    if (!/^\{(?:\d+(?:;\d+)*)?\}$/.test(raw)) throw fileError(`camí de branca incorrecte (${raw})`)
    const path = raw.slice(1, -1).split(';').filter(Boolean).map(Number)
    const sourceItems = children(branch, 'Item')
    const count = value(branch, 'Count') ?? sourceItems.length
    if (!Number.isInteger(count) || count < 0 || count > 150000)
      throw fileError('recompte de dades persistents incorrecte')
    const items = Array(count).fill(null)
    for (const item of sourceItems) {
      if (item.index < 0 || item.index >= count) throw fileError('índex de dada persistent incorrecte')
      const v = literal(item)
      if (v?.kind === 'unavailable') warn(`${context}: ${v.reason}.`)
      items[item.index] = v
    }
    return { path, items }
  })
  if (branches.length === 1 && branches[0].items.length === 1 && String(branches[0].path) === '0')
    return branches[0].items[0]
  return { branches }
}
function listLiteral(expression) {
  const raw = String(expression).trim()
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) && Number.isFinite(Number(raw)))
    return Number(raw)
  if (/^(true|false)$/i.test(raw)) return raw.toLowerCase() === 'true'
  if (/^"(?:[^"]|"")*"$/.test(raw)) return raw.slice(1, -1).replaceAll('""', '"')
  return unavailable('expressió de llista sense conversió')
}

function makeParams(type, c, componentGuid, warn, name) {
  const params = { name, componentGuid, nickname: value(c, 'NickName') || '' }
  if (componentGuid===randomGuid) params.ghRandomIntegers=value(child(c,'ValueTable'),'Integers')===true
  if (componentGuid===exoticDateGuid) params.ghCalendar = value(c,'Calendar') ?? 0
  if (type === 'goldEntwine') params.flattenInputs = value(c,'FlattenInputs') ?? true
  if (type === 'goldCullDuplicates') params.cullMode = value(c,'CullMode') ?? 1
  if (type === 'goldTweenCurve') params.blendType = value(c,'BlendType') ?? 0
  if (type === 'goldMD') {
    params.md = { coord: value(c, 'slider_value'), mode: value(c, 'SliderMode'),
      domains: ['x_domain','y_domain','z_domain'].map((k) => value(c,k)) }
  }
  if (type === 'goldCurveFraction') params.fraction = value(c, 'parameter') ?? 0.5
  if (['goldGetGeometry','goldGetPoint','goldGetNumber'].includes(type))
    params.prompt = { label: value(c,'Prompt') || params.nickname, min: value(c,'AtLeast') ?? 1, max: value(c,'AtMost') ?? 1, filter: value(c,'Filter'), realtime:value(c,'Realtime')===true }
  const slider = child(c, 'Slider'),
    dial = child(c, 'DialData'),
    scroller = child(c, 'Scroller')
  if (slider) {
    const mode = value(slider, 'Interval') ?? 0
    params.min = value(slider, 'Min')
    params.max = value(slider, 'Max')
    params.value = value(slider, 'Value')
    const digits = value(slider, 'Digits') ?? 3
    params.step = mode === 0 ? Number('1e-' + digits) : mode === 1 ? 1 : 2
    params.interval = mode
    if (value(slider, 'SnapCount') > 0) params.sliderSnapCount = value(slider, 'SnapCount')
    const expression = value(slider, 'Expression')
    if (expression) {
      params.sliderExpression = expression
      // The native slider rounds its expression result to its own precision. A positive
      // integral gain and an aligned offset preserve a uniform output grid after rounding.
      const number = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?'
      const affine = new RegExp(
        '^\\s*(' + number + ')\\s*\\+\\s*x\\s*\\*\\s*(' + number + ')\\s*$',
        'i',
      ).exec(expression)
      const offset = Number(affine?.[1]),
        factor = Number(affine?.[2])
      const precision = mode === 1 ? 0 : digits
      const aligned = (n) => Math.abs(n - Math.round(n)) <= Math.max(1, Math.abs(n)) * Number.EPSILON * 8
      if (
        [0, 1].includes(mode) &&
        Number.isInteger(precision) &&
        precision >= 0 &&
        precision <= 8 &&
        Number.isSafeInteger(factor) &&
        factor > 0 &&
        aligned(offset / params.step) &&
        [params.min, params.max, params.value].every((n) => Number.isFinite(offset + n * factor))
      ) {
        const decimal = (n) => Number(n.toFixed(precision))
        params.min = decimal(offset + params.min * factor)
        params.max = decimal(offset + params.max * factor)
        params.value = decimal(offset + params.value * factor)
        params.step = decimal(params.step * factor)
      } else params.unavailableSliderExpression = true
    }
    if (value(slider, 'SnapCount') > 0) params.snapCount = value(slider, 'SnapCount')
  } else if (dial) {
    params.min = value(dial, 'Minimum')
    params.max = value(dial, 'Maximum')
    params.value = value(dial, 'Value')
    params.step = 10 ** -(value(dial, 'Decimals') ?? 2)
  } else if (scroller) params.value = value(scroller, 'Value')
  if (type === 'valueList') {
    params.listMode = value(c, 'ListMode') ?? 1
    params.options = children(c, 'ListItem').map((option) => {
      const name = value(option, 'Name') ?? '',
        expression = value(option, 'Expression') ?? ''
      const v = listLiteral(expression)
      if (v?.kind === 'unavailable') warn(`Opció ${name}: ${v.reason}.`)
      return { name, expression, value: v, selected: value(option, 'Selected') === true }
    })
    if (params.options.length !== (value(c, 'ListCount') ?? params.options.length))
      warn(`${name}: falten opcions de la llista.`)
  }
  if (type === 'brepLine') params.limitToFirst = value(c, 'LimitToFirst') ?? false
  if (componentGuid === '3a710c1e-1809-4e19-8c15-82adce31cd62') params.maintainPaths = value(c,'MaintainPaths') ?? true
  if (type === 'listItem' || componentGuid === '59daf374-bc21-4a5e-8282-5504fb7ae9ae') params.baseOutputIndex = value(c, 'BaseOutputIndex') ?? 0
  if (type === 'graphMapper') {
    const local = child(c, 'LocalGraph'),
      dom = child(local, 'Domain'),
      gr = child(local, 'Graph')
    params.mapper = {
      name: value(gr, 'container_name') || '',
      id: value(gr, 'container_id'),
      x: values(gr, 'cpx'),
      y: values(gr, 'cpy'),
      domain: ['x0', 'x1', 'y0', 'y1'].map((k) => value(dom, k)),
    }
    if (params.mapper.name !== 'Bezier')
      warn('Corba de mapatge sense implementació · ' + params.mapper.name)
  }
  if (type === 'barGraph') {
    params.barCount = value(c, 'BarCount') ?? 10
    params.barColor = value(c, 'BarColor')
  }
  if (type === 'quickGraph') params.sortOrder = value(c, 'SortOrder') ?? 0
  if (type === 'colourSwatch') params.value = value(c, 'SwatchColor')
  if (type === 'panel') {
    params.value = value(c, 'UserText') ?? ''
    const multiline = value(child(c,'PanelProperties'),'Multiline') ?? value(c,'Multiline')
    if (multiline === false) params.panelLines = true
  }
  if (type === 'scribble') params.value = value(c, 'Text') ?? ''
  if (type === 'group') {
    params.value = params.nickname
    params.members = values(c, 'ID')
    params.colour = value(c, 'Colour')
  }
  if (type === 'meshSpray' || value(c, 'SprayMode') !== undefined)
    params.sprayMode = value(c, 'SprayMode') ?? 11
  if (type === 'boundingBox') {
    const readUnion = (section) => {
      const direct = value(section, 'UnionBox')
      if (typeof direct === 'boolean') return direct
      if (
        (value(section, 'Key') === 'UnionBox' || value(section, 'Name') === 'UnionBox') &&
        typeof value(section, 'Value') === 'boolean'
      )
        return value(section, 'Value')
      for (const sub of section.chunks) {
        const result = readUnion(sub)
        if (result !== undefined) return result
      }
    }
    params.unionBox = readUnion(c) ?? false
  }
  if (type === 'goldPullPoint') params.closestOnly = value(c, 'ClosestOnly') ?? true
  if (type === 'boolean' && value(c, 'ToggleValue') !== undefined) params.value = value(c, 'ToggleValue')
  if (type === 'expression') params.expression = value(c, 'Expression') || ''
  if (type === 'interpolateData') params.interpolation = value(c, 'Interpolation')
  if (type === 'gradient') {
    const gradient = child(c, 'Gradient')
    params.linear = value(gradient, 'Linear')
    params.stops = children(gradient, 'Grip').map((grip) => {
      const [left, right] = values(grip, 'Colour')
      return { t: value(grip, 'Factor'), left, right }
    })
  }
  if (value(c, 'Hidden') === true) params.preview = false
  const data = persistent(c, warn, name)
  if (data !== undefined) {
    params.value = data
    params.defaults = { 0: data }
  }
  return params
}

function portOptions(port, index, params, output, warn, context) {
  const mapping = value(port, 'Mapping') ?? value(port, 'DataMapping')
  const flags = {}
  if (mapping) flags.mapping = mapping
  if(value(port,'UseDegrees'))flags.degrees=true
  if(value(port,'Reparameterize'))flags.reparameterize=true
  const simplify = value(port, 'SimplifyData') || value(port, 'Simplify')
  if (simplify) flags.simplify = true
  const reverse = value(port, 'ReverseData') || value(port, 'Reverse')
  if (reverse) flags.reverse = true
  if (value(port, 'InvertBooleans')) flags.invert = true
  const expression = value(port, 'InternalExpression')
  if (expression) flags.expression = expression
  if (!Object.keys(flags).length) return
  const store = output ? 'outputOptions' : 'portOptions'
  ;(params[store] ||= {})[index] = flags
  const mode = { 1: 'flatten', 2: 'graft' }[mapping] || (simplify ? 'simplify' : null)
  if (mode && !output) (params.portModes ||= {})[index] = mode
  if (mapping && ![1, 2].includes(mapping))
    warn(context + ' · Tipus de distribució de dades pendent (' + mapping + ').')
}

function extractGraph(archive) {
  const definition = archive.name === 'Document' ? archive : child(archive, 'Definition')
  const contents = child(definition, 'DefinitionObjects')
  if (!contents) throw fileError('falta Definition/DefinitionObjects')
  const graph = {
    name: value(child(definition, 'DefinitionProperties'), 'Name') || 'Grasshopper',
    nodes: [],
    links: [],
    warnings: [],
  }
  const warnings = new Set(),
    sources = new Map(),
    requests = [],
    ids = new Set()
  const warn = (message) => warnings.add(message)
  for (const obj of children(contents, 'Object')) {
    const c = child(obj, 'Container')
    if (!c) throw fileError(`falta el contenidor de l’objecte ${obj.index}`)
    const id = value(c, 'InstanceGuid')
    if (!id || ids.has(id))
      throw fileError(`identificador d’instància absent o duplicat a l’objecte ${obj.index}`)
    ids.add(id)
    const guid = value(obj, 'GUID')
    let type = componentTypes.get(guid) || 'unsupported'
    if (type === 'meshSpray' && ![10, 11, 12].includes(value(c, 'SprayMode') ?? 11)) type = 'unsupported'
    const name = value(obj, 'Name') || value(c, 'Name') || guid || 'Component'
    if (guid==='2844fec5-142d-4381-bd5d-4cbcef6d6fed' && value(c,'MarkCount')===0) type='goldEmptySketch'
    const params = makeParams(type, c, guid, warn, name)
    const expression = expressionProfiles.get(guid)
    if (expression?.expressionMode.startsWith('stored')) params.ghExpression=value(c,'Expression')??''
    if (type === 'goldCluster') {
      params.definition = c.cluster
      const map = child(c, 'ParamMap'), keys = values(map, 'Key'), ids = values(map, 'Value')
      const ports = child(c, 'ParameterData')
      const hooks = new Map(c.cluster?.nodes.map((n) => [n.id, n]) || [])
      for (const port of ports?.chunks || []) {
        const hook = hooks.get(ids[keys.indexOf(value(port, 'InstanceGuid'))])
        if (hook) hook.params.index = port.index
      }
      if (!c.cluster || c.cluster.nodes.some((n) => ['input','output'].includes(n.type) && !Number.isInteger(n.params.index)))
        params.clusterIssue = c.clusterIssue || 'La correspondència dels ports interns del clúster és incompleta.'
    }
    if (params.unavailableSliderExpression) {
      type = 'unsupported'
      warn(`${name}: expressió de control sense conversió: ${params.sliderExpression}.`)
    }
    const attrs = child(c, 'Attributes')
    const pivot = value(attrs, 'Pivot') || value(attrs, 'Bounds') || [0, 0]
    const node = { id, type, x: pivot[0], y: pivot[1], params }
    graph.nodes.push(node)
    if (type === 'unsupported') warn(`Component sense implementar: ${name} (${guid || 'sense GUID'}).`)
    if(guid===replaceNullGuid) params.replaceInvalids=value(c,'ReplaceInvalids')===true
    const matching=listMatchMode(guid)
    if (matching) params.listMatchMode=value(c,matching.field)??matching.defaultMode
    const dynamic = child(c, 'ParameterData')
    const ins = dynamic ? children(dynamic, 'InputParam') : children(c, 'param_input')
    const outs = dynamic ? children(dynamic, 'OutputParam') : children(c, 'param_output')
    if (dynamic && !acceptsListLayout(guid,values(dynamic,'InputId'),values(dynamic,'OutputId'),params.baseOutputIndex??0))
      params.compiledListIssue='La classe o la posició dels ports del component de llista no coincideix amb l’arxiu verificat.'
    if (dynamic && listPortProfile(node)) {
      const layout=archivePortRecords({value,values},dynamic,ins,outs)
      const valid=(ports,fields,side)=>value(dynamic,side+'Count')===ports.length &&
        ports.every((port,i)=>port.index===i && typeof fields[i].id==='string' && !!fields[i].typeId)
      if (!valid(ins,layout.inputs,'Input') || !valid(outs,layout.outputs,'Output'))
        params.compiledListIssue='La signatura dels ports variables desats és incompleta.'
      if (!params.compiledListIssue) params.ghVariablePorts=layout
    }
    const variable=variableByGuid.get(guid)
    const legacyMerge=legacyMergeByGuid.get(guid)
    if (legacyMerge && !dynamic) collectLegacyMergeArchive(legacyMerge,{value,values},ins,outs,params,child(c,'VariableInput'))
    if (variable && dynamic) {
      collectVariableArchive(variable,{value,values},dynamic,ins,outs,params)
      if (variable.op==='concat') params.joinSeparator=value(c,'JoinSeparator')??''
      if (variable.op==='weave') params.nullGaps=value(c,'NullGaps')??false
    }
    for (const ports of [ins, outs]) {
      const indices = ports.map((p) => p.index)
      if (
        new Set(indices).size !== indices.length ||
        indices.some((idx) => !Number.isSafeInteger(idx) || idx < 0 || idx >= 2048)
      )
        throw fileError(`${name}: índexs de ports duplicats o fora del rang admès`)
    }
    if (ins.length || outs.length || dynamic) {
      params.inputNames = []
      params.outputNames = []
    } else if (type === 'unsupported' && value(c, 'SourceCount') !== undefined) {
      params.inputNames = [name]
      params.outputNames = [name]
    }
    for (const port of outs) {
      const idPort = value(port, 'InstanceGuid')
      if (idPort) {
        if (sources.has(idPort)) throw fileError(`${name}: identificador de sortida duplicat`)
        sources.set(idPort, { from: id, out: port.index })
      }
      params.outputNames[port.index] =
        value(port, 'Name') || value(port, 'NickName') || String(port.index)
      portOptions(port, port.index, params, true, warn, name)
    }
    // Floating parameters are sources and/or sinks identified by the object's own GUID.
    if (!outs.length && !ins.length) sources.set(id, { from: id, out: 0 })
    for (const [index, port] of ins.length ? ins.map((p) => [p.index, p]) : [[0, c]]) {
      const links = values(port, 'Source')
      if (ins.length) {
        const label = value(port, 'Name') || value(port, 'NickName') || String(index)
        params.inputNames[index] = type === 'expression' ? value(port, 'NickName') || label : label
        if (type === 'expression') (params.inputLabels ||= [])[index] = label
        if (value(port, 'Optional') === true) (params.optionalPorts ||= []).push(index)
        if (expression?.expressionMode==='storedLegacy')
          (params.ghLegacyExpressionNames ||= [])[index]=value(port,'NickName')||label
        if ((type==='goldEvaluate' || expression?.kinds[index]==='ExpressionParameter') && value(port,'Equation'))
          (params.defaults ||= {})[index] = value(port,'Equation')
        const formatOperand = variable?.formatBase && index >= variable.formatBase
        if(formatOperand || nativeUnaryIntegerTypes.has(guid) || typedUnaryFunctions.has(guid) || isCompiledSetGuid(guid)) {
          const store=child(port,'PersistentData')
          if(store) for(const branch of children(store,'Branch')) {
            const path=(value(branch,'Path')||'{0}').slice(1,-1)
            for(const slot of children(branch,'Item')) {
              const kind=value(slot,'TypeName')
              if(!['Grasshopper.Kernel.Types.GH_Number','Grasshopper.Kernel.Types.GH_Integer'].includes(kind))continue
              const amount=value(slot,'number')
              if(formatOperand || typedUnaryFunctions.has(guid) || isCompiledSetGuid(guid) ? !Number.isInteger(amount) : amount!==-2147483648 && amount!==0)continue
              const inputs=(params.ghArithmeticNumberTypes||={})
              const types=(inputs[index]||={})
              ;(types[path]||={})[slot.index]=[kind.endsWith('Integer')?'i':'d',amount]
            }
          }
        }
        const data = persistent(port, warn, `${name} · ${label}`)
        if (data !== undefined) (params.defaults ||= {})[index] = data
      }
      for (const src of links) requests.push({ source: src, to: id, input: index })
      if (value(port, 'SourceCount') > links.length)
        warn(`${name}: falten identificadors de fonts al port ${index + 1}.`)
      portOptions(port, index, params, false, warn, name)
    }
  }
  for (const { source, to, input } of requests) {
    let origin = sources.get(source)
    if (!origin) {
      const id = `missing-${source}`,
        target = graph.nodes.find((n) => n.id === to)
      graph.nodes.push({
        id,
        type: 'unsupported',
        x: target.x - 180,
        y: target.y,
        params: { name: 'Font absent', sourceGuid: source },
      })
      sources.set(source, (origin = { from: id, out: 0 }))
      warn(`Connexió amb una font absent: ${source}.`)
    }
    graph.links.push({ ...origin, to, input })
  }
  // Group chunks conventionally derive their bounds from the members rather than storing a pivot.
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  for (const n of graph.nodes.filter((n) => n.type === 'group')) {
    const members = n.params.members.map((id) => byId.get(id)).filter(Boolean)
    if (members.length) {
      n.x = members.reduce((x, m) => Math.min(x, m.x), Infinity) - 25
      n.y = members.reduce((y, m) => Math.min(y, m.y), Infinity) - 45
    }
  }
  graph.warnings = [...warnings]
  return graph
}

function inputBytes(input) {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : null
  if (!bytes || !bytes.length || bytes.length > archiveLimit)
    throw fileError('mida de fitxer incorrecta')
  return bytes
}
async function readBinary(bytes, expectedRoot, retain = false) {
  const plain =
    bytes[0] === expectedRoot.length &&
    Array.from(expectedRoot).every((c, i) => bytes[i + 1] === c.charCodeAt(0))
  const content = plain ? bytes : await inflate(bytes)
  const reader = new BinaryReader(content, retain),
    root = reader.chunk()
  if (root.name !== expectedRoot || reader.at !== content.length)
    throw fileError('estructura de l’arxiu binari incorrecta')
  return root
}

/** Parse the native item tree. Retention keeps the exact data of unknown plug-in properties. */
export async function readGHArchive(bytes, retain = false) {
  const xml = xmlText(bytes)
  return xml === null
    ? { format: 'gh', root: await readBinary(bytes, 'Root', retain) }
    : { format: 'ghx', root: parseXml(xml, retain) }
}

export async function graphFromGHArchive(root) {
  return extractGraph(await decodeEmbedded(root))
}

export function archiveBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 24576)
    binary += String.fromCharCode(...bytes.subarray(i, i + 24576))
  return btoa(binary)
}

export async function retainedGHBytes(source) {
  if (!source || !['gh','ghx'].includes(source.format) || typeof source.data !== 'string' ||
      source.data.length > Math.ceil(archiveLimit / 3) * 4 + 1024)
    throw fileError('origen GH importat incorrecte')
  const bytes = inputBytes(Uint8Array.from(atob(source.data), c => c.charCodeAt(0)))
  return source.format === 'ghx' ? inflate(bytes) : bytes
}

/** Recover the instance GUIDs from a GH archive retained by a previous Traça release. */
export async function recoverListPortIds(graph, node) {
  if (!graph.ghPortArchive || node.params?.ghVariablePorts || !(listPortProfile(node) || variableProfile(node)?.operand || variableProfile(node)?.legacy || variableProfile(node)?.formatBase || variableProfile(node)?.op==='expression')) return
  const { root } = await readGHArchive(await retainedGHBytes(graph.ghPortArchive))
  const original = (await graphFromGHArchive(root)).nodes.find((n) => n.id === node.id)
  if (!original) return
  const before = original.params,
    current = node.params
  if (
    !before.ghVariablePorts ||
    before.componentGuid !== current.componentGuid ||
    ['inputNames', 'outputNames'].some((k) => JSON.stringify(before[k]) !== JSON.stringify(current[k])) ||
    (before.baseOutputIndex ?? 0) !== (current.baseOutputIndex ?? 0)
  )
    throw fileError('les identitats dels ports no es poden recuperar de la definició original')
  node.params = { ...current, ghVariablePorts: before.ghVariablePorts }
}

export function isEditableGHNumberSlider(node) {
  const p = node?.params
  return node?.type === 'slider' &&
    p?.componentGuid === '57da07bd-ecab-415d-9d86-af36d7073abc' &&
    !p.sliderExpression && !p.sliderSnapCount && [0, 1].includes(p.interval) &&
    [p.min, p.max, p.value, p.step].every(Number.isFinite) && p.step > 0
}

/** Read a GH1 definition, retaining its source for supported native edits. */
export async function parseGrasshopper(input) {
  const bytes = inputBytes(typeof input === 'string' ? new TextEncoder().encode(input) : input)
  const {root, format} = await readGHArchive(bytes)
  const graph = await graphFromGHArchive(root)
  if (graph.nodes.some(n => isEditableGHNumberSlider(n) || n.params?.ghVariablePorts && !n.params.variablePortError || isCompiledDateGuid(n.params?.componentGuid) || legacyMergeByGuid.has(n.params?.componentGuid) || n.params?.replaceInvalids!==undefined || n.params?.ghRandomIntegers!==undefined)) {
    const plain = format === 'gh' && [4,82,111,111,116].every((v,i) => bytes[i] === v)
    graph.ghPortArchive = {format, data: archiveBase64(format === 'ghx' || plain ? deflateSync(bytes) : bytes)}
  }
  return graph
}

function makeChunk(name, items = [], chunks = []) {
  return { name, index: -1, items, chunks }
}
function setValue(name, value) {
  return { name, index: -1, value }
}

/** Inspect Grasshopper 1 user-object presets as data, without instantiating scripts or plug-ins. */
export async function parseGrasshopperUserObject(input) {
  const outer = await readBinary(inputBytes(input), 'UserObject')
  const baseGuid = value(outer, 'BaseID'),
    name = value(outer, 'Name')
  if (!name || !baseGuid || baseGuid === zeroId) throw fileError('el preset no té nom o BaseID')
  const payload = value(outer, 'Object')
  if (!(payload instanceof Uint8Array) || !payload.length)
    throw fileError('falta el contingut del preset')
  const metadata = {
    name,
    nickname: value(outer, 'NickName') || '',
    category: value(outer, 'Category') || '',
    description: value(outer, 'Description') || '',
  }
  const unsupported = (reason) => ({
    name,
    baseGuid,
    type: 'unsupported',
    params: metadata,
    warnings: [reason],
  })
  const scripts = new Map([
    ['410755b1-224a-4c1e-a407-bf32fb45ea7e', 'GhPython'],
    ['a9a8ebd2-fff5-4c44-a8f5-739736d129ba', 'C#'],
  ])
  if (scripts.has(baseGuid))
    return unsupported(`Aquest objecte d’usuari requereix un motor de ${scripts.get(baseGuid)}.`)
  if (!componentTypes.has(baseGuid))
    return unsupported(`El preset requereix un component no implementat (${baseGuid}).`)
  const inner = await readBinary(payload, 'UserObject')
  if (!value(inner, 'InstanceGuid')) throw fileError('falta l’identificador del component del preset')
  const container = { ...inner, name: 'Container' }
  const obj = makeChunk(
    'Object',
    [setValue('GUID', baseGuid), setValue('Name', value(inner, 'Name') || name)],
    [container],
  )
  const graph = extractGraph(
    makeChunk('Root', [], [makeChunk('Definition', [], [makeChunk('DefinitionObjects', [], [obj])])]),
  )
  const node = graph.nodes[0]
  if (graph.links.length)
    return unsupported('El preset depèn de connexions externes a l’objecte d’usuari.')
  if (graph.warnings.length)
    return {
      name,
      baseGuid,
      type: 'unsupported',
      params: { ...node.params, ...metadata },
      warnings: graph.warnings,
    }
  if (
    node.type === 'slider' &&
    ![node.params.value, node.params.min, node.params.max, node.params.step].every(Number.isFinite)
  )
    return unsupported('El preset de control lliscant no conté un valor i uns límits verificables.')
  return { name, baseGuid, type: node.type, params: { ...node.params, ...metadata }, warnings: [] }
}
