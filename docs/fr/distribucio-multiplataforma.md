# Candidat multiplateforme pour ordinateur de bureau

Le candidat Electron réutilise le même éditeur local que Web Traca et l'application Mac AppKit. **Ne remplace ni ne met à jour l'application macOS existante.** Les packages ne nécessitent pas Node, Python ou Rhino sur l'ordinateur de l'utilisateur. Cela n'implique pas une parité avec les assistants AppKit ou les fonctionnalités Rhino. Les candidats Linux et Windows ajoutent [plans 3DM v8 natifs].](nucli-portable.md) Pour créer un package local sous Linux, préparez d'abord l'assistant comme à l'étape `Compila i prova el nucli de plànols Linux` du flux de travail et placez-le dans `dist-native-linux/traca-native`. Nécessite le système `libcrypto.so.3`.

| Plateforme initiale | Pack d'essai | Test automatisé |
| --- | --- | --- |
| macOS Apple Silicon | DMG | Monter en lecture seule et tester l'exécutable du paquet. Ne certifie pas une première ouverture dans le Finder ni une notarisation. |
| Windows x64 | Programme d'installation NSIS | Installation silencieuse et test de l'exécutable avec plan et détail A4 dans un environnement GitHub temporaire ; ne certifie pas l'assistant graphique ni SmartScreen. |
| Linux x64 | AppImage | Extrayez l'image et testez AppRun dans Xvfb sur Ubuntu 22.04. Ceci ne garantit pas la compatibilité avec FUSE, Ubuntu 24.04 ni avec toutes les distributions. |

Chaque résultat doit ouvrir, modifier et enregistrer un Loft synthétique dans un seul fichier .3dm v8 ; le fichier résultant doit conserver le registre natif. Un test de lecture ou un package de démarrage uniquement ne valide pas l’intégralité du flux. Real Rhino 8 et les autres flux de fabrication sont validés séparément.

## Compiler et tester dans un environnement isolé

Avec Node 22 et les outils de construction de la plateforme, à partir de la racine :

```sh
npm ci
npm --prefix desktop ci --ignore-scripts
npm --prefix tools/desktop-packaging ci --ignore-scripts
npm run build
node tools/desktop-packaging/build.mjs ./dist-desktop
node tools/desktop-packaging/verify.mjs ./dist-desktop
```

Le chemin de sortie doit être nouveau et le code suivi par Git doit être propre. Le programme de test n'installe pas l'application et ne modifie pas le gestionnaire de fichiers par défaut. Sous Linux sans écran, ajoutez `xvfb-run -a` au début de la dernière commande.

GitHub Actions conserve temporairement chaque candidat ayant passé les tests `SHA256SUMS.txt` et `acceptance.json`. Ce processus ne crée ni étiquettes, ni versions, ni mises à jour automatiques. Le code et le manifeste du dépôt identifient les sources, et la recette OpenCascade](reconstruir-opencascade.md) explique comment vérifier et remplacer le noyau. Des notifications de l'éditeur et des bibliothèques accompagnent chaque paquet. Pour publier une version, vous devez la tester auprès de nouveaux utilisateurs et identifier les fonctionnalités et plateformes garanties.
