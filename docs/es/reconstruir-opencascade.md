# Reconstruir y sustituir el núcleo OpenCascade

Traca utiliza **replicad-opencascadejs 1.2.1, variante de un solo hilo**. Existen tres comprobaciones distintas: identificar el binario del registro, volver a enlazarlo con las bibliotecas precompiladas del autor y compilar también las bibliotecas C++ desde la fuente. Superar una no equivale a superar a las demás.

## Versiones fijadas

| Pieza | Versión o huella |
| --- | --- |
| Receta de Replicad | [commit `5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c`](https://github.com/sgenoud/replicad/tree/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs) |
| YAML de un solo hilo | [`custom_build_single.yml`](https://raw.githubusercontent.com/sgenoud/replicad/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs/build-config/custom_build_single.yml), SHA-256 `ede70459e7625b8d6106c4c9e4c65e28ae932f6addf1c2722186be9da7066224` |
| Índice de la imagen GHCR | `ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b` |
| Manifiesto de plataforma | Linux amd64 `sha256:dea5b58a92f8a44a5ffbdf6c1a04349217f6b939a9876a0a5f46822bd308d36b`; Linux arm64 `sha256:97403d799c1390fecf765f44989c392133a09a60853eeb28a3452cdb3aa2d390` |
| Receta de TauCAD | [commit `341fa789f49ce73db76a0209d89ae518cc64a52d`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d), versión 3.1.0; `SOURCE_DATE_EPOCH=1791853390` en el config amd64 |
| Open CASCADE y dependencias | OCCT `V8_0_1`, commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42`. [DEPS.json](https://raw.githubusercontent.com/taucad/opencascade.js/341fa789f49ce73db76a0209d89ae518cc64a52d/DEPS.json) también fija RapidJSON, FreeType, Emscripten 6.0.5 y LLVM 17. |

Se ha verificado el hash del índice y se han consultado los dos configs de plataforma. Sus etiquetas OCI indican el mismo repositorio y commit de TauCAD. Esto es evidencia de procedencia de la **imagen**; no es una atestación que enlace criptográficamente el tarball npm con este índice.

Se han comprobado también por SHA-256 las atestaciones BuildKit SLSA v1 de las dos plataformas: amd64 `871d26ff0359acdf590175357c9b5435a7f31dbfcb89615166f470d8c5ad69a5`; arm64 `00048186fe615e99e7e22ca32d21ee9709f29f839c70dd01bc2723f1995997aa`. Cada una identifica el manifiesto de su plataforma y la misma [ejecución del constructor de TauCAD](https://github.com/taucad/opencascade.js/actions/runs/38330267340/attempts/1), con objetivo `final-single`, el commit y la época de la mesa. Los SHA son comprobaciones de contenido de los manifiestos y atestaciones del registro, no una verificación separada de firmas.

Archivos de referencia del tarball npm auditado:

| Archivo | SHA-256 |
| --- | --- |
| `replicad_single.js` | `465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d` |
| `replicad_single.wasm` (22.942.327 bytes) | `a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9` |
| `replicad_single.d.ts` | `6fe4a9f55d73132526214cf13dc8be3628a29aafbcf2844437dca46c726c4c06` |

## 1. Volver a enlazar con la imagen fijada

Es necesario Docker operativo con BuildKit para el paso 2, Git y Node.js. La imagen oficial descarga unos 2,4 GB comprimidos por plataforma; en la prueba se necesitaron unos 9 GB más para desempaquetarla. Ejecutarlo en una carpeta temporal; no es necesario modificar ni la instalación de Traca ni `node_modules`. Aquí se elige amd64 explícitamente para poder comparar ejecuciones en la misma plataforma. En un host arm64 sin emulación amd64, utiliza `linux/arm64` y registra este cambio.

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

Hay que montar todo el directorio de la receta. YAML referencia seis archivos C++ a `build-config/wrappers/`, incluidos `shape-hasher.cpp` y `brep-io.cpp`; con sólo el YAML el enlace se detiene. Este paso utiliza los objetos ya compilados del autor; es la misma operación de la receta npm `buildSingle`, pero fijando el digesto en lugar del tag mutable. Una diferencia en el hash no debe esconderse: conserva los dos JS/WASM, las huellas, la plataforma y el registro de compilación.

## 2. Reconstruir también la imagen y las bibliotecas desde la fuente

Conserva los árboles de **Replicad** y **TauCAD** en los commits indicados en la tabla. Además del YAML final, necesitas `build-source/` de Replicad, el `Dockerfile`, `DEPS.json`, `build-wasm.sh`, `scripts/`, `src/`, los archivos de configuración y todos los [parches de TauCAD en `src/patches/`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d/src/patches). Para el código fuente correspondiente, conserva también instantáneas de las dependencias exactas enumeradas en el archivo de versiones fijadas y los avisos de licencia. Una copia limpia de OCCT compilada sin los parches de la receta de TauCAD no sirve.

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

Este flujo no carga objetos de compilaciones anteriores. La atestación de la imagen oficial describe una compilación con optimización incremental a partir de una imagen anterior; el flujo de cero no utiliza ese contexto. Dockerfile aplica los parches y compila las bibliotecas; la fase final liga el YAML de Replicad. La compilación de cero es costosa, especialmente bajo emulación, y el uso de versiones de paquetes de sistema en la receta puede impedir una coincidencia binaria estricta. Preserva los logs, el digesto de la imagen resultante, los archivos originales y el entorno de compilación exacto.

## 3. Probar la sustitución en Traca

En una copia de prueba de Traca con las dependencias instaladas:

```sh
npm run verify:occ
node --test tests/occ-replacement.test.mjs
npm run build
npm run build:occ -- --vendor-dir "$out" --output-dir dist
npm start
```

`--vendor-dir` debe contener **todos dos** `replicad_single.js` y `replicad_single.wasm` del mismo enlace. Haz una prueba real en el navegador con el núcleo sustituido antes de darlo por bueno. La comprobación de reemplazo de Traca por sí sola verifica la integración, pero no certifica que un binario provenga de la fuente ni derechos de distribución.

## Resultado verificado (9 de diciembre de 2026)

El enlace se ha ejecutado con la imagen oficial Linux amd64 fijada, sus capas verificadas, la receta y los seis wrappers del commit de Replicad, sin red durante la compilación. El constructor ha comprobado los parches, ha compilado los wrappers y ha enlazado 317 bindings y 49 bibliotecas estáticas. La validación oficial ha terminado correctamente.

**Los tres archivos obtenidos son idénticos byte a byte a los del paquete npm 1.2.1**: JavaScript, WebAssembly y tipo TypeScript. Tienen los SHA-256 de la mesa. Además, se ha cargado el WebAssembly obtenido y se ha calculado correctamente el volumen 24 de una caja de 2×3×4.

Huellas de la evidencia producida por la prueba:

- Manifiesto de validación del constructor: `e2b0bc5cfa6b3eba85c36b408995375f02f73d2e0a69f1ecc7506d1195eebf03`.
- Registro de procedencia del enlace: `c93d57ad1a2cd5ef715e5bd4119d11b5cd8cdffa67eef62cc5015b20983ec1eb`.
- Registro completo del proceso: `3350a5b72d6e1c871837be04b76c3ae1afa46196c3a52e49d6defcebb53f5549`.

La prueba se ha realizado en un espacio de usuario Linux temporal y aislado. Se ha desactivado la separación de los procesos de los conectores internos de Nx (`NX_ISOLATE_PLUGINS=false`), sin cambiar ninguna opción de compilación; el enlace y ambas fases de optimización pueden tardar unos minutos. La prueba verifica la reproducción **a partir de la imagen precompilada fijada**. No verifica todavía una compilación de cero de todas las bibliotecas C++ del paso 2, ni constituye una autorización de distribución.
