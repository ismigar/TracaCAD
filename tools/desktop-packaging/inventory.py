"""Inventory trusted, unpacked desktop packages without executing their binaries."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import struct


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def inventory(root):
    result = {}
    for path in sorted(root.rglob("*")):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            result[name] = {"link": os.readlink(path)}
        elif path.is_file():
            result[name] = {"size": path.stat().st_size, "sha256": digest(path)}
    return result


def elf_needed(path):
    # Read the ELF64 little-endian PT_DYNAMIC and map DT_STRTAB via PT_LOAD.
    # This examines the binary, unlike ldd, and works on macOS too.
    data = path.read_bytes()
    if data[:6] != b"\x7fELF\x02\x01":
        raise ValueError(f"No és ELF64 little-endian: {path}")
    offset = struct.unpack_from("<Q", data, 32)[0]
    width, count = struct.unpack_from("<HH", data, 54)
    headers = [struct.unpack_from("<IIQQQQQQ", data, offset + i * width)
               for i in range(count)]
    dynamic = next((h for h in headers if h[0] == 2), None)
    if dynamic is None:
        return []
    entries = []
    for pos in range(dynamic[2], dynamic[2] + dynamic[5], 16):
        tag, value = struct.unpack_from("<QQ", data, pos)
        if not tag:
            break
        entries.append((tag, value))
    address = next(value for tag, value in entries if tag == 5)
    size = next(value for tag, value in entries if tag == 10)
    load = next(h for h in headers if h[0] == 1 and h[3] <= address < h[3] + h[5])
    start = load[2] + address - load[3]
    table = data[start:start+size]
    return [table[value:table.index(b"\0", value)].decode("ascii")
            for tag, value in entries if tag == 1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dmg", "nsis", "appimage", "mac", "win", "win-outer", "linux"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--appimage-offset", type=int, required=True,
                        help="SquashFS offset from 7zz l")
    args = parser.parse_args()
    roots = {"mac": args.mac, "win": args.win, "win-outer": args.win_outer,
             "linux": args.linux}
    payload = {label: inventory(root) for label, root in roots.items()}
    for label, files in payload.items():
        if not files:
            raise ValueError(f"No hi ha fitxers extrets: {label}")
    mac_apps = [p for p in args.mac.glob("*.app") if p.is_dir()]
    if len(mac_apps) != 1:
        raise ValueError("El DMG ha de contenir una sola app")
    web = [inventory(mac_apps[0] / "Contents/Resources/traca-web"),
           inventory(args.win / "resources/traca-web"),
           inventory(args.linux / "resources/traca-web")]
    # New native/installer notices are intentionally specific to each OS.
    web = [{n: v for n, v in p.items() if not n.startswith("Licenses/desktop/")}
           for p in web]
    if not web[0] or not web[0] == web[1] == web[2]:
        raise ValueError("El contingut web complet no coincideix entre paquets")
    with args.appimage.open("rb") as f:
        runtime = f.read(args.appimage_offset)
        if not runtime.startswith(b"\x7fELF") or f.read(4) != b"hsqs":
            raise ValueError("Offset AppImage incorrecte")
    linux = [args.linux / "resources/traca-native/TracaGeometry",
             args.linux / "resources/traca-native/lib/librhino3dm_native.so",
             *sorted((args.linux / "usr/lib").glob("*.so*"))]
    result = {
        "installers": {p.name: {"sha256": digest(p), "size": p.stat().st_size}
                       for p in (args.dmg, args.nsis, args.appimage)},
        "appimageRuntime": {"size": len(runtime), "sha256": hashlib.sha256(runtime).hexdigest()},
        "linuxNeeded": {p.relative_to(args.linux).as_posix(): elf_needed(p) for p in linux},
        "web": web[0],
        "payload": payload,
    }
    print(json.dumps(result, indent=2, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
