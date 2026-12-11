# Poursuivre une conception entre Traca CAD et Rhino 8

Utilisez **un seul fichier `.3dm` v8**. À l’ouverture, Traca vérifie l’historique natif et affiche le résultat :

- **Recalculable dans Traca** : la version et les données d’entrée de l’enregistrement d’historique sont lisibles, et le document peut réexécuter l’opération.
- **À poursuivre dans Rhino** : Traca conserve l’enregistrement d’origine sans l’exécuter. Si le fichier à enregistrer ne contient plus cet enregistrement intact, Traca bloque l’enregistrement et demande de poursuivre avec le fichier d’origine dans Rhino. Cela ne garantit pas la disponibilité d’un module tiers dans Rhino.
- **Sans historique natif Rhino** : la géométrie est conservée. Le fichier peut encore contenir un historique propre à Traca. Rhino ne recalcule pas ces opérations.

Un fichier peut contenir des enregistrements des deux premiers groupes. Si le lecteur ne peut pas vérifier la table d’historique, il ne déclare pas que le fichier est dépourvu d’historique. Ce processus ne convertit pas non plus la chronologie d’origine d’Autodesk Fusion ou les graphes Grasshopper en historique natif Rhino.

Consultez la [matrice de tests 3DM](compatibilitat-operacions.md) pour connaître les résultats par opération.

## Test reproductible avec Rhino 8

Depuis la racine du dépôt, après avoir exécuté `npm ci` :

```sh
npm test
node scripts/make-rhino8-loft-proof.mjs ./prova-rhino8-nova
```

La deuxième étape crée deux fichiers synthétiques v8, sans modules, fichiers auxiliaires ni données personnelles. Elle affiche également les identifiants du profil central et de la surface. **Traca - Loft inicial.3dm** contient trois courbes ouvertes et le Loft natif. **Traca - Loft editat.3dm** contient les mêmes objets et le même enregistrement après avoir relevé le profil central de 3 mm dans Traca.

1. Ouvrez le fichier *modifié* dans **Rhino 8**. Vérifiez que la surface possède un historique et qu’elle passe par le profil central modifié.
2. Activez la mise à jour de l’historique dans Rhino, sélectionnez le profil central et relevez **les quatre points de contrôle** de 2 mm. Vérifiez que la surface change et passe toujours par le profil. Enregistrez une copie au format v8 et conservez le fichier de test d’origine.
3. Ouvrez la copie dans **Traca** et vérifiez que le Loft est indiqué comme recalculable. Déplacez le profil central, enregistrez le fichier puis rouvrez-le dans Rhino 8. Vérifiez à nouveau la relation entre la surface et le profil.
4. Si le test échoue, notez la commande, la version de Rhino, le sens du transfert et si la géométrie s’ouvre toujours. La lecture du fichier par le SDK à elle seule ne suffit pas à valider la compatibilité native.

Le test automatisé vérifie le calcul, la réouverture et les identifiants de l’enregistrement et des objets dans Traca avec le lecteur v8. Il vérifie également qu’un enregistrement natif de révision inconnue est conservé à l’enregistrement et que l’enregistrement du fichier est bloqué si ce dernier a perdu l’historique correspondant.

## Résultats avec les applications natives (9 décembre 2026)

- **Rhino 8.37.26307.15002** : Rhino a reconnu l’historique natif du Loft généré par Traca. En relevant le profil central de 2 mm, la distance entre le point de test et la surface est passée de 1,702 mm à 0. Le fichier a été enregistré au format v8. Traca a rouvert le 3DM obtenu, reconnu et conservé le même enregistrement avec les mêmes objets, puis recalculé le Loft à la modification du profil. Le test porte sur Loft. Les autres commandes et l’arbre de Fusion sortent de son périmètre.
- **Rhino 9.2.26342.13002** : Le même Loft de Traca, ouvert en 3DM v8, a été recalculé après avoir relevé le profil central de 2 mm. La distance entre le point de test et la surface est de nouveau passée de 1,702 mm à 0. Deux fichiers ont été enregistrés, en v8 et en v9. Traca a rouvert les deux fichiers, conservé l’enregistrement d’historique d’origine, recalculé la surface après une nouvelle modification du profil et rouvert chaque fichier nouvellement enregistré dans son format respectif.
- **Format commun recommandé** : utilisez le format v8 pour échanger le même fichier entre Traca, Rhino 8 et Rhino 9. Pour ce Loft, le format v9 a été testé entre Rhino 9 et Traca. Le test avec Rhino 8 a utilisé le format v8.
