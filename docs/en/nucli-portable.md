# Native testing of OpenNURBS on Linux x64

The TracaGeometry v8 helper has been compiled as an ELF executable on Linux x86-64. The test calls the actual layout-read, layout-write and layout-signatures commands: it creates an A4 plan with a title in Catalan, reopens 3DM v8 and checks that the original control point is still in place. It does not use installed Rhino, any accounts or any personal designs. It is not a test of all commands or a package to distribute.

## Repeat it

On x64 Linux with GNU GCC/G++ (tested with GCC 14), Python 3, OpenSSL 3 with headers (libssl-dev on Debian/Ubuntu), curl, GNU tar, unzip and sha256sum:

    tools/native-portability/build-linux-x64.sh /camí/a/una/carpeta-nova

The folder must not have been created before. The builder checks the official archives with SHA-256 and also the Linux file it extracts from them. Previously downloaded files with the TRACA_OPENNURBS_8_ARCHIVE and TRACA_RHINO3DM_8_NUPKG environment can be passed; the fingerprint is also mandatory. The test result is geometry-proof.json. It does not touch the user installation or macOS files.

- [Fixed OpenNURBS headers][headers] and [Official NuGet Rhino3dm 8.6.0][nuget], same base sources as the macOS Traca builder; .so corresponds to the entry runtimes/linux-x64/native. OpenNURBS license is retained. Binary is not added to the repository.
- CommonCrypto is only used to calculate SHA-256 in blueprint signatures. This build resolves this with the system's OpenSSL library.
- Manual C++ symbol declarations in four files have an extra underscore in ELF, which is typical of Mach-O. The test adjusts temporary copies. This allows linking on Linux x64; it does not certify that all operations with manual binary conventions have the same behavior.

## What remains to be done

The Swift/AppKit interface and WKWebView communication are from macOS and do not intervene. The Linux x64 Electron candidate integrates only `layout-read`, `layout-signatures` and `layout-write` for 3DM v8. The bridge does not accept terminal arguments or routes; it treats input and output as bytes and limits them, with a maximum time. If the planes of a document cannot be read, Traca blocks saving to avoid losing them. Support does not include advanced styles, space shifting, template import, sections, or the v9 kernel. The scope of the test is the v8 helper on a development Linux: it does not certify glibc compatibility with old distributions, SubD/STEP/IGES parity, v9 helper, or installation packages.

The NuGet package already provides Windows x64 DLLs, but Windows does not use the Linux Itanium ABI. Before linking, you need to replace the particular asm declarations with C++ adapters compiled with SDK headers (or official C exports), verify the runtime and exports in MSVC, set stdin/stdout to binary mode, and bring POSIX texture reading from layout_import.cpp with equivalent validation. You need to test the same plane and then geometry operations on a real Windows. The Windows binary has not been compiled or tested.

[headers]: https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
[nuget]: https://www.nuget.org/packages/Rhino3dm/8.6.0

## Windows x64 extension (3DM v8)

The Windows package compiles OpenNURBS with MSVC from the same SHA-256-verified public source, statically linked. The helper only exposes `layout-read`, `layout-signatures`, and `layout-write`; it does not load Rhino, import its SDK DLL, or request a network when opening files. The signature of each record uses system CNG. The package includes the OpenNURBS and zlib warnings that OpenNURBS ships with.

In PowerShell on Windows x64, with Visual Studio C++/MSVC, CMake and Python:

```powershell
./tools/native-portability/build-windows-x64.ps1 -Output dist-native-windows/traca-native
```

The output path must not exist. The CI recipe only includes the executable and the two notices in the package, not the test files, build sources, or downloaded archive. A failed read or uninterpretable blueprint prevents saving the model over the original. Template import, space swapping, or native v9 blueprints are not supported.
