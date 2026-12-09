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
for operation, payload, count, version in (
    ("section-styles-edit", identity + struct.pack("<d", float("nan")) + b"\x01\x91\x52\x13", 1, 90),
    ("section-styles-edit", b"", 0, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + b"\x02\x00\x00\x00", 1, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + b"\x00\x00\x00\x01", 1, 90),
    ("section-styles-edit", identity + struct.pack("<d", 3.75) + bytes(3), 1, 90),
    ("section-styles-read", b"", 0, 80),
    ("layout-write", b"", 0, 90),
):
    result = subprocess.run([helper, operation, str(version), "0", str(count), str(len(original))],
                            input=original + payload, stdout=subprocess.PIPE)
    assert result.returncode and not result.stdout
print("PASS v9 native named style table, ID, object/layer links, hatch, read/edit/restore and strict version routing")
