# Rendu avec Blender installé séparément

Le package  Traca ne contient pas Blender. Installez Blender LTS ou une version ultérieure (4.5 ou](https://www.blender.org/download/)) et aucun plugin supplémentaire ne sera nécessaire.

1. Ouvrez le modèle et préparez la vue et les matériaux dans Traca CAD.
2. Dans **Rendu**, choisissez **Enregistrer la scène pour Blender…**. Le fichier `.traca-render.json` téléchargé contient la géométrie visible, la caméra, les matériaux et l’éclairage. Partagez-le uniquement si vous souhaitez partager le modèle.
3. À partir du dossier Traca, créez le fichier PNG avec :

   ```sh
   node scripts/render-blender.mjs ~/Downloads/disseny.traca-render.json ~/Downloads/disseny.png
   ```

Dans l’application macOS, `Vista → Renderitza amb Cycles…` lance le rendu avec Blender installé à part et permet d’enregistrer le PNG. Le test natif vérifie la perspective et la vue de dessus orthographique, sans intégrer Blender à l’application.

Le lanceur recherche Blender dans les emplacements standard et dans la variable d'environnement PATH. S'il se trouve ailleurs, il ajoute `--blender "/ruta/a/l’executable/de/Blender"`. Aucun serveur n'est ouvert et aucune donnée n'est envoyée à un service. Les images rendues sont des fichiers classiques ; le lanceur ne remplace jamais un fichier PNG existant. Pour une série de vues ou d'images, il spécifie un dossier de sortie existant au lieu d'un nom de fichier PNG.

Les images  **Textures.** intégrées au modèle 3D sont incluses dans la scène. Si le modèle référence des images externes, placez-les dans le même dossier, en conservant leurs noms d'origine et sans doublons, et ajoutez `--textures "/ruta/a/la/carpeta"`. Si une image est manquante, le rendu s'arrête et affiche son nom. Les canaux de texture du maillage dépendant du noyau natif et les textures des modèles liés ne sont pas transférés de cette manière : un avertissement s'affiche lors du téléchargement au lieu de les supprimer. Dans le second cas, vous pouvez intégrer le modèle au lieu de le lier. Cette méthode génère des fichiers PNG externes et non un aperçu Cycles en direct dans le navigateur.

N'exécutez que les scènes que vous avez exportées ou provenant d'une source fiable. Le script de rendu Traca est fourni avec le projet ; Blender et ses licences sont disponibles séparément sur le site officiel.
