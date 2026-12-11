# GPLv3 candidate checks

2026-12-09. Checks of published source code and local test packages. There is a public pre-release DMG](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), not notarized or marked as stable.

- 29 tests with a clean installation; audit of catalogs and OEIS set; licenses of package dependencies identified.
- Proprietary code under GPL-3.0-only. Third-party data and code with separate notices.
- Graph reader with documented associations; unavailable blocks are not calculated, but the original document can be retrieved. Calendars without verifiable implementation give a warning without altering the code.
- Verified web edition in Chrome without redirecting traffic to any service.
- Loft tested between Traca and Rhino 8/9 in a single .3dm. The Apple Silicon DMG also re-exports this document while preserving the record. It is not notarized.
- Offline OpenCascade relinked with Replicad's pinned recipe, wrappers from the same commit, and fully identified TauCAD image. The resulting JS, WASM, and type match byte-by-byte with npm 1.2.1. The resulting WASM correctly calculated the volume 24 of a 2×3×4 box. The static libraries in the image were replaced. This is not a clean build of all C++ libraries or a legal determination.

The pre-release DMG, notices, and source code files are distributed separately on GitHub Releases. A future hosted demo would also distribute WASM and would require separate review.
