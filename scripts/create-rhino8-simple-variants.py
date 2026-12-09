#! python 3
def main(here):
    import Rhino, System, json, os, traceback
    from Rhino.ApplicationSettings import HistorySettings
    from Rhino.Geometry import Point3d, PolylineCurve, NurbsCurve, Plane, Brep, BoundingBox, Circle, ArcCurve
    base=os.path.dirname(os.path.abspath(here))
    
    report={'version':str(Rhino.RhinoApp.Version),'cases':{}}
    assert Rhino.RhinoApp.ExeVersion==8
    oldDoc=Rhino.RhinoDoc.ActiveDoc
    old=HistorySettings.RecordNextCommand
    def canon(p): return os.path.realpath(p)
    def make(case,geom,cmd):
        seed=os.path.join(base,case+'-seed.3dm')
        dest=os.path.join(base,case+'-native.3dm')
        assert not os.path.exists(seed) and not os.path.exists(dest)
        f=Rhino.FileIO.File3dm()
        parent=f.Objects.AddBrep(geom) if isinstance(geom,Brep) else f.Objects.AddCurve(geom)
        assert parent!=System.Guid.Empty and f.Write(seed,8)
        f.Dispose()
        d,existing=Rhino.RhinoDoc.Open(seed)
        assert d and not existing and not d.IsHeadless and canon(d.Path)==canon(seed)
        assert Rhino.RhinoDoc.ActiveDoc.RuntimeSerialNumber==d.RuntimeSerialNumber
        d.Views.ActiveView.ActiveViewport.SetConstructionPlane(Plane.WorldXY)
        assert d.Objects.Select(parent)
        HistorySettings.RecordNextCommand=True
        assert Rhino.RhinoApp.RunScript(d.RuntimeSerialNumber,cmd,False)
        outputs=[o for o in d.Objects if o.Id!=parent and not o.IsDeleted]
        assert len(outputs)==1 and outputs[0].HasHistoryRecord(),len(outputs)
        o=outputs[0]; g=o.Geometry; box=g.GetBoundingBox(True)
        opts=Rhino.FileIO.FileWriteOptions(); opts.FileVersion=8
        opts.SuppressDialogBoxes=True;opts.UpdateDocumentPath=False
        assert d.WriteFile(dest,opts)
        report['cases'][case]={'parent':str(parent),'child':str(o.Id),'type':str(g.GetType().Name),'bounds':[[box.Min.X,box.Min.Y,box.Min.Z],[box.Max.X,box.Max.Y,box.Max.Z]]}
    cases=[
        ('MirrorPeriodic',lambda: NurbsCurve.Create(True,3,[Point3d(0,0,0),Point3d(4,0,0),Point3d(4,3,0),Point3d(0,2,0)]),'_-Mirror _Copy=_Yes 1,0,0 1,8,0'),
        ('ExtrudePeriodic',lambda: NurbsCurve.Create(True,3,[Point3d(0,0,0),Point3d(4,0,0),Point3d(4,3,0),Point3d(0,2,0)]),'_-ExtrudeCrv _DeleteInput=_No _Solid=_Yes _BothSides=_Yes 4'),
        ('MirrorBrep',lambda: Brep.CreateFromBox(BoundingBox(Point3d(2,1,0),Point3d(5,4,3))),'_-Mirror _Copy=_Yes 1,0,0 1,8,0'),
        ('ExtrudeCircle',lambda: ArcCurve(Circle(Point3d(0,0,0),3)),'_-ExtrudeCrv _DeleteInput=_No _Solid=_Yes _BothSides=_Yes 4'),
        ('ExtrudeNurbsClamped',lambda: NurbsCurve.Create(False,3,[Point3d(0,0,0),Point3d(4,0,0),Point3d(5,3,0),Point3d(2,5,0),Point3d(-1,3,0),Point3d(0,0,0)]),'_-ExtrudeCrv _DeleteInput=_No _Solid=_Yes _BothSides=_No 4'),

        ('MirrorPolyline',lambda: PolylineCurve([Point3d(2,1,0),Point3d(5,2,0),Point3d(4,4,0)]),'_-Mirror _Copy=_Yes 1,0,0 1,8,0'),
        ('MirrorCurve',lambda: NurbsCurve.Create(False,3,[Point3d(2,1,0),Point3d(5,2,0),Point3d(5,4,0),Point3d(4,5,0)]),'_-Mirror _Copy=_Yes 1,0,0 1,8,0'),
        ('ExtrudeSolid',lambda: PolylineCurve([Point3d(0,0,0),Point3d(4,0,0),Point3d(4,3,0),Point3d(0,3,0),Point3d(0,0,0)]),'_-ExtrudeCrv _DeleteInput=_No _Solid=_Yes _BothSides=_No 4'),
        ('ExtrudeOpen',lambda: PolylineCurve([Point3d(0,0,0),Point3d(4,0,0),Point3d(4,3,0)]),'_-ExtrudeCrv _DeleteInput=_No _Solid=_No _BothSides=_No 4'),
        ('ExtrudeBoth',lambda: PolylineCurve([Point3d(0,0,0),Point3d(4,0,0),Point3d(4,3,0),Point3d(0,3,0),Point3d(0,0,0)]),'_-ExtrudeCrv _DeleteInput=_No _Solid=_Yes _BothSides=_Yes 4'),
    ]
    for case,g,cmd in cases:
        try: make(case,g(),cmd)
        except Exception: report['cases'][case]={'error':traceback.format_exc()}
        finally: HistorySettings.RecordNextCommand=old
    if oldDoc and Rhino.RhinoDoc.ActiveDoc and canon(Rhino.RhinoDoc.ActiveDoc.Path or os.curdir).startswith(canon(base)+os.sep):
        Rhino.RhinoDoc.ActiveDoc=oldDoc
    with open(os.path.join(base,'origin.json'),'w') as f: json.dump(report,f,indent=2)
main(__file__)
