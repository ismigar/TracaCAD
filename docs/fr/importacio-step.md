# Importation STEP avec solides modifiables

L'importation lit les fichiers texte STEP Part 21 locaux avec le lecteur [STEPControl_Reader d'OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_s_t_e_p_control___reader.html), déjà distribué avec le noyau Traca gratuit. Elle ne nécessite ni Rhino ni service de conversion. Elle renvoie un modèle 3DM v8 provisoire en millimètres avec des solides B-rep modifiables. L'opération de lecture ne modifie pas le document ouvert.

Les solides valides à faces planes ou NURBS sont pris en charge et peuvent être reconstruits par le noyau en préservant les courbes de découpage natives, toutes les faces, la validité topologique et les limites géométriques. Les faces planes conservent leurs coordonnées UV exactes. Les extrémités de découpage restent inchangées et aucun maillage ni approximation n'est généré. Un fichier à racines multiples est atomique : si l'une d'elles échoue, aucun solide n'est renvoyé. Le test vérifie la taille et le volume d'un STEP (en pouces) écrit indépendamment par OpenCASCADE et de deux solides exportés par Traca.

Les maillages, structures filaires, surfaces ouvertes et autres surfaces analytiques courbes nécessitant une reparamétrisation par découpage non vérifiée, telles que les cylindres partiels, les cylindres percés ou les cônes, ne sont plus importés. Le format ne restaure pas l'historique, les matériaux, les noms d'assemblage ni les dépendances externes. Les fichiers doivent déclarer une unité prise en charge dans chaque contexte 3D. Limites de la première version : 16 Mio, entités STEP 100.000, 128 solides et 600 faces.

Un cylindre circulaire analytique complet, droit ou incliné, avec une seule face latérale, deux bases circulaires planes et une jointure droite, est également pris en charge. Le noyau reconstruit le cylindre exact à partir de l'axe, du rayon, de la hauteur et de la jointure, sans passer par des points étroits ni des maillages. Les arêtes, les limites et le volume communs à la représentation B d'origine sont vérifiés. Des mesures indépendantes de [Rhino 8](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.volumemassproperties/) ont permis de mesurer les deux solides importés à moins de 6 × 10⁻¹² mm³ de 160π mm³, avec trois faces, trois arêtes et une orientation vers l'extérieur. La description des faces et des limites du cylindre provient de la référence officielle OpenCASCADE [référence OpenCASCADE](https://dev.opencascade.org/doc/refman/html/class_b_rep_prim_a_p_i___make_cylinder.html).

```sh
node --test tests/step-import.test.mjs
```


Pour répéter le contrôle indépendant, exportez les tests synthétiques avec `TRACA_STEP_IMPORT_OUT=/ruta/proves-noves`, copiez-y `scripts/verify-rhino8-step-cylinder.py` et exécutez-le avec `rhinocode script` depuis Rhino 8 déjà ouvert. Ce programme lit uniquement les fichiers de test sans interface graphique et génère un reçu contenant les mesures.
