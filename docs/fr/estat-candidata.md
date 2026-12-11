# Vérifications de la version candidate GPLv3

09/12/2026. Vérifications du code source publié et des paquets de tests locaux. Une préversion publique (DMG](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.1)) est disponible, non notariée et non certifiée stable.

- 29 tests avec une installation propre ; audit des catalogues et de l'OEIS ; licences des dépendances du package identifiées.
- Code propriétaire sous licence GPL-3.0 uniquement. Données et code tiers avec mentions légales séparées.
- Lecteur de graphes avec associations documentées ; les blocs indisponibles ne sont pas calculés, mais le document original peut être récupéré. Les calendriers sans implémentation vérifiable génèrent un avertissement sans modification du code.
- Version web vérifiée dans Chrome sans redirection du trafic vers aucun service.
- Loft testé entre Traca et Rhino 8/9 dans un seul fichier .3dm. Le DMG Apple Silicon réexporte également ce document tout en préservant l'historique. Il n'est pas notarié.
- : OpenCascade hors ligne a été reconnecté avec la recette épinglée de Replicad, les wrappers du même commit et l'image TauCAD entièrement identifiée. Les fichiers JS, WASM et de types résultants correspondent octet par octet à la commande npm 1.2.1. Le fichier WASM résultant a correctement calculé le volume 24 d'un cube de 2×3×4. Les bibliothèques statiques de l'image ont été réutilisées. Il ne s'agit pas d'une compilation complète des bibliothèques C++ ni d'une analyse de conformité légale.

La version préliminaire (DMG), les notifications et les fichiers de code source sont distribués séparément sur GitHub Releases. Une future démo hébergée distribuera également WASM et nécessitera un examen distinct.
