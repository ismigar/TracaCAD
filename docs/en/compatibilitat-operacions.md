# 3DM history test matrix

Objective: continue work with **a single v8 3DM file**, without mixing test levels. Synthetic cases executed on public code `4d7f55f`, with Rhino 8.37.26307.15002. The results describe these cases, not all variants of a command.

| Operation and variant | Traca: reopen, edit entry, recalculate and save | Rhino 8 application | Rhino 9 application |
| --- | --- | --- | --- |
| **Loft**, three compatible cubic open profiles | Yes. Identity of the record and objects preserved. | Yes: v8, the surface fits back to the moved profile and Traca reopens and recalculates the return. | Yes: same case in v8 and v9. See [Loft](compatibilitat-3dm.md) results. |
| **RemapCPlane**, copy of a line | Yes. The copy follows the destination plane. | Yes: After editing in Rhino, the copy goes to `[4,12,3] → [5,16,5]`; Traca edits and saves again while maintaining the same record. | Pending testing with the app. |
| **Symmetry**, open curve and position continuity | Yes. The reflected half follows the source. | Yes: After editing in Rhino, the curve goes to `[0,3,2] → [-6,7,2]`; the return recalculates and preserves the identifier. | Pending testing with the app. |
| **ExtractIsoCurve**, one-sided surface and full domain | Yes. The curve preserves the relative parameter when moving the surface. | Yes: After editing in Rhino, the ends are `[0,1,2] → [8,1,2]`; Traca re-edits and preserves the identifier. | Pending testing with the app. |
| **ExtractClippingSlices**, flat slice of a sphere | Yes. When moving the sphere 1 mm in X, the edge moves 1 mm in X; it preserves the identity. | Rhino opens the geometry and detects the history record. The slice **did not** follow the edit in the Rhino test. Recalculation in Rhino remains unverified. | Pending testing with the app. |
| **Mirror**, copy of a line, open polyline, open or periodic NURBS, or B-rep box with fixed plane | Yes, from a recognized Rhino v8 native record. | Yes, including a displaced plane. The solid maintains the volume of 27 cubic units and the orientation outwards. | Pending testing. |
| **ExtrudeCrv**, +Z direction with a horizontal polyline, a circle or a closed NURBS, also periodic | Yes, for verified native records, with or without caps in the indicated cases. | Yes: Closed polyline and NURBS keep both caps, and two-sided circular extrusion goes from Z=−2–6 to Z=0–8. | Pending testing. |
| Unknown registration or with a missing original part | **Preserved, not recomputable**. Save is blocked if the output loses the record. | The history record is kept. Recalculation is unverified. | Same limit. |
| 3DM without native history | **Geometry only** for Rhino. May contain Traca's own history. | Twin extrusion generated in Rhino 8 without saving history opens as single geometry. | Same limit. |

To switch between Rhino 8, Rhino 9, and Traca, choose **3DM v8**. Outside of the above cases, neither a visible record nor a file that opens shows that the other application can recompute it. This does not convert Fusion timelines or Grasshopper graphs to native history.

## Reproduction

```sh
npm ci
TRACA_3DM_MATRIX_OUT=/tmp/traca-proves-3dm node --test tests/operation-matrix.test.mjs
node --test tests/history-3dm.test.mjs
```

The first test generates the initial models and files saved by Traca and writes the expected UUIDs and coordinates in JSON. In Rhino, open only the starting 3DM, enable update history results, and move the chosen input object (UUID to `input`). Move **(2,3,4)** for plane copy, **(0,3,2)** for reflection, **(0,0,2)** for isocurve and **(1,0,0)** for cut. Check the coordinates of the JSON result and save a new .3dm v8. When you open it in Traca, the output object and record must retain the same identity and respond to another edit.

### Rhino Controls: ExtrudeCrv with and without history

Two independent extrusions have been created in Rhino 8.37 from a closed rectangle, with `DeleteInput=No`. The first file has history recorded and Rhino confirms that the result has a record. The version of that control still marked it as **preserved**; adding a third line unrelated to the extrusion and saving preserves the original record byte by byte. The second file, with the same geometry and no history recorded, is marked as **geometryonly**. Using this second file as a possible save of the first one correctly activates loss protection. None of the synthetic files include user data or designs.

## Rhino Expansion 8.37 (December 9, 2026)

This second batch uses the public code `a0afa4f6` and the Apple Silicon DMG from Preview 2. All geometry and history exchange is done with **a single .3dm v8 file per document**. The test JSONs only contain the expected measurements and identifiers; no application needs them to open or recalculate the model.

