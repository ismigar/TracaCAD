# Cross-platform desktop candidate

The Electron candidate reuses the same local editor as Web Traca and the Mac AppKit app. **Does not replace or update the existing macOS app.** The packages do not require Node, Python, or Rhino on the user's computer. This does not imply parity with the AppKit helpers or Rhino features. The Linux and Windows candidates add [native 3DM v8 planes](nucli-portable.md). To package locally on Linux, first prepare the helper as in step `Compila i prova el nucli de plànols Linux` of the workflow and place it in `dist-native-linux/traca-native`. Requires the system `libcrypto.so.3`.

| Initial platform | Trial Package | Automated test |
| --- | --- | --- |
| macOS Apple Silicon | DMG | Mount read-only and test the packaged executable. Does not certify a first Finder opening or notarization. |
| Windows x64 | NSIS Installer | Silent installation and testing of the executable with A4 plan and detail in a temporary GitHub environment; does not certify the graphical wizard or SmartScreen. |
| Linux x64 | AppImage | Extract the image and test AppRun in Xvfb on Ubuntu 22.04. It does not certify FUSE, Ubuntu 24.04 or all distributions. |

Each result must open, edit, and save a synthetic Loft in a single .3dm v8; the resulting file must preserve the native registry. A reader test or boot-only package does not validate the entire flow. Real Rhino 8 and other manufacturing flows are validated separately.

## Build and test in an isolated environment

With Node 22 and the platform build tools, from root:

```sh
npm ci
npm --prefix desktop ci --ignore-scripts
npm --prefix tools/desktop-packaging ci --ignore-scripts
npm run build
node tools/desktop-packaging/build.mjs ./dist-desktop
node tools/desktop-packaging/verify.mjs ./dist-desktop
```

The output path must be new and the code tracked by Git must be clean. The test program does not install the app or change the default file manager. On Linux without a screen, put `xvfb-run -a` in front of the last command.

GitHub Actions temporarily preserves each candidate that has passed `SHA256SUMS.txt` and `acceptance.json`. This flow does not create tags, releases, or automatic updates. The code and repository manifest identify the sources, and the [OpenCascade recipe](reconstruir-opencascade.md) explains how to verify and replace the core. Publisher notices and libraries accompany each package. To publish a release, you need to test it with new users and identify which features and platforms are guaranteed.
