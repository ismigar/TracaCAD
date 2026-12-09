#!/usr/bin/env bash
# Proof-only build, no installation and no network at runtime.
set -euo pipefail
[[ $# == 1 ]] || { echo "Ús: $0 /carpeta-nova" >&2; exit 2; }
[[ "$(uname -s -m)" == 'Linux x86_64' ]] || { echo 'Cal Linux x86_64.' >&2; exit 2; }
for cmd in gcc g++ curl tar unzip sha256sum python3; do command -v "$cmd" >/dev/null; done
script=$(cd -- "$(dirname -- "$0")" && pwd)
repo=$(cd -- "$script/../.." && pwd)
mkdir -- "$1"
out=$(cd -- "$1" && pwd)
mkdir -p "$out"/{headers,lib,objects,elf}
revision=fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
version=8.6.0
fetch() {
  local url="$1" digest="$2" cached="$3" dest="$4"
  if [[ -n "$cached" ]]; then
    cp -- "$cached" "$dest"
  else
    curl --fail --silent --show-error --location --proto '=https' --max-time 120 --output "$dest" "$url"
  fi
  printf '%s  %s\n' "$digest" "$dest" | sha256sum -c
}
fetch "https://codeload.github.com/mcneel/opennurbs/tar.gz/$revision" \
  97a6ca77b2defd9b6b68f66552c7fa7ea133b524132c898d06f82fd69b1c7c8f \
  "${TRACA_OPENNURBS_8_ARCHIVE:-}" "$out/source.tar.gz"
fetch "https://api.nuget.org/v3-flatcontainer/rhino3dm/$version/rhino3dm.$version.nupkg" \
  7e9b66e5eed8e89063d87d151076bb929e41fd0b11753d4eb8e09d734d120574 \
  "${TRACA_RHINO3DM_8_NUPKG:-}" "$out/runtime.nupkg"
cd -- "$out"
folder=opennurbs-$revision
mapfile -t headers < <(tar -tzf source.tar.gz | grep -E "^$folder/(opennurbs[^/]*\.h|LICENSE)$")
[[ ${#headers[@]} -gt 100 ]]
tar -xzf source.tar.gz -C headers --strip-components=1 "${headers[@]}"
cp headers/LICENSE OpenNURBS-LICENSE.txt
unzip -p runtime.nupkg runtimes/linux-x64/native/librhino3dm_native.so >lib/librhino3dm_native.so
printf '%s\n' 'a3883a9558ac7a2b22bba73634df7d05b40dc7dfabcfe08dd9952205f3022661  lib/librhino3dm_native.so' | sha256sum -c

# Mach-O adds one leading underscore to Itanium ABI symbols; ELF does not.
# The affected explicit C declarations are adapted in copies, not in mac/.
for name in geometry_kernel.c subd_next.h hatch_patterns.h workflow_model20.h; do
  sed 's/__asm__("__ZN/__asm__("_ZN/g' "$repo/mac/$name" >"elf/$name"
  ! cmp -s "$repo/mac/$name" "elf/$name" || { echo "No s'ha adaptat $name" >&2; exit 3; }
done
cpp_flags=(-std=c++17 -O1 -Wall -Wextra -Werror -Wno-error=unused-function -Wno-error=unknown-pragmas -I "$script/include" -isystem headers)
names=(texture_channels layout_views layout_write layout_import purge_components section_styles
       brep_edge_repair surface_seam divide_creases divide_crease_trims divide_crease_curves divide_crease_shared)
for name in "${names[@]}"; do
  g++ "${cpp_flags[@]}" -c "$repo/mac/$name.cpp" -o "objects/$name.o"
done
gcc -std=gnu11 -O1 -Wall -Wextra -Werror -c elf/geometry_kernel.c -o objects/geometry_kernel.o
g++ objects/*.o -Llib -lrhino3dm_native -lcrypto -Wl,-rpath,'$ORIGIN/lib' -o TracaGeometry
g++ "${cpp_flags[@]}" "$script/fixture.cpp" -Llib -lrhino3dm_native -Wl,-rpath,'$ORIGIN/lib' -o fixture
python3 "$script/verify.py" "$out" | tee geometry-proof.json
sha256sum TracaGeometry lib/librhino3dm_native.so geometry-proof.json | tee SHA256SUMS
