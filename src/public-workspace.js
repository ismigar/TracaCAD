export const workspaceUiCommands = ['CancelAndDeselect','CancelModelDisplays']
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
