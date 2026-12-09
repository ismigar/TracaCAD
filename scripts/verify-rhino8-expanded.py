# -*- coding: utf-8 -*-
# Rhino for macOS, IronPython. Run by _-RunPythonScript, not system Python.
from __future__ import print_function
import json
import os
import traceback
import Rhino
import System
from Rhino.ApplicationSettings import HistorySettings
from Rhino.Geometry import Transform, Vector3d

base = os.environ.get('TRACA_RHINO8_PROOF_DIR') or os.path.dirname(__file__)
def canon(path):
    # IronPython on macOS may not resolve the /tmp link consistently.
    return os.path.realpath(path).replace("/private/tmp/", "/tmp/", 1)

try:
    names = ("LoftStraight", "ExtractIsoV", "SymmetrySmooth")
    doc = Rhino.RhinoDoc.ActiveDoc
    assert Rhino.RhinoApp.ExeVersion == 8 and doc and not doc.IsHeadless and doc.Path
    name = os.path.splitext(os.path.basename(doc.Path))[0]
    assert name in names and os.path.dirname(canon(doc.Path)) == canon(base)
    report = {"rhino": str(Rhino.RhinoApp.Version), "historyUpdate": bool(HistorySettings.UpdateEnabled)}
    phase1 = os.path.join(base, name + "-phase1.json")
    if os.path.exists(phase1):
        phase, result = ("measure", os.path.join(base, name + "-result.json"))
    else:
        phase, result = ("edit", phase1)
    assert not os.path.exists(result), "Use a fresh scratch directory"

    def point(p):
        return [p.X, p.Y, p.Z]

    def geometry(obj, kind):
        g = obj.Geometry
        assert g.IsValid
        if kind == 'curve':
            return [point(g.PointAtStart), point(g.PointAt((g.Domain.T0 + g.Domain.T1) / 2)), point(g.PointAtEnd)]
        surface = g.Faces[0] if isinstance(g, Rhino.Geometry.Brep) else g
        u, v = surface.Domain(0), surface.Domain(1)
        pts = [point(surface.PointAt(x, y)) for x in (u.T0,u.T1) for y in (v.T0,v.T1)]
        return sorted(pts, key=lambda p:(p[1],p[0],p[2]))

    def distance(a, b):
        return max(abs(u-v) for p,q in zip(a,b) for u,v in zip(p,q))

    def get_row(name, path, row):
        with open(os.path.join(base, name+'.json')) as f:
            case = json.load(f)
        assert case['name'] == name and Rhino.RhinoApp.ExeVersion == 8 and HistorySettings.UpdateEnabled
        check = canon(path)
        assert os.path.dirname(check) == canon(base)
        assert canon(doc.Path) == check
        parent_id, child_id = System.Guid(case['input']), System.Guid(case['child'])
        parent, child = doc.Objects.FindId(parent_id), doc.Objects.FindId(child_id)
        assert parent and child and child.HasHistoryRecord()
        row['objects'] = [str(parent_id), str(child_id)]
        row['history'] = bool(child.HasHistoryRecord())
        row['actual'] = geometry(child, case['kind'])
        row['expected'] = case['before' if phase == 'edit' else 'rhinoExpected']
        row['maxError'] = distance(row['actual'], row['expected'])
        assert row['maxError'] < 1e-6, 'Did not match predicted geometry'
        if phase == 'edit':
            v = Vector3d(*case['shift'])
            row['differenceFromTarget'] = distance(row['actual'], case['rhinoExpected'])
            assert row['differenceFromTarget'] > .01, 'Edit would be a no-op'
            if name != 'ExtractIsoV':
                parent.GripsOn = True
                grips = parent.GetGrips()
                assert len(grips) == 4, 'Expected exactly four NURBS grips'
                for grip in grips:
                    grip.CurrentLocation += v
                moved = doc.Objects.GripUpdate(parent, True)
                assert moved and moved.Id == parent_id
                moved.GripsOn = False
            else:
                assert doc.Objects.Transform(parent_id, Transform.Translation(v), True) == parent_id
        else:
            options = Rhino.FileIO.FileWriteOptions()
            options.FileVersion = 8
            options.SuppressDialogBoxes = True
            options.UpdateDocumentPath = False
            dst = os.path.join(base, name+'-Rhino8.3dm')
            assert not os.path.exists(dst)
            assert doc.WriteFile(dst, options)
            row['written'] = True

    try:
        get_row(name, os.path.join(base, name+'.3dm'), report)
    except Exception:
        report['error'] = traceback.format_exc()
    with open(result, 'w') as f:
        json.dump(report, f, indent=2)
except Exception:
    with open(os.path.join(base, 'rhino8-guard-error.txt'), 'w') as error:
        error.write(traceback.format_exc())
