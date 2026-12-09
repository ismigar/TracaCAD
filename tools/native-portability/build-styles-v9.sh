#!/usr/bin/env bash
# The v9 helper is isolated from v8 to avoid loading two incompatible ABIs.
set -euo pipefail
[[ $# == 1 ]] || { echo "Ús: $0 /carpeta-nova" >&2; exit 2; }
platform="$(uname -s -m)"
script="$(cd -- "$(dirname -- "$0")" && pwd)"
repo="$(cd -- "$script/../.." && pwd)"
mkdir -- "$1"
out="$(cd -- "$1" && pwd)"
mkdir -p "$out"/{headers,lib}
revision=39742772f4576e2c78063b2c725b10e8fd925500
version=9.2.0-beta.1
case "$platform" in
  'Darwin arm64')
    native=osx-arm64; library=librhino3dm_native.dylib
    nativeHash=e965db6bd5ee5d586574b19a15ddf826df8b5bddc7ddc39b72ea2914b7a6d9dc
    compiler=(xcrun clang++ -arch arm64 -mmacosx-version-min=14.0)
    flags=('-Wl,-rpath,@executable_path/lib'); includes=(-I "$script")
    hash=(shasum -a 256);;
  'Linux x86_64')
    native=linux-x64; library=librhino3dm_native.so
    nativeHash=915d34be5d07e66459a6e527e1f51047394f8889b15607ef4b7d9cd8e300ae17
    compiler=(g++); flags=(-lcrypto '-Wl,-rpath,$ORIGIN/lib'); includes=(-I "$script/include")
    hash=(sha256sum);;
  *) echo 'Cal Apple Silicon o Linux x64.' >&2; exit 2;;
esac
fetch() {
  local url="$1" digest="$2" cached="$3" dest="$4"
  if [[ -n "$cached" ]]; then cp -- "$cached" "$dest"
  else curl --fail --silent --show-error --location --proto '=https' --max-time 180 --output "$dest" "$url"; fi
  printf '%s  %s\n' "$digest" "$dest" | "${hash[@]}" -c
}
fetch "https://codeload.github.com/mcneel/opennurbs/tar.gz/$revision" \
  913de5edb6864a6267f9700d1e815acf960b62670bdb46afa84eceac225a6800 \
  "${TRACA_OPENNURBS_9_ARCHIVE:-}" "$out/source.tar.gz"
fetch "https://api.nuget.org/v3-flatcontainer/rhino3dm/$version/rhino3dm.$version.nupkg" \
  2434a505c9cbb1a4085ad22fa8329cb1cfad1a07e90ce6553f0e02aff6cf9b71 \
  "${TRACA_RHINO3DM_9_NUPKG:-}" "$out/runtime.nupkg"
cd -- "$out"
folder=opennurbs-$revision
tar -tzf source.tar.gz | grep -E "^$folder/(opennurbs[^/]*\.h|LICENSE)$" >headers.txt
[[ $(wc -l <headers.txt) -gt 100 ]]
tar -xzf source.tar.gz -C headers --strip-components=1 -T headers.txt
cp headers/LICENSE OpenNURBS-LICENSE.txt
tar -xOf source.tar.gz "$folder/zlib/zlib.h" >OpenNURBS-zlib-notice.txt
if [[ "$native" == linux-x64 ]]; then
  tar -xOf source.tar.gz "$folder/android_uuid/COPYING" >OpenNURBS-android_uuid-BSD.txt
fi
unzip -p runtime.nupkg "runtimes/$native/native/$library" >"lib/$library"
printf '%s  %s\n' "$nativeHash" "lib/$library" | "${hash[@]}" -c
chmod 755 "lib/$library"
opts=(-std=c++17 -O2 -Wall -Wextra -isystem headers)
"${compiler[@]}" "${opts[@]}" "${includes[@]}" -DTRACA_LAYOUT_BYTES_ONLY -DTRACA_V9_STYLES "$script/layout_main.cpp" \
  "$repo/mac/layout_views.cpp" "$repo/mac/layout_write.cpp" "$repo/mac/layout_import.cpp" \
  "$repo/mac/section_styles.cpp" -Llib -lrhino3dm_native "${flags[@]}" -o TracaGeometry9
"${compiler[@]}" "${opts[@]}" "$script/fixture-styles-v9.cpp" -Llib -lrhino3dm_native "${flags[@]}" -o fixtureStyles9
python3 "$script/verify-styles-v9.py" "$out"