| Variant | Editing in Rhino 8.37 from a Traca 3DM | Return to Traca |
| --- | --- | --- |
| **Straight loft**, two open cubic profiles | Raises the top profile by 2 mm. The two corners of this edge go from Z=0 to Z=2; the bottom edge does not move. | Reopen and recalculate with a second increase to Z=4. |
| **ExtractIsoCurve in V**, a flat 8 × 6 mm | The curve follows the face at Z=2 and maintains X=3 and Y=0, 3 and 6 at the three verified points. | Reopen and recalculate the isocurve at Z=4. |
| **Smooth symmetry**, initial endpoint of an open cubic curve | When raising the font 2 mm, the beginning, middle and end of the copy maintain X/Y and reach Z=2. | Reopen and recalculate the mirrored copy at Z=4. |

Rhino recognized and recalculated the native register in all three cases. The Rhino save and the new recalculation in Traca preserved the identifiers of the register and the objects involved. The symmetry plane can move with the input without the register losing its identity. The public **DMG** also opened all three variants, added a separate box to them, saved them, and reopened them with the same measurements and history relationships. This package test is complementary and does not replace the input editing test. See [the measurements and footprints of the run](../evidencies/rhino8-expansion.json).

These are specific cases on macOS and in v8 format, **no** a statement about all variants, other commands, operating systems, or Fusion history. The previous test of `ExtractClippingSlices` in Rhino continues without verified recalculation.

### Repeat the expansion

1. Create the models in a new directory, without spaces in the path to facilitate macros. Keep a copy of the original models aside: Rhino can autosave the test document when editing it. Copy the probe into it:

   ```sh
   TRACA_RHINO8_PROOF_OUT=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
   cp scripts/verify-rhino8-expanded.py /tmp/traca-rhino8-prova-nova/probe.py
   ```

2. With history results update active, open each synthetic `.3dm` in Rhino 8 and, from that active document, run `_-RunPythonScript /tmp/traca-rhino8-prova-nova/probe.py` twice as separate commands. The first applies the edit and the second checks the effects, after Rhino has finished recalculating. Only save a new copy `*-Rhino8.3dm` when the measurements pass and the history is preserved. If the active document is not the expected synthetic file, the probe does not edit.
3. Validate Rhino saves in Traca and recalculate them; the test checks geometry and registration after reopening the resulting 3DM:

   ```sh
   TRACA_RHINO8_PROOF_INPUT=/tmp/traca-rhino8-prova-nova \
   TRACA_RHINO8_PROOF_RETURN=/tmp/traca-rhino8-prova-nova \
   node --test tests/rhino8-expanded.test.mjs
   ```

4. Optionally, run the executable inside the DMG with `--verify ENTRADA.3dm SORTIDA.3dm` (separate directory, new output, same base name). With `TRACA_RHINO8_PROOF_INPUT` pointing to the unopened copies in Rhino and `TRACA_RHINO8_PROOF_PACKAGED` to the outputs, the same test independently verifies the measurements and identity of the record.

### A different command created in Rhino: Mirror

Rhino 8 created a mirrored copy of a line and recorded its native history. The Traca DMG opened this 3DM, added a separate box to it, and saved it keeping the original **645 bytes** record. Traca marked it "to continue in Rhino": that version did not yet **recalculate Mirror**. When we reopened the Traca copy in Rhino, we moved the input line up 2 mm. The mirrored line also went from Z=0 to Z=2, with the same X/Y endpoints and the history still active.

To repeat the check, also copy `scripts/verify-rhino8-mirror.py` to the directory containing the synthetic files. Open `MirrorSeed.3dm` in Rhino 8 and run the probe once. With the Traca DMG, test the resulting `Mirror-Rhino8.3dm` using `--verify`, with `Mirror-roundtrip.3dm` as the output in the same directory. Open that copy in Rhino 8 and run the probe twice as separate commands. Keep an untouched copy of `Mirror-roundtrip.3dm` **before** opening it in Rhino, because autosave can change the opened file. To validate, place the untouched copy in a directory with `Mirror-Rhino8.3dm`, `Mirror-recalculated-Rhino8.3dm` and the two receipts, `MirrorSeed-result.json` and `Mirror-roundtrip-result.json`. Finally:

```sh
TRACA_RHINO8_PROOF_MIRROR=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
```

### Mirror and extrusion with recalculation in Traca

The new code adopts verified variants of two history commands **created in Rhino**. It does not generate new native records for these two Traca commands. When editing the source, it saves the geometry and preserves the original record byte-by-byte in the same **.3dm v8**. Files with an unrecognized variant, a missing reference, or geometry that does not match the record are preserved without promising recalculation. The mirror requires a fixed planar reflection and a complete object. In solids, a simple B-rep is adopted with six single-contour flat faces, twelve straight edges, and eight three-edge valent vertices. The test verifies that the volume, outward orientation, and the same identifier are preserved. It does not include complex solids, open surfaces, subcurves, or planes linked to another object.

