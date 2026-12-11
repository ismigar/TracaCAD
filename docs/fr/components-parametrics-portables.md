# Composants paramétriques portables V2

Un composant portable est un petit graphe écrit en JSON. Traca le calcule à l'aide de ses propres opérations. Ce package ne contient ni JavaScript, ni Python, ni C#, ni plugins Rhino, ni commandes, ni fichiers liés, ni accès réseau. Il est également indépendant de tout autre package et ne modifie pas l'arbre d'opérations du modèle.

## Essayez-le

1. Ouvrez Traca CAD et exécutez `Connectors`. Importez [Trepant-v2.tracaext.json](../../Exemples/Trepant-v2.tracaext.json).
2. Ouvrez le graphique d'exemple [Trepant-Test.tgraph](../../Exemples/Prova-trepant.tgraph). Vous verrez un point aux coordonnées (12, 20, 0) et un cercle de diamètre 6, dans les unités du document.
3. Modifiez le diamètre de 6 à 8 pour voir le rayon passer de 3 à 4. Le graphique affiche uniquement un aperçu de la géométrie. Pour l'ajouter au modèle, choisissez **> Convertir en objets.**
4. Pour réutiliser le composant dans un autre graphe, recherchez **Cercle de perçage** dans la palette. Si vous partagez un graphe qui l’utilise, joignez le fichier du connecteur pour qu’il puisse être installé sur l’autre ordinateur.

## Créez-en un

D'après l'exemple , attribuez au paquet un identifiant unique, tel que `nom.taller`, et à chaque composant un identifiant stable. Cet identifiant suit le modèle `^[a-z][a-z0-9._-]{0,47}$`. Les identifiants du paquet et des composants forment la clé stockée dans le graphe, par exemple `taller.portable:cercle-trepant`. Ne modifiez ni la clé ni l'ordre des ports tant que le composant doit rester compatible avec les graphes précédents. En cas de modification incompatible, utilisez une nouvelle clé.

Le manifeste  contient `format: "traca-extension"`, `version: 2` et `profile: "portable-graph"`. Le schéma JSON](../esquema-connector-v2.schema.json) vous permet d'en créer un dans un éditeur. Le validateur de trace vérifie également les relations entre les nœuds et les types de connexions, ce que le schéma ne peut pas faire seul.

- Le graphe doit avoir exactement un nœud `input` ou `output` pour chaque port déclaré, `params.index` commençant à 0. Tous les nœuds doivent fournir une sortie.
- Les entrées des composants sont numériques. Les nœuds `number` prennent une valeur constante `params.value`, sans fil d'entrée. Les autres opérations n'ont pas de paramètres arbitraires. Chaque entrée interne reçoit un seul fil du type approprié et il ne peut y avoir de cycles.
- Une connexion est identifiée par `{"from":"origen","out":0,"to":"desti","input":0}`. `x` et `y` servent uniquement à placer le cadre sur le canevas. Les indices de connexion commencent à 0.
- Enregistrez le package sous le nom `.tracaext` ou `.tracaext.json` et importez-le. Pour tester les modifications ayant le même identifiant, supprimez d'abord la version de test du gestionnaire ; l'application ne la remplace pas automatiquement.

| Type de nœud | Entrées internes | Sorties internes |
| --- | --- | --- |
| `input` | Aucun | Numéro |
| `number` | Aucun | Numéro |
| `addition`, `subtraction`, `multiply`, `division`, `minimum`, `maximum` | Deux nombres, dans l'ordre | Numéro |
| `abs`, `negative`, `sqrt` | Numéro | Numéro |
| `pointXYZ` | X, Y, Z numérique | Point |
| `line` | Point de départ, point d'arrivée | Ligne |
| `circle` | Point central, rayon positif | Cercle  dans le plan XY du centre |
| `output` | Nombre, point, ligne ou cercle | Port de sortie composant |

Le package  prend en charge jusqu'à 16 composants, 8 entrées et 8 sorties par composant, 64 nœuds et 128 fils par composant, soit un total de 512 nœuds et 1.024 fils. Les valeurs d'entrée et les constantes doivent être des nombres finis dont la valeur absolue ne peut excéder 10¹². Un appel prend en charge au maximum 256 branches et 1.024 valeurs d'entrée et partage le budget de calcul du graphe appelant.

## Compatibilité et limites du

Le document Trepant et le connecteur sont différents : `.tgraph` enregistre la référence au connecteur, mais n'installe pas le code. S'il est absent ou désactivé, le graphique et les fils sont conservés, mais cette case indique que le calcul est impossible. Les sorties géométriques ne peuvent pas être transmises directement à une entrée de composant portable V2, qui ne prend en charge que les nombres ; elles peuvent être transmises à d'autres boîtiers Traca compatibles.

V2 introduit un nouveau format et ne modifie ni les manifestes V1 ni la lecture des fichiers GH/GHX/GHZ. Il est impossible de charger un plug-in Grasshopper en le passant à JSON, ni d'exécuter des scripts, des boucles, des commandes Rhino ou des blocs sans un équivalent. Pour rendre une opération portable, vous devez la décrire comme son propre graphe avec les primitives disponibles. Pour tester une contribution, ajoutez un graphe synthétique et vérifiez les sorties numériques ou géométriques avec `node --test tests/portable-graph-extension.test.mjs`.
