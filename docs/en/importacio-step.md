# STEP import with editable solids

The import reads local STEP Part 21 text files with the [STEPControl_Reader from OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_s_t_e_p_control___reader.html) reader, already distributed as part of the free Traca core. It does not require Rhino or a conversion service. It returns a provisional 3DM v8 in millimeters with editable B-rep solids. The read operation does not modify the open document.

Valid solids with planar or NURBS faces are supported that the kernel can reconstruct preserving native clipping curves, all faces, topological validity, and geometric boundaries. Planar faces retain exact UV coordinates. Clipping ends are not changed and no meshes or approximations are generated. A file with multiple roots is atomic: if one fails, no solid is returned. The test checks the size and volume of a STEP in inches written independently by OpenCASCADE and of two solids exported by Traca.

Meshes, wireframes, open surfaces, or other curved analytical surfaces that require unchecked clipping reparameterization, such as partial cylinders, cylinders with holes, or cones, are now not imported. The format does not restore histories, materials, assembly names, or external dependencies. Files must declare a supported unit in each 3D context. First version limits: 16 MiB, 100.000 STEP entities, 128 solids, and 600 faces.

A complete analytic circular cylinder, straight or inclined, with a single side face, two flat circular tops, and a straight seam is also supported. The kernel reconstructs the exact cylinder from the axis, radius, height, and seam, without going through tight points or meshes. Shared edges, boundaries, and volume of the original B-rep are checked. Independent probes from [Rhino 8](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.volumemassproperties/) have measured the two imported solids to within less than 6 × 10⁻¹² mm³ of 160π mm³, with three faces, three edges, and an outward orientation. The description of the cylinder faces and boundaries comes from the [official OpenCASCADE reference](https://dev.opencascade.org/doc/refman/html/class_b_rep_prim_a_p_i___make_cylinder.html).

```sh
node --test tests/step-import.test.mjs
```


To repeat the independent check, export the synthetic tests with `TRACA_STEP_IMPORT_OUT=/ruta/proves-noves`, copy `scripts/verify-rhino8-step-cylinder.py` to it and run it with `rhinocode script` from Rhino 8 already open. It only reads the test files without windows and writes a receipt with the measurements.
