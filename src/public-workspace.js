export const workspaceUiCommands = ['CancelAndDeselect','CancelModelDisplays']
export const workspaceTabs = [
 ['public-bar-0','Estàndard','Estàndard',['New','Open','Save','PagePrint','Cut','CopyToClipboard','Paste','Undo','PanBetween','RotateView','ZoomIn','ZoomWindow','ZoomSelected','ZoomExtents','ZoomOut','4View','ModelImport','ModelExport','LayersPanel','MaterialsPanel','ModelOptions','Grasshopper','Help']],
 ['public-cplanes','Plans C','Plans C',['NamedCPlanePanel','CPlaneOrigin','CPlaneThreePoints','CPlaneObject','CPlaneView','CPlaneUndo','NamedCPlaneSave','NamedCPlaneRestore']],
 ['public-bar-1','Vistes','Defineix la vista',['ViewWorldPerspective','ViewWorldTop','ViewWorldFront','ViewWorldRight','ViewWorldLeft','ZoomActiveExtents','ZoomSelected','NamedViewsPanel','NamedViewSave','NamedViewRestore']],
 ['public-display','Visualització','Visualització',['Wireframe','Shaded','WireframeAll','ShadedAll','PreviewMaterials','PrintDisplay','ToggleSafeFrame','ViewCaptureToFile']],
 ['public-bar-2','Selecció','Selecció',['Select','SelAll','SelNone','Invert','SelLast','SelPt','SelCrv','SelSrf','SelMesh','SelSubD','Lasso','SelBrush']],
 ['public-view-layout','Disposició de vistes','Disposició de vistes',['4View','OneView','MaxViewport','SplitViewportHorizontal','SplitViewportVertical','NewFloatingViewport','NamedViewTabsToggle']],
 ['public-visibility','Visibilitat','Visibilitat',['Hide','Show','HideNamed','ShowNamed','Lock','Unlock','Isolate','Unisolate','PointsOn','PointsOff']],
 ['public-bar-6','Transforma','Transforma',['Move','Copy','Rotate','Scale','Mirror','ArrayLinear','ArrayPolar','Align','OrientOnSrf','Twist']],
 ['public-bar-3','Corbes','Corbes',['Point','Line','Polyline','Curve','Arc','Circle','Ellipse','Rectangle','Polygon','InterpCrv','Join','OffsetCurves18','Trim','Split','MakePeriodic']],
 ['public-bar-4','Superfícies','Superfícies',['Plane','LoftSections','SweepOneRail','SweepTwoRails','Revolve','RailRevolve','FourPointSurface','PlanarSrf','ExtendSrf','SrfSeam','ExtractSrf']],
 ['public-bar-5','Sòlids','Sòlids',['Box','Sphere','Cylinder','Cone','Torus','Tube','ExtrudeCrv','SolidUnion','SolidDifference','SolidIntersection','Shell','Cap','FilletEdge','ChamferEdge']],
 ['public-subd','SubD','SubD',['SubDBox','SubDSphere','SubDFace','ToSubD','Subdivide','Crease','RemoveCrease','Reflect','LoftSubD','Bridge']],
 ['public-bar-7','Malles','Malles',['MeshBox','MeshSphere','MeshPlane','MeshFace','TriangulateMesh','MeshBooleanUnion','MeshRepair','ReduceMesh','QuadRemesh']],
 ['public-render','Renderitzat','Renderitza',['Render','RenderPreview','RenderWindow','BatchRenderNamedViews','Spotlight','PointLight','DirectionalLight','RectangularLight','LinearLight','MaterialsPanel','RenderMaterial','SunPanelToggle']],
 ['public-bar-8','Dibuix','Dibuix',['Text','DimensionAuto','DimensionHorizontal','DimRadius','Hatch','Make2D','Layouts','Layout','SectionStyles','ChangeSpace','PagePrint']],
]
// Traça's own context actions on related stock buttons. Each one uses the
// existing keyboard-accessible alternatives mechanism of the workspace.
export const workspaceAlternates = {
  Save:'SaveAs', Undo:'Redo', Hide:'Show', Lock:'Unlock', Wireframe:'Shaded',
  ZoomExtents:'ZoomSelected', Box:'BoxCenter', Circle:'CircleDiameter',
  Layout:'Layouts', Render:'RenderPreview',
}

export const mainBar = 'public-main'
// Functional order verified against the 20 rows of the Rhino 9 Mac Main palette.
export const principalTools = [
 ['CancelAndDeselect','Point'],['Polyline','Curve'],['Circle','Ellipse'],['ArcCenter','Rectangle'],
 ['Polygon','Fillet'],['EditPtOn','PointsOn'],['Plane','FilletSrf'],['Box','SolidUnion'],
 ['SubDBox','QuadRemesh'],['MeshBox','MeshFromBrep'],['Join','Explode'],['Trim','Split'],
 ['Group','Ungroup'],['TextObject','PushPull'],['Project','Dir'],['Move','Copy'],
 ['Rotate','Scale'],['Array','Align'],['FlowAlongSrf','Check'],['Block','HistoryOptions'],
]
export const principalAlternates = {
 CancelAndDeselect:'CancelModelDisplays', Plane:'FourPointSurface', PushPull:'PushPull',
 Point:'Points', Polyline:'Lines', Curve:'CurveThroughPt', MeshFromBrep:'ToNurbs',
 Join:'JoinCopy', Explode:'ExtractSrf', Trim:'Untrim', Split:'SplitSurfaceIso',
 Ungroup:'UngroupAll', EditPtOn:'PointsOff', PointsOn:'PointsOff', Copy:'CopyInPlace',
 Rotate:'Rotate3D', Scale:'Scale2D', Dir:'Flip',
}
