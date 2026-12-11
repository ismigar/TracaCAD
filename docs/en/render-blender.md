# Render with Blender installed separately

Traca does not include Blender. Install [Blender 4.5 LTS or later](https://www.blender.org/download/) and no need to add any plugins.

1. Open the model and prepare the view and materials in Traca CAD.
2. In **Render**, choose **Save scene for Blender…**. A file `.traca-render.json` is downloaded with visible geometry, camera, materials, and lighting. Only share if you really want to share the model.
3. From the Traca folder, create the PNG with:

   ```sh
   node scripts/render-blender.mjs ~/Downloads/disseny.traca-render.json ~/Downloads/disseny.png
   ```

In the macOS app, `Vista → Renderitza amb Cycles…` renders with external Blender and allows saving the PNG. The native test checks perspective and orthographic top view, without copying Blender into the app.

The launcher looks for Blender in the standard locations and in the PATH. If it is somewhere else, it appends `--blender "/ruta/a/l’executable/de/Blender"`. No server is opened or data is sent to any service. Rendered images are regular files; the launcher never overwrites an existing PNG. For a series of views or frames, it specifies an existing output folder instead of a PNG name.

**Textures.** Images embedded in the 3DM travel with the scene. If the model references external images, put them in the same folder, with the original names and no duplicates, and add `--textures "/ruta/a/la/carpeta"`. If an image is missing, rendering stops with its name. Mesh texture channels that depend on the native kernel and textures in linked models are not transferred this way: the download warns you instead of making them disappear. In the second case, you can embed the model instead of linking it. This way generates external PNGs, not a live Cycles preview in the browser.

Only run scenes that you have exported or from a trusted source. The Traca rendering script is distributed with the project; Blender and its licenses are obtained separately from the official website.
