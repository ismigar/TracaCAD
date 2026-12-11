# Traca CAD, candidat natif pour macOS

**Test privé pour Apple Silicon avec macOS 14 ou version ultérieure.** Il ne s'agit pas d'une image disque de distribution (DMG) ni d'un fichier notarié. Son identité, ses préférences, sa bibliothèque de motifs et son répertoire de récupération sont distincts de ceux de Traca CAD installé. Il ne modifie aucune application existante ni le gestionnaire de fichiers par défaut.

## Que propose l'application native ?

- Fenêtres natives, menus natifs en catalan, fenêtres flottantes, boîtes de dialogue de fichiers et intégration avec l'environnement d'édition Traca.
- Le même éditeur 3D et graphique que celui du test web, exécuté localement avec WebKit.
- : Outils OpenNURBS pour les plans, les subdivisions, les blocs liés, les opérations géométriques, les outils de dessin, les styles de section et les sessions de travail ; contours de polices avec CoreText. Les flux spécialisés doivent être validés individuellement pour garantir leur compatibilité.
- Cycles de rendu avec **Blender fourni par l'utilisateur** à `/Applications/Blender.app` ou `~/Applications/Blender.app`. Blender n'est pas distribué et la programmation des scènes n'est pas activée.

La version exclut le menu d’origine, les fichiers d’exemple, les barres d’outils, les motifs et les modules fournis avec Rhino, Grasshopper ou Gold. Les utilisateurs peuvent ajouter des motifs PAT dans `~/Library/Application Support/Traça CAD Candidate/Patrons`. Les tables de compatibilité dont la provenance reste à vérifier sont exclues de la version publique. Le contrôle d’interopérabilité avec **l’application Rhino** est distinct du test automatisé du SDK.

## Construction et vérification

Avec Node 22, les dépendances du projet et les outils en ligne de commande Xcode :

```sh
npm ci
node scripts/build-native-mac.mjs "$PWD/Traça-CAD-Prova.app"
```

Le chemin d'accès doit être nouveau. Le programme de compilation n'écrit pas dans `/Applications` ni par-dessus une application existante. Les utilitaires de traçage sont compilés avec les en-têtes originaux [OpenNURBS 8](https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866) et [OpenNURBS 9](https://github.com/mcneel/opennurbs/tree/39742772f4576e2c78063b2c725b10e8fd925500), ainsi qu'avec les binaires publiés de [Rhino3dm 8.6.0](https://www.nuget.org/packages/Rhino3dm/8.6.0) et [Rhino3dm 9.2.0-beta.1](https://www.nuget.org/packages/Rhino3dm/9.2.0-beta.1). Les sommes SHA-256 sont vérifiées ; les fichiers d'en-tête copiés de Rhino ne sont pas inclus. La compilation génère une signature locale ad hoc, non destinée à remplacer la signature de la distribution.

Le constructeur  prend en charge les fichiers sources officiels déjà téléchargés via `TRACA_OPENNURBS_8_ARCHIVE` et `TRACA_OPENNURBS_9_ARCHIVE`, ou les bibliothèques publiées via `TRACA_RHINO3DM_8_NATIVE` et `TRACA_RHINO3DM_9_NATIVE`. Dans tous les cas, la même somme est validée.

Le test suivant ouvre un fichier 3DM synthétique via le flux de fichiers natif, interroge le noyau planaire et le contour de la police, puis écrit une copie .3dm v8. Il n'affiche aucune fenêtre au premier plan et n'ouvre aucun document.

```sh
node scripts/make-rhino8-loft-proof.mjs "$PWD/prova-rhino8-nova"
"$PWD/Traça-CAD-Prova.app/Contents/MacOS/TracaCAD" --verify-native \
  "$PWD/prova-rhino8-nova/Traça - Loft editat.3dm" "$PWD/prova-rhino8-nova/Sortida nativa.3dm"
codesign --verify --deep --strict "$PWD/Traça-CAD-Prova.app"
```
