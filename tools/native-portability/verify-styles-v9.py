#!/usr/bin/env python3
"""Read, edit, detach and restore synthetic v9 named styles via the packaged CLI contract."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
suffix = ".exe" if os.name == "nt" else ""
fixture = root / ("fixtureStyles9" + suffix)
helper = root / ("TracaGeometry9" + suffix)
document = root / "Seccio-v9.3dm"
subprocess.run([fixture, document], check=True)

def invoke(op, data, payload=b"", count=0, version=90):
    return subprocess.run([helper, op, str(version), "0", str(count), str(len(data))],
                          input=data + payload, stdout=subprocess.PIPE, check=True).stdout

original = document.read_bytes()
styles = json.loads(invoke("section-styles-read", original))["styles"]
assert len(styles) == 1
style = styles[0]
identity = style["id"].lower().encode("ascii")
assert style["name"] == "Secció de prova"
assert style["style"]["width"] == 2.5 and style["style"]["color"] == "#0c2238"
updated = invoke("section-styles-edit", original, identity + struct.pack("<d", 3.75) + b"\x01\x91\x52\x13", 1)
assert updated[:32] == original[:32]
expected = style["style"] | {"width": 3.75, "color": "#915213"}
assert json.loads(invoke("section-styles-read", updated))["styles"] == [style | {"style": expected}]
section_report = lambda data: json.loads(invoke("layout-read", data))["sectionBoundaries"]
before, after = section_report(original), section_report(updated)
assert list(before["layers"]) == list(after["layers"]) and len(after["layers"]) == 1
assert list(before["objects"]) == list(after["objects"]) and len(after["objects"]) == 1
assert next(iter(after["objects"].values()))["style"] == expected
assert next(iter(after["layers"].values())) == expected
assert before["patterns"] == after["patterns"]
detached = invoke("section-styles-detach", updated)
assert json.loads(invoke("section-styles-read", detached))["styles"] == []
restored = invoke("section-styles-attach", detached, struct.pack("<I", len(updated)) + updated)
assert section_report(restored) == after
inherited_path = root / "Seccio-heretada-v9.3dm"
subprocess.run([fixture, inherited_path, "inherited"], check=True)
inherited = inherited_path.read_bytes()
untouched = json.loads(invoke("section-styles-read", inherited))["styles"][0]
assert untouched["style"]["color"] is None
new_width = invoke("section-styles-edit", inherited, identity + struct.pack("<d", 3.75) + bytes(4), 1)
assert json.loads(invoke("section-styles-read", new_width))["styles"] == [untouched | {"style": untouched["style"] | {"width": 3.75}}]
fixed_color = invoke("section-styles-edit", inherited, identity + struct.pack("<d", 3.75) + b"\x01\x91\x52\x13", 1)
assert json.loads(invoke("section-styles-read", fixed_color))["styles"] == [untouched | {"style": untouched["style"] | {"width": 3.75, "color": "#915213"}}]
new_id = b"15cb40ac-3316-443a-bda0-6a36fa4cc009"
report = lambda data: json.loads(invoke("section-styles-read", data))
create = lambda name: b"+" + new_id + struct.pack("<d", 5.25) + b"\x01\x10\x20\x30" + name.encode("utf-8")
created = invoke("section-styles-edit", original, create("Acabat d’obra"), 1)
new_style = next(row for row in report(created)["styles"] if row["id"].lower() == new_id.decode())
assert new_style["name"] == "Acabat d’obra" and new_style["style"]["width"] == 5.25
assert new_style["style"]["color"] == "#102030"
assert report(created)["links"] == report(original)["links"]
assert section_report(created) == before
source_layer = next(iter(before["layers"])).encode("ascii")
source_object = next(iter(before["objects"])).encode("ascii")
assign = lambda kind, target: b"=" + new_id + kind + target
assigned_layer = invoke("section-styles-edit", created, assign(b"L",source_layer), 1)
assert report(assigned_layer)["styles"] == report(created)["styles"]
assert next(iter(section_report(assigned_layer)["layers"].values())) == new_style["style"]
assert next(iter(section_report(assigned_layer)["objects"].values())) == next(iter(before["objects"].values()))
assigned = invoke("section-styles-edit", assigned_layer, assign(b"O",source_object), 1)
assert report(assigned)["styles"] == report(created)["styles"]
assert next(iter(section_report(assigned)["objects"].values())) == {"source":1,"style":new_style["style"]}
assert all(row[2].lower() == new_id.decode() for row in report(assigned)["links"])
# Save the result to disk and reopen it in a fresh native process; detaching
# and restoring is the same v8 working-copy route used after other CAD edits.
persisted = root / "Seccio-creada-i-assignada-v9.3dm"
persisted.write_bytes(assigned)
assert report(persisted.read_bytes()) == report(assigned)
without_styles = invoke("section-styles-detach", persisted.read_bytes())
equivalent = invoke("section-styles-attach", without_styles, struct.pack("<I", len(assigned)) + assigned)
assert report(equivalent) == report(assigned)
assert section_report(equivalent) == section_report(assigned)

empty = root / "Seccio-buida-v9.3dm"
subprocess.run([fixture, empty, "empty"], check=True)
assert report(empty.read_bytes()) == {"styles":[], "links":[]}
first = invoke("section-styles-edit", empty.read_bytes(), create("Primer estil"), 1)
assert len(report(first)["styles"]) == 1
by_object = invoke("section-styles-edit", first, assign(b"O",source_object), 1)
assert next(iter(section_report(by_object)["objects"].values()))["source"] == 1
(root / "Seccio-primera-reassignada-v9.3dm").write_bytes(by_object)
(root / "Seccio-creada-v9.3dm").write_bytes(created)
(root / "Seccio-primera-v9.3dm").write_bytes(first)
(root / "Seccio-capa-v9.3dm").write_bytes(assigned_layer)

for operation, payload, count, version in (
    ("section-styles-edit", identity + struct.pack("<d", float("nan")) + b"\x01\x91\x52\x13", 1, 90),
    ("section-styles-edit", b"", 0, 90),
    ("section-styles-edit", create("Secció de prova"), 1, 90),
    ("section-styles-edit", create("A" * 129), 1, 90),
    ("section-styles-edit", create("A\x00B"), 1, 90),
    ("section-styles-edit", create("Correu"), 1, 80),
    ("section-styles-edit", b"=" + identity + b"O" + new_id, 1, 90),
    ("section-styles-edit", b"=" + identity + b"O" + source_object * 2, 1, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + b"\x02\x00\x00\x00", 1, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + b"\x00\x00\x00\x01", 1, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + bytes(3), 1, 90),
    ("section-styles-read", b"", 0, 80),
    ("layout-write", b"", 0, 90),
):
    result = subprocess.run([helper, operation, str(version), "0", str(count), str(len(original))],
                            input=original + payload, stdout=subprocess.PIPE)
    assert result.returncode and not result.stdout
print("PASS v9 native named style table, ID, object/layer links, hatch, read/edit/create/assign/restore and strict version routing")
