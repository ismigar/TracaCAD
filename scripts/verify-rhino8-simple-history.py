#! python 3
def main(here):
    import Rhino,System,os,json,traceback
    from Rhino.ApplicationSettings import HistorySettings
    from Rhino.Geometry import Transform,Vector3d
    base=os.path.dirname(os.path.abspath(here))
    assert Rhino.RhinoApp.ExeVersion==8 and HistorySettings.UpdateEnabled
    cases={'MirrorPeriodic':[0,0,None],'ExtrudePeriodic':[-4,4,2],
           'MirrorBrep':[0,3,None],'ExtrudeCircle':[-4,4,2],'ExtrudeNurbsClamped':[0,4,2],
           'Mirror':[0,0,None],'ExtrudeCrv':[0,4,0],
           'MirrorPolyline':[0,0,None],'MirrorCurve':[0,0,None],'ExtrudeOpen':[0,4,0],
           'ExtrudeSolid':[0,4,2],'ExtrudeBoth':[-4,4,2]}
    report={'version':str(Rhino.RhinoApp.Version),'cases':{}}
    for cmd,(z0,z1,caps) in cases.items():
        doc=None
        try:
            path=os.path.join(base,cmd)
            if not os.path.isfile(path+'.json'): continue
            with open(path+'.json') as f: r=json.load(f)
            doc=Rhino.RhinoDoc.OpenHeadless(path+'.3dm')
            assert doc.IsHeadless
            def values():
                o=doc.Objects.FindId(System.Guid(r['output']))
                g=o.Geometry
                assert g.IsValid and o.HasHistoryRecord()
                if cmd=='MirrorBrep':
                    assert g.IsSolid and str(g.SolidOrientation)=='Outward'
                    mass=Rhino.Geometry.VolumeMassProperties.Compute(g)
                    assert abs(mass.Volume-27)<1e-8
                parent=doc.Objects.FindId(System.Guid(r['inputs'][0])).Geometry
                if cmd.endswith('Periodic'): assert parent.IsPeriodic and parent.IsClosed
                if cmd=='MirrorPeriodic':
                    assert g.IsPeriodic and g.IsClosed
                    u=parent.Domain
                    assert g.Domain==u
                    for i in range(41):
                        t=u.ParameterAt(i/40)
                        p,q=parent.PointAt(t),g.PointAt(t)
                        assert abs(q.X-(2-p.X))<1e-8 and abs(q.Y-p.Y)<1e-8 and abs(q.Z-p.Z)<1e-8
                elif cmd=='ExtrudePeriodic':
                    profile=g.Profile3d(0,0.0).ToNurbsCurve()
                    assert not profile.IsPeriodic and profile.Knots.IsClampedStart and profile.Knots.IsClampedEnd
                    u=parent.Domain
                    assert profile.Domain==u
                    for i in range(41):
                        t=u.ParameterAt(i/40)
                        p,q=parent.PointAt(t),profile.PointAt(t)
                        assert abs(q.X-p.X)<1e-8 and abs(q.Y-p.Y)<1e-8 and abs(q.Z-(p.Z-4))<1e-8
                b=g.GetBoundingBox(True)
                cap=(int(g.IsCappedAtBottom)+int(g.IsCappedAtTop)) if caps is not None else None
                return [b.Min.Z,b.Max.Z,cap]
            before=values()
            assert before==[z0+2,z1+2,caps],before
            pid=System.Guid(r['inputs'][0])
            assert doc.Objects.Transform(pid,Transform.Translation(Vector3d(0,0,2)),True)==pid
            after=values()
            assert after==[z0+4,z1+4,caps],after
            opts=Rhino.FileIO.FileWriteOptions();opts.FileVersion=8
            opts.SuppressDialogBoxes=True;opts.UpdateDocumentPath=False
            dest=os.path.join(base,cmd+'-rhino.3dm')
            assert not os.path.exists(dest) and doc.WriteFile(dest,opts)
            report['cases'][cmd]={'before':before,'after':after,'history':r['nativeId']}
        except Exception:
            report['cases'][cmd]={'error':traceback.format_exc()}
        finally:
            if doc: doc.Dispose()
    assert report['cases'], 'No synthetic exchanges found'
    with open(os.path.join(base,'rhino-result.json'),'x') as f: json.dump(report,f,indent=2)
main(__file__)
