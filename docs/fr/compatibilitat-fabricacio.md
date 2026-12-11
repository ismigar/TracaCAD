# Fabrication : fichiers 2D DXF, STEP et échange avec Rhino 8

Le menu Traca **Export Geometry** propose deux options de fabrication. Utilisez la sélection explicite pour contrôler précisément les éléments inclus :

- **DXF 2D (millimètres)**. Exporte des lignes horizontales précises, des polylignes, des arcs et des cercles. Ces éléments doivent partager une dimension ; le fichier conserve les coordonnées X/Y et met uniquement la coordonnée Z à zéro. Les calques séparent les trajectoires de découpe et de gravure : vous pouvez exporter uniquement les marques ou envoyer les deux calques et assigner l’opération à la fraiseuse. La fonction de traçage ne convertit pas automatiquement le texte, les courbes libres, les solides ni les géométries inclinées. Ne modifiez pas l’échelle lors de l’importation ; vérifiez une distance connue avant la gravure ou la découpe. Certains programmes lisent les unités du fichier avec une valeur par défaut manuelle : choisissez mm.
- **Étape des solides (millimètres)**. Écrire des solides B-rep fermés – pas de maillages ni de fichiers STL réétiquetés. Si le programme détecte un maillage, une surface ouverte, des unités non définies ou une forme non convertible, l'exportation est rejetée. L'historique CAO n'est pas exporté et la compatibilité avec toutes les combinaisons de faces coupées, de coques ou de géométries spécifiques n'est pas garantie.
- **3DM v8**, avec **Enregistrer sous…**. Il s'agit du format commun à Traca, Rhino 8 et Rhino 9. Le fichier préserve la géométrie et l'historique natifs lorsque l'opération est interopérable. Voir la matrice d'opérations](compatibilitat-operacions.md) et la procédure Rhino](compatibilitat-3dm.md). Ni STEP ni DXF ne remplacent 3DM pour préserver la relation entre les opérations.

Cette pièce ajoute **export** ; elle n’ajoute pas l’importation DXF/STEP vers Traca ni la certification d’une fraiseuse spécifique. Elle conserve les versions originales du design.

## Tests reproductibles

```sh
npm ci
TRACA_FABRICATION_OUT=/tmp/traca-proves-fabricacio node --test tests/fabrication-workflows.test.mjs
npm run build
TRACA_CHROME=/ruta/a/chrome node --test tests/fabrication-browser.test.mjs
```

Sans `TRACA_FABRICATION_OUT`, les tests n'écrivent aucun fichier sur le disque. Si spécifié, utilisez un dossier de tests et non un dossier de compilation. `TRACA_CHROME` correspond au chemin d'accès à l'exécutable Chrome ou Chromium, et non à un navigateur distant. Le test ouvre une session locale temporaire et ferme le processus une fois terminé. Sous Windows, ces variables peuvent être définies à l'aide de la syntaxe d'environnement PowerShell.

| Étui synthétique | Qu'est-ce qui est vérifié ? |
| --- | --- |
| **Règle en bois en L** | Contour de **150 × 110 mm** fermé, épaisseur non exportée, 182 marques de découpe distinctes. Décalage de **1 mm** depuis l'angle intérieur **(25,25)**. Un fichier de gravure uniquement a également été généré. Un lecteur ezdxf autonome 1.4.3 a ouvert les deux fichiers sans erreur ni réparation. Les cercles/arcs, la conversion en pouces et le rejet d'une sélection biaisée ou incompatible ont été vérifiés. |
| **Rehausse de test 15 mm** | Solide avec encoche, **40 × 30 × 15 mm**, avec un volume de **16 500 mm³**. Le lecteur STEP vérifie une seule pièce solide valide, les dimensions et le volume étant calculés à partir des faces de la représentation B, et non des triangles. La conversion d'un pouce est correcte : **25,4 mm**. |
| **Loft avec historique**, un seul fichier | : Un fichier 3DM v8 avec trois profils ouverts, une surface et son enregistrement natif, sans fichiers auxiliaires. Un profil est déplacé, la surface est recalculée, le rendu est rouvert et les identifiants sont vérifiés. Pour valider le comportement dans Rhino 8, il est nécessaire d'ouvrir et de modifier le fichier 3DM, et non pas seulement d'exécuter les tests du SDK. |

Le test Chromium utilise la même boîte de dialogue d'exportation que l'utilisateur, effectue les téléchargements DXF et STEP et réexporte l'historique 3DM dans un seul fichier. Vérifié sur macOS ; Windows et Linux doivent être validés dans leur environnement. La structure et les unités DXF suivent la référence officielle Autodesk [référence DXF d’Autodesk](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).

**Vérification indépendante dans Rhino 8.37.26307.15002.** Son lecteur STEP a rouvert la rehausse comme une seule pièce B-rep valide, avec une boîte englobante **(0,0,0) → (40,30,15) mm** et un volume exact **16 500 mm³**. Il a également ouvert le test 3DM v8 avec quatre objets et un registre natif, sans fichiers auxiliaires. Le lecteur DXF sans fenêtre de Rhino n'a renvoyé aucune importation lors de ce test ; le DXF a été vérifié avec le lecteur ezdxf autonome, et il ne prétend pas être vérifié dans Rhino ou sur un logiciel de découpe.