Extrusion requires a single horizontal profile and verified fields (positive distance in +Z direction). In a circle, the wall retains the exact rational NURBS representation, without polygonization. A closed, non-periodic, and periodic degree 3 NURBS have also been tested. In the periodic case, Rhino and Traca maintain the **periodic source** and fix the end nodes only on one copy of the wall profile. The domain is not modified or the curve is readjusted. In the round trip test, 41 points were compared at the same parameters, seam status, both caps, and the registration and object identifiers. In the mirror, source and copy remain periodic.

In case of another native representation that does not match the expected geometry, the record is kept without recalculation. Oblique direction, negative distance, taper, two sides without caps, and multiple profiles were not tested in the Rhino 8.37 verified batch. See below for new synthetic tests. Recalculation of periodic cases has been verified with Rhino 8.37 and Native Traca on macOS, not Rhino 9, Windows, or Linux.

The implementation is my own, based on synthetic files created with Rhino 8.37 and McNeel's public references: [Transform.Mirror](https://developer.rhino3d.com/api/rhinocommon/rhino.geometry.transform/mirror), [ExtrudeCrv](https://docs.mcneel.com/rhino/8/help/en-us/commands/extrudecrv.htm) and [Extrusion](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.extrusion/) and [Brep.SolidOrientation](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.brep/?member=solidorientation). It does not distribute Rhino executables, Rhino-generated test files, or its code.

To repeat the full test, prepare a mirror 3DM v8 as in the previous section and a `ExtrudeCrv-native.3dm` with history enabled, a closed rectangle of dimensions 4 × 3 at XY, origin (0,0,0), and the command `_-ExtrudeCrv _DeleteInput=_No _Solid=_No 4`. Use only synthetic data. Run:

```sh
TRACA_RHINO8_SIMPLE_INPUT=/ruta/entrades-sintetiques TRACA_RHINO8_SIMPLE_EXCHANGE=/ruta/intercanvi-nou node --test tests/rhino8-simple-history.test.mjs
cp scripts/verify-rhino8-simple-history.py /ruta/intercanvi-nou/
```

With automatic history recalculation enabled, launch the probe from Rhino 8 already opened with `rhinocode script`. Open the two files temporarily in windowless documents, move the sources, check the UUIDs and write different files with the measurements. Do not open or change the user document. Then check the return with the two variables `TRACA_RHINO8_SIMPLE_INPUT` and `TRACA_RHINO8_SIMPLE_RETURN` (swap directory) and the same test. The test also checks that the disappearance of the source is not announced as a recalculation.

To repeat the expansion, copy `scripts/create-rhino8-simple-variants.py` to a new directory. Run it with `rhinocode script` in Rhino 8 on macOS: create separate windows for the test models, do not edit previously opened documents, and only save synthetic files with new names. Point to this directory with `TRACA_RHINO8_SIMPLE_VARIANTS`. Point to a new directory with `TRACA_RHINO8_SIMPLE_EXCHANGE` to prepare the output, run the Rhino verification probe from this directory, and rerun the test with `TRACA_RHINO8_SIMPLE_VARIANTS_RETURN` pointing to it. Variants of the expansion verify the cap count, UUIDs, geometric limits on all three axes, and native register bytes.

To also test the solid, circle and NURBS with caps, indicate the same input directory with `TRACA_RHINO8_SIMPLE_SOLIDS` and the directory of the files that Rhino returns with `TRACA_RHINO8_SIMPLE_SOLIDS_RETURN`.


For both operations with a periodic NURBS, use `TRACA_RHINO8_SIMPLE_PERIODIC` for the original file directory and `TRACA_RHINO8_SIMPLE_PERIODIC_RETURN` for the 3DMs returned by Rhino. Local testing of nodes and parametric geometry always runs, even without Rhino installed.

### Extension with synthetic files v8

Traca can also recompute a fixed-plane **Mirror** for closed polylines, arcs or circles, and closed non-periodic NURBS, provided the source and copied geometry match the record. For **ExtrudeCrv** on a single horizontal profile, recognition supports signed distances, the reverse vertical direction and extrusion to both sides without caps. The profile, path endpoints and caps are checked before the operation is marked as recomputable.

Synthetic tests of closed polyline and circle reflected, negative extrusion, reverse direction, and two-sided extrusion without caps with open or closed profile, do an edit, save, reopen **only `.3dm`**, do a second edit and check the same record byte by byte:

```sh
node --test tests/rhino-native-history-variants.test.mjs
```

These test files do not test the new variants back and forth with Rhino 8 or 9; a field arrangement or geometry that does not match the conditions remains **preserved, not recalculated**. An oblique or conical extrusion, with multiple profiles or a B-rep result not equivalent to a simple extrusion, is outside this extension.
