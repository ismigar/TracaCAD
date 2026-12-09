# Reconstruir i substituir el nucli OpenCascade

Traça utilitza **replicad-opencascadejs 1.2.1, variant d’un sol fil**. Hi ha tres comprovacions diferents: identificar el binari del registre, tornar a enllaçar-lo amb les biblioteques precompilades de l’autor i compilar també les biblioteques C++ des de la font. Superar-ne una no equival a superar les altres.

## Versions fixades

| Peça | Versió o empremta |
| --- | --- |
| Recepta de Replicad | [commit `5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c`](https://github.com/sgenoud/replicad/tree/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs) |
| YAML d’un sol fil | [`custom_build_single.yml`](https://raw.githubusercontent.com/sgenoud/replicad/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs/build-config/custom_build_single.yml), SHA-256 `ede70459e7625b8d6106c4c9e4c65e28ae932f6addf1c2722186be9da7066224` |
| Índex de la imatge GHCR | `ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b` |
| Manifest de plataforma | Linux amd64 `sha256:dea5b58a92f8a44a5ffbdf6c1a04349217f6b939a9876a0a5f46822bd308d36b`; Linux arm64 `sha256:97403d799c1390fecf765f44989c392133a09a60853eeb28a3452cdb3aa2d390` |
| Recepta de TauCAD | [commit `341fa789f49ce73db76a0209d89ae518cc64a52d`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d), versió 3.1.0; `SOURCE_DATE_EPOCH=1791853390` al config amd64 |
| Open CASCADE i dependències | OCCT `V8_0_1`, commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42`. [DEPS.json](https://raw.githubusercontent.com/taucad/opencascade.js/341fa789f49ce73db76a0209d89ae518cc64a52d/DEPS.json) també fixa RapidJSON, FreeType, Emscripten 6.0.5 i LLVM 17. |

S’ha verificat el hash de l’índex i s’han consultat els dos configs de plataforma. Les seves etiquetes OCI indiquen el mateix repositori i commit de TauCAD. Això és evidència de procedència de la **imatge**; no és una attestació que enllaci criptogràficament el tarball npm amb aquest índex.

S’han comprovat també per SHA-256 les attestacions BuildKit SLSA v1 de les dues plataformes: amd64 `871d26ff0359acdf590175357c9b5435a7f31dbfcb89615166f470d8c5ad69a5`; arm64 `00048186fe615e99e7e22ca32d21ee9709f29f839c70dd01bc2723f1995997aa`. Cadascuna identifica el manifest de la seva plataforma i la mateixa [execució del constructor de TauCAD](https://github.com/taucad/opencascade.js/actions/runs/38330267340/attempts/1), amb objectiu `final-single`, el commit i l’època de la taula. Els SHA són comprovacions de contingut dels manifestos i attestacions del registre, no una verificació separada de signatures.

Fitxers de referència del tarball npm auditat:

| Fitxer | SHA-256 |
| --- | --- |
| `replicad_single.js` | `465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d` |
| `replicad_single.wasm` (22.942.327 bytes) | `a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9` |
| `replicad_single.d.ts` | `6fe4a9f55d73132526214cf13dc8be3628a29aafbcf2844437dca46c726c4c06` |

## 1. Tornar a enllaçar amb la imatge fixada

Cal Docker operatiu amb BuildKit per al pas 2, Git i Node.js. La imatge oficial descarrega uns 2,4 GB comprimits per plataforma; en la prova se n’han necessitat uns 9 GB més per desempaquetar-la. Executa-ho en una carpeta temporal; no cal modificar ni la instal·lació de Traça ni `node_modules`. Aquí es tria amd64 explícitament per poder comparar execucions en la mateixa plataforma. En un host arm64 sense emulació amd64, usa `linux/arm64` i registra aquest canvi.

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

Cal muntar tot el directori de la recepta. El YAML referencia sis fitxers C++ a `build-config/wrappers/`, inclosos `shape-hasher.cpp` i `brep-io.cpp`; amb només el YAML l’enllaç s’atura. Aquest pas utilitza els objectes ja compilats de l’autor; és la mateixa operació de la recepta npm `buildSingle`, però fixant el digest en lloc del tag mutable. Una diferència en el hash no s’ha d’amagar: conserva els dos JS/WASM, les empremtes, la plataforma i el registre de compilació.

## 2. Reconstruir també la imatge i les biblioteques des de la font

Conserva els arbres de **Replicad** i **TauCAD** ancorats als commits de la taula. A més del YAML final calen `build-source/` de Replicad i el `Dockerfile`, `DEPS.json`, `build-wasm.sh`, `scripts/`, `src/`, els fitxers de configuració i tots els [pedaços de TauCAD a `src/patches/`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d/src/patches). Per a la font corresponent, conserva també instantànies de les dependències exactes llistades al fitxer de pins i els avisos de llicència. No serveix compilar un checkout net d’OCCT sense els pedaços aplicats amb la recepta de TauCAD.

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

Aquest flux no carrega objectes de compilacions anteriors. L’attestació de la imatge oficial descriu una compilació amb optimització incremental a partir d’una imatge anterior; el flux de zero no utilitza aquest context. El Dockerfile aplica els pedaços i compila les biblioteques; la fase final lliga el YAML de Replicad. La compilació de zero és costosa, especialment sota emulació, i l’ús de versions de paquets de sistema a la recepta pot impedir una coincidència binària estricta. Preserva els logs, el digest de la imatge resultant, els fitxers originals i l’entorn de compilació exacte.

## 3. Provar la substitució en Traça

En una còpia de prova de Traça amb les dependències instal·lades:

```sh
npm run verify:occ
node --test tests/occ-replacement.test.mjs
npm run build
npm run build:occ -- --vendor-dir "$out" --output-dir dist
npm start
```

`--vendor-dir` ha de contenir **tots dos** `replicad_single.js` i `replicad_single.wasm` del mateix enllaç. Fes una prova real al navegador amb el nucli substituït abans de donar-lo per bo. La comprovació de reemplaçament de Traça per si sola verifica la integració, però no certifica que un binari provingui de la font ni drets de distribució.

## Resultat verificat (9 de desembre de 2026)

L’enllaç s’ha executat amb la imatge oficial Linux amd64 fixada, les seves capes verificades, la recepta i els sis wrappers del commit de Replicad, sense xarxa durant la compilació. El constructor ha comprovat els pedaços, ha compilat els wrappers i ha enllaçat 317 bindings i 49 biblioteques estàtiques. La validació oficial ha acabat correctament.

**Els tres fitxers obtinguts són idèntics byte a byte als del paquet npm 1.2.1**: JavaScript, WebAssembly i tipus TypeScript. Tenen els SHA-256 de la taula. A més, s’ha carregat el WebAssembly obtingut i s’ha calculat correctament el volum 24 d’una caixa de 2 × 3 × 4.

Empremtes de l’evidència produïda per la prova:

- Manifest de validació del constructor: `e2b0bc5cfa6b3eba85c36b408995375f02f73d2e0a69f1ecc7506d1195eebf03`.
- Registre de procedència de l’enllaç: `c93d57ad1a2cd5ef715e5bd4119d11b5cd8cdffa67eef62cc5015b20983ec1eb`.
- Registre complet del procés: `3350a5b72d6e1c871837be04b76c3ae1afa46196c3a52e49d6defcebb53f5549`.

La prova s’ha fet en un espai d’usuari Linux temporal i aïllat. S’ha desactivat la separació dels processos dels connectors interns d’Nx (`NX_ISOLATE_PLUGINS=false`), sense canviar cap opció de compilació; l’enllaç i les dues fases d’optimització poden trigar uns minuts. La prova verifica la reproducció **a partir de la imatge precompilada fixada**. No verifica encara una compilació de zero de totes les biblioteques C++ del pas 2, ni constitueix una autorització de distribució.
