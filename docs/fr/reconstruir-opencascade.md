# Reconstruire et remplacer le noyau OpenCascade

La trace  utilise **replicad-opencascadejs 1.2.1, variante monothread**. Trois vérifications distinctes sont effectuées : identification du binaire du registre, liaison avec les bibliothèques précompilées de l’auteur et compilation des bibliothèques C++ à partir du code source. La réussite d’une de ces vérifications n’implique pas la réussite des autres.

## Versions corrigées

| Pièce | Version ou impression |
| --- | --- |
| Recette répliquée | [commit `5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c`](https://github.com/sgenoud/replicad/tree/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs) |
| YAML mono-fil | [`custom_build_single.yml`](https://raw.githubusercontent.com/sgenoud/replicad/5e4ad9bb5a35bb9ae0571e91c25fa1897ba0570c/packages/replicad-opencascadejs/build-config/custom_build_single.yml), SHA-256 `ede70459e7625b8d6106c4c9e4c65e28ae932f6addf1c2722186be9da7066224` |
| Index d'image  GHCR | `ghcr.io/taucad/opencascade.js@sha256:d7bf97ada840afb0f0e0f6bba04b1b55dd0d276e1679a3e40c1431a2cf44900b` |
| Manifeste de la plateforme | Linux amd64 `sha256:dea5b58a92f8a44a5ffbdf6c1a04349217f6b939a9876a0a5f46822bd308d36b` ; Linux arm64 `sha256:97403d799c1390fecf765f44989c392133a09a60853eeb28a3452cdb3aa2d390` |
| Recette de TauCAD | [validation `341fa789f49ce73db76a0209d89ae518cc64a52d`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d), version 3.1.0 ; `SOURCE_DATE_EPOCH=1791853390` dans la configuration amd64 |
| Open CASCADE et dépendances | OCCT `V8_0_1`, commit `b8f597c677811d1f9f4d8a97f5ae2825c0353a42`. [DEPS.json](https://raw.githubusercontent.com/taucad/opencascade.js/341fa789f49ce73db76a0209d89ae518cc64a52d/DEPS.json) corrige également RapidJSON, FreeType, Emscripten 6.0.5 et LLVM 17. |

Le hachage de l'index a été vérifié et les configurations des deux plateformes ont été interrogées. Leurs étiquettes OCI indiquent le même dépôt TauCAD et le même commit. Ceci atteste de la provenance de l'image **image** ; il ne s'agit pas d'une attestation établissant un lien cryptographique entre l'archive tar npm et cet index.

Les attestations BuildKit SLSA v1 pour les deux plateformes ont également été vérifiées par SHA-256 : amd64 `871d26ff0359acdf590175357c9b5435a7f31dbfcb89615166f470d8c5ad69a5` ; arm64 `00048186fe615e99e7e22ca32d21ee9709f29f839c70dd01bc2723f1995997aa`. Chacune identifie son manifeste de plateforme et l’exécution du constructeur TauCAD [exécution du constructeur TauCAD](https://github.com/taucad/opencascade.js/actions/runs/38330267340/attempts/1), avec la cible `final-single`, le commit et l’époque de la table. Les SHA correspondent à des contrôles de contenu des manifestes et des attestations du registre, et non à une vérification de signature distincte.

Fichiers de référence tarball npm audités :

| Fichier | SHA-256 |
| --- | --- |
| `replicad_single.js` | `465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d` |
| `replicad_single.wasm` (22.942.327 octets) | `a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9` |
| `replicad_single.d.ts` | `6fe4a9f55d73132526214cf13dc8be3628a29aafbcf2844437dca46c726c4c06` |

## 1. Relier l'image épinglée

nécessite Docker exécuté avec BuildKit pour l'étape 2, ainsi que Git et Node.js. L'image officielle pèse environ 2,4 Go compressée par plateforme ; lors des tests, environ 9 Go supplémentaires ont été nécessaires pour la décompresser. Exécutez-la dans un dossier temporaire ; il n'est pas nécessaire de modifier l'installation de Traca ni `node_modules`. Ici, amd64 est choisi explicitement afin de pouvoir comparer les exécutions sur une même plateforme. Sur un hôte arm64 sans émulation amd64, utilisez `linux/arm64` et notez cette modification.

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

Le répertoire entier de la recette doit être monté. Le fichier YAML référence six fichiers C++ dans `build-config/wrappers/`, dont `shape-hasher.cpp` et `brep-io.cpp` ; avec le seul fichier YAML, le lien est rompu. Cette étape utilise les objets déjà compilés par l'auteur ; il s'agit de la même opération que pour la recette npm `buildSingle`, mais avec la définition du condensé au lieu de l'étiquette mutable. Une différence dans le hachage ne doit pas être masquée : elle préserve à la fois JS/WASM, les empreintes digitales, la plateforme et le journal de compilation.

## 2. Reconstruisez également l'image et les bibliothèques à partir du code source.

conserve les arborescences **Replicad** et **TauCAD** ancrées aux commits du tableau. Outre le fichier YAML final, vous avez besoin de Replicad `build-source/` et des fichiers `Dockerfile`, `DEPS.json`, `build-wasm.sh`, `scripts/`, `src/`, des fichiers de configuration et de tous les correctifs TauCAD jusqu'à `src/patches/`](https://github.com/taucad/opencascade.js/tree/341fa789f49ce73db76a0209d89ae518cc64a52d/src/patches). Pour le code source correspondant, il conserve également des instantanés des dépendances exactes listées dans le fichier pin et les mentions de licence. Il est inutile de compiler une copie propre d'OCCT sans les correctifs appliqués avec la recette TauCAD.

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

Ce flux ne charge pas les objets des versions précédentes. L'attestation d'image officielle décrit une version optimisée de manière incrémentale à partir d'une image précédente ; le flux zéro n'utilise pas ce contexte. Le Dockerfile applique les correctifs et compile les bibliothèques ; l'étape finale lie le fichier YAML de Replicad. La compilation à partir de zéro est coûteuse, surtout en mode émulation, et l'utilisation des versions des paquets système dans la recette peut empêcher une correspondance binaire stricte. Ce flux préserve les journaux, le condensé de l'image résultante, les fichiers originaux et l'environnement de compilation exact.

## 3. Tester la substitution dans Traca

Dans une copie de test de Traca avec les dépendances installées :

```sh
npm run verify:occ
node --test tests/occ-replacement.test.mjs
npm run build
npm run build:occ -- --vendor-dir "$out" --output-dir dist
npm start
```

`--vendor-dir` doit contenir **,**, `replicad_single.js` et `replicad_single.wasm` provenant du même lien. Testez le navigateur avec le noyau remplacé avant de le valider. La vérification du remplacement de la trace confirme l'intégration, mais ne certifie pas que le binaire provient du code source ni qu'il possède les droits de distribution.

## Résultat vérifié (9 décembre 2026)

La liaison a été exécutée avec l'image Linux amd64 officielle épinglée, ses couches vérifiées, la recette et les six wrappers du commit Replicad, sans connexion réseau pendant la compilation. Le compilateur a vérifié les correctifs, compilé les wrappers et lié 317 liaisons et 49 bibliothèques statiques. La validation officielle s'est terminée avec succès.

**Les trois fichiers obtenus sont identiques octet par octet à ceux du paquet npm 1.2.1** : JavaScript, WebAssembly et types TypeScript. Leurs empreintes SHA-256 correspondent à celles du tableau. Le fichier WebAssembly obtenu a été chargé et a correctement calculé le volume de 24 d’une boîte de 2 × 3 × 4.

Empreintes digitales des preuves produites par le test :

- Manifeste de validation du générateur  : `e2b0bc5cfa6b3eba85c36b408995375f02f73d2e0a69f1ecc7506d1195eebf03`.
- Enregistrement d'origine du lien  : `c93d57ad1a2cd5ef715e5bd4119d11b5cd8cdffa67eef62cc5015b20983ec1eb`.
- Enregistrement complet du processus : `3350a5b72d6e1c871837be04b76c3ae1afa46196c3a52e49d6defcebb53f5549`.

Le test a été effectué dans un espace utilisateur Linux temporaire et isolé. La séparation des processus des plugins internes Nx (`NX_ISOLATE_PLUGINS=false`) a été désactivée, sans modification des options de compilation ; l’édition de liens et les deux phases d’optimisation peuvent prendre quelques minutes. Le test vérifie la reproduction de **à partir de l’image précompilée corrigée**. Il ne vérifie pas encore la compilation correcte de toutes les bibliothèques C++ de l’étape 2 et ne constitue pas une autorisation de distribution.
