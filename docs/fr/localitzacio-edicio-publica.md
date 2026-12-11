# Localisation de la version candidate publique de Traca CAD

L'instantané public ne contient pas `compiled-text-locales.json`, `compiled-format-locales.json` ni `compiled-calendar-tables.json`. Les transformations sont appliquées à un dossier distinct ; elles ne modifient pas l'édition de test. Le projet conserve les codes graphiques d'origine à l'ouverture.

## Numéros et texte

- Les identifiants de culture inclus (LCID et balise de langue) sont des données d’échange, extraites indépendamment de [MS-LCID, structure][lcid] et [annexe A][ids]. Seul un sous-ensemble a été inclus. Le code invariant est 127 ; les balises BCP 47 explicitement écrites fonctionnent également si le moteur du navigateur les prend en charge. Un identifiant numérique inconnu n’est pas interprété comme une autre langue.
- Les formats de nombre, de pourcentage et de devise () utilisent la norme ECMA-402 (intl) via `Intl.NumberFormat`, avec des chiffres latins pour l'échange de graphes et une culture stable et invariante. La casse et l'ordre du texte dépendent du système de localisation du navigateur. La copie Traca n'intègre pas de copie du jeu de données CLDR/ICU : la version et l'espacement peuvent varier selon le moteur. Le séparateur de coordonnées suit une convention personnalisée (point-virgule si la virgule décimale est présente) ; il n'est pas présenté comme un équivalent .NET.
- Les codes de devise avec pays/région sont des désignations [ISO 4217 / SIX][six]. Pour une langue ou un territoire neutre dont la devise n'est pas révisée, le format de devise vous invite à choisir une culture régionale. Aucune devise n'est prédéfinie. Le tableau ne tient pas compte des devises historiques ni des pourcentages ou arrondis spécifiques à une version de Grasshopper. Pour des comparaisons exactes, vérifiez le résultat dans le moteur cible.

## Dates

Les identifiants ci-dessous correspondent aux valeurs du champ sérialisé du sélecteur, et non à des codes d'énumération .NET. Il s'agit de correspondances d'interopérabilité qui n'incluent pas les tables de dates tierces. Les erreurs de date provenant de calendriers non vérifiés sont distinguées ; elles ne sont pas recalculées à l'aide du calendrier grégorien. Les dates grégoriennes sont validées de l'an 1 à 9999 et le résultat est conservé avec une résolution de 100 ns lors de sa production par la couche graphique.

| Code | Calendrier | Candidat |
| --- | --- | --- |
| 0 | Grégorien | Oui. Validation du calendrier ECMAScript UTC, du jour et du mois. |
| 1 | Julien | Oui. Calcul propre au projet d'années de 365 jours plus un jour bissextile tous les 4, avec la date julienne du 4 octobre 1582 vérifiée avec le [convertisseur USNO][julian]. |
| 5 | Bouddhiste thaïlandais | Oui. Calcul solaire avec un décalage de 543 ans ([documentation][thai]). |
| 11 | Japonais | Oui, pour la seule ère Reiwa à partir du 1er mai 2019, avec la [limite publiée][reiwa]. |
| 13 | Dangun coréen | Oui. Mêmes mois que le calendrier grégorien, avec l’année [décalée de 2 333 ans][korean]. |
| 15 | Taïwan (ROC) | Oui. La date minimale est [1er janvier 1912 grégorien][roc]. |
| 2, 3, 4, 6, 10, 12, 14 et 16 | Calendriers luni-solaires hébraïque, persan, Um al-Qura, hijri, chinois, japonais, coréen et taïwanais | Aucun recalcul. Le code reste affiché dans le graphique et un avertissement s'affiche ; aucune équivalence n'est présumée. |

Les tests  couvrent la mise en forme standard et personnalisée, le groupement indien, l'arabe, la capitalisation turque, les devises, les codes inconnus, les années bissextiles, les extrêmes grégoriens, la résolution et le changement d'ère. La réussite des tests n'implique pas une conformité avec les conventions Windows/NLS ni avec la configuration Rhino de l'utilisateur.

[lcid]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/63d3d639-7fd2-4afb-abbe-0d5b5551eef8
[ids]: https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-lcid/a9eac961-e77d-41a6-90a5-ce1a8b0cdb9c
[intl]: https://402.ecma-international.org/12.0/
[six]: https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
[julian]: https://aa.usno.navy.mil/data/JulianDate
[thai]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.thaibuddhistcalendar
[reiwa]: https://learn.microsoft.com/en-us/dotnet/standard/datetime/working-with-calendars
[korean]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.koreancalendar
[roc]: https://learn.microsoft.com/en-us/dotnet/api/system.globalization.taiwancalendar.minsupporteddatetime
