# Matrice de tests de l’historique 3DM

Objectif : poursuivre les travaux sur **un seul fichier 3DM v8**, sans mélanger les niveaux de test. Cas synthétiques exécutés sur le code public `4d7f55f`, avec Rhino 8.37.26307.15002. Les résultats décrivent ces cas, et non toutes les variantes d'une commande.

| Opération et variante | Traca : rouvrir, modifier l’entrée, recalculer et enregistrer | Application Rhino 8 | Application Rhino 9 |
| --- | --- | --- | --- |
| **Loft**, trois profils ouverts cubiques compatibles | Oui. L’enregistrement d’historique et les objets conservent leurs identifiants. | Oui : v8, la surface suit le profil déplacé et Traca rouvre le fichier et recalcule la surface. | Oui : même cas dans v8 et v9. Voir les résultats [Loft](compatibilitat-3dm.md). |
| **RemapCPlane**, copie d'une ligne | Oui. La copie suit le plan de destination. | Oui : après modification dans Rhino, la copie est transférée vers `[4,12,3] → [5,16,5]` ; les modifications sont tracées et enregistrées à nouveau tout en conservant le même enregistrement. | En attente de tests avec l'application. |
| **Symétrie**, courbe ouverte et continuité de position | Oui. La moitié réfléchie suit la source. | Oui : Après modification dans Rhino, la courbe passe à `[0,3,2] → [-6,7,2]` ; le retour est recalculé et conserve l'identifiant. | En attente de tests avec l'application. |
| **ExtractIsoCurve**, surface unilatérale et domaine complet | Oui. La courbe conserve le paramètre relatif lors du déplacement de la surface. | Oui : après modification dans Rhino, les extrémités sont `[0,1,2] → [8,1,2]` ; Traca effectue une nouvelle modification et préserve l’identifiant. | En attente de tests avec l'application. |
| **ExtractClippingSlices**, tranche plate d'une sphère | Oui. Lorsque la sphère se déplace de 1 mm en X, son bord se déplace également de 1 mm en X ; elle conserve son identité. | Rhino ouvre la géométrie et détecte l'enregistrement. Lors du test dans Rhino, la coupe **n’a pas** suivi la modification. Le recalcul dans Rhino reste à vérifier. | En attente de tests avec l'application. |
| **Mirror**, copie d'une ligne, polyligne ouverte, NURBS ouverte ou périodique, ou boîte B-rep avec plan fixe | Oui, à partir d'un enregistrement natif Rhino v8 reconnu. | Oui, y compris un plan décalé. Le solide conserve un volume de 27 unités cubiques et une orientation vers l'extérieur. | En attente de tests. |
| **ExtrudeCrv**, direction +Z avec une polyligne horizontale, un cercle ou une NURBS fermée, également périodique | Oui, pour les enregistrements natifs vérifiés, avec ou sans bouchons dans les cas indiqués. | Oui : La polyligne fermée et les NURBS conservent les deux bouchons, et l'extrusion circulaire bilatérale va de Z=−2–6 à Z=0–8. | En attente de tests. |
| Enregistrement d’historique inconnu ou pièce d'origine manquante | **Préservé, non recalculable.** L'enregistrement est bloqué si la sortie perd l'enregistrement. | L’enregistrement d’historique est conservé. Le recalcul reste à vérifier. | Même limite. |
| 3DM sans historique natif | **Géométrie uniquement** pour Rhino. Peut contenir l'historique de Traca. | Double extrusion générée dans Rhino 8 sans enregistrement de l'historique s'ouvre comme une géométrie unique. | Même limite. |

Utilisez le **3DM v8** pour passer entre Rhino 8, Rhino 9 et Traca. En dehors des cas ci-dessus, la présence d’un enregistrement visible ou l’ouverture d’un fichier **ne prouvent pas** que l’autre application puisse le recalculer. Ce processus ne convertit ni la chronologie de Fusion ni les graphes Grasshopper en historique natif.

## Reproduction

```sh
npm ci
TRACA_3DM_MATRIX_OUT=/tmp/traca-proves-3dm node --test tests/operation-matrix.test.mjs
node --test tests/history-3dm.test.mjs
```

Le premier test génère les modèles de début et de fin de trace, et enregistre les UUID et coordonnées attendus au format JSON. Dans Rhino, ouvrez uniquement le modèle 3DM initial, activez l'historique des résultats et déplacez l'objet d'entrée sélectionné (UUID : `input`). Déplacez-le comme suit : **(2,3,4)** pour la copie du plan, **(0,3,2)** pour la réflexion, **(0,0,2)** pour l'isocourbe et **(1,0,0)** pour la découpe. Vérifiez les coordonnées du résultat JSON et enregistrez un nouveau fichier .3dm v8. Lorsque vous l'ouvrez dans Traca, l'objet de sortie et l'enregistrement doivent conserver la même identité et répondre à une autre modification.

