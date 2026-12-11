# Manufacturing: 2D DXF, STEP and exchange with Rhino 8

There are two manufacturing options in the Traca **Export Geometry** menu. Use explicit selection when you want to control exactly what is included:

- **DXF 2D (millimeters)**. Exports exact horizontal lines, polylines, arcs, and circles. They must be at the same elevation; the file preserves the X/Y coordinates and only sets Z to zero. Layers separate the cutting and engraving paths: you can export just the marks or send both layers and assign the operation to the cutter. Traca does not automatically convert text, free curves, solids, or inclined geometry. Do not change the scale when importing; check a known distance before engraving or cutting. Some programs read the units in the file with a manual default: choose mm.
- **STEP of solids (millimeters)**. Write closed B-rep solids - not meshes or relabeled STL. If it detects a mesh, open surface, undefined units, or a shape that cannot be converted validly, it rejects the export. This does not export CAD history and does not promise that all combinations of cut faces, shells, or specialized geometry will be transferable.
- **3DM v8**, with **Save as…**. This is the common format for Traca, Rhino 8, and Rhino 9. The file preserves native geometry and history when the operation is interoperable. See the [operation matrix](compatibilitat-operacions.md) and the Rhino [procedure](compatibilitat-3dm.md). Neither STEP nor DXF replaces 3DM to preserve the relationship between operations.

This part adds **export**; it does not add DXF/STEP import to Traca or certify a specific cutter. It maintains the original versions of the design.

## Reproducible tests

```sh
npm ci
TRACA_FABRICATION_OUT=/tmp/traca-proves-fabricacio node --test tests/fabrication-workflows.test.mjs
npm run build
TRACA_CHROME=/ruta/a/chrome node --test tests/fabrication-browser.test.mjs
```

Without `TRACA_FABRICATION_OUT` the tests do not write files to disk. If specified, use a tests folder, not a real build folder. `TRACA_CHROME` is the path to the Chrome or Chromium executable, not a remote browser. The test opens a temporary local session and closes the process when finished. On Windows, these variables can be assigned with PowerShell environment syntax.

| Synthetic case | What is verified? |
| --- | --- |
| **Wooden ruler in L** | Contour of **150 × 110 mm** closed, thickness not exported, 182 separate cut marks. Step of **1 mm** from inside corner **(25,25)**. Also generated an engraving only file. A standalone ezdxf reader 1.4.3 opened both without errors or repairs. Circles/arcs, inch conversion and rejection of a skewed or incompatible selection are checked. |
| **15 mm test riser** | Solid with a notch, **40 × 30 × 15 mm**, with **16,500 mm³** volume. The STEP reader checks a single valid solid part, dimensions and volume from B-rep faces, not triangles. The conversion of an inch checks out as **25.4 mm**. |
| **Loft with history**, a single file | A 3DM v8 with three open profiles, a surface and its native registration, without auxiliary files. A profile is moved, the surface is recalculated, the output is reopened and the identifiers are checked. To validate in real Rhino 8 you need to open and edit the 3DM, not just run the SDK tests. |

The Chromium test uses the same export dialog as the user, completes DXF and STEP downloads, and re-exports the 3DM history into a single file. Verified on macOS; Windows and Linux should be validated in their environment. DXF structure and units follow the official Autodesk reference [Autodesk DXF reference](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).

**Independent verification in Rhino 8.37.26307.15002.** Its STEP reader reopened the riser as a single valid B-rep piece, with box **(0,0,0) → (40,30,15) mm** and exact volume **16,500 mm³**. It also opened the 3DM v8 test with four objects and a native register, with no auxiliary files. Rhino's windowless DXF reader did not return any imports in this test; the DXF did verify with the standalone ezdxf reader, and it does not claim to be verified in Rhino or on a slicer.
