# Tests natifs d'OpenNURBS sur Linux x64

L'utilitaire TracaGeometry v8 a été compilé en tant qu'exécutable ELF sous Linux x86-64. Le test appelle les commandes layout-read, layout-write et layout-signatures : il crée un plan A4 avec un titre en catalan, rouvre 3DM v8 et vérifie que le point de contrôle d'origine est toujours en place. Il n'utilise ni Rhino installé, ni aucun compte, ni aucune conception personnelle. Il ne s'agit pas d'un test exhaustif des commandes ni d'un package à distribuer.

## Répétez-le

Sur Linux x64 avec GNU GCC/G++ (testé avec GCC 14), Python 3, OpenSSL 3 avec en-têtes (libssl-dev sur Debian/Ubuntu), curl, GNU tar, unzip et sha256sum :

    tools/native-portability/build-linux-x64.sh /camí/a/una/carpeta-nova

Le dossier ne doit pas avoir été créé auparavant. Le programme vérifie les archives officielles avec SHA-256 ainsi que le fichier Linux qu'il en extrait. Les fichiers téléchargés précédemment avec l'environnement TRACA_OPENNURBS_8_ARCHIVE et TRACA_RHINO3DM_8_NUPKG sont acceptés ; l'empreinte numérique est également obligatoire. Le résultat du test est geometry-proof.json. Il ne modifie ni l'installation de l'utilisateur ni les fichiers macOS.

- [En-têtes OpenNURBS corrigés][headers] et [NuGet officiel Rhino3dm 8.6.0][nuget], mêmes sources de base que le générateur de traces macOS ; le fichier .so correspond à l’entrée runtimes/linux-x64/native. La licence OpenNURBS est conservée. Le binaire n’est pas ajouté au dépôt.
- CommonCrypto est uniquement utilisé pour calculer le SHA-256 dans les signatures de plan. Cette version résout ce problème grâce à la bibliothèque OpenSSL du système.
- : Les déclarations de symboles C++ manuelles dans quatre fichiers contiennent un trait de soulignement supplémentaire dans les fichiers ELF, ce qui est typique de Mach-O. Le test ajuste les copies temporaires. Cela permet la liaison sur Linux x64 ; cela ne garantit pas que toutes les opérations avec des conventions binaires manuelles se comportent de la même manière.

## Que reste-t-il à faire ?

L'interface Swift/AppKit et la communication WKWebView proviennent de macOS et n'interviennent pas. Le candidat Electron x64 pour Linux intègre uniquement `layout-read`, `layout-signatures` et `layout-write` pour 3DM v8. Le pont n'accepte ni arguments de terminal ni routes ; il traite les entrées et sorties comme des octets et les limite, avec une durée maximale. Si les plans d'un document ne peuvent être lus, Traca bloque l'enregistrement pour éviter leur perte. La prise en charge ne comprend pas les styles avancés, le décalage d'espacement, l'importation de modèles, les sections ni le noyau v9. Le test porte sur l'assistant v8 sur un système Linux de développement : il ne certifie pas la compatibilité de glibc avec les anciennes distributions, la parité SubD/STEP/IGES, l'assistant v9 ni les paquets d'installation.

Le package NuGet fournit déjà des DLL Windows x64, mais Windows n'utilise pas l'ABI Itanium de Linux. Avant l'édition de liens, vous devez remplacer les déclarations assembleur concernées par des adaptateurs C++ compilés avec les en-têtes du SDK (ou les exportations C officielles), vérifier l'environnement d'exécution et les exportations dans MSVC, configurer stdin/stdout en mode binaire et implémenter la lecture des textures POSIX depuis layout_import.cpp avec une validation équivalente. Vous devez tester le même plan, puis les opérations géométriques sur un système Windows réel. Le binaire Windows n'a pas été compilé ni testé.

[headers]: https://github.com/mcneel/opennurbs/tree/fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866
[nuget]: https://www.nuget.org/packages/Rhino3dm/8.6.0

## Extension Windows x64 (3DM v8)

Le package Windows  compile OpenNURBS avec MSVC à partir de la même source publique vérifiée SHA-256 et liée statiquement. L'utilitaire expose uniquement les fichiers `layout-read`, `layout-signatures` et `layout-write` ; il ne charge pas Rhino, n'importe pas sa DLL SDK et n'effectue aucune requête réseau lors de l'ouverture des fichiers. La signature de chaque enregistrement utilise le CNG système. Le package inclut les avertissements OpenNURBS et zlib fournis avec OpenNURBS.

Dans PowerShell sur Windows x64, avec Visual Studio C++/MSVC, CMake et Python :

```powershell
./tools/native-portability/build-windows-x64.ps1 -Output dist-native-windows/traca-native
```

Le chemin de sortie ne doit pas exister. La recette d'intégration continue inclut uniquement l'exécutable et les deux notifications dans le package, et non les fichiers de test, les sources de compilation ou l'archive téléchargée. Une erreur de lecture ou un blueprint ininterprétable empêche l'enregistrement du modèle par-dessus l'original. L'importation de modèles, l'échange d'espaces et les blueprints v9 natifs ne sont pas pris en charge.
