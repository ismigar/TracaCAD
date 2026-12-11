# DXF import of editable geometry

**File → Import** adds geometry to the open model; does not change the model name or saved origin. The operation can be undone with a single command. Supports ASCII or UTF-8 text DXF with lines, points, circles, arcs, and flat polylines, modern or old. Circular segments of polylines are reconstructed from the curvature (*bulge*), not as a series of straight lines.

The import converts the file's length units to those of the model. If the DXF is unitless, it asks what the coordinates represent. It preserves the layer names under the prefix **DXF ·** and uses a new name if one already exists. It does not import colors, line styles, or layout metadata.

Binary files, embedded blocks, text, dimensions, plots, polylines with width, meshes, and paper space are outside this reader. If the document has an unsupported entity or invalid geometry, it does not add a partial result. The file limit is 20 MiB.

Autodesk references: [light polyline](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm), [vertex](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-0741E831-599E-4CBF-91E1-8ADBCFD6556D.htm), [entity axes](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-E19E5B42-0CC7-4EBA-B29F-5E1D595149EE.htm) and [file units](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).
