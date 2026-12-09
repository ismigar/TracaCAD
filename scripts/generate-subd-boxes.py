"""Build smooth unit-box topologies using the official Rhino3dm 8.35.0 native library.

Usage: python3 scripts/generate-subd-boxes.py /path/to/librhino3dm_native.dylib
The browser uses the generated OpenNURBS objects through the matching rhino3dm JS library.
"""
import base64
import ctypes as C
import itertools
import json
from pathlib import Path
import sys
import zlib

native = C.CDLL(sys.argv[1])
pointer, integer, unsigned, boolean, real = C.c_void_p, C.c_int, C.c_uint, C.c_bool, C.c_double


def bind(name, result, *args):
    fn = getattr(native, name)
    fn.argtypes, fn.restype = args, result
    return fn


new_mesh = bind("ON_Mesh_New", pointer, pointer)
set_vertex = bind("ON_Mesh_SetVertex", boolean, pointer, integer, real, real, real)
add_face = bind("ON_Mesh_AddFace", integer, pointer, integer, integer, integer, integer)
subd_from_mesh = bind("ON_SubD_CreateFromMesh", pointer, pointer, pointer)
write = bind("ON_WriteBufferArchive_NewWriter", pointer, pointer, C.POINTER(integer), boolean,
             boolean, boolean, C.POINTER(unsigned))
buffer = bind("ON_WriteBufferArchive_Buffer", pointer, pointer)
library_version = bind("ON_WriteBufferArchive_OpenNURBSVersion", unsigned, pointer)
delete_writer = bind("ON_WriteBufferArchive_Delete", None, pointer)
delete_object = bind("ON_Object_Delete", None, pointer)
bind("ON_Begin", None)()


def make_box(counts):
    mesh = new_mesh(None)
    vertices = {}

    def vertex(xyz):
        key = tuple(xyz)
        if key not in vertices:
            pos = [n / total for n, total in zip(key, counts)]
            index = len(vertices)
            if not set_vertex(mesh, index, *pos):
                raise ValueError("Invalid mesh vertex")
            vertices[key] = index
        return vertices[key]

    for normal in range(3):
        u, v = (normal + 1) % 3, (normal + 2) % 3
        for side in (0, counts[normal]):
            for i in range(counts[u]):
                for j in range(counts[v]):
                    quad = []
                    for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        point = [0, 0, 0]
                        point[normal], point[u], point[v] = side, i + du, j + dv
                        quad.append(vertex(point))
                    if side == 0:
                        quad.reverse()
                    if add_face(mesh, *quad) < 0:
                        raise ValueError("Invalid quad")
    subd = subd_from_mesh(mesh, None)
    if not subd:
        raise ValueError("Could not construct SubD")
    version, length = integer(80), unsigned()
    writer = write(subd, C.byref(version), False, False, False, C.byref(length))
    if not writer or not length.value:
        raise ValueError("Could not encode SubD")
    data = C.string_at(buffer(writer), length.value)
    result = {"archive3dm": version.value, "opennurbs": C.c_int32(library_version(writer)).value,
              "deflate": base64.b64encode(zlib.compress(data, 9)).decode("ascii")}
    delete_writer(writer)
    delete_object(subd)
    delete_object(mesh)
    return result


boxes = {"".join(map(str, counts)): make_box(counts)
         for counts in itertools.combinations_with_replacement(range(1, 4), 3)}
output = Path(__file__).resolve().parent.parent / "src" / "subd-boxes.json"
output.write_text(json.dumps(boxes, separators=(",", ":")) + "\n")
