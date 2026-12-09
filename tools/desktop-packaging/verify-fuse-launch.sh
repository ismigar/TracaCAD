#!/usr/bin/env bash
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" = github-hosted && "$GITHUB_ACTIONS" = true && "$(uname -m)" = x86_64 ]]
[[ -c /dev/fuse ]]
p=$(mktemp -d "$RUNNER_TEMP/traca-fuse.XXXXXX")
pkg="$p/Traca-CAD.AppImage"
if [[ -n "${TRACA_TEST_LOCAL:-}" ]]; then
  cp "$TRACA_TEST_LOCAL" "$pkg"
  printf '%s  %s\n' '524407d03322f04cff71971e75230f3f451e4361508a2a9eba1dd9640e88c109' "$pkg" | sha256sum -c
else
  curl --retry 2 -fsSL --proto '=https' https://github.com/ismigar/TracaCAD/releases/download/v2.160.3-preview.3/Traca-CAD-Desktop-2.160.3-linux-x86_64.AppImage -o "$pkg"
  printf '%s  %s\n' '0a08e76d5110f3ebc788418be996c22343c697688da8fa352caebe952f57a8ba' "$pkg" | sha256sum -c
fi
chmod 700 "$pkg"
node scripts/make-rhino8-loft-proof.mjs "$p/fixtures"
export TRACA_P="$p" TRACA_PKG="$pkg"
unset APPIMAGE_EXTRACT_AND_RUN || true
if [[ "${TRACA_VERIFY_NORMAL:-}" = 1 ]]; then
  exec xvfb-run -a node tools/desktop-packaging/verify-fuse-normal.mjs
fi
# A standard launcher executes the AppImage itself, not extracted AppRun.
cat >"$p/launch" <<'LAUNCH'
#!/usr/bin/env bash
set +e
"$TRACA_PKG" --verify "$TRACA_P/fixtures/Traça - Loft editat.3dm" "$TRACA_P/result.3dm" >"$TRACA_P/app.log" 2>&1
rc=$?
printf '%s\n' "$rc" >"$TRACA_P/exit.tmp"
mv "$TRACA_P/exit.tmp" "$TRACA_P/exit"
LAUNCH
chmod 700 "$p/launch"
cat >"$p/TracaCAD.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Traça CAD AppImage verification
Exec=$p/launch
Terminal=false
DESKTOP
xvfb-run -a bash -c '
 set -eu
 gio launch "$TRACA_P/TracaCAD.desktop"
 for i in {1..95}; do
   if findmnt --raw --noheadings -t fuse,fuse.Traca-CAD.AppImage,fuse.Traca-CAD,fuse.AppImage | grep -F ".mount_" ; then printf 1 > "$TRACA_P/mounted"; fi
   test ! -f "$TRACA_P/exit" || break
   sleep 1
 done
 test ! -f "$TRACA_P/app.log" || cat "$TRACA_P/app.log"
 test "$(cat "$TRACA_P/exit")" = 0
 test -s "$TRACA_P/mounted"
'
TRACA_FUSE_SOURCE="$p/fixtures/Traça - Loft editat.3dm" TRACA_FUSE_RESULT="$p/result.3dm" node --input-type=module - <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import rhino3dm from 'rhino3dm'
import {nativeNurbsRecords} from './src/cad-nurbs-history3dm.js'
const input=readFileSync(process.env.TRACA_FUSE_SOURCE), output=readFileSync(process.env.TRACA_FUSE_RESULT)
const r=await rhino3dm()
const a=r.File3dm.fromByteArray(input),b=r.File3dm.fromByteArray(output)
const types=f=>Array.from({length:f.objects().count},(_,i)=>f.objects().get(i).geometry().objectType.value)
const detail=r.ObjectType.Detail.value
assert.equal(types(a).filter(x=>x!==detail).length,4)
assert.equal(types(b).filter(x=>x!==detail).length,5)
assert.equal(types(b).filter(x=>x===detail).length,1)
assert.equal(b.archiveVersion,80)
assert.equal(nativeNurbsRecords(input).length,1)
assert.deepEqual(nativeNurbsRecords(output),nativeNurbsRecords(input))
console.log('PASS llançador local → muntatge FUSE → edició i desat 3DM → historial Loft intacte')
JS
