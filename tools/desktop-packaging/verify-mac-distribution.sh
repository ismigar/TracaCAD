#!/usr/bin/env bash
# Read-only final gate on a clean Mac. No signing or trust changes.
set -euo pipefail
export LC_ALL=C
if [[ $# != 3 || ! "${2:-}" =~ ^[[:xdigit:]]{64}$ || ! "${3:-}" =~ ^[A-Z0-9]{10}$ || ! -f "${1:-}" ]]; then
  echo 'Ús: verify-mac-distribution.sh PAQUET.dmg SHA256 TEAM_ID' >&2
  exit 2
fi
dmg="$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"
expected="$(printf %s "$2" | tr '[:upper:]' '[:lower:]')"
actual="$(shasum -a 256 < "$dmg" | cut -d ' ' -f1)"
[[ "$expected" == "$actual" ]] || { echo 'SHA-256 del DMG incorrecte' >&2; exit 1; }
xcrun stapler validate -v "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=3 "$dmg"
mount="$(mktemp -d)"
mounted=0
cleanup() {
  if [[ "$mounted" == 1 ]]; then hdiutil detach "$mount" -quiet || true; fi
  rmdir "$mount" 2>/dev/null || true
}
trap cleanup EXIT
hdiutil attach -quiet -readonly -nobrowse -mountpoint "$mount" "$dmg"
mounted=1
shopt -s nullglob
apps=("$mount"/*.app)
[[ "${#apps[@]}" == 1 ]] || { echo 'S’esperava exactament una app al DMG' >&2; exit 1; }
app="${apps[0]}"
codesign --verify --deep --strict --verbose=2 "$app"
sig="$(codesign -dv --verbose=4 "$app" 2>&1)"
grep -Fx "TeamIdentifier=$3" <<< "$sig"
grep -E '^Authority=Developer ID Application:' <<< "$sig"
grep -E '^CodeDirectory .*flags=.*\(.*runtime.*\)' <<< "$sig"
xcrun stapler validate -v "$app"
spctl --assess --type execute --verbose=3 "$app"
echo 'PASS: DMG i app coincideixen amb el Team ID i passen la verificació de distribució.'