### Commandes Rhino : ExtrudeCrv avec et sans historique

Deux extrusions indépendantes ont été créées dans Rhino 8.37 à partir d’un rectangle fermé avec `DeleteInput=No`. Le premier fichier contient un historique et Rhino confirme que le résultat est associé à un enregistrement. La version utilisée le marquait encore comme **préservé**. Après l’ajout d’une troisième ligne sans rapport avec l’extrusion et l’enregistrement du fichier, l’enregistrement d’origine reste identique octet par octet. Le deuxième fichier contient la même géométrie sans historique et est marqué comme **géométrie seule**. Tenter de sauvegarder le premier fichier à l’aide du second déclenche la protection contre la perte d’historique. Aucun des fichiers synthétiques ne contient de données ou de modèles utilisateur.

## Extension Rhino 8.37 (9 décembre 2026)

Ce deuxième lot utilise le code public `a0afa4f6` et le DMG Apple Silicon de Preview 2. Tous les échanges de géométrie et d'historique sont effectués avec **, un seul fichier .3dm v8 par document.** Les fichiers JSON de test contiennent uniquement les mesures et identifiants attendus ; aucune application n'en a besoin pour ouvrir ou recalculer le modèle.

| Variante | Modification dans Rhino 8.37 à partir d'un Traca 3DM | Retour à Traca |
| --- | --- | --- |
| **Loft droit**, deux profils cubiques ouverts | Rehausse le profil supérieur de 2 mm. Les deux coins de ce bord passent de Z=0 à Z=2 ; le bord inférieur reste immobile. | Rouvrir et recalculer avec une deuxième augmentation à Z=4. |
| **ExtractIsoCurve dans V**, une surface plane de 8 × 6 mm | La courbe suit la face à Z=2 et maintient X=3 et Y=0, 3 et 6 aux trois points vérifiés. | Rouvrir et recalculer l'isocourbe à Z=4. |
| **Symétrie lisse**, extrémité initiale d'une courbe cubique ouverte | Lorsque la police est relevée de 2 mm, le début, le milieu et la fin de la copie conservent X/Y et atteignent Z=2. | Rouvrir et recalculer la copie miroir à Z=4. |

Rhino a reconnu et recalculé le registre natif dans les trois cas. L'enregistrement dans Rhino et le nouveau recalcul dans Traca ont préservé les identifiants du registre et des objets concernés. Le plan de symétrie peut se déplacer avec l'entrée sans que le registre ne perde son identité. Le package public **DMG** a également ouvert les trois variantes, leur a ajouté une boîte séparée, les a enregistrées, puis les a rouvertes avec les mêmes mesures et relations d'historique. Ce test de package est complémentaire et ne remplace pas le test d'édition d'entrée. Voir [les mesures et les empreintes de l'exécution](../evidencies/rhino8-expansion.json).

: Il s'agit de cas spécifiques sous macOS et au format v8. **no** : une déclaration concernant toutes les variantes, autres commandes, systèmes d'exploitation ou l'historique de Fusion. Le test précédent de `ExtractClippingSlices` dans Rhino se poursuit sans recalcul vérifié.

### Répétez l'expansion

1. Créez les modèles dans un nouveau répertoire, sans espaces dans le chemin d'accès pour faciliter l'utilisation des macros. Conservez une copie des modèles originaux : Rhino peut enregistrer automatiquement le document de test lors de son édition. Copiez-y la sonde.

   ```sh
   TRACA_RHINO8_PROOF_OUT=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
   cp scripts/verify-rhino8-expanded.py /tmp/traca-rhino8-prova-nova/probe.py
   ```

2. Avec la mise à jour des résultats d'historique activée, ouvrez chaque fichier synthétique `.3dm` dans Rhino 8 et, à partir de ce document actif, exécutez `_-RunPythonScript /tmp/traca-rhino8-prova-nova/probe.py` deux fois, en tant que commandes distinctes. La première applique la modification et la seconde vérifie les effets, une fois que Rhino a terminé le recalcul. N'enregistrez une nouvelle copie `*-Rhino8.3dm` que lorsque les mesures sont réussies et que l'historique est conservé. Si le document actif n'est pas le fichier synthétique attendu, la sonde n'effectue aucune modification.
3. Valider les sauvegardes Rhino dans Traca et les recalculer ; le test vérifie la géométrie et l’enregistrement après la réouverture du 3DM résultant :

   ```sh
   TRACA_RHINO8_PROOF_INPUT=/tmp/traca-rhino8-prova-nova \
   TRACA_RHINO8_PROOF_RETURN=/tmp/traca-rhino8-prova-nova \
   node --test tests/rhino8-expanded.test.mjs
   ```

