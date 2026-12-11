# Lecteur de graphes

Le lecteur vous permet de calculer une définition locale sans remplacer le graphe ouvert ni avoir à travailler sur le canevas de l'éditeur.

1. Exécutez **GrasshopperPlayer** dans la barre de commandes ou recherchez **Graph Player** dans **Modeling Tools**.
2. Choisissez un fichier parmi `.tgraph`, `.gh`, `.ghx` ou `.ghz`. Les commandes libres reconnues s'affichent, avec leur nom et leurs valeurs d'origine. Par exemple, si le graphique comporte une commande numérique appelée *Rayon*, vous pouvez la modifier sans ouvrir le fichier.
3. Appuyez sur **pour calculer**. Chaque port de sortie non connecté à un autre composant affiche le nombre de valeurs et un bref aperçu des résultats. Si vous modifiez une entrée, vous devrez recalculer avant d'ajouter la géométrie.
4. Si le calcul génère une géométrie, **Ajouter la géométrie au modèle** crée les objets sur le calque actif en une seule action annulable. Le lecteur ne modifie pas le document tant que vous n'appuyez pas sur ce bouton. Il ne modifie ni n'enregistre le graphique.

Pour effectuer rapidement le premier test, ouvrez [Reproducer-circle.tgraph](../../Exemples/Reproductor-cercle.tgraph), changez le rayon de 8 à 13 et calculez.

## Que prend-il en charge ?

Il s'agit d'une implémentation de flux de travail personnalisée, inspirée de la description publique de GrasshopperPlayer de McNeel [référence McNeel](https://docs.mcneel.com/rhino/9/help/en-us/commands/grasshopper.htm), et non d'une copie du lecteur Rhino. La compatibilité dépend des blocs présents, et pas seulement de l'extension de fichier.

- Contrôles numériques et booléens, texte, opérations arithmétiques, chaînes de caractères et blocs de liste reconnus.
- Construction de points, lignes, cercles, polylignes, sphères et maillages compatibles.
- Quelques requêtes sur les facettes, les index et la topologie.
- : Fichiers jusqu'à 4 Mio, 200 blocs et 800 connexions, avec budget de calcul local. Jusqu'à 256 objets peuvent être ajoutés par calcul.

n'utilise pas Rhino et n'installe aucun plugin. Il n'exécute ni scripts, ni commandes enregistrées, ni clusters, ni expressions imbriquées. Il n'ouvre pas les fichiers liés et ne demande pas de données via le réseau. Il n'interprète pas non plus les commandes interactives de Grasshopper, telles que *Get Geometry*. S'il détecte un bloc ou une configuration qu'il ne peut reproduire avec garantie, ou si le calcul génère une erreur, il n'ajoute pas de résultats partiels : il ouvre le document dans le lecteur de graphes Traca pour vérifier sa compatibilité sans altérer le fichier original.

Tests avec des documents synthétiques originaux : lecture et calcul des TGraph, GH, GHX et GHZ ; dans l’éditeur web intégré, un rayon modifié devient un cercle uniquement lorsqu’il est validé et que le graphique déjà ouvert reste intact. Ce test ne garantit pas la compatibilité avec tous les documents Grasshopper réels.
