# Distribution Traca CAD

Le code source validé  est public à l'adresse [ismigar/TracaCAD](https://github.com/ismigar/TracaCAD), avec un historique mis à jour. Les versions précédentes, les modèles personnels et les anciens programmes d'installation ne font pas partie de ce dépôt. Le fichier DMG pour Apple Silicon est publié en tant que [preview](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1), et non en tant que version stable.

Pour contribuer, clonez la branche publique `main` dans un nouveau dossier. Ne téléchargez pas les branches, les étiquettes ni l'historique de l'ancien dépôt, même si l'ancienne copie pointe vers la même URL.

## Provenance et compatibilité

| Fonction | Comment ranger | Test ou condition en attente |
| --- | --- | --- |
| Géométrie 3DM et histoire autochtone | openNURBS/rhino3dm ; faire la distinction entre l’historique recalculé et préservé et la géométrie seule | Loft vérifié dans les deux sens avec Rhino 8 et 9 ; ne pas généraliser à toutes les commandes |
| Découpe et boîtes SubD | Données synthétiques générées avec le SDK ouvert ; générateurs dans `scripts/` | Tests de création, de transformation et de réouverture |
| Lignes standard et quantités PAT | motifs système openNURBS, avec avertissement ; les `.pat` particuliers sont des quantités | Test aller-retour PAT |
| Figures à l'échelle | Silhouettes paramétriques originales Traca, sans les figures GH2 | Ce ne sont pas des copies des originaux. Les étiquettes communes sont des approximations de la pose |
| Sauterelle, Or, Elefront et Humain | Importations locales de fichiers utilisateur ; aucun exécutable ni ressource d'auteur n'est inclus. | Blocs  sans implémentation identifiée ; les modules complémentaires propriétaires ne sont pas exécutés dans Traca |
| Bijoux | Distribution, agrafes et lunette avec sa propre lunette | Exemple modifiable ; maillages, aucune équivalence automatique avec tous les graphiques Gold |
| Rendu haute qualité | L'utilisateur installe Blender ; Traca exporte la scène localement | PNG vérifié avec Blender 4.5 dans le flux web ; preuve du même flux dans l'application native manquante |
| Découpe, solides et surfaces | OpenCascade et collecteur, avertissements de maintenance et instructions de remplacement | Code de l'éditeur de liens, WASM et types reproduits octet par octet selon une méthode fixe ; tous les objets C++ n'ont pas été recompilés à partir de zéro. |
| Catalogues de compatibilité native | Les identifiants, ports et tables  permettent de maintenir les graphiques ouverts. | Les catalogues de provenance en attente ont été exclus ; les associations disponibles sont basées sur des interfaces documentées. |
| Ensembles de données et sources | Avis séparés dans le répertoire `licenses/` | OEIS régénéré à partir de sources officielles ; les licences tierces sont mentionnées dans les avis. |

Voir la [matrice Rhino](compatibilitat-operacions.md) et le [détail de l'importateur Grasshopper and Gold](compatibilitat-gh2-publica.md).

## Contrôle  avant distribution

1. Créez une nouvelle copie sans historique ; vérifiez les fichiers volumineux, les métadonnées, les exemples, les paramètres et les secrets. N’incluez pas les fichiers originaux Rhino, Grasshopper et Gold ni vos modèles personnels.
2. Compilez `npm ci`, `npm test` et `npm run build` sans réutiliser les dépendances locales ; testez la démo avec des fichiers réservés à l'utilisateur. Pour le noyau OpenCascade, exécutez également `npm run verify:occ`. L'identité du binaire de test et les limites de vérification se trouvent dans [OpenCascade notice](../../licenses/OpenCascade.txt). Le code source et la recette épinglée se trouvent dans [Rebuild OpenCascade](reconstruir-opencascade.md).
3. Testez Rhino 8 et Traca avec un seul `.3dm` dans les deux sens. Vérifiez que les liens historiques que Traca prétend préserver ne sont pas perdus.
4. Testez les montants dans un nouveau profil et rouvrez le navigateur. Si un blocage ne peut être exécuté, le blocage d'origine et les câbles devraient toujours être récupérables.
5. Approbation séparée du code source, de la démo et du programme d'installation. Le programme d'installation natif ne peut pas être vérifié par un test web. Vous devez examiner les fichiers, bibliothèques et mentions légales inclus, et le tester sur chaque plateforme publiée. Voir [Apple Silicon Native Candidate](app-nativa-mac.md) pour les tests locaux.
6. Inclure GPL-3.0-uniquement pour le code propriétaire et les avis spécifiques de tiers.

## Vérification automatisée de la provenance

`npm run audit:release` réorganise le package d'application et renvoie une erreur si les tables en attente listées dans [Catalogues source](procedencia-catalegs.md) existent toujours. Avec `-- --report-only`, le même rapport peut être généré sans que l'examen en attente ne soit considéré comme une erreur de processus. Ce contrôle est informatif pour la copie privée et obligatoire avant distribution ; il ne constitue pas à lui seul une vérification des droits ni une autorisation de publication.

## Test du DMG en environnement propre

Le test sur deux nouvelles machines virtuelles GitHub (](https://github.com/ismigar/TracaCAD/actions/runs/48340310955)) a téléchargé le fichier DMG public sans connexion, vérifié l'empreinte numérique et copié l'application hors de l'image montée. Sur macOS (15.8.2 et 26.7.2) Apple Silicon, sans Rhino ni Blender, l'application s'est ouverte et a réenregistré le Loft de test, préservant les quatre objets et l'historique.

: Le contrôle Gatekeeper a rejeté la préversion non notariée dans les deux cas. L’ouverture automatique ne vérifie pas la première ouverture depuis le Finder ni la compatibilité de toutes les commandes.

## Préparer et vérifier un colis local

À partir d'une copie propre du dépôt public, pour vérifier et compiler la version web :

```sh
npm ci
npm test
npm run audit:release
npm run build
npm run verify:occ
```

Pour préparer un test web dans un nouveau dossier : `npm run package:preview -- ./Prova-local`. Le manifeste `PROCEDENCIA-CANDIDATA.json` identifie les fichiers de code source et leur empreinte ; il ne certifie ni n’approuve la publication d’un programme d’installation. La licence GPLv3 s’applique au code lui-même ; le texte intégral et la mention de portée sont également inclus dans les distributions compilées. Les jeux de données et bibliothèques tiers conservent leurs propres mentions légales.
