export const workspaceUiCommands = ['CancelAndDeselect']
export const mainBar = 'public-main'
// Primary button order follows the documented, public Rhino 9 Main toolbar.
export const principalTools = [
 ['CancelAndDeselect','Point'],['Polyline','Curve'],['Circle','Ellipse'],['Arc','Rectangle'],
 ['Polygon','Fillet'],['Plane','FilletSrf'],['Box','SolidUnion'],['Project','SubDBox'],
 ['MeshFromBrep','Join'],['Explode','Trim'],['Split','Group'],['Ungroup','EditPtOn'],
 ['PointsOn','TextObject'],['Move','Copy'],['Rotate','Scale'],['Dir','Array'],
 ['Align','FlowAlongSrf'],['PushPull','Check'],['Block','HistoryOptions'],
]
export const principalAlternates = {
 Point:'Points', Polyline:'Lines', Curve:'CurveThroughPt', MeshFromBrep:'ToNurbs',
 Join:'JoinCopy', Explode:'ExtractSrf', Trim:'Untrim', Split:'SplitSurfaceIso',
 Ungroup:'UngroupAll', EditPtOn:'PointsOff', PointsOn:'PointsOff', Copy:'CopyInPlace',
 Rotate:'Rotate3D', Scale:'Scale2D', Dir:'Flip',
}
