# -*- coding: utf-8 -*-
import Rhino, System, os, json, traceback
from Rhino.ApplicationSettings import HistorySettings
from Rhino.Geometry import Plane, Transform, Vector3d
base=os.path.dirname(__file__)
def canon(path):
    return os.path.realpath(path).replace('/private/tmp/','/tmp/',1)
def xyz(p):
    return [p.X,p.Y,p.Z]
def line(o):
    return [xyz(o.Geometry.PointAtStart),xyz(o.Geometry.PointAtEnd)]
def save(d,name):
    f=os.path.join(base,name)
    assert not os.path.exists(f)
    opts=Rhino.FileIO.FileWriteOptions()
    opts.FileVersion=8
    opts.SuppressDialogBoxes=True
    opts.UpdateDocumentPath=False
    assert d.WriteFile(f,opts)
d=Rhino.RhinoDoc.ActiveDoc
name=os.path.basename(d.Path) if d and d.Path else ''
output=os.path.join(base,'MirrorSeed-result.json' if name=='MirrorSeed.3dm' else 'Mirror-roundtrip-result.json')
info={'rhino':str(Rhino.RhinoApp.Version),'document':name}
try:
    assert Rhino.RhinoApp.ExeVersion==8 and d and not d.IsHeadless and canon(os.path.dirname(d.Path))==canon(base)
    assert name in ('MirrorSeed.3dm','Mirror-roundtrip.3dm')
    seed=json.load(open(os.path.join(base,'MirrorSeed.json')))
    pid=System.Guid(seed['parent'])
    parent=d.Objects.FindId(pid)
    assert parent and HistorySettings.UpdateEnabled
    if name=='MirrorSeed.3dm':
        assert len(list(d.Objects))==1 and line(parent)==[[2,1,0],[5,4,0]]
        d.Views.ActiveView.ActiveViewport.SetConstructionPlane(Plane.WorldXY)
        old=HistorySettings.RecordNextCommand
        try:
            HistorySettings.RecordNextCommand=True
            assert d.Objects.Select(pid)
            assert Rhino.RhinoApp.RunScript('_-Mirror _Copy=_Yes 0,0,0 0,8,0',False)
        finally:
            HistorySettings.RecordNextCommand=old
        children=[o for o in d.Objects if o.Id!=pid and not o.IsDeleted]
        assert len(children)==1 and children[0].HasHistoryRecord(),len(children)
        assert sorted(line(children[0]))==[[-5,4,0],[-2,1,0]]
        info.update(parent=str(pid),child=str(children[0].Id),history=True,coordinates=line(children[0]))
        save(d,'Mirror-Rhino8.3dm')
    else:
        child_id=System.Guid(json.load(open(os.path.join(base,'MirrorSeed-result.json')))['child'])
        child=d.Objects.FindId(child_id)
        assert child and child.HasHistoryRecord()
        info.update(input=line(parent),child=line(child),history=True)
        if info['input']==[[2,1,0],[5,4,0]]:
            assert sorted(info['child'])==[[-5,4,0],[-2,1,0]]
            assert d.Objects.Transform(pid,Transform.Translation(Vector3d(0,0,2)),True)==pid
            output=os.path.join(base,'Mirror-roundtrip-edit.json')
        else:
            assert info['input']==[[2,1,2],[5,4,2]]
            assert sorted(info['child'])==[[-5,4,2],[-2,1,2]]
            save(d,'Mirror-recalculated-Rhino8.3dm')
            info['recalculated']=True
except Exception:
    info['error']=traceback.format_exc()
with open(output,'w') as f: json.dump(info,f,indent=2)
