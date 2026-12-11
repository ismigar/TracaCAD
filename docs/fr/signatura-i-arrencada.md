# Signatures de démarrage et d'installation

Ce contrôle ne publie aucune version. Il utilise les fichiers exacts de l'aperçu 3](https://github.com/ismigar/TracaCAD/releases/tag/v2.160.3-preview.3) et vérifie l'empreinte avant de les exécuter.

## Linux

Le test FUSE ouvre l'AppImage avec un lanceur local `.desktop` via `gio launch` dans une session graphique Xvfb. Il nécessite la visualisation de l'assemblage FUSE, la modification et la réouverture d'un fichier 3DM v8, la vérification d'un plan d'étage A4 et la préservation du registre Loft natif. L'extraction n'est pas utilisée comme alternative et les protections système ne sont pas modifiées. Ce test porte sur le lanceur et son exécution, et non sur l'interface spécifique d'un gestionnaire de fichiers.

Les paquets de compatibilité 22.04 et 24.04 d'Ubuntu () utilisent respectivement les paquets `libfuse2` et `libfuse2t64`, comme expliqué dans la documentation AppImage (](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)). La vérification nécessite également l'accès à `/dev/fuse` et, pour le noyau Blueprint, au système (`libcrypto.so.3`). Si la distribution ne propose pas FUSE, l'extraction suit une procédure différente ; elle n'est pas considérée comme un test de démarrage FUSE. Les autres familles de distributions Linux nécessitent leurs propres tests.

## macOS

La prévisualisation  3 est signée **ad hoc** et réussit le contrôle d'intégrité `codesign`, mais aucune équipe d'identification de développeur ni aucun ticket de notarisation n'y sont associés. Le résultat de `spctl --assess` sur un Mac vierge est **rejected**. Gatekeeper n'est pas requis ou devrait être désactivé.

Pour une édition notariée provenant d'un endroit autre que l'App Store :
1. Le titulaire doit obtenir une [identité Developer ID Application auprès d'Apple](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/). Aucune clé privée ni aucun certificat ne sont publiés dans le dépôt.
2. Générez le package dans un environnement isolé, avec un environnement d'exécution renforcé et les permissions minimales requises. Signez le code interne et vérifiez la chaîne de signatures.
3. [Notariser et joindre le ticket](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). Vérifier le fichier DMG, l'application, le ticket et Gatekeeper sur un Mac propre avec le fichier téléchargé. Seuls les octets vérifiés sont distribués.]

## Windows

Avec `Get-AuthenticodeSignature`, l'exécutable Preview 3 et celui qu'il installe affichent tous deux **Non signé**. SmartScreen n'a pas été modifié ni falsifié. Une signature Authenticode de confiance certifie l'éditeur et protège l'intégrité ; elle ne garantit pas la disparition de l'avertissement. [Microsoft : Réputation SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

Le service de confiance publique Azure Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) ne prend pas en charge les personnes physiques résidant dans l'UE (les organisations éligibles le font). La fondation SignPath](https://signpath.org/terms) constitue une option pour les projets libres et serait référencée comme signataire. L'admission est conditionnée au respect des conditions du projet et de ses composants ; elle n'est pas automatique. Une alternative consiste à utiliser un certificat de signature de code délivré par une autorité compatible avec l'identité du titulaire.

Un candidat signé vérifierait le programme d'installation et l'exécutable installé, la chaîne de caractères et l'horodatage, l'installation et la mise à niveau propres de Windows, ainsi que les avertissements observés. La signature sur Mac ou Windows relève de la distribution et non d'une modification de la licence du code.

## Vérification rigoureuse d'un futur candidat

Les vérificateurs ne signent ni ne publient rien et n'exigent aucune authentification. Sur un Mac vierge, avec le DMG final déjà notarié et les tickets associés à l'application et au DMG, vous devez fournir le SHA-256 et l'identifiant d'équipe du détenteur :

```sh
tools/desktop-packaging/verify-mac-distribution.sh Fitxer.dmg SHA256 TEAM_ID
```

Sur une installation propre de Windows, le dernier package à tester est installé en premier. Le vérificateur contrôle les deux exécutables sans les exécuter :

```powershell
./tools/desktop-packaging/verify-windows-distribution.ps1 -Installer Fitxer.exe -InstallerSha256 SHA256 -InstalledExe RutaAlPrograma.exe -PublisherCertSha256 SHA256_DEL_CERTIFICAT
```

Le certificat est celui du signataire, et non celui de l'horodatage. Son empreinte numérique, son identifiant d'équipe et les hachages des paquets doivent être obtenus indépendamment des fichiers vérifiés. La réussite des vérifications ne remplace pas le test d'une installation et d'une mise à jour normales, ni l'observation de Gatekeeper et SmartScreen.