4. : Vous pouvez également exécuter le fichier exécutable contenu dans l’image disque (DMG) avec `--verify ENTRADA.3dm SORTIDA.3dm` (répertoire séparé, nouvelle sortie, même nom de base). En utilisant `TRACA_RHINO8_PROOF_INPUT` pour pointer vers les copies non ouvertes dans Rhino et `TRACA_RHINO8_PROOF_PACKAGED` pour pointer vers les sorties, le même test vérifie indépendamment les mesures et l’identité de l’enregistrement.

### Une autre commande créée dans Rhino : Miroir

Rhino 8 a créé une copie miroir d'une ligne et a enregistré son historique. Le fichier Traca DMG a ouvert ce 3DM, y a ajouté un cadre et l'a enregistré en conservant l'enregistrement original **645 octets**. Traca l'a marqué « à poursuivre dans Rhino » : cette version n'avait pas encore recalculé la symétrie ****. Lorsque nous avons rouvert la copie Traca dans Rhino, nous avons déplacé la ligne d'entrée de 2 mm vers le haut. La ligne miroir est également passée de Z=0 à Z=2, avec les mêmes points d'extrémité X/Y et l'historique toujours actif.

Pour reproduire le contrôle, copiez aussi `scripts/verify-rhino8-mirror.py` dans le dossier des fichiers synthétiques. Ouvrez `MirrorSeed.3dm` dans Rhino 8 et exécutez la sonde une fois. Avec le DMG Traca, testez `Mirror-Rhino8.3dm` à l’aide de `--verify` en nommant la sortie `Mirror-roundtrip.3dm` dans le même dossier. Ouvrez cette copie dans Rhino 8 et exécutez deux fois la sonde dans des commandes distinctes. Conservez une copie intacte de `Mirror-roundtrip.3dm` **avant** de l’ouvrir dans Rhino, car l’enregistrement automatique peut modifier le fichier ouvert. Pour la validation, placez cette copie intacte dans un dossier avec `Mirror-Rhino8.3dm`, `Mirror-recalculated-Rhino8.3dm` et les deux comptes rendus `MirrorSeed-result.json` et `Mirror-roundtrip-result.json`. Enfin :

```sh
TRACA_RHINO8_PROOF_MIRROR=/tmp/traca-rhino8-prova-nova node --test tests/rhino8-expanded.test.mjs
```

### Miroir et extrusion avec recalcul dans Traca

Le nouveau code adopte des variantes validées de deux commandes d'historique **créées dans Rhino**. Il ne génère pas de nouveaux enregistrements natifs pour ces deux commandes de traçage. Lors de la modification du code source, il sauvegarde la géométrie et préserve l'enregistrement original octet par octet dans le même fichier **.3dm v8**. Les fichiers présentant une variante non reconnue, une référence manquante ou une géométrie ne correspondant pas à l'enregistrement sont conservés sans recalcul. La symétrie requiert une réflexion plane fixe et un objet complet. Pour les solides, une représentation B simple est utilisée, avec six faces planes à un seul contour, douze arêtes droites et huit sommets à trois arêtes. Le test vérifie que le volume, l'orientation externe et le même identifiant sont conservés. Il n'inclut pas les solides complexes, les surfaces ouvertes, les sous-courbes ni les plans liés à un autre objet.

L’extrusion exige un profil horizontal unique et les champs vérifiés (distance positive dans la direction +Z). Pour un cercle, la paroi conserve la représentation NURBS rationnelle exacte, sans polygonisation. Les essais ont également porté sur des NURBS fermées de degré 3, non périodiques et périodiques. Dans le cas périodique, Rhino et Traca conservent la **source périodique** et fixent les nœuds aux extrémités uniquement sur une copie du profil de la paroi. Le domaine reste intact et la courbe ne fait l’objet d’aucun réajustement. L’essai aller-retour a comparé 41 points aux mêmes paramètres, l’état de la couture, les deux bouchons et les identifiants de l’enregistrement et des objets. Pour la symétrie, la source et la copie restent périodiques.

En cas de représentation native ne correspondant pas à la géométrie attendue, l'enregistrement est conservé sans recalcul. Les directions obliques, les distances négatives, les conicités, les deux côtés sans capuchons et les profils multiples n'ont pas été testés dans le lot vérifié Rhino 8.37. Voir ci-dessous pour les nouveaux tests synthétiques. Le recalcul des cas périodiques a été vérifié avec Rhino 8.37 et Native Traca sous macOS, et non avec Rhino 9, Windows ou Linux.

