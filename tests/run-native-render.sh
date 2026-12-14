#!/bin/bash
set -euo pipefail

if [[ $# != 3 ]]; then
  echo 'Ús: tests/run-native-render.sh CANDIDATA.app BLENDER.app CARPETA-NOVA-DE-RESULTATS' >&2
  exit 2
fi
root="$(cd "$(dirname "$0")/.." && pwd -P)"
candidate="$(cd "$1" && pwd -P)"
blender="$(cd "$2" && pwd -P)"
test -x "$candidate/Contents/MacOS/TracaCAD"
test -x "$blender/Contents/MacOS/Blender"
mkdir -m 700 "$3"
output="$(cd "$3" && pwd -P)"
stage="$(mktemp -d "/tmp/traca-native-render.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
bundle="$stage/TracaNativeRenderEvidence.app"
cp -cR "$candidate" "$bundle"
mkdir -m 700 "$stage/home" "$stage/temp" "$stage/home/Applications"
ln -s "$blender" "$stage/home/Applications/Blender.app"
cp "$root/mac/menu-mac.json" "$bundle/Contents/Resources/menu-mac.json"
# Use the local checkout's WebKit entry point, not stale JS from the candidate snapshot.
node "$root/scripts/build-web.mjs"
cp "$root/dist/app.js" "$bundle/Contents/Resources/app.js"
xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 \
  "$root"/mac/{App,Usage,DocumentShare20,HatchLibrary,LinkedModelBridge20,LinkedModelFiles20,Render,ViewportWindow,WebPanel,WorkflowFileBridge20,WorkflowFiles20}.swift \
  "$root/tests/native-render-harness.swift" -framework AppKit -framework WebKit \
  -o "$bundle/Contents/MacOS/TracaCAD"
codesign --force --sign - --identifier local.tracacad.distribution.candidate "$bundle"
codesign --verify --deep --strict "$bundle"

# The global Applications folder retains normal discovery precedence. If it already
# has Blender.app, pass that same install instead of a different version.
HOME="$stage/home" CFFIXED_USER_HOME="$stage/home" TMPDIR="$stage/temp" \
  "$bundle/Contents/MacOS/TracaCAD" "$output/Native-Cycles.png" "$stage/home" Perspective \
  2>&1 | tee "$output/native-render.log"
HOME="$stage/home" CFFIXED_USER_HOME="$stage/home" TMPDIR="$stage/temp" \
  "$bundle/Contents/MacOS/TracaCAD" "$output/Native-Cycles-Top.png" "$stage/home" Top \
  2>&1 | tee "$output/native-render-top.log"
"$blender/Contents/MacOS/Blender" --version | sed -n '1,5p' >"$output/blender-version.txt"
(cd "$output" && file Native-Cycles.png Native-Cycles-Top.png && shasum -a 256 Native-Cycles.png Native-Cycles-Top.png | tee SHA256SUMS)
