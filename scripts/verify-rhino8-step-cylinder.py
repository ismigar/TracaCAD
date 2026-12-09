#! python 3
def main(here):
    import Rhino,os,json,math,traceback
    base=os.path.dirname(os.path.abspath(here))
    report={'version':str(Rhino.RhinoApp.Version),'cases':{}}
    assert Rhino.RhinoApp.ExeVersion==8
    for case,center in [('standard',[12,9,12]),('tilted',[12,12,11])]:
        doc=None
        try:
            path=os.path.join(base,'synthetic-'+case+'-analytic-cylinder.3dm')
            doc=Rhino.RhinoDoc.OpenHeadless(path)
            assert doc.IsHeadless and doc.ModelUnitSystem==Rhino.UnitSystem.Millimeters
            objects=list(doc.Objects)
            assert len(objects)==1
            g=objects[0].Geometry
            assert g.IsValid and g.IsSolid and str(g.SolidOrientation)=='Outward'
            mass=Rhino.Geometry.VolumeMassProperties.Compute(g,True,True,False,False,1e-10,1e-10)
            assert mass
            xyz=[mass.Centroid.X,mass.Centroid.Y,mass.Centroid.Z]
            error=abs(mass.Volume-160*math.pi)
            assert error<1e-7 and max(abs(x-y) for x,y in zip(xyz,center))<1e-7
            assert g.Faces.Count==3 and g.Edges.Count==3
            report['cases'][case]={'volume':mass.Volume,'centroid':xyz,'faces':g.Faces.Count,
                                   'edges':g.Edges.Count,'orientation':str(g.SolidOrientation),'abs_error':error}
            mass.Dispose()
        except Exception:
            report['cases'][case]={'error':traceback.format_exc()}
        finally:
            if doc: doc.Dispose()
    with open(os.path.join(base,'step-cylinder-rhino-result.json'),'x') as f:json.dump(report,f,indent=2)
main(__file__)
