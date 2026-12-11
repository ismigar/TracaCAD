# Importation DXF de géométrie modifiable

L'opération  **Fichier → Importer** ajoute la géométrie au modèle ouvert ; elle ne modifie ni le nom du modèle ni son origine. Cette opération est annulable en une seule commande. Elle prend en charge les fichiers DXF (texte ASCII ou UTF-8) contenant des lignes, des points, des cercles, des arcs et des polylignes plates, modernes ou anciennes. Les segments circulaires des polylignes sont reconstruits à partir de leur courbure (*renflement*), et non comme une succession de lignes droites.

L'importation  convertit les unités de longueur du fichier en celles du modèle. Si le fichier DXF est sans unité, le programme demande la signification des coordonnées. Il conserve les noms des calques sous le préfixe **DXF ·** et utilise un nouveau nom s'il existe déjà. Il n'importe ni les couleurs, ni les styles de ligne, ni les métadonnées de mise en page.

Le lecteur ne prend pas en charge les fichiers binaires, les blocs insérés, le texte, les cotations, les hachures, les polylignes avec largeur, les maillages ni l’espace papier. Si le document contient une entité non prise en charge ou une géométrie non valide, aucun résultat partiel n’est ajouté. La limite est de 20 Mio par fichier.

Références Autodesk : [polyligne légère](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-748FC305-F3F2-4F74-825A-61F04D757A50.htm), [sommet](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-0741E831-599E-4CBF-91E1-8ADBCFD6556D.htm), [axes d'entité](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-E19E5B42-0CC7-4EBA-B29F-5E1D595149EE.htm) et [unités de fichier](https://help.autodesk.com/cloudhelp/2026/ENU/AutoCAD-DXF/files/GUID-A85E8E67-27CD-4C59-BE61-4DC9FADBE74A.htm).
