// Generates a synthetic XY clipping surface using the openNURBS SDK.
// Example (macOS, native rhino3dm matching web version):
// clang++ -std=c++17 -I"$ON_HEADERS" scripts/generate-clipping-seed.cpp \
//   "$R3D_LIB/librhino3dm_native.dylib" -Wl,-rpath,"$R3D_LIB" -o /tmp/traca-clip
// /tmp/traca-clip > src/cad-clipping-seed.json
#include "opennurbs.h"
#include <cstdint>
#include <cstdio>

int main() {
  ON::Begin();
  ON_ClippingPlaneSurface plane(ON_Plane::World_xy);
  const ON_Interval bounds(0.0, 1.0);
  if (!plane.SetExtents(0, bounds, true) || !plane.SetExtents(1, bounds, true) || !plane.IsValid())
    return 1;
  ON_Write3dmBufferArchive writer(1024, 0, 80, ON::Version());
  if (!writer.WriteObject(&plane)) return 2;
  const auto* data = static_cast<const unsigned char*>(writer.Buffer());
  const auto size = writer.SizeOfArchive();
  if (!data || !size) return 3;
  const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::printf("{\"version\":10000,\"archive3dm\":80,\"opennurbs\":%d,\"data\":\"",
              static_cast<std::int32_t>(writer.ArchiveOpenNURBSVersion()));
  for (size_t i = 0; i < size; i += 3) {
    const unsigned a = data[i], b = i+1 < size ? data[i+1] : 0, c = i+2 < size ? data[i+2] : 0;
    std::putchar(alphabet[a>>2]); std::putchar(alphabet[((a&3)<<4)|(b>>4)]);
    std::putchar(i+1 < size ? alphabet[((b&15)<<2)|(c>>6)] : '=');
    std::putchar(i+2 < size ? alphabet[c&63] : '=');
  }
  std::puts("\"}");
}
