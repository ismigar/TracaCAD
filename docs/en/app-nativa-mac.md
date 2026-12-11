# Traca CAD, native candidate for macOS

**Private test for Apple Silicon with macOS 14 or later.** This is not a distribution DMG, nor is it notarized. It has a separate identity, preferences, pattern library, and recovery directory from the installed Traca CAD. It does not change any existing applications or the default file manager.

## What does the native app provide?

- Native windows, native menus in Catalan, floating windows, file dialogs and integration with the Traca editing environment.
- The same 3D and graph editor from the web test, running locally with WebKit.
- OpenNURBS helpers for planes, SubD, linked blocks, geometry operations, drawing tools, section styles, and work sessions; plus font outlines with CoreText. Specialized streams must be validated individually before parity can be promised.
- Render Cycles with **Blender provided by user** to `/Applications/Blender.app` or `~/Applications/Blender.app`. Blender is not distributed nor is scripting of scenes enabled.

The release excludes the original menu, example files, toolbars, patterns and plug-ins bundled with Rhino, Grasshopper or Gold. Users can add PAT patterns to `~/Library/Application Support/Traça CAD Candidate/Patrons`. Compatibility tables with unresolved provenance are excluded from the public edition. Interoperability testing with the **Rhino application** is separate from automated SDK testing.

## Construction and verification

With Node 22, project dependencies and Xcode Command Line Tools:

```sh
npm ci
node scripts/build-native-mac.mjs "$PWD/Traça-CAD-Prova.app"
```

The path must be new. The builder does not write to `/Applications` or over an existing application. Traca helpers are compiled with the original [OpenNURBS 8](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866) and [OpenNURBS 9](https://github.com/mcneel/opennurbs/tree/39742772f4576e2c78063b2c725b10e8fd925500) headers, and the published binaries of [Rhino3dm 8.6.0](https://www.nuget.org/packages/Rhino3dm/8.6.0) and [Rhino3dm 9.2.0-beta.1](https://www.nuget.org/packages/Rhino3dm/9.2.0-beta.1). SHA-256 sums are checked; header files copied from Rhino are not included. The build generates an ad hoc local signature, not intended to replace a distribution signature.

The constructor supports the official source files already downloaded via `TRACA_OPENNURBS_8_ARCHIVE` and `TRACA_OPENNURBS_9_ARCHIVE`, or the libraries published via `TRACA_RHINO3DM_8_NATIVE` and `TRACA_RHINO3DM_9_NATIVE`. In all cases the same sum is validated.

The following test opens a synthetic 3DM via the native file stream, queries the planar core and font outline, and writes a .3dm v8 copy. It does not bring any windows to the front, nor does it open any actual documents:

```sh
node scripts/make-rhino8-loft-proof.mjs "$PWD/prova-rhino8-nova"
"$PWD/Traça-CAD-Prova.app/Contents/MacOS/TracaCAD" --verify-native \
  "$PWD/prova-rhino8-nova/Traça - Loft editat.3dm" "$PWD/prova-rhino8-nova/Sortida nativa.3dm"
codesign --verify --deep --strict "$PWD/Traça-CAD-Prova.app"
```
