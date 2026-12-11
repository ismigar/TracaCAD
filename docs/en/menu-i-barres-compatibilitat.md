# Find in Traca the commands you know from Rhino 9

Comparison of the native edition of Traca with Rhino 9 for Mac. Traca menus and toolbars are generated from its own commands. A shortcut in the same family does not imply that all modes, formats, or plug-ins are equivalent.

## Commands that were already there, now easier to find

| Place in Traca | What you will find there |
| --- | --- |
| **File** | Print (⌘P), import plans, dimension styles, construction plans, views and guides from a 3DM. You also have the work session and copy document options. |
| **Surfaces** | Plane, transition (Loft), sweep with one or two guides and revolution, without searching for them in the alphabetical catalog. |
| **Solids** | Extrudes a curve, hollows, covers, rounds, and combines solids. The type of geometry supported depends on the operation; not all cases have the same result as in Rhino. |
| **Drawing** | Linear, radius, diameter and angle dimensions, and access to plans and section styles. |
| **Renderitza** | Render and preview, render in a window, batch render of saved views, lights, materials and safe frame. |
| **Window → Panels** | Layers, objects, properties and saved views. |

The Main bar has two buttons per row. You can open a button's options with the triangle or with **Option + Down Arrow**; **Shift + Enter** executes the alternative. The rest of the commands follow in the menus and catalog.

## What is limited or does not yet have an equivalent?

- **Versions and formats.** **Save as** supports 3DM v8 and, when conversion is verified, v9. If the document is already v9, lossy flattening to v8 is not offered. Does not include all Rhino formats or the macOS version browser. **File → Import** supports text DXF with flat geometry and a subset of STEP closed solids; it is not a reader for all DXF/STEP files. [Save to Rhino 9](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/save.htm)
- **Advanced geometry.** Boolean, hollow, and edge join commands exist. Some cases are limited to planar or convex shapes, or produce a mesh. Not all cases are preserved as editable NURBS solids.
- **Graphs and extensions.** The Rhino player can run a definition with its inputs without opening the Grasshopper editor. In Traca, the [graph player](reproductor-grafs.md) allows you to adjust the inputs and calculate a compatible graph without touching the editor. It only incorporates the result into the model if you ask it to. It does not run scripts or external plugins. The Traca manager is for its own plugins and is not a Rhino package manager or load its compiled plugins. [Grasshopper in Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/grasshopper.htm) · [Rhino Package Manager](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/packagemanager.htm)
- **Batch rendering.** Already exists. The native workflow uses external Blender/Cycles, and other editions can export the scene and jobs. It is not the same renderer that Rhino integrates. [Rendering in Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/rendering.htm)
- **Bars.** The main families are recognizable, but the alternatives, shortcuts, and drop-downs do not correspond one to one. No Rhino bars or icons are distributed.

## Main tape top and side bar

The top ribbon retains the Traca tabs and actions. **Window → Standard Bars** shows or hides it, independently of the left bar. Tabs do not change the sidebar buttons.

The Main bar, on the left of the viewer, is the only modeling tool sidebar. It has the 20 rows of the Main profile checked in Rhino 9 for Mac with the icons and commands native to Traca. The buttons use the available equivalents: for example, the union works with solids supported by the Traca core and the surface mesh is an approximate triangulation. If not all faces can be triangulated, the conversion stops and the original model is preserved. Triangles open the corresponding families with Traca commands. **Polygon** includes three squares: for center and corner, for center and midpoint of side, and for two ends of side. In **Push/Stretch**, the auto construction plane toggles the same mode as the "Auto C-Plane" button. With a single selection, it takes the plane of a planar curve or the tangent plane of a seamless face. If no compatible selection exists, it maintains alignment on planar faces under the cursor in perspective. It does not automatically adapt edges selected as subobjects, faces with seams, or views parallel to the near-edge plane. In **and**, incremental offset moves the selection along the positive X-axis of the active plane, one model unit per activation, regardless of the keyboard step. Operations are still subject to the limits of the Traca kernel.

The modeling shortcuts are **⌘0** to show or hide the left bar, **⌘B** to define a block, **⌘J** to join, **⌘G / ⇧⌘G** to group or ungroup, **⌘F10 / ⌘F11** to show or hide control points and **⇧⌘E** to frame the model. On Windows and Linux, Control is used. The combinations can also be found in **Help → Shortcuts**.
