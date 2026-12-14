# Traca CAD

[Support TracaCAD on GitHub Sponsors](https://github.com/sponsors/ismigar?metadata_source=readme&metadata_campaign=tracacad)

[Documentation](docs/en/README.md)

Traca CAD is a 3D modeler with `.3dm` file editing and a parametric graph editor. It is an independent project with no affiliation with McNeel.

This is the public source code repository. The project's own code is available under [GPL-3.0-only](LICENSE). Third-party libraries, fonts and data retain their respective [licenses and notices](NOTICE.md). The [DMG preview](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1) is publicly available. It is signed locally and has no Apple notarization.

## Getting started

You need Node.js 22, Python 3 and a browser with WebGL support. From the repository root:

```sh
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:8765. The server listens only on your computer, and projects stay on your machine.

## Cross-platform desktop edition (candidate)

The [shared candidate](docs/en/distribucio-multiplataforma.md) uses the same local editor on Windows, Linux and macOS. The existing native DMG is maintained separately during validation. See the [DXF and STEP manufacturing tests](docs/en/compatibilitat-fabricacio.md) and the [open format for parametric components](docs/en/components-parametrics-portables.md).

## Compatibility

For Rhino 8, save files in `.3dm` v8 format. We verified a Loft round trip with editable history between Traca and Rhino 8 and 9, without auxiliary files. Recalculation support varies by command. Some native operations are unavailable in the browser.

Traca does not run external Rhino or Grasshopper plug-ins. Local import preserves the original file and identifies blocks it cannot evaluate. Traca provides its own toolbars. The repository excludes commercial plug-ins and the original Rhino, Grasshopper and Grasshopper Gold example files.

## macOS app and rendering

The repository includes the [source and build instructions for the native Apple Silicon macOS app](docs/en/app-nativa-mac.md). The build produces a local copy. You can download the prebuilt DMG from [GitHub Releases](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1). It requires Apple Silicon and macOS 14 or later.

Cycles rendering is optional. Traca can export a scene and render it with [Blender installed locally](docs/en/render-blender.md).

See the [distribution and compatibility guide](docs/en/distribucio.md) and the [checks for the first public source release](docs/en/estat-candidata.md).
