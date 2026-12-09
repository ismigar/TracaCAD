#! python 3
import Rhino, System, json, os, traceback
from Rhino.ApplicationSettings import HistorySettings
from Rhino.Geometry import Transform, Vector3d
base=os.path.dirname(os.path.abspath(__file__))
report={'version':str(Rhino.RhinoApp.Version),'updateEnabled':bool(HistorySettings.UpdateEnabled),'cases':{}}
try:
    assert Rhino.RhinoApp.ExeVersion==8
    for cmd in ['Mirror','ExtrudeCrv']:
        with open(os.path.join(base,cmd+'.json')) as f: r=json.load(f)
        d=Rhino.RhinoDoc.OpenHeadless(os.path.join(base,cmd+'.3dm'))
        try:
            assert d.IsHeadless and HistorySettings.UpdateEnabled
            def values():
                child=d.Objects.FindId(System.Guid(r['output']))
                box=child.Geometry.GetBoundingBox(True)
                return {'hasHistory':bool(child.HasHistoryRecord()),'z':[box.Min.Z,box.Max.Z]}
            phase=os.path.join(base,cmd+'-rhino')
            before=values()
            assert before['hasHistory'] and before['z']==([2,2] if cmd=='Mirror' else [2,6]),before
            pid=System.Guid(r['inputs'][0])
            assert d.Objects.Transform(pid,Transform.Translation(Vector3d(0,0,2)),True)==pid
            after=values()
            assert after['hasHistory'] and after['z']==([4,4] if cmd=='Mirror' else [4,8]),after
            report['cases'][cmd]={'before':before,'after':after}
            assert not os.path.exists(phase+'.3dm'), 'Use a fresh scratch directory'
            options=Rhino.FileIO.FileWriteOptions()
            options.FileVersion=8
            options.SuppressDialogBoxes=True
            options.UpdateDocumentPath=False
            assert d.WriteFile(phase+'.3dm',options)
        finally:
            d.Dispose()
except Exception:
    report['error']=traceback.format_exc()
with open(os.path.join(base,'rhino-result.json'),'w') as f: json.dump(report,f,indent=2)
