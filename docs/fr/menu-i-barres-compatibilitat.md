# Trouvez dans Traca les commandes que vous connaissez de Rhino 9

Comparaison de l'édition native de Traca avec Rhino 9 pour Mac. Les menus et barres d'outils de Traca sont générés à partir de ses propres commandes. Un raccourci de la même famille n'implique pas que tous les modes, formats ou modules d'extension soient équivalents.

## Commandes  déjà présentes, désormais plus faciles à trouver

| Place à Traca | Ce que vous y trouverez |
| --- | --- |
| **Fichier** | Imprimer (⌘P), importer des plans, des styles de cotes, des plans de construction, des vues et des repères à partir d'un modèle 3D. Vous disposez également des options de session de travail et de copie de document. |
| **Surfaces** | Plan, transition (Loft), balayage avec un ou deux guides et révolution, sans les chercher dans le catalogue alphabétique. |
| **Solides** | permet d'extruder des courbes, de creuser, de recouvrir, d'arrondir et de combiner des volumes. Le type de géométrie pris en charge dépend de l'opération ; le résultat peut varier par rapport à Rhino. |
| **Dessin** | Dimensions linéaires, de rayon, de diamètre et d'angle, et accès aux plans et aux styles de coupe. |
| **Renderitza** | Rendu et prévisualisation, rendu dans une fenêtre, rendu par lots de vues, lumières, matériaux et cadre de sécurité enregistrés. |
| **Fenêtre → Panneaux** | Calques, objets, propriétés et vues enregistrées. |

La barre Principale présente deux boutons par ligne. Le triangle ou **Option + flèche vers le bas** ouvre les options d’un bouton. **Maj + Retour** exécute la commande de remplacement. Les autres commandes restent accessibles dans les menus et le catalogue.

## Qu'est-ce qui est limité ou qui n'a pas encore d'équivalent ?

- **Versions et formats.** **Enregistrer sous** Prend en charge 3DM v8 et, après vérification de la conversion, v9. Si le document est déjà au format v9, l'aplatissement avec perte vers v8 n'est pas proposé. Ne prend pas en charge tous les formats Rhino ni le navigateur de versions macOS. **Fichier → Importer** Prend en charge le format DXF texte avec géométrie plane et un sous-ensemble de solides fermés STEP ; il ne s'agit pas d'un lecteur pour tous les fichiers DXF/STEP. [Enregistrer au format Rhino 9](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/save.htm)
- **Géométrie avancée.** Des commandes booléennes, de creusement et de jointure d'arêtes sont disponibles. Dans certains cas, seules les formes planes ou convexes sont autorisées, ou un maillage est généré. Tous les cas ne sont pas conservés sous forme de solides NURBS éditables.
- **Graphes et extensions.** Le lecteur Rhino peut exécuter une définition avec ses entrées sans ouvrir l'éditeur Grasshopper. Dans Traca, le [lecteur de graphes](reproductor-grafs.md) vous permet d'ajuster les entrées et de calculer un graphe compatible sans utiliser l'éditeur. Il n'intègre le résultat au modèle que si vous le lui demandez. Il n'exécute pas de scripts ni de plugins externes. Le gestionnaire Traca est dédié à ses propres plugins et n'est pas un gestionnaire de paquets Rhino ni ne charge ses plugins compilés. [Grasshopper dans Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/grasshopper.htm) · [Gestionnaire de paquets Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/packagemanager.htm)
- **Rendu par lots.** Existe déjà. Le flux de travail natif utilise Blender/Cycles externe, et d'autres versions peuvent exporter la scène et les tâches. Ce n'est pas le même moteur de rendu que celui intégré à Rhino. [Rendu dans Rhino](https://docs.mcneel.com/rhino/9mac/help/en-us/commands/rendering.htm)
- **Barres d’outils.** Les principales familles de commandes sont reconnaissables, mais les alternatives, les raccourcis et les menus déroulants ne se correspondent pas terme à terme. Aucune barre d’outils ni icône de Rhino n’est distribuée.

## Barre supérieure et latérale de la bande principale

Le ruban supérieur conserve les onglets et actions de suivi. **Fenêtre → Barres standard** affiche ou masque cette barre, indépendamment de la barre latérale gauche. Les onglets ne modifient pas les boutons de la barre latérale.

La barre Principale, à gauche de la vue, est la seule barre latérale d’outils de modélisation. Elle reprend les 20 lignes du profil Principal vérifié dans Rhino 9 pour Mac avec les commandes et les icônes de Traca. Les boutons utilisent les équivalents disponibles. Par exemple, l’union travaille sur les solides pris en charge par le noyau de Traca, tandis que le maillage de surface est une triangulation approchée. Si une face ne peut pas être triangulée, la conversion s’arrête en conservant le modèle d’origine. Les triangles ouvrent les familles de commandes Traca correspondantes. **Polygone** propose trois méthodes pour dessiner un carré : par le centre et un sommet, par le centre et le milieu d’un côté, ou par les deux extrémités d’un côté. Dans **Pousser/tirer**, le plan de construction automatique bascule dans le même mode que le bouton « Plan C auto ». Avec une sélection unique, il prend le plan d’une courbe plane ou le plan tangent d’une face sans couture. Sans sélection compatible, il reste aligné sur les faces planes sous le pointeur en perspective. Il ne s’adapte pas automatiquement aux arêtes sélectionnées en tant que sous-objets, aux faces avec couture ni aux vues parallèles lorsque le plan est presque vu de profil. Dans **Déplacer**, le déplacement incrémental déplace la sélection dans le sens positif de l’axe X du plan actif, d’une unité du modèle par activation, indépendamment du pas au clavier. Ces opérations restent soumises aux limites du noyau de Traca.

Les raccourcis de modélisation sont **⌘0** pour afficher ou masquer la barre de gauche, **⌘B** pour définir un bloc, **⌘J** pour joindre, **⌘G / ⇧⌘G** pour grouper ou dégrouper, **⌘F10 / ⌘F11** pour afficher ou masquer les points de contrôle et **⇧⌘E** pour cadrer le modèle. Sous Windows et Linux, utilisez Ctrl. Les raccourcis sont également indiqués dans **Aide → Raccourcis**.
