#!/usr/bin/env python3
"""Exercise the actual Traça native CLI using only a synthetic temporary .3dm."""
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile

root = Path(sys.argv[1]).resolve()
suffix = ".exe" if os.name == "nt" else ""
fixture = root / ("fixture" + suffix)
helper = root / ("TracaGeometry" + suffix)

with tempfile.TemporaryDirectory(prefix="traca-native-proof-") as directory:
    source = Path(directory) / "point.3dm"
    result = Path(directory) / "point-and-page.3dm"
    subprocess.run([fixture, "create", source], check=True)

    def invoke(command, archive, additional=b"", count=0):
        return subprocess.run(
            [helper, command, "80", "0", str(count), str(len(archive))],
            input=archive + additional, stdout=subprocess.PIPE, check=True,
        ).stdout

    def text(value):
        payload = value.encode("utf-8")
        return struct.pack("<I", len(payload)) + payload

    original = source.read_bytes()
    assert json.loads(invoke("layout-read", original))["pages"] == []
    # Both a malformed archive and malformed write payload must fail, emitting no 3DM.
    for command, archive, additional, count in [
        ("layout-read", original[:32] + bytes(48), b"", 0),
        ("layout-write", original, bytes(5), 1),
    ]:
        invalid = subprocess.run(
            [helper, command, "80", "0", str(count), str(len(archive))],
            input=archive + additional, stdout=subprocess.PIPE,
        )
        assert invalid.returncode != 0 and not invalid.stdout

    page_id = "15cb40ac-3316-443a-bda0-6a36fa4cc001"
    page_name = "Plànol sintètic"
    page = (text("") + page_id.encode("ascii") + struct.pack("<I", 0) + text(page_name)
            + struct.pack("<ddI", 297, 210, 0))
    updated = invoke("layout-write", original, page, 1)
    assert updated.startswith(b"3D Geometry File Format")
    result.write_bytes(updated)
    subprocess.run([fixture, "verify", result], check=True)
    layout = json.loads(invoke("layout-read", updated))
    assert len(layout["pages"]) == 1 and layout["skipped"] == 0
    assert layout["pages"][0] == {
        "id": page_id, "name": page_name, "width": 297, "height": 210, "details": []
    }
    signatures = json.loads(invoke("layout-signatures", updated))
    assert len(signatures["pages"]) == 1 and re.fullmatch(r"[a-f0-9]{64}", signatures["pages"][0])
    assert signatures == json.loads(invoke("layout-signatures", updated))
    exported = invoke("layout-export", updated, page_id.encode("ascii"), 1)
    assert json.loads(invoke("layout-signatures", exported)) == signatures
    # Template import is fail-closed on missing selected pages; no output on rejection.
    imported = invoke("layout-import", original, struct.pack("<I", len(exported)) +
                      page_id.encode("ascii") + exported, 1)
    result.write_bytes(imported)
    subprocess.run([fixture, "verify", result], check=True)
    imported_pages = json.loads(invoke("layout-read", imported))["pages"]
    assert len(imported_pages) == 1 and imported_pages[0]["name"] == page_name
    invalid = subprocess.run(
        [helper, "layout-import", "80", "0", "1", str(len(original))],
        input=original + struct.pack("<I", len(updated)) + b"0" * 36 + updated, stdout=subprocess.PIPE,
    )
    assert invalid.returncode != 0 and not invalid.stdout
    # A named view receives a real native section plane and a depth persisted on its clipping surface.
    section = Path(directory) / "section.3dm"
    subprocess.run([fixture, "create-section", section], check=True)
    section_id = b"15cb40ac-3316-443a-bda0-6a36fa4cc002"
    view_edit = struct.pack("<IB", 0, 1) + section_id + struct.pack("<9d", 0,0,9, 1,0,0, 0,1,0)
    staged = invoke("section-views-write", section.read_bytes(), view_edit, 1)
    depth_edit = section_id + struct.pack("<IdIII", 1, 25.0, 0, 0, 0)
    finished = json.loads(invoke("layout-read", invoke("section-clip-write", staged, depth_edit, 1)))
    assert finished["clippingSettings"][section_id.decode()]["depth"] == 25
    assert finished["namedViewPlanes"], finished
    print(json.dumps({"result": "pass", "original_point": [2,3,5], "written_page": layout["pages"][0],
                      "page_signature": signatures["pages"][0]}, ensure_ascii=False))
