# Traca CAD Distribution

The validated source code is public at [ismigar/TracaCAD](https://github.com/ismigar/TracaCAD), with a new history. Previous versions, personal models, and old installers are not part of this repository. The Apple Silicon DMG is released as [preview](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), not as a stable release.

To contribute, clone the public branch `main` into a new folder. Do not upload branches, tags, or history from the old repository, even if the old copy points to the same URL.

## Provenance and compatibility

| Function | How to store | Test or condition pending |
| --- | --- | --- |
| 3DM geometry and native history | openNURBS/rhino3dm; distinguish between recalculated, preserved history and geometry alone | Loft verified in both directions with Rhino 8 and 9; do not generalize to all commands |
| SubD cutout and boxes | Synthetic data generated with the open SDK; generators in `scripts/` | Creation, transformation and reopening tests |
| Standard lines and PAT amounts | openNURBS system patterns, with warning; particular `.pat` are amounts | PAT round trip test |
| Scale figures | Original Traca parametric silhouettes, without the GH2 figures | They are not copies of the originals. Common labels are approximations of pose |
| Grasshopper, Gold, Elefront and Human | Local imports of user files; no executables or author resources are packaged | Blocks without implementation identified; proprietary add-ons are not running within Traca |
| Jewelry | Distribution, staples and bezel with own bezel | Editable example; meshes, no automatic equivalence with all Gold graphs |
| High quality render | User installs Blender; Traca exports scene locally | PNG verified with Blender 4.5 in web stream; proof of same stream in native app missing |
| Cutting, solids and surfaces | OpenCascade and Manifold, maintaining warnings and replacement instructions | Linker code, WASM and types reproduced byte by byte with fixed recipe; not all C++ objects have been recompiled from scratch |
| Native Compatibility Catalogs | Identifiers, ports and tables keep graphs open | Pending provenance catalogs were excluded; available associations are based on documented interfaces |
| Datasets and Sources | Separate notices in the directory `licenses/` | OEIS regenerated from official sources; third-party licenses are noted in the notices |

See the [Rhino matrix](compatibilitat-operacions.md) and the [Grasshopper and Gold importer detail](compatibilitat-gh2-publica.md).

## Control before distributing

1. Make a new copy without previous history; review large files, metadata, examples, settings, and secrets. Do not include original Rhino, Grasshopper, and Gold files or personal models.
2. Make `npm ci`, `npm test` and `npm run build` without reusing local dependencies; test demo with user-only files. For OpenCascade kernel, also run `npm run verify:occ`. The identity of the test binary and the verification limits are in [OpenCascade notice](../../licenses/OpenCascade.txt). The source and pinned recipe are in [Rebuild OpenCascade](reconstruir-opencascade.md).
3. Test Rhino 8 and Traca with a single `.3dm` in both directions. Inspect that the history links that Traca claims to preserve are not lost.
4. Test the amounts in a new profile and reopen the browser. If a block cannot be executed, the original and the cables should still be recoverable.
5. Separate source, demo, and installer approval. Native installer cannot be verified with a web test. You must review included files, libraries, and notices, and test it on each released platform. See [Apple Silicon Native Candidate](app-nativa-mac.md) for local testing.
6. Include GPL-3.0-only for proprietary code and specific third-party notices.

## Automated provenance check

`npm run audit:release` remaps the actual app package and returns an error if the pending tables listed in [Catalogs source](procedencia-catalegs.md) still exist. With `-- --report-only` the same report can be generated without turning the pending review into a process error. The check is informative for private copying and mandatory before distribution; it does not by itself verify all rights or approve a publication.

## Testing the DMG in a clean environment

The [test on two new GitHub VMs](https://github.com/ismigar/TracaCAD/actions/runs/48340310955) downloaded the public DMG without logging in, checked the fingerprint, and copied the app out of the mounted image. On macOS 15.8.2 and 26.7.2 Apple Silicon, without Rhino or Blender, the app opened and resaved the test Loft, preserving the four objects and the history log.

Gatekeeper check rejected the unnotarized pre-version in both cases. Automated opening does not validate first opening from Finder or compatibility of all commands.

## Prepare and verify a local package

From a clean copy of the public repository, to verify and compile the web version:

```sh
npm ci
npm test
npm run audit:release
npm run build
npm run verify:occ
```

To prepare a web test in a new folder: `npm run package:preview -- ./Prova-local`. The `PROCEDENCIA-CANDIDATA.json` manifest identifies source code files and footprints; it does not certify or endorse the publication of an installer. The GPLv3 license applies to the code itself; the full text and scope notice also travel with compiled distributions. Third-party datasets and libraries retain specific notices.
