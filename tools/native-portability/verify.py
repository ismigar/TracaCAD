#!/usr/bin/env python3
"""Exercise the actual Traça native CLI using only a synthetic temporary .3dm."""
import json
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile

root = Path(sys.argv[1]).resolve()

with tempfile.TemporaryDirectory(prefix="traca-native-proof-") as directory:
    source = Path(directory) / "point.3dm"
    result = Path(directory) / "point-and-page.3dm"
    subprocess.run([root / "fixture", "create", source], check=True)

    def invoke(command, archive, additional=b"", count=0):
        return subprocess.run(
            [root / "TracaGeometry", command, "80", "0", str(count), str(len(archive))],
            input=archive + additional, stdout=subprocess.PIPE, check=True,
        ).stdout

    def text(value):
        payload = value.encode("utf-8")
        return struct.pack("<I", len(payload)) + payload

    original = source.read_bytes()
    assert json.loads(invoke("layout-read", original))["pages"] == []
    page_id = "15cb40ac-3316-443a-bda0-6a36fa4cc001"
    page_name = "Plànol sintètic"
    page = (text("") + page_id.encode("ascii") + struct.pack("<I", 0) + text(page_name)
            + struct.pack("<ddI", 297, 210, 0))
    updated = invoke("layout-write", original, page, 1)
    assert updated.startswith(b"3D Geometry File Format")
    result.write_bytes(updated)
    subprocess.run([root / "fixture", "verify", result], check=True)
    layout = json.loads(invoke("layout-read", updated))
    assert len(layout["pages"]) == 1 and layout["skipped"] == 0
    assert layout["pages"][0] == {
        "id": page_id, "name": page_name, "width": 297, "height": 210, "details": []
    }
    signatures = json.loads(invoke("layout-signatures", updated))
    assert len(signatures["pages"]) == 1 and re.fullmatch(r"[a-f0-9]{64}", signatures["pages"][0])
    assert signatures == json.loads(invoke("layout-signatures", updated))
    print(json.dumps({"result": "pass", "original_point": [2,3,5], "written_page": layout["pages"][0],
                      "page_signature": signatures["pages"][0]}, ensure_ascii=False))
