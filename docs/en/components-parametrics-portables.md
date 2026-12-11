# Portable Parametric Components V2

A portable component is a small graph written in JSON. Traca calculates it with its own operations. The package does not include JavaScript, Python, C#, Rhino plug-ins, commands, linked files, or network access. It also does not depend on another package and does not alter the model's operation tree.

## Try it

1. Open Traca CAD and run `Connectors`. Import [Trepant-v2.tracaext.json](../../Exemples/Trepant-v2.tracaext.json).
2. Open the example graph [Trepant-Test.tgraph](../../Exemples/Prova-trepant.tgraph). You will see a point at (12, 20, 0) and a circle of diameter 6, in the units of the document.
3. Edit the diameter number from 6 to 8 to see the radius change from 3 to 4. The graph only previews the geometry. To add it to the model, choose **Convert to objects**.
4. To reuse the component in another graph, search for **Drill Circle** in the palette. To share a graph that uses it, also send the plugin file to install on the other machine.

## Create one

Based on the example, assign the package its own identifier, such as `nom.taller`, and give each component a stable identifier. An identifier follows the pattern `^[a-z][a-z0-9._-]{0,47}$`. The package and component identifiers form the key that is stored in the graph, e.g. `taller.portable:cercle-trepant`. Do not change a key or the order of the ports while the component must continue to open with previous graphs. If you distribute an incompatible change, use a new key.

The manifest has `format: "traca-extension"`, `version: 2` and `profile: "portable-graph"`. The [JSON Schema](../esquema-connector-v2.schema.json) helps you write one in an editor. The Traca validator also checks node relationships and wire types, which the schema cannot check on its own.

- The graph must have exactly one `input` or `output` node for each declared port, with `params.index` starting at 0. All nodes must feed some output.
- The component inputs are numeric. The `number` nodes take a constant `params.value`, with no input wire. The remaining operations do not have arbitrary parameters. Each internal input receives a single wire of the correct type and there can be no cycles.
- A connection is `{"from":"origen","out":0,"to":"desti","input":0}`. `x` and `y` only place the box on the canvas. Connection indices start at 0.
- Save the package as `.tracaext` or `.tracaext.json` and import it. To test changes with the same identifier, first remove the test version from the manager; the app does not automatically overwrite it.

| Node type | Internal inputs | Internal outputs |
| --- | --- | --- |
| `input` | None | Number |
| `number` | None | Number |
| `addition`, `subtraction`, `multiply`, `division`, `minimum`, `maximum` | Two numbers, in order | Number |
| `abs`, `negative`, `sqrt` | Number | Number |
| `pointXYZ` | X, Y, Z numeric | Point |
| `line` | Start point, end point | Line |
| `circle` | Center point, positive radius | Circle in the XY plane of the center |
| `output` | Number, point, line or circle | Component output port |

A package supports up to 16 components, 8 inputs and 8 outputs per component, 64 nodes and 128 wires per component, and 512 nodes and 1.024 wires in total. Input values and constants must be finite numbers with absolute value at most 10¹². A call supports at most 256 branches and 1.024 input values in total and shares the computational budget of the graph that calls it.

## Compatibility and limits

The Trepant document and the connector are different: `.tgraph` saves the reference to the connector, it does not install the code. If it is not there or is disabled, the graph and wires are maintained, but that box indicates that it cannot be calculated. Outputs with geometry cannot be passed directly to a V2 portable component input, which only supports numbers; they can be passed to other compatible Traca boxes.

V2 introduces a new format and does not change V1 manifests or the reading of GH/GHX/GHZ. You cannot load a Grasshopper plug-in by passing it to JSON, nor execute scripts, loops, Rhino commands, or blocks without an equivalent. To make an operation portable, you must describe it as its own graph with the available primitives. To test a contribution, add a synthetic graph and check the numerical or geometric outputs with `node --test tests/portable-graph-extension.test.mjs`.
