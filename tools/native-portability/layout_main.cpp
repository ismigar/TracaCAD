#include "opennurbs.h"
#include <charconv>
#include <clocale>
#include <cstdio>
#include <cstring>
#include <memory>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
#include <system_error>
#include <vector>

extern "C" int read_layout_views(const ONX_Model*);
extern "C" int sign_layout_views(const ONX_Model*);
extern "C" int append_layout_views(void*, int);
extern "C" int export_layout_views(void*, int);
extern "C" int import_layout_views(void*, int, int);
extern "C" int change_layout_space(void*, int);
extern "C" int write_section_views(ONX_Model*, int);
extern "C" int write_section_clip_settings(ONX_Model*, int);
extern "C" int transfer_named_section_styles(void*, bool, int);
extern "C" int named_section_styles(void*, bool);

extern "C" void* ONX_Model_FromByteArray(int length, const unsigned char* bytes) {
    auto model = std::make_unique<ONX_Model>();
    ON_Read3dmBufferArchive input(length, bytes, false, 0, 0);
    if (!model->Read(input) || input.Archive3dmVersion() !=
#ifdef TRACA_V9_STYLES
        90
#else
        80
#endif
        || input.BadCRCCount() != 0)
        return nullptr;
    return model.release();
}
extern "C" void ONX_Model_Delete(void* model) { delete static_cast<ONX_Model*>(model); }

namespace {
constexpr int archive_limit = 128 * 1024 * 1024;
bool read_integer(const char* argument, int min, int max, int& value) {
    const auto end = argument + std::strlen(argument);
    const auto result = std::from_chars(argument, end, value);
    return result.ec == std::errc{} && result.ptr == end && value >= min && value <= max;
}
}

int main(int argc, char** argv) {
    if (argc != 6 || std::strcmp(argv[3], "0")) return 2;
#ifdef TRACA_V9_STYLES
#ifndef TCODE_SECTION_STYLE_TABLE
#error OpenNURBS v9 named section styles required
#endif
    const int version = std::strcmp(argv[2], "90")==0 ? 90 : std::strcmp(argv[2], "80")==0 ? 80 : 0;
#else
    const int version = std::strcmp(argv[2], "80")==0 ? 80 : 0;
#endif
    if (!version) return 2;
    const bool read = std::strcmp(argv[1], "layout-read") == 0;
    const bool sign = std::strcmp(argv[1], "layout-signatures") == 0;
    const bool write = std::strcmp(argv[1], "layout-write") == 0;
    const bool import_pages = std::strcmp(argv[1], "layout-import") == 0;
    const bool export_pages = std::strcmp(argv[1], "layout-export") == 0;
    const bool move = std::strcmp(argv[1], "layout-change-space") == 0;
    const bool sections = std::strcmp(argv[1], "section-views-write") == 0;
    [[maybe_unused]] const bool clips = std::strcmp(argv[1], "section-clip-write") == 0;
#ifdef TRACA_V9_STYLES
    const bool detach = version==90 && std::strcmp(argv[1], "section-styles-detach") == 0;
    const bool attach = version==90 && std::strcmp(argv[1], "section-styles-attach") == 0;
    const bool list_styles = version==90 && std::strcmp(argv[1], "section-styles-read") == 0;
    const bool edit_style = version==90 && std::strcmp(argv[1], "section-styles-edit") == 0;
    if (!(version==90 && read) && !sign && !detach && !attach && !list_styles && !edit_style) return 2;
    const int limit = attach ? 65536 : edit_style ? 1 : 0;
#else
    constexpr bool detach=false, attach=false, list_styles=false, edit_style=false;
    if (!read && !sign && !write && !import_pages && !export_pages && !move && !sections && !clips) return 2;
    const int limit = sections || clips ? 8192 : move ? 1024 : write || import_pages || export_pages ? 128 : 0;
#endif
    int count, size;
    if (!read_integer(argv[4], limit && !attach ? 1 : 0, limit, count) ||
        !read_integer(argv[5], 32, archive_limit, size)) return 2;
    #ifdef _WIN32
    if (_setmode(_fileno(stdin), _O_BINARY) < 0 || _setmode(_fileno(stdout), _O_BINARY) < 0)
        return 3;
    #endif
    std::setlocale(LC_NUMERIC, "C");
    ON::Begin();
    std::vector<unsigned char> bytes(static_cast<size_t>(size));
    if (std::fread(bytes.data(), 1, bytes.size(), stdin) != bytes.size()) return 4;
    ON_Read3dmBufferArchive input(bytes.size(), bytes.data(), false, 0, 0);
    ONX_Model model;
    if (!model.Read(input) || input.Archive3dmVersion() != version || input.BadCRCCount() != 0)
        return 4;
    if (list_styles) return named_section_styles(&model,false)==0?0:5;
    if (read || sign) {
        if (std::fgetc(stdin) != EOF || std::ferror(stdin)) return 4;
        return read ? read_layout_views(&model) : sign_layout_views(&model);
    }
    const int result = detach || attach ? transfer_named_section_styles(&model,attach,count)
        : edit_style ? named_section_styles(&model,true)
        : write ? append_layout_views(&model, count)
        : import_pages ? import_layout_views(&model, count, version)
        : export_pages ? export_layout_views(&model, count)
        : move ? change_layout_space(&model, count)
        : sections ? write_section_views(&model, count)
        : write_section_clip_settings(&model, count);
    if (result < 0 || std::ferror(stdin)) return 5;
    if (result == 0)
        return std::fwrite(bytes.data(), 1, bytes.size(), stdout) == bytes.size() && std::fflush(stdout) == 0 ? 0 : 5;
    ON_Write3dmBufferArchive output(0, archive_limit, version, ON::Version());
    if (!model.Write(output, version) || output.SizeOfArchive() < 32 || !output.Buffer()) return 5;
    const auto written = std::fwrite(output.Buffer(), 1, output.SizeOfArchive(), stdout);
    return written == output.SizeOfArchive() && std::fflush(stdout) == 0 ? 0 : 5;
}