Cette implémentation est de ma propre conception, basée sur des fichiers synthétiques créés avec Rhino 8.37 et les références publiques de McNeel : [Transform.Mirror](https://developer.rhino3d.com/api/rhinocommon/rhino.geometry.transform/mirror), [ExtrudeCrv](https://docs.mcneel.com/rhino/8/help/en-us/commands/extrudecrv.htm) et [Extrusion](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.extrusion/) et [Brep.SolidOrientation](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.brep/?member=solidorientation). Elle ne distribue ni les exécutables Rhino, ni les fichiers de test générés par Rhino, ni son code.

Pour répéter le test complet, préparez un miroir 3DM v8 comme dans la section précédente et un `ExtrudeCrv-native.3dm` avec l'historique activé, un rectangle fermé de dimensions 4 × 3 à XY, d'origine (0,0,0), et la commande `_-ExtrudeCrv _DeleteInput=_No _Solid=_No 4`. Utilisez uniquement des données synthétiques. Exécutez :

```sh
TRACA_RHINO8_SIMPLE_INPUT=/ruta/entrades-sintetiques TRACA_RHINO8_SIMPLE_EXCHANGE=/ruta/intercanvi-nou node --test tests/rhino8-simple-history.test.mjs
cp scripts/verify-rhino8-simple-history.py /ruta/intercanvi-nou/
```

Avec le recalcul automatique de l'historique activé, lancez la sonde depuis Rhino 8 déjà ouvert avec `rhinocode script`. Ouvrez temporairement les deux fichiers dans des fenêtres fermées, déplacez les sources, vérifiez les UUID et enregistrez les mesures dans des fichiers distincts. Ne modifiez pas le document utilisateur. Vérifiez ensuite le résultat avec les deux variables `TRACA_RHINO8_SIMPLE_INPUT` et `TRACA_RHINO8_SIMPLE_RETURN` (inversez les répertoires) et effectuez le même test. Ce test vérifie également que la disparition de la source n'est pas signalée comme un recalcul.

Pour reproduire l’extension des essais, copiez `scripts/create-rhino8-simple-variants.py` dans un nouveau dossier. Exécutez le script avec `rhinocode script` dans Rhino 8 sous macOS. Ouvrez des fenêtres distinctes pour les modèles de test et enregistrez uniquement les fichiers synthétiques sous de nouveaux noms, sans modifier les documents déjà ouverts. Indiquez ce dossier avec `TRACA_RHINO8_SIMPLE_VARIANTS`. Indiquez un nouveau dossier avec `TRACA_RHINO8_SIMPLE_EXCHANGE` pour préparer l’aller, exécutez la sonde de vérification Rhino depuis ce dossier, puis relancez le test en faisant pointer `TRACA_RHINO8_SIMPLE_VARIANTS_RETURN` vers lui. Les variantes vérifient le nombre de bouchons, les UUID, les limites géométriques sur les trois axes et les octets de l’enregistrement natif.

Pour tester également les solides, les cercles et les NURBS avec des capuchons, indiquez le même répertoire d'entrée avec `TRACA_RHINO8_SIMPLE_SOLIDS` et le répertoire des fichiers que Rhino renvoie avec `TRACA_RHINO8_SIMPLE_SOLIDS_RETURN`.


Pour les deux opérations avec des NURBS périodiques, utilisez `TRACA_RHINO8_SIMPLE_PERIODIC` pour le répertoire du fichier d'origine et `TRACA_RHINO8_SIMPLE_PERIODIC_RETURN` pour les 3DM renvoyés par Rhino. Les tests locaux des nœuds et de la géométrie paramétrique s'exécutent toujours, même sans Rhino installé.

### Extension  avec fichiers synthétiques v8

Traca peut aussi recalculer une symétrie **Mirror** par rapport à un plan fixe pour les polylignes fermées, les arcs ou cercles et les NURBS fermées non périodiques, si la géométrie source et sa copie correspondent à l’enregistrement. Pour **ExtrudeCrv** sur un profil horizontal unique, la détection gère le signe de la distance, le sens vertical inverse et l’extrusion des deux côtés sans bouchons. Le profil, les extrémités du parcours et les bouchons sont contrôlés avant de déclarer l’opération recalculable.

Tests synthétiques de polyligne fermée et de cercle réfléchi, extrusion négative, direction inverse et extrusion bilatérale sans capuchons avec profil ouvert ou fermé, effectuez une modification, enregistrez, rouvrez **uniquement `.3dm`**, effectuez une deuxième modification et vérifiez le même enregistrement octet par octet :

```sh
node --test tests/rhino-native-history-variants.test.mjs
```

Ces fichiers de test () ne permettent pas de tester les nouvelles variantes entre Rhino 8 et 9 ; une configuration de champ ou une géométrie ne correspondant pas aux conditions est conservée (**) et non recalculée (**). Une extrusion oblique ou conique, avec plusieurs profils ou un résultat B-rep non équivalent à une extrusion simple, est exclue de cette extension.
