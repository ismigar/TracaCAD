#!/usr/bin/env bash
# Build the v8 byte-only helper from the same locked public inputs as the AppKit build.
set -euo pipefail
[[ $# == 1 ]] || { echo "Ús: $0 /carpeta-nova" >&2; exit 2; }
[[ "$(uname -s -m)" == 'Darwin arm64' ]] || { echo 'Cal macOS Apple Silicon.' >&2; exit 2; }
script=$(cd -- "$(dirname -- "$0")" && pwd)
repo=$(cd -- "$script/../.." && pwd)
mkdir -- "$1"
out=$(cd -- "$1" && pwd)
mkdir -p "$out"/{headers,lib}
revision=fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
version=8.6.0
fetch() {
  local url="$1" digest="$2" cached="$3" dest="$4"
  if [[ -n "$cached" ]]; then cp -- "$cached" "$dest"
  else curl --fail --silent --show-error --location --proto '=https' --max-time 180 --output "$dest" "$url"; fi
  printf '%s  %s\n' "$digest" "$dest" | shasum -a 256 -c
}
fetch "https://codeload.github.com/mcneel/opennurbs/tar.gz/$revision" \
  97a6ca77b2defd9b6b68f66552c7fa7ea133b524132c898d06f82fd69b1c7c8f \
  "${TRACA_OPENNURBS_8_ARCHIVE:-}" "$out/source.tar.gz"
fetch "https://api.nuget.org/v3-flatcontainer/rhino3dm/$version/rhino3dm.$version.nupkg" \
  7e9b66e5eed8e89063d87d151076bb929e41fd0b11753d4eb8e09d734d120574 \
  "${TRACA_RHINO3DM_8_NUPKG:-}" "$out/runtime.nupkg"
cd -- "$out"
folder=opennurbs-$revision
tar -tzf source.tar.gz | grep -E "^$folder/(opennurbs[^/]*\.h|LICENSE)$" >headers.txt
[[ $(wc -l <headers.txt) -gt 100 ]]
tar -xzf source.tar.gz -C headers --strip-components=1 -T headers.txt
cp headers/LICENSE OpenNURBS-LICENSE.txt
unzip -p runtime.nupkg runtimes/osx-arm64/native/librhino3dm_native.dylib >lib/librhino3dm_native.dylib
printf '%s\n' 'f263890aff2bdbf92360ce980dc783d0322fa02af1836a72250698aa9b166101  lib/librhino3dm_native.dylib' | shasum -a 256 -c
chmod 755 lib/librhino3dm_native.dylib
compile=(-std=c++17 -arch arm64 -mmacosx-version-min=14.0 -O2 -Wall -Wextra -isystem headers)
link=(-Llib -lrhino3dm_native '-Wl,-rpath,@executable_path/lib')
xcrun clang++ "${compile[@]}" -DTRACA_LAYOUT_BYTES_ONLY "$script/layout_main.cpp" \
  "$repo/mac/layout_views.cpp" "$repo/mac/layout_write.cpp" "$repo/mac/layout_import.cpp" \
  "$repo/mac/section_styles.cpp" "${link[@]}" -o TracaGeometry
xcrun clang++ "${compile[@]}" "$script/fixture.cpp" "${link[@]}" -o fixture
python3 "$script/verify.py" "$out" | tee geometry-proof.json
shasum -a 256 TracaGeometry lib/librhino3dm_native.dylib geometry-proof.json | tee SHA256SUMS
