# Graph player

The player allows you to calculate a local definition without replacing the open graph or having to work on the editor canvas.

1. Run **GrasshopperPlayer** in the command bar or search **Graph Player** in **Modeling Tools**.
2. Choose a file `.tgraph`, `.gh`, `.ghx` or `.ghz`. The recognized free controls are displayed, with their name and original values. For example, if the graph has a numeric control called *Radius*, it can be modified without touching the file.
3. Press **Calculate**. Each output port that does not feed another component displays the count and a short sample of the results. If you change an input, you will need to recalculate before adding geometry.
4. If the calculation generates geometry, **Add geometry to model** creates the objects on the active layer as a single action that can be undone. The player does not modify the document until you press this button. It does not modify or save the graph.

To do the first test quickly, open [Reproducer-circle.tgraph](../../Exemples/Reproductor-cercle.tgraph), change the radius from 8 to 13 and calculate.

## What does it support?

This is a custom workflow implementation, inspired by McNeel's [public GrasshopperPlayer description](https://docs.mcneel.com/rhino/9/help/en-us/commands/grasshopper.htm), not a copy of the Rhino player. Compatibility depends on the blocks present, not just the file extension:

- Numeric and Boolean controls, text, arithmetic operations, strings, and list blocks recognized.
- Construction of points, lines, circles, polylines, spheres and compatible meshes.
- Some queries on facets, indexes and topology.
- Files up to 4 MiB, 200 blocks and 800 wires, with local calculation budget. Up to 256 objects can be added per calculation.

Does not use Rhino or install plugins. Does not execute scripts, saved commands, clusters, or embedded expressions. Does not open linked files or request data over the network. Nor does it interpret Grasshopper's own interactive commands such as *Get Geometry*. If it detects a block or configuration that it cannot reproduce with guarantees or the calculation gives an error, it does not add partial results: it opens the document in the Traca graph reader to check its compatibility without losing the original file.

Tests with original synthetic documents: reading and calculating TGraph, GH, GHX and GHZ; in the packaged web editor, an edited radius becomes a circle only when it is accepted to add it and the already open graph remains intact. The test does not imply compatibility with all real Grasshopper documents.
