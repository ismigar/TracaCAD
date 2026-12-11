# Rebuild and replace OpenCascade core

Traca uses **replicad-opencascadejs 1.2.1, single-threaded variant**. There are three different checks: identify the registry binary, relink it with the author's precompiled libraries, and also compile the C++ libraries from source. Passing one does not equal passing the others.

## Fixed versions

| Piece | Version or imprint |
| --- | --- |
| Replicad Recipe | [commit `5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c`](https://github.com/sgenoud/replicad/tree/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs) |
| YAML single thread | [`custom_build_single.yml`](https://raw.githubusercontent.com/sgenoud/replicad/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs/build-config/custom_build_single.yml), SHA-256 `ede70459e7625b8d6106c4c9e4c65e28ae932f6addf1c2722186be9da7066224` |
| Image Index GHCR | `ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b` |
| Platform manifest | Linux amd64 `sha256:dea5b58a92f8a44a5ffbdf6c1a04349217f6b939a9876a0a5f46822bd308d36b`; Linux arm64 `sha256:97403d799c1390fecf765f44989c392133a09a60853eeb28a3452cdb3aa2d390` |
| TauCAD Recipe | [commit `341fa789f49ce73db76a0209d89ae518cc64a52d`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d), version 3.1.0; `SOURCE_DATE_EPOCH=1791853390` in amd64 config |
| Open CASCADE and dependencies | OCCT `V8_0_1`, commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42`. [DEPS.json](https://raw.githubusercontent.com/taucad/opencascade.js/341fa789f49ce73db76a0209d89ae518cc64a52d/DEPS.json) also fixes RapidJSON, FreeType, Emscripten 6.0.5 and LLVM 17. |

The index hash has been verified and both platform configs have been queried. Their OCI tags indicate the same TauCAD repository and commit. This is evidence of provenance of the **image**; it is not an attestation that cryptographically links the npm tarball to this index.

The BuildKit SLSA v1 attestations for both platforms have also been SHA-256 verified: amd64 `871d26ff0359acdf590175357c9b5435a7f31dbfcb89615166f470d8c5ad69a5`; arm64 `00048186fe615e99e7e22ca32d21ee9709f29f839c70dd01bc2723f1995997aa`. Each identifies its platform manifest and the TauCAD constructor execution itself [TauCAD build run](https://github.com/taucad/opencascade.js/actions/runs/38330267340/attempts/1), with target `final-single`, the commit and the table epoch. The SHAs are content checks of the manifests and registry attestations, not a separate signature verification.

Audited npm tarball reference files:

| File | SHA-256 |
| --- | --- |
| `replicad_single.js` | `465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d` |
| `replicad_single.wasm` (22.942.327 bytes) | `a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9` |
| `replicad_single.d.ts` | `6fe4a9f55d73132526214cf13dc8be3628a29aafbcf2844437dca46c726c4c06` |

## 1. Relink to pinned image

Requires Docker running with BuildKit for step 2, Git and Node.js. The official image downloads about 2,4 GB compressed per platform; in testing it took about 9 GB more to unpack it. Run it in a temporary folder; no need to modify either the Traca installation or `node_modules`. Here amd64 is chosen explicitly to be able to compare executions on the same platform. On an arm64 host without amd64 emulation, use `linux/arm64` and record this change.

```sh
set -eu
work="$(mktemp -d)"
out="$work/relink"
mkdir "$out"
replicad=5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c
git init -q "$work/replicad"
git -C "$work/replicad" fetch --depth 1 https://github.com/sgenoud/replicad.git "$replicad"
git -C "$work/replicad" checkout --detach FETCH_HEAD
test "$(git -C "$work/replicad" rev-parse HEAD)" = "$replicad"
config="$work/replicad/packages/replicad-opencascadejs/build-config"
image=ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b
cp -R "$config/." "$out/"
test -f "$out/wrappers/shape-hasher.cpp"
(cd "$out" && printf '%s  %s\n' ede70459e7625b8d6106c4c9e4c65e28ae932f6addf1c2722186be9da7066224 custom_build_single.yml | shasum -a 256 -c)
docker pull --platform linux/amd64 "$image"
docker run --rm --platform linux/amd64 --network none \
  -e npm_config_update_notifier=false -e npm_config_offline=true \
  -u "$(id -u):$(id -g)" -v "$out:/src" "$image" link custom_build_single.yml
shasum -a 256 "$out/replicad_single.js" "$out/replicad_single.wasm" "$out/replicad_single.d.ts"
```

The entire recipe directory needs to be mounted. The YAML references six C++ files in `build-config/wrappers/`, including `shape-hasher.cpp` and `brep-io.cpp`; with just the YAML the link breaks. This step uses the author's already compiled objects; it is the same operation as the npm recipe `buildSingle`, but setting the digest instead of the mutable tag. A difference in the hash should not be hidden: it preserves both JS/WASM, fingerprints, platform, and build log.

## 2. Also rebuild the image and libraries from source

Keeps the **Replicad** and **TauCAD** trees anchored to the commits in the table. In addition to the final YAML, you need Replicad `build-source/` and the `Dockerfile`, `DEPS.json`, `build-wasm.sh`, `scripts/`, `src/`, the configuration files and all [TauCAD patches to `src/patches/`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d/src/patches). For the corresponding source, it also keeps snapshots of the exact dependencies listed in the pin file and the license notices. It is useless to compile a clean checkout of OCCT without the patches applied with the TauCAD recipe.

```sh
revision=341fa789f49ce73db76a0209d89ae518cc64a52d
git clone https://github.com/taucad/opencascade.js.git "$work/taucad"
git -C "$work/taucad" checkout --detach "$revision"
test "$(git -C "$work/taucad" rev-parse HEAD)" = "$revision"
docker buildx build --platform linux/amd64 --target final-single \
  --no-cache --load --tag traca-occ-single:341fa78 \
  --build-arg REVISION="$revision" --build-arg VERSION=3.1.0 \
  --build-arg SOURCE_DATE_EPOCH=0 --build-arg OCJS_SOURCE_DATE_EPOCH=1791853390 \
  "$work/taucad"
mkdir "$work/cold"
cp -R "$config/." "$work/cold/"
docker run --rm --platform linux/amd64 --network none \
  -e npm_config_update_notifier=false -e npm_config_offline=true \
  -u "$(id -u):$(id -g)" -v "$work/cold:/src" \
  traca-occ-single:341fa78 link custom_build_single.yml
shasum -a 256 "$work/cold/replicad_single.js" "$work/cold/replicad_single.wasm" "$work/cold/replicad_single.d.ts"
```

This flow does not load objects from previous builds. The official image attestation describes an incrementally optimized build from a previous image; the zero flow does not use this context. The Dockerfile applies the patches and compiles the libraries; the final stage binds the Replicad YAML. Building from scratch is expensive, especially under emulation, and using system package versions in the recipe can prevent strict binary matching. It preserves logs, the resulting image digest, the original files, and the exact build environment.

## 3. Test the substitution in Traca

In a test copy of Traca with the dependencies installed:

```sh
npm run verify:occ
node --test tests/occ-replacement.test.mjs
npm run build
npm run build:occ -- --vendor-dir "$out" --output-dir dist
npm start
```

`--vendor-dir` must contain **both** `replicad_single.js` and `replicad_single.wasm` from the same link. Test the browser with the replaced kernel before accepting it as good. Traca replacement checking alone verifies integration, but does not certify that a binary comes from source or distribution rights.

## Verified Result (December 9, 2026)

The link was executed with the official Linux amd64 image pinned, its layers verified, the recipe and the six wrappers from the Replicad commit, without network during the build. The builder checked the patches, compiled the wrappers and linked 317 bindings and 49 static libraries. The official validation finished successfully.

**The three files obtained are identical byte for byte to those in the npm package 1.2.1**: JavaScript, WebAssembly and TypeScript. Their SHA-256 hashes match the table. In addition, the obtained WebAssembly has been loaded and the volume 24 of a 2 × 3 × 4 box has been correctly calculated.

Fingerprints of the evidence produced by the test:

- Builder validation manifest: `e2b0bc5cfa6b3eba85c36b408995375f02f73d2e0a69f1ecc7506d1195eebf03`.
- Link origin record: `c93d57ad1a2cd5ef715e5bd4119d11b5cd8cdffa67eef62cc5015b20983ec1eb`.
- Complete process record: `3350a5b72d6e1c871837be04b76c3ae1afa46196c3a52e49d6defcebb53f5549`.

The test was done in a temporary, isolated Linux user space. Process separation of Nx internal plugins (`NX_ISOLATE_PLUGINS=false`) was disabled, without changing any build options; linking and both optimization phases may take a few minutes. The test verifies the reproduction of **from the fixed precompiled image**. It does not yet verify a clean build of all C++ libraries from step 2, nor does it constitute an authorization for distribution.
